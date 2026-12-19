// LEGENDS monthly absence email (Google Apps Script, runs as the Firebase project owner).
// Setup once in the script editor: run install(), approve access. Test any time with sendThisMonthNow().
// It reads Firestore with the owner's own sign-in, so no service-account key is needed.
const PROJECT = 'legends-guild-party';
const REPORT_TO = 'minimint4321@gmail.com';
const TZ = 'Asia/Bangkok';
const API = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

/** Daily 22:00 Bangkok check mails the month's report on its last day; LEAVE BOT (posts 17:00) is read Thu and Sun. */
function install() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyCheck').timeBased().everyDays(1).atHour(22).inTimezone(TZ).create();
  // LEAVE BOT (posts 17:00): the Cloudflare Worker calls doGet(?leave=1) at exactly 17:01 Thu and Sun. Apps Script
  // triggers drift up to 15 min, so this one is only an ~18:15 retry for a late post.
  [ScriptApp.WeekDay.THURSDAY, ScriptApp.WeekDay.SUNDAY].forEach((d) =>
    ScriptApp.newTrigger('importLeave').timeBased().onWeekDay(d).atHour(18).nearMinute(15).inTimezone(TZ).create());
  ScriptApp.newTrigger('exportConfirmed').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(4).inTimezone(TZ).create();
}

// Weekly backup to Google Drive (Monday ~04:00 Bangkok; test any time with backupNow()). Every collection is listed
// from Firestore, so ones added later are included. Each run is a dated folder in "LEGENDS backups" holding data.json
// (every document as Firestore's own REST JSON: lossless, with types) and the full-size pictures split across
// pictures-N.json files of about 20 MB, under Apps Script's 50 MB limit. The 12 newest runs are kept.
// Left out: botExports and confirmed, copies of party images that the app makes again (confirmed ones are in Drive).
const BACKUP_FOLDER = 'LEGENDS backups';
const BACKUP_KEEP = 12;
const BACKUP_SKIP = ['botExports', 'confirmed'];
const BACKUP_SPLIT = ['pictureFull'];
const BACKUP_PART = 20 * 1024 * 1024;

function weeklyBackup() { backupNow(); }
function backupNow() {
  const day = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const root = backupRoot();
  const old = root.getFoldersByName(day); while (old.hasNext()) old.next().setTrashed(true); // a rerun replaces that day's
  const dir = root.createFolder(day);
  const ids = call(':listCollectionIds', { pageSize: 100 }).collectionIds || [];
  const data = { format: 'legends-backup-1', project: PROJECT, at: new Date().toISOString(), collections: {} };
  const counts = {};
  ids.filter((c) => !BACKUP_SKIP.includes(c) && !BACKUP_SPLIT.includes(c)).forEach((c) => {
    data.collections[c] = {}; counts[c] = 0;
    listDocs(c, 300, (d) => { data.collections[c][d.name.split('/').pop()] = d.fields || {}; counts[c]++; });
  });
  dir.createFile(Utilities.newBlob(JSON.stringify(data), 'application/json', 'data.json'));
  ids.filter((c) => BACKUP_SPLIT.includes(c)).forEach((c) => {
    let part = {}; let size = 0; let n = 0; counts[c] = 0;
    const flush = () => {
      if (!size) return;
      n++; dir.createFile(Utilities.newBlob(JSON.stringify({ format: 'legends-backup-1', part: n, collections: { [c]: part } }), 'application/json', `pictures-${n}.json`));
      part = {}; size = 0;
    };
    listDocs(c, 10, (d) => {
      const f = d.fields || {}; const len = JSON.stringify(f).length;
      if (size && size + len > BACKUP_PART) flush();
      part[d.name.split('/').pop()] = f; size += len; counts[c]++;
    });
    flush();
  });
  dir.setDescription(Object.entries(counts).map(([c, k]) => `${c}: ${k}`).join(', '));
  // Keep the newest BACKUP_KEEP dated folders; older ones go to the Drive trash (recoverable for 30 days).
  const runs = []; const it = root.getFolders();
  while (it.hasNext()) { const f = it.next(); if (/^\d{4}-\d{2}-\d{2}$/.test(f.getName())) runs.push(f); }
  runs.sort((a, b) => b.getName().localeCompare(a.getName())).slice(BACKUP_KEEP).forEach((f) => f.setTrashed(true));
  Logger.log(`Backup ${day}: ${dir.getUrl()} (${dir.getDescription()})`);
}
/** The backup folder: its id is kept in Script property BACKUP_FOLDER_ID (set it to use a folder of your own). */
function backupRoot() {
  const props = PropertiesService.getScriptProperties(); const id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const f = DriveApp.createFolder(BACKUP_FOLDER); props.setProperty('BACKUP_FOLDER_ID', f.getId());
  return f;
}
/** Every document of a top-level collection, `size` per request (small for big documents). */
function listDocs(collection, size, each) {
  let token = '';
  do {
    const page = call(`/${collection}?pageSize=${size}${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    (page.documents || []).forEach(each);
    token = page.nextPageToken || '';
  } while (token);
}

// Confirm Party in the app stores the party image in confirmed/{war} (+ _0.._3 base64 parts). Every 5 minutes a
// confirmation newer than the last one copied is saved to that war's Drive folder.
const DRIVE_FOLDERS = { woe: '11OJ8hRcRTESFk3NCMiHDay8rgEG3AsF7', woc: '1DTLmzfxjoZivrGjjcJ27tuErn-MBy2te' };
function exportConfirmed() {
  // The app's call and the 5-minute trigger can overlap: one run at a time, so an image is never saved twice.
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try { copyConfirmed(); } finally { lock.releaseLock(); }
}
/** Web app (Deploy → Web app, execute as me, anyone): the app calls it right after Confirm Party so the image is in
 *  Drive within seconds. Safe to leave open: it only copies confirmations members already stored, once each. */
function doPost() { exportConfirmed(); return ContentService.createTextOutput('ok'); }
/** ?leave=1 (the Worker's 17:01 call): import the LEAVE BOT list now. Safe to leave open: it only takes posts newer
 *  than the last one read. Otherwise: the Confirm Party Drive copy. */
function doGet(e) {
  if (!(e && e.parameter && e.parameter.leave)) return doPost();
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try { importLeave(); } finally { lock.releaseLock(); }
  return ContentService.createTextOutput('ok');
}
function copyConfirmed() {
  const props = PropertiesService.getScriptProperties();
  ['woe', 'woc'].forEach((war) => {
    const meta = readDoc(`confirmed/${war}`); if (!meta) return;
    const key = `drive_${war}`;
    if (+meta.t <= +(props.getProperty(key) || 0)) return;
    let b64 = '';
    for (let i = 0; i < +meta.parts; i++) b64 += readDoc(`confirmed/${war}_${i}`).data;
    DriveApp.getFolderById(DRIVE_FOLDERS[war]).createFile(Utilities.newBlob(Utilities.base64Decode(b64), 'image/png', meta.fileName));
    props.setProperty(key, String(meta.t));
  });
}
/** One Firestore document as plain values (strings and numbers only), or null when it does not exist. */
function readDoc(path) {
  const res = UrlFetchApp.fetch(`${API}/${path}`, { muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}`, 'x-goog-user-project': PROJECT } });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error(`Firestore ${res.getResponseCode()}: ${res.getContentText().slice(0, 300)}`);
  const f = JSON.parse(res.getContentText()).fields || {};
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.stringValue ?? (v.integerValue != null ? +v.integerValue : v.doubleValue)]));
}


function dailyCheck() {
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  if (Utilities.formatDate(tomorrow, TZ, 'd') === '1') sendReport(Utilities.formatDate(new Date(), TZ, 'yyyy-MM'));
}

function sendThisMonthNow() { sendReport(Utilities.formatDate(new Date(), TZ, 'yyyy-MM')); }

function call(path, body) {
  const res = UrlFetchApp.fetch(`${API}${path}`, {
    method: body ? 'post' : 'get', contentType: 'application/json', payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}`, 'x-goog-user-project': PROJECT },
  });
  if (res.getResponseCode() !== 200) throw new Error(`Firestore ${res.getResponseCode()}: ${res.getContentText().slice(0, 300)}`);
  return JSON.parse(res.getContentText());
}

// { no: { note, name, by, at } } maps (manual, removed) from Firestore REST fields.
function handMap(field) {
  return Object.fromEntries(Object.entries((field && field.mapValue && field.mapValue.fields) || {}).map(([k, v]) => {
    const h = (v.mapValue && v.mapValue.fields) || {}; const str = (x) => (h[x] && h[x].stringValue) || '';
    const num = (x) => (h[x] ? +(h[x].integerValue || h[x].doubleValue || 0) : 0);
    return [k, { note: str('note'), name: str('name'), by: str('by'), at: num('at'), points: num('points') }];
  }));
}

function fetchRecords(month) {
  const range = (op, v) => ({ fieldFilter: { field: { fieldPath: 'date' }, op, value: { stringValue: v } } });
  const rows = call(':runQuery', { structuredQuery: { from: [{ collectionId: 'absences' }],
    where: { compositeFilter: { op: 'AND', filters: [range('GREATER_THAN_OR_EQUAL', `${month}-01`), range('LESS_THAN_OR_EQUAL', `${month}-31`)] } } } });
  return rows.filter((r) => r.document).map(({ document: { fields: f } }) => ({
    war: f.war.stringValue, date: f.date.stringValue,
    nos: (f.nos.arrayValue.values || []).map((v) => v.stringValue),
    names: Object.fromEntries(Object.entries((f.names && f.names.mapValue && f.names.mapValue.fields) || {}).map(([k, v]) => [k, v.stringValue])),
    manual: handMap(f.manual), removed: handMap(f.removed),
  }));
}

function fetchMembers() {
  const out = {}; let token = '';
  do {
    const page = call(`/members?pageSize=300&mask.fieldPaths=ign${token ? `&pageToken=${token}` : ''}`);
    (page.documents || []).forEach((d) => { out[d.name.split('/').pop()] = { ign: (d.fields && d.fields.ign && d.fields.ign.stringValue) || '' }; });
    token = page.nextPageToken || '';
  } while (token);
  return out;
}

// LEAVE BOT summaries: title names the war, each line is "1. `005` Name – reason". Member number is the key.
function parseLeave(title, text) {
  const war = /\bWOE\b/i.test(title) ? 'woe' : /\bWOC\b/i.test(title) ? 'woc' : '';
  if (!war || !/Leave Summary/i.test(title)) return null;
  const nos = []; const names = {};
  for (const m of text.matchAll(/`\s*(M?\d+)\s*`\s*(.*?)\s+[–-]\s/gi)) {
    const no = /^M/i.test(m[1]) ? `M${parseInt(m[1].slice(1), 10)}` : String(parseInt(m[1], 10));
    if (!nos.includes(no)) nos.push(no);
    names[no] = m[2].trim();
  }
  return { war, nos, names };
}

/** Run once: makes the key the Cloudflare Worker checks, and logs it to copy into the Worker's PROXY_KEY secret. */
function newProxyKey() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('LEAVE_PROXY_KEY', key);
  Logger.log(key);
}

// Discord blocks Apps Script's servers, so the channel is read through tools/leave-proxy (a Cloudflare Worker).
// Script properties: LEAVE_PROXY_URL (the Worker's address), LEAVE_PROXY_KEY (from newProxyKey).
function importLeave() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('LEAVE_PROXY_URL'); const key = props.getProperty('LEAVE_PROXY_KEY');
  if (!url || !key) throw new Error('Set LEAVE_PROXY_URL in Script properties and run newProxyKey() first.');
  // Snowflake ids are numbers too big for JS; same length compares as text.
  const older = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  // Discord returns at most 50 per request, so keep asking until a page comes back short.
  for (let page = 0; page < 40; page++) {
    const last = props.getProperty('LEAVE_LAST_ID');
    const res = UrlFetchApp.fetch(`${url.replace(/\/$/, '')}/?after=${last || ''}`, { headers: { 'x-key': key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error(`Discord ${res.getResponseCode()}: ${res.getContentText().slice(0, 300)}`);
    const msgs = JSON.parse(res.getContentText()).sort((a, b) => older(a.id, b.id));
    for (const msg of msgs) {
      for (const e of (msg.author && msg.author.bot && msg.embeds) || []) {
        const got = parseLeave(e.title || '', e.description || '');
        if (got && got.nos.length) writeLeave(got, Utilities.formatDate(new Date(msg.timestamp), TZ, 'yyyy-MM-dd'));
      }
      props.setProperty('LEAVE_LAST_ID', msg.id);
    }
    if (msgs.length < 50 || !last) return; // the first run ever only takes the latest 50
  }
}

// Adds to what officers marked in the app; running twice adds nothing.
function writeLeave({ war, nos, names }, date) {
  const base = API.replace('https://firestore.googleapis.com/v1/', '');
  const list = { values: nos.map((n) => ({ stringValue: n })) };
  call(':commit', { writes: [
    { update: { name: `${base}/absences/${war}_${date}`, fields: {
        war: { stringValue: war }, date: { stringValue: date }, by: { stringValue: 'LEAVE BOT' },
        names: { mapValue: { fields: Object.fromEntries(nos.map((n) => [n, { stringValue: names[n] }])) } } } },
      updateMask: { fieldPaths: ['war', 'date', 'by', ...nos.map((n) => `names.\`${n}\``)] },
      updateTransforms: [{ fieldPath: 'nos', appendMissingElements: list }, { fieldPath: 't', setToServerValue: 'REQUEST_TIME' }] },
  ] });
  // The board only holds the coming war, so only today's summary goes on it. A list kept for an earlier war is
  // replaced, not added to (same rule as currentAbsent in public/js/logic.js). updateTime stops a lost race with an officer.
  if (date === Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')) {
    const board = call(`/boards/${war}?mask.fieldPaths=absentFor`);
    const same = board.fields && board.fields.absentFor && board.fields.absentFor.stringValue === date;
    const name = `${base}/boards/${war}`; const pre = { updateTime: board.updateTime };
    call(':commit', { writes: [same
      ? { transform: { document: name, fieldTransforms: [{ fieldPath: 'absent', appendMissingElements: list }] }, currentDocument: pre }
      : { update: { name, fields: { absent: { arrayValue: list }, absentFor: { stringValue: date } } }, updateMask: { fieldPaths: ['absent', 'absentFor'] }, currentDocument: pre }] });
  }
}

// Same rules as warDays / absenceReport in public/js/logic.js; tests/logic.test.mjs checks they agree.
function warDays(month, war) {
  const [y, m] = month.split('-').map(Number); const want = war === 'woe' ? 4 : 0; const out = [];
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    if (new Date(y, m - 1, d).getDay() === want) out.push(`${month}-${String(d).padStart(2, '0')}`);
  }
  return out;
}
function absenceReport(records, members, month) {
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

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (iso) => String(+iso.slice(8));

// Column heading above that war's field, same widths as the card cells below.
function heading(r, war, today) {
  const missing = r[war].days.filter((d) => !r[war].recorded.includes(d) && d <= today);
  return `<td style="width:170px;padding:0 6px 8px 13px;vertical-align:top"><div style="font:800 20px Arial,sans-serif;color:#ffffff;letter-spacing:1px">${war.toUpperCase()}</div>
    <div style="font:12px Arial,sans-serif;color:#d9d2dc;margin-top:4px">${war === 'woe' ? 'Thursday' : 'Sunday'} ${r[war].days.map(day).join(', ')}${
    missing.length ? `<br>No list kept for ${missing.map(day).join(', ')}` : ''}</div></td><td style="width:24px;padding:0 12px 0 4px"></td>`;
}

function sendReport(month) {
  const r = absenceReport(fetchRecords(month), fetchMembers(), month);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const title = Utilities.formatDate(new Date(`${month}-15T12:00:00`), TZ, 'MMMM yyyy').toUpperCase();
  const cell = 'padding:9px 6px;font:13px Arial,sans-serif;color:#5c5c5c';
  // One field per war with its own points; red when that war alone is over 1 point. ×2: an uninformed leave.
  const wars = (x, w) => `<td style="${cell};width:170px;border-left:1px solid #e0dcde;padding-left:12px">${x[w].map((d) => day(d) + (x.x2.includes(d) ? '×2' : '')).join(' · ') || '–'}</td>
      <td style="padding:9px 12px 9px 4px;width:24px;font:700 17px Arial,sans-serif;text-align:right;color:${x.pts[w] > 1 ? '#c8102e' : '#111111'}">${x.pts[w]}</td>`;
  const rows = r.rows.map((x) => {
    const red = x.pts.woe > 1 || x.pts.woc > 1 ? 'color:#c8102e;' : '';
    return `<tr><td style="padding:3px 0"><table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px"><tr>
      <td style="padding:9px 12px;width:48px;font:700 13px Arial,sans-serif;color:#5c5c5c">#${esc(x.no)}</td>
      <td style="padding:9px 4px;font:600 15px Arial,sans-serif;color:#111111;${red}">${esc(x.name)}</td>${wars(x, 'woe')}${wars(x, 'woc')}</tr></table></td></tr>`;
  }).join('') || `<tr><td style="padding:3px 0"><div style="background:#ffffff;border-radius:8px;padding:10px 12px;font:italic 14px Arial,sans-serif;color:#5c5c5c">${
    r.woe.recorded.length || r.woc.recorded.length ? 'Nobody was absent.' : 'No absent list was kept this month.'}</div></td></tr>`;
  const html = `<div style="background:#12050a;padding:28px 24px;max-width:960px">
    <table cellpadding="0" cellspacing="0"><tr><td><img src="cid:logo" width="120" height="120" alt="LEGENDS"></td>
      <td style="padding-left:18px"><div style="font:italic 900 32px Arial,sans-serif;color:#ffffff"><span style="color:#ff8a2a">LEGENDS</span> ABSENCE REPORT</div>
        <div style="font:300 26px Arial,sans-serif;color:#ffffff;letter-spacing:3px;margin-top:6px">${esc(title)}</div></td></tr></table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr><td style="padding:0 12px;width:48px"></td><td></td>${heading(r, 'woe', today)}${heading(r, 'woc', today)}</tr></table>
    <table width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    <div style="font:12px Arial,sans-serif;color:#d9d2dc;margin-top:20px">Numbers are points: 1 per absence, 2 for an uninformed leave (×2). Red: more than 1 point in WoE, or more than 1 in WoC, this month. From the absent list of each WoE and WoC board in the LEGENDS app.</div></div>`;
  MailApp.sendEmail({
    to: REPORT_TO, subject: `LEGENDS absence report, ${title.charAt(0)}${title.slice(1).toLowerCase()}`, htmlBody: html,
    inlineImages: { logo: Utilities.newBlob(Utilities.base64Decode(LOGO_PNG_BASE64), 'image/png', 'logo.png') },
  });
}
