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

/** Add a member to a war date's absences by hand (someone missing without telling), with a note and who added it. */
async function addHand(war, date, no, note) {
  const ref = doc(db, 'absences', `${war}_${date}`);
  const entry = { note, name: S.members[no]?.ign || '', by: S.me?.username || S.user?.email || '', at: Date.now() };
  await runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) tx.update(ref, { [`manual.${no}`]: entry });
    else tx.set(ref, { war, date, nos: [], names: {}, manual: { [no]: entry } });
  });
}
const fmtAt = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Notes on the report (and its PNG): who was added by hand, on which war, and why.
function notes(r) {
  return r.hand.length ? `<section class="ar-notes"><h2>Added by hand</h2><ul>${r.hand.map((h) => `<li><b>${WAR[h.war][0]} ${day(h.date)}</b>
    <span>#${esc(h.no)} ${esc(h.name)}</span><span class="nt">${esc(h.note) || '–'}</span></li>`).join('')}</ul></section>` : '';
}

function list() {
  const r = absenceReport(records, S.members, month);
  // One field per war: dates and that war's count; red when that war alone is over 1.
  const wars = (x, w) => `<span class="d${x[w].length > 1 ? ' many' : ''}"><span>${x[w].map(day).join(' · ') || '–'}</span><b>${x[w].length}</b></span>`;
  return `<div class="ar-head"><span></span>${heading(r, 'woe')}${heading(r, 'woc')}</div>
    <ol>${r.rows.map((x) => `<li class="${x.woe.length > 1 || x.woc.length > 1 ? 'many' : ''}"><span class="n">#${esc(x.no)}</span><span class="nm">${esc(x.name)}</span>
      ${wars(x, 'woe')}${wars(x, 'woc')}</li>`).join('')
      || `<li class="none">${r.woe.recorded.length || r.woc.recorded.length ? 'Nobody was absent.' : 'No absent list was kept this month.'}</li>`}</ol>${notes(r)}`;
}

// Form and log, outside the poster so they never appear in the PNG.
function handForm() {
  const members = Object.entries(S.members).filter(([, m]) => m.active !== false).sort(([a], [b]) => sortNo(a, b));
  return `<form class="ar-add" id="ar-add"><h2>Add an absence by hand</h2>
    <p class="hint">For someone who missed a war without telling the LEAVE BOT. It counts in this report and the monthly email, with your note.</p>
    <div class="row"><label>War<select name="war"><option value="woe">WoE (Thursday)</option><option value="woc">WoC (Sunday)</option></select></label>
      <label>Date<select name="date" required></select></label>
      <label>Member<select name="no" required><option value="">Choose…</option>${members.map(([no, m]) => `<option value="${esc(no)}">#${esc(no)} ${esc(m.ign)}</option>`).join('')}</select></label>
      <label class="grow">Note<input name="note" required maxlength="200" placeholder="Why, such as: did not show up, no message"></label>
      <button class="btn primary">Add absence</button></div><p class="res err" role="alert"></p></form>`;
}
function handLog(r) {
  return `<section class="ar-log"><h2>Log: added by hand in ${esc(monthName(month))}</h2>${r.hand.length ? `<table><thead><tr><th scope="col">War</th><th scope="col">Member</th><th scope="col">Note</th>
    <th scope="col">Added by</th><th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody>${r.hand.map((h) => `<tr><td>${WAR[h.war][0]} ${day(h.date)}</td>
    <td>#${esc(h.no)} ${esc(h.name)}</td><td>${esc(h.note)}</td><td>${esc(h.by || '–')}${h.at ? `, ${fmtAt(h.at)}` : ''}</td>
    <td><button class="btn ghost sm" data-unhand="${esc(`${h.war}_${h.date}|${h.no}`)}" aria-label="Remove ${esc(h.name)} from ${WAR[h.war][0]} ${day(h.date)}">Remove</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="hint">Nobody was added by hand this month.</p>'}</section>`;
}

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
    <p class="hint">From the absent list of each WoE and WoC board. Red: absent more than once in WoE, or more than once in WoC, this month. Emailed to the guild admin on the last day of each month.</p>
    <div class="ar-wrap"><div class="ar ${bg}" id="ar">
      <header><img src="logo.png" alt="" width="200" height="200"><div><p class="ar-t"><span>LEGENDS</span> ABSENCE REPORT</p>
        <p class="ar-k">${esc(monthName(month).toUpperCase())}</p></div></header>
      ${list()}
      <footer><span>Red: absent more than once in WoE, or more than once in WoC, this month.</span><span>LEGENDS guild · made ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></footer>
    </div></div>
    ${handForm()}${handLog(absenceReport(records, S.members, month))}</section>`;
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
      await addHand(war, f.date.value, no, f.note.value.trim());
      toast(`Added #${no} ${S.members[no]?.ign || ''} as absent for ${WAR[war][0]} ${day(f.date.value)}.`);
      renderAbsences(view);
    } catch (x) { err.textContent = `Not added: ${x.message}`; }
  };
  view.querySelectorAll('[data-unhand]').forEach((b) => {
    b.onclick = async () => {
      const [id, no] = b.dataset.unhand.split('|');
      if (!confirm('Remove this hand-added absence? It no longer counts in the report.')) return;
      try { await updateDoc(doc(db, 'absences', id), { [`manual.${no}`]: deleteField() }); renderAbsences(view); } catch (x) { toast(`Not removed: ${x.message}`, 'error'); }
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
