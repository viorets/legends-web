const { ROOT, TMP } = require('./paths.cjs');
// Filter bar (Classes · Inheritance skills · Type) on Members and the boards.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  const S = (expr) => page.evaluate(`import('/js/data.js').then(({ S }) => ${expr})`);
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => { localStorage.removeItem('legends.filters'); const { auth } = await import('/js/firebase.js'); const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true }))); });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  await page.goto('http://127.0.0.1:5000/#/members'); await page.waitForSelector('#mrows tr');
  const all = await page.$$eval('#mrows tr', (r) => r.length);
  const want = await S('Object.values(S.members).filter((m) => m.type === "SUP" && (m.inherit || []).some((s) => s.startsWith("Remove Buff"))).length');
  await page.click('.msel[data-fk=types] summary'); await page.check('input[data-f=types][value=SUP]');
  await page.click('.msel[data-fk=skills] summary'); ok(!(await page.$('.msel[data-fk=types][open]')), 'opening a picker closes the other');
  await page.check('input[data-f=skills][value="Remove Buff"]'); await page.keyboard.press('Escape');
  const n = await page.$$eval('#mrows tr', (r) => r.length);
  ok(n === want && n < all, `Members: SUP + Remove Buff -> ${n} rows (expected ${want} of ${all})`);
  ok(await page.$$eval('.fchips .fpill', (c) => c.length) === 2 && await page.textContent('.msel[data-fk=types] small') === ' · 1', 'two chips, button shows its count');
  await page.screenshot({ path: TMP + 'shots/filters-members.png' });
  // One SUP + Remove Buff member, not placed anywhere, made inactive: the picker must leave them out.
  const off = await S(`Object.entries(S.members).filter(([no, m]) => m.type === "SUP" && (m.inherit || []).some((s) => s.startsWith("Remove Buff"))).map(([no]) => no).find((no) => !Object.values(S.boards.woe.slots || {}).some((x) => x.no === no))`);
  await page.evaluate(async (no) => { const f = await import('/js/firebase.js'); await f.updateDoc(f.doc(f.db, 'members', no), { active: false }); }, off);
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('.party');
  ok(!(await page.$('.board .fbar')), 'board itself has no filter bar');
  const away = await page.$eval('.need li[draggable]', (li) => li.dataset.no);
  await page.click(`[data-absent="${away}"]`); await page.waitForTimeout(800);
  await page.click('.slot.empty'); await page.waitForSelector('dialog.picker .fbar');
  ok(await page.$eval(`dialog.picker .mlist li[data-no="${away}"] .mrow`, (b) => b.disabled) && await page.$$eval(`dialog.picker .mlist li[data-no="${away}"] .job`, (j) => j.every((x) => x.disabled)),
    `absent #${away} is listed but cannot be picked`);
  ok(await page.$$eval('dialog.picker .fchips .fpill', (c) => c.length) === 2, 'slot picker keeps the same filters');
  const vis = await page.$$eval('dialog.picker .mlist li:not([hidden])', (l) => l.length);
  // (the absent member stays listed, so the filtered count is unchanged)
  const allRows = await page.$$eval('dialog.picker .mlist li', (l) => l.length);
  ok(vis === want - 1, `picker: SUP + Remove Buff -> ${vis} of ${allRows} members (expected ${want - 1}: #${off} is inactive)`);
  const inactive = await S('Object.entries(S.members).filter(([, m]) => m.active === false).map(([no]) => no)');
  const listed = await page.$$eval('dialog.picker .mlist li', (l) => l.map((x) => x.dataset.no));
  ok(inactive.length > 0 && !inactive.some((no) => listed.includes(no)), `picker leaves out the ${inactive.length} inactive members`);
  await page.click('dialog.picker .msel[data-fk=classes] summary'); await page.keyboard.press('Escape');
  ok(await page.$('dialog.picker[open]') && !(await page.$('dialog.picker .msel[open]')), 'Escape closes the filter list, not the picker');
  await page.screenshot({ path: TMP + 'shots/filters-picker.png' });
  await page.click('dialog.picker [data-clearf]');
  ok(!(await page.$('dialog.picker .fchips .fpill')) && await page.$$eval('dialog.picker .mlist li:not([hidden])', (l) => l.length) === allRows, 'Clear filters shows every member again');
  await page.evaluate(async (no) => { const f = await import('/js/firebase.js'); await f.updateDoc(f.doc(f.db, 'members', no), { active: true }); }, off);
  await page.click('dialog.picker .msel[data-fk=classes] summary'); await page.click('dialog.picker [data-all=classes]');
  ok(await page.$$eval('dialog.picker input[data-f=classes]:not(:checked)', (i) => i.length) === 0, 'Choose all ticks every class');
  await page.click('dialog.picker [data-none=classes]'); await page.keyboard.press('Escape');
  ok(!errors.length, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
