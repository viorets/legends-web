import { auth, db, signIn, signOut, onAuthStateChanged, doc, collection, onSnapshot, getDoc, setDoc } from './firebase.js';
import { S, esc, DEFAULT_CLASSES } from './data.js';
import { currentAbsent } from './logic.js';
import { renderBoard } from './board.js';
import { renderMembers } from './members.js';
import { renderAdmin } from './admin.js';
import { renderAbsences } from './absences.js';
import { renderStats } from './stats.js';
import { renderDashboard } from './dashboard.js';

const view = document.getElementById('view');
const BOOTSTRAP_ADMIN = 'minimint4321@gmail.com'; // mirrors firestore.rules
let unsubs = [];

function route() {
  const r = location.hash.replace('#/', '') || 'woe';
  const [page, sub] = r.split('/'); // stats/all (dashboard), stats/woe, stats/woc
  document.querySelectorAll('.tabs a').forEach((a) => a.toggleAttribute('aria-current', a.hash === `#/${page}` || a.hash === `#/${r}`));
  document.getElementById('stats-btn').classList.toggle('current', page === 'stats');
  document.title = `${{ woe: 'WoE', woc: 'WoC', members: 'Members', absences: 'Absences', stats: 'Statistics', admin: 'Admin' }[page] || 'WoE'} · LEGENDS`;
  if (!S.me) return;
  if (r !== 'woe' && r !== 'woc') document.getElementById('topaction').innerHTML = '';
  if (r === 'woe' || r === 'woc') S.boards[r] ? renderBoard(view, r) : (view.innerHTML = '<p class="loading">Loading board…</p>');
  else if (r === 'members') S.membersReady ? renderMembers(view) : (view.innerHTML = '<p class="loading">Loading members…</p>');
  else if (r === 'absences') renderAbsences(view);
  else if (page === 'stats') sub === 'woe' || sub === 'woc' ? renderStats(view, sub) : sub === 'all' ? renderDashboard(view) : location.replace('#/stats/all');
  else if (r === 'admin' && S.me.role === 'admin') renderAdmin(view);
  else location.hash = '#/woe';
}
let pending = false;
const busy = () => document.querySelector('dialog[open]') || document.activeElement?.matches('input,textarea,select');
export const rerender = (what) => {
  const r = location.hash.replace('#/', '') || 'woe';
  if (what && what !== r && !(what === 'members' && r !== 'admin') && !(what === 'users' && r === 'admin')) return;
  // Do not redraw under an open dialog or a focused field: the officer would lose their place.
  if (busy()) { pending = true; return; }
  pending = false; route();
};
const flush = () => setTimeout(() => { if (pending && !busy()) { pending = false; route(); } });
document.addEventListener('close', flush, true);
document.addEventListener('focusout', flush, true);

function signedOut(msg = '') {
  view.innerHTML = `<section class="gate">
    <img src="logo.png" alt="" width="176" height="176"><h1>LEGENDS</h1>
    <p>Party planning for WoE and WoC. Sign in with the Google account an admin added.</p>
    ${msg ? `<p class="err" role="alert">${msg}</p>` : ''}
    <button class="btn gold" id="signin">Sign in with Google</button></section>`;
  view.querySelector('#signin').onclick = () => signIn().catch((e) => signedOut(esc(e.message)));
}

onAuthStateChanged(auth, async (user) => {
  unsubs.forEach((u) => u()); unsubs = [];
  S.user = user; S.me = null; S.membersReady = false;
  document.getElementById('who').innerHTML = '';
  document.querySelector('.tabs').hidden = true;
  if (!user) return signedOut();
  const email = user.email.toLowerCase();
  let me;
  try { me = (await getDoc(doc(db, 'users', email))).data(); } catch { me = null; }
  if (!me && email === BOOTSTRAP_ADMIN) me = { username: user.displayName || 'admin', role: 'admin' };
  if (!me) { await signOut(auth); return signedOut(`${esc(email)} has no access yet. Ask an admin to add it.`); }
  S.me = { ...me, email };
  document.querySelector('[data-admin]').hidden = me.role !== 'admin';
  document.querySelector('.tabs').hidden = false;
  document.getElementById('who').innerHTML = `<span>${esc(me.username)}</span> <button class="link" id="out">Sign out</button>`;
  document.getElementById('out').onclick = () => signOut(auth);

  const fail = (e) => { console.error(e); view.innerHTML = `<p class="err" role="alert">Could not load data: ${esc(e.message)}</p>`; };
  unsubs.push(onSnapshot(collection(db, 'members'), (q) => {
    S.members = Object.fromEntries(q.docs.map((d) => [d.id, d.data()])); S.membersReady = true; rerender('members');
  }, fail));
  for (const war of ['woe', 'woc']) {
    unsubs.push(onSnapshot(doc(db, 'boards', war), (d) => {
      // Last war's absent list is not shown; the next change starts a fresh list for the coming war.
      S.boards[war] = { zones: [], labels: {}, slots: {}, ...d.data(), absent: currentAbsent(d.data(), war) };
      // A new project has no boards yet; create the doc so slot and zone edits have something to update.
      if (!d.exists() && !d.metadata.fromCache) setDoc(d.ref, { created: Date.now() }, { merge: true }).catch(() => {});
      rerender(war);
    }, fail));
  }
  unsubs.push(onSnapshot(doc(db, 'config', 'classes'), (d) => {
    S.classes = d.data()?.list || DEFAULT_CLASSES.map((name) => ({ name })); rerender();
  }, () => {}));
  unsubs.push(onSnapshot(doc(db, 'config', 'bot'), (d) => { S.bot = d.data() || null; if (location.hash === '#/admin') rerender(); }, () => {}));
  unsubs.push(onSnapshot(doc(db, 'config', 'discord'), (d) => { S.discord = d.data() || null; }, () => {}));
  // Screenshot reader (tools/stats-reader): its address turns on Upload screenshots in Statistics.
  unsubs.push(onSnapshot(doc(db, 'config', 'reader'), (d) => {
    S.reader = d.data() || null; if (/^#\/(stats\/|admin)/.test(location.hash)) rerender();
  }, () => {}));
  unsubs.push(onSnapshot(doc(db, 'config', 'look'), (d) => {
    S.look = { bar: 'ember', wm: 'gold', ...d.data() }; applyLook(S.look); if (location.hash === '#/admin') rerender();
  }, () => {}));
  if (me.role === 'admin') {
    unsubs.push(onSnapshot(collection(db, 'users'), (q) => { S.users = q.docs.map((d) => ({ email: d.id, ...d.data() })); rerender('users'); }, fail));
  }
  route();
});

// Admin's choice of bar and wordmark; kept in localStorage so the sign-in page and next load start with it (index.html reads it).
function applyLook(l) {
  document.documentElement.dataset.bar = l.bar; document.documentElement.dataset.wm = l.wm;
  localStorage.setItem('legends.look', JSON.stringify({ bar: l.bar, wm: l.wm }));
}

// Phones fold the board actions and account into one menu so the header stays one row.
const top = document.querySelector('.top'); const menu = document.getElementById('menu');
const setMenu = (open) => { top.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); };
menu.onclick = () => setMenu(!top.classList.contains('open'));
document.getElementById('acts').addEventListener('click', (e) => e.target.closest('button') && setMenu(false));
top.addEventListener('keydown', (e) => { if (e.key === 'Escape' && top.classList.contains('open')) { setMenu(false); menu.focus(); } });

// A dialog belongs to the page it was opened on; leaving the page closes it.
addEventListener('hashchange', () => { setMenu(false); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); route(); view.focus({ preventScroll: true }); });

// Statistics drop-down in the top bar: WoE and WoC. Fixed position, so the scrolling tab strip on narrow screens never clips it.
const sBtn = document.getElementById('stats-btn'); const sMenu = document.getElementById('stats-menu');
const setDrop = (open, focus) => {
  sMenu.hidden = !open; sBtn.setAttribute('aria-expanded', open);
  if (open) {
    const r = sBtn.getBoundingClientRect();
    Object.assign(sMenu.style, { top: `${r.bottom}px`, left: `${Math.min(r.left, innerWidth - sMenu.offsetWidth - 8)}px` });
    if (focus) sMenu.querySelector('a').focus();
  }
};
sBtn.onclick = (e) => setDrop(sMenu.hidden, e.detail === 0); // keyboard opens with focus on the first item
sBtn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setDrop(true, true); } });
sMenu.addEventListener('keydown', (e) => {
  const items = [...sMenu.querySelectorAll('a')]; const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
  if (e.key === 'Escape') { e.stopPropagation(); setDrop(false); sBtn.focus(); }
});
sMenu.addEventListener('click', () => setDrop(false));
document.addEventListener('click', (e) => { if (!sMenu.hidden && !e.target.closest('.tabdrop')) setDrop(false); });
addEventListener('resize', () => setDrop(false));
document.querySelector('.tabs').addEventListener('scroll', () => setDrop(false));
