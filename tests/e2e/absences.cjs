const { ROOT, TMP } = require('./paths.cjs');
// Absence history + monthly report page + side panel default.
const { chromium } = require('playwright');
const fs = require('fs');
const SEED = ROOT + 'tools/out/seed.json';
const OUT = TMP + '';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const page = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  const S = (expr) => page.evaluate(`import('/js/data.js').then(({ S }) => ${expr})`);
  const rec = (id) => page.evaluate(async (id) => { const f = await import('/js/firebase.js'); const d = await f.getDocFromServer(f.doc(f.db, 'absences', id)); return d.data() || null; }, id);
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('.zone');
  ok(await page.isVisible('#rail'), 'side panel open by default at 1440px (fresh browser)');
  const date = await page.evaluate(async () => { const { isoDate, nextWar } = await import('/js/data.js'); return isoDate(nextWar('woe')); });
  const id = `woe_${date}`;
  const [n1, n2] = await page.$$eval('.need li[draggable]', (l) => l.slice(0, 2).map((x) => x.dataset.no));
  await page.click(`[data-absent="${n1}"]`); await page.waitForTimeout(700);
  await page.click(`[data-absent="${n2}"]`); await page.waitForTimeout(700);
  let r = await rec(id);
  ok(r && r.nos.length === 2 && r.nos.includes(n1) && r.names[n1] === (await S(`S.members["${n1}"].ign`)) && r.date === date && r.war === 'woe',
    `Mark absent x2 -> record ${id} keeps both, with names`);
  await page.click(`[data-back="${n2}"]`); await page.waitForTimeout(700);
  r = await rec(id); ok(r.nos.length === 1 && r.nos[0] === n1, 'Not absent -> removed from the record too');
  const ign3 = await S('Object.values(S.members)[20].ign'); const no3 = await S('Object.keys(S.members)[20]');
  await page.click('#paste'); await page.fill('#pa-t', ign3); await page.click('#apply'); await page.waitForTimeout(1500);
  r = await rec(id); ok(r.nos.includes(no3), `Paste absences "${ign3}" -> recorded`);
  ok(JSON.stringify((await S('S.boards.woe.absent')).sort()) === JSON.stringify([...r.nos].sort()), 'board list and record match');
  await page.click('#clearabs'); await page.waitForTimeout(800);
  r = await rec(id); ok(r.nos.length === 0 && (await S('S.boards.woe.absent')).length === 0, 'Clear absent list -> record cleared too');
  // history for the report: earlier wars of this month plus this week again
  const month = date.slice(0, 7);
  const [a, c, e] = await page.evaluate(() => import('/js/data.js').then(({ S }) => Object.keys(S.members).slice(3, 6)));
  await page.evaluate(async ([month, a, c, e]) => {
    const f = await import('/js/firebase.js'); const { warDays } = await import('/js/logic.js');
    const [w1] = warDays(month, 'woe'); const [s1, s2] = warDays(month, 'woc');
    await f.setDoc(f.doc(f.db, 'absences', `woe_${w1}`), { war: 'woe', date: w1, nos: [a, c, e], names: {} });
    await f.setDoc(f.doc(f.db, 'absences', `woc_${s1}`), { war: 'woc', date: s1, nos: [a, c], names: {} });
    await f.setDoc(f.doc(f.db, 'absences', `woc_${s2}`), { war: 'woc', date: s2, nos: [a, c], names: {} });
  }, [month, a, c, e]);
  if (date.slice(8) !== (await page.evaluate(async (m) => (await import('/js/logic.js')).warDays(m, 'woe')[0].slice(8), month))) {
    await page.evaluate(async (a) => (await import('/js/data.js')).setAbsent('woe', (x) => [...x, a]), a); // a: 2 WoE absences this month
  }
  await page.click('.tabs a:has-text("Absences")'); await page.waitForSelector('#ar');
  ok((await page.title()).startsWith('Absences'), 'Absences tab -> page and title');
  const all = await page.$$eval('#ar li:not(.none)', (l) => l.map((x) => [x.querySelector('.n').textContent, x.classList.contains('many'), getComputedStyle(x.querySelector('.nm')).color,
    [...x.querySelectorAll('.d')].map((d) => [d.parentNode.children.length, +d.querySelector('b').textContent, getComputedStyle(d.querySelector('b')).color])]));
  console.log('  rows', JSON.stringify(all));
  const row = (no) => all.find((x) => x[0] === '#' + no);
  const RED = 'rgb(200, 16, 46)', INK = 'rgb(17, 17, 17)';
  ok(new Set(all.map((x) => x[0])).size === all.length && all.every((x) => x[3].length === 2), 'one card per member, two war fields in each');
  const hd = await page.$$eval('.ar-head .h', (h) => h.map((x) => [x.querySelector('b').textContent, Math.round(x.getBoundingClientRect().left)]));
  const fx = await page.$$eval('#ar li:not(.none):first-child .d', (d) => d.map((x) => Math.round(x.getBoundingClientRect().left)));
  ok(hd.map((x) => x[0]).join() === 'WOE,WOC' && hd.every((x, i) => x[1] === fx[i]) && !(await page.$('#ar li .d i')), 'WOE and WOC headings sit above their own fields, not inside the cards ' + JSON.stringify([hd, fx]));
  const A = row(a); ok(A && A[3][0][1] === 2 && A[3][1][1] === 2 && A[1] && A[2] === RED && A[3][0][2] === RED && A[3][1][2] === RED, `#${a}: WOE 2, WOC 2 -> both counts red`);
  const C = row(c); ok(C && C[3][0][1] === 1 && C[3][1][1] === 2 && C[1] && C[3][0][2] === INK && C[3][1][2] === RED, `#${c}: WOE 1, WOC 2 -> red, only the WOC count red`);
  const E = row(e); ok(E && E[3][0][1] === 1 && E[3][1][1] === 0 && !E[1] && E[2] === INK, `#${e}: WOE 1, WOC 0 -> not red`);
  ok(all.every((x) => x[1] === (x[3][0][1] > 1 || x[3][1][1] > 1)), 'red exactly when WOE or WOC alone is over 1');
  const t = await page.$eval('.ar-t', (n) => [n.textContent, getComputedStyle(n).color, getComputedStyle(n.querySelector('span')).color, getComputedStyle(n).webkitTextStrokeWidth]);
  ok(t[0] === 'LEGENDS ABSENCE REPORT' && t[1] === 'rgb(255, 255, 255)' && t[2] === 'rgb(255, 138, 42)' && t[3] === '0px', 'title: LEGENDS orange, ABSENCE REPORT white, no outline');
  ok(/^[A-Z]+ \d{4}$/.test(await page.textContent('.ar-k')), 'month line under the title');
  await page.screenshot({ path: `${OUT}abs-black.png`, fullPage: true });
  await page.selectOption('#ar-bg', 'ember'); ok(await page.$eval('#ar', (n) => n.classList.contains('ember')), 'Background: Ember gradient');
  await page.screenshot({ path: `${OUT}abs-ember.png`, fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#ar-png')]);
  const file = `${OUT}${dl.suggestedFilename()}`; await dl.saveAs(file);
  const png = fs.readFileSync(file); const w = png.readUInt32BE(16); const h = png.readUInt32BE(20);
  ok(/^Absences_\d{4}-\d{2}\.png$/.test(dl.suggestedFilename()) && w === 2400, `Download PNG -> ${dl.suggestedFilename()} ${w}x${h}`);
  await page.reload(); await page.waitForSelector('#ar');
  ok(await page.$eval('#ar', (n) => n.classList.contains('ember')), 'background choice kept after reload');
  await page.fill('#ar-m', '2026-01'); await page.dispatchEvent('#ar-m', 'change'); await page.waitForTimeout(1200);
  ok(/No absent list was kept/.test(await page.textContent('#ar')) && /JANUARY 2026/.test(await page.textContent('.ar-k')), 'Month with no records -> says so');
  await page.selectOption('#ar-bg', 'black');
  ok(errors.length === 0, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
