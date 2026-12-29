# -*- coding: utf-8 -*-
"""Panneaux a deplacer et a verrouiller (place.lua), et HUD CMRT corrige (argv[1], argv[2] : penalty et leaderboard, faits par panneaux.test.js)."""
import os, sys, traceback
import lupa.luajit21 as lj
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from imprevus_test import MOCK, APP
FAUX = r'''
MEM, STORE, MOUSE, DOWN, CLICK = MEM or {}, {}, { x = -1, y = -1 }, false, nil
ac.storage = function(k, d) return { get = function() return MEM[k] or d end, set = function(_, v) MEM[k] = v end } end
ac.load = function(k) return STORE[k] end ac.store = function(k, v) STORE[k] = v end
ui.MouseButton = { Left = 0, Right = 1 }
ui.mouseLocalPos = function() return MOUSE end ui.mouseDown = function() return DOWN end
ui.mouseClicked = function(b) return CLICK == (b or 0) end
ui.drawRect = function() end
Place = require('place')
Style = require('cmrtstyle')
function image(f) Place.update(0.05) TXT = {} if f then X, Y = f() end for _, h in ipairs(HUDS) do h('game') end CLICK = nil return table.concat(TXT, '|') end
function panneau() return Place.at('course', 460, 64) end
'''
def monde(avant=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True); L.execute('APP = [[' + APP + ']]'); L.execute(MOCK); L.execute(avant); L.execute(FAUX); return L
def ou(L): return round(L.eval('X')), round(L.eval('Y'))
TESTS = []
def test(f): TESTS.append(f); return f

@test
def deplacer_puis_garder():
    L = monde(); L.execute('image(panneau)'); assert ou(L) == (1120, 128), ou(L)
    L.execute('MOUSE = { x = 1200, y = 150 } CLICK = 0 DOWN = true image(panneau) MOUSE = { x = 300, y = 650 } image(panneau)'); assert ou(L) == (220, 628), ou(L)
    L.execute('DOWN = false image(panneau) MOUSE = { x = 900, y = 900 } image(panneau)'); assert ou(L) == (220, 628)
    L2 = monde("MEM = { ['place.course'] = '%s' }" % L.eval("MEM['place.course']")); L2.execute('image(panneau)'); assert ou(L2) == (220, 628), 'place gardee a la partie suivante'

@test
def verrou_au_clic_droit():
    L = monde(); L.execute('image(panneau) MOUSE = { x = 1200, y = 150 } CLICK = 1'); assert 'VERROUILLÉ' in L.eval('image(panneau)')
    L.execute('CLICK = 0 DOWN = true image(panneau) MOUSE = { x = 300, y = 650 } image(panneau) DOWN = false image(panneau)'); assert ou(L) == (1120, 128), 'verrouille : ne bouge plus'
    L.execute('MOUSE = { x = 1200, y = 150 } CLICK = 1'); assert 'DÉVERROUILLÉ' in L.eval('image(panneau)')
    L.execute('CLICK = 0 DOWN = true image(panneau) MOUSE = { x = 1210, y = 160 } image(panneau)'); assert ou(L) == (1130, 138)

@test
def reste_dans_l_ecran():
    L = monde(); L.execute('MOUSE = { x = 1200, y = 150 } CLICK = 0 DOWN = true image(panneau) MOUSE = { x = 5000, y = -300 } image(panneau)'); assert ou(L) == (1460, 0), ou(L)

@test
def placement():
    L = monde("ANCIEN = 1"); L.execute("STORE['gabyStrat.placement'] = 12"); assert L.eval('image()') == '' == L.eval('image()'), 'valeur d\'une partie d\'avant'
    L.execute('T = 13 function reglages() T = T + 0.05 STORE["gabyStrat.placement"] = T return image() end')
    t = L.eval('reglages()'); assert 'TOUR DE FORMATION' in t and 'FIN DE COURSE' in t and 'clic droit pour verrouiller' in t, t
    L.execute('MOUSE = { x = 960, y = 240 } CLICK = 0 DOWN = true reglages() MOUSE = { x = 960, y = 840 } reglages() DOWN = false reglages()')
    L.execute("image(function() return Place.at('centre', 980, 236) end)"); assert ou(L) == (470, 800), ou(L)
    L.execute('for i = 1, 20 do image() end'); assert L.eval('image()') == '', 'CMRT Settings ferme : plus de cadre'

@test
def vraie_fenetre():
    L = monde(); L.execute('''PIN, NOM = false, nil ac.accessAppWindow = function(n) NOM = n return { pinned = function() return PIN end, setPinned = function(_, v) PIN = v end } end
      MOUSE = { x = 10, y = 10 } CLICK = 1 Place.window('pit', 'CHRONO')'''); assert L.eval('PIN') is True and L.eval('NOM') == 'IMGUI_LUA_Strategie IA_pit' and L.eval('#TXT') == 0

CMRT = r'''
Time, LeaderboardScale = 100, 1 F1E_NB = 0
CLIPS, DESSINS = 0, {}
colors = { WHITE = 1 } settings = {}
ui.Alignment = { Center = 0 }
ui.measureDWriteText = function(t, s) return vec2(#t * s * 0.5, s) end
ui.dwriteDrawTextClipped = function(t, s) DESSINS[#DESSINS + 1] = { t = t, s = s } end
ui.dwriteDrawText = function(t, s, p) DESSINS[#DESSINS + 1] = { t = t, s = s, x = p.x } end
ui.pushClipRect = function() CLIPS = CLIPS + 1 end ui.popClipRect = function() CLIPS = CLIPS - 1 end
'''
@test
def texte_de_penalite():
    if len(sys.argv) < 2: return
    s = open(sys.argv[1], encoding='utf8').read(); s = s[s.index('local function f1eTexte'):s.index('function mod.main()')]
    L = monde(); L.execute(CMRT + s + 'function dessine(t, dt) DESSINS = {} Time = 100 + dt f1eTexte(t, 17, vec2(250, 60), 1, 100) return DESSINS[1] end')
    d = L.eval("dessine('CONTACT +5 s', 0)"); assert d.s == 17 and d.x is None
    d = L.eval("dessine(('x'):rep(32), 0)"); assert 13 < d.s < 17 and d.x is None, 'un peu trop long : reduit'
    d = lambda t: L.eval("dessine(('x'):rep(45), %s)" % t)
    w = 45 * 13 * 0.5
    assert d(0).s == 13 and d(0).x == 10 and d(0.9).x == 10, 'le debut se lit'
    assert abs(d(3).x + w - 240) < 0.01 and d(2).x < 10, 'la fin aussi, avant que le message parte'
    assert L.eval('CLIPS') == 0

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(bad and 1 or 0)
