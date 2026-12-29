# -*- coding: utf-8 -*-
"""La course se comporte comme une vraie : la vraie appli (Gaby_Strategie_IA.lua), partie du launcher, dans LuaJIT."""
import os, sys, tempfile, shutil
import lupa.luajit21 as lj
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
STORE, CARS, CB = {}, {}, {}
-- tout ce qui n'est pas decrit ici accepte n'importe quel appel
local any = {}; setmetatable(any, { __index = function() return any end, __call = function() return nil end })
local function soft(t) return setmetatable(t, { __index = function() return any end }) end
SIM = { carsCount = 2, currentSessionIndex = 0, isSessionStarted = true, isSessionFinished = false, trackLengthM = 5000, rainWetness = 0, rainIntensity = 0, sessionTimeLeft = 1e6, isOnlineRace = false, isReplayActive = false, isReplayOnlyMode = false, isPaused = false, sessionsCount = 1 }
SESSION = { type = 3, laps = 5, durationMinutes = 0 }
ac = soft({ FolderID = soft({ ACAppsLua = 1 }), SessionType = { Practice = 1, Qualify = 2, Race = 3, Hotlap = 4 } })
function ac.getFolder() return ROOT end
function ac.getSim() return SIM end
function ac.getSession() return SESSION end
function ac.getCar(i) return CARS[i] end
function ac.getTrackID() return 'piste' end
function ac.getTrackLayout() return '' end
function ac.getCarID() return 'auto' end
function ac.getDriverName(i) return 'Pilote ' .. i end
function ac.getTyresName(_, k) return ({ [0] = 'S', 'M', 'H' })[k] end
function ac.getTrackSectorName() return '' end
function ac.store(k, v) STORE[k] = v end
function ac.load(k) return STORE[k] end
function ac.log(m) LOGS = (LOGS or '') .. tostring(m) .. '\n' end
function ac.onCarCollision(_, f) CB.hit = f end
function ac.onSessionStart(f) local p = CB.start; CB.start = function() if p then p() end f() end end
function ac.onRelease(f) end
function ac.storage(t) return t end
function io.save(f, t) local h = io.open(f, 'w'); if h then h:write(t); h:close() end return true end
function io.load(f, d) local h = io.open(f, 'r'); if not h then return d end local t = h:read('*a'); h:close(); return t end
function io.createDir() end
function io.fileExists(f) local h = io.open(f, 'r'); if h then h:close() return true end return false end
physics = soft({ allowed = function() return true end }); ui = any; web = any; JSON = { parse = function() return nil end, stringify = function() return '' end }
script = {}; math.clamp = function(x, a, b) return math.max(a, math.min(b, x)) end
rgbm = setmetatable({ colors = any }, { __call = function() return any end }); rgb = rgbm; function vec2() return any end; vec3 = vec2; vec4 = vec2; refnumber = function(x) return { value = x } end
local V = {}; V.__index = V; V.__sub = function(a, b) return setmetatable({ x = a.x - b.x, y = 0, z = a.z - b.z }, V) end; function V:length() return math.sqrt(self.x ^ 2 + self.z ^ 2) end
function vec(x, z) return setmetatable({ x = x, y = 0, z = z }, V) end
for i = 0, 1 do
  CARS[i] = soft({ index = i, lapCount = 0, splinePosition = 0.3, speedKmh = 200, isInPitlane = false, isInPit = false, isRetired = false, isRaceFinished = false, isConnected = true, isActive = true, isAIControlled = i > 0,
    wheelsOutside = 0, previousLapTimeMs = 0, isLastLapValid = true, compoundIndex = 0, racePosition = i + 1, fuel = 50, lapTimeMs = 0, position = vec(0, i * 20), velocity = vec(0, i == 0 and 60 or 40), localVelocity = vec(0, 50), collidedWith = 0,
    worldToLocal = { transformPoint = function(_, p) return vec(p.x, p.z - i * 20) end } })
end
function run(s) for _ = 1, math.floor(s * 20 + 0.5) do script.update(0.05) end end
function cut() CARS[0].wheelsOutside = 4; run(1); CARS[0].wheelsOutside = 0; run(4) end
'''
def monde(cfg):
    root = tempfile.mkdtemp(); app = root + '/Gaby_Strategie_IA'
    shutil.copytree(SRC, app, ignore=shutil.ignore_patterns('voi*', '*.wav', '*.mp3', 'fonts', 'data')); os.makedirs(app + '/data')
    open(app + '/f1e_ia.ini', 'w').write('TRACK=piste\nCAR=auto\nMODE=perso\nLAPS=5\nVSC=0\nRADIO=0\nTYRERULE=0\n' + cfg)
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('ROOT = [[' + root + ']]; APP = ROOT .. "/Gaby_Strategie_IA"'); L.execute(MOCK)
    L.execute(open(app + '/Gaby_Strategie_IA.lua', encoding='utf8').read())
    return L, app
ko = 0
def verifie(nom, ok, info=''):
    global ko; ko += not ok; print(('ok   ' if ok else 'RATE ') + nom, '' if ok else info)


ESPION = """
PNEUS, TEMP, POSE, STOP = {}, {}, {}, {}
physics.setAITyres = function(i, k) PNEUS[#PNEUS + 1] = i; CARS[i].compoundIndex = k end
physics.setTyresTemperature = function(i, _, t) TEMP[i] = t end
physics.teleportCarTo = function(i, _, garde) POSE[i] = garde == true; CARS[i].isInPit = true; CARS[i].speedKmh = 0 end
physics.setGentleStop = function(i, v) STOP[i] = v end
ac.getTyresName = function(_, k) return ({ [0] = 'S', 'M', 'H', 'I', 'W' })[k] end
ac.getTyresLongName = function(_, k) return ({ [0] = 'Soft', 'Medium', 'Hard', 'Intermediate', 'Wet' })[k] end
ac.isLuaAppRunning = function() return false end
SIM.rainWater, SIM.leaderLapCount = 0, 0
for i = 0, 1 do local c = CARS[i]
  c.wheels = { [0] = {}, {}, {}, {} }
  for w = 0, 3 do c.wheels[w] = { tyreOptimumTemperature = 100, tyreCoreTemperature = 60, tyreWear = 0, isBlown = false } end
  c.bestLapTimeMs, c.gas = 0, 0.3; c.damage = { [0] = 0, 0, 0, 0 }; c.suspensionDamage = { [0] = 0, 0, 0, 0 }; c.engineLifeLeft = 1000; c.gearboxDamage = 0; c.maxFuel = 100; c.isLastLapValid = true
end
"""
def partie(cfg=''):
    L, app = monde('CAT=f1\nPENALTIES=1\n' + cfg); L.execute(ESPION); return L

L = partie()
L.execute('SIM.isSessionStarted = false; run(3); SIM.isSessionStarted = true; run(20); PNEUS = {}; SIM.rainIntensity = 0.2; SIM.rainWetness = 0.2; run(20)')
verifie('pluie au premier tour : aucune IA ne change de pneus en roulant', L.eval('#PNEUS') == 0, (L.eval('#PNEUS'), L.globals().LOGS))
verifie('... elle a un arret prevu', 'laps=1' in str(L.globals().STORE['gabyStrat.car.1']), L.globals().STORE['gabyStrat.car.1'])
L.execute('CARS[1].isInPitlane = true; run(3)')
verifie('... et recoit ses pneus pluie au stand', L.eval('#PNEUS') > 0 and L.eval('CARS[1].compoundIndex') == 3, L.eval('CARS[1].compoundIndex'))

L = partie()
L.execute('run(30); CARS[1].speedKmh = 0; run(25)')
verifie('IA coincee : abandon, degats gardes', L.eval('POSE[1]') is True and L.eval('STOP[1]') is True, (L.eval('POSE[1]'), L.eval('STOP[1]'), L.globals().LOGS))
L.execute('CB.start(); CARS[1].isInPit = false; CARS[1].speedKmh = 200; run(2)')
verifie('course recommencee : elle repart', L.eval('STOP[1]') is False, L.eval('STOP[1]'))
L.execute('run(30)'); verifie('... et n\'est plus retenue', L.eval('STOP[1]') is False, L.eval('STOP[1]'))

L = partie()
L.execute('Direction.update = function() Direction.track.mode = "vsc" end; run(35)')
verifie('VSC : pneus des IA pas plus chauds que les tiens (30 degres d\'ecart au plus)', L.eval('TEMP[1]') == 70, L.eval('TEMP[1]'))
L.execute('for w = 0, 3 do CARS[0].wheels[w].tyreCoreTemperature = 85 end; run(3)')
verifie('... et ils suivent les tiens', L.eval('TEMP[1]') == 85, L.eval('TEMP[1]'))

# --- penalites de temps faites a l'arret
ARRET = """
VERROU, VIT, SORTI = 0, 0, {}
physics.lockUserControlsFor = function(t) if t > 0 then VERROU = VERROU + 1 end end
physics.setCarVelocity = function(i) if i > 0 then VIT = VIT + 1 end end
function arret(i, fini) local c = CARS[i]; c.isInPitlane = true; c.isInPit = i == 0; c.speedKmh = 0; run(4); c.speedKmh = 10; run(fini) end
function sort(i) local c = CARS[i]; c.isInPitlane, c.isInPit, c.speedKmh = false, false, 200; run(5) end
"""
def lit(app):
    import json
    return json.load(open(app + '/f1e_race.json'))
for cfg in ('', 'DC_ONLY=1\n'):
    L, app = monde('CAT=f1\nPENALTIES=1\n' + cfg); L.execute(ESPION + ARRET); S = L.globals().STORE
    L.execute('run(15); cut(); cut(); cut(); cut()'); assert S['gabyStrat.pen'] == '4|10', S['gabyStrat.pen']
    L.execute('arret(0, 9)'); verifie('penalite au stand : retenu, pas encore fini' + cfg.strip(), S['gabyStrat.pen'] == '4|10' and L.eval('VERROU') > 100, (S['gabyStrat.pen'], L.eval('VERROU'), L.globals().LOGS))
    L.execute('run(1.5); N = VERROU; run(3)'); verifie('... 10 s plus tard, faite et relache', S['gabyStrat.pen'] == '0|0' and L.eval('VERROU == N'), S['gabyStrat.pen'])
    L.execute('sort(0)'); r = lit(app); verifie('... le launcher le sait', r['served'] == 10 and r['exits'] == 4, r)
    L.execute('N = VERROU; arret(0, 3)'); verifie('... pas deux fois', L.eval('VERROU == N'))
    L.execute('sort(0); cut(); Direction.penalty(0, 5, "vite"); run(5)'); r = lit(app)
    verifie('jaune pas respecte : +5 s, compte a part', S['gabyStrat.pen'] == '5|5' and r['yellow'] == 5, (S['gabyStrat.pen'], r))
    L.execute('Direction.penalty(1, 5, "double"); Direction.penalty(1, 10, "double"); run(1)'); assert S['gabyStrat.penAll'] == '1:15', S['gabyStrat.penAll']
    L.execute('E = Retour.hooks.save(); arret(1, 10.5); sort(1)'); verifie('IA : 10 s au plus par arret, le reste attend', S['gabyStrat.penAll'] == '1:5' and L.eval('VIT') > 150, (S['gabyStrat.penAll'], L.eval('VIT')))
    L.execute('Retour.hooks.load(E)'); verifie('retour en arriere : ce que l\'IA a fait reste fait', S['gabyStrat.penAll'] == '1:5', S['gabyStrat.penAll'])
    verifie('aucune erreur dans nos parties', not any('erreur ' + x in L.globals().LOGS for x in ('direction', 'penalites', 'suspension', 'enregistreur')), L.globals().LOGS)

L = partie(); L.execute(ARRET + 'run(15); cut(); cut(); cut(); cut(); E = Retour.hooks.save(); arret(0, 12); sort(0); Retour.hooks.load(E)')
verifie('retour avant ton arret : la penalite est de nouveau due', L.globals().STORE['gabyStrat.pen'] == '4|10', L.globals().STORE['gabyStrat.pen'])
L = partie(); L.execute(ARRET + 'run(15); cut(); cut(); cut(); cut(); CARS[0].lapCount = 5; CARS[0].isRaceFinished = true; run(1); arret(0, 12)')
verifie('apres l\'arrivee : rien au stand, elle s\'ajoute au temps', L.globals().STORE['gabyStrat.pen'] == '4|10' and L.eval('VERROU') == 0, L.globals().STORE['gabyStrat.pen'])

# --- drive-through (passage.lua) et penalite de temps ensemble
L, app = monde('CAT=f1\nPENALTIES=1\n'); L.execute(ESPION + ARRET); S = L.globals().STORE
L.execute('run(15); cut(); cut(); cut(); cut(); E = Retour.hooks.save(); Formation.jump(); arret(0, 12); sort(0)')
verifie('arret avec un drive-through du : penalite de temps faite, drive-through toujours du', S['gabyStrat.pen'] == '0|0' and L.eval('Passage.owed()') is not None and 'dt' in lit(app), (S['gabyStrat.pen'], S['gabyStrat.dt']))
L.execute('N = VERROU; CARS[0].isInPitlane = true; CARS[0].speedKmh = 80; run(10); sort(0)')
verifie('... puis fait en passant, sans etre retenu', L.eval('Passage.owed()') is None and L.eval('VERROU == N'), S['gabyStrat.dt'])
L.execute('Formation.jump(); CARS[0].lapCount = 3; run(1)'); verifie('pas fait a temps : +30 s, que l\'arret suivant fait payer', S['gabyStrat.pen'].endswith('|30'), S['gabyStrat.pen'])
L.execute('arret(0, 32); sort(0)'); r = lit(app); verifie('... 30 s au stand', S['gabyStrat.pen'] == '0|0' and r['grid'] == 30 and r['served'] == 40, (S['gabyStrat.pen'], r))
L.execute('Retour.hooks.load(E)'); verifie('retour en arriere : tout revient', S['gabyStrat.pen'] == '4|10' and L.eval('Passage.owed()') is None, S['gabyStrat.pen'])

# --- plans envoyes a l'appli des stands : une gomme pour chaque arret imprevu
L = partie(); L.execute('SIM.isSessionStarted = false; SIM.rainIntensity = 0.2; SIM.rainWetness = 0.2; run(3)'); p = str(L.globals().STORE['gabyStrat.car.1'])
verifie('plan sous la pluie : gomme de secours', 'laps=999,999,999,999|tyres=' in p and p.split('tyres=')[1].count(',') == 3, p)
sys.exit(1 if ko else 0)
