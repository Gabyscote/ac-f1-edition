# -*- coding: utf-8 -*-
"""Symboles des touches (symboles.lua) et bandeau du retour en arriere, avec un faux Assetto Corsa. python3 tests/lua/symboles_test.py (pip install lupa)
Avec un chemin .png en plus (pip install pillow) : dessine le resultat, pour le regarder."""
import math, os, sys, traceback
import lupa.luajit21 as lj
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
OUT, INI = {}, {}
local function num(...) for _, v in ipairs({ ... }) do assert(type(v) == 'number' and v == v, 'nombre attendu') end end
function vec2(x, y) num(x, y) return { x = x, y = y } end
rgbm = setmetatable({}, { __call = function(_, r, g, b, m) return { r = r, g = g, b = b, mult = m } end })
local function rec(kind) return function(...) local a = { ... } OUT[#OUT + 1] = { kind, unpack(a, 1, 7) } end end
ui = { windowSize = function() return vec2(1920, 1080) end, KeyIndex = { J = 74 }, onExclusiveHUD = function(f) HUD = f end, CornerFlags = { Left = 1 }, DWriteFont = function(n) return n end, pushDWriteFont = function(n) FONT = n end, popDWriteFont = function() FONT = nil end,
  measureDWriteText = function(t, s) return vec2(MEASURE(t, s, FONT), s) end, dwriteDrawText = function(t, s, p, c) OUT[#OUT + 1] = { 'text', t, s, p, c, FONT } end }
for _, k in ipairs({ 'drawLine', 'drawRect', 'drawRectFilled', 'drawTriangleFilled', 'drawQuadFilled', 'drawCircle', 'drawCircleFilled' }) do ui[k] = rec(k) end
ac = { log = function(m) error(m) end, onCarCollision = function() end, SessionType = { Race = 3 }, isCarResetAllowed = function() return true end, ControlButton = function() return { pressed = function() return PRESS end, down = function() return false end } end,
  INIConfig = { controlsConfig = function() return { get = function(_, s, k, d) local v = (INI[s] or {})[k]; if v == nil then return d end return v end } end } }
'''
FORMES = '0:0:palette-g,0:1:palette-d,0:13:molette-moins,0:14:molette-plus'
def monde(ini=None, formes=FORMES):
    L = lj.LuaRuntime(unpack_returned_tuples=True); L.globals().APP = SRC; L.globals().MEASURE = lambda t, s, f: mesure(str(t), s, f)
    L.execute(MOCK); L.globals().FORMES = formes
    for s, kv in (ini or {}).items(): L.execute('INI[...] = {}', s); [L.execute('local a, b, c = ... INI[a][b] = c', s, k, v) for k, v in kv.items()]
    L.execute("Sym = require('symboles') Sym.configure({ FORMES = FORMES })"); return L
def mesure(t, s, f): return len(t) * s * 0.56
ROUE = {'HEADER': {'INPUT_METHOD': 'WHEEL'}, 'GEARDN': {'JOY': '0', 'BUTTON': '0'}, 'GEARUP': {'JOY': '0', 'BUTTON': '1', 'KEY': '0x41'}, 'DRS': {'JOY': '0', 'BUTTON': '9'}, 'TCUP': {'JOY': '0', 'BUTTON': '14'}, 'TCDN': {'JOY': '0', 'BUTTON': '13'},
  'A': {'JOY': '0', 'BUTTON': '-1', '__CM_POV': '0', '__CM_POV_DIR': '3', 'KEY': '-1'}, 'B': {'BUTTON': '-1', 'KEY': '0x4A', 'XBOXBUTTON': 'X'}, 'C': {'BUTTON': '-1', 'KEY': '-1'}}
def sym(L, sect, d=None):
    r = L.eval('function(s, d) local x = Sym.of(s, d) return x and (x.t .. " " .. tostring(x.n or x.a)) end')(sect, d); return r
TESTS = []
def test(f): TESTS.append(f); return f

@test
def symbole_de_chaque_action():
    L = monde(ROUE)
    assert [sym(L, s) for s in ('GEARDN', 'GEARUP', 'DRS', 'TCDN', 'TCUP', 'A', 'B', 'C', 'ABSENTE')] == ['palette-g 1', 'palette-d 2', 'rond 10', 'molette-moins 14', 'molette-plus 15', 'croix 3', 'key J', None, None]
    assert sym(L, 'ABSENTE', 74) == 'key J' and sym(L, 'C', 74) is None, 'une touche retiree ne revient pas'
    L = monde(dict(ROUE, HEADER={'INPUT_METHOD': 'X360'})); assert sym(L, 'B') == 'pad X' and sym(L, 'GEARUP') == 'key A'
    L = monde(dict(ROUE, HEADER={'INPUT_METHOD': 'KEYBOARD'})); assert sym(L, 'GEARUP') == 'key A' and sym(L, 'DRS') is None
    L = monde({}, ''); assert sym(L, 'GEARUP', 13) == 'key Entrée' and L.eval('Sym.method()') == 'WHEEL'
    L = monde(ROUE, ''); assert sym(L, 'GEARUP') == 'rond 2', 'sans dessin transmis : bouton rond'

@test
def tout_se_dessine_dans_sa_largeur():
    L = monde(ROUE)
    L.execute('''function essai(s) OUT = {} local w = Sym.draw(s, 100, 200, 40) assert(math.abs(w - Sym.width(s, 40)) < 0.01) assert(#OUT > 0)
      for _, o in ipairs(OUT) do for i = 2, 5 do local p = o[i]; if type(p) == 'table' and p.x then assert(p.x >= 98 and p.x <= 100 + w + 2 and p.y >= 198 and p.y <= 242, o[1] .. ' ' .. p.x .. ' ' .. p.y) end end end end
      for _, t in ipairs({ 'palette-g', 'palette-d', 'molette-moins', 'molette-plus', 'rond' }) do essai({ t = t, n = '12' }) end
      for a = 0, 3 do essai({ t = 'croix', a = a }) essai(Sym.key(37 + a)) end
      for _, k in ipairs({ 13, 32, 65, 97, 112, 200 }) do essai(Sym.key(k)) end
      for _, x in ipairs({ 'A', 'B', 'X', 'Y', 'LSHOULDER', 'START', 'LT', 'DPAD_UP' }) do essai(Sym.pad(x)) end''')

@test
def deuxieme_fonction():
    L = monde(dict(ROUE, D={'JOY': '0', 'BUTTON': '13', 'BUTTON_MODIFICATOR': '11'}, E={'JOY': '0', 'BUTTON': '13', 'BUTTON_MODIFICATOR': '-1'}))
    assert sym(L, 'D') == 'molette-moins 14' and L.eval('Sym.of("D").avec.n') == '12' and L.eval('Sym.of("E").avec') is None
    L.execute('OUT = {} local w = Sym.draw(Sym.of("D"), 100, 200, 40) assert(w == Sym.width(Sym.of("D"), 40))')
    o = [list(x.values()) for x in L.eval('OUT').values()]; assert [x[1] for x in o if x[0] == 'text'] == ['12', '+', '14']

def retour(ini, formes=FORMES):
    L = monde(ini, formes)
    L.execute('''Place = require('place') Retour = require('retour') Retour.configure({ RETOURS = 3, FORMES = FORMES })
      ac.getSession = function() return { type = 3 } end
      local car = setmetatable({ speedKmh = 200, engineLifeLeft = 1000, compoundIndex = 0, lapCount = 1, splinePosition = 0.3, gear = 5 }, { __index = function() return false end })
      ac.getCar = function() return car end ac.saveCarStateAsync = function(f) f(nil, {}) end ac.loadCarState = function() return true end
      ac.isControllerGearDownPressed = function() return DOWN end ac.isControllerGearUpPressed = function() return false end ac.isKeyDown = function() return false end ac.getJoystickCount = function() return 0 end
      ac.getGamepadAxisValue = function() return 0 end ac.isGamepadButtonPressed = function() return false end ac.GamepadAxis, ac.GamepadButton = {}, {}
      physics = setmetatable({}, { __index = function() return function() end end })
      local sim = { isSessionStarted = true, carsCount = 1, currentSessionIndex = 0 }
      for _ = 1, 600 do Retour.update(0.02, sim) end PRESS = true Retour.update(0.02, sim) PRESS = false assert(Retour.on)
      Retour.update(0.02, sim) DOWN = true for _ = 1, 50 do Retour.update(0.02, sim) end OUT = {} HUD('game')''')
    return L
@test
def bandeau_du_retour_en_arriere():
    for m, attendu in (('WHEEL', 'drawQuadFilled'), ('X360', 'drawCircleFilled'), ('KEYBOARD', 'drawTriangleFilled')):
        L = retour(dict(ROUE, HEADER={'INPUT_METHOD': m})); o = [list(x.values()) for x in L.eval('OUT').values()]
        t = [x[1] for x in o if x[0] == 'text']; assert 'Reculer' in t and 'Avancer' in t and 'Repartir' in t and any(x[0] == attendu for x in o), (m, t)

def image(png):
    from PIL import Image, ImageDraw, ImageFont
    global mesure
    fonts = {}
    def police(f, s):
        k = (str(f), round(s * 2))
        if k not in fonts:
            ft = ImageFont.truetype(os.environ.get('POLICE', 'DejaVuSans.ttf'), round(s * 2))
            try: ft.set_variation_by_axes([700 if 'Bold' in str(f) else 500, 112])
            except Exception: pass
            fonts[k] = ft
        return fonts[k]
    mesure = lambda t, s, f: police(f, s).getlength(t) / 2
    im = Image.new('RGB', (2100, 1560), (70, 84, 92))
    for i, m in enumerate(('WHEEL', 'X360', 'KEYBOARD')):
        L = retour(dict(ROUE, HEADER={'INPUT_METHOD': m}, **{'gaby.f1e/Retour en arriere': {'JOY': '0', 'BUTTON': '11', 'KEY': '0x4A'}}))
        lay = Image.new('RGBA', im.size, (0, 0, 0, 0)); ox, oy = -435, -130 + i * 260
        P = lambda p: ((p.x + ox) * 2, (p.y + oy) * 2); K = lambda c: (int(c.r * 255), int(c.g * 255), int(c.b * 255), int(c.mult * 255))
        for o in L.eval('OUT').values():
            o = [o[j] for j in range(1, 9)]; c = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(c); k = o[0]
            if k == 'text': d.text(P(o[3]), o[1], font=police(o[5], o[2]), fill=K(o[4]))
            elif k == 'drawLine': d.line([P(o[1]), P(o[2])], fill=K(o[3]), width=max(1, round((o[4] or 1) * 2)))
            elif k == 'drawRectFilled': d.rounded_rectangle([P(o[1]), P(o[2])], (o[4] or 0) * 2, fill=K(o[3]))
            elif k == 'drawRect': d.rounded_rectangle([P(o[1]), P(o[2])], (o[4] or 0) * 2, outline=K(o[3]), width=round((o[6] or 1) * 2))
            elif k == 'drawTriangleFilled': d.polygon([P(p) for p in o[1:4]], fill=K(o[4]))
            elif k == 'drawQuadFilled': d.polygon([P(p) for p in o[1:5]], fill=K(o[5]))
            else:
                (x, y), r = P(o[1]), o[2] * 2
                d.ellipse([x - r, y - r, x + r, y + r], **({'fill': K(o[3])} if k == 'drawCircleFilled' else {'outline': K(o[3]), 'width': round((o[5] or 1) * 2)}))
            lay = Image.alpha_composite(lay, c)
        im.paste(lay, (0, 0), lay)
    im.save(png)

if __name__ == '__main__':
    if len(sys.argv) > 1: image(sys.argv[1]); sys.exit()
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
