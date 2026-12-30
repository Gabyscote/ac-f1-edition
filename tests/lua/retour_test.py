# -*- coding: utf-8 -*-
"""Retour en arriere (retour.lua) dans la vraie appli, avec un faux Assetto Corsa. python3 tests/lua/retour_test.py (pip install lupa)
Le faux jeu se comporte comme le vrai, essaye le 2026-12-27 : l'etat charge replace la voiture, mais ni le chrono ni le compteur de tours ne reculent."""
import json, os, shutil, sys, tempfile, time, traceback
import lupa.luajit21 as lj
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
STORE, CARS, ONHIT, HUDS, LOGS, KEYS, PADDLE, BTN, DRAW, LIFESET, STALL = {}, {}, {}, {}, '', {}, nil, {}, {}, nil, nil
local any = {}; setmetatable(any, { __mul = function() return any end, __index = function() return any end, __call = function() return nil end })
local function soft(t) return setmetatable(t, { __index = function() return any end }) end
LEN, T = 3000, 0
SIM = { carsCount = 3, currentSessionIndex = 0, isSessionStarted = true, isSessionFinished = false, trackLengthM = LEN, rainWetness = 0, rainIntensity = 0, sessionTimeLeft = 1e6, isOnlineRace = false, isReplayActive = false, isReplayOnlyMode = false, isPaused = false, sessionsCount = 1 }
SESSION = { type = 3, laps = 20, durationMinutes = 0 }
ac = soft({ FolderID = soft({ ACAppsLua = 1 }), SessionType = { Practice = 1, Qualify = 2, Race = 3, Hotlap = 4 }, GamepadAxis = { LeftTrigger = 0, RightTrigger = 1 }, GamepadButton = { A = 1, DPadLeft = 2, DPadRight = 3 } })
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
function ac.log(m) LOGS = LOGS .. tostring(m) .. '\n' end
function ac.onCarCollision(_, f) ONHIT[#ONHIT + 1] = f end
function ac.onSessionStart() end
function ac.onRelease() end
function ac.storage(t) return t end
function ac.isCarResetAllowed() return ALLOWED ~= false end
function ac.isKeyDown(k) return KEYS[k] == true end
function ac.getGamepadAxisValue(g, a) return g == 0 and PADDLE == 'gachette' and a == 0 and 1 or 0 end
function ac.isGamepadButtonPressed() return false end
function ac.getJoystickCount() return 1 end
function ac.getJoystickButtonsCount() return 8 end
function ac.isJoystickButtonPressed(_, b) return BTN[b] == true end
function ac.isControllerGearDownPressed() return PADDLE == 'gauche' end
function ac.isControllerGearUpPressed() return PADDLE == 'droite' end
function ac.ControlButton(id) return { id = id, down = function() return MAIN == true end, boundTo = function() return 'J' end, control = function() end,
  pressed = function(b) local p = MAIN == true and not b.was and id:find('Retour') ~= nil; b.was = MAIN == true; return p end } end
-- etat d'une voiture : comme dans le jeu, une chaine opaque rendue plus tard
SAVED = {}
function ac.saveCarStateAsync(cb, i) local c = CARS[i]; local e = { d = c.d, v = c.v, life = c.engineLifeLeft, fuel = c.fuel, i = i }; SAVED[#SAVED + 1] = function() cb(nil, e) end end
function ac.loadCarState(a, b, f, _, i)
  assert(a.i == i and (not b or b.i == i), 'etat d\'une autre voiture')
  if REFUS then return false end
  local c, k = CARS[i], b and f or 0; b = b or a
  c.d, c.v, c.engineLifeLeft, c.fuel = a.d + (b.d - a.d) * k, a.v + (b.v - a.v) * k, a.life, a.fuel
  LOADS = (LOADS or 0) + 1; place(i)
  return true
end
function io.save(f, t) local h = io.open(f, 'w'); if h then h:write(t); h:close() end return true end
function io.load(f, d) local h = io.open(f, 'r'); if not h then return d end local t = h:read('*a'); h:close(); return t end
function io.createDir() end
function io.fileExists(f) local h = io.open(f, 'r'); if h then h:close() return true end return false end
physics = soft({ allowed = function() return true end, setCarEngineLife = function(i, l) CARS[i].engineLifeLeft = l; if l > 0 then LIFESET = l end end, engageGear = function(i, g) CARS[i].gear = g; CARS[i].rpm = 10000 end, setEngineStallEnabled = function(i, v) if i == 0 then STALL = v end end })
web = any; JSON = { parse = function() return nil end, stringify = function() return '' end }
script = {}; math.clamp = function(x, a, b) return math.max(a, math.min(b, x)) end
rgbm = setmetatable({ colors = any }, { __call = function() return any end }); rgb = rgbm; function vec2(x, y) return { x = x or 0, y = y or 0 } end; vec3 = function() return any end; vec4 = vec3; refnumber = function(x) return { value = x } end
ui = soft({ mouseLocalPos = function() return { x = -1, y = -1 } end, KeyIndex = { J = 74, Left = 37, Right = 39, Return = 13 }, windowSize = function() return vec2(1920, 1080) end, onExclusiveHUD = function(f) HUDS[#HUDS + 1] = f end,
  measureDWriteText = function(t, s) return vec2(#t * s / 2, s) end, dwriteDrawText = function(t) DRAW[#DRAW + 1] = t end, drawRectFilled = function() end })
local V = {}; V.__index = V; V.__sub = function(a, b) return setmetatable({ x = a.x - b.x, y = 0, z = a.z - b.z }, V) end; function V:length() return math.sqrt(self.x ^ 2 + self.z ^ 2) end
function vec(x, z) return setmetatable({ x = x, y = 0, z = z }, V) end
for i = 0, 2 do
  CARS[i] = soft({ index = i, d = 60 - i * 20, v = 60, t0 = 0, lapCount = 0, isInPitlane = false, isInPit = false, isRetired = false, isRaceFinished = false, isConnected = true, isActive = true, isAIControlled = i > 0,
    wheelsOutside = 0, previousLapTimeMs = 0, bestLapTimeMs = 0, suspensionDamage = { [0] = 0, 0, 0, 0 }, isLastLapValid = true, compoundIndex = 0, racePosition = i + 1, fuel = 50, lapTimeMs = 0, engineLifeLeft = 1000, gear = 5, rpm = 10000, rpmLimiter = 12000, brake = 0, gas = 1, fuelPerLap = 2, gapToFront = 1, wheels = setmetatable({}, { __index = function() return { tyreWear = 0.1, tyreCoreTemperature = 90 } end }), localVelocity = vec(0, 50), look = vec(0, 1), aiLevel = 95, aiAggression = 0.3, collidedWith = 0 })
  CARS[i].worldToLocal = { transformPoint = function(_, p) return vec(p.x - CARS[i].position.x, p.z - CARS[i].position.z) end }
end
function place(i) local c = CARS[i]; c.splinePosition, c.speedKmh, c.position, c.velocity = (c.d / LEN) % 1, c.v * 3.6, vec(0, c.d), vec(0, c.v) end
for i = 0, 2 do place(i) end
function step(dt)
  if SIM.isPaused then return script.update(dt) end
  T = T + dt
  for i = 0, 2 do
    local c = CARS[i]
    if c.engineLifeLeft <= 0 then c.v = math.max(0, c.v - 30 * dt) end
    c.d = c.d + c.v * dt; c.fuel = c.fuel - 0.02 * dt
    local n = math.floor(c.d / LEN)
    if n > c.lapCount then c.lapCount, c.previousLapTimeMs, c.t0 = n, (T - c.t0) * 1000, T end -- jamais en arriere
    c.lapTimeMs = (T - c.t0) * 1000
    place(i)
  end
  local s = SAVED; SAVED = {}
  for _, f in ipairs(s) do f() end
  script.update(dt)
end
function run(s) for _ = 1, math.floor(s * 50 + 0.5) do step(0.02) end end
function jusqua(d) while CARS[0].d < d do step(0.02) end end
function appui() MAIN = true step(0.02) MAIN = false step(0.02) end
function choc(i) CARS[0].collidedWith = i; for _, f in ipairs(ONHIT) do f(0) end end
function hud() DRAW = {} for _, f in ipairs(HUDS) do f('game') end return table.concat(DRAW, ' | ') end
function recule(s) PADDLE = 'gauche' run(s / 5) PADDLE = nil end
function repart() appui() run(3.5) end
'''
APPS = []
def monde(retours=3, cfg='DC_ONLY=1\nPENALTIES=1\nIA_STYLE=propre\nIA_COMBAT=1\nASSIST=1\nSTAMP=%d\n' % time.time(), avant=''):
    root = tempfile.mkdtemp(); app = root + '/Gaby_Strategie_IA'; APPS.append(root)
    shutil.copytree(SRC, app, ignore=shutil.ignore_patterns('voi*', '*.wav', '*.mp3', 'fonts', 'data')); os.makedirs(app + '/data')
    open(app + '/f1e_ia.ini', 'w').write('TRACK=piste\nCAR=auto\nMODE=perso\nLAPS=20\nVSC=0\nRADIO=0\nTYRERULE=0\nRETOURS=%d\n' % retours + cfg)
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('ROOT = [[' + root + ']]; APP = ROOT .. "/Gaby_Strategie_IA"'); L.execute(MOCK); L.execute(avant)
    L.execute(open(app + '/Gaby_Strategie_IA.lua', encoding='utf8').read())
    return L, app
def propre(L):
    log = L.eval('LOGS'); assert 'erreur' not in log, log
tours = lambda app, i: [l['time'] for l in json.load(open(app + '/f1e_race.json'))['laps'] if l['car'] == i]
TESTS = []
def test(f): TESTS.append(f); return f

@test
def pause_puis_choix():
    L, app = monde(); L.execute('run(30) D0 = CARS[0].d E0 = CARS[1].d F0 = CARS[0].fuel appui()')
    assert L.eval('Retour.on') and 'Maintenant' in L.eval('hud()') and '3 restants' in L.eval('hud()')
    L.execute('run(4)'); assert abs(L.eval('CARS[0].d - D0')) < 20, 'tout est fige tant que rien n\'est appuye'
    L.execute('recule(8)'); d = L.eval('CARS[0].d - D0'); e = L.eval('CARS[1].d - E0')
    assert abs(d + 480) < 20 and abs(e - d) < 3, ('8 s a 60 m/s, toutes les voitures ensemble', d, e)
    assert '8,' in L.eval('hud()') or '7,' in L.eval('hud()'), L.eval('hud()')
    L.execute("PADDLE = 'droite' run(0.6) PADDLE = nil"); assert abs(L.eval('CARS[0].d - D0') + 300) < 20, 'on peut revenir vers maintenant'
    L.execute('P = CARS[0].d appui()'); assert L.eval('Retour.on') and abs(L.eval('CARS[0].d - P')) < 3
    L.execute('run(2.8)'); assert abs(L.eval('CARS[0].d - P')) < 3, 'fige pendant le decompte'
    L.execute('run(2)'); assert not L.eval('Retour.on') and L.eval('CARS[0].d - P') > 60 and L.eval('CARS[0].v') == 60 and L.eval('CARS[0].fuel > F0') and L.eval('Retour.left()') == 2
    propre(L)

@test
def gachette_clavier_volant():
    L, _ = monde(-1); L.execute("run(30) D0 = CARS[0].d appui() PADDLE = 'gachette' run(1) PADDLE = nil"); assert abs(L.eval('CARS[0].d - D0') + 300) < 20
    L.execute('KEYS[37] = true run(1) KEYS[37] = false'); assert abs(L.eval('CARS[0].d - D0') + 600) < 20
    L.execute('BTN[4] = true run(0.3) BTN[4] = false run(5)'); assert L.eval('Retour.on') and abs(L.eval('CARS[0].d - D0') + 600) < 20, 'un appui bref ailleurs ne valide pas'
    L.execute('BTN[4] = true run(0.8) BTN[4] = false run(3.5)'); assert not L.eval('Retour.on') and L.eval('Retour.left()') == float('inf')
    # palette qui est aussi un bouton du volant : la garder enfoncee recule, ca ne valide pas
    L.execute("run(20) appui() PADDLE = 'gauche' BTN[1] = true run(3) PADDLE = nil step(0.02) BTN[1] = false run(4)"); assert L.eval('Retour.on')
    propre(L)

@test
def au_plus_loin():
    L, _ = monde(); L.execute('run(40) D0 = CARS[0].d appui() recule(60)'); d = L.eval('CARS[0].d - D0'); assert -1215 < d < -1170, ('20 s au plus', d)
    L, _ = monde(); L.execute('run(3) appui()'); assert not L.eval('Retour.on'), 'pas dans les premieres secondes'

@test
def nombre_de_retours():
    for n in (1, 3, 5):
        L, _ = monde(n)
        for k in range(n): L.execute('run(12) appui() recule(3) repart()'); assert L.eval('Retour.left()') == n - k - 1
        L.execute('run(12) appui()'); assert not L.eval('Retour.on') and 'Plus de retour' in L.eval('hud()')
        L.execute('CARS[0].engineLifeLeft = 0 run(5)'); assert not L.eval('Retour.on')
    L, _ = monde(1); L.execute('run(12) appui() repart()'); assert L.eval('Retour.left()') == 1, 'rien remonte : pas compte'
    L, _ = monde(0); L.execute('run(12) appui() CARS[0].engineLifeLeft = 0 run(5)'); assert not L.eval('Retour.on') and L.eval('LOADS') is None

@test
def gros_crash():
    L, _ = monde(); L.execute('run(30) D0 = CARS[0].d CARS[0].v = 10 choc(0) run(0.5)'); assert not L.eval('Retour.on'), 'on voit d\'abord le crash'
    L.execute('run(1.2)'); assert L.eval('Retour.on') and 'GROS CRASH' in L.eval('hud()')
    assert L.eval('CARS[0].d - D0') < -150 and L.eval('CARS[0].v') == 60, 'deja replace avant le crash'
    L.execute('repart() run(5)'); assert L.eval('CARS[0].v') == 60 and not L.eval('Retour.on') and L.eval('Retour.left()') == 2
    # freinage sans choc, petite touchette : rien
    L.execute('run(12) CARS[0].v = 30 run(3) choc(0) run(3) CARS[0].v = 25 choc(2) run(3)'); assert not L.eval('Retour.on')
    # garder la course comme elle est
    L.execute("CARS[0].v = 60 run(12) CARS[0].v = 5 choc(0) run(1.8) PADDLE = 'droite' run(2) PADDLE = nil repart() run(3)"); assert L.eval('CARS[0].v') == 5 and L.eval('Retour.left()') == 2 and not L.eval('Retour.on')
    propre(L)

@test
def moteur_casse():
    L, _ = monde(); L.execute('run(30) CARS[0].engineLifeLeft = 0 run(1.5)'); assert L.eval('Retour.on') and 'MOTEUR' in L.eval('hud()')
    L.execute('repart() run(5)'); assert L.eval('CARS[0].engineLifeLeft') == 1000 and L.eval('CARS[0].v') == 60 and not L.eval('Retour.on')
    # rester avec le moteur casse : l'ecran ne revient pas en boucle
    L.execute("run(12) CARS[0].engineLifeLeft = 0 run(1.5) PADDLE = 'droite' run(2) PADDLE = nil repart() run(10)"); assert L.eval('CARS[0].engineLifeLeft') == 0 and not L.eval('Retour.on')
    # panne prevue par le launcher : le retour la fait oublier
    L, _ = monde(3, 'PENALTIES=1\nPUFAIL=0.05\nPUKIND=eng\n'); L.execute('jusqua(3050) run(2)'); assert L.eval('Retour.on') and L.eval('STALL') is True, L.eval('LOGS')
    L.execute('repart() run(20)'); assert L.eval('CARS[0].engineLifeLeft') == 1000 and L.eval('STALL') is False and not L.eval('Retour.on')

@test
def moteurs_proteges():
    # vu en jeu : une voiture repart en premiere a pleine vitesse, son moteur casse en une seconde
    L, _ = monde(); L.execute('run(30) appui() recule(3) appui() run(3) while Retour.on do step(0.02) end')
    L.execute('CARS[2].gear = 1 CARS[2].rpm = 19000 CARS[2].engineLifeLeft = -12346 CARS[1].rpm = 13500 step(0.02)')
    assert L.eval('CARS[2].engineLifeLeft') == 1000 and L.eval('CARS[2].gear') > 1 and L.eval('CARS[1].gear') == 6, (L.eval('CARS[2].gear'), L.eval('CARS[1].gear'))
    L.execute('CARS[1].gear = 2 CARS[1].rpm = 8000 step(0.02)'); assert L.eval('CARS[1].gear') == 2, 'une voiture qui freine retrograde librement'
    L.execute('run(4) CARS[2].engineLifeLeft = 0 run(1)'); assert L.eval('CARS[2].engineLifeLeft') == 0, 'ensuite, un moteur peut casser normalement'
    propre(L)

@test
def ecran_dans_son_cadre():
    L, _ = monde(-1, avant='BORDS = {} ui.dwriteDrawText = function(t, s, p) DRAW[#DRAW + 1] = t BORDS[#BORDS + 1] = { t, p.x, p.x + #t * s / 2, p.y, p.y + s } end')
    L.execute('run(30) CARS[0].engineLifeLeft = 0 run(1.5) BORDS = {} hud()')
    b = [list(x.values()) for x in L.eval('BORDS').values()]
    assert len(b) == 8 and all(469 <= x[1] and x[2] <= 1451 and x[4] < 440 for x in b), b
    assert not [1 for x in b for y in b if x is not y and x[1] < y[2] and y[1] < x[2] and x[3] < y[4] and y[3] < x[4]], ('textes superposes', b)

@test
def chrono_corrige():
    # au milieu du tour, puis de part et d'autre de la ligne : tous les tours doivent durer 50 s, comme si rien ne s'etait passe
    for ou in (1500, 3120, 6060):
        L, app = monde(); L.execute('jusqua(%d) appui() recule(6) run(3) repart() jusqua(15100) run(4)' % ou)
        for i in range(3):
            t = tours(app, i); assert len(t) == 5 and all(abs(x - 50000) < 260 for x in t[1:]) and abs(sum(t) - T0(L, i)) < 260, (ou, i, t)
        b = L.eval('Bilan.data().cars[0].laps'); assert all(abs(x - 50000) < 260 for x in list(b.values())[1:])
        propre(L)
def T0(L, i): return (15000 - (60 - i * 20)) / 60 * 1000

@test
def ligne_repassee():
    L, _ = monde(); L.execute('jusqua(3120) appui() recule(6) repart()')
    assert L.eval('CARS[0].lapCount') == 1 and L.eval('Retour.laps(0, CARS[0])') == 0
    L.execute('jusqua(3100)'); assert L.eval('Retour.laps(0, CARS[0])') == 1 and L.eval('Retour.laps(1, CARS[1])') == 1

@test
def penalites_annulees():
    L, app = monde(); S = L.eval('STORE')
    L.execute('function cut() CARS[0].wheelsOutside = 4 run(1) CARS[0].wheelsOutside = 0 run(4) end run(15) cut() run(2)'); assert S['gabyStrat.pen'] == '1|0'
    L.execute('CARS[1].v = 40 CARS[1].d = CARS[0].d + 5 place(1) choc(2) CARS[1].v = 60 run(1)'); assert S['gabyStrat.pen'] == '1|10', S['gabyStrat.pen']
    L.execute('appui() recule(4) choc(2) repart() run(4)'); assert S['gabyStrat.pen'] == '1|0', S['gabyStrat.pen']
    r = json.load(open(app + '/f1e_race.json')); assert r['exits'] == 1 and not r['contacts'], r
    propre(L)

@test
def faux_depassements():
    # la voiture 1 passe devant, puis le retour la remet derriere : rien a noter comme depassement
    L, _ = monde(); L.execute('jusqua(4000) CARS[1].d = CARS[0].d + 30 run(1) appui() recule(6) repart() run(20)')
    n = L.eval("(function() local n = 0 for _, m in pairs(Moments.moments() or {}) do if m.k == 'pass' or m.k == 'lost' then n = n + 1 end end return n end)()"); assert n == 0

@test
def ia_aux_stands():
    L, _ = monde(); L.execute('run(30) CARS[2].isInPitlane = true CARS[2].compoundIndex = 1 run(2) CARS[2].isInPitlane = false run(2) D0, E0 = CARS[0].d, CARS[2].d appui() recule(6)')
    assert L.eval('CARS[0].d - D0') < -340 and abs(L.eval('CARS[2].d - E0')) < 20, 'un arret ne se rejoue pas'

@test
def jamais_ailleurs():
    for quoi in ('CARS[0].isInPitlane = true', 'CARS[0].isAIControlled = true', 'SESSION.type = 2', 'CARS[0].isRaceFinished = true', 'SIM.isOnlineRace = true', 'ALLOWED = false', 'Arrivee.on = true'):
        L, _ = monde(avant=quoi.startswith('ALLOWED') and quoi or ''); L.execute('run(12) %s run(1) appui() run(1)' % quoi); assert not L.eval('Retour.on') and L.eval('LOADS') is None, quoi
    L, _ = monde(); L.execute('run(30) CARS[1].isRaceFinished = true run(2) D0 = CARS[0].d appui() recule(20)'); assert L.eval('CARS[0].d - D0') > -130, 'jamais avant une arrivee'

@test
def arrets_et_refus():
    L, _ = monde(avant='REFUS = true'); L.execute('run(30) appui()'); assert not L.eval('Retour.on') and 'impossible' in L.eval('hud()'); L.execute('run(5) appui()'); assert not L.eval('Retour.on')
    L, _ = monde(); L.execute('run(30) appui() recule(2) REFUS = true run(0.2)'); assert not L.eval('Retour.on'), 'jamais bloque'
    L, _ = monde(); L.execute('run(30) appui() SIM.isReplayActive = true run(0.1) SIM.isReplayActive = false run(1)'); assert not L.eval('Retour.on')
    L, _ = monde(1); L.execute('run(12) appui() recule(3) repart() SIM.isSessionStarted = false run(1) SIM.isSessionStarted = true run(12)'); assert L.eval('Retour.left()') == 1, 'course recommencee : compteur remis'
    L.execute('SIM.isPaused = true appui() run(1)'); assert not L.eval('Retour.on')

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    for r in APPS: shutil.rmtree(r, ignore_errors=True)
    sys.exit(1 if bad else 0)
