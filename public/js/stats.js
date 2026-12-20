import { db, collection, query, where, getDocs, getDoc, doc, setDoc, deleteDoc } from './firebase.js';
import { S, esc, icon, toast, memberKeys, nameKey, defaultJob, sortNo } from './data.js';
import { statsFileInfo, parseStatsCsv, warDayOf, boardJobs, shownCols } from './logic.js';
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

/** Member no for a player name: exact in-game name first, then the loose name match used for pasted lists. */
function matcher() {
  const exact = {}; const loose = {};
  for (const [no, m] of Object.entries(S.members).sort(([a], [b]) => sortNo(a, b))) {
    if (m.ign && !(m.ign in exact)) exact[m.ign] = no;
    for (const k of memberKeys(m)) if (!(k in loose)) loose[k] = no;
  }
  return (name) => exact[name] || loose[nameKey(name)] || '';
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
  // The file may be dated the day after the war (exported the next morning): classes come from the war day itself.
  const warDay = warDayOf(info.war, info.date);
  const { jobs: played, from } = await playedJobs(info.war, warDay); const find = matcher();
  rows.forEach((r) => {
    r.no = find(r.name); const m = S.members[r.no];
    r.job = (r.no && played[r.no]) || ''; r.from = r.job ? 'party' : '';
    if (r.no && !played[r.no] && Object.keys(played).length) r.notIn = true; // a member who was not in that day's party
    if (!r.job && m) { r.job = defaultJob({ ...m, jobs: m.jobs || [] }, info.war); r.from = r.job ? 'guess' : ''; }
  });
  const replaces = (saved[info.war] || []).some((s) => s.date === info.date);
  draft = { ...info, warDay, fromParty: Object.keys(played).length > 0 ? from : '', fileName: file.name, cols, rows, dupes, replaces };
  location.hash === `#/stats/${info.war}` ? renderStats(view, info.war) : (location.hash = `#/stats/${info.war}`);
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
  const opts = (r) => {
    const list = r.no ? [...new Set([...(S.members[r.no]?.jobs || []), ...(r.job ? [r.job] : [])])] : all;
    return `<option value="">–</option>${list.map((j) => `<option ${j === r.job ? 'selected' : ''}>${esc(j)}</option>`).join('')}`;
  };
  return `<section class="st-draft" aria-labelledby="st-dh">
    <div class="bar"><h2 id="st-dh">Check before saving: ${WAR[d.war]} ${esc(fmtDate(d.date))}</h2><span class="sp"></span>
      <button class="btn ghost" id="st-cancel">Cancel</button><button class="btn primary" id="st-save">${d.replaces ? 'Replace saved result' : 'Save to database'}</button></div>
    <p class="hint">${esc(d.fileName)} · ${d.rows.length} players · ${unknown} not in Members · ${d.fromParty
      ? `classes from the ${WAR[d.war]} ${esc(d.fromParty)} of <b>${esc(fmtDate(d.warDay))}</b>`
      : `<b class="err">the party planner no longer holds the ${WAR[d.war]} party of ${esc(fmtDate(d.warDay))}, so classes are guessed</b>`} · ${guessed} class${guessed === 1 ? '' : 'es'} guessed from preferences (marked <b class="guess">guess</b>)${d.dupes.length ? ` · listed twice, first row kept: ${d.dupes.map(esc).join(', ')}` : ''}${d.replaces ? ' · <b class="err">replaces the result already saved for this date</b>' : ''}</p>
    <div class="table-wrap"><table class="st-table"><thead><tr>${['rank', 'name', 'job', 'no'].map((k) => th(k, d.cols)).join('')}
      ${d.cols.map((c) => th(statKey(c), d.cols)).join('')}</tr></thead>
      <tbody>${sortRows(d.rows, d.cols).map(({ r, i }) => `<tr class="${r.no ? '' : 'nomem'}"><td class="num">${r.rank}</td><td class="ign">${esc(r.name)}</td>
        <td class="cls"><span class="pick">${jobImg(r.job)}<select data-i="${i}" aria-label="Class of ${esc(r.name)}">${opts(r)}</select>${r.from === 'guess' ? '<b class="guess">guess</b>' : ''}</span></td>
        <td>${r.no ? `#${esc(r.no)}${r.notIn ? ' <small>not in the party</small>' : ''}` : '<small>not in Members</small>'}</td>
        ${d.cols.map((c) => `<td class="num n">${fmtNum(r.v[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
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
      ${rec && !showDraft ? '<button class="btn gold" id="st-png">Download PNG</button>' : ''}
      ${rec && !showDraft && S.me?.role === 'admin' ? '<button class="btn danger" id="st-del">Delete</button>' : ''}</div>
    <p class="hint">Upload the result file from the game, named <code>woe_YYYY-MM-DD.csv</code> or <code>woc_YYYY-MM-DD.csv</code>: the name says which war and which day.
      Players are matched to Members by name; the class is the one they played in that war's confirmed party (a file dated the day after a war counts for that war).</p>
    ${showDraft ? draftView() : rec ? `<div class="st-find"><label>Search <input type="search" id="st-q" placeholder="Player name or member number" value="${esc(q)}"></label>${filterBar()}</div>
      <div id="st-out">${sheet(rec)}</div>` : `<p class="empty-note">No ${WAR[war]} result saved yet. Upload a CSV to start.</p>`}</section>`;

  view.querySelector('#st-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) readFile(f, view).catch((x) => toast(`Could not read the file: ${x.message}`, 'error')); };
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
    view.querySelector('#st-cancel').onclick = () => { draft = null; renderStats(view, war); };
    view.querySelector('#st-save').onclick = async (e) => {
      const d = draft; const btn = e.currentTarget;
      if (d.replaces && !confirm(`Replace the ${WAR[d.war]} result saved for ${fmtDate(d.date)}?`)) return;
      btn.disabled = true; btn.textContent = 'Saving…';
      try {
        await setDoc(doc(db, 'stats', `${d.war}_${d.date}`), {
          war: d.war, date: d.date, warDay: d.warDay, fileName: d.fileName, at: Date.now(), by: S.me?.username || S.user?.email || '',
          cols: d.cols, rows: d.rows.map(({ from, notIn, ...r }) => r),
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
