const { ROOT, TMP } = require('./paths.cjs');
// Class search in the picker, classes by zone in the panel, Liu Mao Xing / Saint caution.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const OUT = TMP + '';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const page = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  const S = (expr) => page.evaluate(`import('/js/data.js').then(({ S }) => ${expr})`);
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  await page.evaluate(async () => {
    const { S, clearSlot } = await import('/js/data.js');
    for (const [k, s] of Object.entries(S.boards.woe.slots)) if (k.startsWith('1_') && ['Liu Mao Xing', 'Saint'].includes(s.job)) await clearSlot('woe', k);
  });
  for (const war of ['woe', 'woc']) {
    await page.goto(`http://127.0.0.1:5000/#/${war}`); await page.waitForSelector('.zone');
    if (!(await page.isVisible('#rail'))) await page.click('#railbtn');
    const want = await page.evaluate(async (war) => {
      const { S, parties } = await import('/js/data.js'); const { noSupport } = await import('/js/logic.js');
      const b = S.boards[war]; const ps = parties(b); const per = b.zones.map(() => 0);
      for (const [k, s] of Object.entries(b.slots || {})) if (s.job) per[ps[+k.split('_')[0] - 1].zi]++;
      return { per, lacking: noSupport(b) };
    }, war);
    const got = await page.$$eval('.zc', (zs) => zs.map((z) => [...z.querySelectorAll('.cc b')].reduce((a, x) => a + +x.textContent, 0)));
    ok(JSON.stringify(got) === JSON.stringify(want.per), `${war}: classes by zone add up per zone ${JSON.stringify(got)}`);
    const tags = await page.$$eval('.party > header .tag', (t) => t.length);
    const caut = (await page.$$eval('.zc .caution', (c) => c.map((x) => x.textContent))).join(' ');
    ok(tags === want.lacking.length && want.lacking.every((p) => new RegExp(`\\b${p}\\b`).test(caut)),
      `${war}: ${want.lacking.length} parties without LMX/Saint -> card tags ${tags}, panel says "${caut}"`);
    await page.screenshot({ path: `${OUT}cls-${war}.png` });
    if (war === 'woe' && want.lacking.length) {
      // put a Liu Mao Xing player into the first flagged party and the caution for it goes away
      const p = want.lacking[0];
      const done = await page.evaluate(async (p) => {
        const { S, placements, setSlot } = await import('/js/data.js'); const b = S.boards.woe; const placed = placements(b);
        const no = Object.keys(S.members).find((n) => !placed[n] && S.members[n].jobs?.includes('Liu Mao Xing'));
        const i = [1, 2, 3, 4, 5, 6].find((i) => !b.slots[`${p}_${i}`]);
        if (!no || !i) return false; await setSlot('woe', `${p}_${i}`, no, 'Liu Mao Xing'); return true;
      }, p);
      await page.waitForTimeout(800);
      const after = await page.$$eval('.party > header .tag', (t) => t.length);
      ok(done && after === want.lacking.length - 1, `woe: Liu Mao Xing placed in Party ${p} -> caution gone (${after} left)`);
    }
  }
  // picker search by class name and sheet code
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('.zone');
  await page.click('.slot.empty'); await page.waitForSelector('dialog.picker');
  for (const [q, cls] of [['lmx', 'Liu Mao Xing'], ['liu mao', 'Liu Mao Xing'], ['jor', 'Jörmungandr'], ['Saint', 'Saint'], ['cm', 'Chronomancer']]) {
    await page.fill('#pk-q', q); await page.waitForTimeout(150);
    const rows = await page.$$eval('.mlist li:not([hidden]) .mrow', (r) => r.map((x) => x.dataset.no));
    const n = await S(`Object.entries(S.members).filter(([, m]) => m.jobs?.includes(${JSON.stringify(cls)})).length`);
    const all = await S(`${JSON.stringify(rows)}.every((no) => S.members[no].jobs.includes(${JSON.stringify(cls)}) || JSON.stringify(S.members[no]).toLowerCase().includes(${JSON.stringify(q.toLowerCase().replace(' ', ''))}))`);
    ok(rows.length >= n && n > 0 && all, `picker: "${q}" -> ${rows.length} rows, ${n} members play ${cls}`);
  }
  ok(/class/.test(await page.textContent('.pk-l')), 'picker: label mentions class');
  await page.keyboard.press('Escape');
  ok(errors.length === 0, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
