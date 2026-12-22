'use strict';
// Carriere pilote propre a chaque categorie : parcours selon la categorie (monoplaces) et carriere Endurance / GT a part
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const Modes = require(path.join(__dirname, '..', 'app', 'lib', 'modes'));
const EC = require(path.join(__dirname, '..', 'app', 'lib', 'categories', 'endu-career'));

const CTX = {
  packs: [{ id: 'f1_2025', year: 2025, kind: 'multi', complete: true }, { id: 'f1_2024', year: 2024, kind: 'multi', complete: true }],
  juniors: [{ level: 'F4', title: 'Formule 4', variants: [{ year: 2022 }] }, { level: 'F3', title: 'Formule 3', variants: [{ year: 2019 }] }, { level: 'F2', title: 'Formule 2', variants: [{ year: 2024 }] },
    { level: 'INDY', title: 'IndyCar', variants: [{ year: 2023 }] }],
};

test('parcours : en F1 les parcours F1, ailleurs des parcours qui partent de la categorie', () => {
  const f1 = Modes.careerTemplates(CTX, 'f1');
  assert.ok(f1.some(t => t.id === 'ladder'));
  const f3 = Modes.careerTemplates(CTX, 'f3');
  assert.ok(f3.length >= 2);
  for (const t of f3) assert.strictEqual(t.stages[0].level, 'F3', t.id);
  const lad = f3.find(t => t.id === 'ladder-F3');
  assert.deepStrictEqual(lad.stages.map(s => s.level), ['F3', 'F2', 'F1']);
  const indy = Modes.careerTemplates(CTX, 'indy');
  assert.ok(indy.length && indy.every(t => t.stages.every(s => s.level === 'INDY')), 'IndyCar : que de l\'IndyCar');
  assert.deepStrictEqual(Modes.careerTemplates(CTX, 'sf'), [], 'rien d\'installe : pas de parcours');
});

test('endurance : classes ouvertes selon la reputation, offres et nouvelle reputation', () => {
  const sk = n => Array.from({ length: n }, (_, i) => ({ skin: 's' + i, team: 'Team ' + i }));
  const det = { HYPERCAR: [{ car: 'h', name: 'H', skins: sk(4) }], LMP2: [{ car: 'p2', name: 'P2', skins: sk(4) }], LMP3: [{ car: 'p3', name: 'P3', skins: sk(6) }], GT3: [{ car: 'g', name: 'G', skins: sk(5) }] };
  assert.deepStrictEqual(EC.openClasses(det, 'endurance', 10), ['LMP3', 'GT3']);
  assert.deepStrictEqual(EC.openClasses(det, 'endurance', 65), ['LMP3', 'GT3', 'LMP2', 'HYPERCAR']);
  assert.deepStrictEqual(EC.openClasses({ HYPERCAR: det.HYPERCAR }, 'endurance', 10), ['HYPERCAR'], 'seule classe installee : ouverte quand meme');
  // un titre en LMP3 avec 10 de reputation ouvre la LMP2
  const r = { pos: 1, of: 6, cls: 'LMP3', champion: true };
  const rep = EC.nextRep(10, r);
  assert.ok(rep >= 40 && rep < 60, String(rep));
  const s = { id: 'x', year: 2026, category: 'endurance', pro: { rep }, roster: [{ isPlayer: true, cls: 'LMP3', car: 'p3', skin: 's5', team: 'Team 5' }] };
  const of = EC.offers(det, s);
  assert.ok(of.find(o => o.cls === 'LMP2').open);
  assert.ok(!of.find(o => o.cls === 'HYPERCAR').open);
  assert.ok(of.find(o => o.cls === 'LMP3').teams.some(t => t.current), 'ton ecurie peut prolonger');
  assert.throws(() => EC.validOffer(det, s, { cls: 'HYPERCAR', car: 'h', skin: 's0' }), /Réputation insuffisante/);
  // en GT : que des GT3
  assert.deepStrictEqual(EC.offers(det, Object.assign({}, s, { category: 'gt' })).map(o => o.cls), ['GT3']);
});

// ---- carriere Endurance de bout en bout par les routes (AC factice)
const PORT = 19100 + Math.floor(Math.random() * 90);
let srv, tmp;
function req(method, p, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* */ } ok({ code: res.statusCode, body: d, json: j }); });
    });
    r.on('error', ko); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const car = (id, name, cls, tags) => ({ id, name, cls, tags: tags || [], skins: ['a', 'b', 'c'].map((k, i) => ({ id: k, team: name + ' Team ' + i, number: String(10 + i) })) });
const CARS = [car('porsche_963', 'Porsche 963', 'race', ['lmdh']), car('oreca_07', 'Oreca 07 Gibson', 'LMP2'), car('ligier_p320', 'Ligier JS P320', 'race', ['lmp3']), car('ferrari_296_gt3', 'Ferrari 296 GT3', 'GT3')];
for (const k of CARS[2].skins) k.team = ''; // livrees sans nom d'ecurie (cas reel : Praga R1)
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-carr-'));
  const ac = path.join(tmp, 'ac');
  fs.mkdirSync(path.join(ac, 'content', 'tracks', 'spa', 'ui'), { recursive: true });
  fs.mkdirSync(path.join(ac, 'content', 'tracks', 'spa', 'ai'), { recursive: true });
  fs.writeFileSync(path.join(ac, 'content', 'tracks', 'spa', 'ui', 'ui_track.json'), JSON.stringify({ name: 'Spa', length: '7004', pitboxes: 60, country: 'Belgium' }));
  fs.writeFileSync(path.join(ac, 'content', 'tracks', 'spa', 'ai', 'fast_lane.ai'), 'x');
  for (const c of CARS) {
    const d = path.join(ac, 'content', 'cars', c.id);
    fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name: c.name, class: c.cls, tags: c.tags, year: 2024, brand: 'X' }));
    for (const s of c.skins) { fs.mkdirSync(path.join(d, 'skins', s.id), { recursive: true }); fs.writeFileSync(path.join(d, 'skins', s.id, 'ui_skin.json'), JSON.stringify({ team: s.team, number: s.number })); }
  }
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: ac, F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('carriere Endurance : debutant en LMP3, saison, offres, saison suivante', async () => {
  const no = await req('POST', '/api/v2/endurance/new', { type: 'career', counts: { HYPERCAR: 2, LMP2: 2, LMP3: 2, GT3: 2 }, player: { cls: 'HYPERCAR', car: 'porsche_963' } });
  assert.strictEqual(no.code, 400, 'un debutant ne commence pas en Hypercar');
  const c = await req('POST', '/api/v2/endurance/new', { type: 'career', counts: { HYPERCAR: 2, LMP2: 2, LMP3: 2, GT3: 2 }, player: { cls: 'LMP3', car: 'ligier_p320', skin: 'a' } });
  assert.strictEqual(c.code, 200, c.body);
  assert.strictEqual(c.json.type, 'career');
  assert.strictEqual(c.json.pro.rep, EC.START_REP.beginner);
  const id = c.json.id;
  let info = await req('GET', '/api/v2/endurance/save/' + id + '/career');
  assert.strictEqual(info.json.over, false);
  assert.strictEqual((await req('POST', '/api/v2/endurance/save/' + id + '/nextseason', { cls: 'LMP3', car: 'ligier_p320', skin: 'a' })).code, 400, 'saison pas finie');
  // la seule manche (Spa) simulee
  assert.strictEqual((await req('POST', '/api/v2/endurance/save/' + id + '/simulate', {})).code, 200);
  info = await req('GET', '/api/v2/endurance/save/' + id + '/career');
  assert.strictEqual(info.json.over, true);
  assert.ok(info.json.review && info.json.review.cls === 'LMP3');
  const o = info.json.offers.find(x => x.open && x.teams.length);
  const t = o.teams[0];
  const nx = await req('POST', '/api/v2/endurance/save/' + id + '/nextseason', { cls: o.cls, car: t.car, skin: t.skin });
  assert.strictEqual(nx.code, 200, nx.body);
  assert.strictEqual(nx.json.year, c.json.year + 1);
  assert.strictEqual(nx.json.pro.history.length, 1);
  assert.strictEqual(nx.json.roster[0].car, t.car);
  assert.strictEqual(nx.json.roster[0].team, t.team, 'ecurie de l\'offre gardee');
  assert.ok(nx.json.calendar.every(r => r.status === 'pending'));
  // la carriere d'endurance est rangee en Endurance, pas melangee avec la F1
  const list = await req('GET', '/api/v2/endurance/saves?cat=endurance');
  assert.strictEqual(list.json.find(x => x.id === id).type, 'career');
  const pad = await req('GET', '/api/v2/paddock?cat=f1');
  assert.strictEqual(pad.json.save, null);
});

test('applis en jeu : f1e_ia.ini decrit la session, objectifs d\'endurance par classe, nettoyage hors partie', () => {
  const Apps = require(path.join(__dirname, '..', 'app', 'lib', 'apps'));
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-apps-'));
  const dir = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  Apps.writeAiConfig(ac, { player: 'Gaby', mode: 'career', career: true, cat: 'endurance', track: 'spa', car: 'ligier_p320' });
  const ini = fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8');
  for (const re of [/^MODE=career$/m, /^CAREER=1$/m, /^CAT=endurance$/m, /^TRACK=spa$/m, /^CAR=ligier_p320$/m, /^STAMP=\d+$/m, /^ONLINE=0$/m]) assert.match(ini, re);
  Apps.writeObjectives(ac, 'x', [{ kind: 'cls', text: 't', a: '3:1,2', b: '' }]);
  Apps.clearLauncherState(ac);
  assert.ok(!fs.existsSync(path.join(dir, 'f1e_ia.ini')) && !fs.existsSync(path.join(dir, 'f1e_objectifs.ini')), 'plus rien de la carriere apres un multi');
  const s = { pro: { rep: 10, history: [] }, category: 'endurance', calendar: [{ name: '6 Heures de Spa' }] };
  const roster = [{ isPlayer: true, cls: 'LMP3' }, { cls: 'HYPERCAR' }, { cls: 'LMP3' }, { cls: 'LMP3' }, { cls: 'GT3' }];
  const ob = EC.objectives(s, 0, roster);
  assert.strictEqual(ob.list[0].kind, 'cls');
  assert.strictEqual(ob.list[0].a, '3:2,3', 'cible bornee a la taille de la classe, index des autres LMP3');
  fs.rmSync(ac, { recursive: true, force: true });
});
