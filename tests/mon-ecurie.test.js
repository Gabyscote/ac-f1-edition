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
const E = L('ecurie'), G = L('grid'), CI = L('donnees/circuits'), SEA = L('seasons');

const car = (...ids) => ({ id: 'c', skins: Object.fromEntries(ids.map(([id, driver, number]) => [id, { id, name: id, driver, number, team: 'Porsche' }])) });
const C = car(['88_Alex_Martin_Porsche', 'Alex Martin', '88'], ['88_Alex_Martin_Porsche_Galaxie', 'Alex Martin', '88'], ['88_Alex_Martin_Porsche_Las_Vegas', 'Alex Martin', '88'], ['88_Alex_Martin_Porsche_Castellet', 'Alex Martin', '88'],
  ['88_Alex_Martin_Porsche_Germany', 'Alex Martin', '88'], ['08_Hugo_Durand_Porsche', 'Hugo Durand', '8'], ['08_Hugo_Durand_Porsche_Las_Vegas', 'Hugo Durand', '8']);
const OWN = Object.keys(C.skins).filter(k => k.startsWith('88'));

test('livrees : normale, speciales et coequipier reconnus', () => {
  const l = E.liveries(C, 'Porsche', OWN);
  assert.strictEqual(l.player.base, '88_Alex_Martin_Porsche');
  assert.deepStrictEqual(l.player.specials.map(x => x.circuit).sort(), ['hockenheim', 'lasvegas', 'paulricard']);
  assert.strictEqual(l.mates.length, 1);
  assert.strictEqual(l.mates[0].name, 'Hugo Durand');
  assert.strictEqual(E.special(l.player, { circuit: 'lasvegas' }), '88_Alex_Martin_Porsche_Las_Vegas');
  assert.strictEqual(E.special(l.player, { circuit: 'nurburgring' }), '88_Alex_Martin_Porsche_Germany', 'livree de pays : l\'autre circuit du pays');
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
  fs.mkdirSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
// releve du PC : la RSS 2026 n'a que 4 vraies ecuries et 12 livrees fictives, la saison vient d'une autre voiture
test('RSS 2026 : saison completee avec les livrees de l\'auteur, Porsche et Hugo proposes', () => {
  const E = require('../app/lib/ecurie'), S = require('../app/lib/seasons'), G = require('../app/lib/grid');
  const mk = (id, name, rows) => ({ id, name, brand: 'Race Sim Studio', year: 2026, tags: ['Formula', 'gp'], skins: Object.fromEntries(rows.map(([k, team, driver, number]) => [k, { id: k, team, driver, number }])) });
  const R = 'Race Sim Studio', P = 'Porsche Motorsport';
  const real = [['Alpine_10', 'Alpine', 'Pierre Gasly', '10'], ['Alpine_43', 'Alpine', 'Franco Colapinto', '43'], ['Ferrari_16', 'Ferrari HP', 'Charles Leclerc', '16'], ['Ferrari_44', 'Ferrari HP', 'Lewis Hamilton', '44'],
    ['Haas_31', 'Haas', 'Esteban Ocon', '31'], ['Haas_87', 'Haas', 'Oliver Bearman', '87'], ['Vcarb03_30', 'Racing Bulls', 'Liam Lawson', '30'], ['Vcarb03_41', 'Racing Bulls', 'Arvid Lindblad', '41']];
  const fake = ['00_rss_blue_34', '01_rss_blue_47', '02_rss_black_12', '03_rss_black_13', '04_orange_7', '05_orange_98', '06_green_27', '07_green_32', '08_pink_44', '09_pink_64', '10_aqua_blue_31', '11_aqua_blue_80'].map((k, i) => [k, R, 'X. Pilote' + 'abcdefghijkl'[i], k.split('_').pop()]);
  const other = [['SAI', 'Atlassian Williams F1 Team', 'Carlos Sainz', '55'], ['ALB', 'Atlassian Williams F1 Team', 'Alexander Albon', '23'], ['HUL', 'Audi Revolut F1 Team', 'Nico Hulkenberg', '27'], ['BOR', 'Audi Revolut F1 Team', 'Gabriel Bortoleto', '5'],
    ['RUS', 'Mercedes AMG Petronas Formula 1 Team', 'George Russell', '63'], ['ANT', 'Mercedes AMG Petronas Formula 1 Team', 'Kimi Antonelli', '12'], ['ALO', 'Aston Martin Aramco Formula 1 Team', 'Fernando Alonso', '14'], ['STR', 'Aston Martin Aramco Formula 1 Team', 'Lance Stroll', '18'],
    ['BOT', 'Cadillac F1 Team', 'Valtteri Bottas', '77'], ['PER', 'Cadillac F1 Team', 'Sergio Perez', '11'], ['NOR', 'McLaren', 'Lando Norris', '4'], ['PIA', 'McLaren', 'Oscar Piastri', '81'], ['HAD', 'Red Bull Ford', 'Isack Hadjar', '6'], ['VER', 'Red Bull Ford', 'Max Verstappen', '3']];
  const cars = { a: mk('a', 'Formula Hybrid 2026', real.concat(fake, [['88_Alex_Martin_Porsche_Suzuka', P, 'Alex Martin', '88'], ['08_Hugo_Durand_Porsche_Suzuka', P, 'Hugo Durand', '8']])),
    x: mk('x', 'Formula 1 2026 Car Concept', real.concat(other, [['Porsche_13', P, 'Antonio Felix da Costa', '13'], ['Porsche_88', P, 'Alex Martin', '88']])) };
  const packs = S.detectSeasons({ cars }, { playerTokens: ['=alex martin'] }), p = packs.find(z => z.id === 'car_a');
  assert.deepStrictEqual([p.teams.length, packs.find(z => z.id === 'car_x').teams.length], [10, 11]);
  const skins = p.teams.flatMap(t => t.drivers.map(d => d.skin));
  assert.strictEqual(new Set(skins).size, 20);
  assert.ok(!skins.some(k => /Porsche/.test(k)));
  assert.match(p.teams.find(t => t.lineage === 'mclaren').drivers[0].skin, /orange/);
  assert.match(p.teams.find(t => t.lineage === 'aston').drivers[0].skin, /green/);
  const ctx = { content: { cars }, profile: { name: 'Alex Martin', number: 88 }, packs, playerSkins: [{ car: 'a', skin: '88_Alex_Martin_Porsche_Suzuka', team: P }, { car: 'x', skin: 'Porsche_88', team: P }] };
  assert.ok(E.proposal(ctx).packs.find(z => z.id === 'car_a').ready);
  const mt = E.found(ctx, { teamName: 'Porsche', level: 'normal', customMate: { name: 'Hugo Durand', number: '8' } }, p);
  const cfg = E.seasonSetup(ctx, mt, p, { car: 'a', fillSeat() {} });
  cfg.player = { team: 'myteam', seat: 0 };
  const save = { myteam: mt, season: { cfg, calendar: [] } };
  const grid = G.build({ pack: p, cfg: E.dress(ctx, save, cfg, { circuit: 'suzuka' }, true), profile: ctx.profile, settings: {} }).entries;
  assert.strictEqual(grid.length, 22);
  assert.ok(grid.every(e => e.model === 'a'), 'tout le monde sur la meme voiture');
  assert.deepStrictEqual(grid.filter(e => e.teamId === 'myteam').map(e => e.skin), ['88_Alex_Martin_Porsche_Suzuka', '08_Hugo_Durand_Porsche_Suzuka']);
  // la livree normale (Phenix) installee apres coup prend sa place toute seule, la speciale reste a Suzuka
  cars.a.skins['88_Alex_Martin_Porsche'] = { id: '88_Alex_Martin_Porsche', team: P, driver: 'Alex Martin', number: '88' };
  ctx.playerSkins.push({ car: 'a', skin: '88_Alex_Martin_Porsche', team: P });
  const at = c => E.dress(ctx, save, cfg, { circuit: c }, true).extraTeams[0].livPlayer;
  assert.deepStrictEqual([at('spa'), at('suzuka')], ['88_Alex_Martin_Porsche', '88_Alex_Martin_Porsche_Suzuka']);
});

// saison 2026 du PC : seul un autre pilote (Da Costa) y a une livree Porsche, Hugo reste propose
test('coequipier habituel : le plus frequent, pas celui de la premiere voiture', () => {
  const E = require('../app/lib/ecurie');
  const car = (id, mate, n) => ({ id, skins: { me: { id: '88_Porsche', team: 'Porsche', driver: 'Alex Martin', number: '88' }, m: { id: n + '_Porsche', team: 'Porsche', driver: mate, number: n } } });
  const cars = { x: car('x', 'Antonio Da Costa', '13'), a: car('a', 'Hugo Durand', '8'), b: car('b', 'Hugo Durand', '8') };
  for (const c of Object.values(cars)) c.skins = Object.fromEntries(Object.values(c.skins).map(s => [s.id, s]));
  const idea = E.proposal({ content: { cars }, profile: { name: 'Alex Martin' }, packs: Object.keys(cars).map((c, i) => ({ id: c, year: 2026 - i, cars: [c], teams: [] })), playerSkins: Object.keys(cars).map(c => ({ car: c, skin: '88_Porsche', team: 'Porsche' })) });
  assert.deepStrictEqual(idea.mate, { name: 'Hugo Durand', number: '8' });
});

test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('Mon Ecurie Porsche : deux saisons d\'affilee', async () => {
  const idea = (await req('GET', '/api/ecurie/proposition')).json;
  assert.strictEqual(idea.name, 'Porsche');
  assert.deepStrictEqual(idea.mate, { name: 'Hugo Durand', number: '8' });
  assert.deepStrictEqual(idea.packs.map(p => [p.year, p.ready]), [[2019, true], [2020, true]]);
  const pk = idea.packs[0];
  let s = await post('/api/new/myteam', { packId: pk.id, teamName: 'Porsche', color: '#d5001c', chassisCar: pk.livery.car, liverySkin: pk.livery.skin, customMate: { name: 'Hugo Durand', number: '8' }, level: 'normal', settings: { format: 'race' } });
  const id = s.id, url = '/api/save/' + id;
  assert.strictEqual(s.ecurie.teams[s.ecurie.teams.length - 1].mine, true, 'on part dernier');
  assert.ok(s.myteam.snap === undefined, 'la copie de depart reste sur le disque');
  const at = c => s.ecurie.liveries.find(l => l.circuit === c);
  assert.strictEqual(at('suzuka').skin, '88_Alex_Martin_Porsche_Suzuka');
  assert.strictEqual(at('spa').special, false);
  // choix a la main, puis retour a l'automatique
  s = await post(url + '/ecurie/livree', { circuit: 'spa', skin: '88_Alex_Martin_Porsche_Suzuka' });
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
    if (circuit === 'suzuka') { // Japon 2019 : C1, C2 et C3 seulement
      assert.strictEqual(ev.pneusGP, 'C3 (tendre), C2 (médium), C1 (dur)');
      assert.match(fs.readFileSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_ia.ini'), 'utf8'), /^GOMMES=C1,C2,C3\r?$/m);
    }
    assert.ok(me.ballast + me.restrictor > 0);
    s = await post(url + '/event/apply', { mode: 'simulate' });
  }
  assert.deepStrictEqual(seen.suzuka, ['88_Alex_Martin_Porsche_Suzuka', '08_Hugo_Durand_Porsche_Suzuka', 'Hugo Durand']);
  assert.deepStrictEqual(seen.spa.slice(0, 2), ['88_Alex_Martin_Porsche', '08_Hugo_Durand_Porsche']);
  assert.strictEqual(seen.hockenheim[0], '88_Alex_Martin_Porsche_Germany');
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
  assert.strictEqual(s.ecurie.mate.name, 'Hugo Durand');
  assert.ok(s.ecurie.liveries.length && s.archives.length === 1);
  if (at('nurburgring')) assert.strictEqual(at('nurburgring').skin, '88_Alex_Martin_Porsche_Germany');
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
// la saison suivante effacait l'ecurie et le baquet du joueur : la partie ne s'ouvrait plus
test('championnat : saison suivante avec la meme ecurie et le meme calendrier', async () => {
  const st = (await req('GET', '/api/state')).json, faits = [];
  for (const id of [st.packs[0].id].concat((st.juniors || []).flatMap(x => x.variants.map(v => v.id)))) {
    const eq = (await req('GET', '/api/pack/' + encodeURIComponent(id))).json.teams[0].id;
    let s = await post('/api/new/championship', { packId: id, team: eq, seat: 0 });
    const u = '/api/save/' + s.id, joueur = JSON.stringify(s.season.cfg.player), annee = s.season.year, manches = s.season.calendar.map(x => x.event + x.track).join();
    if (!manches) continue; // categorie sans circuit dans le faux jeu
    s = await post(u + '/simulate-all');
    assert.ok(s.seasonOver, 'saison finie');
    s = await post(u + '/next-season');
    s = (await req('GET', u)).json;
    assert.strictEqual(JSON.stringify(s.season.cfg.player), joueur);
    assert.strictEqual(s.season.year, annee);
    assert.strictEqual(s.season.calendar.map(x => x.event + x.track).join(), manches);
    assert.ok(!s.seasonOver && s.season.calendar.every(x => x.status !== 'done') && s.history.length === 1);
    faits.push(s.season.level);
  }
  assert.ok(faits.includes('F1'), faits.join());
  if (process.env.F1E_VOIR) console.log('verifie', faits.join(' '));
});

test('sponsors : le risque paie des la premiere voiture dans les points, quelle que soit la longueur de la saison', () => {
  const E = require('../app/lib/ecurie');
  for (const n of [24, 12, 6, 1]) for (const rep of [10, 60, 100]) {
    const mt = { rep, start: 80, ref: 100, buildings: { factory: 0, tunnel: 0, marketing: 0 } };
    const v = k => E.sponsorValue({ myteam: mt, season: { calendar: Array(n).fill({}) } }, k), safe = v('safe').race;
    assert.ok(v('points').race < safe && v('points').race + v('points').bonus > safe);
    assert.ok(v('podium').race < v('points').race && v('podium').race + v('podium').bonus > v('points').race + 2 * v('points').bonus);
  }
});

test('saison a 50 % : les courses choisies sont gardees, a la creation, avant le depart et l\'annee suivante', async () => {
  const pk = (await req('GET', '/api/ecurie/proposition')).json.packs[0];
  const all = (await req('GET', '/api/pack/' + encodeURIComponent(pk.id))).json.calendar.filter(r => r.status !== 'missing').map(r => r.event);
  const half = Math.round(all.length / 2), last = all.slice(-half), first = all.slice(0, half), evs = s => s.season.calendar.map(r => r.event);
  const make = o => post('/api/new/myteam', Object.assign({ packId: pk.id, teamName: 'Porsche', chassisCar: pk.livery.car, liverySkin: pk.livery.skin, customMate: { name: 'Hugo Durand', number: '8' }, settings: { format: 'race' } }, o));
  assert.strictEqual((await make({ format: 50 })).season.calendar.length, half, 'sans choix : reparties');
  let s = await make({ format: 50, rounds: last });
  assert.deepStrictEqual(evs(s), last);
  const url = '/api/save/' + s.id;
  s = await post(url + '/reconfigure', { format: 50, rounds: first });
  assert.deepStrictEqual(evs(s), first); assert.strictEqual(s.myteam.format, 50);
  while (!s.seasonOver) { await post(url + '/launch'); s = await post(url + '/event/apply', { mode: 'simulate' }); }
  s = await post(url + '/next-season', { packId: pk.id, format: 50, rounds: last });
  assert.deepStrictEqual(evs(s), last);
});
