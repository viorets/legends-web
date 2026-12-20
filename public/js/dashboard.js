import { db, collection, getDocs } from './firebase.js';
import { S, esc, icon } from './data.js';
import { aggregateStats, shownCols } from './logic.js';
import { filterBar, wireFilters, matches, filterClasses } from './filters.js';

// Statistics → Dashboard: every saved war result (stats/*), one row per player across wars, joined by member number.
// Summary tiles and top-5 cards above the table; every column sorts; a player's row opens their war-by-war history.
const WAR = { woe: 'WoE', woc: 'WoC' };
const SCOPES = { all: 'All', woe: 'WoE', woc: 'WoC' };
// Column order when WoE and WoC are shown together: shared columns first, then WoE's, then WoC's; unknown ones last.
const ORDER = ['kill', 'assist', 'death', 'resurrect', 'expel', 'damage', 'healing', 'emperiumdmg', 'shardsacquired', 'capturetime'];
const rankCol = (k) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
const fmtDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDay = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const monthName = (m) => new Date(`${m}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const fmt = (n) => (n === null || n === undefined ? '–' : Math.abs(n) >= 100 || Number.isInteger(n) ? Math.round(n).toLocaleString('en-US') : n.toFixed(1));
// Big numbers in tiles and top cards: 4.94B, 2.7M, 12.3K.
const short = (n) => (n === null || n === undefined ? '–' : Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}M`
  : Math.abs(n) >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : fmt(n));

let records = null; // every stats doc, reloaded on each visit
// period: '' all time, 'm:YYYY-MM' a month, 'w:woe_YYYY-MM-DD' one war.
const st = { scope: 'all', period: '', mode: 'sum', q: '', sort: { key: '', dir: -1 }, open: new Set() };

const value = (p, k) => (p.n[k] ? (st.mode === 'avg' ? p.sum[k] / p.n[k] : p.sum[k]) : null);
const jobImg = (job, px = 24) => (job ? `<img class="sj" src="${icon(job)}" alt="${esc(job)}" title="${esc(job)}" width="${px}" height="${px}">` : '<span class="sj none" title="Class unknown">?</span>');

function chosen() {
  const [kind, v] = [st.period.slice(0, 2), st.period.slice(2)];
  return records.filter((r) => (st.scope === 'all' || r.war === st.scope)
    && (!st.period || (kind === 'm:' ? r.date.startsWith(v) : `${r.war}_${r.date}` === v)));
}

/** Search and the shared filter bar. Classes count any class the player played; non-members show only with no filter. */
function keep(p) {
  const t = st.q.trim().toLowerCase();
  if (t && !p.name.toLowerCase().includes(t) && !(p.no && `#${p.no}`.includes(t.replace(/^#?/, '#')))) return false;
  const m = S.members[p.no]; const played = Object.keys(p.jobs);
  return filterClasses().length && played.length ? played.some((j) => matches(m, j)) : matches(m);
}

function sorted(players, cols) {
  const keys = ['name', 'main', 'wars', ...cols.map((c) => `c:${c.key}`)];
  if (!keys.includes(st.sort.key)) st.sort = { key: cols.some((c) => c.key === 'kill') ? 'c:kill' : 'wars', dir: -1 };
  const k = st.sort.key;
  const val = (p) => (k === 'name' ? p.name : k === 'main' ? p.main || null : k === 'wars' ? p.wars : value(p, k.slice(2)));
  return [...players].sort((a, b) => {
    const x = val(a); const y = val(b);
    if ((x === null) !== (y === null)) return x === null ? 1 : -1; // empty last either way
    const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return st.sort.dir * c || a.name.localeCompare(b.name);
  });
}

function tiles(agg, recs) {
  const kill = agg.cols.some((c) => c.key === 'kill');
  const total = agg.players.reduce((s, p) => s + (p.sum.kill || 0), 0);
  const mvp = kill && [...agg.players].sort((a, b) => (b.sum.kill || 0) - (a.sum.kill || 0))[0];
  const first = recs[0]?.date; const last = recs.at(-1)?.date;
  const tile = (k, v, sub) => `<div class="kpi"><span class="kpi-k">${k}</span><b class="kpi-v">${v}</b><span class="kpi-s">${sub}</span></div>`;
  return `<div class="kpis">
    ${tile('Wars', recs.length, `${agg.wars.woe || 0} WoE · ${agg.wars.woc || 0} WoC${first ? `<br>${esc(fmtDate(first))}${first !== last ? ` – ${esc(fmtDate(last))}` : ''}` : ''}`)}
    ${tile('Players', agg.players.length, `${agg.players.filter((p) => p.no).length} members · ${agg.players.filter((p) => !p.no).length} not in Members`)}
    ${tile('Total kills', kill ? short(total) : '–', kill ? `${fmt(total / Math.max(1, recs.length))} per war` : 'No Kill column')}
    ${tile('Most kills', mvp ? `<span class="kpi-who">${jobImg(mvp.main, 28)}${esc(mvp.name)}</span>` : '–', mvp ? `${fmt(mvp.sum.kill)} kills in ${mvp.wars} war${mvp.wars === 1 ? '' : 's'}` : '')}
  </div>`;
}

/** Top 5 per key column, by the current Totals / Per war choice; the bar is the value against the leader's. */
function tops(agg, players) {
  const cards = agg.cols.slice(0, 4).map((c) => {
    const top = players.filter((p) => p.n[c.key]).sort((a, b) => value(b, c.key) - value(a, c.key)).slice(0, 5);
    const max = top.length ? value(top[0], c.key) : 0;
    return `<section class="top5"><h3>${esc(c.label)}<small>${st.mode === 'avg' ? 'per war' : 'total'}</small></h3>
      <ol>${top.map((p, i) => `<li><span class="r">${i + 1}</span>${jobImg(p.main, 22)}<span class="nm" title="${esc(p.name)}">${esc(p.name)}</span>
        <b class="v" title="${fmt(value(p, c.key))}">${short(value(p, c.key))}</b>
        <span class="track" aria-hidden="true"><span style="width:${max > 0 ? Math.max(2, (100 * value(p, c.key)) / max) : 0}%"></span></span></li>`).join('')
      || '<li class="none">No values yet.</li>'}</ol></section>`;
  });
  return cards.length ? `<div class="tops">${cards.join('')}</div>` : '';
}

function table(agg, players) {
  const cols = agg.cols; const rows = sorted(players, cols);
  const th = (k, text, n) => `<th scope="col" class="${n ? 'n' : ''}" aria-sort="${st.sort.key === k ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none'}">
    <button class="sorth" data-sort="${esc(k)}">${esc(text)}<span class="arr">${st.sort.key === k ? (st.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</span></button></th>`;
  const hist = (p) => `<tr class="hist"><td colspan="${4 + cols.length}"><table class="st-table mini"><thead><tr><th scope="col">Date</th><th scope="col">War</th><th scope="col">Class</th><th scope="col" class="n">Rank</th>
      ${cols.map((c) => `<th scope="col" class="n">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${[...p.hist].reverse().map((h) => `<tr><td class="num">${esc(fmtDate(h.date))}</td><td><span class="wtag ${h.war}">${WAR[h.war]}</span></td><td>${jobImg(h.job, 22)}</td><td class="num n">${h.rank}</td>
      ${cols.map((c) => `<td class="num n">${fmt(h.v[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table></td></tr>`;
  return `<div class="table-wrap"><table class="st-table db-table"><thead><tr>${th('name', 'Player')}${th('main', 'Main class')}${th('wars', 'Wars', true)}
      ${cols.map((c) => th(`c:${c.key}`, c.label, true)).join('')}</tr></thead>
    <tbody>${rows.map((p) => {
      const others = Object.keys(p.jobs).filter((j) => j !== p.main);
      const open = st.open.has(p.id);
      return `<tr class="${p.no ? '' : 'nomem'}${open ? ' open' : ''}"><td class="ign"><button class="pl" data-open="${esc(p.id)}" aria-expanded="${open}">
          <span class="chev" aria-hidden="true"></span>${esc(p.name)}</button>${p.no ? ` <small>#${esc(p.no)}</small>` : ' <small>not in Members</small>'}</td>
        <td class="cls"><span class="mc">${jobImg(p.main)}${others.length ? `<small title="Also played: ${esc(others.join(', '))}">+${others.length}</small>` : ''}</span></td>
        <td class="num n" title="${p.woe} WoE · ${p.woc} WoC">${p.wars}</td>
        ${cols.map((c) => `<td class="num n">${fmt(value(p, c.key))}</td>`).join('')}</tr>${open ? hist(p) : ''}`;
    }).join('') || `<tr><td colspan="${3 + cols.length}" class="empty-note">No player matches. Clear the search and filters.</td></tr>`}</tbody></table></div>`;
}

export async function renderDashboard(view) {
  if (!view.querySelector('.dash')) view.innerHTML = '<p class="loading">Loading statistics…</p>';
  try { records = (await getDocs(collection(db, 'stats'))).docs.map((d) => d.data()); } catch (e) {
    view.innerHTML = `<p class="err" role="alert">Could not load statistics: ${esc(e.message)}</p>`; return;
  }
  if (location.hash !== '#/stats/all') return; // the officer moved on while this loaded
  draw(view);
}

function draw(view) {
  // Months and single wars that have a result in the chosen war type, newest first.
  const inScope = records.filter((r) => st.scope === 'all' || r.war === st.scope).sort((a, b) => b.date.localeCompare(a.date) || a.war.localeCompare(b.war));
  const months = [...new Set(inScope.map((r) => r.date.slice(0, 7)))];
  const periods = ['', ...months.map((m) => `m:${m}`), ...inScope.map((r) => `w:${r.war}_${r.date}`)];
  if (!periods.includes(st.period)) st.period = '';
  const opt = (v, text) => `<option value="${esc(v)}" ${v === st.period ? 'selected' : ''}>${esc(text)}</option>`;
  const recs = chosen().sort((a, b) => a.date.localeCompare(b.date));
  const agg = aggregateStats(recs, S.members);
  agg.cols.sort((a, b) => rankCol(a.key) - rankCol(b.key));
  // SHOWN_COLS in logic.js (table, history and top-5 cards); under All, a period holding one war type uses that war's.
  const kinds = [...new Set(recs.map((r) => r.war))];
  agg.cols = shownCols(agg.cols, st.scope === 'all' && kinds.length === 1 ? kinds[0] : st.scope);
  const seg = (name, opts, cur) => `<div class="seg" role="group" aria-label="${name}">${Object.entries(opts).map(([k, v]) =>
    `<button type="button" data-${name.toLowerCase()}="${k}" aria-pressed="${k === cur}">${v}</button>`).join('')}</div>`;
  view.innerHTML = `<section class="stats dash">
    <div class="bar"><h1>Statistics Dashboard</h1><span class="sp"></span>
      ${seg('War', SCOPES, st.scope)}
      <label>Period <select id="db-period">${opt('', 'All time')}
        ${months.length ? `<optgroup label="Month">${months.map((m) => opt(`m:${m}`, monthName(m))).join('')}</optgroup>` : ''}
        ${inScope.length ? `<optgroup label="One war">${inScope.map((r) => opt(`w:${r.war}_${r.date}`, `${WAR[r.war]} · ${fmtDay(r.date)}`)).join('')}</optgroup>` : ''}</select></label></div>
    <p class="hint">Every saved WoE and WoC result, one row per player. Players are joined by member number, so a renamed member stays one row; players not in Members are joined by name.</p>
    ${records.length ? `${tiles(agg, recs)}<div id="db-tops"></div>
      <div class="st-find"><label>Search <input type="search" id="db-q" placeholder="Player name or member number" value="${esc(st.q)}"></label>
        ${seg('Show', { sum: 'Totals', avg: 'Per war' }, st.mode)}${filterBar()}</div>
      <div id="db-out"></div>` : '<p class="empty-note">No war result saved yet. Upload a CSV in Statistics → WoE or WoC.</p>'}</section>`;
  view.querySelectorAll('[data-war]').forEach((b) => { b.onclick = () => { st.scope = b.dataset.war; draw(view); }; });
  view.querySelector('#db-period').onchange = (e) => { st.period = e.target.value; draw(view); };
  if (!records.length) return;
  const out = view.querySelector('#db-out'); const topsEl = view.querySelector('#db-tops');
  const redraw = (focusKey) => {
    const players = agg.players.filter(keep);
    topsEl.innerHTML = tops(agg, players); out.innerHTML = table(agg, players);
    out.querySelectorAll('[data-sort]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.sort;
        // Names and classes A to Z, deaths low to high; every other number high to low.
        st.sort = st.sort.key === k ? { key: k, dir: -st.sort.dir } : { key: k, dir: k === 'name' || k === 'main' || k === 'c:death' ? 1 : -1 };
        redraw(`[data-sort="${CSS.escape(k)}"]`);
      };
    });
    out.querySelectorAll('[data-open]').forEach((b) => {
      b.onclick = () => { const id = b.dataset.open; st.open.has(id) ? st.open.delete(id) : st.open.add(id); redraw(`[data-open="${CSS.escape(id)}"]`); };
    });
    if (focusKey) out.querySelector(focusKey)?.focus();
  };
  view.querySelectorAll('[data-show]').forEach((b) => {
    b.onclick = () => { st.mode = b.dataset.show; view.querySelectorAll('[data-show]').forEach((x) => x.setAttribute('aria-pressed', x === b)); redraw(); };
  });
  view.querySelector('#db-q').oninput = (e) => { st.q = e.target.value; redraw(); };
  wireFilters(view, () => redraw());
}
