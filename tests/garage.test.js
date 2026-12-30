'use strict';
// Menu d'avant la piste (garage.lua) : le reglage du launcher arrive jusqu'au jeu, dans tous les modes
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const Apps = require('../app/lib/apps');

test('GARAGE : oui par defaut, non si choisi', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-garage-')), dir = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const lu = garage => { Apps.writeAiConfig(ac, { track: 'spa', car: 'x', garage }); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8').match(/^GARAGE=(.*)\r$/m)[1]; };
  assert.deepStrictEqual([undefined, true, false].map(lu), ['1', '1', '0']);
});
test('chaque mode envoie le reglage', () => {
  for (const f of ['serveur/lancement.js', 'serveur/chrono.js', 'v2/course-perso.js', 'v2/endurance-mode.js']) assert.match(fs.readFileSync(path.join(__dirname, '../app/lib', f), 'utf8'), /writeAiConfig\(CFG\.acRoot, \{[^\n]*garage: /, f);
});
