import { db, doc, updateDoc, writeBatch } from './firebase.js';
import { S, CLOSE, esc, icon, parties, toast, nextWar, stillNeeded } from './data.js';
import { snapshot, issues } from './logic.js';

const WAR = { woe: 'WoE', woc: 'WoC' };
const CANVAS = 2296; // the reference WoE image width; every size in css/export.css is measured against it
const OUT_WIDTH = 2560; // 2K
// Families for the export, in fallback order. Google returns only the glyphs we ask for (text=), so this stays small.
const FONTS = ['Noto Sans:wght@400;700', 'Noto Sans Thai:wght@400;700', 'Noto Sans JP:wght@400;700', 'Noto Sans KR:wght@400;700',
  'Noto Sans Symbols:wght@400;700', 'Noto Sans Symbols 2', 'Noto Sans Math', 'Noto Sans Armenian:wght@400;700',
  'Noto Sans Arabic:wght@400;700', 'Noto Serif Tibetan:wght@400;700'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
export function fileName(war, d = new Date()) {
  return `${WAR[war]}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}.${pad(d.getMinutes())}.png`;
}

/** The export sheet: same structure and look as C:\Download\WoE_/WoC_2026-12-16_16.29.png. */
// A zone's parties in rows of its per-row count: a row with one party sits left, fuller rows are centred (user, 17 Dec).
const rowsOf = (list, per) => Array.from({ length: Math.ceil(list.length / per) }, (_, i) => list.slice(i * per, (i + 1) * per));
export function buildSheet(war) {
  const b = S.boards[war]; const ps = parties(b); let pi = 0;
  const zones = b.zones.map((z) => {
    const mine = ps.slice(pi, pi += z.count);
    const per = Math.min(z.perRow || 5, 5);
    return `<section class="xz" style="background:${esc(z.bg)};--b:${esc(z.border)}"><h2>${esc(z.name)}</h2>
      <div class="xg" style="width:${per * 355 + (per - 1) * 42}px">${rowsOf(mine, per).map((row) => `<div class="xr${row.length === 1 ? ' one' : ''}">${row.map((p) => `<div class="xb">
        <h3>Party ${p.n}</h3>${war === 'woc' ? `<h4>${esc(p.label)}</h4>` : ''}<ol>${[1, 2, 3, 4, 5, 6].map((i) => {
          const s = b.slots?.[`${p.n}_${i}`]; const m = s && S.members[s.no];
          return `<li><b>(${i})</b>${m && s.job ? `<img class="xi" src="${icon(s.job)}" alt="">` : '<i class="xi"></i>'}<span>${esc(m?.ign || '')}</span>${i === 1 && m && !b.noMark?.[p.n] ? '<img class="xa" src="icons/attention.png" alt="">' : ''}</li>`;
        }).join('')}</ol></div>`).join('')}</div>`).join('')}</div></section>`;
  }).join('');
  const host = document.getElementById('xp-host');
  host.innerHTML = `<div class="xp ${war}" style="width:${CANVAS}px"><h1>${esc(b.title || WAR[war].toUpperCase())}</h1>${zones}</div>`;
  return host.firstElementChild;
}

export async function fontCSS(text, extra = []) {
  const fam = [...extra, ...FONTS].map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}`).join('&');
  let css = await (await fetch(`https://fonts.googleapis.com/css2?${fam}&text=${encodeURIComponent(text)}&display=block`)).text();
  const urls = [...new Set(css.match(/https:\/\/fonts\.gstatic\.com[^)]+/g) || [])];
  await Promise.all(urls.map(async (u) => {
    const blob = await (await fetch(u)).blob();
    const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
    css = css.split(u).join(data);
  }));
  return css;
}

export async function renderPng(war) {
  const node = buildSheet(war);
  await Promise.all([...node.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  let fontEmbedCSS = '';
  try { fontEmbedCSS = await fontCSS([...new Set(node.textContent)].join('')); } catch (e) {
    console.warn('Font subset download failed; system fonts used', e);
  }
  const blob = await window.htmlToImage.toBlob(node, {
    pixelRatio: OUT_WIDTH / CANVAS, backgroundColor: '#ffffff', fontEmbedCSS, width: CANVAS, height: node.offsetHeight,
  });
  if (!blob) throw new Error('The image could not be drawn.');
  return blob;
}

/** Post to the webhook; retries network errors and 5xx, honours 429 retry_after. Throws when it finally fails. */
export async function sendToDiscord(blob, name, content) {
  const url = S.discord?.webhookUrl;
  if (!url) throw new Error('No Discord webhook is set. An admin adds it in Admin.');
  let last = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    const fd = new FormData();
    fd.append('payload_json', JSON.stringify({ content, attachments: [{ id: 0, filename: name }] }));
    fd.append('files[0]', blob, name);
    let res;
    try { res = await fetch(`${url}${url.includes('?') ? '&' : '?'}wait=true`, { method: 'POST', body: fd }); } catch (e) { last = e.message; }
    if (res?.ok) return res.json();
    if (res?.status === 429) { const j = await res.json().catch(() => ({})); await sleep((j.retry_after || 2) * 1000 + 250); continue; }
    if (res && res.status < 500) throw new Error(`Discord refused the post (${res.status}). Check the webhook in Admin.`);
    if (res) last = `Discord error ${res.status}`;
    if (attempt < 4) await sleep(1000 * 2 ** attempt);
  }
  throw new Error(`Discord did not take the post after 4 tries (${last}).`);
}

export function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const PART = 700000; const MAX_PARTS = 4; // base64 chars per doc (Firestore caps a doc at 1 MiB)
const toB64 = (blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
/** Add the image to `batch` as `col/id` (meta) plus `col/id_0..3` (base64 parts); unused parts are deleted. */
function putChunks(batch, col, id, b64, meta) {
  const parts = Math.ceil(b64.length / PART);
  if (parts > MAX_PARTS) throw new Error('Image too large to store.');
  for (let i = 0; i < MAX_PARTS; i++) {
    const ref = doc(db, col, `${id}_${i}`);
    if (i < parts) batch.set(ref, { data: b64.slice(i * PART, (i + 1) * PART) }); else batch.delete(ref);
  }
  batch.set(doc(db, col, id), { ...meta, parts });
}
/** Save the image where the guild bot can fetch it (Admin → Bot access). Skipped until an admin creates a bot key. */
export async function publishForBot(war, blob, name) {
  const key = S.bot?.key; if (!key) return;
  const batch = writeBatch(db);
  putChunks(batch, 'botExports', `${key}_${war}`, await toB64(blob), { war, fileName: name, bytes: blob.size, at: Date.now(), by: S.me.username });
  await batch.commit();
}
// Apps Script web app (tools/absence-report, doGet → exportConfirmed). Its 5-minute trigger is the fallback.
const DRIVE_HOOK = 'https://script.google.com/macros/s/AKfycbycFs4qjDCOLKTNP5TuSvMV0COLrmmAQQFqBjfVuvztqhVOkBTVqG4QSop295kiE5xb/exec';
/** Confirm Party: lock the board and store its image in one write, then ask the Apps Script to copy it to the
 *  war's Google Drive folder now (a few seconds). The reply is opaque (no-cors), so a failed call is only caught
 *  by the 5-minute trigger. */
// Preview channels (test site) share the live database: there Confirm Party uses its own field and sends nothing to
// Drive, so a test confirmation never locks the live board or adds an image to the live folders.
export const TEST_SITE = location.hostname.includes('--');
export const DONE = TEST_SITE ? 'doneTest' : 'done';
export async function confirmBoard(war) {
  if (TEST_SITE) return updateDoc(doc(db, 'boards', war), { doneTest: { by: S.me?.username || S.user?.email || '', t: Date.now() } });
  const blob = await renderPng(war); const name = fileName(war); const t = Date.now(); const by = S.me?.username || S.user?.email || '';
  const batch = writeBatch(db);
  putChunks(batch, 'confirmed', war, await toB64(blob), { war, fileName: name, bytes: blob.size, t, by });
  batch.update(doc(db, 'boards', war), { done: { by, t } });
  await batch.commit();
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) fetch(DRIVE_HOOK, { mode: 'no-cors' }).catch(() => {}); // not from local tests
}
const botFail = (e) => toast(`Image saved, but the bot copy failed: ${e.message}`, 'error');

/** Board bar shortcut: draw the 2K party image and save it, no dialog. */
export async function downloadPng(war, btn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Drawing…';
  try {
    const blob = await renderPng(war); const name = fileName(war);
    download(blob, name); publishForBot(war, blob, name).catch(botFail);
  } catch (e) { toast(`Could not draw the image: ${e.message}`, 'error'); }
  btn.disabled = false; btn.textContent = label;
}
const copy = (blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);

export async function openExport(war) {
  const dlg = document.createElement('dialog'); dlg.className = 'export';
  dlg.setAttribute('aria-labelledby', 'xp-h');
  const b = S.boards[war]; const found = issues(b, S.members, war);
  const open = parties(b).length * 6 - Object.keys(b.slots || {}).length; const left = stillNeeded(war).length;
  dlg.innerHTML = `<header><h2 id="xp-h">Review ${WAR[war]} for Discord</h2><button class="x" aria-label="Close">${CLOSE}</button></header>
    <div class="review"><p>${open} open slot${open === 1 ? '' : 's'} · ${left} eligible member${left === 1 ? '' : 's'} not placed</p>
      ${found.length ? `<p class="warn">Check before sending (${found.length}):</p><ul>${found.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="fine">No duplicates, absent players or missing classes.</p>'}</div>
    <div class="preview"><p class="loading">Drawing the 2K image…</p></div>
    <p class="status" role="status"></p>
    <div class="actions"><button class="btn ghost" id="dl" disabled>Download PNG</button><button class="btn ghost" id="cp" disabled>Copy image</button>
      <button class="btn gold" id="send" disabled>Send to Discord</button></div>`;
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('.x').onclick = () => dlg.close();
  const status = dlg.querySelector('.status'); const say = (t, kind = '') => { status.textContent = t; status.className = `status ${kind}`; };
  let blob; const name = fileName(war); const shown = snapshot(b); // what this image shows, recorded if it gets posted
  try { blob = await renderPng(war); } catch (e) { say(`Could not draw the image: ${e.message}`, 'error'); return; }
  const img = new Image(); img.src = URL.createObjectURL(blob); img.alt = `${WAR[war]} party image preview`;
  await img.decode().catch(() => {}); // swap in at full size in one paint, no jump
  dlg.querySelector('.preview').replaceChildren(img);
  say(`${name} · ${Math.round(blob.size / 1024)} KB · 2560 px wide`);
  dlg.querySelectorAll('.actions button').forEach((x) => { x.disabled = false; });
  // The bot copy is the image an officer actually took (downloaded, copied or posted), not every preview.
  let published = false; const publish = () => { if (!published) { published = true; publishForBot(war, blob, name).catch(botFail); } };
  dlg.querySelector('#dl').onclick = () => { download(blob, name); publish(); };
  dlg.querySelector('#cp').onclick = () => { publish(); copy(blob).then(() => toast('Image copied.')).catch((e) => toast(`Copy failed: ${e.message}`, 'error')); };
  const sendBtn = dlg.querySelector('#send');
  sendBtn.onclick = async () => {
    sendBtn.disabled = true; say('Sending to Discord…'); publish();
    const d = nextWar(war);
    try {
      const msg = await sendToDiscord(blob, name, `**${WAR[war]} party** · ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`);
      // The post went through; a failed write here must not lead to "Try again" and a duplicate post.
      updateDoc(doc(db, 'boards', war), { lastPost: { at: Date.now(), by: S.me.username, snap: shown, messageId: msg.id || '', channelId: msg.channel_id || '' } }).catch(console.warn);
      const link = msg.guild_id ? ` <a href="https://discord.com/channels/${msg.guild_id}/${msg.channel_id}/${msg.id}" target="_blank" rel="noopener">Open in Discord</a>` : '';
      status.className = 'status ok'; status.innerHTML = `Posted to Discord.${link}`;
    } catch (e) {
      // Never lose the image: hand it to the officer to post by hand.
      download(blob, name); copy(blob).catch(() => {});
      say(`Not sent: ${e.message} The PNG was downloaded and copied; post it in Discord by hand.`, 'error');
      sendBtn.disabled = false; sendBtn.textContent = 'Try again';
    }
  };
}
