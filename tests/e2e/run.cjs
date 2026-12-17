// Browser click-through against the local emulators: npm run e2e. Needs Chrome, Java and tools/out/seed.json
// (real member data from tools/sheet_to_seed.py, kept out of git), so it runs on an officer's PC, not in CI.
const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const { ROOT } = require('./paths.cjs');
if (!fs.existsSync(ROOT + 'tools/out/seed.json')) { console.log('No tools/out/seed.json: run tools/sheet_to_seed.py first. Skipped.'); process.exit(0); }
// clickthrough imports the seed that the later suites build on.
const SUITES = ['clickthrough', 'absences', 'boards', 'classes', 'layout', 'look', 'review', 'bot', 'picker', 'inherit', 'normname', 'filters', 'done', 'hand'];
(async () => {
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-legends/databases/(default)/documents', { method: 'DELETE' });
  let failed = 0;
  for (const s of SUITES) {
    let out = ''; let crashed = false;
    try { out = execFileSync(process.execPath, [path.join(__dirname, `${s}.cjs`)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000 }); }
    catch (e) { out = `${e.stdout || ''}${e.stderr || ''}`; crashed = !/FAIL/.test(out); }
    const fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
    const pass = out.split('\n').filter((l) => l.startsWith('PASS')).length;
    console.log(`${fails.length || crashed ? 'FAIL' : 'ok  '} ${s}: ${pass} passed${fails.length ? `, ${fails.length} failed` : ''}${crashed ? ', crashed' : ''}`);
    for (const l of fails) console.log(`     ${l}`);
    if (crashed) console.log(out.split('\n').slice(-8).map((l) => `     ${l}`).join('\n'));
    failed += fails.length + crashed;
  }
  process.exit(failed ? 1 : 0);
})();
