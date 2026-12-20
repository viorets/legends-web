// Pure helpers with no imports, so tests/logic.test.mjs can run them in Node.

// Loose name match for pasted lists and search: case, spaces and decoration ignored.
// NFKC first so enclosed or full-width letters (ⓑ, Ｂ) count as plain ones.
export const nameKey = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^0-9a-z฀-๿぀-鿿가-힯]/g, '');

// Old party number -> new after zones change; a kept zone carries `_old` (its index in oldZones).
// Parties cut off the end of a zone have no entry.
export function partyMap(oldZones, zones) {
  const start = []; let n = 0;
  oldZones.forEach((z, i) => { start[i] = n; n += z.count; });
  const map = {}; n = 0;
  zones.forEach((z) => {
    const o = oldZones[z._old];
    if (o) for (let i = 0; i < Math.min(z.count, o.count); i++) map[start[z._old] + i + 1] = n + i + 1;
    n += z.count;
  });
  return map;
}

// Free numbers in a group, lowest first: gaps left by removed players, then the next 20 past the highest (10 for mercenaries).
export function freeNos(members, kind) {
  const nos = Object.keys(members); const merc = (n) => /^M/i.test(n); const top = (list) => Math.max(0, ...list);
  const [lo, hi, pre] = kind === 'th' ? [1, 100, '']
    : kind === 'en' ? [101, top([100, ...nos.filter((n) => !merc(n)).map(Number)]) + 20, '']
      : [1, top(nos.filter(merc).map((n) => parseInt(n.slice(1)) || 0)) + 10, 'M'];
  const out = [];
  for (let i = lo; i <= hi; i++) if (!members[pre + i]) out.push(pre + i);
  return out;
}

// Sheet short codes officers still type, from tools/sheet_to_seed.py CODES (codes that are not already the start of the name).
export const CLASS_CODES = { 'Liu Mao Xing': 'lmx', 'Ancient Artifact User': 'elf', 'Luna Danseuse': 'dancer', 'Solar Trouvere': 'bard',
  Saint: 'sa', 'Phantom Dancer': 'pd', Chronomancer: 'cm', Begetter: 'bg', 'Soul binder': 'sb', 'Blade soul': 'sbx' };

// Every party with someone in it needs one of these.
export const SUPPORT = ['Liu Mao Xing', 'Saint'];
export function noSupport(b) {
  const has = {};
  for (const [k, s] of Object.entries(b.slots || {})) { const p = k.split('_')[0]; has[p] = has[p] || SUPPORT.includes(s.job); }
  return Object.keys(has).filter((p) => !has[p]).sort((a, c) => a - c);
}

export const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Wars run on Thai time, so "today" is the Bangkok calendar day whatever the officer's own clock says.
export function bangkokToday(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Next WoE (Thursday) or WoC (Sunday) date in Bangkok, today included. */
export function nextWar(war, now = new Date()) {
  const d = bangkokToday(now); const want = war === 'woe' ? 4 : 0;
  d.setDate(d.getDate() + ((want - d.getDay() + 7) % 7));
  return d;
}

// A board's absent list belongs to one war; once that war is past, the list no longer counts.
export const currentAbsent = (b, war, now = new Date()) => (b && b.absentFor === isoDate(nextWar(war, now)) ? b.absent || [] : []);

// War days of a month ('YYYY-MM'): Thursdays for WoE, Sundays for WoC.
export function warDays(month, war) {
  const [y, m] = month.split('-').map(Number); const want = war === 'woe' ? 4 : 0; const out = [];
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    if (new Date(y, m - 1, d).getDay() === want) out.push(`${month}-${String(d).padStart(2, '0')}`);
  }
  return out;
}

// Monthly absences from absences/{war}_{date} records: one row per member with WoE and WoC dates, most absent first.
// Same code as tools/absence-report/Code.js, which emails it; tests/logic.test.mjs checks they agree.
export function absenceReport(records, members, month) {
  const recs = records.filter((r) => (r.war === 'woe' || r.war === 'woc') && r.date.startsWith(month));
  const rows = {};
  for (const r of recs) {
    // Absent = the board's list minus members an officer removed by hand (removed), plus those added by hand
    // (manual); both are { no: { note, name, by, at } }. Once each. Points: 1 from the board list; a hand-added one
    // carries its own (1 or 2, an uninformed leave is 2; entries from before points existed count 1).
    const hand = r.manual || {}; const gone = r.removed || {};
    for (const no of [...new Set([...(r.nos || []).filter((n) => !gone[n]), ...Object.keys(hand)])]) {
      if (!rows[no]) rows[no] = { no, name: (members[no] && members[no].ign) || (r.names && r.names[no]) || (hand[no] && hand[no].name) || `#${no}`, woe: [], woc: [], pts: { woe: 0, woc: 0 }, x2: [] };
      const p = hand[no] ? (hand[no].points === 2 ? 2 : 1) : 1;
      rows[no][r.war].push(r.date); rows[no].pts[r.war] += p;
      if (p === 2) rows[no].x2.push(r.date);
    }
  }
  const num = (no) => (/^M/i.test(no) ? 1e6 : 0) + parseInt(no.replace(/\D/g, ''), 10);
  const total = (x) => x.pts.woe + x.pts.woc;
  const list = Object.values(rows);
  list.forEach((x) => { x.woe.sort(); x.woc.sort(); x.x2.sort(); x.total = total(x); });
  const war = (w) => ({ days: warDays(month, w), recorded: recs.filter((r) => r.war === w).map((r) => r.date).sort() });
  // Added or removed by hand, oldest war first: the log on the Absences page (notes are not on the report).
  const hand = [];
  recs.forEach((r) => ['manual', 'removed'].forEach((kind) => Object.keys(r[kind] || {}).forEach((no) => {
    const h = r[kind][no];
    const name = (rows[no] && rows[no].name) || (members[no] && members[no].ign) || (r.names && r.names[no]) || h.name || `#${no}`;
    hand.push({ no, name, kind: kind === 'manual' ? 'add' : 'remove', points: kind === 'manual' ? (h.points === 2 ? 2 : 1) : 0, war: r.war, date: r.date, note: h.note || '', by: h.by || '', at: h.at || 0 });
  })));
  hand.sort((a, c) => a.date.localeCompare(c.date) || num(a.no) - num(c.no));
  return { woe: war('woe'), woc: war('woc'), rows: list.sort((a, c) => c.total - a.total || num(a.no) - num(c.no)), hand };
}

const byKey = ([a], [c]) => { const [p, i] = a.split('_').map(Number); const [q, j] = c.split('_').map(Number); return p - q || i - j; };

// What a Discord post showed, stored with lastPost so removals and label or mark edits count as changes too.
export const snapshot = (b) => ({
  slots: Object.fromEntries(Object.entries(b.slots || {}).map(([k, s]) => [k, `${s.no}|${s.job}`])),
  labels: { ...b.labels }, noMark: { ...b.noMark },
});

// Slot keys and party numbers that differ from the last post. Posts made before snapshots existed fall back to slot timestamps.
export function changes(b) {
  const snap = b.lastPost?.snap;
  if (!snap) return { keys: new Set(Object.keys(b.slots || {}).filter((k) => b.slots[k].t > (b.lastPost?.at || 0))), parties: new Set() };
  const cur = snapshot(b); const keys = new Set(); const parties = new Set();
  const diff = (a = {}, c = {}, out) => { for (const k of new Set([...Object.keys(a), ...Object.keys(c)])) if ((a[k] || '') !== (c[k] || '')) out.add(k); };
  diff(cur.slots, snap.slots, keys); diff(cur.labels, snap.labels, parties); diff(cur.noMark, snap.noMark, parties);
  return { keys, parties };
}

// Problems to fix before posting, one line each, in party order.
export function issues(b, members, war) {
  const out = []; const seen = {}; const absent = new Set(b.absent || []);
  for (const [k, s] of Object.entries(b.slots || {}).sort(byKey)) {
    const [p, i] = k.split('_'); const at = `Party ${p} slot ${i}`; const m = members[s.no]; const who = m?.ign || `#${s.no}`;
    if (!m) out.push(`${at}: #${s.no} is no longer in Members.`);
    else if (!s.job) out.push(`${at}: ${who} has no class picked.`);
    else if (!(m.jobs || []).includes(s.job)) out.push(`${at}: ${who} does not list ${s.job} as a class.`);
    if (war === 'woc' && /^M/i.test(s.no)) out.push(`${at}: ${who} is a mercenary and cannot join WoC.`);
    if (absent.has(s.no)) out.push(`${at}: ${who} is marked absent.`);
    if (seen[s.no]) out.push(`${at}: ${who} is also in ${seen[s.no]}.`); else seen[s.no] = at;
  }
  for (const p of noSupport(b)) out.push(`Party ${p}: no ${SUPPORT.join(' or ')}.`);
  return out;
}

/** Filter bar: no field in use matches everyone; otherwise every field in use needs a hit (any ticked value).
 *  On a board slot `job` is the class played there; elsewhere any class the member can play counts. */
export function memberMatch(F, m, job) {
  const used = F.classes.length || F.skills.length || F.types.length;
  if (!used) return true;
  if (!m) return false;
  return (!F.classes.length || (job ? F.classes.includes(job) : (m.jobs || []).some((j) => F.classes.includes(j))))
    && (!F.skills.length || (m.inherit || []).some((s) => F.skills.includes(s.replace(/ (I|II)$/, ''))))
    && (!F.types.length || F.types.includes(m.type || ''));
}

// War statistics: the game's result CSV, named woe_YYYY-MM-DD.csv or woc_YYYY-MM-DD.csv (the war and its date).
// WoE and WoC files have different columns (WoE: Kill, Assist, Death, ...; WoC: Kill, Death, Shards acquired, ...), so the
// columns are whatever the file's header lists after Rank and Player name.

/** War and date from a stats file name, or null when the name does not follow the pattern. */
export function statsFileInfo(fileName) {
  const m = String(fileName || '').replace(/^.*[\\/]/, '').match(/^(woe|woc)[ _-]?(\d{4})-(\d{2})-(\d{2})\b/i);
  if (!m) return null;
  const [, war, y, mo, d] = m; const dt = new Date(+y, mo - 1, +d);
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== +d) return null;
  return { war: war.toLowerCase(), date: `${y}-${mo}-${d}` };
}

/** The war day (Thursday for WoE, Sunday for WoC) on or before an ISO date: a result saved the morning after still
 *  belongs to the night before's war, e.g. woc_2026-12-14 (Monday) -> Sunday 2026-12-13. */
export function warDayOf(war, iso) {
  const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d); const want = war === 'woe' ? 4 : 0;
  dt.setDate(dt.getDate() - ((dt.getDay() - want + 7) % 7));
  return isoDate(dt);
}

function csvRows(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some((x) => x.trim())) rows.push(row); row = [];
    } else f += c;
  }
  row.push(f); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** Columns and rows of a stats CSV. Player name is the key: a name seen twice keeps its first row and is listed in
 *  `dupes`. Each row: {rank, name, v: {colKey: number or null when the cell is empty}}. */
export function parseStatsCsv(text) {
  const [head = [], ...body] = csvRows(text);
  const key = (h) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = head.map(key);
  const nameAt = ['playername', 'player', 'name'].map((k) => keys.indexOf(k)).find((i) => i >= 0);
  if (nameAt === undefined) return { cols: [], rows: [], dupes: [], missing: ['Player name'] };
  const rankAt = keys.indexOf('rank');
  const cols = head.map((h, i) => ({ key: keys[i], label: h.trim(), i })).filter((c) => c.i !== nameAt && c.i !== rankAt && c.key);
  const num = (v) => {
    const t = String(v ?? '').replace(/[,\s]/g, ''); if (!t) return null;
    const n = Number(t); return Number.isFinite(n) ? n : null;
  };
  const rows = []; const seen = new Set(); const dupes = [];
  body.forEach((r, i) => {
    const name = (r[nameAt] || '').trim();
    if (!name) return;
    if (seen.has(name)) { dupes.push(name); return; }
    seen.add(name);
    rows.push({ rank: (rankAt >= 0 && num(r[rankAt])) || i + 1, name, v: Object.fromEntries(cols.map((c) => [c.key, num(r[c.i])])) });
  });
  return { cols: cols.map(({ key: k, label }) => ({ key: k, label })), rows, dupes, missing: [] };
}

/** Classes played in the war on `warDay`, read from the party board when no lineup was saved for that war:
 *  the board while it is confirmed (locked) for that war, else the last image posted to Discord for that war, else the
 *  board itself when that war is the coming one. "For that war" = confirmed or posted (Bangkok day) after the previous
 *  war day and on or before this one. Returns {jobs: {no: class}, from} or null when the board no longer holds that war. */
export function boardJobs(board, war, warDay, now = new Date()) {
  if (!board) return null;
  const [y, m, d] = warDay.split('-').map(Number); const prev = isoDate(new Date(y, m - 1, d - 7));
  const forWar = (t) => { if (!t) return false; const day = isoDate(bangkokToday(new Date(t))); return day > prev && day <= warDay; };
  const slots = () => Object.fromEntries(Object.values(board.slots || {}).filter((s) => s && s.no && s.job).map((s) => [s.no, s.job]));
  if (board.done && forWar(board.done.t)) return { jobs: slots(), from: 'confirmed board' };
  if (board.lastPost?.snap?.slots && forWar(board.lastPost.at)) {
    const jobs = {};
    for (const v of Object.values(board.lastPost.snap.slots)) { const [no, job] = String(v).split('|'); if (no && job) jobs[no] = job; }
    return { jobs, from: 'image posted to Discord' };
  }
  if (warDay === isoDate(nextWar(war, now))) return { jobs: slots(), from: 'party board' };
  return null;
}

/** All saved war results, one row per player: joined by member number, or by name for players not in Members.
 *  records: stats docs ({war, date, cols, rows}). Returns {wars: {woe, woc}, cols (union, first label wins), players}
 *  with each player's wars played, classes played (count), per-column sum and count of wars that had a value, and
 *  history (oldest first). Name: the member's in-game name when known, else the name in the newest file. */
export function aggregateStats(records, members = {}) {
  const recs = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const cols = []; const seen = new Set(); const players = {}; const wars = { woe: 0, woc: 0 };
  for (const rec of recs) {
    wars[rec.war] = (wars[rec.war] || 0) + 1;
    for (const c of rec.cols || []) if (!seen.has(c.key)) { seen.add(c.key); cols.push({ key: c.key, label: c.label }); }
    for (const r of rec.rows || []) {
      const id = r.no ? `#${r.no}` : `n:${r.name}`;
      const p = players[id] ||= { id, no: r.no || '', name: r.name, wars: 0, woe: 0, woc: 0, jobs: {}, sum: {}, n: {}, hist: [] };
      p.name = (r.no && members[r.no]?.ign) || r.name;
      p.wars++; p[rec.war]++;
      if (r.job) p.jobs[r.job] = (p.jobs[r.job] || 0) + 1;
      for (const [k, v] of Object.entries(r.v || {})) if (v !== null && v !== undefined) { p.sum[k] = (p.sum[k] || 0) + v; p.n[k] = (p.n[k] || 0) + 1; }
      p.hist.push({ war: rec.war, date: rec.date, rank: r.rank, job: r.job || '', v: r.v || {} });
    }
  }
  const list = Object.values(players);
  // Main class: the one played most, the latest on a tie.
  list.forEach((p) => {
    const last = (j) => p.hist.map((h) => h.job).lastIndexOf(j);
    p.main = Object.keys(p.jobs).sort((a, b) => p.jobs[b] - p.jobs[a] || last(b) - last(a))[0] || '';
  });
  return { wars, cols, players: list };
}

// Columns the Statistics pages and the Dashboard show, in this order. Every column of the CSV is still saved.
export const SHOWN_COLS = {
  woe: ['kill', 'death', 'resurrect', 'expel'],
  woc: ['kill', 'death', 'resurrect', 'emperiumdmg'],
  all: ['kill', 'death', 'resurrect', 'expel'],
};
/** The shown columns of `cols` for a war (or 'all'); a file with none of them (the game changed its columns) shows all. */
export function shownCols(cols, scope) {
  const want = SHOWN_COLS[scope] || [];
  const got = want.map((k) => cols.find((c) => c.key === k)).filter(Boolean);
  return got.length ? got : cols;
}

/** Screenshots read by Gemini (one result per picture: {columns, rows: [{name, no, values}]}) as one war result.
 *  A player on two pictures (scrolled lists overlap, and the viewer's own row is pinned on every one) is one row:
 *  joined by member number, else by loose name; a cell empty on one picture is filled from another. Rows are ranked
 *  by Kill, high first, like the game's list; ties keep the order they were seen in. Same columns and row shape as
 *  parseStatsCsv: {rank, name, v}, plus no (member number from Gemini, '' when none) and read (the name as read). */
export function mergeShots(results) {
  const key = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const cols = []; const players = new Map(); let seen = 0;
  for (const res of results) {
    const at = (res.columns || []).map((h) => {
      const k = key(h);
      if (k && !cols.some((c) => c.key === k)) cols.push({ key: k, label: String(h).replace(/[^\p{L}\p{N} ]/gu, '').trim() });
      return k;
    });
    for (const r of res.rows || []) {
      const name = String(r.name || '').trim(); if (!name) continue;
      const no = r.no ? String(r.no) : '';
      const id = no ? `#${no}` : `n:${nameKey(name) || name}`;
      const p = players.get(id) || { name, read: name, no, v: {}, order: seen++ };
      at.forEach((k, i) => { const x = r.values?.[i]; if (k && (p.v[k] === undefined || p.v[k] === null) && Number.isFinite(x)) p.v[k] = x; });
      players.set(id, p);
    }
  }
  const rows = [...players.values()];
  rows.forEach((p) => cols.forEach((c) => { if (!(c.key in p.v)) p.v[c.key] = null; }));
  const kill = cols.some((c) => c.key === 'kill') ? 'kill' : cols[0]?.key;
  rows.sort((a, b) => (kill ? (b.v[kill] ?? -1) - (a.v[kill] ?? -1) : 0) || a.order - b.order);
  return { cols, rows: rows.map(({ order, ...p }, i) => ({ rank: i + 1, ...p })) };
}

// Decorated in-game names ("★RђiпO★", "ŚmĭⓁĭnG★", "PENŦOR") compared as the letters a player would type: accents
// dropped, enclosed and full-width letters made plain (NFKD), and look-alike letters from other alphabets mapped.
const LOOKALIKE = { 'я': 'r', 'т': 't', 'ђ': 'h', 'п': 'n', 'ɧ': 'h', 'ɪ': 'i', 'ɴ': 'n', 'ʀ': 'r', 'ʏ': 'y',
  'ᴍ': 'm', 'ᴋ': 'k', 'ᴛ': 't', 'ᴇ': 'e', 'ᴀ': 'a', '¥': 'y', 'ŧ': 't', '†': 't', 'ø': 'o', 'ð': 'd', 'đ': 'd',
  'ł': 'l', 'ı': 'i', 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'к': 'k', 'м': 'm', 'н': 'h',
  'в': 'b', 'и': 'n', 'у': 'y' };
export const foldName = (s) => [...String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()]
  .map((c) => LOOKALIKE[c] ?? c).join('').replace(/[・･]/g, '').replace(/[^0-9a-z฀-๿぀-鿿가-힯]/g, ''); // ・ sits in the kana block

/** True when two names are the same player once folded: equal, one holding the other (prefixes such as "斗母"), or at
 *  most one letter in four different. Used to accept a member Gemini picked only when the names agree. */
export function sameName(a, b) {
  const x = foldName(a); const y = foldName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 3 && l.includes(s)) return true;
  const d = Array.from({ length: s.length + 1 }, (_, i) => i);
  for (let j = 1; j <= l.length; j++) {
    let prev = d[0]; d[0] = j;
    for (let i = 1; i <= s.length; i++) { const t = d[i]; d[i] = Math.min(d[i] + 1, d[i - 1] + 1, prev + (s[i - 1] === l[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[s.length] <= Math.floor(l.length / 4);
}
