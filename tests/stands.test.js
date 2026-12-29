'use strict';
// Circuit avec moins de stands que de voitures : des adversaires restent a l'ecart, jamais le joueur ni son coequipier
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const GRID = require('../app/lib/grid');
const Modes = require('../app/lib/modes');

const PITS = 8, PORT = 19500 + Math.floor(Math.random() * 90);
let srv, tmp;
async function call(method, p, body) {
  const r = await new Promise((ok, ko) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok({ code: res.statusCode, body: d }));
    });
    q.on('error', ko); if (body) q.write(JSON.stringify(body)); q.end();
  });
  assert.strictEqual(r.code, 200, p + ' ' + r.body);
  return JSON.parse(r.body);
}
const get = p => call('GET', p), post = (p, b) => call('POST', p, b || {});
const iniCars = () => { // les voitures vraiment ecrites pour le jeu, d'apres le dernier fichier de course
  const dir = path.join(tmp, 'data', 'courses'), last = fs.readdirSync(dir).filter(f => f.endsWith('.ini')).map(f => path.join(dir, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  return fs.readFileSync(last, 'utf8').match(/^DRIVER_NAME=.*$/gm).map(l => l.slice(12).trim());
};
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-stands-'));
  const F = require('./aide/faux-ac'), ac = path.join(tmp, 'ac');
  F.build(ac); F.buildOthers(ac);
  for (const f of fs.readdirSync(path.join(ac, 'content', 'tracks'), { recursive: true })) {
    if (path.basename(f) !== 'ui_track.json') continue;
    const file = path.join(ac, 'content', 'tracks', f);
    fs.writeFileSync(file, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), { pitboxes: String(PITS) })));
  }
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: ac, F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { if (!(await get('/api/v2/home')).scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('Mon Ecurie en F1, puis les championnats a cote : Samuel court toujours', async () => {
  const p = (await get('/api/ecurie/proposition')).packs[0];
  const s = await post('/api/new/myteam', { packId: p.id, teamName: 'Porsche', color: '#d5001c', chassisCar: p.livery.car, liverySkin: p.livery.skin, customMate: { name: 'Samuel Vérel', number: '8' }, level: 'normal', format: 100, settings: { format: 'race' } });
  const i = await post('/api/v2/a-cote/' + s.id, { cats: ['gt', 'endurance', 'sf', 'fe'].map(cat => ({ cat })) });
  assert.ok(i.sides.length >= 3);
  for (const x of [{ id: s.id, category: 'f1' }].concat(i.sides)) {
    if (x.engine === 'endu') {
      await post('/api/v2/endurance/save/' + x.id + '/launch');
    } else {
      const ev = (await post('/api/save/' + x.id + '/launch')).event;
      assert.strictEqual(ev.entries.length, PITS, x.category); assert.ok(ev.entries[0].isPlayer);
      assert.ok(ev.dropped.length && !ev.dropped.includes('Samuel Vérel'));
    }
    const cars = iniCars();
    assert.strictEqual(cars.length, PITS, x.category + ' : une voiture par stand');
    assert.ok(cars.includes('Samuel Vérel'), x.category + ' : ' + cars);
    await post(x.engine === 'endu' ? '/api/v2/endurance/save/' + x.id + '/cancel' : '/api/save/' + x.id + '/event/cancel');
  }
});

test('course rapide avec ta livree : Samuel, simple adversaire, garde aussi sa place', async () => {
  const st = await get('/api/state');
  let vus = 0;
  for (const v of st.juniors.flatMap(j => j.variants).filter(x => fs.existsSync(path.join(tmp, 'ac', 'content', 'cars', x.car, 'skins', '88_Gabriel_Roger_Porsche')))) {
    const s = await post('/api/new/quick', { packId: v.id, livery: '88_Gabriel_Roger_Porsche', color: '#d5001c', event: 'suzuka', settings: { format: 'race' } });
    const r = await post('/api/save/' + s.id + '/launch');
    if (!r.event.dropped.length) continue;
    vus++;
    assert.strictEqual(r.event.entries.length, PITS, v.id);
    assert.ok(!r.event.dropped.includes('Samuel Vérel'), v.id + ' retires : ' + r.event.dropped);
    assert.ok(iniCars().includes('Samuel Vérel'), v.id);
  }
  assert.ok(vus, 'au moins un championnat avec trop de voitures');
});

test('plusieurs classes : la plus fournie laisse sa place, l\'ordre ne change pas', () => {
  const e = 'HHGGGGG'.split('').map((cls, i) => ({ cls, i, isPlayer: i === 0, mate: i === 6 }));
  const out = GRID.fitBoxes(e, 4, x => x.isPlayer || x.mate, x => x.cls);
  assert.deepStrictEqual(e.map(x => x.i), [0, 1, 2, 6]);
  assert.deepStrictEqual(out.map(x => x.i), [3, 4, 5]);
  assert.strictEqual(GRID.fitBoxes(e, 1, x => x.isPlayer || x.mate).length, 2, 'le joueur et son coequipier restent toujours');
});

test('une equipe ecrite « Docomo » et « docomo » : pas deux fois le meme pilote', () => {
  const d = (id, team) => ({ id, name: id, team, car: 'c', skin: id, number: '1', rating: 80 });
  const ctx = { juniors: [{ level: 'SF', title: 'Supreme', car: 'c', carName: 'C', drivers: [d('makino', 'Docomo'), d('yamamoto', 'docomo'), d('a', 'Docomo'), d('b', 'docomo'), d('e', 'docomo'), d('f', 'Autre')] }] };
  const pack = Modes.juniorPack(ctx, 'SF', 2025);
  assert.strictEqual(new Set(pack.teams.map(t => t.id)).size, pack.teams.length);
  const g = GRID.build({ pack, cfg: { player: {} }, profile: { name: 'X Y' }, seed: 't' });
  assert.deepStrictEqual(g.entries.map(e => e.name).sort(), ['a', 'b', 'e', 'f', 'makino', 'yamamoto']);
});
