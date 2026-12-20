import { app, auth, db, collection, query, where, getDocs, getDoc, doc, setDoc, deleteDoc } from './firebase.js';
import { S, CLOSE, esc, icon, toast, memberKeys, nameKey, defaultJob, sortNo, webp } from './data.js';
import { statsFileInfo, parseStatsCsv, warDayOf, boardJobs, shownCols, mergeShots, isoDate, bangkokToday, foldName, sameName } from './logic.js';
import { fontCSS, download } from './export.js';
import { filterBar, wireFilters, matches } from './filters.js';

// Statistics: the game's result CSV per war date (woe_YYYY-MM-DD.csv / woc_...). Player name is the key; each name is
// matched to a member and given the class that member played that day, then saved to stats/{war}_{date}.
const WAR = { woe: 'WoE', woc: 'WoC' };
const LABEL = { rank: 'Rank', name: 'Player', job: 'Class', no: 'Member' };
const fmtDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtNum = (n) => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-US')); // empty cell in the CSV: –

const saved = { woe: null, woc: null }; // [{id, war, date, rows, ...}] newest first, reloaded on every visit
const picked = { woe: '', woc: '' }; // date shown per war
let sort = { key: 'rank', dir: 1 };
let q = ''; // search box: player name or member number
let draft = null; // CSV read but not saved yet: {war, date, warDay, fileName, cols, rows, dupes, replaces}

async function load(war) {
  const q = query(collection(db, 'stats'), where('war', '==', war));
  return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.date.localeCompare(a.date));
}

/** Member no for a player name: exact in-game name first, then the loose name match used for pasted lists, then the
 *  folded name (decoration and look-alike letters removed: "★RђiпO★" is "rhino"). */
function matcher() {
  const exact = {}; const loose = {}; const folded = {};
  for (const [no, m] of Object.entries(S.members).sort(([a], [b]) => sortNo(a, b))) {
    if (m.ign && !(m.ign in exact)) exact[m.ign] = no;
    for (const k of memberKeys(m)) if (!(k in loose)) loose[k] = no;
    for (const k of [foldName(m.ign), foldName(m.norm)]) if (k && !(k in folded)) folded[k] = no;
  }
  return (name) => exact[name] || loose[nameKey(name)] || folded[foldName(name)] || '';
}

/** Class each member played in that war (`date` is the war day), looked up by member number in the party planner:
 *  the lineup saved by Confirm Party, else the board if it still holds that war (see boardJobs). Members found in
 *  neither get their preferred class, marked as a guess. Returns {jobs, from} with `from` naming the source. */
async function playedJobs(war, date) {
  const got = (await getDoc(doc(db, 'lineups', `${war}_${date}`)).catch(() => null))?.data()?.jobs;
  if (got) return { jobs: got, from: 'confirmed party' };
  return boardJobs(S.boards[war], war, date) || { jobs: {}, from: '' };
}

async function readFile(file, view) {
  const info = statsFileInfo(file.name);
  if (!info) { toast(`"${file.name}" does not say which war it is. Name it woe_YYYY-MM-DD.csv or woc_YYYY-MM-DD.csv.`, 'error'); return; }
  const { cols, rows, dupes, missing } = parseStatsCsv(await file.text());
  if (missing.length) { toast(`Not a war result file: no ${missing.join(', ')} column.`, 'error'); return; }
  if (!rows.length) { toast('The file has no players.', 'error'); return; }
  await makeDraft(view, info, { cols, rows, dupes, fileName: file.name, source: 'csv' });
}

/** Class played that day, from the party planner (`played`: {no: class}); else the member's preferred class, a guess. */
function setJob(r, war, played) {
  const m = S.members[r.no];
  r.job = (r.no && played[r.no]) || ''; r.from = r.job ? 'party' : '';
  r.notIn = !!(r.no && !played[r.no] && Object.keys(played).length); // a member who was not in that day's party
  if (!r.job && m) { r.job = defaultJob({ ...m, jobs: m.jobs || [] }, war); r.from = r.job ? 'guess' : ''; }
}

/** The check before saving, from a CSV or from screenshots: each player matched to a member and given the class played
 *  that day. Screenshot rows come with Gemini's member number (`no`) and the name as read (`read`); the number is kept
 *  when that member exists, and marked `ai` when the app's own name match would not have found the same member. */
async function makeDraft(view, info, { cols, rows, dupes, fileName, source }) {
  // The file may be dated the day after the war (exported the next morning): classes come from the war day itself.
  const warDay = warDayOf(info.war, info.date);
  const { jobs: played, from } = await playedJobs(info.war, warDay); const find = matcher();
  rows.forEach((r) => {
    const own = find(r.read || r.name); const m = r.no && S.members[r.no];
    // Gemini's member is taken only when the names agree once folded; otherwise it is offered, never applied.
    if (m && (own === r.no || sameName(r.read || r.name, m.ign) || (m.norm && sameName(r.read || r.name, m.norm)))) {
      r.ai = own !== r.no; r.name = m.ign || r.name;
    } else { if (m && own !== r.no) r.suggest = r.no; r.no = own; if (r.no) r.name = S.members[r.no].ign || r.name; }
    setJob(r, info.war, played);
  });
  const replaces = (saved[info.war] || []).some((s) => s.date === info.date);
  draft = { ...info, warDay, played, fromParty: Object.keys(played).length > 0 ? from : '', fileName, cols, rows, dupes, replaces, source };
  location.hash === `#/stats/${info.war}` ? renderStats(view, info.war) : (location.hash = `#/stats/${info.war}`);
}

// Screenshots of the in-game battle report, read by Gemini through tools/stats-reader (a Cloudflare Worker holding the
// key; its address is set in Admin → Screenshot reader). One request per picture, three at a time, retried while
// Google is busy. Gemini also matches each player to a member: decorated in-game names ("★RђiпO★") are compared
// with the Members list sent along, and a player it cannot clearly place comes back without a number.
const SHOT_SCHEMA = { type: 'OBJECT', properties: {
  columns: { type: 'ARRAY', items: { type: 'STRING' } },
  rows: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    name: { type: 'STRING' }, no: { type: 'STRING', nullable: true }, values: { type: 'ARRAY', items: { type: 'NUMBER', nullable: true } },
  }, required: ['name', 'no', 'values'] } } }, required: ['columns', 'rows'] };
const shotPrompt = (members) => `This is a screenshot of a guild war result table from the game Ragnarok Origin.
Read every player row into JSON, top to bottom.
- columns: the column headers exactly as shown, left to right, without "Player name".
- Leave out the highlighted row pinned at the very bottom (the viewer's own) and rows cut off at the top or bottom edge.
- name: the player name exactly as shown, every decoration and symbol kept.
- no: the member number from MEMBERS below whose name is the same player. In-game names add decoration (stars, hearts,
  symbols, look-alike letters from other alphabets, prefixes), so compare the letters a player would type. Give null when no
  member is clearly the same player. Never pick a member only because the name is similar; a wrong member is worse than null.
- values: one per column, a number without separators, or null when the cell is hidden or unreadable. Never guess.
MEMBERS (number: in-game name, normalised name in brackets):
${members}`;
const sleep = (ms, signal) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Cancelled', 'AbortError')); });
});

function readShots(files, view, war) {
  files = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const today = isoDate(bangkokToday());
  const dlg = document.createElement('dialog'); dlg.className = 'shots';
  dlg.innerHTML = `<header><h2>Read screenshots</h2><button class="x" aria-label="Close">${CLOSE}</button></header>
    <div class="sh-body"><p class="hint">Pictures of the battle report, scrolled top to bottom; overlapping pictures and your own pinned row are counted once.
      Gemini reads each picture and matches the names to Members. Nothing is saved until you check the result and save it.</p>
      <div class="row"><label>War <select name="war">${['woe', 'woc'].map((w) => `<option value="${w}" ${w === war ? 'selected' : ''}>${WAR[w]}</option>`).join('')}</select></label>
        <label>War date <input type="date" name="date" required max="${today}" value="${warDayOf(war, today)}"></label></div>
      <ol class="sh-list">${files.map((f, i) => `<li data-f="${i}"><span class="fn">${esc(f.name)}</span><span class="st">Waiting</span></li>`).join('')}</ol>
      <p class="res err" role="alert"></p></div>
    <div class="actions"><span class="sh-prog" role="status"></span><button class="btn ghost" id="sh-cancel">Cancel</button>
      <button class="btn primary" id="sh-go">Read ${files.length} screenshot${files.length === 1 ? '' : 's'}</button></div>`;
  document.body.append(dlg); dlg.showModal();
  const ctl = new AbortController();
  dlg.addEventListener('close', () => { ctl.abort(); dlg.remove(); });
  dlg.querySelector('.x').onclick = () => dlg.close();
  dlg.querySelector('#sh-cancel').onclick = () => dlg.close();
  const f = { war: dlg.querySelector('[name=war]'), date: dlg.querySelector('[name=date]') };
  f.war.onchange = () => { f.date.value = warDayOf(f.war.value, today); };
  const status = (i, text, cls = '') => { const li = dlg.querySelector(`[data-f="${i}"]`); li.className = cls; li.querySelector('.st').textContent = text; };
  dlg.querySelector('#sh-go').onclick = async (e) => {
    const go = e.currentTarget; const err = dlg.querySelector('.res'); err.textContent = '';
    if (!f.date.value) { err.textContent = 'Choose the war date.'; return; }
    go.disabled = true; f.war.disabled = true; f.date.disabled = true;
    const members = Object.entries(S.members).sort(([a], [b]) => sortNo(a, b))
      .map(([no, m]) => `${no}: ${m.ign}${m.norm && nameKey(m.norm) !== nameKey(m.ign) ? ` (${m.norm})` : ''}`).join('\n');
    const url = `${S.reader.url.replace(/\/$/, '')}/?project=${encodeURIComponent(app.options.projectId)}`;
    const results = []; let done = 0; let next = 0;
    const prog = () => { dlg.querySelector('.sh-prog').textContent = `Read ${done} of ${files.length}`; };
    const one = async (i) => {
      status(i, 'Reading…', 'busy');
      const data = (await webp(files[i], 2000, 0.85)).split(',')[1];
      const body = JSON.stringify({ contents: [{ parts: [{ text: shotPrompt(members) }, { inline_data: { mime_type: 'image/webp', data } }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SHOT_SCHEMA, temperature: 0 } });
      for (let t = 0; ; t++) {
        const token = await auth.currentUser.getIdToken();
        let res;
        try { res = await fetch(url, { method: 'POST', body, signal: ctl.signal, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } }); }
        catch (x) { if (x.name === 'AbortError' || t >= 3) throw x; await sleep(4000, ctl.signal); continue; }
        // Google's free tier is often busy for a moment (429, 503): wait and try again.
        if ((res.status === 429 || res.status >= 500) && t < 5) { status(i, `Google is busy, trying again (${t + 1})…`, 'busy'); await sleep(5000 * 2 ** t, ctl.signal); continue; }
        if (res.status === 401 || res.status === 403) throw new Error('This account may not use the screenshot reader. Sign out and in again, or ask an admin.');
        if (!res.ok) throw new Error(`The reader answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const text = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error('Gemini gave no answer for this picture.');
        const out = JSON.parse(text); results[i] = out; done++; prog();
        status(i, `${out.rows.length} player${out.rows.length === 1 ? '' : 's'}`, 'ok');
        return;
      }
    };
    prog();
    const worker = async () => { while (next < files.length) { const i = next++; try { await one(i); } catch (x) { status(i, 'Failed', 'bad'); throw x; } } };
    try {
      await Promise.all([worker(), worker(), worker()]);
      const merged = mergeShots(results);
      if (!merged.rows.length) throw new Error('No players were found in these pictures.');
      const info = { war: f.war.value, date: f.date.value };
      await makeDraft(view, info, { cols: merged.cols, rows: merged.rows, dupes: [], fileName: `${files.length} screenshot${files.length === 1 ? '' : 's'}`, source: 'screenshots' });
      dlg.close();
    } catch (x) {
      if (x.name === 'AbortError') return;
      ctl.abort(); err.textContent = `Not read: ${x.message}`;
      go.disabled = false; f.war.disabled = false; f.date.disabled = false; go.textContent = 'Try again';
    }
  };
}

const jobImg = (job, px = 28) => (job ? `<img class="sj" src="${icon(job)}" alt="${esc(job)}" title="${esc(job)}" width="${px}" height="${px}">` : '<span class="sj none" title="Class unknown">?</span>');

// Every column sorts. Keys: rank, name, job, no (member number) and c:<column key> for the file's own columns, so a
// column the game names "Job" or "Name" never clashes. Empty values sort last in either direction.
const statKey = (c) => `c:${c.key}`;
function sortRows(rows, cols) {
  if (!(sort.key in LABEL) && !cols.some((c) => statKey(c) === sort.key)) sort = { key: 'rank', dir: 1 };
  const k = sort.key; const num = (no) => (/^M/i.test(no) ? 1e6 : 0) + (parseInt(no.replace(/\D/g, ''), 10) || 0);
  const val = (r) => (k === 'rank' ? r.rank : k === 'name' ? r.name : k === 'job' ? r.job || null : k === 'no' ? (r.no ? num(r.no) : null)
    : r.v?.[k.slice(2)] ?? null);
  return rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const x = val(a.r); const y = val(b.r);
    if ((x === null) !== (y === null)) return x === null ? 1 : -1;
    const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return sort.dir * c || a.r.rank - b.r.rank;
  });
}
const label = (k, cols) => LABEL[k] || cols.find((c) => statKey(c) === k)?.label || k;
const th = (k, cols, n = !(k in LABEL)) => `<th scope="col" class="${n ? 'n' : ''}" aria-sort="${sort.key === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}">
  <button class="sorth" data-sort="${esc(k)}">${esc(label(k, cols))}<span class="arr">${sort.key === k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</span></button></th>`;

function draftView() {
  // Every column of the file is saved; only the shown ones (SHOWN_COLS in logic.js) are listed here.
  const d = { ...draft, cols: shownCols(draft.cols, draft.war) }; const all = S.classes.map((c) => c.name);
  const unknown = d.rows.filter((r) => !r.no).length; const guessed = d.rows.filter((r) => r.from === 'guess').length;
  const aiN = d.rows.filter((r) => r.ai).length;
  const empty = d.rows.reduce((n, r) => n + d.cols.filter((c) => r.v[c.key] === null || r.v[c.key] === undefined).length, 0);
  const memberOpts = Object.entries(S.members).sort(([a], [b]) => sortNo(a, b)).map(([no, m]) => `<option value="#${esc(no)} ${esc(m.ign)}">`).join('');
  const opts = (r) => {
    const list = r.no ? [...new Set([...(S.members[r.no]?.jobs || []), ...(r.job ? [r.job] : [])])] : all;
    return `<option value="">–</option>${list.map((j) => `<option ${j === r.job ? 'selected' : ''}>${esc(j)}</option>`).join('')}`;
  };
  return `<section class="st-draft" aria-labelledby="st-dh">
    <div class="bar"><h2 id="st-dh">Check before saving: ${WAR[d.war]} ${esc(fmtDate(d.date))}</h2><span class="sp"></span>
      <button class="btn ghost" id="st-cancel">Cancel</button><button class="btn primary" id="st-save">${d.replaces ? 'Replace saved result' : 'Save to database'}</button></div>
    <p class="hint">${esc(d.fileName)}${d.source === 'screenshots' ? ' read by Gemini' : ''} · ${d.rows.length} players · ${unknown} not in Members${aiN ? ` · ${aiN} matched by Gemini (marked <b class="ai">AI</b>)` : ''}${empty ? ` · <b class="err">${empty} empty cell${empty === 1 ? '' : 's'}</b> to fill or leave` : ''} · ${d.fromParty
      ? `classes from the ${WAR[d.war]} ${esc(d.fromParty)} of <b>${esc(fmtDate(d.warDay))}</b>`
      : `<b class="err">the party planner no longer holds the ${WAR[d.war]} party of ${esc(fmtDate(d.warDay))}, so classes are guessed</b>`} · ${guessed} class${guessed === 1 ? '' : 'es'} guessed from preferences (marked <b class="guess">guess</b>)${d.dupes.length ? ` · listed twice, first row kept: ${d.dupes.map(esc).join(', ')}` : ''}${d.replaces ? ' · <b class="err">replaces the result already saved for this date</b>' : ''}</p>
    <div class="table-wrap"><table class="st-table"><thead><tr>${['rank', 'name', 'job', 'no'].map((k) => th(k, d.cols)).join('')}
      ${d.cols.map((c) => th(statKey(c), d.cols)).join('')}</tr></thead>
      <tbody>${sortRows(d.rows, d.cols).map(({ r, i }) => `<tr class="${r.no ? '' : 'nomem'}"><td class="num">${r.rank}</td><td class="ign">${esc(r.name)}${r.read && r.read !== r.name ? `<span class="nrm" title="Name as read from the screenshot">${esc(r.read)}</span>` : ''}</td>
        <td class="cls"><span class="pick">${jobImg(r.job)}<select data-i="${i}" aria-label="Class of ${esc(r.name)}">${opts(r)}</select>${r.from === 'guess' ? '<b class="guess">guess</b>' : ''}</span></td>
        <td class="mem"><input list="st-mem" data-m="${i}" value="${r.no ? `#${esc(r.no)} ${esc(S.members[r.no]?.ign || '')}` : ''}" placeholder="Not in Members" aria-label="Member for ${esc(r.name)}">${r.ai ? '<b class="ai" title="Matched by Gemini, not by the name: check it">AI</b>' : ''}${!r.no && r.suggest && S.members[r.suggest] ? `<button type="button" class="link sug" data-sug="${i}" title="Gemini picked this member, but the names do not look alike">Gemini: #${esc(r.suggest)} ${esc(S.members[r.suggest].ign)}?</button>` : ''}${r.notIn ? ' <small>not in the party</small>' : ''}</td>
        ${d.cols.map((c) => { const v = r.v[c.key] ?? null; return `<td class="num n"><input type="number" min="0" step="any" class="nin${v === null ? ' miss' : ''}" data-v="${i}|${esc(c.key)}" value="${v ?? ''}" aria-label="${esc(c.label)} of ${esc(r.name)}"></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
    <datalist id="st-mem">${memberOpts}</datalist></section>`;
}

// Search and filter bar: a row stays when its name or #number holds the search text and its member fits the filters,
// classes judged by the class played that day. Players not in Members only show while no filter is in use.
const keep = (r) => {
  const t = q.trim().toLowerCase();
  return (!t || r.name.toLowerCase().includes(t) || (r.no && `#${r.no}`.toLowerCase().includes(t.replace(/^#?/, '#'))))
    && matches(S.members[r.no], r.job);
};
function sheet(rec) {
  const cols = shownCols(rec.cols || [], rec.war); const rows = sortRows(rec.rows.filter(keep), cols).map(({ r }) => r);
  return `<div class="st-sheet" id="st-sheet">
    <header><img src="logo.png" alt="" width="72" height="72"><div><p class="st-t"><span>LEGENDS</span> ${WAR[rec.war].toUpperCase()} STATISTICS</p>
      <p class="st-k">${esc(fmtDate(rec.date))} · ${rows.length === rec.rows.length ? '' : `${rows.length} of `}${rec.rows.length} players</p></div></header>
    <table class="st-table"><thead><tr>${['rank', 'name', 'job'].map((k) => th(k, cols)).join('')}${cols.map((c) => th(statKey(c), cols)).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><td class="num">${r.rank}</td><td class="ign">${esc(r.name)}${r.no ? ` <small>#${esc(r.no)}</small>` : ''}</td>
      <td class="cls">${jobImg(r.job)}</td>${cols.map((c) => `<td class="num n">${fmtNum(r.v?.[c.key])}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${3 + cols.length}" class="empty-note">No player matches. Clear the search and filters.</td></tr>`}</tbody></table></div>`;
}

/** `cached`: redraw from what was loaded last (sorting), without reading the database again. */
export async function renderStats(view, war, cached = false) {
  if (!view.querySelector('.stats')) view.innerHTML = '<p class="loading">Loading statistics…</p>';
  let got = cached && saved[war];
  if (!got) {
    try { got = await load(war); } catch (e) { view.innerHTML = `<p class="err" role="alert">Could not load statistics: ${esc(e.message)}</p>`; return; }
    if (location.hash !== `#/stats/${war}`) return; // the officer moved on while this loaded
  }
  saved[war] = got;
  if (!got.some((s) => s.date === picked[war])) picked[war] = got[0]?.date || '';
  const rec = got.find((s) => s.date === picked[war]);
  const showDraft = draft && draft.war === war;
  view.innerHTML = `<section class="stats">
    <div class="bar"><h1>${WAR[war]} Statistics</h1>
      <span class="sp"></span>
      ${got.length ? `<label>War date <select id="st-date">${got.map((s) => `<option value="${s.date}" ${s.date === picked[war] ? 'selected' : ''}>${esc(fmtDate(s.date))}</option>`).join('')}</select></label>` : ''}
      <label class="btn primary upl">Upload CSV<input type="file" id="st-file" accept=".csv,text/csv" class="vh"></label>
      ${S.reader?.url ? '<label class="btn ghost upl">Upload screenshots<input type="file" id="st-shots" accept="image/*" multiple class="vh"></label>' : ''}
      ${rec && !showDraft ? '<button class="btn gold" id="st-png">Download PNG</button>' : ''}
      ${rec && !showDraft && S.me?.role === 'admin' ? '<button class="btn danger" id="st-del">Delete</button>' : ''}</div>
    <p class="hint">Upload the result file from the game, named <code>woe_YYYY-MM-DD.csv</code> or <code>woc_YYYY-MM-DD.csv</code>: the name says which war and which day.
      Players are matched to Members by name; the class is the one they played in that war's confirmed party (a file dated the day after a war counts for that war).
      ${S.reader?.url ? 'Or upload the battle report screenshots (about 10): Gemini reads them and matches decorated names to Members.' : ''}</p>
    ${showDraft ? draftView() : rec ? `<div class="st-find"><label>Search <input type="search" id="st-q" placeholder="Player name or member number" value="${esc(q)}"></label>${filterBar()}</div>
      <div id="st-out">${sheet(rec)}</div>` : `<p class="empty-note">No ${WAR[war]} result saved yet. Upload a CSV to start.</p>`}</section>`;

  view.querySelector('#st-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) readFile(f, view).catch((x) => toast(`Could not read the file: ${x.message}`, 'error')); };
  const shots = view.querySelector('#st-shots');
  if (shots) shots.onchange = () => { const fs = [...shots.files]; shots.value = ''; if (fs.length) readShots(fs, view, war); };
  const date = view.querySelector('#st-date');
  if (date) date.onchange = () => { picked[war] = date.value; renderStats(view, war); };
  const wireSort = () => view.querySelectorAll('[data-sort]').forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.sort;
      // Text columns, rank, member number and deaths read best low to high; every other number high to low.
      sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: k in LABEL || k === 'c:death' ? 1 : -1 };
      renderStats(view, war, true);
      view.querySelector(`[data-sort="${CSS.escape(k)}"]`)?.focus();
    };
  });
  wireSort();
  if (showDraft) {
    view.querySelectorAll('.st-draft select[data-i]').forEach((s) => {
      s.onchange = () => {
        const r = draft.rows[s.dataset.i]; r.job = s.value; r.from = 'set';
        s.previousElementSibling.outerHTML = jobImg(r.job); s.parentElement.querySelector('.guess')?.remove();
      };
    });
    // Redrawn after the event: the input being replaced fires blur (and change) while innerHTML is still being set.
    const setMember = (r, no) => {
      r.no = no; r.name = no ? S.members[no].ign || r.name : r.read || r.name; r.ai = false; delete r.suggest;
      setJob(r, draft.war, draft.played); setTimeout(() => draft && renderStats(view, war, true));
    };
    // Member: pick from the list ("#12 Name") or clear it; the class follows that day's party again.
    view.querySelectorAll('.st-draft input[data-m]').forEach((inp) => {
      inp.onchange = () => {
        const r = draft.rows[inp.dataset.m]; const t = inp.value.trim();
        const no = (t.match(/^#?\s*(M?\d+)/i)?.[1] || '').replace(/^m/, 'M');
        if (t && !S.members[no]) { toast('Pick a member from the list, or clear the box for someone not in Members.', 'error'); inp.value = r.no ? `#${r.no} ${S.members[r.no]?.ign || ''}` : ''; return; }
        setMember(r, t ? no : '');
      };
    });
    view.querySelectorAll('.st-draft [data-sug]').forEach((b) => { b.onclick = () => { const r = draft.rows[b.dataset.sug]; setMember(r, r.suggest); }; });
    view.querySelectorAll('.st-draft input[data-v]').forEach((inp) => {
      inp.onchange = () => {
        const [i, k] = inp.dataset.v.split('|'); const n = inp.value === '' ? null : Number(inp.value);
        draft.rows[i].v[k] = Number.isFinite(n) ? n : null; inp.classList.toggle('miss', draft.rows[i].v[k] === null);
      };
    });
    view.querySelector('#st-cancel').onclick = () => { draft = null; renderStats(view, war); };
    view.querySelector('#st-save').onclick = async (e) => {
      const d = draft; const btn = e.currentTarget;
      if (d.replaces && !confirm(`Replace the ${WAR[d.war]} result saved for ${fmtDate(d.date)}?`)) return;
      btn.disabled = true; btn.textContent = 'Saving…';
      try {
        await setDoc(doc(db, 'stats', `${d.war}_${d.date}`), {
          war: d.war, date: d.date, warDay: d.warDay, fileName: d.fileName, at: Date.now(), by: S.me?.username || S.user?.email || '',
          source: d.source || 'csv', cols: d.cols, rows: d.rows.map(({ from, notIn, ai, suggest, ...r }) => r),
        });
        toast(`Saved ${WAR[d.war]} ${fmtDate(d.date)}: ${d.rows.length} players.`);
        draft = null; picked[war] = d.date; renderStats(view, war);
      } catch (x) { toast(`Not saved: ${x.message}`, 'error'); btn.disabled = false; btn.textContent = 'Save to database'; }
    };
    return;
  }
  if (rec) {
    const out = view.querySelector('#st-out');
    const redraw = () => { out.innerHTML = sheet(rec); wireSort(); };
    view.querySelector('#st-q').oninput = (e) => { q = e.target.value; redraw(); };
    wireFilters(view, redraw);
  }
  const del = view.querySelector('#st-del');
  if (del) del.onclick = async () => {
    if (!confirm(`Delete the ${WAR[war]} result of ${fmtDate(rec.date)}? It cannot be undone.`)) return;
    try { await deleteDoc(doc(db, 'stats', rec.id)); picked[war] = ''; renderStats(view, war); } catch (x) { toast(`Not deleted: ${x.message}`, 'error'); }
  };
  const png = view.querySelector('#st-png');
  if (png) png.onclick = async () => {
    png.disabled = true; png.textContent = 'Drawing…';
    try {
      const node = view.querySelector('#st-sheet');
      await Promise.all([...node.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
      let fontEmbedCSS = '';
      try { fontEmbedCSS = await fontCSS([...new Set(node.textContent)].join(''), ['Montserrat:ital,wght@1,900']); } catch { /* system fonts */ }
      node.classList.add('drawing'); // hides the sort arrows in the image
      const blob = await window.htmlToImage.toBlob(node, { pixelRatio: 2, fontEmbedCSS, backgroundColor: '#fff' }).finally(() => node.classList.remove('drawing'));
      if (!blob) throw new Error('The image could not be drawn.');
      download(blob, `${WAR[war]}_Stats_${rec.date}.png`);
    } catch (x) { toast(`Could not draw the image: ${x.message}`, 'error'); }
    png.disabled = false; png.textContent = 'Download PNG';
  };
}
