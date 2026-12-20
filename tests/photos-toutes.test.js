'use strict';
// Photos prises dans le jeu : toutes les voitures installees (pas seulement les monoplaces et l'endurance) et toutes leurs livrees
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');

const PORT = 18990 + Math.floor(Math.random() * 9);
let srv, tmp;
function get(p) {
  return new Promise((ok, ko) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, res => { let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok({ code: res.statusCode, body: d })); }).on('error', ko);
  });
}
function car(id, ui, skins) {
  const d = path.join(tmp, 'ac', 'content', 'cars', id);
  fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify(ui));
  for (const s of skins) fs.mkdirSync(path.join(d, 'skins', s), { recursive: true });
}

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-photos-'));
  for (const d of ['ac/content/tracks', 'docs/cfg', 'data']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  car('ks_mazda_mx5_nd', { name: 'Mazda MX-5 ND', brand: 'Mazda', class: 'street', year: 2015 }, ['red', 'white', 'zz_f1e_photo_red']);
  car('drift_bmw_e36', { name: 'BMW E36 Drift', brand: 'BMW', class: 'race', year: 1996 }, ['blue']);
  car('mystery_car', { name: 'Mystery' }, ['a', 'b']);
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1', LOCALAPPDATA: path.join(tmp, 'localappdata') }) });
  for (let i = 0; i < 60; i++) { try { if ((await get('/api/ping')).code === 200) break; } catch (e) { /* demarrage */ } await new Promise(r => setTimeout(r, 200)); }
  // le premier scan du contenu
  for (let i = 0; i < 50; i++) { const r = JSON.parse((await get('/api/acrender/batch')).body); if (r.total) break; await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('la file des photos compte toutes les voitures et toutes leurs livrees (sauf les copies du launcher)', async () => {
  const b = JSON.parse((await get('/api/acrender/batch')).body);
  assert.strictEqual(b.total, 5);
  assert.strictEqual(b.done, 0);
  assert.strictEqual(b.carsLeft, 3);
});

test('showroom : onglet « Toutes les voitures » range les voitures par marque', async () => {
  const packs = JSON.parse((await get('/api/v2/showroom/packs?cat=all')).body);
  assert.deepStrictEqual(packs.map(p => p.label), ['BMW', 'Mazda', 'Autres']);
  const mz = packs.find(p => p.label === 'Mazda');
  assert.strictEqual(mz.liveries, 2);
  const pk = JSON.parse((await get('/api/v2/showroom/pack?id=' + encodeURIComponent(mz.id))).body);
  assert.strictEqual(pk.teams.length, 1);
  assert.deepStrictEqual(pk.teams[0].drivers.map(d => d.skin).sort(), ['red', 'white']);
  // bouton « Photographier la marque »
  const b = JSON.parse((await get('/api/acrender/batch?packId=' + encodeURIComponent(mz.id))).body);
  assert.strictEqual(b.total, 2);
});
