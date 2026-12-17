// Repo root, and a scratch folder for screenshots and downloaded PNGs.
const path = require('path'); const os = require('os'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '../..').replace(/\\/g, '/') + '/';
const TMP = path.join(os.tmpdir(), 'legends-e2e').replace(/\\/g, '/') + '/';
for (const d of [TMP, TMP + 'shots/', ROOT + '.impeccable/review/']) fs.mkdirSync(d, { recursive: true });
module.exports = { ROOT, TMP };
