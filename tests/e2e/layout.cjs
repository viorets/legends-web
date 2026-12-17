const { ROOT, TMP } = require('./paths.cjs');
// Layout check for the GPT brief: clipped names, horizontal overflow, zone rows, and screenshots.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const OUT = TMP + 'shots/';
const login = (p) => p.evaluate(async () => {
  const { auth } = await import('/js/firebase.js');
  const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
  await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
});
const measure = (p) => p.evaluate(() => {
  const clipped = [...document.querySelectorAll('.slot .nm, .party .label')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
  const rows = [...document.querySelectorAll('.zone')].map((z) => { const tops = {}; z.querySelectorAll('.party').forEach((c) => { const t = Math.round(c.getBoundingClientRect().top); (tops[t] ||= []).push(c.querySelector('h3').textContent.replace('Party ', '')); }); return z.querySelector('h2').textContent + ': ' + Object.values(tops).map((r) => r.join(',')).join(' | '); });
  const cardW = Math.round(document.querySelector('.party')?.getBoundingClientRect().width || 0);
  return { clipped, rows, cardW, overflow: document.documentElement.scrollWidth > innerWidth, header: Math.round(document.querySelector('.top').getBoundingClientRect().height) };
});
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin'); await login(page);
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  for (const war of ['woc', 'woe']) for (const open of [false, true]) {
    await page.evaluate((o) => localStorage.setItem('legends.panel', o), open);
    for (const w of [1536, 1440, 1366, 1280, 1181, 1180, 1101, 1100, 1024, 768]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.goto(`http://127.0.0.1:5000/?r=${w}${open}#/${war}`); await page.waitForSelector('.party');
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
      const m = await measure(page);
      console.log(war, open ? 'panel open ' : 'panel shut ', w, 'card', m.cardW, 'clipped', m.clipped.length, m.clipped.join(' / '), m.overflow ? 'OVERFLOW' : '');
      if (w === 1440 && war === 'woc' && !open) console.log('  rows', m.rows.join('\n  rows '));
      if ([1440, 1180].includes(w) && war === 'woc') await page.screenshot({ path: `${OUT}woc-${w}-${open ? 'open' : 'shut'}.png`, fullPage: false });
    }
  }
  await page.evaluate(() => localStorage.setItem('legends.panel', false));
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('http://127.0.0.1:5000/?z#/woc'); await page.waitForSelector('.party');
  await page.locator('#z-4').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await page.locator('#z-4').screenshot({ path: OUT + 'woc-zoneD.png' });
  console.log('Party 20 label:', await page.textContent('[data-label="20"]'));
  await page.locator('#z-0').screenshot({ path: OUT + 'woc-zoneA.png' });
  for (const w of [430, 390, 360]) {
    const m = await b.newContext({ viewport: { width: w, height: 844 }, hasTouch: true, isMobile: true }); const mp = await m.newPage();
    mp.on('pageerror', (e) => errors.push(e.message));
    await mp.goto('http://127.0.0.1:5000/'); await mp.waitForSelector('#signin'); await login(mp);
    await mp.goto('http://127.0.0.1:5000/#/woc'); await mp.waitForSelector('.party'); await mp.waitForTimeout(500);
    const r = await measure(mp);
    const small = await mp.evaluate(() => [...document.querySelectorAll('button, .tabs a, summary')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44 && !e.closest('.vh')).map((e) => e.className || e.textContent.trim()).slice(0, 8));
    console.log('phone', w, 'header', r.header, 'clipped', r.clipped.length, r.overflow ? 'OVERFLOW' : 'no overflow', 'under44', JSON.stringify(small));
    if (w === 390) {
      await mp.screenshot({ path: OUT + 'phone-board.png' });
      await mp.click('#menu'); await mp.screenshot({ path: OUT + 'phone-menu.png' }); await mp.click('#menu');
      await mp.click('.slot[data-k="6_2"]'); await mp.waitForSelector('dialog.picker');
      const pk = await mp.evaluate(() => { const n = [...document.querySelectorAll('.mlist .mrow .nm')]; return { rows: n.length, zero: n.filter((e) => e.getBoundingClientRect().width < 40).length }; });
      console.log('phone picker rows', pk.rows, 'names under 40px wide', pk.zero);
      await mp.screenshot({ path: OUT + 'phone-picker.png' });
    }
    await m.close();
  }
  console.log('errors', errors);
  await b.close();
})();
