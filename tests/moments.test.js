'use strict';
// « Moments forts » : une course simulee passe par le vrai code Lua, puis le launcher lit la liste, garde le replay et le rouvre.
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Game = require('../app/lib/game');
const MOMENTS = require('../app/lib/moments');

const ID = 1700000000, AT = new Date((ID + 600) * 1000);
const sansLua = cp.spawnSync('luajit', ['-v']).status !== 0;
function dossier() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-moments-')), d = path.join(root, 'apps/lua/Gaby_Strategie_IA/data/moments');
  for (const x of [d, path.join(root, 'docs/replay'), path.join(root, 'docs/out'), path.join(root, 'docs/cfg')]) fs.mkdirSync(x, { recursive: true });
  return { root, d, replay: path.join(root, 'docs/replay'), api: MOMENTS(() => root, () => path.join(root, 'docs'), path.join(root, 'launcher')) };
}
function course(o, id) {
  const f = path.join(o.d, id + '.json');
  fs.writeFileSync(f, JSON.stringify({ v: 1, id, track: 'monza', layout: '', car: 'v', marks: 1, list: [{ k: 'pass', t: 80, lap: 2, where: '', with: ['Bottas'], pos: 2 }, { k: 'hit', t: 90, lap: 2, where: '', with: ['Alonso'], sev: 2 }] }));
  const t = new Date((id + 600) * 1000); fs.utimesSync(f, t, t);
  const cr = path.join(o.replay, 'cr'); fs.writeFileSync(cr, 'replay ' + id); fs.utimesSync(cr, t, t);
}

test('en jeu : la course devient une liste juste, et le replay se place au bon instant', { skip: sansLua && 'luajit absent' }, () => {
  const o = dossier();
  const r = cp.spawnSync('luajit', [path.join(__dirname, 'lua/moments_test.lua'), path.join(o.root, 'apps/lua')], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const list = o.api.get(ID).list;
  assert.deepStrictEqual(list.map(m => m.k), ['start', 'pass', 'hit', 'wall', 'finish'], JSON.stringify(list, null, 1));
  const [start, pass, hit, wall] = list;
  assert.deepStrictEqual([start.from, start.pos], [4, 3]);
  assert.deepStrictEqual([pass.with, pass.pos], [['Bottas'], 2]);
  assert.deepStrictEqual([hit.with, hit.sev, hit.lost], [['Bottas'], 2, 2]);
  assert.ok(Math.abs(hit.t - 100) < 0.5 && Math.abs(wall.t - 140) < 0.5, 'instants : ' + hit.t + ', ' + wall.t);
  const out = Object.fromEntries(r.stdout.trim().split('\n').map(l => { const [k, ...v] = l.split('|'); return [k, v]; }));
  const place = (k, t) => { assert.strictEqual(+out[k][0], ID, k); assert.ok(Math.abs(out[k][1] - t) < 0.3, k + ' : ' + out[k][1] + ' au lieu de ' + t); assert.ok(out[k][2] < 15, k + ' : ' + out[k][2] + ' sauts'); };
  place('apres', pass.t - 7); place('encore', hit.t - 6); place('tronque', hit.t - 6); place('launcher', wall.t - 6);
  assert.deepStrictEqual(out.ouvert, ['1', '1', '0']);
  assert.match(out.efface[3], /effacé/);
});

test('resume TV : demande ecrite pour le jeu, puis extraits enchaines dans le replay', { skip: sansLua && 'luajit absent' }, async () => {
  const o = dossier(); course(o, ID); await o.api.keep();
  o.api.show(ID, 'tv', { acRoot: o.root, docsAc: path.join(o.root, 'docs') });
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(o.d, 'ouvrir.json'))).tv, 1);
  const r = cp.spawnSync('luajit', [path.join(__dirname, 'lua/resume_test.lua')], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('apres la course : le replay est garde, seulement les cinq derniers, sans toucher a ceux du joueur', async () => {
  const o = dossier();
  fs.writeFileSync(path.join(o.replay, 'mon plus beau tour.acreplay'), 'a moi');
  for (let k = 0; k < 7; k++) { course(o, ID + k * 10000); await o.api.keep(); }
  const races = o.api.list();
  assert.deepStrictEqual(races.map(r => r.replay), [true, true, true, true, true, false, false]);
  const files = fs.readdirSync(o.replay);
  assert.strictEqual(files.filter(f => /^AC Paddock/.test(f)).length, 5, files.join(', '));
  assert.ok(files.includes('mon plus beau tour.acreplay') && files.includes('cr') && !files.some(f => f.endsWith('_tmp')));
  assert.strictEqual(races[0].pass, 1); assert.strictEqual(races[0].hits, 1);
});

test('replay deja nomme par Content Manager : utilise tel quel, jamais efface', async () => {
  const o = dossier();
  course(o, ID); fs.unlinkSync(path.join(o.replay, 'cr'));
  const f = path.join(o.replay, '_autosave_v_monza.acreplay'); fs.writeFileSync(f, 'cm'); fs.utimesSync(f, AT, AT);
  await o.api.keep();
  assert.strictEqual(o.api.get(ID).replay, true);
  assert.deepStrictEqual(fs.readdirSync(o.replay), ['_autosave_v_monza.acreplay']);
});

test('un replay d\'une autre partie n\'est pas pris pour celui de la course', async () => {
  const o = dossier();
  course(o, ID);
  const t = new Date((ID + 90000) * 1000); fs.utimesSync(path.join(o.replay, 'cr'), t, t);
  await o.api.keep();
  assert.strictEqual(o.api.get(ID).replay, false);
  assert.throws(() => o.api.show(ID, 1, {}), /plus sur le PC/);
});

test('revoir un moment : demande ecrite pour le jeu, resultat en attente protege', async () => {
  const o = dossier(), docs = path.join(o.root, 'docs'), out = path.join(docs, 'out/race_out.json');
  course(o, ID); await o.api.keep();
  fs.writeFileSync(out, '{"players":[1]}'); fs.utimesSync(out, AT, AT);
  o.api.show(ID, 2, { acRoot: o.root, docsAc: docs });
  const d = JSON.parse(fs.readFileSync(path.join(o.d, 'ouvrir.json')));
  assert.deepStrictEqual([d.id, d.k, d.tv], [ID, 2, 0]);
  fs.writeFileSync(out, '{"players":[]}'); // le jeu ecrit un resultat vide en quittant le replay
  Game.finReplay(docs, true);
  const r = Game.readResults(docs, ID * 1000);
  assert.deepStrictEqual(r.players, [1]);
  assert.strictEqual(Math.round(r._mtime / 1000), ID + 600);
  assert.ok(!fs.existsSync(out + '.f1e_replay'));
});

test('replays ecrits par le jeu dans replay/temp : celui de la course, et il survit au menage du jeu', async () => {
  const o = dossier(), temp = path.join(o.replay, 'temp'); fs.mkdirSync(temp);
  course(o, ID); fs.unlinkSync(path.join(o.replay, 'cr'));
  const put = (n, s) => { const f = path.join(temp, n), t = new Date((ID + s) * 1000); fs.writeFileSync(f, n); fs.utimesSync(f, t, t); return f; };
  const R = put('AC_201226-212350_R_F1_ferrari_2018_S2_monza.acreplay', 600);
  put('AC_201226-212400_O_F1_ferrari_2018_S2_monza.acreplay', 610);
  await o.api.keep();
  fs.unlinkSync(R);
  const mine = fs.readdirSync(o.replay).filter(f => /^AC Paddock/.test(f));
  assert.strictEqual(mine.length, 1);
  assert.match(fs.readFileSync(path.join(o.replay, mine[0]), 'utf8'), /_R_/);
  assert.strictEqual(o.api.get(ID).replay, true);
});
