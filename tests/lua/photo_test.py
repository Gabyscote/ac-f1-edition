# -*- coding: utf-8 -*-
"""Mode photo (extras/photo) avec un faux Assetto Corsa. python3 tests/lua/photo_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
MODE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'app', 'extras', 'photo', 'ac-paddock-photo', 'mode.lua').replace('\\', '/')
MOCK = r'''
local Vm = {} Vm.__index = Vm
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, Vm) end
Vm.__add = function(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
Vm.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
Vm.__mul = function(a, b) if type(a) == 'number' then a, b = b, a end return vec3(a.x * b, a.y * b, a.z * b) end
Vm.__div = function(a, b) return a * (1 / b) end
function Vm:length() return math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function Vm:clone() return vec3(self.x, self.y, self.z) end
local V2 = {} function vec2(x, y) return setmetatable({ x = x, y = y }, V2) end V2.__div = function(a, b) return vec2(a.x / b, a.y / b) end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
CARS, KEYS, SAVED, TXT, LOG, UI, MOUSE = {}, {}, nil, {}, {}, {}, { 0, 0 }
USER, OPEN, SHOTS, NOINPUT, COLL, SENS, PHYS, SOL, MUR = 0, 0, 0, {}, {}, -1, true, function() return 0 end, nil
SIM = { carsCount = 3, trackLengthM = 5000, isInMainMenu = false, isPaused = false, isReplayActive = false, isWindowForeground = true, cameraMode = 6 }
SCENE = { track = 'spa', layout = '', sortie = 'sortie.json', cars = { { car = 'c0', skin = 's0' }, { car = 'c1', skin = 's1' }, { car = 'c2', skin = 's2' } }, places = {} }
script = {}
JSON = { parse = function() return SCENE end, stringify = function(t) return t end }
io = { load = function() return 'x' end, save = function(f, d) SAVED = d SAVED.f = f end }
for i = 0, 2 do CARS[i] = { position = vec3(100 + i * 5, 0, 0), look = vec3(1, 0, 0), side = vec3(0, 0, 1), up = vec3(0, 1, 0), aabbSize = vec3(2, 1.2, 5), aabbCenter = vec3(0, 0.6, 0), speedKmh = 0, isDriverVisible = true, headlightsActive = false } end
local function pose(i, p, d) local c = CARS[i] c.position = p:clone() c.look = d * SENS c.side = vec3(c.look.z, 0, -c.look.x) end
ac = { FolderID = {}, ScreenshotFormat = {}, CameraMode = { Cockpit = 0 }, getFolder = function() return '' end, log = function(t) LOG[#LOG + 1] = t end, getSim = function() return SIM end,
  getCar = function(i) return CARS[i] end, getCarID = function(i) return 'c' .. i end, getCarName = function(i) return 'Voiture ' .. i end, getUI = function() return UI end,
  isKeyDown = function(k) return KEYS[k] == true end, accessMouseDelta = function() local m = MOUSE MOUSE = { 0, 0 } return vec2(m[1], m[2]) end,
  grabCamera = function() OPEN = OPEN + 1 CAM = { transform = {}, dispose = function() OPEN = OPEN - 1 end } return CAM end, setAppsHidden = function(v) HIDDEN = v end, hideCarLabels = function() end,
  trackCoordinateToWorld = function(p) return vec3(p.x * 6, 0, p.z * 5000) end, disableQuickMenuPitstop = function() end, disableCarRecovery = function() end, focusCar = function(i) FOCUS = i end, setTargetCar = function() end,
  getAssists = function() return {} end, setCurrentCamera = function(m) SIM.cameraMode = m end, setDriverVisible = function(i, v) CARS[i].isDriverVisible = v end, setHeadlights = function() end,
  setWeatherTimeOffset = function(s) HEURE = s return true end, makeScreenshot = function(_, _, f) SHOTS = SHOTS + 1 CB = f end, onRelease = function(f) QUIT = f end }
physics = { allowed = function() return PHYS end, setUserControlledCar = function(i) USER = i end, setCarNoInput = function(v) NOINPUT[0] = v end, setAINoInput = function(i, v) NOINPUT[i] = v end,
  setCarPosition = pose, setAICarPosition = pose, setCarVelocity = function() end, awakeCar = function() end, setAssists = function() end, disableCarCollisions = function(i, v) COLL[i] = v end,
  raycastTrack = function(from, dir, l) if dir.y < -0.99 then local s = SOL(from.x, from.z) if s and from.y >= s and from.y - s <= l then return from.y - s end return -1 end return MUR and MUR(from, dir, l) or -1 end }
ui = { pushDWriteFont = function() end, popDWriteFont = function() end, measureDWriteText = function(t, s) return vec2(#t * s / 2, s) end, dwriteDrawText = function(t) TXT[#TXT + 1] = t end,
  drawRectFilled = function() end, drawCircleFilled = function() end, windowSize = function() return vec2(1920, 1080) end }
function run(s) for _ = 1, math.floor(s * 50 + 0.5) do script.update(0.02) UI = {} end end
function tap(k) KEYS[k] = true run(0.02) KEYS[k] = nil run(0.02) end
function hold(k, s) KEYS[k] = true run(s) KEYS[k] = nil end
function click(right) UI = right and { isMouseRightKeyClicked = true } or { isMouseLeftKeyClicked = true } run(0.02) end
function wheel(n) UI = { mouseWheel = n } run(0.02) end
function dit(t) TXT = {} script.drawUI() for _, x in ipairs(TXT) do if x:find(t, 1, true) then return true end end return false end
-- tourne la souris jusqu'a regarder un point
function vise(p) local d, l = p - CAM.transform.position, CAM.transform.look
  local dy = math.atan2(d.x, d.z) - math.atan2(l.x, l.z) local dp = math.atan2(d.y, math.sqrt(d.x ^ 2 + d.z ^ 2)) - math.asin(l.y)
  local k = 0.0022 * CAM.fov / 50 MOUSE = { -dy / k, -dp / k } run(0.02) end
function loin(a, b) return (a - b):length() end
'''
def monde(avant='', t=3):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute(MOCK); L.execute(avant); L.execute(open(MODE, encoding='utf8').read()); L.execute('run(%s)' % t)
    return L
TESTS = []
def test(f): TESTS.append(f); return f

@test
def depart(L=None):
    L = monde()
    L.execute('''assert(USER == -1 and OPEN == 1 and HIDDEN and #LOG == 0, LOG[1])
      for i = 0, 2 do assert(NOINPUT[i], 'garee') assert(CARS[i].look.z > 0.99, 'dans le sens de la piste') end
      assert(loin(CARS[0].position, CARS[1].position) > 5)
      assert(math.abs(CAM.transform.position.y - 1.7) < 0.01, 'yeux a 1,70 m') assert(dit('Voiture 0'), 'premiere voiture visee')''')

@test
def sens_inverse_corrige():
    monde('SENS = 1').execute("assert(CARS[0].look.z > 0.99) assert(#LOG == 0)")

@test
def places_reprises_et_nouvelle_voiture():
    L = monde('SCENE.places = { false, { p = { -2.7, 0, 25 }, d = { 1, 0, 0 } } }')
    L.execute('''assert(loin(CARS[1].position, vec3(-2.7, 0, 25)) < 0.01 and CARS[1].look.x > 0.99)
      for _, i in ipairs({ 0, 2 }) do assert(loin(CARS[i].position, CARS[1].position) > 5, 'pas l une dans l autre') end''')

@test
def marcher_et_voler():
    L = monde('SOL = function(x, z) return z > 45 and 0.4 or 0 end')
    L.execute('''local a = CAM.transform.position:clone() local l = CAM.transform.look:clone()
      hold(83, 1) local b = CAM.transform.position assert(math.abs(loin(a, b) - 2.2) < 0.3, 'recule de 2 m en 1 s : ' .. loin(a, b))
      -- a droite : regard x haut, repere de la main droite
      local p = b:clone() l = CAM.transform.look hold(68, 0.5) local d = CAM.transform.position - p assert(d.x * -l.z + d.z * l.x > 0.5, 'D va a droite')
      l = CAM.transform.look:clone() MOUSE = { 100, 0 } run(0.02) local n = CAM.transform.look assert((n - l).x * -l.z + (n - l).z * l.x > 0.05, 'souris a droite, regard a droite')
      tap(70) hold(82, 2) assert(CAM.transform.position.y > 15, 'R monte') hold(67, 10) assert(CAM.transform.position.y > 0, 'jamais sous le sol')
      tap(70) run(2) local g = CAM.transform.position assert(math.abs(g.y - SOL(g.x, g.z) - 1.7) < 0.05, 'revient a pied au sol')''')

@test
def on_ne_traverse_ni_voiture_ni_mur():
    monde().execute('''hold(90, 6) local p, c = CAM.transform.position, CARS[0].position
      assert(math.abs(p.x - c.x) > 1.25 or math.abs(p.z - c.z) > 2.75, 'dans la voiture')''')
    monde("MUR = function(from, dir, l) return dir.z > 0.5 and math.max(0, 35 - from.z) < l and math.max(0, 35 - from.z) or -1 end").execute(
        'hold(83, 5) assert(CAM.transform.position.z < 35, CAM.transform.position.z)')

@test
def attraper_poser_annuler():
    L = monde('SCENE.places = { { p = { 0, 0, 0 }, d = { 0, 0, 1 } }, { p = { 300, 0, 0 }, d = { 0, 0, 1 } }, { p = { 300, 0, 50 }, d = { 0, 0, 1 } } }')
    L.execute('''click() assert(COLL[0] == true, 'tenue') assert(dit('clic pour poser'))
      local a = CARS[0].position:clone() MOUSE = { 200, 0 } run(0.2) assert(loin(a, CARS[0].position) > 0.5, 'suit le regard') assert(math.abs(CARS[0].position.y) < 0.01)
      local f = CARS[0].look:clone() wheel(3) run(0.1) assert(math.abs(math.deg(math.acos(f.x * CARS[0].look.x + f.z * CARS[0].look.z)) - 18) < 0.5, 'molette')
      local b = CARS[0].position:clone() click() assert(COLL[0] == false) MOUSE = { -200, 0 } run(1) assert(loin(b, CARS[0].position) < 0.01, 'posee')
      assert(SAVED and SAVED.f == 'sortie.json' and #SAVED.cars == 3 and math.abs(SAVED.cars[1].p[1] - b.x) < 0.01, 'place notee')
      vise(CARS[0].position + vec3(0, 0.6, 0)) click() assert(COLL[0], 'reprise') MOUSE = { 300, 0 } run(0.2) click(true) run(0.1) assert(loin(b, CARS[0].position) < 0.01, 'clic droit remet') assert(COLL[0] == false)''')

@test
def pas_de_voiture_dans_une_autre():
    L = monde('SCENE.places = { { p = { 0, 0, 0 }, d = { 0, 0, 1 } }, { p = { 4, 0, 0 }, d = { 0, 0, 1 } }, { p = { 50, 0, 50 }, d = { 0, 0, 1 } } }')
    L.execute('''vise(CARS[0].position) click() assert(COLL[0]) vise(CARS[1].position) run(0.1)
      assert(loin(CARS[0].position, CARS[1].position) < 2, loin(CARS[0].position, CARS[1].position)) click() assert(COLL[0] == true and dit('Trop pr'), 'refus')''')

@test
def conduire_n_importe_laquelle():
    L = monde('SCENE.places = { { p = { 0, 0, 0 }, d = { 0, 0, 1 } }, { p = { 4, 0, 0 }, d = { 0, 0, 1 } }, { p = { 50, 0, 50 }, d = { 0, 0, 1 } } }')
    L.execute('''tap(70) hold(68, 1) tap(70) run(1)
      vise(CARS[2].position + vec3(0, 0.6, 0)) tap(69) assert(USER == -1 and dit('Approche-toi'), 'trop loin')
      for i = 1, 600 do if loin(CAM.transform.position, CARS[2].position) < 5 then break end vise(CARS[2].position + vec3(0, 0.6, 0)) hold(90, 0.2) end
      tap(69) assert(USER == 2 and FOCUS == 2 and NOINPUT[2] == false and NOINPUT[0] == true and OPEN == 0 and HIDDEN == false, 'au volant')
      run(3) assert(SIM.cameraMode == 0 and USER == 2 and NOINPUT[2] == false, 'le garde du stationnement la laisse')
      CARS[2].speedKmh = 80 tap(69) assert(USER == 2 and dit('Arr'), 'pas en roulant')
      CARS[2].speedKmh = 0 CARS[2].position = vec3(80, 0, 80) tap(69) assert(USER == -1 and NOINPUT[2] == true and OPEN == 1 and loin(CAM.transform.position, CARS[2].position) < 4, 'descendu a cote')
      assert(SAVED.cars[3].p[1] == 80)''')

@test
def photo_sans_interface():
    L = monde()
    L.execute('''tap(32) run(0.2) assert(SHOTS == 1) assert(not dit('Voiture') and #TXT == 0, 'rien a l ecran') local p = CAM.transform.position:clone() hold(83, 0.5) assert(loin(p, CAM.transform.position) < 0.001, 'ne bouge pas')
      CB(nil) assert(dit('Photo enregistr')) tap(32) run(0.2) assert(SHOTS == 2) run(21) assert(dit('Photo rat'), 'jamais bloque')
      wheel(5) assert(CAM.fov == 35) tap(66) assert(CAM.dofFactor == 1 and CAM.dofDistance > 1) tap(80) tap(72) assert(not dit('ZQSD')) tap(84) assert(HEURE == 900)''')

@test
def refus_et_pannes():
    monde('PHYS = false').execute("assert(OPEN == 0 and USER == 0) assert(dit('CSP refuse'))")
    L = monde(); L.execute("click() ac.getUI = function() error('casse') end run(0.1) assert(OPEN == 0 and USER == 0 and HIDDEN == false and COLL[0] == false) assert(dit('casse'))")
    # ouvert depuis Content Manager, sans le launcher : marche, mais n'ecrit rien
    monde("SCENE.cars[2].car = 'autre'").execute("assert(OPEN == 1) click() click() run(2) assert(SAVED == nil)")
    monde().execute("SIM.isPaused = true local p = CAM.transform.position:clone() hold(83, 1) assert(loin(p, CAM.transform.position) == 0) SIM.isPaused = false QUIT() assert(OPEN == 0)")
    monde('SIM.trackLengthM = 0').execute("assert(CARS[0].position.x == 100 and OPEN == 1, 'sans ligne : reste au stand')")

bad = 0
for f in TESTS:
    try: f(); print('ok   ' + f.__name__)
    except Exception: bad += 1; print('ECHEC ' + f.__name__); traceback.print_exc(limit=1)
sys.exit(1 if bad else 0)
