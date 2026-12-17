const { ROOT, TMP } = require('./paths.cjs');
const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('assert');
const OUT = __dirname + '/shots';
const U = 'http://127.0.0.1:5000/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(U); await page.waitForSelector('#signin');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  const S = () => page.evaluate(async () => JSON.parse(JSON.stringify((await import('/js/data.js')).S.boards)));
  await page.goto(U + '#/woe'); await page.waitForSelector('.zone');

  // search filter
  await page.click('.slot.empty');
  await page.fill('dialog.picker input', 'trya');
  assert.equal(await page.locator('dialog.picker .mlist li:visible').count(), 1, 'search shows one row');
  await page.screenshot({ path: OUT + '/6-picker-search.png' });
  await page.click('dialog.picker .x');

  // drag swap 1_1 <-> 1_2
  let b = (await S()).woe; const a1 = b.slots['1_1'].no, a2 = b.slots['1_2'].no;
  await page.dragAndDrop('.slot[data-k="1_1"]', '.slot[data-k="1_2"]');
  await page.waitForTimeout(800); b = (await S()).woe;
  assert.equal(b.slots['1_1'].no, a2); assert.equal(b.slots['1_2'].no, a1);
  console.log('drag swap ok');

  // add party to zone A renumbers later parties
  const p8 = b.slots['8_1'].no;
  await page.click('[data-addp="0"]'); await page.waitForTimeout(1000); b = (await S()).woe;
  assert.equal(b.zones[0].count, 8); assert.equal(b.slots['9_1'].no, p8); assert.ok(!b.slots['8_1']);
  await page.click('#z-0 .zedit summary'); await page.click('[data-delp="0"]'); await page.waitForTimeout(1000); b = (await S()).woe;
  assert.equal(b.zones[0].count, 7); assert.equal(b.slots['8_1'].no, p8);
  console.log('relayout ok');

  // paste absent
  await page.click('#paste'); await page.fill('dialog.paste textarea', "ngyx\nPerfume'\nnobody here");
  await page.click('#apply'); await page.waitForTimeout(800);
  console.log('paste result:', await page.textContent('dialog.paste .res'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  b = (await S()).woe; assert.ok(b.absent.includes('10') && b.absent.includes('15'));
  await page.screenshot({ path: OUT + '/7-woe-absent.png' });

  // mercenary hidden on WoC picker
  await page.goto(U + '#/woc'); await page.waitForSelector('.zone');
  await page.click('.slot.empty');
  assert.equal(await page.locator('dialog.picker .mrow[data-no="M2"]').count(), 0, 'no merc on WoC');
  await page.click('dialog.picker .x');
  console.log('merc blocked ok');

  // picture upload
  await page.goto(U + '#/members'); await page.waitForSelector('#mrows tr');
  await page.click('[data-edit="82"]'); await page.waitForSelector('dialog.medit .up input');
  await page.setInputFiles('dialog.medit .up input >> nth=0', ROOT + 'public/logo.png');
  await page.waitForSelector('dialog.medit .thumb', { timeout: 15000 });
  await page.screenshot({ path: OUT + '/8-picture.png' });
  console.log('picture ok');
  await page.keyboard.press('Escape');

  for (const war of ['woe', 'woc']) {
    const b64 = await page.evaluate(async (w) => {
      const { renderPng } = await import('/js/export.js'); const blob = await renderPng(w);
      const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return btoa(s);
    }, war);
    fs.writeFileSync(`${OUT}/export-${war}.png`, Buffer.from(b64, 'base64'));
  }
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
