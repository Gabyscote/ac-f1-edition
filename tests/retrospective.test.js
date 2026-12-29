'use strict';
// Ecarts entre les modes : heure choisie, penalites, restes de la partie d'avant, photos des livrees du joueur
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const RI = require('../app/lib/raceini');
const Game = require('../app/lib/game');
const Apps = require('../app/lib/apps');
const Liv = require('../app/lib/liveries');

const P = { type: 'P', minutes: 60, name: 'Essais libres' }, Q = { type: 'Q', minutes: 60, name: 'Qualifications' }, R = { type: 'R', laps: 5, name: 'Course' };
const build = o => RI.build(Object.assign({ track: 't', layout: '', date: '2026-06-15', weather: 'clear', weatherSeed: 'x', sessions: [P, Q, R], entries: [{ model: 'c', skin: 's', name: 'G' }] }, o), {});
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-retro-'));

test('l\'heure choisie est celle de l\'arrivee en piste, meme avec des essais et des qualifications', () => {
  const b = build({ hour: 18 });
  assert.strictEqual(b.startHour, 18); // avant : 16 h
  assert.strictEqual(b.ini.LIGHTING.SUN_ANGLE, '80.00');
  assert.strictEqual(build({ hour: 6 }).startHour, 6);
  // sans choix du joueur, ou heure reelle d'une epreuve : la course part a l'heure, les essais avant
  assert.strictEqual(build({ hour: 16, hourIsRace: true }).startHour, 14);
});

test('noms des seances reconnus par les applis de Nuzzi', () => {
  const i = build({ hour: 14 }).ini;
  assert.deepStrictEqual([i.SESSION_0.NAME, i.SESSION_1.NAME], ['Practice', 'Qualifying']);
});

test('penalites : temps ajoute au resultat, regle coupee = rien', () => {
  const lap = (car, time) => ({ car, time, cuts: 0 });
  const out = { players: [{}, {}], f1eExits: 4, f1eContacts: [{ fault: true, sev: 1, other: 1 }], f1eTyres: ['M'], f1eNcomp: 3, f1ePens: { 1: 5 },
    sessions: [{ type: 3, lapsCount: 12, laps: [].concat(...Array.from({ length: 12 }, () => [lap(0, 90000), lap(1, 90500)])) }] };
  const entries = [{ isPlayer: true }, {}];
  const on = Game.parseResults(out, 2, Game.penaltyOpts(true, entries));
  assert.deepStrictEqual(on.race.rows.map(r => r.car), [1, 0]);
  assert.deepStrictEqual([0, 1].map(c => Game.penaltyOf(on, c)), [15, 5]); // 10 s de sorties + 5 s de contact, pas de regle des deux gommes
  // faites pendant l'arret au stand : plus ajoutees ; jaune pas respecte : +5 s
  const fait = Game.parseResults(Object.assign({}, out, { f1eYellow: 5, f1eServed: 15 }), 2, Game.penaltyOpts(true, entries));
  assert.strictEqual(Game.penaltyOf(fait, 0), 5);
  assert.deepStrictEqual([fait.race.penalty.yellowSeconds, fait.race.penalty.servedSeconds], [5, 15]);
  const off = Game.parseResults(out, 2, Game.penaltyOpts(false, entries));
  assert.deepStrictEqual(off.race.rows.map(r => r.car), [0, 1]);
  assert.strictEqual(Game.penaltyOf(off, 0), 0);
});

test('la grille et la meteo de la partie d\'avant ne restent pas', () => {
  const root = tmp(), d = path.join(root, 'apps/lua/Gaby_Strategie_IA');
  put(path.join(d, 'f1e_grid.ini'), 'C0=#DC0000|ROG|Ferrari|ferrari|1'); put(path.join(d, 'f1e_meteo.ini'), '[PLAN]\nACTIVE=1');
  Apps.writeAiConfig(root, { dcOnly: true, penalties: true, tyreRule: false });
  assert.ok(!fs.existsSync(path.join(d, 'f1e_grid.ini')) && !fs.existsSync(path.join(d, 'f1e_meteo.ini')));
  assert.match(fs.readFileSync(path.join(d, 'f1e_ia.ini'), 'utf8'), /PENALTIES=1[\s\S]*TYRERULE=0/);
});

test('HUD CMRT : le texte du drapeau jaune laisse la place a l\'heure, une seule fois', () => {
  const root = tmp(), f = path.join(root, 'apps/lua/CMRT-Complete-HUD/leaderboard/first.lua');
  for (const nl of ['\n', '\r\n']) {
    put(f, ['-- F1E_CMRT_V16 F1E_DC', '    ui.dwriteDrawText(real_flag_text, flag_textsize, flag_text_pos, flagtext_color)', '    local x = 1', ''].join(nl));
    assert.strictEqual(Apps.patchCmrt(root).heure, 'modifié');
    const t = fs.readFileSync(f, 'utf8');
    assert.match(t, /F1E_HEURE/); assert.ok(!/^\s*ui\.dwriteDrawText\(real_flag_text/m.test(t));
    if (nl === '\r\n') assert.ok(!/[^\r]\n/.test(t));
    assert.strictEqual(Apps.patchCmrt(root).heure, 'ok'); assert.strictEqual(fs.readFileSync(f, 'utf8'), t);
  }
});

test('casque : une livree qui a le sien le garde ; empreinte sensible a un fichier plus ancien', () => {
  const ac = tmp(), sk = path.join(ac, 'content/cars/c/skins');
  put(path.join(sk, 'mine/Helmet_2019.dds'), 'violet'); put(path.join(sk, 'copie/Helmet_2019.dds'), 'ham'); put(path.join(sk, 'ham/Helmet_2019.dds'), 'ham'); put(path.join(sk, 'nu/a.dds'), 'x');
  const car = { id: 'c', skins: { mine: { id: 'mine' }, copie: { id: 'copie' }, nu: { id: 'nu' }, ham: { id: 'ham', helmets: ['Helmet_2019.dds'] } } };
  const own = s => Liv.hasOwnHelmet(ac, car, s, x => x !== 'ham');
  assert.deepStrictEqual(['mine', 'copie', 'nu'].map(own), [true, false, false]);
  const d = path.join(sk, 'mine'), a = Liv.skinSig(d);
  put(path.join(d, 'preview.jpg'), 'p'); assert.strictEqual(Liv.skinSig(d), a);
  put(path.join(d, 'Helmet_2019.dds'), 'blanc!'); fs.utimesSync(path.join(d, 'Helmet_2019.dds'), 1e9, 1e9);
  assert.notStrictEqual(Liv.skinSig(d), a);
});

test('photos : bandes rouge, noir et blanc pour une Porsche, anciennes photos jaunes retirees', () => {
  const root = tmp(), sk = path.join(root, 'ac/content/cars/f1/skins');
  put(path.join(root, 'ac/content/cars/f1/ui/ui_car.json'), JSON.stringify({ name: 'F1', brand: 'RSS', year: 2017 }));
  for (const [s, drv] of [['88_Porsche', 'Gab Test'], ['08_Porsche', 'Sam'], ['autre', 'X']]) { put(path.join(sk, s, 'ui_skin.json'), JSON.stringify({ team: s === 'autre' ? 'Ferrari' : 'Porsche Motorsport', drivername: drv })); put(path.join(sk, s, 'preview.jpg'), 'jaune'); }
  const photo = (s, bands) => { for (const f of ['000.jpg', 'thumb.jpg', 'resized.json', 'status.json']) put(path.join(root, 'data/acrender/f1', s, f), '{"state":"done"}'); put(path.join(root, 'data/acrender/f1', s, 'id.json'), JSON.stringify({ car: 'f1', skin: s, v: 9, bands })); };
  photo('88_Porsche', ['#f5c400', '#876c00', '#f8ce30']); photo('08_Porsche', ['#d5001c', '#1a1a1a', '#e8e8e8']); photo('autre', ['#f5c400', '#876c00', '#f8ce30']);
  put(path.join(root, 'data/preview_orig/f1/88_Porsche.jpg'), 'origine');
  fs.mkdirSync(path.join(root, 'ac/content/tracks'), { recursive: true }); fs.mkdirSync(path.join(root, 'docs/cfg'), { recursive: true });
  put(path.join(root, 'data/profile.json'), JSON.stringify({ name: 'Gab Test' }));
  const code = `const E = require('./app/lib/serveur/etat'); const C = require('./app/lib/serveur/contenu'); C.rescan(true); const F = require('./app/lib/serveur/photos');
    console.log('RES' + JSON.stringify([F.bandsOf('f1', '88_Porsche', null), F.oldPhotos(), F.oldPhotos()])); process.exit(0)`;
  const r = cp.spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: Object.assign({}, process.env, { F1E_DATA: path.join(root, 'data'), F1E_AC: path.join(root, 'ac'), F1E_DOCS: path.join(root, 'docs'), F1E_NO_LAUNCH: '1' }) });
  const m = /RES(.*)/.exec(r.stdout); assert.ok(m, r.stderr);
  assert.deepStrictEqual(JSON.parse(m[1]), [['#d5001c', '#1a1a1a', '#e8e8e8'], 1, 0]);
  assert.strictEqual(fs.readFileSync(path.join(sk, '88_Porsche/preview.jpg'), 'utf8'), 'origine');
  assert.ok(!fs.existsSync(path.join(root, 'data/acrender/f1/88_Porsche/id.json')));
  assert.ok(fs.existsSync(path.join(root, 'data/acrender/f1/08_Porsche/id.json')) && fs.existsSync(path.join(root, 'data/acrender/f1/autre/id.json')));
});
