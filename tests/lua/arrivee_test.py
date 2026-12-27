# -*- coding: utf-8 -*-
"""Scene d'arrivee (arrivee.lua) avec un faux Assetto Corsa. python3 tests/lua/arrivee_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
local Vm = {} Vm.__index = Vm
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, Vm) end
Vm.__add = function(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
Vm.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
Vm.__mul = function(a, b) if type(a) == 'number' then a, b = b, a end return vec3(a.x * b, a.y * b, a.z * b) end
Vm.__div = function(a, b) return a * (1 / b) end
function Vm:length() return math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function Vm:normalize() local l = self:length() self.x, self.y, self.z = self.x / l, self.y / l, self.z / l return self end
function vec2(x, y) return { x = x, y = y } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
CARS, STORE, LOG, DRAW, KEY, BTN, MUR, FOV = {}, {}, {}, {}, false, {}, nil, {}
AUTO, REFUS, PRISE, PRISES, RENDUES, PHYS = false, false, true, 0, 0, true
SIM = { currentSessionIndex = 0, isSessionStarted = false, trackLengthM = 5000, carsCount = 6, cameraMode = 0, isVRMode = false, isPaused = false, isInMainMenu = false, isLookingAtSessionResults = false }
SES = { type = 3 }
script = {}
ac = { FolderID = {}, getFolder = function() return '/nulle/part' end, SessionType = { Race = 3 }, CameraMode = { Cockpit = 0, Free = 6 }, GamepadButton = { A = 1 },
  log = function(t) LOG[#LOG + 1] = t end, getCar = function(i) return CARS[i] end, getSim = function() return SIM end, getSession = function() return SES end,
  getDriverName = function(i) return i == 0 and 'Gabriel Roger' or 'Pilote ' .. i end, store = function(k, v) STORE[k] = v end, load = function(k) return STORE[k] end,
  setCurrentCamera = function(m) SIM.cameraMode = m end, isKeyDown = function() return KEY end, isGamepadButtonPressed = function() return false end,
  getJoystickCount = function() return 1 end, getJoystickButtonsCount = function() return 12 end, isJoystickButtonPressed = function(_, b) return BTN[b] == true end,
  -- piste droite le long de z, 12 m de large
  worldCoordinateToTrack = function(p) return vec3(p.x / 6, p.y, (p.z / 5000) % 1) end, trackCoordinateToWorld = function(p) return vec3(p.x * 6, p.y, p.z * 5000) end,
  onRelease = function(f) QUITTER = f end,
  grabCamera = function() if not PRISE then return nil, 'prise par un autre' end PRISES = PRISES + 1 SIM.cameraMode = 6 CAM = { transform = {}, dispose = function() RENDUES = RENDUES + 1 end } return CAM end }
physics = { allowed = function() return PHYS end, setCarAutopilot = function(a) AUTO = a if not REFUS then CARS[0].isAIControlled = a end end,
  raycastTrack = function(from, dir, l) return MUR and MUR(from, dir, l) or -1 end }
ui = { CornerFlags = {}, DWriteFont = function(n) return n end, pushDWriteFont = function(n) POLICE = n end, popDWriteFont = function() end, windowSize = function() return vec2(W or 1920, H or 1080) end,
  measureDWriteText = function(t, s) return vec2(MESURE and MESURE(t, s, POLICE) or #t * s * 0.5, s) end, dwriteDrawText = function(t, s, p, c) DRAW[#DRAW + 1] = { 'T', t, s, p.x, p.y, c, POLICE } end,
  drawRectFilled = function(p, q, c) DRAW[#DRAW + 1] = { 'R', p.x, p.y, q.x, q.y, c } end, drawRectFilledMultiColor = function(p, q, c, d, e) DRAW[#DRAW + 1] = { 'G', p.x, p.y, q.x, q.y, e } end,
  onExclusiveHUD = function(f) HUD = f end }
for i = 0, 5 do CARS[i] = { position = vec3(1, 0, 4990 - i * 20), look = vec3(0, 0, 1), speedMs = 70, speedKmh = 252, racePosition = i + 1, isRaceFinished = false, isInPitlane = false, isInPit = false,
  isAIControlled = i > 0, acceleration = vec3(), brake = 0, bestLapTimeMs = 92456 } end
M = require('arrivee')
CONF = { CUTSCENE = 1, PTS = 10 }
function run(s) for _ = 1, math.floor(s * 50 + 0.5) do for i = 0, 5 do CARS[i].position.z = CARS[i].position.z + 1.4 end
  M.update(0.02, SIM, -1)
  if CAM and STORE['gabyStrat.scene'] == 1 and CAM.transform.look then local l = CAM.transform.look assert(l.x == l.x and l:length() > 1, 'cadrage') FOV[#FOV + 1] = CAM.fov end end end
function hud() DRAW = {} return HUD('game') end
function dit(t) for _, d in ipairs(DRAW) do if d[1] == 'T' and d[2]:find(t, 1, true) then return true end end return false end
function course(avant) M.configure(CONF) run(0.1) SIM.isSessionStarted = true if avant then avant() end run(10) end
function ligne(i) CARS[i or 0].isRaceFinished = true end
'''
def monde(avant='', conf=None):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK)
    if conf is not None: L.execute('CONF = {%s}' % conf)
    L.execute(avant); L.execute('course()'); return L
etat = lambda L: L.eval("STORE['gabyStrat.scene']")
log = lambda L: ' | '.join(L.eval('LOG').values())
def au_repos(L): return L.eval('AUTO') is False and etat(L) in (0, None) and L.eval('PRISES') == L.eval('RENDUES') and not L.eval('M.on')
TESTS = []
def test(f): TESTS.append(f); return f

@test
def deroule_complet():
    L = monde('SIM.carsCount = 6; for i = 0, 5 do CARS[i].racePosition = ({ [0] = 5, 1, 2, 3, 4, 6 })[i] end')
    assert L.eval('AUTO') is False and etat(L) == 0, 'rien avant la ligne'
    L.execute("for i = 0, 5 do CARS[i].racePosition = ({ [0] = 2, 1, 3, 4, 5, 6 })[i] end ligne(1) run(1) ligne(0) run(0.3)")
    assert L.eval('AUTO') is False, 'le dernier tour est note avant'
    L.execute('run(1.5)'); assert L.eval('AUTO') is True and etat(L) == 1 and L.eval('PRISES') == 1
    assert L.eval('hud()') is True and L.eval("dit('PODIUM')") and L.eval("dit('P2')") and L.eval("dit('3 places gagnées')") and L.eval("dit('1:32.456')")
    L.execute('CARS[0].racePosition = 4 ligne(2) run(8)')  # double pendant la rentree : la place ne bouge plus
    L.execute('hud()'); assert L.eval("dit('Gabriel Roger')") and L.eval("dit('Pilote 1')") and L.eval("dit('Pilote 2')") and not L.eval("dit('4')")
    L.execute('run(3.4)'); assert L.eval('RENDUES') == 1 and L.eval('AUTO') is True, 'vue rendue avant le volant'
    L.execute('run(0.5)'); assert etat(L) == 2 and L.eval('SIM.cameraMode') == 0 and L.eval('hud()') is None and L.eval("dit('Tu reprends le volant dans')")
    L.execute('run(3)'); assert au_repos(L), log(L)
    L.execute('run(30)'); assert L.eval('PRISES') == 1, 'une seule fois'
    f = list(L.eval('FOV').values()); assert all(11 < x < 61 for x in f)

@test
def volant_rendu_au_calme():
    L = monde('CARS[0].acceleration.x = 2'); L.execute('ligne() run(0.6 + 12.6 + 3.5)')
    assert L.eval('AUTO') is True and L.eval('hud()') is None and L.eval("dit('ligne droite')")
    L.execute('CARS[0].acceleration.x = 0 run(0.1)'); assert au_repos(L)
    L = monde('CARS[0].acceleration.x = 2'); L.execute('ligne() run(25)'); assert au_repos(L), 'jamais bloque en pilote automatique'

@test
def passer():
    L = monde('BTN[7] = true'); L.execute('ligne() run(2) BTN[1] = true run(0.1) BTN[1] = false run(0.5)'); assert etat(L) == 1, 'une palette ou un bouton deja enfonce ne passe pas'
    L.execute('BTN[3] = true run(1) BTN[3] = false'); assert L.eval('RENDUES') == 1 and L.eval('AUTO') is True
    L.execute('run(3.2)'); assert au_repos(L)

@test
def jamais_sans_pilote():
    for avant, mot in (('REFUS = true', 'pilote automatique'), ('PRISE = false', 'camera'), ('PHYS = false', 'indisponible')):
        L = monde(avant); L.execute('ligne() run(5)'); assert au_repos(L) and mot in log(L), (avant, log(L))
    L = monde(); L.execute('ligne() run(3) CARS[0].isAIControlled = false run(0.1)'); assert au_repos(L)
    L = monde(); L.execute("ligne() run(3) ac.trackCoordinateToWorld = nil CARS[0].position = nil"); 
    L.execute('M.update(0.02, SIM, -1)'); assert au_repos(L) and 'erreur' in log(L), log(L)

@test
def pas_de_scene():
    for avant, conf in (('', 'CUTSCENE = 0'), ('SIM.isVRMode = true', None), ('CARS[0].isInPitlane = true', None), ('CARS[0].speedKmh = 20', None), ('SES.type = 2', None)):
        L = monde(avant, conf); L.execute('ligne() run(20)'); assert au_repos(L) and L.eval('PRISES') == 0, avant
    L = monde('', 'CUTSCENE = 1'); L.execute('M.configure(CONF) ligne() run(20)'); assert L.eval('PRISES') == 0, 'appli relancee apres l\'arrivee'

@test
def arrets():
    for s in ('SIM.isInMainMenu = true run(0.1)', 'SIM.isLookingAtSessionResults = true run(0.1)', 'M.configure(nil)', 'M.stop()', 'QUITTER()', 'SIM.isSessionStarted = false run(0.1)'):
        L = monde(); L.execute('ligne() run(3)'); assert etat(L) == 1; L.execute(s); assert au_repos(L), s
    L = monde(); L.execute('ligne() run(3) SIM.isPaused = true run(60)'); assert etat(L) == 1, 'la pause arrete le temps'
    # course recommencee : la scene revient
    L = monde(); L.execute('ligne() run(30) SIM.isSessionStarted = false CARS[0].isRaceFinished = false run(1) SIM.isSessionStarted = true run(10) ligne() run(3)'); assert L.eval('PRISES') == 2

@test
def titres():
    def t(pos, conf='CUTSCENE = 1, PTS = 10', avant=''):
        L = monde('', conf); L.execute(avant + ' CARS[0].racePosition = %d for i = 1, 5 do CARS[i].racePosition = i < %d and i or i + 1 end ligne() run(2) hud()' % (pos, pos)); return L
    assert t(1).eval("dit('VICTOIRE')") and t(5).eval("dit('DANS LES POINTS')") and t(5, 'CUTSCENE = 1, PTS = 3').eval("dit('ARRIVÉE')")
    L = t(1, avant="STORE['gabyStrat.pen'] = '4|10'"); assert not L.eval("dit('VICTOIRE')") and L.eval("dit('Pénalité de 10 s')")
    L = t(4, "CUTSCENE = 1, PTS = 10, CLS = 'BAAABB'"); assert L.eval("dit('VICTOIRE')") and L.eval("dit('Dans ta catégorie')")  # premier de sa classe

@test
def murs():
    L = monde('MUR = function(_, _, l) return math.min(3, l * 0.5) end'); L.execute('ligne() run(6)')  # jamais degage : on reste pres de la voiture
    assert etat(L) == 1 and L.eval('(CAM.transform.position - CARS[0].position):length()') < 4
    L.execute('run(12)'); assert au_repos(L), log(L)

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
