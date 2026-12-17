const { ROOT, TMP } = require('./paths.cjs');
const { chromium } = require('playwright');
const ok = (c, m) => { console.log(c ? 'ok' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); let answer = true; let asked = ''; page.on('dialog', (d) => { asked = d.message(); return answer ? d.accept(d.defaultValue()) : d.dismiss(); });
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  await page.setInputFiles('#seed', ROOT + 'tools/out/seed.json'); await page.waitForTimeout(3000);
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('.slot.empty');
  const placedNo = await page.evaluate(async () => (await import('/js/data.js')).S.boards.woe.slots['1_1'].no);
  const emptyKey = await page.getAttribute('.slot.empty', 'data-k');
  await page.click('.slot.empty'); await page.waitForSelector('dialog.picker');
  ok(await page.$(`dialog.picker li.taken .mrow[data-no="${placedNo}"]:not(:disabled)`), `#${placedNo} (in Party 1) is grey but can be picked`);
  ok(await page.$('dialog.picker .mrow:not(:disabled)'), 'unplaced members stay selectable');
  const ign = await page.evaluate(async (no) => (await import('/js/data.js')).S.members[no].ign, placedNo);
  await page.fill('dialog.picker input', ign);
  const enabled = await page.$$eval('dialog.picker .mlist li:not([hidden]) .mrow:not(:disabled)', (x) => x.length);
  await page.keyboard.press('Enter'); await page.waitForTimeout(800);
  ok(enabled > 0 || await page.$('dialog.picker[open]'), `Enter on "${ign}" (placed) picks nothing; other enabled matches: ${enabled}`);
  await page.screenshot({ path: ROOT + '.impeccable/review/picker-taken.png' });
  await page.click('dialog.picker .x');
  const err = await page.evaluate(async ([k, no]) => { const { setSlot } = await import('/js/data.js'); try { await setSlot('woe', k, no, ''); return 'saved'; } catch (e) { return e.message; } }, [emptyKey, placedNo]);
  ok(/already in Party 1/.test(err), 'save refuses a second slot: ' + err);
  const jobChange = await page.evaluate(async () => { const { setSlot, S } = await import('/js/data.js'); const s = S.boards.woe.slots['1_1']; try { await setSlot('woe', '1_1', s.no, s.job); return 'saved'; } catch (e) { return e.message; } });
  ok(jobChange === 'saved', 'changing the class in the same slot still works');
  // Searching a class puts members who prefer it first within each group (free, in a party, absent).
  await page.click(`.slot[data-k="${emptyKey}"]`); await page.waitForSelector('dialog.picker');
  await page.fill('dialog.picker input', 'saint'); await page.waitForTimeout(300);
  const order = await page.evaluate(async () => {
    const { S, prefFor } = await import('/js/data.js');
    return [...document.querySelectorAll('dialog.picker .mlist li:not([hidden])')].map((li) => [+li.dataset.g, prefFor(S.members[li.dataset.no], 'woe').includes('Saint') ? 0 : 1]);
  });
  const sorted = order.every((x, i) => !i || order[i - 1][0] < x[0] || (order[i - 1][0] === x[0] && order[i - 1][1] <= x[1]));
  ok(order.some((x) => !x[1]) && sorted, `"saint": Saint-preferred members first in each group (${order.filter((x) => !x[1]).length} of ${order.length})`);
  await page.click('dialog.picker .x');
  // Picking a member who is in another party asks first; Cancel changes nothing, OK moves them in one write.
  const at = async () => page.evaluate(async (no) => { const s = (await import('/js/data.js')).S.boards.woe.slots; return Object.keys(s).filter((k) => s[k].no === no); }, placedNo);
  answer = false;
  await page.click(`.slot[data-k="${emptyKey}"]`); await page.waitForSelector('dialog.picker');
  await page.click(`dialog.picker .mrow[data-no="${placedNo}"]`); await page.waitForTimeout(800);
  ok(/^Move .* from Party 1 slot 1 to Party/.test(asked) && (await at()).join() === '1_1', 'Cancel on the move question keeps them in Party 1: ' + asked);
  answer = true;
  await page.click(`dialog.picker .mrow[data-no="${placedNo}"]`); await page.waitForTimeout(1200);
  ok((await at()).join() === emptyKey, `OK moves them to ${emptyKey} and clears 1_1: ` + (await at()).join());
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})();
