'use strict';
// Mode Endurance : reconnaissance des classes, plateau, points, et parcours complet par les routes /api/v2
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const ENDU = require(path.join(__dirname, '..', 'app', 'lib', 'categories', 'endurance'));

const car = (id, name, cls, tags) => ({ id, name, cls: cls || 'race', tags: tags || [], skins: { a: { id: 'a', driver: 'Jean Dupont', team: 'Equipe A', number: '7' }, b: { id: 'b', team: 'Equipe B', number: '8' } } });
const CONTENT = { cars: {
  porsche_963: car('porsche_963', 'Porsche 963', 'race', ['lmdh']),
  oreca_07: car('oreca_07', 'Oreca 07 Gibson', 'LMP2'),
  ligier_p320: car('ligier_p320', 'Ligier JS P320', 'race', ['lmp3']),
  ferrari_296_gt3: car('ferrari_296_gt3', 'Ferrari 296 GT3', 'GT3'),
  rss_formula_hybrid: car('rss_formula_hybrid', 'Formula Hybrid 2022', 'race', ['formula', 'f1']),
  mx5: car('mx5', 'Mazda MX-5', 'street'),
}, tracks: {} };

test('classes reconnues, monoplaces et voitures de route ignorees', () => {
  assert.strictEqual(ENDU.classOf(CONTENT.cars.porsche_963), 'HYPERCAR');
  assert.strictEqual(ENDU.classOf(CONTENT.cars.oreca_07), 'LMP2');
  assert.strictEqual(ENDU.classOf(CONTENT.cars.ligier_p320), 'LMP3');
  assert.strictEqual(ENDU.classOf(CONTENT.cars.ferrari_296_gt3), 'GT3');
  assert.strictEqual(ENDU.classOf(CONTENT.cars.rss_formula_hybrid), null);
  assert.strictEqual(ENDU.classOf(CONTENT.cars.mx5), null);
  // supercars de route / de piste et voitures de securite (vu sur un vrai contenu) : jamais en Hypercar
  for (const [n, cls, tags] of [['Ferrari LaFerrari', 'Hypercar', ['hypercar']], ['Ferrari FXX K', 'race', ['hypercar']], ['Ferrari 599XX Evo', 'race', []], ['Pagani Huayra BC', 'street', ['hypercar']],
    ['Pagani Zonda R', 'race', ['hypercar']], ['Lamborghini Aventador SVJ', 'Hypercar', []], ['Lamborghini Sesto Elemento', 'race', ['hypercar']], ['McLaren P1', 'Hypercar', ['hypercar']],
    ['Porsche 918 Spyder', 'Hypercar', ['hypercar']], ['Aston Martin Vantage Safety Car 2021', 'race', ['gt3', 'safety car']], ['Porsche 911 GT3 RS', 'street', ['gt3']]]) {
    assert.strictEqual(ENDU.classOf({ id: n.toLowerCase().replace(/ /g, '_'), name: n, cls, tags }), null, n);
  }
  assert.strictEqual(ENDU.classOf({ id: 'ferrari_499p', name: 'Ferrari 499P', cls: 'race', tags: ['hypercar', 'wec'] }), 'HYPERCAR');
  assert.strictEqual(ENDU.classOf({ id: 'toyota_gr010', name: 'Toyota GR010 Hybrid', cls: 'Hypercar', tags: ['hypercar'] }), 'HYPERCAR');
  assert.strictEqual(ENDU.classOf({ id: 'x_proto', name: 'Mystery LMH', cls: 'race', tags: [] }), 'HYPERCAR');
});

test('plateau multi-classes : joueur en CAR_0, nombre demande par classe', () => {
  const r = ENDU.buildRoster({ content: CONTENT, counts: { HYPERCAR: 3, GT3: 4 }, player: { cls: 'LMP2', car: 'oreca_07', skin: 'a' }, profile: { name: 'Test Pilote', number: 12 }, seed: 'x' });
  assert.ok(r[0].isPlayer);
  assert.strictEqual(r[0].cls, 'LMP2');
  assert.strictEqual(r.filter(e => e.cls === 'HYPERCAR').length, 3);
  assert.strictEqual(r.filter(e => e.cls === 'GT3').length, 4);
  assert.strictEqual(new Set(r.map(e => e.name)).size, r.length, 'noms uniques');
});

test('points par classe, courses longues', () => {
  assert.strictEqual(ENDU.pointsFor(0, 6), 25);
  assert.strictEqual(ENDU.pointsFor(0, 24), 50);
  const roster = [{ id: 'player', cls: 'GT3', isPlayer: true }, { id: 'h1', cls: 'HYPERCAR' }, { id: 'g1', cls: 'GT3' }];
  const rows = [{ car: 1, pos: 1, laps: 100 }, { car: 2, pos: 2, laps: 90 }, { car: 0, pos: 3, laps: 89 }];
  const c = ENDU.classify(roster, rows, 6);
  assert.strictEqual(c[0].posClass, 1); assert.strictEqual(c[1].posClass, 1); assert.strictEqual(c[2].posClass, 2);
  const st = ENDU.standings([{ results: { race: c } }]);
  assert.strictEqual(st.GT3[0].id, 'g1'); assert.strictEqual(st.GT3[1].points, 18);
});

test('acceleration du temps', () => {
  const t = ENDU.timing({ realMinutes: 60, raceHours: 24 });
  assert.strictEqual(t.timeMult, 24);
});

// ---- parcours complet par les routes (AC factice)
const PORT = 19000 + Math.floor(Math.random() * 90);
let srv, tmp;
function req(method, p, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* */ } ok({ code: res.statusCode, body: d, json: j }); });
    });
    r.on('error', ko); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function writeCar(acRoot, c) {
  const d = path.join(acRoot, 'content', 'cars', c.id);
  fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name: c.name, class: c.cls, tags: c.tags, year: 2024, brand: 'X' }));
  for (const s of Object.values(c.skins)) { fs.mkdirSync(path.join(d, 'skins', s.id), { recursive: true }); fs.writeFileSync(path.join(d, 'skins', s.id, 'ui_skin.json'), JSON.stringify({ drivername: s.driver || '', team: s.team, number: s.number })); }
}
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-endu-'));
  const ac = path.join(tmp, 'ac');
  fs.mkdirSync(path.join(ac, 'content', 'tracks', 'spa', 'ui'), { recursive: true });
  fs.mkdirSync(path.join(ac, 'content', 'tracks', 'spa', 'ai'), { recursive: true });
  fs.writeFileSync(path.join(ac, 'content', 'tracks', 'spa', 'ui', 'ui_track.json'), JSON.stringify({ name: 'Spa', length: '7004', pitboxes: 60, country: 'Belgium' }));
  fs.writeFileSync(path.join(ac, 'content', 'tracks', 'spa', 'ai', 'fast_lane.ai'), 'x');
  for (const c of Object.values(CONTENT.cars)) writeCar(ac, c);
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: ac, F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('routes v2 : accueil, bibliotheque, endurance de bout en bout', async () => {
  const home = await req('GET', '/api/v2/home');
  assert.strictEqual(home.code, 200);
  const endu = home.json.categories.find(c => c.id === 'endurance');
  assert.ok(endu.available);
  const lib = await req('GET', '/api/v2/library');
  assert.strictEqual(lib.json.cars.endurance.length + lib.json.cars.gt.length, 4);
  assert.ok(lib.json.cars.gt.every(c => c.enduClass === 'GT3'), 'les GT3 sont rangées en GT');
  const ec = await req('GET', '/api/v2/endurance/content');
  assert.ok(ec.json.calendar.find(e => e.event === 'spa').installed, 'Spa reconnu');
  const created = await req('POST', '/api/v2/endurance/new', { type: 'championship', counts: { HYPERCAR: 2, LMP2: 2, GT3: 3 }, player: { cls: 'GT3', car: 'ferrari_296_gt3' }, realMinutes: 30, raceHours: 6 });
  assert.strictEqual(created.code, 200, created.body);
  const id = created.json.id;
  assert.strictEqual(created.json.calendar.length, 1); // seul Spa est installe
  // presentation d'avant-course : ordre par categorie, un fabricant par categorie, partie inchangee
  assert.deepStrictEqual((await req('GET', '/api/v2/endurance/save/' + id + '/presentation')).json.p, { plusTard: true }, 'qualifs d\'abord : la presentation attend la course');
  const pr = (await req('GET', '/api/v2/endurance/save/' + id + '/presentation?ordre=0')).json.p;
  assert.strictEqual(pr.marque.a, 'Endurance'); assert.strictEqual(pr.grille.length, created.json.roster.length); assert.strictEqual(pr.grille[0].cls, 'Hypercar'); assert.ok(pr.grille.some(x => x.me));
  assert.strictEqual(pr.pneus.find(x => x.nom === 'Hypercar').marque, 'Michelin'); assert.strictEqual(pr.voix.lignes.length, pr.lignes.length);
  assert.deepStrictEqual((await req('GET', '/api/v2/endurance/save/' + id)).json.roster, created.json.roster);
  const launched = await req('POST', '/api/v2/endurance/save/' + id + '/launch', {});
  assert.strictEqual(launched.code, 200, launched.body);
  const ini = fs.readFileSync(launched.json.event.iniFile, 'utf8');
  assert.match(ini, /\[CAR_0\][\s\S]*MODEL=ferrari_296_gt3/);
  assert.match(ini, /DURATION_MINUTES=30/);
  assert.match(ini, /TIME_MULT=12\.0/);
  // depart lance et changement de pilote : proposes d'office, transmis a l'appli en jeu
  assert.strictEqual(created.json.cfg.rules.depart, 'lance'); assert.strictEqual(created.json.cfg.rules.relais, 'nom');
  const DC = o => require('../app/lib/categories/endurance').rulesIni(o, { id: 'x', roster: [{ name: 'Alex Test', nat: 'FRA', isPlayer: true }, { name: 'Sam V', mate: true }] });
  assert.deepStrictEqual(DC({ depart: 'lance', relais: 'reel' }).rolling, true); assert.strictEqual(DC({ depart: 'lance', relais: 'reel' }).relay, 2);
  assert.ok(DC({ relais: 'nom' }).copilot && DC({ relais: 'nom' }).copilot !== 'Sam V', 'Sam roule deja dans l\'autre voiture');
  assert.deepStrictEqual([DC({}).rolling, DC({}).relay], [false, 0], 'une partie deja commencee ne change pas');
  // resultat ecrit par « AC »
  fs.mkdirSync(path.join(tmp, 'docs', 'out'), { recursive: true });
  const n = launched.json.save.roster.length;
  const laps = []; for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) laps.push({ car: i, time: 120000 + i * 500, cuts: 0 });
  fs.writeFileSync(path.join(tmp, 'docs', 'out', 'race_out.json'), JSON.stringify({ players: new Array(n).fill({}), sessions: [{ type: 3, lapsCount: 0, raceResult: Array.from({ length: n }, (_, i) => i), laps }] }));
  const st = await req('GET', '/api/v2/endurance/save/' + id + '/event');
  assert.strictEqual(st.json.status, 'finished');
  const applied = await req('POST', '/api/v2/endurance/save/' + id + '/apply', {});
  assert.strictEqual(applied.code, 200, applied.body);
  assert.ok(applied.json.standings.GT3.length >= 3);
  const me = applied.json.standings.GT3.find(r => r.isPlayer);
  assert.strictEqual(me.points, 25, 'joueur 1er de sa classe');
  const stats = await req('GET', '/api/v2/stats');
  assert.strictEqual(stats.json.endurance.wins, 1);
  // championnat GT : GT3 seules, calendrier GT (24 h de Spa)
  assert.ok(ec.json.gtCalendar.find(e => e.event === 'spa').installed);
  const gt = await req('POST', '/api/v2/endurance/new', { type: 'championship', series: 'gt', weather: 'rain', counts: { HYPERCAR: 4, GT3: 3 }, player: { cls: 'GT3', car: 'ferrari_296_gt3' } });
  assert.strictEqual(gt.code, 200, gt.body);
  assert.strictEqual(gt.json.category, 'gt');
  assert.ok(gt.json.roster.every(e => e.cls === 'GT3'), 'pas de prototype en GT');
  assert.strictEqual(gt.json.calendar[0].name, '24 Heures de Spa');
  // volant : le profil GT3 est pose au lancement, et retire si on annule
  const ctl = path.join(tmp, 'docs', 'cfg', 'controls.ini'), avant = '[HEADER]\r\nINPUT_METHOD=WHEEL\r\n[STEER]\r\nFF_GAIN=0.80\r\n';
  fs.writeFileSync(ctl, avant);
  // graphismes : il pleut, donc plus leger le temps de la partie
  const vid = path.join(tmp, 'docs', 'cfg', 'video.ini'), video = '[VIDEO]\r\nSHADOW_MAP_SIZE=2048\r\n[CUBEMAP]\r\nFACES_PER_FRAME=3\r\n';
  fs.writeFileSync(vid, video);
  assert.strictEqual((await req('POST', '/api/graphismes', { pluie: -1 })).json.lignes.length, 2);
  const vol = await req('POST', '/api/volant', { cat: 'GT3', ffb: { force: 110 } });
  assert.deepStrictEqual(vol.json.categories.find(c => c.id === 'GT3').ffb, { force: 110 }, vol.body);
  assert.strictEqual((await req('POST', '/api/v2/endurance/save/' + gt.json.id + '/launch', {})).code, 200);
  assert.match(fs.readFileSync(ctl, 'utf8'), /FF_GAIN=0\.88/);
  assert.strictEqual(fs.readFileSync(vid, 'utf8'), video.replace('2048', '1024').replace('=3', '=2'));
  assert.strictEqual((await req('POST', '/api/v2/endurance/save/' + gt.json.id + '/cancel', {})).code, 200);
  assert.strictEqual(fs.readFileSync(ctl, 'utf8'), avant);
  assert.strictEqual(fs.readFileSync(vid, 'utf8'), video);
  const gts = await req('GET', '/api/v2/endurance/saves?cat=gt');
  assert.deepStrictEqual(gts.json.map(x => x.id), [gt.json.id]);
  const pad = await req('GET', '/api/v2/paddock?cat=gt');
  assert.strictEqual(pad.json.save.id, gt.json.id);
  const pad2 = await req('GET', '/api/v2/paddock?cat=f2');
  assert.strictEqual(pad2.json.save, null);
  const ui = await req('GET', '/js/ecrans/accueil.js');
  assert.strictEqual(ui.code, 200);
  // showroom : les GT3 sont dans la famille GT, les Hypercar dans la famille Endurance
  const sp = (await req('GET', '/api/v2/showroom')).json;
  assert.ok(sp.cars.some(c => c.group === 'GT3') && sp.cars.filter(c => c.group === 'GT3').every(c => c.fam === 'gt'));
  assert.ok(sp.cars.some(c => c.group === 'HYPERCAR') && sp.cars.filter(c => c.group === 'HYPERCAR').every(c => c.fam === 'endu'));
  for (const f of ['/js/socle/page.js', '/js/routeur.js', '/js/ecrans/showroom.js', '/css/showroom.css']) assert.strictEqual((await req('GET', f)).code, 200);
  // fonds : liste par categorie, fichiers perso proteges (pas de sortie du dossier)
  const fd = await req('GET', '/api/v2/fonds?cat=f1');
  assert.ok(Array.isArray(fd.json.items));
  assert.deepStrictEqual((await req('GET', '/api/v2/fonds?cat=..')).json.items, []);
  assert.strictEqual((await req('GET', '/fonds-perso/f1/..%2F..%2Fsettings.json')).code, 404);
});
