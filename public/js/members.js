import {
  db, doc, getDoc, setDoc, collection, query, where, getDocs, writeBatch, runTransaction, deleteField, arrayRemove,
} from './firebase.js';
import { S, CLOSE, esc, icon, isMerc, sortNo, nameKey, memberKeys, toast, webp, SKILLS, skillImg, skillBase, skillTier } from './data.js';
import { STAR } from './board.js';
import { freeNos } from './logic.js';
import { filterBar, wireFilters, matches } from './filters.js';

let filter = { text: '', kind: 'all' };
const KINDS = { all: 'All members', th: 'Thai (1–100)', en: 'English (101+)', merc: 'Mercenaries', inactive: 'Inactive', excluded: 'Excluded from reports' };
const KIND_OF = (no) => (isMerc(no) ? 'merc' : parseInt(no) > 100 ? 'en' : 'th');
const PIC_KINDS = { equipment: 'Equipment', runes: 'Runes', frostcore: 'Frostcore' };

export function renderMembers(view) {
  view.innerHTML = `<section class="members">
    <div class="bar"><h1>Members</h1><span class="counts" id="mcount"></span><span class="sp"></span>
      <label>Search <input type="search" id="msearch" placeholder="Name, number or UID" value="${esc(filter.text)}"></label>
      <label>Show <select id="mkind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === filter.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn primary" id="madd">Add member</button></div>
    ${filterBar()}
    <div class="table-wrap"><table><thead><tr><th scope="col">No</th><th scope="col">IGN</th><th scope="col">Classes <small>(E preferred for WoE, C preferred for WoC)</small></th>
      <th scope="col">Inheritance skills</th><th scope="col">Type</th><th scope="col">UID</th><th scope="col">LINE</th><th scope="col">Notes</th><th scope="col"><span class="vh">Edit</span></th></tr></thead>
      <tbody id="mrows"></tbody></table></div></section>`;
  const draw = () => {
    const t = nameKey(filter.text); const raw = filter.text.trim().replace(/^#/, '');
    const rows = Object.entries(S.members).filter(([no, m]) => {
      if (filter.kind === 'inactive' ? m.active !== false : filter.kind === 'excluded' ? !m.excludeFromReports
        : filter.kind !== 'all' && (KIND_OF(no) !== filter.kind || m.active === false)) return false;
      if (!matches(m)) return false;
      return !raw || no.toLowerCase() === raw.toLowerCase() || (t && memberKeys(m).some((k) => k.includes(t))) || (m.uid || '').includes(raw)
        || (t.length > 2 && (m.inherit || []).some((s) => nameKey(s).includes(t)));
    }).sort(([a], [b]) => sortNo(a, b));
    view.querySelector('#mcount').textContent = `${rows.length} shown · ${Object.keys(S.members).length} total`;
    view.querySelector('#mrows').innerHTML = rows.map(([no, m]) => `<tr class="${m.active === false ? 'inactive' : ''}">
      <td class="no">#${esc(no)}</td><td class="ign">${esc(m.ign)}${m.norm && nameKey(m.norm) !== nameKey(m.ign) ? `<span class="nrm" title="Normalised name">${esc(m.norm)}</span>` : ''}${m.active === false ? ' <small>inactive</small>' : ''}${m.excludeFromReports ? ' <small>no reports</small>' : ''}</td>
      <td class="cls">${(m.jobs || []).map((j) => `<span class="cj" title="${esc(j)}${m.prefWoe?.includes(j) ? ' · WoE preferred' : ''}${m.prefWoc?.includes(j) ? ' · WoC preferred' : ''}">
        <img src="${icon(j)}" alt="${esc(j)}" width="24" height="24"><span class="pf">${m.prefWoe?.includes(j) ? '<abbr title="Preferred for WoE">E</abbr>' : ''}${m.prefWoc?.includes(j) ? '<abbr title="Preferred for WoC">C</abbr>' : ''}</span></span>`).join('')}</td>
      <td class="inh">${(m.inherit || []).map((s) => skillImg(s, 24)).join('')}${m.inheritNote ? ` <small class="skt">${esc(m.inheritNote)}</small>` : ''}</td>
      <td>${esc(m.type)}</td><td class="num">${esc(m.uid)}</td><td>${esc(m.line)}</td><td class="notes">${esc(m.notes)}</td>
      <td><button class="btn ghost sm" data-edit="${esc(no)}" aria-label="Edit ${esc(m.ign)}">Edit</button></td></tr>`).join('')
      || '<tr><td colspan="9" class="empty-note">No member matches. Clear the search and filters, or choose All members.</td></tr>';
    view.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => editMember(b.dataset.edit); });
  };
  view.querySelector('#msearch').oninput = (e) => { filter.text = e.target.value; draw(); };
  view.querySelector('#mkind').onchange = (e) => { filter.kind = e.target.value; draw(); };
  view.querySelector('#madd').onclick = () => editMember(null);
  wireFilters(view, draw); // draws the rows
}

const noOptions = (kind) => freeNos(S.members, kind).map((n) => `<option>${n}</option>`).join('') || '<option value="">No free number</option>';

/** Downscale to WebP under `limit` characters: Firestore documents cap at 1 MiB (Spark plan has no Storage). */
async function shrink(file, steps, limit) {
  for (const [max, q] of steps) { const url = await webp(file, max, q); if (url.length < limit) return url; }
  throw new Error('Picture is too large even after shrinking.');
}
const FULL = [[1600, 0.85], [1600, 0.7], [1280, 0.7], [1024, 0.6], [800, 0.5]];
const THUMB = [[240, 0.7], [160, 0.6]];

function editMember(no) {
  const m = no ? S.members[no] : { ign: '', norm: '', uid: '', type: '', line: '', notes: '', jobs: [], prefWoe: [], prefWoc: [], inherit: [], inheritNote: '', active: true, excludeFromReports: false };
  const dlg = document.createElement('dialog'); dlg.className = 'medit';
  dlg.setAttribute('aria-labelledby', 'me-h');
  const row = (c) => `<tr><th scope="row"><img src="${icon(c)}" alt="" width="24" height="24">${esc(c)}</th>
    <td><input type="checkbox" name="job" value="${esc(c)}" ${m.jobs.includes(c) ? 'checked' : ''} aria-label="Can play ${esc(c)}"></td>
    <td><input type="checkbox" name="woe" value="${esc(c)}" ${m.prefWoe?.includes(c) ? 'checked' : ''} aria-label="${esc(c)} preferred for WoE"></td>
    <td><input type="checkbox" name="woc" value="${esc(c)}" ${m.prefWoc?.includes(c) ? 'checked' : ''} aria-label="${esc(c)} preferred for WoC"></td></tr>`;
  dlg.innerHTML = `<form method="dialog"><header><h2 id="me-h">${no ? `Edit #${esc(no)} ${esc(m.ign)}` : 'Add member'}</h2><button type="button" class="x" aria-label="Close">${CLOSE}</button></header>
    <div class="cols"><div class="fields">
      ${no ? '' : `<label>Group<select name="kind"><option value="th">Thai (1–100)</option><option value="en">English (101+)</option><option value="merc">Mercenary (no WoC)</option></select></label>
        <label>Number <small>free numbers only</small><select name="no" required>${noOptions('th')}</select></label>`}
      <label>In-game name<input name="ign" required value="${esc(m.ign)}"></label>
      <label>Normalised name<input name="norm" value="${esc(m.norm || '')}" aria-describedby="me-norm">
        <small id="me-norm">Plain spelling used to match the LEAVE BOT and pasted lists, such as PENTOR for PENŦOR. Leave empty to match on the in-game name.</small></label>
      <label>UID<input name="uid" inputmode="numeric" value="${esc(m.uid)}"></label>
      <label>Type<select name="type">${['', 'DPS', 'SUP', 'Both'].map((t) => `<option ${t === m.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>LINE name<input name="line" value="${esc(m.line)}"></label>
      <label>Notes<textarea name="notes" rows="2">${esc(m.notes)}</textarea></label>
      <label class="check"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''}> Active (listed as Unassigned when not in a party)</label>
      <label class="check"><input type="checkbox" name="excl" ${m.excludeFromReports ? 'checked' : ''}> Exclude from Discord reports</label>
    </div><div><label class="sksearch cl">Search classes<input type="search" data-find=".classes tbody tr" placeholder="Class name" autocomplete="off"></label><div class="classes"><table><thead><tr><th scope="col">Class</th><th scope="col">Can play</th><th scope="col">WoE ${STAR}</th><th scope="col">WoC ${STAR}</th></tr></thead>
      <tbody>${S.classes.map((c) => row(c.name)).join('')}</tbody></table></div></div></div>
    <h3>Inheritance skills <small>tier I or II; "Yes" when the tier is not known</small></h3>
    <label class="sksearch">Search skills<input type="search" data-find=".skills > label" placeholder="Skill or where it comes from" autocomplete="off"></label>
    <div class="skills">${SKILLS.map((s) => { const cur = (m.inherit || []).find((x) => skillBase(x) === s.name); const v = cur ? skillTier(cur) || 'x' : '';
      return `<label><img src="icons/skills/${s.icon}.png" alt="" width="24" height="24"><span>${esc(s.name)} <small>${esc(s.from)}</small></span>
        <select name="sk" data-skill="${esc(s.name)}">${[['', 'No'], ['x', 'Yes'], ['I', 'I'], ['II', 'II']].map(([o, t]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`; }).join('')}</div>
    <label class="sknote">Other inheritance notes<input name="inheritNote" value="${esc(m.inheritNote || '')}"></label>
    ${no ? `<h3>Pictures <small>equipment, runes and frostcore per class</small></h3><div class="pics" id="pics"><p class="loading">Loading pictures…</p></div>` : ''}
    <p class="res err" role="alert"></p>
    <div class="actions">${no ? '<button type="button" class="btn danger" id="mdel">Delete member</button>' : ''}<span class="sp"></span>
      <button type="button" class="btn ghost" id="mcancel">Cancel</button><button class="btn primary" value="save">Save</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  const f = dlg.querySelector('form'); const err = dlg.querySelector('.res');
  dlg.querySelector('.x').onclick = dlg.querySelector('#mcancel').onclick = () => dlg.close();
  f.kind?.addEventListener('change', () => { f.no.innerHTML = noOptions(f.kind.value); });
  // Skill and class searches only hide rows; hidden choices are still saved. Enter would submit the form, so it is ignored here.
  dlg.querySelectorAll('input[data-find]').forEach((q) => {
    q.oninput = () => { const t = q.value.trim().toLowerCase(); dlg.querySelectorAll(q.dataset.find).forEach((l) => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); };
    q.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const raw = f.no?.value.trim().toUpperCase() || '';
    // "07" and "7" are the same player number.
    const id = no || (raw.startsWith('M') ? `M${parseInt(raw.slice(1), 10)}` : String(parseInt(raw, 10)));
    const vals = (n) => [...f.querySelectorAll(`input[name=${n}]:checked`)].map((i) => i.value);
    const jobs = vals('job');
    const data = { ign: f.ign.value.trim(), norm: f.norm.value.trim(), uid: f.uid.value.trim(), type: f.type.value, line: f.line.value.trim(), notes: f.notes.value.trim(),
      jobs, prefWoe: vals('woe').filter((j) => jobs.includes(j)), prefWoc: vals('woc').filter((j) => jobs.includes(j)),
      inherit: [...f.querySelectorAll('select[name=sk]')].filter((x) => x.value).map((x) => (x.value === 'x' ? x.dataset.skill : `${x.dataset.skill} ${x.value}`)),
      inheritNote: f.inheritNote.value.trim(), active: f.active.checked, excludeFromReports: f.excl.checked };
    try {
      if (!no) {
        if (f.kind.value === 'merc' ? !/^M[1-9]\d*$/.test(id) : !/^[1-9]\d*$/.test(id)) throw new Error('Mercenaries are numbered M1, M2…; players use plain numbers.');
        if (f.kind.value === 'th' && +id > 100) throw new Error('Thai players use 1–100.');
        if (f.kind.value === 'en' && +id < 101) throw new Error('English players use 101 and up.');
        if ((await getDoc(doc(db, 'members', id))).exists()) throw new Error(`#${id} is already taken.`);
      }
      await setDoc(doc(db, 'members', id), data);
      toast(`Saved #${id} ${data.ign}.`); dlg.close();
    } catch (x) { err.textContent = x.message; }
  };
  dlg.querySelector('#mdel')?.addEventListener('click', () => deleteMember(no, m.ign).then((ok) => ok && dlg.close()).catch((x) => { err.textContent = x.message; }));
  if (no) loadPics(dlg, no, m);
}

async function loadPics(dlg, no, m) {
  const box = dlg.querySelector('#pics');
  let have;
  try { have = Object.fromEntries((await getDocs(query(collection(db, 'pictures'), where('no', '==', no)))).docs.map((d) => [d.id, d.data()])); } catch (x) {
    box.innerHTML = `<p class="err" role="alert">Pictures could not be loaded: ${esc(x.message)}. Close and reopen this member to try again.</p>`; return;
  }
  box.innerHTML = m.jobs.length ? m.jobs.map((c) => `<div class="picrow"><span class="pc"><img src="${icon(c)}" alt="" width="24" height="24">${esc(c)}</span>
    ${Object.entries(PIC_KINDS).map(([k, label]) => {
      const id = `${no}_${c}_${k}`; const p = have[id];
      return `<div class="pic">${p ? `<button type="button" class="thumb" data-view="${esc(id)}" aria-label="View ${label}"><img src="${esc(p.thumb)}" alt=""></button>
        <small>${label}</small><button type="button" class="link" data-del="${esc(id)}">Remove</button>`
        : `<label class="up">Add ${label.toLowerCase()}<input type="file" accept="image/*" data-id="${esc(id)}" data-cls="${esc(c)}" data-kind="${k}"></label>`}</div>`;
    }).join('')}</div>`).join('') : '<p class="hint">Tick classes this member can play, save, then add pictures.</p>';
  box.querySelectorAll('input[type=file]').forEach((inp) => {
    inp.onchange = async () => {
      try {
        const [dataUrl, thumb] = await Promise.all([shrink(inp.files[0], FULL, 700000), shrink(inp.files[0], THUMB, 90000)]);
        const id = inp.dataset.id; const batch = writeBatch(db);
        batch.set(doc(db, 'pictures', id), { no, cls: inp.dataset.cls, kind: inp.dataset.kind, thumb, at: Date.now(), by: S.me.username });
        batch.set(doc(db, 'pictureFull', id), { no, dataUrl });
        await batch.commit();
        loadPics(dlg, no, m);
      } catch (x) { toast(`Picture not saved: ${x.message}`, 'error'); }
    };
  });
  box.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = () => {
      if (!confirm('Remove this picture?')) return;
      const batch = writeBatch(db); batch.delete(doc(db, 'pictures', b.dataset.del)); batch.delete(doc(db, 'pictureFull', b.dataset.del));
      batch.commit().then(() => loadPics(dlg, no, m)).catch((x) => toast(`Not removed: ${x.message}`, 'error'));
    };
  });
  box.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => {
      const v = document.createElement('dialog'); v.className = 'viewer';
      // Show the thumbnail at once, swap in the full picture when it arrives.
      v.innerHTML = `<button class="x" aria-label="Close">${CLOSE}</button><img src="${esc(have[b.dataset.view].thumb)}" alt="">`;
      document.body.append(v); v.showModal(); v.onclick = () => v.close(); v.addEventListener('close', () => v.remove());
      getDoc(doc(db, 'pictureFull', b.dataset.view)).then((d) => { if (d.exists()) v.querySelector('img').src = d.data().dataUrl; })
        .catch((x) => toast(`Full picture not loaded: ${x.message}`, 'error'));
    };
  });
}

async function deleteMember(no, ign) {
  if (!confirm(`Delete #${no} ${ign}? This removes them from both boards and deletes their pictures.`)) return false;
  const pics = await getDocs(query(collection(db, 'pictures'), where('no', '==', no)));
  // Boards are read inside the transaction so a slot another officer just filled with this member is cleared too.
  await runTransaction(db, async (tx) => {
    const refs = ['woe', 'woc'].map((war) => doc(db, 'boards', war));
    const boards = await Promise.all(refs.map((r) => tx.get(r)));
    tx.delete(doc(db, 'members', no));
    pics.forEach((d) => { tx.delete(d.ref); tx.delete(doc(db, 'pictureFull', d.id)); });
    boards.forEach((b, i) => {
      if (!b.exists()) return;
      const upd = { absent: arrayRemove(no) };
      for (const [k, s] of Object.entries(b.data().slots || {})) if (s.no === no) upd[`slots.${k}`] = deleteField();
      tx.update(refs[i], upd);
    });
  });
  toast(`Deleted #${no} ${ign}.`);
  return true;
}
