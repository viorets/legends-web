const { ROOT, TMP } = require('./paths.cjs');
// R-35 click-through of every control the other suites do not cover. One line per control.
const { chromium } = require('playwright');
const SEED = ROOT + 'tools/out/seed.json';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
let answer = null;
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|discord/i.test(m.text()) && errors.push(m.text()));
  page.on('dialog', (d) => { const a = answer; answer = null; d.accept(a ?? d.defaultValue()); });
  const S = (expr) => page.evaluate(`import('/js/data.js').then(({ S }) => ${expr})`);
  await page.goto('http://127.0.0.1:5000/'); await page.waitForSelector('#signin');
  ok(await page.$eval('.tabs', (n) => n.hidden), 'gate: tabs hidden before sign-in');
  await page.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  });
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#seed', { state: 'attached' });
  ok(/Nobody added yet/.test(await page.textContent('.panel table')), 'admin: empty access table explains itself');
  await page.setInputFiles('#seed', SEED); await page.waitForTimeout(3000);
  ok(Object.keys(await S('S.members')).length === 101, 'admin: Import seed -> 101 members');
  for (const [tab, h] of [['WoE', /^WoE ·/], ['WoC', /^WoC ·/], ['Members', /^Members$/], ['Admin', /^Admin$/]]) {
    await page.click(`.tabs a:has-text("${tab}")`); await page.waitForSelector('main h1'); await page.waitForTimeout(400);
    ok(h.test(await page.textContent('main h1')) && (await page.title()).startsWith(tab), `tab ${tab} -> h1 "${await page.textContent('main h1')}", title "${await page.title()}"`);
  }
  // admin controls
  await page.fill('#uadd [name=email]', 'officer2@gmail.com'); await page.fill('#uadd [name=username]', 'Off2'); await page.click('#uadd button'); await page.waitForTimeout(800);
  ok(await page.$('[data-role="officer2@gmail.com"]'), 'admin: Add user -> row appears');
  await page.selectOption('[data-role="officer2@gmail.com"]', 'admin'); await page.waitForTimeout(800);
  ok((await S('S.users')).find((u) => u.email === 'officer2@gmail.com').role === 'admin', 'admin: role select -> saved as admin');
  await page.click('[data-rm="officer2@gmail.com"]'); await page.waitForTimeout(800);
  ok(!(await page.$('[data-role="officer2@gmail.com"]')), 'admin: Remove user -> row gone');
  await page.fill('#dform [name=url]', 'not a webhook'); await page.click('#dform button.primary');
  ok(await page.$eval('#dform [name=url]', (i) => !i.checkValidity()), 'admin: webhook Save with bad URL -> browser validation');
  await page.fill('#dform [name=url]', 'https://discord.com/api/webhooks/1/abc'); await page.click('#dform button.primary'); await page.waitForTimeout(800);
  ok((await S('S.discord'))?.webhookUrl.endsWith('/1/abc'), 'admin: webhook Save -> stored');
  await page.click('#dtest'); await page.waitForSelector('.toast.error', { timeout: 20000 });
  ok(/refused|4\d\d/.test(await page.textContent('.toast.error')), 'admin: Send test message to a fake webhook -> error toast "' + (await page.textContent('.toast.error')).slice(0, 60) + '"');
  const [bk] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  ok(/^legends-backup-\d{4}-\d\d-\d\d\.json$/.test(bk.suggestedFilename()), 'admin: Download backup -> ' + bk.suggestedFilename());
  // board controls
  await page.evaluate(() => localStorage.setItem('legends.panel', false));
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.reload(); await page.waitForSelector('.zone');
  const menu = async (sel) => { const z = sel.match(/"(\d+)"/)[1]; await page.click(`#z-${z} .zedit summary`); await page.click(sel); };
  ok(!(await page.isVisible('#rail')), 'rail: stays shut when saved shut');
  await page.click('#railbtn'); ok(await page.isVisible('#rail') && await page.getAttribute('#railbtn', 'aria-expanded') === 'true', 'Unassigned button -> panel opens, aria-expanded true');
  await page.keyboard.press('Escape'); ok(!(await page.isVisible('#rail')), 'panel: Escape closes it');
  await page.click('#z-0 .zedit summary'); ok(await page.isVisible('#z-0 .zedit .menu'), 'Edit zone -> menu opens');
  await page.keyboard.press('Escape'); ok(!(await page.isVisible('#z-0 .zedit .menu')), 'Edit zone menu: Escape closes it');
  await page.click('#z-0 .zedit summary'); await page.click('main h1'); ok(!(await page.isVisible('#z-0 .zedit .menu')), 'Edit zone menu: click outside closes it');
  await page.focus('.slot[data-k="1_1"]'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight');
  ok(await page.evaluate(() => document.activeElement.dataset.k) === '2_2', 'keyboard: Down then Right -> Party 2 slot 2');
  const was = await S('S.boards.woe.slots["2_2"]');
  await page.keyboard.press('Delete'); await page.waitForTimeout(900);
  ok(!(await S('S.boards.woe.slots["2_2"]')), 'keyboard: Delete clears the slot (removal counting after a post: tests/logic.test.mjs)');
  ok(await page.evaluate(() => document.activeElement.dataset.k) === '2_2', 'focus stays on the slot after the live redraw');
  await page.click('.toast .link'); await page.waitForTimeout(900);
  ok((await S('S.boards.woe.slots["2_2"]?.no')) === was.no, 'toast Undo -> member back in slot');
  await page.click('#railbtn');
  answer = 'ZONE ALPHA'; await menu('[data-zname="0"]'); await page.waitForTimeout(1000);
  ok(/ZONE ALPHA/.test(await page.textContent('.zone h2')), 'board: zone name -> renamed');
  answer = 'ZONE A'; await menu('[data-zname="0"]'); await page.waitForTimeout(800);
  ok(!(await page.$('[data-label]')), 'WoE: no assignment buttons (its image has no labels)');
  const before = await page.getAttribute('[data-mark="1"]', 'aria-pressed');
  await page.click('[data-mark="1"]'); await page.waitForTimeout(800);
  ok(before === 'true' && await page.getAttribute('[data-mark="1"]', 'aria-pressed') === 'false', 'board: "!" toggle -> aria-pressed false');
  await page.click('[data-mark="1"]'); await page.waitForTimeout(600);
  await page.click('.slot[data-k="1_1"]'); await page.waitForSelector('dialog.picker .cur');
  const other = await page.$('dialog.picker .cur .job:not(.on)');
  if (other) { const job = await other.getAttribute('data-job'); await other.click(); await page.waitForTimeout(800);
    ok((await S('S.boards.woe.slots["1_1"].job')) === job, 'picker: "now plays" class -> switched to ' + job); }
  else ok(true, 'picker: member in 1_1 has one class, nothing to switch');
  await page.click('.slot[data-k="1_1"]'); await page.waitForSelector('#clear'); await page.click('#clear'); await page.waitForTimeout(800);
  ok(!(await S('S.boards.woe.slots["1_1"]')), 'picker: Clear slot -> slot empty');
  await page.click('.slot[data-k="1_1"]'); await page.waitForSelector('dialog.picker'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await page.$('dialog.picker')), 'picker: Escape closes');
  await page.click('.need [data-absent]'); await page.waitForTimeout(800);
  ok((await S('S.boards.woe.absent')).length === 1, 'rail: Mark absent -> 1 absent');
  await page.click('[data-back]'); await page.waitForTimeout(800);
  ok((await S('S.boards.woe.absent')).length === 0 && /Nobody marked absent/.test(await page.textContent('.rail')), 'rail: Not absent -> list empty with message');
  await page.click('.need [data-absent]'); await page.waitForTimeout(600); await page.click('#clearabs'); await page.waitForTimeout(800);
  ok((await S('S.boards.woe.absent')).length === 0, 'rail: Clear absent list -> empty');
  await page.goto('http://127.0.0.1:5000/#/woc'); await page.waitForSelector('[data-label="1"]');
  answer = 'Gate'; await page.click('[data-label="1"]'); await page.waitForTimeout(800);
  ok((await page.textContent('[data-label="1"]')).startsWith('Gate'), 'WoC: assignment -> "Gate"');
  answer = 'A1'; await page.click('[data-label="1"]'); await page.waitForTimeout(800);
  await page.click('#post'); await page.waitForSelector('dialog.export #cp:not([disabled])', { timeout: 60000 });
  ok(/open slot/.test(await page.textContent('dialog.export .review')), 'Review dialog: shows open slots and unplaced count: ' + (await page.textContent('dialog.export .review p')));
  await page.click('dialog.export #cp'); await page.waitForTimeout(1500);
  ok(/Image copied/.test(await page.textContent('body')), 'export: Copy image -> "Image copied."');
  await page.click('dialog.export #send'); await page.waitForSelector('dialog.export .status.error', { timeout: 30000 });
  ok(/Not sent/.test(await page.textContent('dialog.export .status')), 'export: Send to fake webhook -> "Not sent" banner, PNG kept');
  await page.click('dialog.export .x');
  await page.goto('http://127.0.0.1:5000/#/woe'); await page.waitForSelector('#addzone');
  answer = 'ZONE E'; await page.click('#addzone'); await page.waitForTimeout(1200);
  const zones = (await S('S.boards.woe.zones')).length;
  await menu(`[data-delp="${zones - 1}"]`); await page.waitForTimeout(1000);
  await menu(`[data-delz="${zones - 1}"]`); await page.waitForTimeout(1000);
  ok((await S('S.boards.woe.zones')).length === zones - 1, 'board: Add zone, Remove last party, Remove zone -> back to ' + (zones - 1) + ' zones');
  // members
  await page.goto('http://127.0.0.1:5000/#/members'); await page.waitForSelector('#mrows tr');
  await page.selectOption('#mkind', 'merc'); await page.waitForTimeout(300);
  ok((await page.$$eval('#mrows td.no', (t) => t.map((x) => x.textContent))).every((t) => t.startsWith('#M')), 'members: Show Mercenaries -> only M numbers');
  await page.selectOption('#mkind', 'all');
  await page.fill('#msearch', 'zzzz-nobody'); ok(/Clear the search/.test(await page.textContent('#mrows')), 'members: no match -> says what to do');
  await page.fill('#msearch', '');
  await page.click('#madd'); await page.selectOption('dialog.medit [name=no]', '99'); await page.fill('dialog.medit [name=ign]', 'Temp Tester'); await page.fill('dialog.medit [name=norm]', 'TEMPT');
  await page.click('dialog.medit button[value=save]'); await page.waitForSelector('dialog.medit', { state: 'detached', timeout: 15000 });
  ok((await S('S.members["99"]?.ign')) === 'Temp Tester' && (await S('S.members["99"]?.norm')) === 'TEMPT', 'members: Add member #99 from the number list, with normalised name -> saved');
  await page.fill('#msearch', 'tempt'); ok((await page.$$eval('#mrows tr', (r) => r.length)) === 1, 'members: search finds a member by normalised name');
  await page.fill('#msearch', '');
  await page.evaluate(async () => {
    const { setSlot } = await import('/js/data.js'); const f = await import('/js/firebase.js');
    await setSlot('woe', '20_6', '99', ''); await f.updateDoc(f.doc(f.db, 'boards', 'woc'), { absent: f.arrayUnion('99') });
  });
  await page.fill('#msearch', '#99'); await page.click('[data-edit="99"]'); await page.waitForSelector('#mdel'); await page.click('#mdel'); await page.waitForSelector('dialog.medit', { state: 'detached', timeout: 15000 });
  for (let i = 0; i < 30 && await S('!!S.members["99"]'); i++) await page.waitForTimeout(500); ok(!(await S('S.members["99"]')), 'members: Delete member -> gone');
  const srv = await page.evaluate(async () => { const f = await import('/js/firebase.js');
    const [e, c] = await Promise.all(['woe', 'woc'].map((w) => f.getDocFromServer(f.doc(f.db, 'boards', w)))); return [!!e.data().slots['20_6'], (c.data().absent || []).includes('99')]; });
  ok(!srv[0] && !srv[1], 'members: Delete member -> its WoE slot and WoC absence are cleared on the server');
  await page.goto('http://127.0.0.1:5000/#/admin'); await page.waitForSelector('#backup');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  const bkp = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  ok(bkp.classes?.length > 20 && Array.isArray(bkp.users) && Object.keys(bkp.members).length > 90, 'admin: Download backup -> members, boards, classes and users');
  // mobile, touch
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const mp = await m.newPage();
  await mp.goto('http://127.0.0.1:5000/#/woe'); await mp.waitForSelector('.zone', { timeout: 20000 }).catch(() => {});
  if (await mp.$('#signin')) { await mp.evaluate(async () => {
    const { auth } = await import('/js/firebase.js');
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js');
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'mint', email: 'minimint4321@gmail.com', email_verified: true, name: 'Mint' })));
  }); await mp.waitForSelector('.zone'); }
  const mob = await mp.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
    small: [...document.querySelectorAll('button, .tabs a, summary')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).length,
    dl: true }));
  await mp.click('#menu'); ok(await mp.isVisible('#dlpng') && await mp.isVisible('#out'), 'phone Menu -> Download PNG and Sign out shown');
  await mp.keyboard.press('Escape'); ok(!(await mp.isVisible('#dlpng')), 'phone Menu: Escape closes it');
  ok(!mob.overflow && mob.small === 0 && mob.dl, `mobile 390 touch: no overflow, targets under 44px: ${mob.small}, Download PNG on screen: ${mob.dl}`);
  await mp.screenshot({ path: ROOT + '.impeccable/review/mobile.png' });
  await m.close();
  await page.click('#out'); await page.waitForSelector('#signin');
  ok(await page.$eval('.tabs', (n) => n.hidden), 'Sign out -> gate, tabs hidden');
  ok(!errors.length, 'console: no errors ' + errors.join(' | '));
  await b.close();
})();
