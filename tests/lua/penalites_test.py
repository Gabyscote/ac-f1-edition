# -*- coding: utf-8 -*-
"""Fait tourner la vraie appli (Gaby_Strategie_IA.lua) en course perso : penalites affichees et enregistrees comme en carriere."""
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

L, app = monde('DC_ONLY=1\nPENALTIES=1\n'); S = L.globals().STORE
L.execute('run(15); cut()')
verifie('premiere sortie : avertissement 1/3', S['gabyStrat.pen'] == '1|0' and str(S['gabyStrat.msg']).endswith('LIMITES DE PISTE 1/3'), (S['gabyStrat.pen'], S['gabyStrat.msg'], L.globals().LOGS))
L.execute('cut(); cut(); cut()')
verifie('quatrieme sortie : +10 s au compteur', S['gabyStrat.pen'] == '4|10', S['gabyStrat.pen'])
L.execute('CARS[1].speedKmh = 150; CARS[0].collidedWith = 2; CB.hit(0)')
verifie('contact par l\'arriere : +10 s de plus', S['gabyStrat.pen'] == '4|20', S['gabyStrat.pen'])
L.execute('for i = 0, 1 do CARS[i].lapCount = 1; CARS[i].previousLapTimeMs = 90000 + i end; run(5)')
rec = open(app + '/f1e_race.json').read()
verifie('tours et penalites enregistres pour le launcher', '"exits":4' in rec and '"time":90000' in rec and '"fault":true' in rec, rec)
verifie('le reste de l\'appli reste en veille', S['gabyStrat.on'] in (0, None) and S['gabyStrat.present'] == 0, (S['gabyStrat.on'], S['gabyStrat.present']))

L, app = monde('DC_ONLY=1\nPENALTIES=0\n'); S = L.globals().STORE
L.execute('run(15); cut(); cut(); cut(); cut(); CARS[0].collidedWith = 2; CB.hit(0)')
verifie('regle coupee : aucune penalite', S['gabyStrat.pen'] in ('0|0', None), S['gabyStrat.pen'])

L, app = monde('DC_ONLY=1\nPENALTIES=1\n'); S = L.globals().STORE
L.execute('SESSION.type = 2; run(2); CARS[0].lapCount = 1; CARS[0].isLastLapValid = false; run(1)')
verifie('qualifications : tour supprime annonce', S['gabyStrat.del'] == 1, S['gabyStrat.del'])

# --- tour de cooldown : apres l'arrivee, rien ne compte plus
ARRIVEE = '''
function franchit(i, tours, ms, fini) CARS[i].lapCount = tours; CARS[i].previousLapTimeMs = ms; CARS[i].isRaceFinished = fini == true end
function heurte(i) CARS[i].speedKmh = 150; CARS[0].collidedWith = i + 1; CB.hit(0) end
'''
def course(cfg='DC_ONLY=1\nPENALTIES=1\n'):
    L, app = monde(cfg); L.execute(ARRIVEE)
    L.execute('run(15); for t = 1, 4 do franchit(0, t, 90000); franchit(1, t, 91000); run(5) end')
    return L, app, L.globals().STORE
def tours(app, i):
    import json
    return len([l for l in json.load(open(app + '/f1e_race.json'))['laps'] if l['car'] == i])

L, app, S = course()
L.execute('cut(); cut(); cut(); franchit(0, 5, 90000, true); run(1); franchit(1, 5, 91000, true); run(1)')
L.execute('AVANT = STORE["gabyStrat.msg"]; cut(); cut(); heurte(1); run(4)')
verifie('cooldown : ni sortie de piste ni contact comptes', S['gabyStrat.pen'] == '3|0' and not S['gabyStrat.penAll'], (S['gabyStrat.pen'], S['gabyStrat.penAll']))
verifie('cooldown : aucun message', S['gabyStrat.msg'] == L.globals().AVANT, S['gabyStrat.msg'])
L.execute('franchit(0, 6, 140000, true); run(5)')
verifie('cooldown : le tour en plus n\'est pas note', (tours(app, 0), tours(app, 1)) == (5, 5), (tours(app, 0), tours(app, 1)))
L.execute('ac.getTyresName = function() return "H" end; CARS[0].isInPitlane = true; CARS[0].speedKmh = 0; run(2); CARS[0].isInPitlane = false; run(5)')
rec = open(app + '/f1e_race.json').read()
verifie('cooldown : arret et gommes d\'apres l\'arrivee ignores', '"stops":0' in rec and '"tyres":["S"]' in rec, rec[:300])

L, app, S = course()
L.execute('franchit(1, 5, 91000, true); run(3); CARS[1].splinePosition = 0.9; CARS[0].splinePosition = 0.5; run(1)')
verifie('ordre : le premier arrive reste devant', S['gabyStrat.fin'] == '1:1;0:2', S['gabyStrat.fin'])
L.execute('heurte(1); run(5); cut(); cut(); cut(); cut()')
verifie('tu cours encore : tes sorties comptent, pas le contact avec une voiture arrivee', S['gabyStrat.pen'] == '4|10' and not S['gabyStrat.penAll'], (S['gabyStrat.pen'], S['gabyStrat.penAll']))
L.execute('franchit(0, 5, 90000, true); run(5); franchit(0, 6, 90000, true); CARS[0].splinePosition = 0.8; run(3)')
verifie('ordre : doubler apres l\'arrivee ne change rien', S['gabyStrat.fin'] == '1:1;0:2', S['gabyStrat.fin'])

L, app, S = course()
L.execute('CARS[0].isRaceFinished = true; run(0.1); franchit(0, 5, 90000, true); run(5)')
verifie('arrivee signalee une image avant le compteur : dernier tour garde', tours(app, 0) == 5, tours(app, 0))

L, app, S = course()
L.execute('SESSION.laps = 0; franchit(0, 5, 90000, true); run(3); franchit(1, 4, 91000, true); run(3); cut(); cut(); cut(); cut(); franchit(1, 5, 99000, true); run(5)')
verifie('course au temps : retardataire fige a son arrivee', tours(app, 1) == 4 and S['gabyStrat.fin'] == '0:1;1:2' and S['gabyStrat.pen'] == '0|0', (tours(app, 1), S['gabyStrat.fin'], S['gabyStrat.pen']))
L.execute('for i = 0, 1 do franchit(i, 0, 0) end; rec = nil; CB.start(); run(15); cut()')
verifie('course relancee : les penalites comptent de nouveau', S['gabyStrat.pen'] == '1|0' and S['gabyStrat.fin'] == '', (S['gabyStrat.pen'], S['gabyStrat.fin']))

# --- depart anticipe : drive-through
STAND = 'function stand(arret) CARS[0].isInPitlane = true CARS[0].speedKmh = 80 run(3) if arret then CARS[0].speedKmh = 0 run(3) end CARS[0].speedKmh = 80 run(3) CARS[0].isInPitlane = false run(4) end function ligne(n) CARS[0].lapCount = n CARS[0].previousLapTimeMs = 90000 run(1) end '
def vol(cfg='DC_ONLY=1\nPENALTIES=1\n'):
    L, app = monde(cfg); L.execute(STAND + 'run(15) Formation.jump() run(1)'); return L, app, L.globals().STORE
L, app, S = vol()
verifie('depart anticipe : drive-through annonce, pas de secondes', S['gabyStrat.dt'] == 'DRIVE-THROUGH · ENCORE 3 TOURS' and 'DRIVE-THROUGH' in S['gabyStrat.msg'] and S['gabyStrat.pen'] == '0|0', (S['gabyStrat.dt'], S['gabyStrat.msg'], S['gabyStrat.pen']))
L.execute('ligne(1) ligne(2)'); verifie('dernier tour pour le faire', S['gabyStrat.dt'] == 'DRIVE-THROUGH · CE TOUR-CI', S['gabyStrat.dt'])
verifie('garde dans le fichier de course', '"dt":0' in open(app + '/f1e_race.json').read())
L.execute('stand(true)'); verifie('arret au stand : il reste a faire', S['gabyStrat.dt'] == 'DRIVE-THROUGH · CE TOUR-CI', S['gabyStrat.dt'])
L.execute('CARS[0].isInPitlane = true ligne(3)'); verifie('ligne passee dans les stands : pas trop tard', S['gabyStrat.dt'] == 'DRIVE-THROUGH EN COURS', S['gabyStrat.dt'])
L.execute('stand()'); verifie('passage sans arret : fait, rien de plus', S['gabyStrat.dt'] == '' and S['gabyStrat.pen'] == '0|0' and S['gabyStrat.msg'].endswith('FAIT'), (S['gabyStrat.dt'], S['gabyStrat.pen'], S['gabyStrat.msg']))
L, app, S = vol(); L.execute('ligne(1) ligne(2) ligne(3)'); verifie('pas fait en trois tours : +30 s', S['gabyStrat.dt'] == '' and S['gabyStrat.pen'] == '4|30', (S['gabyStrat.dt'], S['gabyStrat.pen']))
L, app, S = vol(); L.execute('CARS[0].isRaceFinished = true ligne(1) run(4)'); verifie('course finie avant : +20 s', S['gabyStrat.pen'] == '4|20' and '"grid":20' in open(app + '/f1e_race.json').read(), S['gabyStrat.pen'])
L, app, S = vol('DC_ONLY=1\nPENALTIES=1\nJUMP=0\n'); verifie('faux depart sans penalite (reglage)', S['gabyStrat.dt'] == '', S['gabyStrat.dt'])
sys.exit(1 if ko else 0)
