const { ROOT, TMP } = require('./paths.cjs');
// Pasted absent list matches by normalised name.
const { chromium } = require('playwright');
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => { const { auth } = await import('/js/firebase.js'); const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true }))); });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', ROOT + 'tools/out/seed.json'); await page.waitForTimeout(3000);
  await page.goto('http://127.0.0.1:5000/#/woc'); await page.waitForSelector('#paste');
  await page.click('#paste'); await page.fill('dialog.paste textarea', 'Forfun\nบิดา\nCHEDDO'); await page.click('#apply'); await page.waitForTimeout(1200);
  const abs = await page.evaluate(() => import('/js/data.js').then(({ S }) => S.boards.woc.absent));
  ok(['32', '42', '80'].every((n) => abs.includes(n)), 'paste "Forfun, บิดา, CHEDDO" -> #32, #42, #80 marked absent: ' + abs);
  await page.evaluate(() => import('/js/firebase.js').then(({ db, doc, updateDoc }) => updateDoc(doc(db, 'boards', 'woc'), { absent: [] })));
  ok(!errors.length, 'no page errors ' + errors);
  await b.close();
})();
