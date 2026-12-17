const { ROOT, TMP } = require('./paths.cjs');
// Confirm Party: stores the image for Drive, locks the board (also for a second officer), cancel unlocks, WoC separate.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const open = async () => {
    const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('dialog', (d) => d.accept(d.defaultValue()));
    await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
    await page.evaluate(async () => { const { auth } = await import('/js/firebase.js'); const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
      await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true }))); });
    return page;
  };
  const a = await open();
  await a.goto('http://127.0.0.1:5000/#/admin'); await a.waitForSelector('#seed', { state: 'attached' });
  await a.setInputFiles('#seed', SEED); await a.waitForTimeout(3000);
  const o = await open();
  for (const p of [a, o]) { await p.goto('http://127.0.0.1:5000/#/woe'); await p.waitForSelector('.party'); }
  await a.click('#done'); await a.waitForSelector('.locknote', { timeout: 30000 }).catch(() => {});
  const c = await a.evaluate(async () => { const { db, doc, getDoc } = await import('/js/firebase.js');
    const m = (await getDoc(doc(db, 'confirmed', 'woe'))).data(); const p0 = (await getDoc(doc(db, 'confirmed', 'woe_0'))).data();
    return m && { name: m.fileName, parts: m.parts, png: p0?.data?.startsWith('iVBOR') }; });
  ok(c && /^WoE_.*\.png$/.test(c.name) && c.parts >= 1 && c.png, 'confirm stores the PNG for Drive: ' + JSON.stringify(c));
  await o.waitForSelector('.locknote', { timeout: 5000 }).catch(() => {});
  ok(/Confirmed by/.test(await o.textContent('.donenote') || '') && await o.textContent('#done') === 'Cancel confirmation', 'other officer sees it confirmed live');
  ok(await o.$eval('.zones', (z) => z.inert) && !(await o.$('.zones .slot:focus')), 'parties are locked (inert) for the other officer');
  const denied = await o.evaluate(async () => { const { db, doc, updateDoc } = await import('/js/firebase.js');
    try { await updateDoc(doc(db, 'boards', 'woe'), { 'slots.1_1': { no: '1', job: 'Saint' } }); return false; } catch { return true; } });
  ok(denied, 'a direct slot write on a confirmed board is refused by the rules');
  await o.screenshot({ path: TMP + 'shots/confirm-board.png' });
  await a.goto('http://127.0.0.1:5000/#/woc'); await a.waitForSelector('.party');
  ok(await a.textContent('#done') === 'Confirm Party' && !(await a.$eval('.zones', (z) => z.inert)), 'WoC has its own confirmation, still open');
  await a.goto('http://127.0.0.1:5000/#/woe'); await a.waitForSelector('.party');
  await o.click('#done'); await a.waitForTimeout(1000);
  ok(await a.textContent('#done') === 'Confirm Party' && !(await a.$eval('.zones', (z) => z.inert)), 'cancel unlocks the board everywhere');
  await a.click('#post'); await a.waitForSelector('dialog[open]');
  ok(true, 'Review for Discord opens');
  ok(!errors.length, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
