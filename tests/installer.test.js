'use strict';
// « Installer un mod » : reconnaissance, choix de la voiture, installation sans perdre les livrees du joueur, retrait
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const D = require('../app/lib/telegram/depot');
const IN = require('../app/lib/telegram/install');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'depot-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const put = (root, map) => { for (const [f, t] of Object.entries(map)) { const p = path.join(root, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); } return root; };
const dirOf = map => put(path.join(tmp, 'd' + (++n)), map);
const car = (id, skins, v) => Object.assign({ [`content/cars/${id}/${id}.kn5`]: v || 'v1', [`content/cars/${id}/data.acd`]: 'x', [`content/cars/${id}/ui/ui_car.json`]: `{"name":"Voiture ${id}"}` },
  Object.fromEntries((skins || []).flatMap(s => [[`content/cars/${id}/skins/${s}/ui_skin.json`, '{"skinname":"' + s + '"}'], [`content/cars/${id}/skins/${s}/${id}_body.dds`, v || 'v1'], [`content/cars/${id}/skins/${s}/ac_crew.dds`, 'x']])));
const ac = () => dirOf(Object.assign({}, car('rss_a', ['88_gaby', 'base']), car('vrc_b', ['z']), { 'content/tracks/spa/spa.kn5': 'x', 'content/tracks/spa/ui/ui_track.json': '{"name":"Spa"}' }));
const read = (r, f) => fs.readFileSync(path.join(r, f), 'utf8');
const by = (an, t) => an.items.filter(i => i.type === t);
const go = async (map, root, title, opts) => { const stage = dirOf(map), an = await D.inspect(stage, root, title); return { an, r: D.install(an, root, an.items.filter(i => !i.off).map(i => i.key), { title }, typeof opts === 'function' ? opts(an) : opts) }; };

test('voiture neuve, circuit, appli, polices et reglages CSP d\'une seule archive', async () => {
  const root = ac();
  const { an, r } = await go(Object.assign(car('neuve', ['a']), { 'content/tracks/monza/monza.kn5': 'x', 'content/tracks/monza/ui/ui_track.json': '{"name":"Monza"}', 'content/fonts/police.txt': 'f',
    'apps/lua/MonAppli/manifest.ini': '[ABOUT]', 'apps/lua/MonAppli/MonAppli.lua': 'x', 'extension/config/cars/neuve.ini': 'c', 'lisezmoi.txt': 'x' }), root, 'pack.zip');
  assert.deepStrictEqual(an.items.map(i => i.type).sort(), ['app', 'car', 'files', 'files', 'track']);
  assert.deepStrictEqual(r.errors, []);
  for (const f of ['content/cars/neuve/data.acd', 'content/tracks/monza/monza.kn5', 'content/fonts/police.txt', 'apps/lua/MonAppli/MonAppli.lua', 'extension/config/cars/neuve.ini']) assert.ok(fs.existsSync(path.join(root, f)), f);
  for (const rec of r.done) IN.remove(JSON.parse(JSON.stringify(rec)), root);
  for (const f of ['content/cars/neuve/data.acd', 'content/tracks/monza/monza.kn5', 'content/fonts/police.txt', 'apps/lua/MonAppli/MonAppli.lua', 'extension/config/cars/neuve.ini']) assert.ok(!fs.existsSync(path.join(root, f)), f + ' retire');
});

test('mise a jour d\'une voiture : les livrees du joueur restent, celles de l\'archive seulement si on les demande', async () => {
  const root = ac(), skins = () => fs.readdirSync(path.join(root, 'content/cars/rss_a/skins')).sort();
  const { an, r } = await go(car('rss_a', ['base', 'origine'], 'v2'), root);
  assert.strictEqual(an.items[0].mySkins, 2);
  assert.strictEqual(read(root, 'content/cars/rss_a/rss_a.kn5'), 'v2');
  assert.deepStrictEqual(skins(), ['88_gaby', 'base']);
  assert.strictEqual(read(root, 'content/cars/rss_a/skins/base/rss_a_body.dds'), 'v1');
  put(root, { 'content/cars/rss_a/skins/ajoutee/ui_skin.json': '{}' });
  const rm = IN.remove(r.done[0], root);
  assert.ok(rm.restored);
  assert.strictEqual(read(root, 'content/cars/rss_a/rss_a.kn5'), 'v1');
  assert.deepStrictEqual(skins(), ['88_gaby', 'ajoutee', 'base']);
  const b = await go(car('rss_a', ['base', 'origine'], 'v3'), root, null, a => ({ [a.items[0].key]: { skins: true } }));
  assert.deepStrictEqual(skins(), ['88_gaby', 'ajoutee', 'base', 'origine']);
  assert.strictEqual(read(root, 'content/cars/rss_a/skins/base/rss_a_body.dds'), 'v3');
  IN.remove(b.r.done[0], root);
  assert.deepStrictEqual(skins(), ['88_gaby', 'ajoutee', 'base']);
});

test('livree : voiture lue dans les dossiers, devinee par les textures, ou choisie', async () => {
  const root = ac();
  const a = await go({ 'content/cars/rss_a/skins/#44 Été [2026]/livery.png': 'x' }, root);
  assert.strictEqual(by(a.an, 'skin')[0].car, 'rss_a');
  assert.ok(fs.existsSync(path.join(root, 'content/cars/rss_a/skins/#44 Été [2026]/livery.png')));
  // archive sans aucun dossier : le nom de l'archive devient celui de la livree
  const b = await go({ 'preview.jpg': 'x', 'VRC_B_Body.dds': 'x', 'ac_crew.dds': 'x' }, root, 'Porsche 88.zip');
  assert.deepStrictEqual([by(b.an, 'skin')[0].id, by(b.an, 'skin')[0].car, by(b.an, 'skin')[0].guessed], ['Porsche 88', 'vrc_b', true]);
  assert.ok(fs.existsSync(path.join(root, 'content/cars/vrc_b/skins/Porsche 88/VRC_B_Body.dds')));
  const map = { 'mystere/livery.png': 'x', 'mystere/inconnue.dds': 'x' };
  const c = await D.inspect(dirOf(map), root);
  assert.deepStrictEqual([c.items[0].mode, c.ok], ['needsCar', true]);
  assert.throws(() => D.install(c, root, [c.items[0].key]), /choisis sa voiture/);
  assert.throws(() => D.install(c, root, [c.items[0].key], null, { [c.items[0].key]: { car: '../../x' } }), /pas installée/);
  D.install(c, root, [c.items[0].key], null, { [c.items[0].key]: { car: 'vrc_b' } });
  assert.ok(fs.existsSync(path.join(root, 'content/cars/vrc_b/skins/mystere/livery.png')));
});

test('livree deja la : sauvegardee, puis remise au retrait', async () => {
  const root = ac();
  const { r } = await go({ 'cars/rss_a/skins/base/ui_skin.json': '{"skinname":"Neuve"}' }, root);
  assert.match(read(root, 'content/cars/rss_a/skins/base/ui_skin.json'), /Neuve/);
  IN.remove(r.done[0], root);
  assert.match(read(root, 'content/cars/rss_a/skins/base/ui_skin.json'), /"base"/);
});

test('physique ou sons seuls : poses par-dessus, jamais a la place de la voiture', async () => {
  const root = ac();
  const { an, r } = await go({ 'rss_a/data.acd': 'neuf', 'rss_a/sfx/rss_a.bank': 'son' }, root);
  assert.deepStrictEqual(an.items.map(i => [i.type, i.mode]), [['carext', 'merge']]);
  assert.strictEqual(read(root, 'content/cars/rss_a/data.acd'), 'neuf');
  assert.ok(fs.existsSync(path.join(root, 'content/cars/rss_a/rss_a.kn5')));
  IN.remove(r.done[0], root);
  assert.strictEqual(read(root, 'content/cars/rss_a/data.acd'), 'x');
  const w = await D.inspect(dirOf({ 'cars/absente/data.acd': 'x' }), root);
  assert.deepStrictEqual([w.ok, w.waitBase], [false, true]);
});

test('voiture sans son dossier : elle retrouve son vrai nom par ses sons', async () => {
  const an = await D.inspect(dirOf({ 'x.kn5': 'x', 'data.acd': 'x', 'sfx/rss_z.bank': 'x', 'ui/ui_car.json': '{"name":"Z"}' }), ac(), 'telechargement (3).zip');
  assert.deepStrictEqual(an.items.map(i => [i.type, i.id, i.name]), [['car', 'rss_z', 'Z']]);
});

test('programmes jamais copies, Custom Shaders Patch laisse a Content Manager', async () => {
  const root = ac();
  const { an } = await go(Object.assign(car('neuve'), { 'content/cars/neuve/installe.exe': 'x', 'setup.bat': 'x' }), root);
  assert.deepStrictEqual(an.refused.sort(), ['installe.exe', 'setup.bat']);
  assert.ok(!fs.existsSync(path.join(root, 'content/cars/neuve/installe.exe')));
  const p = await D.inspect(dirOf({ 'dwrite.dll': 'x', 'extension/config/x.ini': 'x' }), root);
  assert.ok(!p.ok); assert.match(p.problems[0], /Content Manager/);
  const v = await D.inspect(dirOf({ 'vacances/photo.jpg': 'x' }), root);
  assert.ok(!v.ok); assert.match(v.problems[0], /Rien d'installable/);
});

test('deux versions du meme mod : une seule cochee', async () => {
  const an = await D.inspect(dirOf(Object.assign({}, ...['A', 'B'].map(o => Object.fromEntries(Object.entries(car('neuve')).map(([k, v]) => ['Option ' + o + '/' + k, v]))))), ac());
  assert.deepStrictEqual(an.items.map(i => [!!i.off, i.variant]), [[false, true], [true, true]]);
  assert.strictEqual(new Set(an.items.map(i => i.key)).size, 2);
});

test('archive rangee dans une archive', async () => {
  const src = dirOf(car('neuve')), stage = path.join(tmp, 'd' + (++n));
  fs.mkdirSync(stage);
  cp.execFileSync('python3', ['-c', 'import shutil,sys; shutil.make_archive(sys.argv[1],"zip",sys.argv[2])', path.join(stage, 'dedans'), src]);
  const an = await D.inspect(stage, ac());
  assert.deepStrictEqual(an.items.map(i => i.id), ['neuve']);
});

test('chemins deposes : rien ne sort du dossier d\'attente', () => {
  assert.strictEqual(D.relPath('a/b\\c.dds'), path.join('a', 'b', 'c.dds'));
  for (const p of ['../x', 'a/../../x', 'C:\\x', '', 'a/b:c', 'a/. ']) assert.strictEqual(D.relPath(p), null, p);
});

test('depot complet par le moteur : envoi, verification, accord, installation, retrait', async () => {
  const root = ac(), http = require('http');
  const T = require('../app/lib/telegram')({ data: path.join(tmp, 'data'), cfg: () => ({ acRoot: root }), worker: { onEvent() {}, state: () => 'off', findPython: async () => null, stop() {} } });
  const srv = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'); T.handle(q, s, u.pathname, u); }).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const call = async (p, body) => (await fetch('http://127.0.0.1:' + srv.address().port + p, body === undefined ? {} : { method: 'POST', body: body instanceof Buffer ? body : JSON.stringify(body) })).json();
  try {
    const { job } = await call('/tg/depot', { title: 'neuve', total: 100 });
    assert.match((await call('/tg/depot-fichier?job=' + job + '&chemin=' + encodeURIComponent('../../x'), Buffer.from('x'))).error, /refusé/);
    for (const [f, t] of Object.entries(car('neuve', ['a']))) assert.ok((await call('/tg/depot-fichier?job=' + job + '&chemin=' + encodeURIComponent(f), Buffer.from(t))).ok);
    await call('/tg/depot-fin', { job });
    let j; for (let i = 0; i < 50 && (!j || j.state === 'verify'); i++) { await new Promise(r => setTimeout(r, 20)); j = (await call('/tg/jobs'))[0]; }
    assert.strictEqual(j.state, 'ready', j.error);
    assert.ok(!fs.existsSync(path.join(root, 'content/cars/neuve')), 'rien avant l\'accord');
    const st = await call('/tg/install', { job, pick: [j.analysis.items[0].key] });
    assert.strictEqual(st.jobs[0].state, 'done');
    assert.ok(fs.existsSync(path.join(root, 'content/cars/neuve/neuve.kn5')));
    assert.deepStrictEqual(fs.readdirSync(path.join(root, '_ac_paddock_depot')), []);
    await call('/tg/remove', { type: 'car', id: 'neuve', at: st.history[0].at });
    assert.ok(!fs.existsSync(path.join(root, 'content/cars/neuve')));
  } finally { srv.close(); }
});
