import { db, collection, query, where, getDocs } from './firebase.js';
import { S, esc, toast } from './data.js';
import { absenceReport, isoDate, bangkokToday } from './logic.js';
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

function list() {
  const r = absenceReport(records, S.members, month);
  // One field per war: dates and that war's count; red when that war alone is over 1.
  const wars = (x, w) => `<span class="d${x[w].length > 1 ? ' many' : ''}"><span>${x[w].map(day).join(' · ') || '–'}</span><b>${x[w].length}</b></span>`;
  return `<div class="ar-head"><span></span>${heading(r, 'woe')}${heading(r, 'woc')}</div>
    <ol>${r.rows.map((x) => `<li class="${x.woe.length > 1 || x.woc.length > 1 ? 'many' : ''}"><span class="n">#${esc(x.no)}</span><span class="nm">${esc(x.name)}</span>
      ${wars(x, 'woe')}${wars(x, 'woc')}</li>`).join('')
      || `<li class="none">${r.woe.recorded.length || r.woc.recorded.length ? 'Nobody was absent.' : 'No absent list was kept this month.'}</li>`}</ol>`;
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
    </div></div></section>`;
  view.querySelector('#ar-m').onchange = (e) => { if (e.target.value) { month = e.target.value; renderAbsences(view); } };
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
