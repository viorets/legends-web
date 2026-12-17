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
    // Absent = the board's list plus members an officer added by hand (manual: { no: { note, name, by, at } }); once each.
    const hand = r.manual || {};
    for (const no of [...new Set([...(r.nos || []), ...Object.keys(hand)])]) {
      if (!rows[no]) rows[no] = { no, name: (members[no] && members[no].ign) || (r.names && r.names[no]) || (hand[no] && hand[no].name) || `#${no}`, woe: [], woc: [] };
      rows[no][r.war].push(r.date);
    }
  }
  const num = (no) => (/^M/i.test(no) ? 1e6 : 0) + parseInt(no.replace(/\D/g, ''), 10);
  const total = (x) => x.woe.length + x.woc.length;
  const list = Object.values(rows);
  list.forEach((x) => { x.woe.sort(); x.woc.sort(); x.total = total(x); });
  const war = (w) => ({ days: warDays(month, w), recorded: recs.filter((r) => r.war === w).map((r) => r.date).sort() });
  // Added by hand, oldest war first: shown as notes on the report and as the log on the Absences page.
  const hand = [];
  recs.forEach((r) => Object.keys(r.manual || {}).forEach((no) => {
    const h = r.manual[no];
    hand.push({ no, name: rows[no].name, war: r.war, date: r.date, note: h.note || '', by: h.by || '', at: h.at || 0 });
  }));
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
