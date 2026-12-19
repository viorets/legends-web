import { db, collection, query, where, getDocs, doc, runTransaction, updateDoc, deleteField } from './firebase.js';
import { S, esc, toast, sortNo, isMerc } from './data.js';
import { absenceReport, isoDate, bangkokToday, warDays } from './logic.js';
import { fontCSS, download } from './export.js';

// Monthly absence report, styled after page 1 of the guild's Canva "LEGENDS TOP 600" poster.
const MONTSERRAT = 'Montserrat:ital,wght@0,300;0,700;0,800;1,900';
const WAR = { woe: ['WOE', 'Thursday'], woc: ['WOC', 'Sunday'] };
const BG = { black: 'Black', ember: 'Ember gradient' };
const BG_KEY = 'legends.reportBg';
const monthName = (m) => new Date(`${m}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const day = (iso) => String(+iso.slice(8));
const today = () => isoDate(bangkokToday());
let month = today().slice(0, 7);
let records = null;

if (!document.getElementById('montserrat')) {
  document.head.append(Object.assign(document.createElement('link'), { id: 'montserrat', rel: 'stylesheet',
    href: `https://fonts.googleapis.com/css2?family=${MONTSERRAT.replace(/ /g, '+')}&display=swap` }));
}

async function load(m) {
  const q = query(collection(db, 'absences'), where('date', '>=', `${m}-01`), where('date', '<=', `${m}-31`));
  return (await getDocs(q)).docs.map((d) => d.data());
}

// Column heading above that war's field; today's war is not "missing" yet, LEAVE BOT posts at 17:00.
function heading(r, war) {
  const missing = r[war].days.filter((d) => !r[war].recorded.includes(d) && d < today());
  return `<div class="h"><b>${WAR[war][0]}</b><small>${WAR[war][1]} ${r[war].days.map(day).join(', ')}${missing.length ? `<br>No list kept for ${missing.map(day).join(', ')}` : ''}</small></div>`;
}

const handEntry = (no, note, extra = {}) => ({ ...extra, note, name: S.members[no]?.ign || '', by: S.me?.username || S.user?.email || '', at: Date.now() });
/** Add a member to a war date's absences by hand (someone missing without telling), with a note and who added it. */
async function addHand(war, date, no, note, points) {
  const ref = doc(db, 'absences', `${war}_${date}`);
  const entry = handEntry(no, note, { points });
  await runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) tx.update(ref, { [`manual.${no}`]: entry, [`removed.${no}`]: deleteField() });
    else tx.set(ref, { war, date, nos: [], names: {}, manual: { [no]: entry } });
  });
}
/** Take a member off a war date's absences by hand (listed absent but did join), with a note; the board list stays as it was. */
const removeHand = (war, date, no, note) => updateDoc(doc(db, 'absences', `${war}_${date}`),
  { [`removed.${no}`]: handEntry(no, note), [`manual.${no}`]: deleteField() });
// Members counted absent on one war date: the board list minus those removed by hand, plus those added by hand.
const absentOn = (war, date) => {
  const r = records.find((x) => x.war === war && x.date === date) || {};
  return [...new Set([...(r.nos || []).filter((n) => !r.removed?.[n]), ...Object.keys(r.manual || {})])].sort(sortNo);
};
const fmtAt = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function list() {
  const r = absenceReport(records, S.members, month);
  // One field per war: dates and that war's points; red when that war alone is over 1 point. ×2: an uninformed leave.
  const wars = (x, w) => `<span class="d${x.pts[w] > 1 ? ' many' : ''}"><span>${x[w].map((d) => day(d) + (x.x2.includes(d) ? '×2' : '')).join(' · ') || '–'}</span><b>${x.pts[w]}</b></span>`;
  return `<div class="ar-head"><span></span>${heading(r, 'woe')}${heading(r, 'woc')}</div>
    <ol>${r.rows.map((x) => `<li class="${x.pts.woe > 1 || x.pts.woc > 1 ? 'many' : ''}"><span class="n">#${esc(x.no)}</span><span class="nm">${esc(x.name)}</span>
      ${wars(x, 'woe')}${wars(x, 'woc')}</li>`).join('')
      || `<li class="none">${r.woe.recorded.length || r.woc.recorded.length ? 'Nobody was absent.' : 'No absent list was kept this month.'}</li>`}</ol>`;
}

// Form and log, outside the poster so they never appear in the PNG.
function handForm() {
  const members = Object.entries(S.members).filter(([, m]) => m.active !== false).sort(([a], [b]) => sortNo(a, b));
  return `<form class="ar-add" id="ar-add"><h2>Add an absence by hand</h2>
    <p class="hint">For someone who missed a war without telling the LEAVE BOT. It counts in this report and the monthly email; the note shows only in the log below.</p>
    <div class="row"><label>War<select name="war"><option value="woe">WoE (Thursday)</option><option value="woc">WoC (Sunday)</option></select></label>
      <label>Date<select name="date" required></select></label>
      <label>Member<select name="no" required><option value="">Choose…</option>${members.map(([no, m]) => `<option value="${esc(no)}">#${esc(no)} ${esc(m.ign)}</option>`).join('')}</select></label>
      <label>Points<select name="points"><option value="1">1</option><option value="2">2: uninformed leave</option></select></label>
      <label class="grow">Note<input name="note" required maxlength="200" placeholder="Why, such as: did not show up, no message"></label>
      <button class="btn primary">Add absence</button></div><p class="res err" role="alert"></p></form>
    <form class="ar-add" id="ar-rm"><h2>Remove an absence by hand</h2>
    <p class="hint">For someone on the absent list who did join the war. They no longer count in this report and the monthly email; the board's list stays as it is, and the note shows only in the log below.</p>
    <div class="row"><label>War<select name="war"><option value="woe">WoE (Thursday)</option><option value="woc">WoC (Sunday)</option></select></label>
      <label>Date<select name="date" required></select></label>
      <label>Member<select name="no" required></select></label>
      <label class="grow">Note<input name="note" required maxlength="200" placeholder="Why, such as: joined late, LEAVE BOT post was a mistake"></label>
      <button class="btn primary">Remove absence</button></div><p class="res err" role="alert"></p></form>`;
}
function handLog(r) {
  return `<section class="ar-log"><h2>Log: ${esc(monthName(month))}</h2>${r.hand.length ? `<ul>${r.hand.map((h) => `<li>
    <div class="hw"><b>${WAR[h.war][0]} ${day(h.date)}</b> <span class="kind ${h.kind}">${h.kind === 'add' ? `Added, ${h.points} point${h.points > 1 ? 's' : ''}` : 'Removed'}</span> #${esc(h.no)} ${esc(h.name)}</div><p>${esc(h.note)}</p>
    <div class="by"><small>${esc(h.by || '–')}${h.at ? `, ${fmtAt(h.at)}` : ''}</small>
    <button class="link" data-unhand="${esc(`${h.war}_${h.date}|${h.no}|${h.kind}`)}" aria-label="${h.kind === 'add' ? 'Remove' : 'Undo removing'} ${esc(h.name)} ${h.kind === 'add' ? 'from' : 'for'} ${WAR[h.war][0]} ${day(h.date)}">${h.kind === 'add' ? 'Remove' : 'Undo'}</button></div></li>`).join('')}</ul>`
    : '<p class="hint">Nobody was added or removed by hand this month.</p>'}</section>`;
}

// The poster is 1200px wide (its PNG size); on screen it shrinks to fit beside the side panel. The scale sits on a
// wrapper, so the PNG drawn from #ar stays full size.
function fitPoster() {
  const wrap = document.querySelector('.ar-wrap'); const fit = wrap?.firstElementChild; const ar = document.getElementById('ar');
  if (!ar) return;
  const s = Math.min(1, wrap.clientWidth / ar.offsetWidth);
  fit.style.transform = s < 1 ? `scale(${s})` : ''; wrap.style.height = `${ar.offsetHeight * s}px`;
}
addEventListener('resize', fitPoster);

export async function renderAbsences(view) {
  const bg = localStorage.getItem(BG_KEY) || 'black';
  // Reloaded on every visit so absences marked since then show up.
  if (!view.querySelector('#ar')) view.innerHTML = '<p class="loading">Loading absences…</p>';
  const m = month;
  let got;
  try { got = await load(m); } catch (e) { view.innerHTML = `<p class="err" role="alert">Could not load absences: ${esc(e.message)}</p>`; return; }
  // The officer moved on, or picked another month, while this one loaded.
  if (location.hash !== '#/absences' || m !== month) return;
  records = got;
  view.innerHTML = `<section class="absences">
    <div class="bar"><h1>Absences</h1><span class="sp"></span>
      <label>Month <input type="month" id="ar-m" value="${month}" max="${today().slice(0, 7)}"></label>
      <label>Background <select id="ar-bg">${Object.entries(BG).map(([k, v]) => `<option value="${k}" ${k === bg ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn gold" id="ar-png">Download PNG</button></div>
    <p class="hint">From the absent list of each WoE and WoC board. Numbers are points: 1 per absence, 2 for an uninformed leave (×2). Red: more than 1 point in WoE, or more than 1 in WoC, this month. Emailed to the guild admin on the last day of each month.</p>
    <div class="ar-cols"><div class="ar-wrap"><div class="ar-fit"><div class="ar ${bg}" id="ar">
      <header><img src="logo.png" alt="" width="200" height="200"><div><p class="ar-t"><span>LEGENDS</span> ABSENCE REPORT</p>
        <p class="ar-k">${esc(monthName(month).toUpperCase())}</p></div></header>
      ${list()}
      <footer><span>Points: 1 per absence, 2 for an uninformed leave (×2). Red: more than 1 point in WoE, or in WoC, this month.</span><span>LEGENDS guild · made ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></footer>
    </div></div></div>
    <aside class="ar-side" aria-label="Absences added or removed by hand">${handForm()}${handLog(absenceReport(records, S.members, month))}</aside></div></section>`;
  fitPoster(); document.fonts?.ready.then(fitPoster); // Montserrat can change the poster height once loaded
  view.querySelector('#ar-m').onchange = (e) => { if (e.target.value) { month = e.target.value; renderAbsences(view); } };
  // Hand-added absences: war days of the shown month up to today; mercenaries cannot join WoC.
  const f = view.querySelector('#ar-add');
  const fillDates = () => {
    const days = warDays(month, f.war.value).filter((d) => d <= today());
    f.date.innerHTML = days.map((d) => `<option value="${d}">${new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</option>`).reverse().join('')
      || '<option value="">No war yet this month</option>';
    [...f.no.options].forEach((o) => { o.hidden = f.war.value === 'woc' && isMerc(o.value); });
  };
  f.war.onchange = fillDates; fillDates();
  f.onsubmit = async (e) => {
    e.preventDefault(); const err = f.querySelector('.res'); err.textContent = '';
    const war = f.war.value; const no = f.no.value;
    if (war === 'woc' && isMerc(no)) { err.textContent = 'Mercenaries cannot join WoC.'; return; }
    try {
      await addHand(war, f.date.value, no, f.note.value.trim(), +f.points.value);
      toast(`Added #${no} ${S.members[no]?.ign || ''} as absent for ${WAR[war][0]} ${day(f.date.value)}.`);
      renderAbsences(view);
    } catch (x) { err.textContent = `Not added: ${x.message}`; }
  };
  // Remove form: war days up to today, then only members counted absent on the chosen date.
  const rm = view.querySelector('#ar-rm');
  const fillAbsent = () => {
    const nos = rm.date.value ? absentOn(rm.war.value, rm.date.value) : [];
    rm.no.innerHTML = nos.length ? `<option value="">Choose…</option>${nos.map((no) => `<option value="${esc(no)}">#${esc(no)} ${esc(S.members[no]?.ign || '')}</option>`).join('')}`
      : '<option value="">Nobody is absent on this date</option>';
  };
  const fillRmDates = () => {
    rm.date.innerHTML = warDays(month, rm.war.value).filter((d) => d <= today()).map((d) => `<option value="${d}">${new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</option>`).reverse().join('')
      || '<option value="">No war yet this month</option>';
    fillAbsent();
  };
  rm.war.onchange = fillRmDates; rm.date.onchange = fillAbsent; fillRmDates();
  rm.onsubmit = async (e) => {
    e.preventDefault(); const err = rm.querySelector('.res'); err.textContent = '';
    const war = rm.war.value; const no = rm.no.value;
    try {
      await removeHand(war, rm.date.value, no, rm.note.value.trim());
      toast(`Removed #${no} ${S.members[no]?.ign || ''} from the absent list for ${WAR[war][0]} ${day(rm.date.value)}.`);
      renderAbsences(view);
    } catch (x) { err.textContent = `Not removed: ${x.message}`; }
  };
  view.querySelectorAll('[data-unhand]').forEach((b) => {
    b.onclick = async () => {
      const [id, no, kind] = b.dataset.unhand.split('|');
      const add = kind === 'add';
      if (!confirm(add ? 'Remove this hand-added absence? It no longer counts in the report.' : 'Undo this removal? The member counts as absent again.')) return;
      try { await updateDoc(doc(db, 'absences', id), { [`${add ? 'manual' : 'removed'}.${no}`]: deleteField() }); renderAbsences(view); } catch (x) { toast(`Not changed: ${x.message}`, 'error'); }
    };
  });
  view.querySelector('#ar-bg').onchange = (e) => { localStorage.setItem(BG_KEY, e.target.value); view.querySelector('#ar').className = `ar ${e.target.value}`; };
  view.querySelector('#ar-png').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Drawing…';
    try {
      const node = view.querySelector('#ar');
      await Promise.all([...node.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
      let fontEmbedCSS = '';
      try { fontEmbedCSS = await fontCSS([...new Set(node.textContent)].join(''), [MONTSERRAT]); } catch { /* system fonts */ }
      const blob = await window.htmlToImage.toBlob(node, { pixelRatio: 2, fontEmbedCSS });
      if (!blob) throw new Error('The image could not be drawn.');
      download(blob, `Absences_${month}.png`);
    } catch (x) { toast(`Could not draw the image: ${x.message}`, 'error'); }
    btn.disabled = false; btn.textContent = 'Download PNG';
  };
}
