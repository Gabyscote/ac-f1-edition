# -*- coding: utf-8 -*-
"""Bilan de course et panneau du tour de cooldown (bilan.lua, tableau.lua) avec un faux Assetto Corsa. python3 tests/lua/tableau_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arrivee_test import MOCK, APP
SUITE = r'''
package.loaded.arrivee = { busy = function() return SCENE end }
package.loaded.podium = { on = false, seen = function() return VU end }
P = package.loaded.podium
BILAN, M = require('bilan'), require('tableau')
SES = { type = 3 } SIM.isSessionStarted = false
ui.drawRectFilled = function(p, q, c) DRAW[#DRAW + 1] = { 'R', p.x, p.y, q.x, q.y, c } end
-- 6 voitures, 4 tours ; temps au tour par voiture (ms) ; la 5 a un tour de retard, la 4 abandonne
TEMPS = { [0] = { 95000, 90500, 90400, 90600 }, { 94000, 90000, 90100, 90200 }, { 96000, 91000, 89900, 91500 }, { 97000, 92000, 92000, 92000 }, { 99000 }, { 120000, 119000, 118000 } }
for i = 0, 5 do local c = CARS[i] c.lapCount, c.splinePosition, c.previousLapTimeMs, c.isLastLapValid, c.fini = 0, 0, 0, true, 0 for k, t in ipairs(TEMPS[i]) do c.fini = c.fini + t / 1000 end end
CARS[0].racePosition, CARS[3].racePosition, CARS[1].racePosition, CARS[2].racePosition = 4, 1, 2, 3
T = 0
function avance(s) for _ = 1, math.floor(s * 20 + 0.5) do
  if SIM.isSessionStarted then T = T + 0.05
    for i = 0, 5 do local c, t = CARS[i], 0
      for k, l in ipairs(TEMPS[i]) do t = t + l / 1000 if T >= t and c.lapCount < k then c.lapCount, c.previousLapTimeMs = k, l c.isLastLapValid = not (i == 3 and k == 2) end end
      c.speedKmh = T < c.fini and 200 + i * 10 + (T % 7) or (i == 4 and 0 or 80)
      if i ~= 4 and T >= c.fini and T >= 364 then c.isRaceFinished = true end
      if RETARD and i == 0 and T >= c.fini - 0.1 then c.isRaceFinished = true end
      c.isInPitlane = i == 0 and T > 100 and T < 122.5
    end end
  BILAN.update(0.05, SIM, -1) M.update(0.05, SIM) end end
function lignes() local r = {} for k, x in ipairs(BILAN.ranking()) do r[k] = x.i end return table.concat(r, ',') end
BILAN.configure({}) M.configure({}) avance(0.5) SIM.isSessionStarted = true
'''
def monde(avant=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK.replace("M = require('arrivee')", '')); L.execute(SUITE); L.execute(avant); return L
dit = lambda L, t: L.eval('dit')(t)
log = lambda L: ' | '.join(L.eval('LOG').values())
actif = lambda L: L.eval("STORE['gabyStrat.tableau']") == 1
def textes(L): L.execute('hud()'); return [d[2] for d in L.eval('DRAW').values() if d[1] == 'T']
TESTS = []
def test(f): TESTS.append(f); return f

@test
def pages_et_valeurs():
    L = monde(); L.execute('avance(300)'); assert not actif(L) and textes(L) == [], 'rien pendant la course'
    L.execute('avance(66.6)'); assert not L.eval('CARS[0].isRaceFinished and M.stop == nil')
    L.execute('avance(2)'); assert actif(L), log(L)
    L.execute('avance(1)'); t = textes(L); assert t[0] == 'ARRIVÉE' and {'6:04.300', '+2.200', '+4.100', 'EN PISTE', 'ABANDON'} <= set(t), t
    assert L.eval('lignes()') == '1,0,2,3,5,4', L.eval('lignes()')
    vues = {}
    for _ in range(80):
        L.execute('avance(1)'); t = textes(L); vues.setdefault(t[0], t); assert not L.eval('M.err') and not L.eval('M.bad'), log(L)
    assert list(vues) == ['ARRIVÉE', 'MEILLEURS TOURS', 'PLACES GAGNÉES', 'VITESSE DE POINTE', 'PASSAGE AUX STANDS', 'TA COURSE'], list(vues)
    v = vues['MEILLEURS TOURS']; assert v[1:5] == ['1', '1:29.900', 'T3', 'Pilote 2'], v
    assert '1:32.000' in v and 'T3' in v[v.index('Pilote 3') - 1], v  # le tour invalide ne compte pas
    v = vues['PLACES GAGNÉES']; assert '+2' in v and 'P4 à P2' in v and 'P1 à P4' in v and '-3' in v, v
    v = vues['PASSAGE AUX STANDS']; assert '22.5 s' in v and '1 arrêt' in v and 'Pilote 1' not in v, v
    v = vues['TA COURSE']; assert '2e sur 6' in v and '4e' in v and '1:30.400' in v and '1:30.500' in v and 'aucune' in v, v

@test
def penalite_et_retardataire():
    L = monde("STORE['gabyStrat.pen'] = '4|10' STORE['gabyStrat.penAll'] = '2:5'"); L.execute('avance(374)'); L.execute('avance(1)'); t = textes(L)
    assert L.eval('lignes()') == '1,3,2,0,5,4' and '+10 s' in t and '+5 s' in t, (L.eval('lignes()'), t)
    L.execute('avance(12)')
    assert L.eval('#BILAN.data().cars[0].laps') == 4, 'le tour de cooldown ne compte pas'

@test
def arrivee_signalee_avant_le_compteur():
    L = monde('RETARD = true'); L.execute('avance(371)')
    assert L.eval('BILAN.data().cars[0].fin.laps') == 4 and L.eval('#BILAN.data().cars[0].laps') == 4 and L.eval('lignes()') == '1,0,2,3,5,4'

@test
def s_efface():
    for coupure in ('SCENE = true', 'P.on = true', 'VU = true', 'SIM.isInMainMenu = true', 'SIM.isLookingAtSessionResults = true', 'SES.type = 1', 'M.configure(nil)', 'QUITTER()', 'M.stop() BILAN.configure(nil)'):
        L = monde(); L.execute('avance(372)'); assert actif(L)
        L.execute(coupure + ' if not QUIT then QUIT = true end')
        if 'QUITTER' not in coupure: L.execute('avance(0.1)')
        assert not actif(L) and textes(L) == [], coupure

@test
def tient_a_l_ecran():
    for e, lb in (((1920, 1080), None), ((1920, 1080), '30|900'), ((3440, 1440), '20|60'), ((1280, 720), '1100|40')):
        L = monde('W, H = %d, %d' % e + (" STORE['gabyStrat.lb'] = '%s'" % lb if lb else '')); L.execute('avance(371)')
        for _ in range(70):
            L.execute('avance(1) hud()')
            for d in L.eval('DRAW').values():
                if d[1] == 'R': assert 0 <= d[2] and 0 <= d[3] and d[5] <= e[1] and d[4] <= e[0] / 2, (e, lb, list(d.values()))

if __name__ == '__main__':
    bad = 0
    for t in TESTS:
        try: t(); print('ok', t.__name__)
        except Exception: bad += 1; print('RATE', t.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
