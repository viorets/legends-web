import { db, doc, updateDoc, deleteField, runTransaction } from './firebase.js';
import { nameKey, isoDate, nextWar, currentAbsent } from './logic.js';

export { isoDate, nextWar };
import { SKILLS } from './skills.js';

export { nameKey, SKILLS };

// Built-in classes (icons in public/icons). Admins extend the list in config/classes.
export const DEFAULT_CLASSES = ['Jörmungandr', 'Rathgricy', 'Ellinia', 'Liu Mao Xing', 'The Nameless', 'Luna Danseuse',
  'Solar Trouvere', 'Blade soul', 'Chronomancer', 'Ancient Artifact User', 'Morroc', 'Kafra', 'Wataru', 'Fenrir',
  'Hela', 'Begetter', 'Phantom Dancer', 'Saint', 'Ais Wallenstein', 'Bell Cranel', 'Oscar', 'Himmelmez',
  'Soul binder', 'Monokuma', 'Junko Enosima'];
export const CLOSE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
// Live state, filled by app.js snapshots. classes: [{name, icon?}] where icon is a data URL for admin-added classes.
export const S = { user: null, me: null, members: {}, boards: { woe: null, woc: null }, users: [], discord: null, look: { bar: 'ember', wm: 'gold' },
  classes: DEFAULT_CLASSES.map((name) => ({ name })) };


export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (cls) => esc(S.classes.find((c) => c.name === cls)?.icon
  || `icons/${cls.toLowerCase().replace('ö', 'o').replace(/[^a-z0-9]+/g, '-')}.png`);
// A member matches by in-game name or by the plain "normalised name" officers type in Discord lists (PENTOR for PENŦOR).
export const memberKeys = (m) => [...new Set([nameKey(m.ign), nameKey(m.norm)])].filter(Boolean);
// Inheritance skills are stored as "White Barrier II", "Remove Buff" (tier unknown); tiers share one icon.
const SKILL_ICON = Object.fromEntries(SKILLS.map((s) => [s.name, s.icon]));
export const skillTier = (s) => s.match(/ (I|II)$/)?.[1] || '';
export const skillBase = (s) => s.replace(/ (I|II)$/, '');
export const skillImg = (s, px = 20) => {
  const id = SKILL_ICON[skillBase(s)]; const t = skillTier(s);
  return id ? `<span class="sk" title="${esc(s)}"><img src="icons/skills/${id}.png" alt="${esc(s)}" width="${px}" height="${px}">${t ? `<b aria-hidden="true">${t}</b>` : ''}</span>`
    : `<small class="skt">${esc(s)}</small>`;
};

/** Image file -> WebP data URL, longest side at most `max` px. */
export async function webp(file, max, quality) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', quality);
}
export const isMerc = (no) => /^M/i.test(no);
// 1-100 Thai, 101+ English, M{n} mercenary; sort in that order.
export const sortNo = (a, b) => (isMerc(a) - isMerc(b)) || (parseInt(a.replace(/\D/g, '')) - parseInt(b.replace(/\D/g, '')));

/** Parties of a board as [{n, zone, zi, label}] with global numbering across zones. */
export function parties(board) {
  const out = []; let n = 0;
  board.zones.forEach((z, zi) => { for (let i = 0; i < z.count; i++) { n++; out.push({ n, zone: z, zi, label: board.labels?.[n] || '' }); } });
  return out;
}

/** Map member no -> [slot keys] for one board (a member can be placed twice by mistake). */
export function placements(board) {
  const m = {};
  for (const [k, s] of Object.entries(board.slots || {})) (m[s.no] ||= []).push(k);
  return m;
}

export const prefFor = (member, war) => (war === 'woe' ? member.prefWoe : member.prefWoc) || [];
export function defaultJob(member, war, current) {
  if (current && member.jobs.includes(current)) return current;
  return prefFor(member, war).find((j) => member.jobs.includes(j)) || member.jobs[0] || '';
}

/** Members that should be in a party but are not: active, not absent, not placed, no mercs on WoC. */
export function stillNeeded(war) {
  const b = S.boards[war]; const placed = placements(b); const absent = new Set(b.absent || []);
  return Object.entries(S.members)
    .filter(([no, m]) => m.active !== false && !placed[no] && !absent.has(no) && !(war === 'woc' && isMerc(no)))
    .sort(([a], [b2]) => sortNo(a, b2));
}

// Each slot is its own field so two officers editing different slots never overwrite each other.
const stamp = () => ({ t: Date.now(), by: S.me?.username || S.user?.email || '' });
// A member sits in one slot per board. Checked in a transaction so two officers cannot place the same member at once.
// `from`: the slot the officer agreed to move them out of; it is cleared in the same write, and only if they are still there.
export const setSlot = (war, key, no, job, from) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'boards', war); const slots = (await tx.get(ref)).data()?.slots || {};
  const other = slots[key]?.no !== no && Object.keys(slots).find((k) => k !== key && slots[k].no === no);
  if (other && other !== from) throw new Error(`${S.members[no]?.ign || `#${no}`} is already in Party ${other.split('_')[0]}.`);
  tx.update(ref, { [`slots.${key}`]: { no, job, ...stamp() }, ...(other ? { [`slots.${other}`]: deleteField() } : {}) });
});
export const clearSlot = (war, key) => updateDoc(doc(db, 'boards', war), { [`slots.${key}`]: deleteField() });
// Swap inside a transaction so a slot another officer just filled is not overwritten by a stale copy.
export const moveSlot = (war, from, to) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'boards', war); const s = (await tx.get(ref)).data()?.slots || {};
  tx.update(ref, {
    [`slots.${to}`]: s[from] ? { ...s[from], ...stamp() } : deleteField(),
    [`slots.${from}`]: s[to] ? { ...s[to], ...stamp() } : deleteField(),
  });
});

/** Change a board's absent list and keep the same list, with names, as that war date's record for the monthly report. */
export const setAbsent = (war, change) => runTransaction(db, async (tx) => {
  const ref = doc(db, 'boards', war); const cur = currentAbsent((await tx.get(ref)).data(), war);
  const next = [...new Set(change(cur))];
  const date = isoDate(nextWar(war));
  tx.update(ref, { absent: next, absentFor: date });
  // merge: keeps the members an officer added by hand (manual) on the same war date.
  tx.set(doc(db, 'absences', `${war}_${date}`), {
    war, date, nos: next, names: Object.fromEntries(next.map((no) => [no, S.members[no]?.ign || ''])), ...stamp(),
  }, { merge: true });
});


export function toast(msg, kind = '', action) {
  const t = document.createElement('div');
  t.className = `toast ${kind}`; t.role = 'status'; t.textContent = msg;
  if (action) {
    const b = document.createElement('button'); b.className = 'link'; b.textContent = action.label;
    b.onclick = () => { t.remove(); action.run(); }; t.append(' ', b);
  }
  document.body.append(t); setTimeout(() => t.remove(), kind === 'error' || action ? 8000 : 3500);
}
