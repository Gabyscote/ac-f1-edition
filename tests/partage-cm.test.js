'use strict';
// Separation d'avec Content Manager : les applis corrigees par le launcher redeviennent celles d'origine hors d'une partie AC Paddock
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const Apps = require('../app/lib/apps');
const P = require('../app/lib/partage');

const FIA = ['local virtualSafetyCarEnabled = true', 'local VscSpeedLimit = 150', 'local minVscDuration = 25', 'local safetyCarEnabled = true', 'local vscActiveTimer = 0', 'local vscActive = false',
  'local additionalTime = 0', 'local vscDuration = nil', 'function SetGreenFlagConditions()', 'end', 'function PollMechanicalFailureAppForAnyRetirement(dt)', 'end',
  'function ManageTriggeringVscAndSafetyCars(dt)', '  vscActive = true', 'end', 'function Etat() return safetyCarEnabled end', '-- fin sans retour a la ligne'].join('\r\n');
const FLAGS = ['local module = {}', 'function module.main(race_flag)', '    if race_flag == 1 then', '        return 1', '    elseif race_flag == ac.FlagType.Caution then', '        return 2', '    end', 'end', 'return module', ''].join('\n');
const HUD = ['Dt = 0', 'Time = 0', 'APPS = {', '    penalty     = "CMRT Penalty",', '}', "local penalty = require('penalty.first')", 'function penaltyHide(dt) end', ''].join('\n');
const WIN = n => '[WINDOW_...]\nNAME = ' + n + '\nFUNCTION_MAIN = ' + n.split(' ').pop().toLowerCase() + 'Main\nSIZE = 10, 10\n';
const MANIF = '[ABOUT]\nNAME = CMRT\n\n' + WIN('CMRT Penalty') + '\n' + WIN('CMRT Dragy') + '\n';
const MENU = '[ABOUT]\r\nNAME = FIA\r\n\r\n[WINDOW_...]\r\nID = main\r\nNAME = FIA\r\n\r\n[WINDOW_...]\r\nID = settings\r\nNAME = Setup\r\n';

function jeu() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cm-'));
  const f = rel => path.join(root, 'apps/lua', rel);
  const put = (rel, txt) => { fs.mkdirSync(path.dirname(f(rel)), { recursive: true }); fs.writeFileSync(f(rel), txt); };
  put('Nuzzis_FIA_App/Nuzzis_FIA_App.lua', FIA); put('Nuzzis_FIA_App/manifest.ini', MENU);
  put('CMRT-Complete-HUD/flags/first.lua', FLAGS); put('CMRT-Complete-HUD/CMRT-Complete-HUD.lua', HUD); put('CMRT-Complete-HUD/manifest.ini', MANIF);
  fs.mkdirSync(f('Gaby_Strategie_IA'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, '../lua/Gaby_Strategie_IA/tour.lua'), f('Gaby_Strategie_IA/tour.lua'));
  return { root, f, put, read: rel => fs.readFileSync(f(rel), 'utf8') };
}
const lancer = j => { Apps.applyF1Rules(j.root, { drsLap: 3, sc: false, vsc: true }); Apps.writeAiConfig(j.root, { track: 'montreal', car: 'f1_2018' }); };

test('fichiers Lua : les deux versions cote a cote, origine intacte, relancer ne change rien', () => {
  const j = jeu(); lancer(j);
  for (const [rel, orig] of [['Nuzzis_FIA_App/Nuzzis_FIA_App.lua', FIA], ['CMRT-Complete-HUD/flags/first.lua', FLAGS]]) {
    const p = P.parts(j.read(rel));
    assert.strictEqual(p.origine, orig, rel); assert.match(p.corrige, /F1E_/);
  }
  assert.match(P.lire(j.f('Nuzzis_FIA_App/Nuzzis_FIA_App.lua')), /safetyCarEnabled = false/);
  const a = j.read('Nuzzis_FIA_App/Nuzzis_FIA_App.lua'), b = j.read('CMRT-Complete-HUD/CMRT-Complete-HUD.lua');
  lancer(j);
  assert.strictEqual(j.read('Nuzzis_FIA_App/Nuzzis_FIA_App.lua'), a); assert.strictEqual(j.read('CMRT-Complete-HUD/CMRT-Complete-HUD.lua'), b);
});

test('installation deja corrigee par une ancienne version : separee des le demarrage, retouches gardees', () => {
  const j = jeu(), rel = 'CMRT-Complete-HUD/flags/first.lua';
  const vieux = FLAGS.replace('return 2', 'return 2 -- F1E_CMRT_V14 retouche a la main');
  j.put(rel, vieux); j.put(rel + '.bak_f1e', FLAGS);
  j.put('Nuzzis_FIA_App/manifest.ini', MENU.slice(0, MENU.indexOf('[WINDOW_...]\r\nID = settings'))); j.put('Nuzzis_FIA_App/manifest.ini.bak_f1e_menu', MENU);
  j.put('CMRT-Complete-HUD/manifest.ini', MANIF.replace(WIN('CMRT Dragy'), '; F1E_CMRT_V14 : CMRT Dragy retire par AC F1 Edition (original : .bak_f1e)\n')); j.put('CMRT-Complete-HUD/manifest.ini.bak_f1e', MANIF);
  Apps.demarrage(j.root);
  assert.deepStrictEqual(P.parts(j.read(rel)), { corrige: vieux, origine: FLAGS });
  assert.strictEqual(j.read('Nuzzis_FIA_App/manifest.ini'), MENU); assert.strictEqual(j.read('CMRT-Complete-HUD/manifest.ini'), MANIF);
  // sans aucune sauvegarde : le fichier reste comme il est
  j.put(rel, vieux); fs.unlinkSync(j.f(rel + '.bak_f1e')); Apps.demarrage(j.root); assert.strictEqual(j.read(rel), vieux);
});

test('appli mise a jour par le joueur : sa nouvelle version devient l\'origine', () => {
  const j = jeu(), rel = 'CMRT-Complete-HUD/flags/first.lua'; lancer(j);
  const neuf = FLAGS.replace('return 1', 'return 1 -- v2'); j.put(rel, neuf); lancer(j);
  const p = P.parts(j.read(rel)); assert.strictEqual(p.origine, neuf); assert.match(p.corrige, /-- v2[^]*gabyStrat\.sc/);
});

test('manifestes : menus Nuzzi et Dragy retires pendant la partie, remis a la fin', () => {
  const j = jeu(); lancer(j);
  assert.ok(!/ID = settings/.test(j.read('Nuzzis_FIA_App/manifest.ini'))); assert.match(j.read('Nuzzis_FIA_App/manifest.ini'), /ID = main/);
  assert.ok(!/CMRT Dragy/.test(j.read('CMRT-Complete-HUD/manifest.ini')));
  lancer(j); Apps.demarrage(j.root);
  assert.strictEqual(j.read('Nuzzis_FIA_App/manifest.ini'), MENU); assert.match(j.read('CMRT-Complete-HUD/manifest.ini'), /CMRT Dragy/);
  for (const f of ['f1e_ia.ini', 'f1e_partie.ini']) assert.ok(!fs.existsSync(j.f('Gaby_Strategie_IA/' + f)), f);
  assert.ok(!fs.existsSync(j.f('Nuzzis_FIA_App/manifest.ini.f1e_partie.json')));
});

test('dans le jeu : corrige dans une partie du launcher, origine partout ailleurs', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const j = jeu(); lancer(j);
  const code = `
import sys, lupa.luajit21 as l
root, track, car, online = sys.argv[1:5]
L = l.LuaRuntime()
L.execute('''ac = { FolderID = { ACAppsLua = 1 }, FlagType = { Caution = 9 }, load = function(k) return k == "gabyStrat.sc" and 2 or 0 end, store = function() end }
function require() return {} end''')
g = L.globals()
g.ac.getFolder = lambda x: root + '/apps/lua'
g.ac.getSim = L.eval('function() return { isOnlineRace = %s } end' % online)
g.ac.getTrackID = lambda: track
g.ac.getCarID = lambda i: car
L.execute(open(root + '/apps/lua/Nuzzis_FIA_App/Nuzzis_FIA_App.lua', encoding='utf8', newline='').read())
flags = L.execute(open(root + '/apps/lua/CMRT-Complete-HUD/flags/first.lua', encoding='utf8', newline='').read())
L.execute(open(root + '/apps/lua/CMRT-Complete-HUD/CMRT-Complete-HUD.lua', encoding='utf8', newline='').read())
print(g.Etat(), flags.main(0), g.f1eMenuMain is not None, g.APPS.f1menu)
`;
  const run = (track, car, online) => { const r = cp.spawnSync(py, ['-c', code, j.root, track, car, online || 'false'], { encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr); return r.stdout.trim(); };
  const paddock = 'False 2 True CMRT Menu F1', origine = 'True None True None';
  assert.strictEqual(run('montreal', 'F1_2018'), paddock);
  assert.strictEqual(run('monza', 'f1_2018'), origine); assert.strictEqual(run('montreal', 'autre'), origine); assert.strictEqual(run('montreal', 'f1_2018', 'true'), origine);
  Apps.clearLauncherState(j.root, { online: true }); assert.strictEqual(run('monza', 'autre', 'true'), paddock); assert.strictEqual(run('monza', 'autre'), origine);
  Apps.demarrage(j.root); assert.strictEqual(run('montreal', 'f1_2018'), origine); // jeu ferme puis course lancee depuis Content Manager
});

test('feux de depart : ceux du jeu sont caches quand ceux du HUD sont allumes, dans une partie AC Paddock seulement', () => {
  const j = jeu(), orig = ['local function race_startup_animation()', '    if SemaphoresEnabled == false then return end', 'end', ''].join('\n');
  j.put('CMRT-Complete-HUD/fullscreen/first.lua', orig); lancer(j);
  const p = P.parts(j.read('CMRT-Complete-HUD/fullscreen/first.lua'));
  assert.strictEqual(p.origine, orig);
  assert.match(p.corrige, /^local f1eFeux = nil[^\n]*\nlocal function race_startup_animation\(\)\n    local f1eVoulu = SemaphoresEnabled ~= false\n[^\n]*disableExtraHUDElements, 'startingLights', f1eVoulu[^\n]*\n    if SemaphoresEnabled == false/);
});

test('feux et gong de CMRT : ils suivent le compte a rebours du depart apres le tour de formation', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const j = jeu();
  j.put('CMRT-Complete-HUD/fullscreen/first.lua', ['local mod = {}', 'local function race_startup_animation()', '    if SemaphoresEnabled == false then return end', '    local sim_info = ac.getSim()', '    VU = sim_info.timeToSessionStart', 'end', 'function mod.main() race_startup_animation() end', 'return mod', ''].join('\n'));
  j.put('CMRT-Complete-HUD/flags/first.lua', ['local module = {}', 'local prev_time_to_start, race_start_sound_played = 0, true', 'function module.main(race_flag)', '    local sim = ac.getSim()', '    local session_started, prev_session_started = true, false', '    VERT = false', '    if session_started and not prev_session_started then', '        VERT = true', '    end', '    if race_flag == 1 then', '        return 1', '    elseif race_flag == ac.FlagType.Caution then', '        return 2', '    end',
    '    local time_to_start = sim.timeToSessionStart', '    if time_to_start ~= nil and time_to_start > 0 and time_to_start <= 100 and prev_time_to_start > 100 then', '        if not race_start_sound_played then', '            race_start_sound_played = true', '            GONG = (GONG or 0) + 1', '        end', '    end', '    prev_time_to_start = time_to_start', 'end', 'return module', ''].join('\n'));
  lancer(j);
  const r = cp.spawnSync(py, ['-c', `
import sys, lupa.luajit21 as l
root = sys.argv[1]
L = l.LuaRuntime()
L.execute('''STORE = {}
SIM = { isOnlineRace = false, raceSessionType = 3, timeToSessionStart = -90000 }
ac = { FolderID = { ACAppsLua = 1 }, SessionType = { Race = 3 }, FlagType = { Caution = 9 }, load = function(k) return STORE[k] end, store = function(k, v) STORE[k] = v end, getSession = function() end, getCar = function() end,
  getSim = function() return SIM end, disableExtraHUDElements = function() end }
function require() return {} end''')
g = L.globals()
g.ac.getFolder = lambda x: root + '/apps/lua'
g.ac.getTrackID = lambda: 'montreal'
g.ac.getCarID = lambda i: 'f1_2018'
f = lambda n: L.execute(open(root + '/apps/lua/CMRT-Complete-HUD/' + n, encoding='utf8', newline='').read())
f('CMRT-Complete-HUD.lua'); full, flags = f('fullscreen/first.lua'), f('flags/first.lua')
def vu(v):
  if v is not None: L.execute("STORE['gabyStrat.feux'] = " + v)
  full.main(); flags.main(0); return [g.VU, g.GONG, L.eval("STORE['gabyStrat.feuxVus']")]
flags.main(0); assert g.VERT
L.execute("STORE['gabyStrat.grille'] = 1"); flags.main(0); assert not g.VERT, 'pas de bande verte pendant le tour de formation'
print(vu(None), vu('8000'), vu('80'), vu('-300'), vu("''"))
`, j.root], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim(), '[-90000, None, None] [8000, None, 1] [80, 1, 1] [-300, 1, 1] [-90000, 1, 1]');
});

test('HUD CMRT : le tour de formation n\'est ni « dernier tour » ni « meilleur tour »', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const j = jeu();
  // extraits de common/players.lua du HUD
  j.put('CMRT-Complete-HUD/common/players.lua', ['local mod, records, liste = {}, {}, {}', 'local function sort_table(to_sort)', '    return to_sort', 'end', 'local function simple_sort(l) return l end', 'function mod.update()', '    local leaderboard_to_return', '    local session = { leaderboard = JEU }', '        local out = {}', '        for i, c in ac.iterateCars.leaderboard() do', '            local t = {}', '            t.car = c', '            t.bestLapTimeMs = c.bestLapTimeMs', '            out[i] = t', '        end', '        liste = out',
    '        if session.leaderboard then', '            leaderboard_to_return = simple_sort(session.leaderboard)', '            liste = leaderboard_to_return', '        end',
    '            local car_data = liste[0].car', '            if car_data.isLastLapValid then', '                local old_best = records[0]', '                if old_best == nil or old_best <= 0 or car_data.previousLapTimeMs < old_best then', '                    records[0] = car_data.previousLapTimeMs', '                end', '            end',
    '        local last = ac.getCar(0).previousLapTimeMs', '        if last <= 0 then', '            local s = ac.getCar(0).lastSplits', '            for i=0, #s-1 do last = last + s[i] end', '        end', '        return last, records[0] or 0, liste[0].bestLapTimeMs', 'end', 'return mod', ''].join('\n'));
  lancer(j);
  const r = cp.spawnSync(py, ['-c', `
import sys, lupa.luajit21 as l
root = sys.argv[1]
L = l.LuaRuntime()
L.execute('''STORE = { ['gabyStrat.tour'] = '1|0:4000' }
C = { index = 0, lapCount = 1, previousLapTimeMs = 200000, bestLapTimeMs = 200000, lastSplits = { [0] = 90000, 60000, 50000 }, isLastLapValid = true }
ac = { FolderID = { ACAppsLua = 1 }, SessionType = { Race = 3 }, load = function(k) return STORE[k] end, store = function() end, getSession = function() end, getCar = function(i) return C end,
  iterateCars = { leaderboard = function() local n = -1 return function() n = n + 1 if n == 0 then return 0, C end end end } }
function require() return {} end''')
g = L.globals()
g.ac.getFolder = lambda x: root + '/apps/lua'
g.ac.getSim = L.eval('function() return { isOnlineRace = false } end')
g.ac.getTrackID = lambda: 'montreal'
g.ac.getCarID = lambda i: 'f1_2018'
f = lambda n: L.execute(open(root + '/apps/lua/CMRT-Complete-HUD/' + n, encoding='utf8', newline='').read())
f('CMRT-Complete-HUD.lua'); p = f('common/players.lua')
def vu(code=''): L.execute('Time = Time + 1 ' + code); return list(p.update())
print(vu('JEU = { [0] = { car = C, bestLapTimeMs = 200000, laps = 7 } }'), vu('C.lapCount = 2 C.previousLapTimeMs = 80000 C.bestLapTimeMs = 80000'), vu('C.previousLapTimeMs = 0'))
`, j.root], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('[0, 0, 0] [84000, 84000, 84000]'), r.stdout);
  assert.ok(!/, 0, 84000\]\s*$/.test(r.stdout), 'un temps absent n\'efface pas le record : ' + r.stdout);
});

test('HUD CMRT : le tour de formation retire de ses tours et de ses chronos, rien d\'autre ne change', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const j = jeu(); lancer(j);
  const r = cp.spawnSync(py, ['-c', `
import sys, lupa.luajit21 as l
root = sys.argv[1]
L = l.LuaRuntime()
L.execute('''STORE = {}
CARS = { [0] = { index = 0, lapCount = 0, previousLapTimeMs = 0, lapTimeMs = 5000, speedKmh = 88 } }
SES = { type = 3, laps = 6 }
ac = { FolderID = { ACAppsLua = 1 }, SessionType = { Race = 3 }, FlagType = { Caution = 9 }, load = function(k) return STORE[k] end, store = function(k, v) STORE[k] = v end, getSession = function() return SES end,
  getCar = setmetatable({ leaderboard = function() return 'classement' end }, { __call = function(_, i) return CARS[i or 0] end }) }
function require() return {} end
function tours() Time = Time + 1 local c = ac.getCar(0) return c.lapCount, c.previousLapTimeMs, ac.getSession(0).laps, c.speedKmh end''')
g = L.globals()
g.ac.getFolder = lambda x: root + '/apps/lua'
g.ac.getSim = L.eval('function() return { isOnlineRace = false } end')
g.ac.getTrackID = lambda: 'montreal'
g.ac.getCarID = lambda i: 'f1_2018'
L.execute(open(root + '/apps/lua/CMRT-Complete-HUD/CMRT-Complete-HUD.lua', encoding='utf8', newline='').read())
def vu(code=''): L.execute(code); return list(g.tours())
print(vu(), vu("STORE['gabyStrat.tour'] = '1'"), vu('CARS[0].lapCount = 1 CARS[0].previousLapTimeMs = 200000'), vu("STORE['gabyStrat.tour'] = '1|0:4000' CARS[0].lapCount = 2 CARS[0].previousLapTimeMs = 80000"),
  vu('CARS[0].lapCount = 3 CARS[0].previousLapTimeMs = 79000'), vu("STORE['gabyStrat.tour'] = '0'"), g.ac.getCar.leaderboard(), L.eval('ac.getCar(7)'))
`, j.root], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim(), '[0, 0, 6, 88] [0, 0, 5, 88] [0, 0, 5, 88] [1, 84000, 5, 88] [2, 79000, 5, 88] [3, 79000, 6, 88] classement None');
});
