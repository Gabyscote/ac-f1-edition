# -*- coding: utf-8 -*-
"""Fin de course sans le menu du jeu (fin.lua, final.lua) avec un faux Assetto Corsa. python3 tests/lua/final_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arrivee_test import MOCK, APP
import podium_test
SUITE = podium_test.SUITE.replace("M = require('podium') BILAN = require('bilan')", r'''
HUDS, FERME, POSE, TOUCHE = {}, 0, nil, nil
ui.onExclusiveHUD = function(f) HUDS[#HUDS + 1] = f end
ac.isKeyDown = function(k) return TOUCHE == k end
ac.shutdownAssettoCorsa = function() FERME = FERME + 1 end
ac.getTrackName = function() return 'Circuit' end
physics.setCarPosition = function(i, p) POSE = p CARS[i].position = vec3(p.x, p.y, p.z) end
SIM.sessionsCount = 1
M, BILAN, TAB, FIN, FINAL = require('podium'), require('bilan'), require('tableau'), require('fin'), require('final')
function hud(mode) DRAW = {} local r for _, f in ipairs(HUDS) do r = r or f(mode or 'game') end return r end
''').replace('CONF = { PODIUM = 1 }', 'CONF = { PODIUM = 1, FINAL = 1 }')
AV = "BILAN.update(0.02, SIM, -1) M.update(0.02, SIM, -1)"
assert AV in SUITE and "HUDS" in SUITE
SUITE = SUITE.replace(AV, "FIN.update(0.02, SIM) BILAN.update(0.02, SIM, -1) M.update(0.02, SIM, -1) TAB.update(0.02, SIM) FINAL.update(0.02, SIM) if ROULE then CARS[0].position = CARS[0].position + vec3(0, 0, 1) end")
SUITE = SUITE.replace('BILAN.configure(CONF) M.configure(CONF)', 'BILAN.configure(CONF) M.configure(CONF) TAB.configure(CONF) FIN.configure(CONF) FINAL.configure(CONF)')
def monde(avant='', conf=None):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK.replace("M = require('arrivee')", '')); L.execute(SUITE)
    if conf is not None: L.execute('CONF = {%s}' % conf)
    L.execute(avant); L.execute('depart()'); return L
log = lambda L: ' | '.join(L.eval('LOG').values())
dit = lambda L, t: L.eval('dit')(t)
RES = 'SIM.isLookingAtSessionResults = true '
def caches(L): assert L.eval("hud('results')") in (True, 'apps'), 'le menu du jeu est visible : ' + log(L)
TESTS = []
def test(f): TESTS.append(f); return f

@test
def le_jeu_continue_jusqu_au_stand():
    L = monde(); L.execute('ROULE = true fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(5)'); caches(L)
    assert L.eval("hud('results')") == 'apps' and dit(L, 'ARRIVÉE'), 'le panneau du tour de cooldown reste'
    L.execute('avance(200)'); caches(L); assert not L.eval('M.on') and not L.eval('FINAL.on'), 'tu roules encore'
    L.execute('ROULE = false for i = 0, 5 do garer(i) end avance(4)'); caches(L); assert L.eval('M.on') and dit(L, 'PODIUM') and L.eval('POSE') is None, log(L)
    L.execute('avance(30)'); caches(L); assert L.eval('FINAL.on') and dit(L, 'CLASSEMENT FINAL') and dit(L, 'Gabriel Roger') and L.eval('FERME') == 0, log(L)
    L.execute('avance(24)'); assert L.eval('FERME') == 1, log(L)

@test
def le_jeu_se_fige_aux_resultats():
    for fige in ('', 'SIM.isPaused = true ', 'SIM.isSessionStarted = false '):
        L = monde(); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + fige + 'avance(1)'); caches(L); assert not L.eval('M.on')
        L.execute('avance(3)'); caches(L); assert L.eval('M.on') and L.eval('POSE'), fige + log(L)
        L.execute('avance(30)'); caches(L); assert L.eval('FINAL.on'), fige + log(L)
        L.execute('avance(24)'); assert L.eval('FERME') == 1, fige + log(L)

@test
def musique_de_fin():
    faux = '''SON = {n = 0, v = 0, on = false} ui.MediaPlayer = function() SON.n = SON.n + 1 local x = {} function x:setSource(f) SON.f = f return x end function x:setAutoPlay(b) SON.on = b return x end
      function x:setLooping() return x end function x:setVolume(v) SON.v = v return x end function x:pause() SON.on = false return x end return x end '''
    L = monde(faux, "PODIUM = 1, FINAL = 1, MUSIQUE = 'D:/data/fin.mp3', MUSIQUE_VOL = 50")
    L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(1)'); assert L.eval('SON.n') == 0
    L.execute('avance(8)'); assert L.eval('SON.n') == 1 and L.eval('SON.f') == 'D:/data/fin.mp3' and abs(L.eval('SON.v') - 0.5) < 0.01, log(L)
    L.execute('avance(25)'); assert L.eval('FINAL.on') and L.eval('SON.n') == 1, 'un seul lecteur, sans coupure'
    L = monde(faux); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(40)'); assert L.eval('SON.n') == 0, 'aucune musique choisie'

@test
def sans_podium_ou_sans_arrivee():
    L = monde(conf='FINAL = 1'); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(3)'); caches(L); assert L.eval('FINAL.on'), log(L)
    L = monde(); L.execute('fini(3, 5, 1, 2, 4) ' + RES + 'avance(4)'); caches(L); assert L.eval('FINAL.on'); L.execute('avance(24)'); assert L.eval('FERME') == 1, 'abandon : ' + log(L)

@test
def echap_rend_le_menu():
    for avance in (1, 4, 35):
        L = monde(); L.execute('fini(3, 0, 5, 1, 2, 4) %s avance(%d)' % (RES, avance)); caches(L)
        L.execute('TOUCHE = 27 avance(0.1) TOUCHE = nil avance(3)')
        assert L.eval("hud('results')") is None and L.eval('FERME') == 0 and L.eval('PRISES') == L.eval('RENDUES'), (avance, log(L))
    L = monde(); L.execute('fini(3, 0, 5) for i = 0, 5 do garer(i) end avance(35)'); assert L.eval('FINAL.on')
    L.execute('TOUCHE = 27 avance(0.1) TOUCHE = nil ' + RES + 'avance(3)'); assert L.eval("hud('results')") is None, 'Echap avant que le jeu ouvre son menu'

@test
def jamais_bloque():
    L = monde('ac.shutdownAssettoCorsa = function() end'); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(75)')
    assert L.eval("hud('results')") is None and 'ne se ferme pas' in log(L), log(L)
    L = monde('FINAL.update = function() end'); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(200)'); assert L.eval("hud('results')") is None, 'scene en panne'
    L = monde('ac.grabCamera = nil'); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(60)'); assert L.eval("hud('results')") is None, log(L)

@test
def le_menu_reste_quand_il_faut():
    for avant, conf in (('', 'PODIUM = 1, FINAL = 0'), ('SES.type = 1', None), ('SIM.sessionsCount = 2', None), ('SIM.isVRMode = true', None)):
        L = monde(avant, conf); L.execute('fini(3, 0, 5, 1, 2, 4) ' + RES + 'avance(60)'); assert L.eval("hud('results')") is None and L.eval('FERME') == 0, (avant, conf, log(L))
    L = monde(); L.execute('avance(1)'); assert L.eval("hud('pause')") is None and L.eval("hud('menu')") is None

@test
def passer():
    L = monde(); L.execute('fini(3, 0, 5) for i = 0, 5 do garer(i) end avance(35)'); assert L.eval('FINAL.on') and L.eval('FERME') == 0, log(L)
    L.execute('TOUCHE = 32 avance(1) TOUCHE = nil avance(1)'); assert L.eval('FERME') == 1

@test
def tient_a_l_ecran():
    for w, h, n in ((1920, 1080, 6), (3440, 1440, 20), (1280, 720, 30), (5120, 1440, 22)):
        L = monde('W, H = %d, %d for i = 6, %d do CARS[i] = {} for k, v in pairs(CARS[5]) do CARS[i][k] = v end CARS[i].racePosition = i + 1 CARS[i].pitTransform = { position = vec3(14, 0, 500 + i * 7), look = vec3(0, 0, 1) } end SIM.carsCount = %d ' % (w, h, n - 1, n) + "STORE['gabyStrat.penAll'] = '2:5'")
        L.execute('for i = 0, %d do fini(i) end for i = 0, %d do garer(i) end avance(38) hud()' % (n - 1, n - 1)); assert L.eval('FINAL.on'), log(L)
        d = [list(x.values()) for x in L.eval('DRAW').values()]
        noms = [x for x in d if x[0] == 'T' and ('Pilote' in x[1] or 'Gabriel' in x[1])]; assert len(noms) == n, (n, len(noms))
        for x in d:
            if x[0] == 'T': assert x[3] >= 0 and x[4] >= 0 and x[4] + x[2] <= h, (w, h, x)
            else: assert x[1] >= 0 and x[3] <= w + 1 and x[4] <= h + 1, (w, h, x[:5])
        assert max(x[4] for x in noms) < h - 80 * h / 1080

if __name__ == '__main__':
    bad = 0
    for t in TESTS:
        try: t(); print('ok', t.__name__)
        except Exception: bad += 1; print('RATE', t.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
