'use strict';
// Direction de course : correctifs poses dans les applis du jeu et reglages envoyes a l'appli Lua.
// La logique elle-meme (jaunes, VSC) se teste avec : luajit tests/lua/direction_test.lua
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Apps = require('../app/lib/apps');
const CR = require('../app/lib/categories/rules');

// squelettes reduits aux lignes que les correctifs cherchent
const FIA = ['local virtualSafetyCarEnabled = true', 'local VscSpeedLimit = 150', 'local minVscDuration = 25', 'local safetyCarEnabled = false', 'local vscActiveTimer = 0', 'local vscActive = false',
  'local additionalTime = 0', 'local vscDuration = nil', 'function SetGreenFlagConditions()', 'end', 'function PollMechanicalFailureAppForAnyRetirement(dt)', 'end',
  'function ManageTriggeringVscAndSafetyCars(dt)', '  vscActive = true', 'end', ''];
const LB = ['        if f1eSc > 0 then', "            flag_text = f1eSc == 2 and 'VIRTUAL SAFETY CAR' or 'SAFETY CAR'; flag_background = colors.YELLOW; flagtext_color = colors.BLACK", '        elseif F1E_ovUntil then', '        end', '-- F1E_CMRT_V14', ''];

for (const nl of ['\n', '\r\n']) {
  test('correctifs Nuzzi FIA et bandeau CMRT, une seule fois (' + JSON.stringify(nl) + ')', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-dc-'));
    const fia = path.join(root, 'apps/lua/Nuzzis_FIA_App/Nuzzis_FIA_App.lua'), lb = path.join(root, 'apps/lua/CMRT-Complete-HUD/leaderboard/first.lua');
    for (const [f, l] of [[fia, FIA], [lb, LB]]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, l.join(nl)); }
    const r = Apps.applyF1Rules(root, { drsLap: 3, sc: false, vsc: true });
    assert.ok(r.dcFix.ok && r.dcFix.changed); assert.strictEqual(r.cmrt.direction, 'modifié');
    const a = fs.readFileSync(fia, 'utf8'), b = fs.readFileSync(lb, 'utf8');
    // la direction de course passe avant tout le reste de la fonction
    assert.ok(a.indexOf('F1E_DC') > a.indexOf('function ManageTriggering') && a.indexOf('F1E_DC') < a.indexOf('F1E_RED'));
    assert.match(b, /elseif [^\n]*gabyStrat\.dcText/);
    if (nl === '\r\n') assert.ok(!/[^\r]\n/.test(a) && !/[^\r]\n/.test(b));
    Apps.applyF1Rules(root, { drsLap: 3, sc: false, vsc: true });
    assert.strictEqual(fs.readFileSync(fia, 'utf8'), a); assert.strictEqual(fs.readFileSync(lb, 'utf8'), b);
  });
}

test('reglages envoyes a l\'appli en jeu', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-dc-'));
  const dir = path.join(root, 'apps/lua/Gaby_Strategie_IA'); fs.mkdirSync(dir, { recursive: true });
  const read = o => { Apps.writeAiConfig(root, o); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8'); };
  assert.match(read({ vsc: true }), /^VSC=1\r?$/m);
  assert.match(read({ vsc: false }), /^VSC=0\r?$/m);
  assert.match(read({ vsc: true }), /^DC_ONLY=0\r?$/m);
  assert.match(read({ vsc: true, dcOnly: true }), /^DC_ONLY=1\r?$/m);
});

test('regle full course yellow : endurance et GT, active par defaut et modifiable', () => {
  for (const cat of ['endurance', 'gt']) {
    assert.strictEqual(CR.values(cat, {}).fcy, true);
    assert.strictEqual(CR.values(cat, { catRules: { [cat]: { fcy: false } } }).fcy, false);
  }
  assert.ok(!('fcy' in CR.values('f1', {})));
});
