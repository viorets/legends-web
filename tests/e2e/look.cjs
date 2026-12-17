const { ROOT, TMP } = require('./paths.cjs');
// Admin → Look: bar Black / Ember, wordmark Gold / White, live for other officers, kept across reloads.
const { chromium } = require('playwright');
const OUT = TMP + '';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const signIn = (p, sub, email) => p.evaluate(async ([sub, email]) => {
  const { auth } = await import('/js/firebase.js');
  const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
  await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true, name: sub })));
}, [sub, email]);
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }); const a = await ctx.newPage();
  const errors = []; a.on('pageerror', (e) => errors.push(e.message));
  await a.goto('http://127.0.0.1:5000/'); await a.waitForSelector('#signin'); await signIn(a, 'mint', 'minimint4321@gmail.com');
  await a.goto('http://127.0.0.1:5000/#/admin'); await a.waitForSelector('.looks');
  // second officer in another browser
  await a.evaluate(async () => { const f = await import('/js/firebase.js'); await f.setDoc(f.doc(f.db, 'users', 'off2@gmail.com'), { username: 'Off2', role: 'editor' }); });
  const o = await (await b.newContext({ viewport: { width: 1000, height: 600 } })).newPage();
  await o.goto('http://127.0.0.1:5000/'); await o.waitForSelector('#signin'); await signIn(o, 'off2', 'off2@gmail.com'); await o.waitForSelector('.tabs:not([hidden])');
  const look = (p) => p.evaluate(() => { const t = getComputedStyle(document.querySelector('.top')); const w = getComputedStyle(document.querySelector('.wm'));
    return { bar: t.backgroundImage === 'none' ? t.backgroundColor : 'gradient', wm: w.backgroundImage === 'none' ? w.color : 'gradient' }; });
  ok(JSON.stringify(await look(a)) === '{"bar":"gradient","wm":"gradient"}', 'default: ember bar, gold wordmark');
  const logo = await a.$eval('.brand img', (i) => i.getBoundingClientRect().height); const bar = await a.$eval('.top', (t) => t.getBoundingClientRect().height);
  ok(logo === 60 && bar === 64, `logo ${logo}px in a ${bar}px bar`);
  await a.check('input[name=bar][value=black]'); await a.waitForTimeout(800);
  ok((await look(a)).bar === 'rgb(17, 17, 17)', 'Look: Black -> bar is plain #111');
  await a.check('input[name=wm][value=white]'); await a.waitForTimeout(800);
  ok((await look(a)).wm === 'rgb(255, 255, 255)', 'Look: Pure white -> wordmark white');
  await a.screenshot({ path: `${OUT}look-black-white.png`, clip: { x: 0, y: 0, width: 1440, height: 380 } });
  ok(JSON.stringify(await look(o)) === '{"bar":"rgb(17, 17, 17)","wm":"rgb(255, 255, 255)"}', 'other officer sees it live without reloading');
  ok(await a.isChecked('input[name=bar][value=black]') && await a.isChecked('input[name=wm][value=white]'), 'Admin radios show the saved choice');
  // reload: the cached look applies before Firestore answers, and on the signed-out gate
  await o.reload(); ok(await o.evaluate(() => document.documentElement.dataset.bar === 'black'), 'reload: look applied from cache at first paint');
  await o.evaluate(async () => (await import('/js/firebase.js')).auth.signOut()); await o.waitForSelector('#signin');
  ok(await o.$eval('.gate', (g) => getComputedStyle(g).backgroundImage === 'none' && getComputedStyle(g).backgroundColor === 'rgb(17, 17, 17)')
    && await o.$eval('.gate h1', (h) => getComputedStyle(h).color === 'rgb(255, 255, 255)'), 'sign-in page follows the look');
  await o.screenshot({ path: `${OUT}look-gate.png` });
  // keyboard: arrow keys move between the radio options
  await a.focus('input[name=bar][value=black]'); await a.keyboard.press('ArrowUp'); await a.waitForTimeout(800);
  ok((await look(a)).bar === 'gradient', 'keyboard: arrow key back to Ember gradient');
  await a.check('input[name=wm][value=gold]'); await a.waitForTimeout(800);
  ok(JSON.stringify(await look(a)) === '{"bar":"gradient","wm":"gradient"}', 'back to ember + gold');
  await a.screenshot({ path: `${OUT}look-admin.png`, clip: { x: 0, y: 0, width: 1440, height: 380 } });
  ok(errors.length === 0, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
