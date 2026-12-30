'use strict';
// Musique du joueur : reglage transmis au jeu, appli dont on regle le son, puis le panneau avec un faux Assetto Corsa
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const L = require('../app/lib/lecteur'), P = require('../app/lib/partage'), { GLOBALES } = require('../app/lib/donnees/touches');

test('reglage transmis a chaque partie, jamais pendant les photos', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-lec-')); fs.mkdirSync(path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA'), { recursive: true });
  const lu = o => { P.ouvrir(ac, o); return fs.readFileSync(P.fichierPartie(ac), 'utf8'); };
  let actif = true; L.init({ actif: () => actif, port: 9001 });
  for (const o of [{ track: 'spa', car: 'x' }, { online: true }]) assert.match(lu(o), /^LECTEUR=1\r\nPORT=9001\r\n/m);
  assert.doesNotMatch(lu({ track: 'spa', photos: true }), /LECTEUR/); assert.doesNotMatch(lu({ mode: 'photo' }), /LECTEUR/);
  actif = false; assert.doesNotMatch(lu({ track: 'spa' }), /LECTEUR/);
});

test('appli de musique reconnue d\'apres la source de Windows', async () => {
  for (const [s, p] of [['Spotify.exe', 'Spotify'], ['SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify', 'Spotify'], ['AppleInc.AppleMusicWin_nzyj5cx40ttqe!App', 'AppleMusic'], ['Chrome', 'chrome'], ['Brave._crx_cinhimbnkk', 'brave'], ['MSEdge', 'msedge'], ['308046B0AF4A39CB', 'firefox'], ['foobar2000.exe', 'foobar2000']]) assert.strictEqual(L.programmes(s)[0], p, s);
  for (const s of ['Apple', 'AppleInc.AppleMusicWin_nzyj5cx40ttqa!App']) assert.strictEqual(L.programmes(s)[1], 'AMPLibraryAgent', s);
  for (const s of ['inconnu', '', undefined]) { const p = L.programmes(s); assert.ok(p.includes('AMPLibraryAgent') && p.includes('Spotify') && !p.includes('chrome')); }
  if (process.platform !== 'win32') assert.deepStrictEqual(await L.volume('inconnu', 5), { ok: false });
});

test('morceau en cours : la pochette et le titre viennent du launcher', () => {
  if (process.platform !== 'win32') assert.deepStrictEqual(L.titre(), { ok: false, absent: true });
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'app', 'lib', 'titre.ps1')).subarray(0, 3).equals(Buffer.from([0xEF, 0xBB, 0xBF])), 'BOM : sans lui PowerShell lit mal les accents');
});

test('memes noms de touches dans le jeu et dans le launcher', () => {
  const lua = fs.readFileSync(path.join(__dirname, '..', 'lua', 'Gaby_Strategie_IA', 'lecteur.lua'), 'utf8');
  const jeu = [...lua.matchAll(/'(Musique [a-z ]+)'/g)].map(m => 'gaby.f1e/' + m[1]).sort();
  assert.deepStrictEqual(GLOBALES.find(g => g.titre === 'Ta musique').actions.flatMap(a => a.touches.map(t => t.sect)).sort(), jeu); assert.strictEqual(jeu.length, 5);
});

test('panneau en jeu', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'lecteur_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
