'use strict';
// Vie de pilote : points de permis et suspension, rancune, interviews, une du journal, imprevus de course, ecran d'avant-course
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const V = require('../app/lib/vivant');

const drivers = { player: { name: 'Alex Martin', teamName: 'Porsche' }, mate: { name: 'Hugo Durand', teamName: 'Porsche' }, a: { name: 'Alex Un', teamName: 'A' }, b: { name: 'Bob Deux', teamName: 'B' }, c: { name: 'Carl Trois', teamName: 'C' } };
const partie = (settings, type) => ({ id: 's', type: type || 'career', career: { rep: 50, feed: [] }, settings: settings || {},
  season: { label: 'F1 2020', year: 2020, trust: 60, cfg: { player: { team: 't', seat: 0 }, seats: { t: ['x', 'mate'] }, teams: { t: { rank: 3 } } },
    calendar: Array.from({ length: 6 }, (_, i) => ({ round: i + 1, gp: 'GP ' + (i + 1), date: '2020-0' + (3 + i) + '-10', results: {} })) } });
const entries = () => Object.keys(drivers).map(id => ({ id, name: drivers[id].name, teamId: id === 'player' || id === 'mate' ? 't' : id, teamName: drivers[id].teamName, isPlayer: id === 'player', level: 90, aggression: 20 }));
const classement = s => ({ drivers: Object.keys(drivers).map((id, i) => ({ id, name: drivers[id].name, points: 50 - i * 5 })) });
function courir(s, i, ordre, list, plus) {
  const ev = { roundIdx: i, entries: entries() }, res = Object.assign({ order: ordre.map(id => ({ id })), grid: Object.keys(drivers), drivers }, plus);
  s.season.calendar[i].results.gp = res;
  V.afterStep(s, ev, res, { list: list || [], count: 0 }); V.afterRound(s, i, classement(s));
  return res;
}
const choc = (other, sev, fault) => ({ other, sev, fault: fault !== false, bf: fault === false });

test('points : contacts dont tu es responsable et limites de piste, cinq au plus par course', () => {
  const n = (c, x) => V.pointsFor(c, x).reduce((a, p) => a + p.n, 0);
  assert.strictEqual(n([{ sev: 1, fault: true }], 0), 2);
  assert.strictEqual(n([{ sev: 2, fault: true }], 0), 3);
  assert.strictEqual(n([{ sev: 2, fault: false }], 0), 0, 'la faute de l\'autre ne compte pas');
  assert.strictEqual(n([], 5), 2);
  assert.strictEqual(n([{ sev: 2, fault: true }, { sev: 2, fault: true }, { sev: 2, fault: true }], 3), 5);
});
test('permis : 12 points, course suivante manquee, puis tout repart de zero', () => {
  const s = partie(), O = ['a', 'b', 'player', 'mate', 'c'];
  courir(s, 0, O, [choc(2, 2), choc(3, 2)]); courir(s, 1, O, [choc(2, 2), choc(3, 2)]);
  assert.strictEqual(V.view(s).permis.total, 10); assert.strictEqual(V.banned(s, 2), false);
  courir(s, 2, O, [choc(2, 2)]);
  assert.strictEqual(V.banned(s, 2), false); assert.strictEqual(V.banned(s, 3), true); assert.strictEqual(V.view(s).permis.ban, true);
  const ev = { roundIdx: 3, entries: entries() }; V.replace(s, ev, 'Zoé Quatre');
  assert.deepStrictEqual([ev.entries[0].id, ev.entries[0].name, ev.entries.some(e => e.isPlayer)], ['reserve', 'Zoé Quatre', false]);
  s.vivantName = 'Alex Martin'; s.season.calendar[3].results.gp = { simulated: true, order: [{ id: 'a' }, { id: 'reserve' }], drivers }; V.afterRound(s, 3, classement(s));
  assert.strictEqual(V.banned(s, 4), false); assert.strictEqual(V.view(s).permis.total, 0);
  assert.match(V.view(s).unes[0].sub, /Martin manque le GP 4/); assert.strictEqual(V.view(s).itw, null);
  // regle coupee : ni points ni suspension
  const t = partie({ permis: false }); courir(t, 0, O, [choc(2, 2)]); assert.strictEqual(V.view(t).permis, undefined); assert.strictEqual(V.banned(t, 1), false);
});
test('permis : un point s\'efface au bout d\'un an', () => {
  const s = partie(); courir(s, 0, ['player', 'a', 'b', 'c', 'mate'], [choc(2, 2)]);
  s.season.calendar[1].date = '2021-06-01'; s.season.calendar[0].status = 'done';
  assert.strictEqual(V.view(s).permis.total, 0);
});
test('rancune : il s\'en souvient, plus agressif, puis ca passe ; une course propre cree du respect', () => {
  const s = partie(), O = ['a', 'player', 'b', 'mate', 'c'];
  courir(s, 0, O, [choc(4, 2)]);
  let e = entries(); assert.deepStrictEqual(V.applyMoods(s, e), [4]); assert.ok(e[4].aggression > 30 && e[2].aggression === 20);
  for (let i = 1; i < 6; i++) courir(s, i, O);
  e = entries(); assert.deepStrictEqual(V.applyMoods(s, e), [], 'pardonne avec le temps');
  assert.strictEqual(V.moods(s).a, 'respect'); assert.ok(e[2].aggression < 20);
  s.settings.rancune = false; e = entries(); V.applyMoods(s, e); assert.ok(e.every(x => x.aggression === 20));
  const q = partie({}, 'championship'); assert.strictEqual(V.view(q), null, 'carriere et Mon Ecurie seulement');
});
test('interviews : chaque question a trois reponses, une seule fois, avec un effet visible', () => {
  const x = { gp: 'GP', pos: 4, grid: 9, mate: 'Hugo Durand', rival: 'Alex Un', hit: 'Bob Deux' };
  for (const [k, q] of Object.entries(V.QUESTIONS)) {
    assert.strictEqual(q.a.length, 3, k);
    for (const t of [q.q(x)].concat(q.a.flatMap(a => [a.t, a.r(x)]))) assert.ok(t && !/undefined|null|NaN/.test(t), k + ' ' + t);
  }
  const s = partie(); courir(s, 0, ['player', 'a', 'b', 'c', 'mate']);
  const i = V.view(s).itw; assert.match(i.q, /Victoire au GP 1/); assert.strictEqual(i.done, null);
  const d = V.answer(s, 0); assert.strictEqual(s.season.trust, 64); assert.strictEqual(s.season.trustItw, 4); assert.ok(d.effects.some(e => e.d === 4) && d.react);
  assert.throws(() => V.answer(s, 1), /déjà/);
  const m = partie({}, 'myteam'); delete m.career; m.myteam = { rep: 40 }; courir(m, 0, ['player', 'a', 'b', 'c', 'mate']); V.answer(m, 0); assert.ok(m.myteam.rep > 40);
  const c = partie(); courir(c, 0, ['a', 'player', 'b', 'c', 'mate'], [choc(3, 1)]); assert.match(V.view(c).itw.q, /Bob Deux/);
  s.settings.interviews = false; assert.strictEqual(V.view(s).itw, null);
});
test('une : un titre juste pour chaque sorte de course', () => {
  const u = (o, l, p) => { const s = partie(); courir(s, 0, o, l, p); const x = V.view(s).unes[0]; assert.ok(!/undefined|null|NaN/.test(JSON.stringify(x).replace(/:null/g, '')), JSON.stringify(x)); return x; };
  assert.match(u(['player', 'a', 'b', 'c', 'mate']).sub, /s'impose au GP 1 pour Porsche/);
  assert.match(u(['a', 'b', 'c', 'player', 'mate'], [choc(2, 2)]).sub, /Gros contact entre Alex Martin et Alex Un/);
  assert.match(u(['a', 'player', 'b', 'c', 'mate']).sub, /^2e au GP 1/);
  assert.strictEqual(u(['a', 'b', 'c', 'mate', 'player']).tone, '');
  const s = partie(); s.season.calendar[0].results.gp = null; const r = { order: [{ id: 'a' }, { id: 'player', dnf: true }], drivers }; s.season.calendar[0].results.gp = r; V.afterRound(s, 0, classement(s)); assert.match(V.view(s).unes[0].sub, /abandonne/);
});
test('problemes et mecaniciens : tires avant le depart, piece usee a menager, reglages respectes', () => {
  const s = partie(), ev = i => ({ id: 'ev' + i, sessions: [{ type: 'R', laps: 20 }] }), l = Array.from({ length: 400 }, (_, i) => V.pepin(s, ev(i), null)).filter(Boolean);
  assert.ok(l.length > 50 && l.length < 130, l.length); assert.deepStrictEqual([...new Set(l.map(p => p.kind))].sort(), ['boite', 'chauffe', 'drs']); assert.ok(l.every(p => p.at >= 0.2 && p.at <= 0.66 && !p.fatal));
  assert.deepStrictEqual(V.pepin(s, ev(1), { kind: 'gb', frac: 0.6 }), { kind: 'boite', at: 0.5, fatal: true });
  assert.strictEqual(V.pepin(partie({ pepins: false }), ev(1), { kind: 'gb', frac: 0.6 }), null);
  s.season.year = 2005; assert.ok(!Array.from({ length: 300 }, (_, i) => V.pepin(s, ev(i), null)).some(p => p && p.kind === 'drs'), 'pas de DRS avant 2011');
  assert.strictEqual(V.mecanos(s), 74); assert.strictEqual(V.mecanos(partie({ standsVivants: false })), null);
  assert.strictEqual(V.mecanos({ type: 'myteam', settings: {}, myteam: { buildings: { factory: 2 } } }), 75);
});
test('imprevus_test.py : problemes, arrets et tour de formation en jeu', t => {
  const r = cp.spawnSync('python3', [path.join(__dirname, 'lua', 'imprevus_test.py')], { encoding: 'utf8' });
  if (r.error || /No module named/.test(r.stderr || '')) return t.skip('python3 + lupa absents');
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

// ---- par les routes : une vraie saison de Mon Ecurie
const PORT = 19400 + Math.floor(Math.random() * 90);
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
const get = async p => { const r = await req('GET', p); assert.strictEqual(r.code, 200, p + ' ' + r.body); return r.json; };
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-vie-'));
  require('./aide/faux-ac').build(path.join(tmp, 'ac'));
  fs.mkdirSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'docs', 'out'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('saison : avant-course, course jouee, interview, permis suspendu, reserviste, retour', async () => {
  const pk = (await get('/api/ecurie/proposition')).packs[0];
  let s = await post('/api/new/myteam', { packId: pk.id, teamName: 'Porsche', color: '#d5001c', chassisCar: pk.livery.car, liverySkin: pk.livery.skin, customMate: { name: 'Hugo Durand', number: '8' }, level: 'normal', settings: { format: 'race', formation: true } });
  const url = '/api/save/' + s.id, ini = () => fs.readFileSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_ia.ini'), 'utf8');
  assert.deepStrictEqual([s.settings.interviews, s.settings.avantCourse, s.settings.formation, s.vie.permis.total], [true, true, true, 0]);
  const a = await get(url + '/avant'), av = JSON.stringify(await get(url));
  assert.ok(a.grille.length >= 20 && a.grille.filter(x => x.me).length === 1 && a.grille[a.moi.place - 1].me && a.enjeux.length && a.track.length > 1000 && a.formation, JSON.stringify(a).slice(0, 400));
  assert.strictEqual(JSON.stringify(await get(url)), av, 'regarder l\'avant-course ne change pas la partie');
  const laps = a.sessions.find(x => x.type === 'R').laps;
  let puni = null, joue = 0;
  while (!puni) {
    const ev = (await post(url + '/launch')).event, n = ev.entries.length, me = ev.entries.findIndex(e => e.isPlayer);
    if (!joue) assert.strictEqual(ev.sessions.find(x => x.type === 'R').laps, laps, 'la distance de la course ne change pas');
    assert.match(fs.readFileSync(ev.iniFile, 'utf8'), new RegExp('^RACE_LAPS=' + (ev.sessions.find(x => x.type === 'R').laps + 1) + '\\r?$', 'm'), 'le jeu compte le tour de formation en plus');
    assert.match(ini(), /^FORMATION=1\r?$/m); assert.match(ini(), /^STANDS=35\r?$/m); assert.match(ini(), /^PEPIN=/m);
    if (joue) assert.match(ini(), /IA_RANCUNE=\d/); // celui qu'on a touche la course d'avant
    const L = ev.sessions.find(x => x.type === 'R').laps, tours = [];
    for (let k = 0; k < L; k++) for (let c = 0; c < n; c++) tours.push({ lap: k, car: c, time: 90000 + c * 200, cuts: 0, tyre: k < L / 2 ? 'SM' : 'SS' });
    fs.writeFileSync(path.join(tmp, 'docs', 'out', 'race_out.json'), JSON.stringify({ players: new Array(n).fill({}), sessions: [{ type: 3, lapsCount: L + 1, raceResult: Array.from({ length: n }, (_, i) => i), laps: Array.from({ length: n }, (_, car) => ({ lap: 0, car, time: 240000, cuts: 0 })).concat(tours), lapstotal: new Array(n).fill(L + 1) }] }));
    // contacts notes par l'appli du jeu : deux gros, de ta faute, avec les memes pilotes
    const autres = ev.entries.map((e, i) => i).filter(i => i !== me).slice(0, 2);
    fs.writeFileSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_race.json'), JSON.stringify({ exits: 0, formation: 1, grid: 5, laps: tours.map(x => ({ car: x.car, time: x.time, cuts: 0 })), contacts: autres.map(other => ({ other, sev: 2, fault: true })), tyres: ['SM', 'SS'], ncomp: 3 }));
    s = await post(url + '/event/apply', { mode: 'normal' }); joue++;
    const gp = s.season.calendar.map(c => (c.results || {}).gp).filter(Boolean).pop(), moi = gp.order.find(o => o.id === 'player'); // le tour de formation n'est ni dans les tours ni dans le temps
    assert.ok(gp.order.every(o => o.laps === undefined || o.laps === L) && moi, JSON.stringify(gp).slice(0, 500));
    assert.ok(s.vie.itw && s.vie.unes.length === joue, 'interview et une apres chaque course');
    const f = await post(url + '/interview', { n: 0 }); assert.ok(f.vie.itw.done);
    assert.strictEqual((await req('POST', url + '/interview', { n: 0 })).code >= 400, true);
    assert.strictEqual(s.vie.permis.total, Math.min(12, joue * 5)); assert.ok(s.vie.relations.some(r => r.mood === 'rancune' && r.name !== r.id && r.color));
    s = await get(url); if (s.next.banned) puni = s.next.roundIdx;
  }
  const r = await req('POST', url + '/launch'); assert.ok(r.code >= 400 && /suspendu/.test(r.body));
  const points = s.standings.drivers.find(d => d.id === 'player').points;
  s = await post(url + '/simulate');
  const res = s.season.calendar[puni].results.gp;
  assert.ok(res.order.some(o => o.id === 'reserve') && !res.order.some(o => o.id === 'player'));
  assert.strictEqual(joue, 3);
  assert.strictEqual(s.standings.drivers.find(d => d.id === 'player').points, points, 'pas un point pour toi');
  assert.ok(!s.next || !s.next.banned); assert.strictEqual(s.vie.permis.total, 0); assert.strictEqual(s.vie.unes[0].head, 'Privé de volant');
  while (!s.seasonOver) s = await post(url + '/simulate');
  assert.ok(s.history || s.seasonOver);
});
