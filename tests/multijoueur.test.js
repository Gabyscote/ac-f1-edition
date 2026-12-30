'use strict';
// Multijoueur : grille a la carte, archives partagees, places du serveur et entree avec une voiture choisie
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process');
process.env.F1E_NO_LAUNCH = '1';
const Multi = require('../app/lib/multi');
const Salon = require('../app/lib/salon');
const Steam = require('../app/lib/steam');
const U = require('../app/lib/util');

const skins = (...ids) => Object.fromEntries(ids.map(id => [id, { id, number: '' }]));
const content = {
  cars: { f1_2014: { id: 'f1_2014', name: 'F1 2014', skins: Object.assign(skins('a', 'b', 'c'), { zz_f1e_x: { id: 'zz_f1e_x', generated: true } }) }, gt3: { id: 'gt3', name: 'GT3', skins: skins('g') } },
  tracks: { spa: { id: 'spa', layouts: { gp: { layout: 'gp', name: 'Spa GP', pitboxes: 6 }, court: { layout: 'court', name: 'Spa court', pitboxes: 0 } } } },
};
function jeu() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-mp-')), ac = path.join(root, 'ac');
  for (const c of Object.values(content.cars)) for (const s of Object.keys(c.skins)) { const d = path.join(ac, 'content', 'cars', c.id, 'skins', s); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'livery.dds'), s); fs.writeFileSync(path.join(ac, 'content', 'cars', c.id, 'data.acd'), 'x'); fs.writeFileSync(path.join(ac, 'content', 'cars', c.id, c.id + '.kn5'), 'modele'); }
  fs.mkdirSync(path.join(ac, 'content', 'tracks', 'spa'), { recursive: true }); fs.writeFileSync(path.join(ac, 'content', 'tracks', 'spa', 'spa.kn5'), 'x');
  return { root, ac, mp: Multi({ data: path.join(root, 'data'), acRoot: () => ac, content: () => content, packs: () => [] }) };
}

test('grille a la carte : autant de voitures que de stands, livrees differentes', () => {
  const { mp } = jeu(), g = (list, layout) => mp.pickGrid({ grille: list, track: 'spa', layout: layout || 'gp' });
  const e = g([{ car: 'f1_2014', n: 2 }, { car: 'gt3', n: 4 }]);
  assert.deepStrictEqual(e.map(x => x.model), ['f1_2014', 'f1_2014', 'gt3', 'gt3', 'gt3', 'gt3']);
  assert.notStrictEqual(e[0].skin, e[1].skin);
  assert.ok(g([{ car: 'f1_2014', n: 6 }]).every(x => x.skin !== 'zz_f1e_x'), 'pas de livree fabriquee par le launcher');
  assert.throws(() => g([{ car: 'f1_2014', n: 7 }]), /6 au plus/);
  assert.strictEqual(g([{ car: 'gt3', n: 24 }], 'court').length, 24, 'stands inconnus');
  assert.throws(() => g([{ car: 'gt3', n: 1e9 }], 'court'), /24 au plus/);
  assert.throws(() => g([]), /au moins une/);
  assert.throws(() => g([{ car: 'absente', n: 1 }]), /introuvable/);
  assert.throws(() => mp.pickGrid({ grille: [{ car: 'gt3', n: 1 }], track: 'absent' }), /circuit/);
});

test('le serveur a la carte reste ouvert entre deux courses, le duel garde ses reglages', () => {
  const { mp } = jeu(), o = { grille: [{ car: 'f1_2014', n: 2 }, { car: 'gt3', n: 3 }], track: 'spa', layout: 'gp' }, e = mp.pickGrid(o);
  let dir = mp.writePreset(o, e, 'spa', 'gp', '');
  const ini = () => U.readIni(path.join(dir, 'server_cfg.ini')).SERVER;
  assert.match(fs.readFileSync(path.join(dir, 'server_cfg.ini'), 'utf8'), /^CARS=f1_2014;gt3\r$/m);
  assert.deepStrictEqual([ini().MAX_CLIENTS, ini().LOOP_MODE, ini().PICKUP_MODE_ENABLED], ['5', '1', '1']);
  assert.strictEqual(Object.keys(U.readIni(path.join(dir, 'entry_list.ini'))).length, 5);
  dir = mp.writePreset({}, e.slice(0, 2), 'spa', 'gp', '');
  assert.strictEqual(ini().LOOP_MODE, '0');
});

test('archives : voiture sans ses livrees, gardees si rien n\'a change, anciennes retirees', { skip: process.platform === 'win32' }, async () => {
  const { mp, ac } = jeu(), dir = path.join(ac, 'server', 'presets', 'F1E_MULTI'), cm = path.join(dir, 'cm_content');
  fs.mkdirSync(cm, { recursive: true });
  const e = [{ model: 'f1_2014', skin: 'a' }, { model: 'f1_2014', skin: 'a' }, { model: 'gt3', skin: 'g' }];
  const s = await mp.prepareContent(dir, e, 'spa');
  assert.strictEqual(s.cars, 2); assert.ok(s.bytes > 0);
  const list = z => cp.execFileSync('unzip', ['-Z1', path.join(cm, z)], { encoding: 'utf8' }).trim().split('\n').filter(f => !f.endsWith('/')).sort();
  assert.deepStrictEqual(list('car_f1_2014.zip'), ['content/cars/f1_2014/data.acd', 'content/cars/f1_2014/f1_2014.kn5']);
  assert.deepStrictEqual(list('skin_f1_2014_a.zip'), ['content/cars/f1_2014/skins/a/livery.dds']);
  const t = f => fs.statSync(path.join(cm, f)).ino + '/' + fs.statSync(path.join(cm, f)).mtimeMs, avant = t('car_f1_2014.zip');
  await mp.prepareContent(dir, e.slice(0, 1), 'spa');
  assert.strictEqual(t('car_f1_2014.zip'), avant, 'archive reprise');
  assert.ok(!fs.existsSync(path.join(cm, 'car_gt3.zip')), 'voiture retiree de la grille');
  fs.writeFileSync(path.join(ac, 'content', 'cars', 'f1_2014', 'data.acd'), 'nouvelle version');
  await mp.prepareContent(dir, e.slice(0, 1), 'spa');
  assert.notStrictEqual(t('car_f1_2014.zip'), avant, 'mod mis a jour : archive refaite');
});

const details = { name: 'AC Paddock', cars: ['f1_2014', 'gt3', 'mod_absent'], track: 'spa-gp', trackBase: 'spa', port: 9600, tport: 9600, cport: 8081, features: ['EMOJI', 'CLIENT_MESSAGES'], players: { Cars: [
  { Model: 'f1_2014', Skin: 'a', DriverName: 'Ami', IsConnected: true }, { Model: 'f1_2014', Skin: 'b', DriverName: '', IsConnected: false },
  { Model: 'gt3', Skin: 'g', DriverName: 'Autre', IsConnected: true }, { Model: 'mod_absent', Skin: 'm', IsConnected: false }] } };

test('places : libres et prises par modele, circuit et voitures absents signales', () => {
  const p = Salon.places(details, content), by = id => p.cars.find(c => c.car === id);
  assert.deepStrictEqual([p.track, p.layout, p.trackName, p.trackInstalled, p.total, p.connected], ['spa', 'gp', 'Spa GP', true, 4, 2]);
  assert.deepStrictEqual(by('f1_2014'), { car: 'f1_2014', name: 'F1 2014', installed: true, n: 2, free: 1, skins: ['b', 'a'], drivers: ['Ami'] });
  assert.strictEqual(by('gt3').free, 0);
  assert.strictEqual(by('mod_absent').installed, false);
  assert.strictEqual(Salon.places({ cars: [], track: 'monza' }, content).trackInstalled, false);
  // serveur avec IA (AssettoServer) : le circuit porte la version de CSP demandee
  const a = Salon.places({ cars: [], track: 'csp/2651/../spa-gp', trackBase: 'csp/2651/../spa' }, content);
  assert.deepStrictEqual([a.track, a.layout, a.trackInstalled], ['spa', 'gp', true]);
});

test('entrer avec une voiture : race.ini en ligne, options gardees, refus clairs', async () => {
  const docs = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-docs-')); fs.mkdirSync(path.join(docs, 'cfg'));
  fs.writeFileSync(path.join(docs, 'cfg', 'race.ini'), '[OPTIONS]\r\nUSE_MPH=1\r\n[RACE]\r\nCARS=20\r\n[CAR_7]\r\nMODEL=x\r\n[SESSION_0]\r\nTYPE=3\r\n');
  const srv = http.createServer((q, r) => r.end(JSON.stringify(details))); await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const port = srv.address().port;
  let avant = '';
  const entrer = car => Salon.entrer({ code: { ip: '127.0.0.1', port, pw: 'secret' }, car, content, profile: { name: 'Gaby', nat: 'FRA' }, acRoot: docs, docsAc: docs, avant: c => { avant = c; } });
  const r = await entrer('f1_2014'), f = path.join(docs, 'essai.ini'); fs.writeFileSync(f, r.ini, 'latin1');
  const i = U.readIni(f);
  assert.strictEqual(avant, 'f1_2014');
  assert.deepStrictEqual([i.REMOTE.ACTIVE, i.REMOTE.SERVER_IP, i.REMOTE.SERVER_PORT, i.REMOTE.REQUESTED_CAR, i.REMOTE.PASSWORD], ['1', '127.0.0.1', '9600', 'f1_2014', 'secret']);
  assert.strictEqual(i.REMOTE.__FEATURES, 'EMOJI,CLIENT_MESSAGES'); // sans elles, AssettoServer refuse l'entree
  assert.deepStrictEqual([i.RACE.TRACK, i.RACE.CONFIG_TRACK, i.RACE.CARS, i.CAR_0.SKIN, i.CAR_0.DRIVER_NAME], ['spa', 'gp', '1', 'b', 'Gaby']);
  assert.strictEqual(i.OPTIONS.USE_MPH, '1'); assert.ok(!i.CAR_7 && !i.SESSION_0);
  Salon.fermer(f); assert.deepStrictEqual([U.readIni(f).REMOTE.ACTIVE, U.readIni(f).REMOTE.PASSWORD], ['0', '']);
  await assert.rejects(entrer('gt3'), /Plus de place/);
  await assert.rejects(entrer('mod_absent'), /Content Manager/);
  srv.close(); srv.closeAllConnections();
  await assert.rejects(entrer('f1_2014'), /ne répond pas/);
});

test('identifiant Steam du compte connecte', () => {
  assert.strictEqual(Steam.guidOf('    ActiveUser    REG_DWORD    0x1'), '76561197960265729');
  assert.strictEqual(Steam.guidOf('    ActiveUser    REG_DWORD    0x0'), '');
});
