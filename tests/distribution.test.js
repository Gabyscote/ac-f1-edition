'use strict';
// Ce qui part chez les joueurs : rien de personnel, rien qui appartienne a quelqu'un d'autre
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const Store = require('../app/lib/store');

test('nouveau joueur : pilote neutre, ecran de bienvenue a passer', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-neuf-')), s = new Store(dir);
  const p = s.profile();
  assert.deepStrictEqual([p.name, p.tokens, p.accueil, s.listSaves()], ['Pilote', [], false, []]);
  fs.rmSync(dir, { recursive: true });
});

test('fichiers livres : ni adresse, ni dossier personnel, ni voix, ni musique ou mod d\'un autre', t => {
  const r = cp.spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) return t.skip('pas un depot git');
  const files = r.stdout.split('\0').filter(f => f && !f.startsWith('tests/') && !f.startsWith('.github/') && fs.existsSync(path.join(ROOT, f)));
  const sons = ['app/assets/radio_in.wav', 'app/assets/radio_out.wav', 'app/ui/presentation/musique.mp3', 'lua/Gaby_Strategie_IA/bip.wav'];
  assert.deepStrictEqual(files.filter(f => /\.(wav|mp3|ogg|mp4|bank|kn5|dds|acd|zip|7z|rar|exe|dll)$/i.test(f)).sort(), sons);
  assert.deepStrictEqual(files.filter(f => /(^|\/)(profile|settings|config)\.json$|^data\/|^app\/data\//.test(f)), []);
  for (const f of files.filter(f => /\.(js|lua|json|html|css|md|txt|ini|py|cs|ps1|cmd|bat)$/i.test(f))) {
    const m = /[\w.]+@(gmail|hotmail|outlook|yahoo|orange|free)\.\w+|[A-Z]:[\\/]+Users[\\/]+\w+|\bA:[\\/]+\w+/i.exec(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    assert.ok(!m, f + ' : ' + (m && m[0]));
  }
});

test('aucun dossier « data » dans app : le bouton Mettre a jour de la 2.0.0 ne copie pas les dossiers de ce nom', () => {
  const vus = fs.readdirSync(path.join(ROOT, 'app'), { recursive: true, withFileTypes: true }).filter(d => d.isDirectory() && d.name === 'data' && d.parentPath !== path.join(ROOT, 'app'));
  assert.deepStrictEqual(vus.map(d => d.parentPath), []);
});

test('nouveau joueur : la bienvenue passe avant la question des categories', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'app', 'ui', 'js', 'ecrans', 'accueil.js'), 'utf8');
  const demandes = async accueil => {
    const vus = [], cat = { id: 'f1', name: 'Formule 1', ask: true, modes: [] };
    const c = require('vm').createContext({ window: { addEventListener() {} }, STATE: { profile: { accueil } }, ASKED_CATS: false, location: { hash: '#/' }, drawCats() {}, catList: async () => [cat], tabCats: () => [cat], catById: () => cat,
      catTheme() { throw new Error('fin'); }, safe: f => f(), askCatsModal: () => vus.push('categories'), setTimeout: f => f() });
    require('vm').runInContext(src, c);
    await assert.rejects(c.renderCatHome('f1'), /fin/);
    return vus;
  };
  assert.deepStrictEqual(await demandes(false), []);
  assert.deepStrictEqual(await demandes(true), ['categories']);
});

test('nouveau joueur : la verification de l\'installation ne s\'ouvre qu\'une fois', () => {
  const ouverts = [], el = () => ({ append() {}, remove() {} });
  const c = require('vm').createContext({ STATE: { cm: true, profile: { accueil: true }, diagnostic: { items: [] } }, localStorage: { getItem: () => null, setItem() {} }, h: el, window: { addEventListener() {} },
    document: { querySelector: s => (s === '.overlay' && ouverts[0]) || null, body: { append: o => ouverts.push(o) } } });
  const src = fs.readFileSync(path.join(ROOT, 'app', 'ui', 'js', 'ecrans', 'diagnostic.js'), 'utf8');
  require('vm').runInContext(src, c);
  // apres la bienvenue, puis par la page d'accueil redessinee
  c.firstRunCheck(); c.firstRunCheck();
  assert.strictEqual(ouverts.length, 1);
});
