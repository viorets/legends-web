const { ROOT, TMP } = require('./paths.cjs');
// New features: forced seed re-import, admin classes, picture thumb/full split, symbol paste, number normalising, empty board create.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const OUT = ROOT + '.impeccable/review/';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  // empty board doc gets created, then seed import
  await page.evaluate(async () => { const { db, doc, deleteDoc } = await import('/js/firebase.js'); await deleteDoc(doc(db, 'boards', 'woc')); });
  await page.goto('http://127.0.0.1:5000/#/woc'); await page.waitForSelector('#addzone'); await page.waitForTimeout(800);
  await page.click('#addzone'); await page.waitForSelector('.zone', { timeout: 5000 }).catch(() => {});
  ok(await page.$('.zone'), 'add zone works on a board that did not exist');
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  const blade = await page.evaluate(async () => (await import('/js/data.js')).S.members['58'].jobs);
  ok(blade.includes('Blade soul'), 'SBX imported as Blade soul for #58: ' + blade.join(', '));
  // classes
  await page.fill('#cadd [name=cname]', 'Soul Tester'); await page.setInputFiles('#cadd [name=icon]', ROOT + 'public/logo.png');
  await page.click('#cadd button'); await page.waitForTimeout(1200);
  ok(await page.$('.clist li:has-text("Soul Tester") img[src^="data:image/webp"]'), 'class added with icon');
  await page.screenshot({ path: OUT + 'admin-classes.png', fullPage: true });
  await page.goto('http://127.0.0.1:5000/#/members'); await page.waitForSelector('#mrows tr');
  await page.click('#madd'); await page.waitForSelector('dialog.medit');
  ok(await page.$('dialog.medit tr:has-text("Soul Tester")'), 'new class offered in member form');
  const thai = await page.$$eval('dialog.medit [name=no] option', (o) => o.map((x) => x.value));
  ok(!thai.includes('1') && thai.includes('7') && thai.every((n) => +n >= 1 && +n <= 100), `Number list: only free Thai numbers (${thai.length}, first ${thai.slice(0, 3)})`);
  await page.selectOption('dialog.medit [name=kind]', 'merc');
  const merc = await page.$$eval('dialog.medit [name=no] option', (o) => o.map((x) => x.value));
  ok(merc.length && merc.every((n) => /^M\d+$/.test(n)), 'Group Mercenary -> list switches to free M numbers: ' + merc.slice(0, 3));
  await page.selectOption('dialog.medit [name=kind]', 'en');
  const en = await page.$$eval('dialog.medit [name=no] option', (o) => o.map((x) => x.value));
  ok(en.length >= 20 && en.every((n) => +n >= 101), 'Group English -> free 101+ numbers, first ' + en[0]);
  await page.click('dialog.medit .x');
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('.clist');
  await page.click('.clist li:has-text("Soul Tester") [data-crm]'); await page.waitForTimeout(1000);
  ok(!(await page.$('.clist li:has-text("Soul Tester")')), 'unused class removed');
  // pictures: thumb doc small, full doc separate, viewer swaps to full
  await page.goto('http://127.0.0.1:5000/#/members'); await page.waitForSelector('[data-edit]');
  await page.click('[data-edit]'); await page.waitForSelector('dialog.medit .up input', { state: 'attached' });
  const id = await page.getAttribute('dialog.medit .up input >> nth=0', 'data-id');
  await page.setInputFiles('dialog.medit .up input >> nth=0', ROOT + '.impeccable/review/desktop.png');
  await page.waitForSelector('dialog.medit .thumb', { timeout: 15000 });
  const sizes = await page.evaluate(async (id) => {
    const { db, doc, getDoc } = await import('/js/firebase.js');
    const t = (await getDoc(doc(db, 'pictures', id))).data(); const f = (await getDoc(doc(db, 'pictureFull', id))).data();
    return [t.thumb.length, f.dataUrl.length, 'dataUrl' in t];
  }, id);
  ok(sizes[0] < 90000 && sizes[1] > sizes[0] && !sizes[2], `thumb ${sizes[0]} chars, full ${sizes[1]} chars, list doc has no full image`);
  await page.click('dialog.medit .thumb'); await page.waitForTimeout(1200);
  ok((await page.getAttribute('dialog.viewer img', 'src')).length === sizes[1], 'viewer shows the full picture');
  await page.screenshot({ path: OUT + 'picture-viewer.png' });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('dialog.medit [data-del]'); await page.waitForTimeout(1000);
  const gone = await page.evaluate(async (id) => { const { db, doc, getDoc } = await import('/js/firebase.js'); return !(await getDoc(doc(db, 'pictureFull', id))).exists(); }, id);
  ok(gone, 'removing a picture deletes the full copy too');
  await page.keyboard.press('Escape');
  // paste: symbols do not match anyone
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('#paste');
  await page.click('#paste'); await page.fill('dialog.paste textarea', '♡\n⊙ⓑⓞⓑⓑⓨ⊙'); await page.click('#apply'); await page.waitForTimeout(800);
  const res = await page.textContent('dialog.paste .res');
  ok(/Added 1\. Not matched: ♡/.test(res), 'paste: ' + res);
  await page.click('dialog.paste .x');
  // drag swap through the transaction
  const before = await page.evaluate(async () => { const { S } = await import('/js/data.js'); return [S.boards.woe.slots['1_1'].no, S.boards.woe.slots['1_2'].no]; });
  await page.dragAndDrop('.slot[data-k="1_1"]', '.slot[data-k="1_2"]'); await page.waitForTimeout(1000);
  const after = await page.evaluate(async () => { const { S } = await import('/js/data.js'); return [S.boards.woe.slots['1_1'].no, S.boards.woe.slots['1_2'].no]; });
  ok(after[0] === before[1] && after[1] === before[0], 'drag swap ' + before + ' -> ' + after);
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await browser.close();
})();
