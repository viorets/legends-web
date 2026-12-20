import { app, db, doc, setDoc, deleteDoc, writeBatch } from './firebase.js';
import { S, esc, icon, toast, webp } from './data.js';
import { sendToDiscord } from './export.js';

const botUrl = (key, war) => `https://firestore.googleapis.com/v1/projects/${app.options.projectId}/databases/(default)/documents/botExports/${key}_${war}?key=${app.options.apiKey}`;

export function renderAdmin(view) {
  view.innerHTML = `<section class="admin">
    <div class="bar"><h1>Admin</h1></div>
    <div class="panel"><h2>Access</h2><p class="hint">Everyone listed can edit parties and add or drop members. Admins also manage this page.</p>
      <table><thead><tr><th scope="col">Google account</th><th scope="col">Username</th><th scope="col">Role</th><th scope="col"><span class="vh">Remove</span></th></tr></thead><tbody>
      ${S.users.map((u) => `<tr><td>${esc(u.email)}</td><td>${esc(u.username)}</td><td>
        <select data-role="${esc(u.email)}" aria-label="Role of ${esc(u.email)}">${['editor', 'admin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td>${u.email === S.me.email ? '<small>you</small>' : `<button class="link" data-rm="${esc(u.email)}">Remove</button>`}</td></tr>`).join('')
        || '<tr><td colspan="4" class="hint">Nobody added yet. You are the built-in admin; add officers below.</td></tr>'}
      </tbody></table>
      <form id="uadd" class="inline"><label>Google account <input name="email" type="email" required placeholder="name@gmail.com"></label>
        <label>Username <input name="username" required></label>
        <label>Role <select name="role"><option>editor</option><option>admin</option></select></label><button class="btn primary">Add</button></form></div>

    <div class="panel"><h2>Look</h2><p class="hint">Top bar and LEGENDS wordmark for everyone. Party images are not affected.</p>
      <div class="looks">${[['bar', 'Top bar', [['ember', 'Ember gradient'], ['black', 'Black']]], ['wm', 'LEGENDS text', [['gold', 'Gold gradient'], ['white', 'Pure white']]]]
        .map(([k, legend, opts]) => `<fieldset><legend>${legend}</legend>${opts.map(([v, label]) => `<label class="look">
          <input type="radio" name="${k}" value="${v}" ${S.look[k] === v ? 'checked' : ''}><span class="lk lk-${k}-${v}" aria-hidden="true"><b>LEGENDS</b></span>${label}</label>`).join('')}</fieldset>`).join('')}</div></div>

    <div class="panel"><h2>Classes</h2><p class="hint">Members choose from this list. A class can be removed once no member plays it.</p>
      <ul class="clist">${S.classes.map((c) => {
        const n = Object.values(S.members).filter((m) => m.jobs?.includes(c.name)).length;
        return `<li><img src="${icon(c.name)}" alt="" width="28" height="28"><span>${esc(c.name)}</span>
          <small>${n} member${n === 1 ? '' : 's'}</small>${n ? '' : `<button class="link" data-crm="${esc(c.name)}">Remove</button>`}</li>`;
      }).join('')}</ul>
      <form id="cadd" class="inline"><label>New class <input name="cname" required maxlength="40"></label>
        <label>Icon <input type="file" name="icon" accept="image/*"></label><button class="btn primary">Add class</button></form></div>

    <div class="panel"><h2>Discord</h2><p class="hint">Party images are posted to this webhook (Channel settings → Integrations → Webhooks → Copy URL).</p>
      <form id="dform" class="inline"><label>Webhook URL <input name="url" type="url" required placeholder="https://discord.com/api/webhooks/…" value="${esc(S.discord?.webhookUrl)}"></label>
        <button class="btn primary">Save</button><button type="button" class="btn ghost" id="dtest">Send test message</button></form></div>

    <div class="panel"><h2>Screenshot reader</h2>
      <p class="hint">Address of the <code>tools/stats-reader</code> Cloudflare Worker, which reads battle report screenshots with Gemini for Statistics → Upload screenshots.
        Clear it to turn the button off.</p>
      <form id="rform" class="inline"><label>Worker URL <input name="url" type="url" placeholder="https://legends-stats-reader.….workers.dev" value="${esc(S.reader?.url)}"></label>
        <button class="btn primary">Save</button></form></div>

    <div class="panel"><h2>Bot access</h2>
      <p class="hint">Another bot can fetch the latest WoE and WoC image: the one an officer last downloaded, copied or posted. Give the bot owner these details privately. Replacing the key cuts off the old one.</p>
      ${S.bot?.key ? `<dl class="botinfo"><dt>Project</dt><dd><code>${esc(app.options.projectId)}</code></dd>
        <dt>API key</dt><dd><code>${esc(app.options.apiKey)}</code></dd><dt>Bot key</dt><dd><code>${esc(S.bot.key)}</code></dd>
        <dt>Latest WoE</dt><dd><code>${esc(botUrl(S.bot.key, 'woe'))}</code></dd></dl>
        <p class="hint">That document gives <code>parts</code>, <code>fileName</code> and <code>at</code>. Fetch <code>…/botExports/KEY_woe_0</code> up to <code>parts − 1</code>, join their <code>data</code> strings and base64-decode to get the PNG. See <code>tools/fetch_party.py</code>.</p>`
        : '<p class="hint">No bot key yet, so nothing is shared.</p>'}
      <div class="inline"><button class="btn ghost" id="botkey">${S.bot?.key ? 'Replace bot key' : 'Create bot key'}</button></div></div>

    <div class="panel"><h2>Data</h2>
      <p class="hint">Import the sheet seed (tools/out/seed.json from <code>tools/sheet_to_seed.py</code>). It replaces members and both boards. Download a backup first.</p>
      <div class="inline"><button class="btn ghost" id="backup">Download backup</button>
        <label class="btn ghost">Import seed…<input type="file" id="seed" accept="application/json" hidden></label></div></div></section>`;

  const fail = (e) => toast(e.message, 'error');
  view.querySelectorAll('[data-role]').forEach((s) => { s.onchange = () => setDoc(doc(db, 'users', s.dataset.role), { role: s.value }, { merge: true }).catch(fail); });
  view.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => confirm(`Remove ${b.dataset.rm}?`) && deleteDoc(doc(db, 'users', b.dataset.rm)).catch(fail); });
  view.querySelector('#rform').onsubmit = (e) => {
    e.preventDefault(); const url = e.target.url.value.trim();
    (url ? setDoc(doc(db, 'config', 'reader'), { url }) : deleteDoc(doc(db, 'config', 'reader')))
      .then(() => toast(url ? 'Screenshot reader saved.' : 'Screenshot reader turned off.')).catch(fail);
  };
  view.querySelector('#uadd').onsubmit = (e) => {
    e.preventDefault(); const f = e.target;
    setDoc(doc(db, 'users', f.email.value.trim().toLowerCase()), { username: f.username.value.trim(), role: f.role.value, addedAt: Date.now() })
      .then(() => toast('Added.')).catch(fail);
  };
  view.querySelectorAll('.looks input').forEach((r) => {
    r.onchange = () => setDoc(doc(db, 'config', 'look'), { [r.name]: r.value }, { merge: true }).then(() => toast('Look saved for everyone.')).catch(fail);
  });
  const saveClasses =(list) => setDoc(doc(db, 'config', 'classes'), { list });
  view.querySelectorAll('[data-crm]').forEach((b) => {
    b.onclick = () => confirm(`Remove the class ${b.dataset.crm}?`) && saveClasses(S.classes.filter((c) => c.name !== b.dataset.crm)).catch(fail);
  });
  view.querySelector('#cadd').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; const name = f.cname.value.trim().replace(/\s+/g, ' ');
    try {
      // Class names end up inside picture document ids, which cannot hold "/".
      if (name.includes('/')) throw new Error('A class name cannot contain "/".');
      if (S.classes.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in the list.`);
      if (!f.icon.files[0]) throw new Error('Choose an icon picture for the class.');
      await saveClasses([...S.classes, { name, icon: await webp(f.icon.files[0], 64, 0.9) }]);
      toast(`Added ${name}.`);
    } catch (x) { fail(x); }
  };
  view.querySelector('#dform').onsubmit = (e) => {
    e.preventDefault();
    const url = e.target.url.value.trim();
    if (!/^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(url)) return toast('That is not a Discord webhook URL.', 'error');
    setDoc(doc(db, 'config', 'discord'), { webhookUrl: url }).then(() => toast('Webhook saved.')).catch(fail);
  };
  view.querySelector('#dtest').onclick = async () => {
    try {
      const blob = new Blob([`LEGENDS webhook test by ${S.me.username}`], { type: 'text/plain' });
      await sendToDiscord(blob, 'test.txt', 'LEGENDS app: webhook test. Party images will arrive here.'); toast('Test sent. Check the channel.');
    } catch (e) { fail(e); }
  };
  view.querySelector('#botkey').onclick = async () => {
    const old = S.bot?.key;
    if (old && !confirm('Replace the bot key? The bot stops getting images until its owner has the new key.')) return;
    const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    try {
      const batch = writeBatch(db);
      // Old copies stay readable by the old key unless they are deleted.
      if (old) for (const war of ['woe', 'woc']) for (const part of ['', '_0', '_1', '_2', '_3']) batch.delete(doc(db, 'botExports', `${old}_${war}${part}`));
      batch.set(doc(db, 'config', 'bot'), { key, at: Date.now(), by: S.me.username });
      await batch.commit(); toast('Bot key saved. The next download, copy or post is shared with the bot.');
    } catch (x) { fail(x); }
  };
  view.querySelector('#backup').onclick = () => {
    const blob = new Blob([JSON.stringify({ members: S.members, boards: S.boards, classes: S.classes, users: S.users }, null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `legends-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
  };
  view.querySelector('#seed').onchange = async (e) => {
    try {
      const seed = JSON.parse(await e.target.files[0].text());
      if (!seed.members || !seed.boards?.woe || !seed.boards?.woc) throw new Error('Not a LEGENDS seed file.');
      if (!confirm(`Replace all members with ${Object.keys(seed.members).length} from the seed, and reset both boards?`)) return;
      const batch = writeBatch(db);
      for (const no of Object.keys(S.members)) if (!seed.members[no]) batch.delete(doc(db, 'members', no));
      for (const [no, m] of Object.entries(seed.members)) batch.set(doc(db, 'members', no), m);
      for (const war of ['woe', 'woc']) batch.set(doc(db, 'boards', war), seed.boards[war]);
      if (seed.classes?.length) batch.set(doc(db, 'config', 'classes'), { list: seed.classes }); // backups carry the class list
      await batch.commit(); toast('Seed imported.');
    } catch (x) { fail(x); } finally { e.target.value = ''; }
  };
}
