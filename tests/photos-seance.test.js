'use strict';
// Seances de photos : plusieurs voitures par lancement du jeu, photo detouree, fond change sans refaire la photo
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
process.env.F1E_ATELIER = process.execPath + '|' + path.join(__dirname, 'aide', 'faux-atelier.js');
const Seance = require('../app/lib/photos/seance');
const Decor = require('../app/lib/photos/decor');
const Atelier = require('../app/lib/photos/atelier');
const AR = require('../app/lib/acrender');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-seance-')), ac = path.join(root, 'ac'), data = path.join(root, 'data');
const skinDir = (c, s) => path.join(ac, 'content/cars', c, 'skins', s);
const livree = (c, s, ext) => { fs.mkdirSync(skinDir(c, s), { recursive: true }); fs.writeFileSync(path.join(skinDir(c, s), 'preview.jpg'), 'origine'); if (ext) fs.writeFileSync(path.join(skinDir(c, s), 'ext_config.ini'), ext); };
const items = (...l) => l.map(skin => ({ skin }));
const sommeil = ms => new Promise(r => setTimeout(r, ms));
const lire = f => JSON.parse(fs.readFileSync(f, 'utf8'));
test.after(() => { Atelier.fermer(); fs.rmSync(root, { recursive: true, force: true }); });

// joue une seance : « jeu » recoit le travail ecrit pour Assetto Corsa et fait ce que ferait l'appli
let rendus = 0;
async function jouer(voitures, jeu) {
  Seance.preparer({ joueur: 'j', acRoot: ac, dataDir: data, dirOf: (c, s) => AR.dirOf(data, c, s), rendre: () => { rendus++; }, voitures: voitures.map(v => Object.assign({}, v, { items: v.items.map(i => Object.assign({ bandes: ['#112233', '#445566', '#778899'] }, i)) })) });
  const job = lire(path.join(ac, 'apps/lua/F1E_Rendu/job2.json'));
  assert.strictEqual(Seance.suivre(true), null);
  jeu(job, (l) => fs.writeFileSync(path.join(l.dossier, 'photo.json'), '{"ok":true,"sol":0.7}'), e => fs.writeFileSync(path.join(job.dossier, 'seance.json'), JSON.stringify(e)));
  for (let i = 0; i < 200; i++) { const b = Seance.suivre(false); if (b) return b; await sleepShort(); }
  throw new Error('seance jamais finie');
}
const sleepShort = () => sommeil(20);

test('plan : voitures reunies, livrees aux memes reglages ensemble, commentaires ignores', () => {
  Seance.oublierEchecs();
  livree('a', '1', '[TYRES]\nX = 1 ; note'); livree('a', '2', '; autre\r\n[TYRES]\r\nX=1'); livree('a', '3', '[DRIVER3D_MODEL]\nNAME=casque'); livree('b', '1');
  const p = Seance.plan([{ car: 'a', items: items('1', '2', '3') }, { car: 'b', items: items('1') }], skinDir, 12);
  assert.deepStrictEqual(p.map(v => [v.car, v.items.map(i => i.skin)]), [['a', ['1', '2']], ['a', ['3']], ['b', ['1']]]);
  assert.strictEqual(Seance.plan([{ car: 'a', items: items('1', '2', '3') }, { car: 'b', items: items('1') }], skinDir, 2).length, 2);
});

test('seance reussie : fichiers en place, apercu d\'origine garde, dossier temporaire et commande retires', async () => {
  Seance.oublierEchecs();
  const b = await jouer([{ car: 'a', cfg: '-', items: items('1', '2') }, { car: 'b', cfg: '-', items: items('1') }], (job, photo, fin) => {
    assert.strictEqual(job.voitures.length, 2);
    for (const v of job.voitures) v.livrees.forEach(photo);
    fin({ etat: 'fini' });
  });
  assert.deepStrictEqual([b.faites, b.ratees, b.erreur, rendus], [3, 0, null, 1]); // reglages du jeu remis une fois
  const d = AR.dirOf(data, 'a', '1'), id = lire(path.join(d, 'id.json'));
  assert.ok(AR.isReady(data, 'a', '1') && fs.existsSync(path.join(d, '000_a.jpg')) && fs.existsSync(path.join(d, 'thumb.jpg')));
  assert.strictEqual(id.fond, Decor.cle(['#112233', '#445566', '#778899']));
  assert.strictEqual(fs.readFileSync(path.join(data, 'preview_orig/a/1.jpg'), 'utf8'), 'origine');
  assert.notStrictEqual(fs.readFileSync(path.join(skinDir('a', '1'), 'preview.jpg'), 'utf8'), 'origine');
  assert.ok(!fs.existsSync(path.join(ac, 'apps/lua/F1E_Rendu/job2.json')) && !Seance.occupe());
});

test('photo ratee : l\'ancienne reste, et la voiture en cause est reprise seule puis laissee de cote', async () => {
  Seance.oublierEchecs();
  livree('RATE', '1'); livree('b', '2');
  const vieux = AR.dirOf(data, 'b', '2'); fs.mkdirSync(vieux, { recursive: true }); fs.writeFileSync(path.join(vieux, '000.jpg'), 'ancienne');
  const V = { car: 'RATE', cfg: '-', items: items('1') }, B = { car: 'b', cfg: '-', items: items('2') };
  // jeu referme aussitot : on recommence d'abord sans accuser personne, puis la grille est coupee en deux
  let b = await jouer([V, B], () => {});
  assert.strictEqual(Seance.plan([{ car: 'RATE', items: items('1') }, { car: 'b', items: items('2') }], skinDir, 12).length, 2);
  b = await jouer([V, B], () => {});
  assert.ok(b.ratees === 2 && /fermé avant la fin/.test(b.erreur));
  assert.strictEqual(fs.readFileSync(path.join(vieux, '000.jpg'), 'utf8'), 'ancienne');
  const file = [{ car: 'RATE', items: items('1') }, { car: 'b', items: items('2') }];
  assert.deepStrictEqual(Seance.plan(file, skinDir, 12).map(v => v.car), ['RATE']);
  for (let i = 0; i < 2; i++) { b = await jouer([V], (job, photo, fin) => { photo(job.voitures[0].livrees[0]); fin({ etat: 'fini' }); }); assert.match(b.erreur, /mal cadree/); }
  assert.deepStrictEqual(Seance.plan(file, skinDir, 12).map(v => v.car), ['b']);
});

test('fond : formes dans l\'image, meme dessin pour l\'ecran et les vignettes, signature qui suit la couleur', () => {
  const f = Decor.dessin(['#d5001c', '#1a1a1a', '#e8e8e8']);
  assert.ok(f.length >= 5 && f.every(x => x.p.length > 2 && /^#[0-9a-f]{6}$/.test(x.a) && /^#[0-9a-f]{6}$/.test(x.b)));
  assert.strictEqual(Decor.texte(['#d5001c', '#1a1a1a', '#e8e8e8']).split(';').length, f.length);
  assert.notStrictEqual(Decor.cle(['#d5001c']), Decor.cle(['#d5001d']));
});

test('nouvelle couleur : vignettes refaites sans ouvrir le jeu ; ancienne photo dans la file, photo detouree non, sauf si elle date des pneus lisses', () => {
  const r = path.join(root, 'fonds'), put = (f, t) => { f = path.join(r, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  put('ac/content/cars/1_acsprh_v2_driver_viewer/ui/ui_car.json', '{"name":"Viewer"}'); put('ac/content/cars/1_acsprh_v2_driver_viewer/skins/a/preview.jpg', 'x'); // pas une voiture : jamais dans la file
  put('ac/content/cars/gt/ui/ui_car.json', JSON.stringify({ name: 'GT', brand: 'Audi', class: 'race', year: 2020 }));
  for (const [s, v] of [['neuve', 10], ['ancienne', 9], ['inconnue', 10], ['floue', 10]]) {
    put(`ac/content/cars/gt/skins/${s}/preview.jpg`, 'x');
    for (const f of ['000.jpg', '000_a.jpg', 'status.json', 'resized.json']) put(`data/acrender/gt/${s}/${f}`, '{"state":"done"}');
    put(`data/acrender/gt/${s}/id.json`, JSON.stringify({ car: 'gt', skin: s, v, bands: ['#ff0000', '#880000', '#eeeeee'], fond: 'vieux', q: s === 'floue' ? undefined : 1 }));
  }
  put('data/couleurs_livrees.json', JSON.stringify({ cars: {}, skins: { 'gt/neuve': { src: 'x', hex: '#2040c0', share: 0.5, white: 0, hex2: '', share2: 0 } } }));
  for (const d of ['ac/content/tracks', 'docs/cfg']) fs.mkdirSync(path.join(r, d), { recursive: true });
  const code = `require('./app/lib/serveur/contenu').rescan(true);
    const { DATA } = require('./app/lib/serveur/etat'), F = require('./app/lib/serveur/photos'), AR = require('./app/lib/acrender');
    (async () => { await AR.indexFast(DATA); const q = F.renderBatchView(); const n = await F.majFonds(), n2 = await F.majFonds();
      console.log('RES' + JSON.stringify({ total: q.total, faites: q.done, n, n2, id: JSON.parse(require('fs').readFileSync(AR.dirOf(DATA, 'gt', 'neuve') + '/id.json')), decor: !!F.decorDe('gt', 'neuve'), vieux: F.decorDe('gt', 'ancienne') || null })); process.exit(0); })();`;
  const p = cp.spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: Object.assign({}, process.env, { F1E_DATA: path.join(r, 'data'), F1E_AC: path.join(r, 'ac'), F1E_DOCS: path.join(r, 'docs'), F1E_NO_LAUNCH: '1' }) });
  const m = /RES(.*)/.exec(p.stdout); assert.ok(m, p.stderr);
  const o = JSON.parse(m[1]);
  assert.deepStrictEqual([o.total, o.faites, o.n, o.n2, o.decor, o.vieux], [4, 2, 1, 0, true, null]);
  assert.strictEqual(o.id.fond, Decor.cle(o.id.bands));
});

test('seance_test.py : appli du jeu, cadrage identique pour une F1, une citadine et un camion', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('lupa absent');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'seance_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('PC eteint pendant une seance : reglages du jeu remis, sauf si une course a ete lancee depuis', () => {
  const r = path.join(root, 'coupure'), cfg = path.join(r, 'docs/cfg');
  for (const d of [cfg, path.join(r, 'data'), path.join(r, 'ac/content/cars'), path.join(r, 'ac/content/tracks')]) fs.mkdirSync(d, { recursive: true });
  const code = `const F = require('./app/lib/serveur/photos'), RI = require('./app/lib/raceini'), fs = require('fs'), p = require('path');
    const cfg = ${JSON.stringify(cfg)}, ini = p.join(cfg, 'race.ini'), garde = p.join(process.env.F1E_DATA, 'photos_reglages.json');
    const noms = n => RI.build({ track: 't', layout: '', date: '2024-06-21', hour: 16, weather: 'clear', weatherSeed: 'x', sessions: [{ type: 'R', laps: 9 }], entries: [0, 1].map(i => ({ model: 'a', skin: 'b', name: n + i })), base: {} }, {}).text;
    const essai = nom => { fs.writeFileSync(garde, JSON.stringify({ fichiers: [[ini, Buffer.from('MA COURSE').toString('base64')]] })); fs.writeFileSync(ini, noms(nom)); F.remettre(); return [fs.readFileSync(ini, 'utf8') === 'MA COURSE', fs.existsSync(garde)]; };
    // lumiere du filtre figee pendant la seance, puis remise ; un autre filtre n'est pas touche
    const dossier = p.join(process.env.F1E_AC, 'extension/config-ext/Pure LCS/scriptsettings'), filtre = p.join(dossier, 'C13AEGIS_ScriptSettings.ini'), txt = '[A]\\r\\nManual%20photo%20mode=false\\r\\nManual%20exposure=0.05\\r\\nX=1\\r\\n';
    fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(filtre, txt);
    fs.writeFileSync(p.join(cfg, 'video.ini'), '[POST_PROCESS]\\nFILTER=C13AEGIS\\n');
    const l = F.figerLumiere(); l.poser(); const pose = fs.readFileSync(filtre, 'utf8');
    fs.writeFileSync(garde, JSON.stringify({ fichiers: [], lumiere: { f: l.f, v: l.v } })); F.remettre();
    fs.writeFileSync(p.join(cfg, 'video.ini'), '[POST_PROCESS]\\nFILTER=default\\n');
    const lum = [pose === txt.replace('false', 'true').replace('0.05', '0.025'), fs.readFileSync(filtre, 'utf8') === txt, F.figerLumiere()];
    // textures des autres voitures en pleine definition pendant la seance
    const gen = p.join(cfg, 'extension', 'general.ini'), gtx = '[OPTIMIZATIONS_MEMORY]\\r\\nLIMIT_TEXTURES_MAIN_CAR=512\\r\\nLIMIT_TEXTURES_OTHER_CARS=1024 ; note\\r\\n';
    fs.mkdirSync(p.dirname(gen), { recursive: true }); fs.writeFileSync(gen, gtx);
    const d = F.pleineDefinition(); d.poser(); const net = fs.readFileSync(gen, 'utf8'), libre = F.pleineDefinition();
    fs.writeFileSync(garde, JSON.stringify({ fichiers: [], textures: { f: d.f, v: d.v } })); F.remettre();
    const tex = [net.includes('OTHER_CARS=0'), net.includes('MAIN_CAR=512'), libre, fs.readFileSync(gen, 'utf8') === gtx];
    console.log('RES' + JSON.stringify([essai('Photo '), essai('Pilote '), lum, tex])); process.exit(0);`;
  const p = cp.spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: Object.assign({}, process.env, { F1E_DATA: path.join(r, 'data'), F1E_AC: path.join(r, 'ac'), F1E_DOCS: path.join(r, 'docs'), F1E_NO_LAUNCH: '1' }) });
  const m = /RES(.*)/.exec(p.stdout); assert.ok(m, p.stderr);
  assert.deepStrictEqual(JSON.parse(m[1]), [[true, false], [false, false], [true, true, null], [true, true, null, true]]);
});
