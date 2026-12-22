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
  car('ks_mazda_mx5_nd', { name: 'Mazda MX-5 ND', brand: 'Mazda', class: 'street', year: 2015, specs: { bhp: '160bhp', torque: '--', weight: '1,058kg' } }, ['red', 'white', 'zz_f1e_photo_red']);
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

test('showroom : toutes les voitures en une liste, marques regroupees, outils et livrees generees exclus', async () => {
  const g = JSON.parse((await get('/api/v2/showroom')).body);
  assert.deepStrictEqual(g.cars.map(c => c.id).sort(), ['drift_bmw_e36', 'ks_mazda_mx5_nd', 'mystery_car']);
  const mz = g.cars.find(c => c.id === 'ks_mazda_mx5_nd');
  assert.strictEqual(mz.liveries, 2);
  assert.strictEqual(mz.fam, 'road');
  assert.strictEqual(g.cars.find(c => c.id === 'mystery_car').brand, 'Autres');
  assert.strictEqual(g.families.reduce((n, f) => n + f.cars, 0), 3);
});

test('showroom : page d\'une voiture, caracteristiques et livrees', async () => {
  const f = JSON.parse((await get('/api/v2/showroom/car?id=ks_mazda_mx5_nd')).body);
  assert.deepStrictEqual(f.liveries.map(l => l.skin).sort(), ['red', 'white']);
  assert.deepStrictEqual(f.specs, [['Puissance', 160, 'ch'], ['Poids', 1058, 'kg']]);
  assert.strictEqual((await get('/api/v2/showroom/car?id=inconnue')).code, 404);
  assert.strictEqual((await get('/api/v2/showroom/car?id=__proto__')).code, 404);
});

test('photos : une voiture ou la selection du showroom seulement', async () => {
  const total = async id => JSON.parse((await get('/api/acrender/batch?packId=' + encodeURIComponent(id))).body).total;
  assert.strictEqual(await total('car:ks_mazda_mx5_nd'), 2);
  assert.strictEqual(await total('sel:brand=BMW'), 1);
  assert.strictEqual(await total('sel:q=mazda+mx'), 2);
  assert.strictEqual(await total('sel:fam=road&year=1996'), 0);
});

test('showroom : F1 d\'une saison appelees par leur ecurie, visionneuses de casque exclues', () => {
  const SHOW = require('../app/lib/categories/showroom');
  const skin = id => ({ id, priority: null });
  const cars = { gp_a: { id: 'gp_a', name: 'Grand Prix 2026 SF-26', brand: 'Grand Prix 2026', cls: 'race', tags: [], year: 2026, skins: { L: skin('L'), H: skin('H') } },
    viewer: { id: 'viewer', name: '1 ACSPRH Helmet Viewer Arai', brand: 'Arai', cls: '', tags: [], year: 2023, skins: { d: skin('d') } } };
  const S = { content: { cars }, juniors: [], playerSkins: [], packs: [{ id: 'p', kind: 'multi', year: 2026, cars: ['gp_a'], teams: [{ name: 'Ferrari', color: '#dc0000', rank: 1, drivers: [{ name: 'Leclerc', number: 16, car: 'gp_a', skin: 'L' }] }] }] };
  const g = SHOW.garage(S);
  assert.deepStrictEqual(g.cars.map(c => [c.id, c.team, c.brand, c.fam, c.rank]), [['gp_a', 'Ferrari', 'Ferrari', 'f1', 1]]);
  assert.deepStrictEqual(SHOW.selection(S, 'sel:fam=f1&year=2026'), ['gp_a']);
  assert.strictEqual(SHOW.selection(S, 'series:F2:x'), null);
  assert.strictEqual(SHOW.fiche(S, '/absent', 'gp_a').liveries[0].driver, 'Leclerc');
});
