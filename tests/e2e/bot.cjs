const { ROOT, TMP } = require('./paths.cjs');
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const ok = (c, m) => { console.log(c ? 'ok' : 'FAIL', m); if (!c) process.exitCode = 1; };
const fetchBot = (key, war) => { try { return execFileSync('python', [ROOT + 'tools/fetch_party.py', key, war, TMP + 'bot_' + war + '.png'],
  { env: { ...process.env, LEGENDS_FIRESTORE: 'http://127.0.0.1:8080', LEGENDS_PROJECT: 'demo-legends' } }).toString().trim(); } catch (e) { return 'ERR ' + e.stderr.toString().split('\n').filter(Boolean).pop(); } };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const page = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept(d.defaultValue()));
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#botkey');
  await page.click('#botkey'); await page.waitForSelector('.botinfo', { timeout: 8000 });
  const key1 = await page.evaluate(async () => (await import('/js/data.js')).S.bot.key);
  ok(/^[0-9a-f]{32}$/.test(key1), 'bot key created');
  await page.screenshot({ path: ROOT + '.impeccable/review/admin-bot.png', fullPage: true });
  ok(fetchBot(key1, 'woe').startsWith('ERR'), 'no image before anyone exports');
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('#dlpng');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#dlpng')]);
  ok(/^WoE_\d{4}-\d\d-\d\d_\d\d\.\d\d\.png$/.test(dl.suggestedFilename()), 'bar download ' + dl.suggestedFilename());
  await page.waitForTimeout(2500);
  const got = fetchBot(key1, 'woe'); ok(/bytes/.test(got), 'bot fetched: ' + got);
  // dialog: copy shares WoC
  await page.goto('http://127.0.0.1:5000/#/woc'); await page.waitForSelector('#post'); await page.click('#post');
  await page.waitForSelector('dialog.export #dl:not([disabled])', { timeout: 60000 });
  ok((await page.textContent('#xp-h')) === 'Review WoC for Discord', 'dialog title');
  await Promise.all([page.waitForEvent('download'), page.click('dialog.export #dl')]); await page.waitForTimeout(2500);
  ok(/bytes/.test(fetchBot(key1, 'woc')), 'WoC shared after dialog download');
  await page.click('dialog.export .x');
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#botkey'); await page.click('#botkey'); await page.waitForTimeout(1500);
  const key2 = await page.evaluate(async () => (await import('/js/data.js')).S.bot.key);
  ok(key2 !== key1 && fetchBot(key1, 'woe').startsWith('ERR'), 'old key cut off after replace');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})();
