'use strict';
// Tour de cooldown : ce qui se passe apres l'arrivee ne change ni le classement, ni les temps, ni les penalites
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const Game = require('../app/lib/game');
const Apps = require('../app/lib/apps');

const tours = (car, temps) => temps.map(time => ({ car, time, cuts: 0 }));
const n = (k, t) => Array(k).fill(t);
const lire = (laps, extra) => Game.parseResults({ players: [{}, {}, {}], sessions: [Object.assign({ type: 3, lapsCount: 5, laps }, extra)] }, 3, { penaltyCar: 0 }).race;

test('un tour de cooldown boucle ne fait pas gagner la course', () => {
  // voiture 1 gagne ; le joueur (0), deuxieme, boucle un tour de plus ; la 2 a un tour de retard et boucle aussi son cooldown
  const r = lire([...tours(0, [...n(12, 90500), 140000]), ...tours(1, n(12, 90000)), ...tours(2, [...n(11, 99000), 150000])], { lapsCount: 12, lapstotal: [13, 12, 12] });
  assert.deepStrictEqual(r.rows.map(x => [x.car, x.laps, x.gap]), [[1, 12, ''], [0, 12, '+6.000'], [2, 11, '+1 tour']]);
  assert.strictEqual(r.rows[1].time, 12 * 90500);
  assert.strictEqual(r.leaderLaps, 12);
});

test('un tour de cooldown invalide n\'est pas une infraction', () => {
  const r = lire([...tours(0, n(5, 90000)), { car: 0, time: 95000, cuts: 3 }, ...tours(1, n(5, 90500))]);
  assert.strictEqual(r.penalty.infractions, 0);
});

test('course sans tour en trop, ou au temps : rien ne change', () => {
  const laps = [...tours(0, n(5, 90000)), ...tours(1, n(4, 113000)), ...tours(2, n(2, 90000))];
  assert.deepStrictEqual(lire(laps, { lapstotal: [5, 4, 2] }).rows.map(x => [x.car, x.laps, x.dnf]), [[0, 5, false], [1, 4, true], [2, 2, true]]);
  assert.deepStrictEqual(lire(laps, { lapsCount: 0 }).rows.map(x => x.laps), [5, 4, 2]);
});

test('HUD CMRT : classement fige et limites de piste muettes apres l\'arrivee', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cooldown-')), hud = path.join(root, 'apps/lua/CMRT-Complete-HUD');
  const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(hud, f)), { recursive: true }); fs.writeFileSync(path.join(hud, f), t); return () => fs.readFileSync(path.join(hud, f), 'utf8'); };
  const P = put('common/players.lua', ['local mod = {}', 'local function sort_table(to_sort)', '            return a.car.racePosition < b.car.racePosition', 'end', 'local function simple_sort(to_sort)',
    '        return a.car.racePosition < b.car.racePosition', 'end', '    return leaderboard_info.car.racePosition', 'return mod', ''].join('\r\n'));
  const L = put('limits/first.lua', ['    end', '', '    -- Layout: shift main element down when info bar is visible', '    local bar_h = 1', ''].join('\r\n'));
  const T = put('leaderboard/first.lua', ['local module = {}', 'function module.main()', '    local x = 1', 'end', 'return module', ''].join('\r\n'));
  const r = Apps.patchCmrt(root);
  assert.deepStrictEqual([r.arrivee, r.limites, r.tableau], ['modifié', 'modifié', 'modifié']);
  const p = P(), l = L(), moitie = p.split('else -- F1E_ORIGINE');
  assert.strictEqual((moitie[0].match(/f1ePlace\(/g) || []).length, 6); // la fonction, 2 comparaisons (2 fois chacune), la place
  assert.ok(!/f1ePlace/.test(moitie[1]), 'version d\'origine intacte');
  assert.match(l.split('else -- F1E_ORIGINE')[0], /isRaceFinished then show_info_bar = false end/);
  assert.ok(!/[^\r]\n/.test(p) && !/[^\r]\n/.test(l));
  const tb = T(), tm = tb.split('else -- F1E_ORIGINE');
  assert.match(tm[0], /function module\.main\(\)\r\n    do -- F1E_TABLEAU[\s\S]*gabyStrat\.tableau[\s\S]*then return end\r\n    end\r\n    local x = 1/);
  assert.ok(!/F1E_TABLEAU/.test(tm[1]), 'version d\'origine intacte');
  const again = Apps.patchCmrt(root);
  assert.deepStrictEqual([again.arrivee, again.limites, again.tableau, P(), L(), T()], ['ok', 'ok', 'ok', p, l, tb]);
});
