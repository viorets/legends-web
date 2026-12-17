import { db, doc, updateDoc, runTransaction, deleteField, TEST } from './firebase.js';
import {
  S, CLOSE, esc, icon, nameKey, skillImg, memberKeys, isMerc, sortNo, parties, placements, prefFor, defaultJob, stillNeeded, nextWar,
  setSlot, clearSlot, moveSlot, setAbsent, toast,
} from './data.js';
import { openExport, downloadPng, confirmBoard } from './export.js';
import { partyMap, changes, noSupport, SUPPORT, CLASS_CODES } from './logic.js';
import { filterBar, wireFilters, matches, filterClasses } from './filters.js';

export const STAR = '<svg class="star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L1.3 7.8l6.1-.7z"/></svg>';
const WAR = { woe: 'WoE', woc: 'WoC' };
const SIX = [1, 2, 3, 4, 5, 6];
const fmtDate = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fail = (e) => toast(`Not saved: ${e.message}`, 'error');
// The side panel opens by default wherever it sits beside the board (1180px and up; below that it is a drawer over it),
// then stays as the officer left it. New key, so earlier "closed" choices start open again.
const RAIL = 'legends.panel';
document.body.classList.toggle('rail-open', (localStorage.getItem(RAIL) ?? String(innerWidth >= 1180)) === 'true');

export function renderBoard(view, war) {
  const b = S.boards[war]; const placed = placements(b); const absent = new Set(b.absent || []);
  const need = stillNeeded(war); const ch = changes(b); const nChanged = ch.keys.size + ch.parties.size;
  const nPlaced = Object.keys(placed).length; const railOpen = document.body.classList.contains('rail-open');
  const focusKey = view.contains(document.activeElement) && document.activeElement.dataset.k;
  const lacking = new Set(noSupport(b)); const NEED = `No ${SUPPORT.join(' or ')}`;

  const slot = (p, i, firstEmpty) => {
    const k = `${p.n}_${i}`; const s = b.slots?.[k]; const m = s && S.members[s.no];
    const where = `<span class="vh">Party ${p.n} slot </span><b class="sn">${i}</b>`;
    const sr = ch.keys.has(k) ? '<span class="vh">, changed since last post</span>' : '';
    if (!s) {
      return `<button class="slot empty${ch.keys.has(k) ? ' changed' : ''}" data-k="${k}">${where}<span class="nm">${firstEmpty ? '+ Add member'
        : '<span aria-hidden="true">+</span><span class="vh">Add member</span>'}</span>${sr}</button>`;
    }
    // Most players sit in a preferred class, so only the exceptions are marked.
    const prefs = m ? prefFor(m, war) : [];
    const tags = [
      !m ? ['bad', 'Deleted', 'No longer in Members'] : !s.job || !m.jobs?.includes(s.job) ? ['bad', 'Not listed', 'Class missing from their Members entry']
        : prefs.length && !prefs.includes(s.job) ? ['alt', 'Alt', `Can play it, not their preferred ${WAR[war]} class`] : null,
      placed[s.no]?.length > 1 && ['bad', 'Twice', 'Placed in two slots'],
      absent.has(s.no) && ['bad', 'Absent', 'Marked absent'],
    ].filter(Boolean);
    return `<button class="slot${ch.keys.has(k) ? ' changed' : ''}${absent.has(s.no) ? ' away' : ''}" data-k="${k}" draggable="true" title="${esc([s.job || 'No class', m?.inherit?.length && `Inherit: ${m.inherit.join(', ')}`].filter(Boolean).join(' · '))}">
      ${where}${s.job ? `<img class="ic" src="${icon(s.job)}" alt="${esc(s.job)}" width="22" height="22">` : '<span class="ic"></span>'}
      <span class="nm">${esc(m?.ign ?? `#${s.no}`)}</span>${tags.map(([c, t, why]) => `<small class="tag ${c}" title="${why}">${t}</small>`).join('')}${sr}</button>`;
  };
  const party = (p) => {
    const filled = SIX.filter((i) => b.slots?.[`${p.n}_${i}`]).length;
    const first = SIX.find((i) => !b.slots?.[`${p.n}_${i}`]);
    const rows = SIX.map((i) => slot(p, i, i === first));
    return `<article class="party${filled ? '' : ' idle'}${ch.parties.has(String(p.n)) ? ' changed' : ''}" aria-labelledby="ph-${p.n}">
      <header><h3 id="ph-${p.n}">Party ${p.n}</h3>${lacking.has(String(p.n)) ? `<small class="tag bad" title="${NEED} in this party">No LMX / SA</small>` : ''}<span class="cnt${filled && filled < 6 ? ' part' : ''}">${filled} / 6<span class="vh"> filled</span></span></header>
      ${war === 'woc' ? `<button class="label" data-label="${p.n}">${esc(p.label) || '<span>Add assignment</span>'}<span class="vh">, edit assignment for Party ${p.n}</span></button>` : ''}
      <div class="rows"><div class="r1">${rows[0]}<button class="mk" data-mark="${p.n}" aria-pressed="${!b.noMark?.[p.n]}" title="Blue ! beside slot 1 in the posted image">
        <img src="icons/attention.png" alt="Attention mark for Party ${p.n}" width="18" height="18"></button></div>${rows.slice(1).join('')}</div></article>`;
  };
  let pi = 0; const ps = parties(b); const byZone = [];
  const zones = b.zones.map((z, zi) => {
    const mine = byZone[zi] = ps.slice(pi, pi += z.count);
    return `<section class="zone" id="z-${zi}" aria-labelledby="zh-${zi}" style="--zb:${esc(z.bg)};--per:${Math.min(+z.perRow || 5, 5)}">
      <header><i class="swatch"></i><h2 id="zh-${zi}">${esc(z.name)}</h2>
        <span class="zn">${mine.length ? `Party ${mine[0].n}${mine.length > 1 ? ` to ${mine.at(-1).n}` : ''}` : 'No parties'}</span>
        <details class="zedit"><summary class="btn ghost sm">Edit zone</summary><div class="menu">
          <button data-zname="${zi}">Rename zone</button>
          <button data-delp="${zi}" ${z.count ? '' : 'disabled'}>Remove last party</button>
          ${z.count ? '' : `<button data-delz="${zi}">Remove zone</button>`}</div></details></header>
      <div class="parties">${mine.map(party).join('')}<button class="addp" data-addp="${zi}"><span aria-hidden="true">+</span> Add party<span class="vh"> to ${esc(z.name)}</span></button></div></section>`;
  }).join('');
  // Classes placed in each zone, most used first, with the parties that still need a Liu Mao Xing or Saint.
  const classes = b.zones.map((z, zi) => {
    const count = {};
    for (const p of byZone[zi]) for (const i of SIX) { const j = b.slots?.[`${p.n}_${i}`]?.job; if (j) count[j] = (count[j] || 0) + 1; }
    const miss = byZone[zi].filter((p) => lacking.has(String(p.n))).map((p) => p.n);
    return `<section class="zc" style="--zb:${esc(z.bg)}"><h3><i class="swatch"></i>${esc(z.name)}</h3>
      ${miss.length ? `<p class="caution">${NEED} in Party ${miss.join(', ')}.</p>` : ''}
      <ul class="cc">${Object.entries(count).sort(([a, x], [c, y]) => y - x || a.localeCompare(c)).map(([j, n]) => `<li title="${esc(j)}">
        <img src="${icon(j)}" alt="${esc(j)}" width="20" height="20"><b>${n}</b></li>`).join('') || '<li class="none">No classes picked yet.</li>'}</ul></section>`;
  }).join('');

  document.getElementById('topaction').innerHTML = `<button class="btn ghost" id="dlpng">Download PNG</button><button class="btn gold" id="post">Review for Discord</button>`;
  view.innerHTML = `<div class="board-wrap"><section class="board" data-war="${war}">
    <div class="bar"><h1>${WAR[war]} · ${fmtDate(nextWar(war))}</h1>
      <p class="counts">${nPlaced} placed · ${need.length} unassigned · ${absent.size} absent${nChanged ? ` · <b class="chg">${nChanged} change${nChanged > 1 ? 's' : ''} since last post</b>` : ''}</p>
      ${b.done ? `<p class="donenote">✓ Confirmed by ${esc(b.done.by || 'someone')}, ${fmtDate(new Date(b.done.t))} ${new Date(b.done.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>` : ''}
      <span class="sp"></span><button class="btn ${b.done ? 'ghost' : 'okb'}" id="done">${b.done ? 'Cancel confirmation' : 'Confirm Party'}</button>
      <button class="btn ghost" id="paste">Paste absences</button>
      <button class="btn ghost" id="railbtn" aria-controls="rail" aria-expanded="${railOpen}">Classes · Unassigned (${need.length})${lacking.size ? `<span class="vh">, ${lacking.size} parties need ${SUPPORT.join(' or ')}</span>` : ''}</button></div>
    ${b.done ? '<p class="locknote">Parties are confirmed and locked. Cancel the confirmation to edit, then confirm again: each confirmation saves a new image to Google Drive.</p>' : ''}
    <p class="hint legend"><b>Alt</b> is a class the player can play but did not mark as preferred.<span class="kbd"> Arrow keys move between slots, Delete clears one.</span></p>
    ${b.zones.length > 1 ? `<nav class="zjump" aria-label="Zones">${b.zones.map((z, zi) => `<button data-jump="${zi}">${esc(z.name)}</button>`).join('')}</nav>` : ''}
    <div class="zones"${b.done ? ' inert' : ''}>${zones || '<p class="empty-note">No zones yet. Add one to start, or import the sheet from Admin.</p>'}
    <button class="btn ghost" id="addzone">Add zone</button></div></section>
    <aside class="rail" id="rail" tabindex="-1" aria-label="Classes by zone, unassigned and absent members">
      <header><h2>Classes by zone</h2><button class="x" id="railx" aria-label="Close panel">${CLOSE}</button></header>
      ${classes}
      <h2>Unassigned <span>${need.length}</span></h2>
      <p class="hint">Active, not absent, not in a party${war === 'woc' ? '. Mercenaries cannot join WoC.' : '.'} Drag onto a slot, or open a slot to pick.</p>
      <ul class="need">${need.map(([no, m]) => `<li draggable="true" data-no="${esc(no)}"><span class="no">#${esc(no)}</span>
        <span class="nm">${esc(m.ign)}</span><span class="ty">${esc(m.type)}</span>
        <button class="link" data-absent="${esc(no)}">Mark absent</button></li>`).join('') || '<li class="done">Everyone is placed.</li>'}</ul>
      <h2>Absent <span>${absent.size}</span></h2>
      <p class="hint">From the LEAVE BOT list. Edit before building.</p>
      <ul class="need away">${[...absent].sort(sortNo).map((no) => `<li><span class="no">#${esc(no)}</span>
        <span class="nm">${esc(S.members[no]?.ign ?? 'deleted')}</span><button class="link" data-back="${esc(no)}">Not absent</button></li>`).join('') || '<li class="none">Nobody marked absent.</li>'}</ul>
      ${absent.size ? '<button class="btn ghost" id="clearabs">Clear absent list</button>' : ''}
    </aside></div>`;

  const q = (s) => view.querySelectorAll(s);
  const rail = view.querySelector('#rail'); const railBtn = view.querySelector('#railbtn');
  const setRail = (open) => {
    document.body.classList.toggle('rail-open', open); localStorage.setItem(RAIL, open); railBtn.setAttribute('aria-expanded', open);
    (open ? rail : railBtn).focus({ preventScroll: true });
  };
  railBtn.onclick = () => setRail(!document.body.classList.contains('rail-open'));
  view.querySelector('#railx').onclick = () => setRail(false);
  rail.onkeydown = (e) => { if (e.key === 'Escape') setRail(false); };
  q('[data-jump]').forEach((el) => { el.onclick = () => view.querySelector(`#z-${el.dataset.jump}`).scrollIntoView(); });
  // A zone menu closes on Escape or a click elsewhere, like any menu.
  view.onclick = (e) => q('details.zedit[open]').forEach((d) => !d.contains(e.target) && d.removeAttribute('open'));
  q('details.zedit').forEach((d) => { d.onkeydown = (e) => { if (e.key === 'Escape') { d.removeAttribute('open'); d.querySelector('summary').focus(); } }; });
  q('.slot').forEach((el) => { el.onclick = () => openPicker(war, el.dataset.k); });
  view.querySelector('.board').onkeydown = (e) => {
    const el = e.target.closest?.('.slot'); if (!el) return;
    const k = el.dataset.k; const [p, i] = k.split('_').map(Number);
    const to = { ArrowUp: [p, i - 1], ArrowDown: [p, i + 1], ArrowLeft: [p - 1, i], ArrowRight: [p + 1, i] }[e.key];
    if (to) { const t = view.querySelector(`.slot[data-k="${to[0]}_${to[1]}"]`); if (t) { e.preventDefault(); t.focus(); } return; }
    const s = b.slots?.[k];
    if ((e.key === 'Delete' || e.key === 'Backspace') && s) {
      e.preventDefault();
      clearSlot(war, k).then(() => toast(`Cleared Party ${p} slot ${i}.`, '', { label: 'Undo', run: () => setSlot(war, k, s.no, s.job).catch(fail) })).catch(fail);
    }
  };
  q('[data-absent]').forEach((el) => { el.onclick = () => setAbsent(war, (a) => [...a, el.dataset.absent]).catch(fail); });
  q('[data-back]').forEach((el) => { el.onclick = () => setAbsent(war, (a) => a.filter((no) => no !== el.dataset.back)).catch(fail); });
  q('[data-mark]').forEach((el) => { el.onclick = () => updateDoc(doc(db, 'boards', war), { [`noMark.${el.dataset.mark}`]: el.getAttribute('aria-pressed') === 'true' }).catch(fail); });
  // Confirm Party (one per board, shared live): locks the parties (the rules refuse slot and zone edits too) and sends the
  // image to Google Drive. Export and Discord work either way.
  view.querySelector('#done').onclick = async (e) => {
    const btn = e.currentTarget;
    if (b.done) {
      if (confirm(`Cancel the ${WAR[war]} confirmation so the parties can be edited? Confirm again afterwards to save a new image to Drive.`)) {
        updateDoc(doc(db, 'boards', war), { done: deleteField() }).catch(fail);
      }
      return;
    }
    btn.disabled = true; btn.textContent = 'Confirming…';
    try { await confirmBoard(war); toast(TEST ? `${WAR[war]} confirmed on the test site (no Drive copy).` : `${WAR[war]} confirmed. The image is being saved to Google Drive.`); }
    catch (x) { toast(`Not confirmed: ${x.message}`, 'error'); btn.disabled = false; btn.textContent = 'Confirm Party'; }
  };
  q('[data-label]').forEach((el) => { el.onclick = () => editLabel(war, el.dataset.label); });
  q('[data-zname]').forEach((el) => { el.onclick = () => renameZone(war, +el.dataset.zname); });
  q('[data-addp]').forEach((el) => { el.onclick = () => resize(war, +el.dataset.addp, +1); });
  q('[data-delp]').forEach((el) => { el.onclick = () => resize(war, +el.dataset.delp, -1); });
  q('[data-delz]').forEach((el) => { el.onclick = () => relayout(war, (zs) => zs.filter((_, i) => i !== +el.dataset.delz)); });
  view.querySelector('#addzone').onclick = () => addZone(war);
  view.querySelector('#paste').onclick = () => pasteAbsent(war);
  view.querySelector('#clearabs')?.addEventListener('click', () => confirm(`Clear the whole absent list? The record for ${fmtDate(nextWar(war))} is cleared too.`) && setAbsent(war, () => []).catch(fail));
  document.getElementById('post').onclick = () => openExport(war);
  document.getElementById('dlpng').onclick = (e) => downloadPng(war, e.currentTarget);
  wireDrag(view, war);
  // A live update from another officer redraws the board; keep keyboard focus on the same slot.
  if (focusKey) view.querySelector(`.slot[data-k="${focusKey}"]`)?.focus({ preventScroll: true });
}

// Drag a filled slot onto another slot to swap, or an unassigned member onto a slot to place them.
function wireDrag(view, war) {
  const start = (e, data) => { e.dataTransfer.setData('text/plain', JSON.stringify(data)); document.body.classList.add('dragging'); };
  view.querySelectorAll('.slot[draggable]').forEach((el) => el.addEventListener('dragstart', (e) => start(e, { k: el.dataset.k })));
  view.querySelectorAll('.need li[draggable]').forEach((el) => el.addEventListener('dragstart', (e) => start(e, { no: el.dataset.no })));
  view.ondragend = () => document.body.classList.remove('dragging');
  view.querySelectorAll('.slot').forEach((el) => {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('over'); document.body.classList.remove('dragging');
      let d; try { d = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
      if (d.k && d.k !== el.dataset.k) moveSlot(war, d.k, el.dataset.k).catch(fail);
      if (d.no && S.members[d.no]) setSlot(war, el.dataset.k, d.no, defaultJob(S.members[d.no], war)).catch(fail);
    });
  });
}

function openPicker(war, key) {
  const b = S.boards[war]; const cur = b.slots?.[key]; const placed = placements(b); const absent = new Set(b.absent || []);
  const [pn, si] = key.split('_');
  const jobs = (no, m, current, taken) => m.jobs.map((j) => `<button type="button" class="job${j === current ? ' on' : ''}"${taken ? ' disabled' : ''}${current !== undefined ? ` aria-pressed="${j === current}"` : ''} data-no="${esc(no)}" data-job="${esc(j)}"
      title="${esc(j)}${prefFor(m, war).includes(j) ? ' (preferred)' : ''}" aria-label="${esc(m.ign)} as ${esc(j)}"><img src="${icon(j)}" alt="" width="26" height="26">${prefFor(m, war).includes(j) ? STAR : ''}</button>`).join('')
    || '<span class="hint">No classes recorded. Add them in Members.</span>';
  // Absent members are listed but cannot be picked (Not absent in the side panel first). Members in another party stay
  // grey but can be picked: a confirm moves them here. Inactive members (Members → Active off) are left out; one already
  // in this slot still shows above as "now plays".
  const rows = Object.entries(S.members).filter(([no, m]) => m.active !== false && !(war === 'woc' && isMerc(no)))
    .map(([no, m]) => ({ no, m, where: placed[no]?.map((k) => `Party ${k.split('_')[0]}`).join(', '), away: absent.has(no) }))
    .sort((a, c) => (a.away - c.away) || (!!a.where - !!c.where) || sortNo(a.no, c.no)); // free, then in a party, then absent
  const dlg = document.createElement('dialog'); dlg.className = 'picker';
  dlg.setAttribute('aria-labelledby', 'pk-h');
  const cm = cur && S.members[cur.no];
  dlg.innerHTML = `<header><h2 id="pk-h">Party ${pn} · slot ${si}</h2><button class="x" aria-label="Close">${CLOSE}</button></header>
    ${cm ? `<div class="cur"><span><b>${esc(cm.ign)}</b> now plays</span><span class="jobs">${jobs(cur.no, cm, cur.job)}</span>
      <button class="btn ghost sm" id="clear">Clear slot</button></div>` : ''}
    <label class="pk-l" for="pk-q">Find a member by name, number, class or inheritance skill</label><input type="search" id="pk-q" autocomplete="off">
    ${filterBar()}
    <ul class="mlist">${rows.map((r, i) => `<li class="${r.where || r.away ? 'taken' : ''}" data-no="${esc(r.no)}" data-g="${r.away ? 2 : r.where ? 1 : 0}" data-i="${i}" data-search="${esc([r.no, ...memberKeys(r.m), ...(r.m.inherit || []).map(nameKey),
      ...(r.m.jobs || []).flatMap((j) => [nameKey(j.normalize('NFD').replace(/[̀-ͯ]/g, '')), CLASS_CODES[j]].filter(Boolean))].join(' '))}">
      <button type="button" class="mrow" data-no="${esc(r.no)}"${r.away ? ' disabled' : ''}><span class="no">#${esc(r.no)}</span><span class="nm">${esc(r.m.ign)}</span>
      <span class="inh">${(r.m.inherit || []).map((s) => skillImg(s, 18)).join('')}</span><span class="st">${[r.m.type, r.where && `in ${r.where}`, r.away && 'absent'].filter(Boolean).map(esc).join(' · ')}</span></button>
      <span class="jobs">${jobs(r.no, r.m, undefined, r.away)}</span></li>`).join('')}</ul>
    <p class="empty-note" id="pk-none" hidden>No member matches. Change the search or filters, or add the player in Members.</p>`;
  document.body.append(dlg); dlg.showModal();
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('.x').onclick = close;
  dlg.querySelector('#clear')?.addEventListener('click', () => { clearSlot(war, key).catch(fail); close(); });
  const pick = (no, job) => {
    const from = cur?.no === no ? null : Object.keys(placed[no] ? b.slots : {}).find((k) => b.slots[k].no === no);
    if (from) {
      const out = cur && S.members[cur.no] ? ` ${S.members[cur.no].ign} will be taken out of this slot.` : '';
      if (!confirm(`Move ${S.members[no].ign} from Party ${from.split('_')[0]} slot ${from.split('_')[1]} to Party ${pn} slot ${si}?${out}`)) return;
    }
    setSlot(war, key, no, job ?? defaultJob(S.members[no], war, cur?.no === no ? cur.job : ''), from).catch(fail); close();
  };
  dlg.querySelectorAll('.job').forEach((el) => { el.onclick = () => pick(el.dataset.no, el.dataset.job); });
  dlg.querySelectorAll('.mrow').forEach((el) => { el.onclick = () => pick(el.dataset.no); });
  const input = dlg.querySelector('input');
  input.oninput = () => {
    const t = nameKey(input.value); const n = input.value.trim().replace(/^#/, '').toLowerCase();
    dlg.querySelectorAll('.mlist li').forEach((li) => {
      li.hidden = (!!input.value && !li.dataset.search.split(' ').some((w, i) => (i ? w.includes(t) : w.toLowerCase() === n))) || !matches(S.members[li.dataset.no]);
    });
    dlg.querySelector('#pk-none').hidden = !!dlg.querySelector('.mlist li:not([hidden])');
    // Searching or filtering by class: within each group (free, in a party, absent) members who prefer that class come first.
    const want = new Set([...filterClasses(), ...(t ? S.classes.map((c) => c.name)
      .filter((j) => [nameKey(j.normalize('NFD').replace(/[̀-ͯ]/g, '')), CLASS_CODES[j]].some((w) => w?.includes(t))) : [])]);
    const pref = (li) => (want.size && prefFor(S.members[li.dataset.no], war).some((j) => want.has(j)) ? 0 : 1);
    const ul = dlg.querySelector('.mlist');
    ul.append(...[...ul.children].sort((x, y) => (x.dataset.g - y.dataset.g) || (pref(x) - pref(y)) || (x.dataset.i - y.dataset.i)));
  };
  // Filter bar (Classes · Inheritance skills · Type) narrows the list together with the search.
  wireFilters(dlg, input.oninput);
  // Escape with a filter list open closes only that list, not the whole picker.
  dlg.addEventListener('keydown', (e) => {
    const open = dlg.querySelector('.fbar details.msel[open]');
    if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); open.open = false; open.querySelector('summary').focus(); }
  }, true);
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); dlg.querySelector('.mlist li:not([hidden]):not(.taken) .mrow')?.click(); } };
  input.focus();
}

function editLabel(war, n) {
  const v = prompt(`Label under Party ${n} (empty for none)`, S.boards[war].labels?.[n] || '');
  if (v !== null) updateDoc(doc(db, 'boards', war), { [`labels.${n}`]: v.trim() }).catch(fail);
}
function renameZone(war, zi) {
  const v = prompt('Zone name', S.boards[war].zones[zi].name);
  if (v?.trim()) relayout(war, (zs) => zs.map((z, i) => (i === zi ? { ...z, name: v.trim() } : z)));
}
const ZONE_COLOURS = [['#C5EFFF', '#8FE0FF'], ['#FFF2CC', '#FFE599'], ['#E1FFD2', '#B6D7A8'], ['#FFCFC9', '#DD7E6B'], ['#F7E9FF', '#E6C0FF']];
function addZone(war) {
  const v = prompt('New zone name', `ZONE ${String.fromCharCode(65 + S.boards[war].zones.length)}`);
  if (!v?.trim()) return;
  const [bg, border] = ZONE_COLOURS[S.boards[war].zones.length % ZONE_COLOURS.length];
  relayout(war, (zs) => [...zs, { name: v.trim(), bg, border, count: 1, perRow: 5 }]);
}
function resize(war, zi, delta) {
  const b = S.boards[war]; const last = parties(b).filter((p) => p.zi === zi).pop();
  if (delta < 0 && last && [1, 2, 3, 4, 5, 6].some((i) => b.slots?.[`${last.n}_${i}`]) && !confirm(`Party ${last.n} has members. Remove it anyway?`)) return;
  relayout(war, (zs) => zs.map((z, i) => (i === zi ? { ...z, count: Math.max(0, z.count + delta) } : z)));
}

/** Change zones/party counts; party numbers run across zones, so slots, labels and marks are renumbered in one transaction. */
function relayout(war, mutate) {
  const ref = doc(db, 'boards', war);
  return runTransaction(db, async (tx) => {
    const b = { zones: [], ...(await tx.get(ref)).data() };
    const zones = mutate(b.zones.map((z, i) => ({ ...z, _old: i })));
    const map = partyMap(b.zones, zones); // old party number -> new
    const slots = {}; const labels = {}; const noMark = {};
    for (const [k, s] of Object.entries(b.slots || {})) { const [p, i] = k.split('_'); if (map[p]) slots[`${map[p]}_${i}`] = s; }
    for (const [p, l] of Object.entries(b.labels || {})) if (map[p] && l) labels[map[p]] = l;
    for (const [p, v] of Object.entries(b.noMark || {})) if (map[p] && v) noMark[map[p]] = true;
    tx.update(ref, { zones: zones.map(({ _old, ...z }) => z), slots, labels, noMark });
  }).catch(fail);
}

function pasteAbsent(war) {
  const dlg = document.createElement('dialog'); dlg.className = 'paste';
  dlg.innerHTML = `<header><h2>Paste absent list</h2><button class="x" aria-label="Close">${CLOSE}</button></header>
    <label class="hint" for="pa-t">Absent names: one per line or comma separated, as the LEAVE BOT posts them. Matched names are added to the absent list.</label>
    <textarea rows="10" id="pa-t"></textarea><p class="res" role="status"></p>
    <div class="actions"><button class="btn primary" id="apply">Add to absent list</button></div>`;
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('.x').onclick = () => dlg.close();
  dlg.querySelector('#apply').onclick = async () => {
    const byKey = Object.fromEntries(Object.entries(S.members).flatMap(([no, m]) => memberKeys(m).map((k) => [k, no])));
    const names = dlg.querySelector('textarea').value.split(/[\n,]+/).map((s) => s.replace(/^[\s\-•*\d.)]+/, '').trim()).filter(Boolean);
    const found = []; const miss = [];
    for (const nm of names) { const k = nameKey(nm); const no = k && byKey[k]; no ? found.push(no) : miss.push(nm); }
    if (found.length) await setAbsent(war, (a) => [...a, ...found]).catch(fail);
    dlg.querySelector('.res').textContent = `Added ${found.length}.${miss.length ? ` Not matched: ${miss.join(', ')}` : ''}`;
    if (!miss.length) setTimeout(() => dlg.close(), 900);
  };
}
