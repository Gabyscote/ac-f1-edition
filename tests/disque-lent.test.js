'use strict';
// Photos sur un disque dur : ouvrir le showroom ne doit jamais figer le moteur (retour en arriere impossible, launcher bloque)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');

const PORT = 18970 + Math.floor(Math.random() * 9), N = 600;
let srv, tmp;
function get(p) {
  return new Promise((ok, ko) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p, agent: false }, res => { let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok(JSON.parse(d))); }).on('error', ko);
  });
}
const photo = i => path.join(tmp, 'data', 'acrender', 'car_a', 's' + i);

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-lent-'));
  const car = path.join(tmp, 'ac', 'content', 'cars', 'car_a');
  for (const d of [path.join(tmp, 'ac/content/tracks'), path.join(tmp, 'docs/cfg'), path.join(car, 'ui')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(car, 'ui', 'ui_car.json'), JSON.stringify({ name: 'Voiture A', brand: 'A', class: 'race', year: 2020 }));
  for (let i = 0; i < N; i++) {
    fs.mkdirSync(path.join(car, 'skins', 's' + i), { recursive: true });
    if (i >= N - 100) continue; // 100 livrees sans photo
    fs.mkdirSync(photo(i), { recursive: true });
    fs.writeFileSync(path.join(photo(i), 'id.json'), JSON.stringify({ car: 'car_a', skin: 's' + i, v: 10, q: 3, fond: 'x' }));
    fs.writeFileSync(path.join(photo(i), 'status.json'), '{"state":"done"}');
    fs.writeFileSync(path.join(photo(i), 'resized.json'), '{"ok":true}');
    fs.writeFileSync(path.join(photo(i), 'rot.f1v'), 'F1V1');
  }
  // index d'une ouverture precedente, comme chez un joueur (ecrit par le launcher lui-meme, disque rapide)
  cp.spawnSync(process.execPath, ['-e', 'require(' + JSON.stringify(path.join(__dirname, '../app/lib/acrender.js')) + ').indexFast(' + JSON.stringify(path.join(tmp, 'data')) + ')']);
  srv = cp.spawn(process.execPath, ['-r', path.join(__dirname, 'aide', 'disque-lent.js'), path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1', F1E_NO_MIC: '1', LOCALAPPDATA: path.join(tmp, 'local') }) });
  for (let i = 0; i < 100; i++) { try { if (!(await get('/api/state')).scanning) break; } catch (e) { /* demarrage */ } await new Promise(r => setTimeout(r, 100)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('ouvrir le showroom sur un disque lent : le moteur repond toujours, le compte des photos est juste', async () => {
  let worst = 0, stop = false;
  const pings = (async () => { while (!stop) { const t = Date.now(); await get('/api/ping'); worst = Math.max(worst, Date.now() - t); await new Promise(r => setTimeout(r, 20)); } })();
  const [, b] = await Promise.all([get('/api/v2/showroom'), get('/api/acrender/batch'), get('/api/acrender/index')]);
  const car = await get('/api/acrender/batch?packId=car%3Acar_a');
  stop = true; await pings;
  console.log('moteur muet au pire ' + worst + ' ms');
  assert.deepStrictEqual([b.total, b.done, car.total, car.done], [N, N - 100, N, N - 100]);
  assert.ok(worst < 1000, 'moteur fige ' + worst + ' ms');
});

test('photo effacee ou refaite : la file la relit au lieu de croire l index', () => {
  const AR = require('../app/lib/acrender'), data = path.join(tmp, 'data');
  assert.ok(AR.isReadyIndex(data, 'car_a', 's0'));
  assert.ok(!AR.isReadyIndex(data, 'car_a', 's' + (N - 1)));
  AR.forget(data, 'car_a', 's0');
  assert.ok(!AR.isReadyIndex(data, 'car_a', 's0'));
  for (const [f, v] of [['id.json', JSON.stringify({ car: 'car_a', skin: 's0', v: 9 })], ['status.json', '{"state":"done"}'], ['resized.json', '{"ok":true}'], ['rot.f1v', 'F1V1']]) fs.writeFileSync(path.join(photo(0), f), v);
  assert.ok(AR.isReadyIndex(data, 'car_a', 's0'));
});
