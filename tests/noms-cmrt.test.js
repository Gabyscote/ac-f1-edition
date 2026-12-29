'use strict';
// HUD CMRT : les noms trop longs (equipages d'endurance) sont raccourcis dans le classement et les secteurs
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const Apps = require('../app/lib/apps');
const PY = ['python3', 'python'].find(p => cp.spawnSync(p, ['-c', 'import lupa.luajit21']).status === 0);

const LIGNES = ['local module = {}', 'function module.main()', '    local playername = ""',
  '                playername = ac.getCarName(leaderboard[i].car.index)', '                playername = ac.getDriverName(leaderboard[i].car.index)',
  '                    line_text = ac.getDriverName(data_to_draw.car_index)', '                    line_text = ac.getCarName(data_to_draw.car_index)', 'end', 'return module', ''];
const poser = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-noms-')), hud = path.join(root, 'apps/lua/CMRT-Complete-HUD');
  for (const [d, l] of [['leaderboard', LIGNES], ['sectors', ['local sectors = {}', '    name_of_person_with_best_lap = ac.getDriverName(car_index)', 'return sectors', '']]]) { fs.mkdirSync(path.join(hud, d), { recursive: true }); fs.writeFileSync(path.join(hud, d, 'first.lua'), l.join('\r\n')); }
  return { root, lire: d => fs.readFileSync(path.join(hud, d, 'first.lua'), 'utf8') };
};

test('le classement mesure et dessine le nom raccourci, une seule fois, sans toucher la version d\'origine', () => {
  const h = poser(), r = Apps.patchCmrt(h.root).noms;
  assert.deepStrictEqual(r, { classement: 'modifié', secteurs: 'modifié' });
  const [corrige, origine] = h.lire('leaderboard').split('F1E_ORIGINE');
  assert.strictEqual(corrige.match(/= f1eNom\(ac\.get(Driver|Car)Name\(/g).length, 4);
  assert.ok(!/f1eNom/.test(origine));
  assert.match(h.lire('sectors'), /best_lap = f1eNom\(ac\.getDriverName\(car_index\)\)/);
  const avant = h.lire('leaderboard');
  assert.deepStrictEqual(Apps.patchCmrt(h.root).noms, { classement: 'ok', secteurs: 'ok' });
  assert.strictEqual(h.lire('leaderboard'), avant);
});

test('noms raccourcis : premier pilote, initiale, puis coupe', { skip: !PY && 'lupa absent' }, () => {
  const h = poser(); Apps.patchCmrt(h.root);
  const code = h.lire('sectors').match(/local f1eNoms = [\s\S]*?\r?\nend\r?\n/)[0];
  const cas = { 'Rafael Fischer': 'Rafael Fischer', 'Sebastien Bourdais, Renger Van der Zande, Scott Dixon': 'S. Bourdais', 'Marcos Flack, Rylan Gray': 'Marcos Flack',
    'Élodie Vandenbrouckère': 'É. Vandenbrouck…', 'Jean-Baptiste Simmenauer': 'J. Simmenauer', 'Andrea Kimi Antonelli': 'A. Kimi Antonel…', '': '' };
  const py = 'import sys,json\nfrom lupa.luajit21 import LuaRuntime\nd=json.loads(sys.stdin.buffer.read())\nf=LuaRuntime().execute(d["c"]+"\\nreturn f1eNom")\nsys.stdout.buffer.write(json.dumps([f(n) for n in d["n"]]).encode())';
  const r = cp.spawnSync(PY, ['-c', py], { input: JSON.stringify({ c: code, n: Object.keys(cas) }), encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout), Object.values(cas));
});
