const { ROOT, TMP } = require('./paths.cjs');
// Absences added by hand: form, report row + note, log, kept when the board's absent list changes, remove.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => { const { auth } = await import('/js/firebase.js'); const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true }))); });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  await page.goto('http://127.0.0.1:5000/#/absences'); await page.waitForSelector('#ar-add');
  // Clear hand entries a failed earlier run may have left in the emulator.
  while (await page.$('[data-unhand]')) { await page.click('[data-unhand]'); await page.waitForTimeout(1000); }
  const date = await page.$eval('#ar-add select[name=date]', (s) => s.value);
  const no = await page.$eval('#ar-add select[name=no] option:nth-child(5)', (o) => o.value);
  const woeOf = () => page.$$eval('.ar li', (l, no) => l.find((x) => x.querySelector('.n')?.textContent === `#${no}`)?.querySelector('.d span')?.textContent || '', no);
  const before = await woeOf();
  await page.selectOption('#ar-add select[name=no]', no); await page.fill('#ar-add input[name=note]', 'did not show up, no message');
  await page.click('#ar-add button'); await page.waitForSelector('.ar-log li', { timeout: 5000 }).catch(() => {});
  ok((await woeOf()).includes(String(+date.slice(8))), `report counts #${no} for WoE ${date}: ${await woeOf()}`);
  ok(!/did not show up/.test(await page.textContent('#ar')), 'note is not on the report (nor its PNG)');
  ok(/did not show up/.test(await page.textContent('.ar-log')) && /admin|mint/i.test(await page.textContent('.ar-log li')), 'log shows the note and who added it: ' + (await page.textContent('.ar-log li')).replace(/\s+/g, ' '));
  ok(await page.$eval('.ar-side', (s) => s.getBoundingClientRect().left > document.querySelector('.ar-wrap').getBoundingClientRect().right), 'form and log sit in a side panel right of the report');
  await page.screenshot({ path: TMP + 'shots/hand-absence.png' });
  // A board change on the same war date must keep the hand-added entry (setAbsent merges).
  const boardDate = await page.evaluate(async () => { const { isoDate, nextWar } = await import('/js/data.js'); return isoDate(nextWar('woe')); });
  if (boardDate === date) {
    await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('.need li[draggable]');
    await page.click('.need li[draggable] [data-absent]'); await page.waitForTimeout(800);
    const rec = await page.evaluate(async (id) => { const f = await import('/js/firebase.js'); return (await f.getDocFromServer(f.doc(f.db, 'absences', id))).data(); }, `woe_${date}`);
    ok(rec.nos.length === 1 && rec.manual?.[no]?.note, 'marking absent on the board keeps the hand-added entry');
  } else console.log('SKIP board merge check: today is not a WoE day');
  await page.goto('http://127.0.0.1:5000/#/absences'); await page.waitForSelector('[data-unhand]');
  await page.click('[data-unhand]'); await page.waitForTimeout(1200);
  const after = await woeOf(); const logLeft = !!(await page.$('[data-unhand]'));
  ok(after === before && !logLeft, `Remove takes it off the report and the log (WoE dates before "${before}", after "${after}")`);
  ok(!errors.length, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
