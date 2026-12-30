'use strict';
// Le vrai bouton « Mettre a jour », avec un zip fait des fichiers de ce depot a la place de celui de GitHub. node maj.js <depot> <launcher a mettre a jour>
const fs = require('fs'), path = require('path'), cp = require('child_process'), https = require('https'), { PassThrough } = require('stream');
const [depot, ancien] = process.argv.slice(2);
const zip = path.join(ancien, 'nouveau.zip');
cp.execFileSync('git', ['archive', '--format=zip', '-o', zip, 'HEAD'], { cwd: depot });
https.get = (url, o, cb) => {
  const res = new PassThrough(); res.statusCode = 200; res.headers = {};
  setImmediate(() => { cb(res); if (/api\.github\.com/.test(url)) res.end(JSON.stringify({ tag_name: 'v99.0.0', body: '', assets: [{ name: 'AC-F1-Edition.zip', browser_download_url: 'https://github.com/zip', size: 1 }] })); else fs.createReadStream(zip).pipe(res); });
  return { on() {}, setTimeout() {} };
};
const relance = path.join(ancien, 'relance.cmd');
fs.writeFileSync(relance, '@echo ok> "%~dp0relance.txt"\r\n');
require(path.join(depot, 'app/lib/update.js')).apply({ appDir: path.join(ancien, 'app'), dataDir: path.join(ancien, 'data'), acRoot: '', relaunch: relance })
  .then(() => setTimeout(() => process.exit(0), 1500), e => { console.error(e); process.exit(1); });
