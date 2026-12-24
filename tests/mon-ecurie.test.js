'use strict';
// Mon Ecurie : depart en bas, pieces a fabriquer, sponsors, livrees speciales automatiques, passage a l'annee suivante
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const L = p => require(path.join(__dirname, '..', 'app', 'lib', p));
const E = L('ecurie'), G = L('grid'), CI = L('data/circuits'), SEA = L('seasons');

const car = (...ids) => ({ id: 'c', skins: Object.fromEntries(ids.map(([id, driver, number]) => [id, { id, name: id, driver, number, team: 'Porsche' }])) });
const C = car(['88_Gabriel_Roger_Porsche', 'Gabriel Roger', '88'], ['88_Gabriel_Roger_Porsche_Galaxie', 'Gabriel Roger', '88'], ['88_Gabriel_Roger_Porsche_Las_Vegas', 'Gabriel Roger', '88'], ['88_Gabriel_Roger_Porsche_Castellet', 'Gabriel Roger', '88'],
  ['88_Gabriel_Roger_Porsche_Germany', 'Gabriel Roger', '88'], ['08_Samuel_Verel_Porsche', 'Samuel Vérel', '8'], ['08_Samuel_Verel_Porsche_Las_Vegas', 'Samuel Vérel', '8']);
const OWN = Object.keys(C.skins).filter(k => k.startsWith('88'));

test('livrees : normale, speciales et coequipier reconnus', () => {
  const l = E.liveries(C, 'Porsche', OWN);
  assert.strictEqual(l.player.base, '88_Gabriel_Roger_Porsche');
  assert.deepStrictEqual(l.player.specials.map(x => x.circuit).sort(), ['hockenheim', 'lasvegas', 'paulricard']);
  assert.strictEqual(l.mates.length, 1);
  assert.strictEqual(l.mates[0].name, 'Samuel Vérel');
  assert.strictEqual(E.special(l.player, { circuit: 'lasvegas' }), '88_Gabriel_Roger_Porsche_Las_Vegas');
  assert.strictEqual(E.special(l.player, { circuit: 'nurburgring' }), '88_Gabriel_Roger_Porsche_Germany', 'livree de pays : l\'autre circuit du pays');
  assert.strictEqual(E.special(l.player, { circuit: 'cota' }), null, 'Las Vegas ne sort pas a Austin');
});
test('livrees : tous les circuits reconnus existent dans le calendrier du launcher', () => {
  for (const c of Object.keys(SEA.CIRCUIT_TOKENS)) assert.ok(CI.circuit(c), c);
  for (const w of ['Allemagne', 'Japon', 'Bresil', 'Austin', 'Bakou']) assert.ok(CI.circuit(E.circuitOf({ id: 'x_' + w }).circuit), w);
});
test('voiture : meme calcul que les autres ecuries, et chaque niveau fait gagner du temps', () => {
  const PI = { spread: 2.5 };
  for (const r of [80, 85, 90, 100]) assert.ok(Math.abs(G.perfHandicap({ power: r, chassis: r, ref: 100 }, PI).gap - G.handicap(r, PI).gap) < 0.011);
  const mt = { start: 75, ref: 100 };
  for (const k of ['engine', 'aero', 'chassis', 'suspension']) for (let n = 0; n < 4; n++) {
    const a = G.perfHandicap(E.perfOf(mt, { [k]: n }), PI), b = G.perfHandicap(E.perfOf(mt, { [k]: n + 1 }), PI);
    assert.ok(b.gap < a.gap, k + ' ' + n);
  }
  assert.deepStrictEqual(G.perfHandicap(E.perfOf(mt, { engine: 5, aero: 5, chassis: 5, suspension: 5 }), PI), { gap: 0, ballast: 0, restrictor: 0 });
});

// ---- saison entiere par les routes
const PORT = 19300 + Math.floor(Math.random() * 90);
let srv, tmp;
function req(method, p, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* */ } ok({ code: res.statusCode, body: d, json: j }); });
    });
    r.on('error', ko); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const post = async (p, b) => { const r = await req('POST', p, b || {}); assert.strictEqual(r.code, 200, p + ' ' + r.body); return r.json; };
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-ecu-'));
  require('./aide/faux-ac').build(path.join(tmp, 'ac'));
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
// saison 2026 du PC : seul un autre pilote (Da Costa) y a une livree Porsche, Samuel reste propose
test('coequipier habituel : le plus frequent, pas celui de la premiere voiture', () => {
  const E = require('../app/lib/ecurie');
  const car = (id, mate, n) => ({ id, skins: { me: { id: '88_Porsche', team: 'Porsche', driver: 'Gabriel Roger', number: '88' }, m: { id: n + '_Porsche', team: 'Porsche', driver: mate, number: n } } });
  const cars = { x: car('x', 'Antonio Da Costa', '13'), a: car('a', 'Samuel Vérel', '8'), b: car('b', 'Samuel Vérel', '8') };
  for (const c of Object.values(cars)) c.skins = Object.fromEntries(Object.values(c.skins).map(s => [s.id, s]));
  const idea = E.proposal({ content: { cars }, profile: { name: 'Gabriel Roger' }, packs: Object.keys(cars).map((c, i) => ({ id: c, year: 2026 - i, cars: [c], teams: [] })), playerSkins: Object.keys(cars).map(c => ({ car: c, skin: '88_Porsche', team: 'Porsche' })) });
  assert.deepStrictEqual(idea.mate, { name: 'Samuel Vérel', number: '8' });
});

test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('Mon Ecurie Porsche : deux saisons d\'affilee', async () => {
  const idea = (await req('GET', '/api/ecurie/proposition')).json;
  assert.strictEqual(idea.name, 'Porsche');
  assert.deepStrictEqual(idea.mate, { name: 'Samuel Vérel', number: '8' });
  assert.deepStrictEqual(idea.packs.map(p => [p.year, p.ready]), [[2019, true], [2020, true]]);
  const pk = idea.packs[0];
  let s = await post('/api/new/myteam', { packId: pk.id, teamName: 'Porsche', color: '#d5001c', chassisCar: pk.livery.car, liverySkin: pk.livery.skin, customMate: { name: 'Samuel Vérel', number: '8' }, level: 'normal', settings: { format: 'race' } });
  const id = s.id, url = '/api/save/' + id;
  assert.strictEqual(s.ecurie.teams[s.ecurie.teams.length - 1].mine, true, 'on part dernier');
  assert.ok(s.myteam.snap === undefined, 'la copie de depart reste sur le disque');
  const at = c => s.ecurie.liveries.find(l => l.circuit === c);
  assert.strictEqual(at('suzuka').skin, '88_Gabriel_Roger_Porsche_Suzuka');
  assert.strictEqual(at('spa').special, false);
  // choix a la main, puis retour a l'automatique
  s = await post(url + '/ecurie/livree', { circuit: 'spa', skin: '88_Gabriel_Roger_Porsche_Suzuka' });
  assert.ok(at('spa').manual);
  s = await post(url + '/ecurie/livree', { circuit: 'spa', skin: null });
  assert.strictEqual(at('spa').manual, false);
  // pieces : deux projets a la fois, montes apres la course
  await post(url + '/ecurie/sponsor', { id: 'points' });
  await post(url + '/ecurie/piece', { id: 'engine' });
  assert.strictEqual((await req('POST', url + '/ecurie/piece', { id: 'engine' })).code >= 400, true, 'deja en fabrication');
  s = await post(url + '/ecurie/piece', { id: 'aero' });
  assert.strictEqual((await req('POST', url + '/ecurie/piece', { id: 'chassis' })).code >= 400, true, 'usine occupee');
  assert.strictEqual(s.ecurie.areas[0].level, 0);
  // livrees reellement envoyees au jeu a chaque manche
  const seen = {};
  while (!s.seasonOver) {
    const circuit = s.season.calendar[s.next.roundIdx].circuit;
    const ev = (await post(url + '/launch')).event;
    const me = ev.entries.find(e => e.isPlayer), mate = ev.entries.find(e => e.teamId === 'myteam' && !e.isPlayer);
    seen[circuit] = [me.skin, mate.skin, mate.name];
    assert.ok(me.ballast + me.restrictor > 0);
    s = await post(url + '/event/apply', { mode: 'simulate' });
  }
  assert.deepStrictEqual(seen.suzuka, ['88_Gabriel_Roger_Porsche_Suzuka', '08_Samuel_Verel_Porsche_Suzuka', 'Samuel Vérel']);
  assert.deepStrictEqual(seen.spa.slice(0, 2), ['88_Gabriel_Roger_Porsche', '08_Samuel_Verel_Porsche']);
  assert.strictEqual(seen.hockenheim[0], '88_Gabriel_Roger_Porsche_Germany');
  assert.ok(s.ecurie.areas[0].level >= 1 && s.ecurie.areas[1].level >= 1, 'pieces montees');
  assert.strictEqual((await req('POST', url + '/ecurie/sponsor', { id: 'safe' })).code >= 400, true, 'sponsor signe pour la saison');
  assert.ok(s.history[0].prize.total > 0 && s.history[0].objective);
  // annee suivante : nouvelle voiture, un niveau perdu (deux des le 4e), argent plafonne, coequipier garde
  await post(url + '/ecurie/installation', { id: 'factory' });
  s = (await req('GET', url)).json;
  const before = { eng: s.ecurie.areas[0].level, budget: s.ecurie.budget };
  const next = s.nextPacks.find(p => p.year === 2020);
  s = await post(url + '/next-season', { packId: next.id, format: 100 });
  assert.strictEqual(s.season.year, 2020);
  assert.strictEqual(s.ecurie.car, 'rss_formula_hybrid_2020');
  assert.strictEqual(s.ecurie.areas[0].level, before.eng - (before.eng >= 4 ? 2 : 1));
  const kept = Math.min(30, before.budget); // plafond budgetaire
  assert.strictEqual(s.ecurie.budget, kept);
  assert.strictEqual(s.ecurie.buildings[0].level, 1);
  assert.strictEqual(s.ecurie.mate.name, 'Samuel Vérel');
  assert.ok(s.ecurie.liveries.length && s.archives.length === 1);
  if (at('nurburgring')) assert.strictEqual(at('nurburgring').skin, '88_Gabriel_Roger_Porsche_Germany');
  // recommencer la saison : argent et niveaux du debut de saison
  await post(url + '/ecurie/piece', { id: 'chassis' });
  s = await post(url + '/restart');
  assert.strictEqual(s.ecurie.budget, kept);
  assert.strictEqual(s.ecurie.projects.length, 0);
});

test('ancienne partie Mon Ecurie : convertie sans rien perdre', () => {
  const save = { type: 'myteam', myteam: { name: 'X', budget: 17, startBallast: 30, startRestrictor: 4, rd: { engine: 4, chassis: 8, reliability: 2, driver: 6 }, mateBase: 80, log: [{ round: 1, gp: 'GP', earned: 3 }] },
    season: { cfg: { seats: { myteam: [null, 'bob'] }, ratings: {}, extraTeams: [{ id: 'myteam', rating: 86, handicap: { ballast: 30, restrictor: 4 } }] } } };
  assert.ok(E.ensure(save));
  assert.deepStrictEqual(save.myteam.rd, { engine: 3, aero: 5, chassis: 5, suspension: 5, reliability: 2, driver: 5 });
  assert.strictEqual(save.myteam.budget, 17);
  assert.ok(save.season.cfg.extraTeams[0].perf && !save.season.cfg.extraTeams[0].handicap);
  assert.strictEqual(E.ensure(save), false);
});
