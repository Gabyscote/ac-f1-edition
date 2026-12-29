# -*- coding: utf-8 -*-
"""Endurance : depart lance (depart.lua) et changement de pilote a l'arret (relais.lua), dans LuaJIT."""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
CARS, SAID, TOP, THR, NAME, AUTO, PITREQ, LIFT, STORE = {}, {}, {}, {}, nil, nil, nil, 0, {}
SIM = { currentSessionIndex = 0, isSessionStarted = false, trackLengthM = 5800, carsCount = 6, sessionTimeLeft = 1200000 }
SES = { type = 3 }
ac = { SessionType = { Practice = 1, Qualify = 2, Race = 3 }, log = function() end, getCar = function(i) return CARS[i] end, getSession = function() return SES end,
  getDriverName = function() return NAME or 'Gabriel Roger' end, store = function(k, v) STORE[k] = v end }
physics = { allowed = function() return true end, setAITopSpeed = function(i, v) TOP[i] = v end, setAIThrottleLimit = function(i, v) THR[i] = v end, setAICaution = function() end,
  forceUserThrottleFor = function() LIFT = LIFT + 1 end, setDriverName = function(n) NAME = n end, setCarAutopilot = function(a) AUTO = a end, setAIPitStopRequest = function(i, v) PITREQ = v end }
RADIO = { push = function(p, segs) SAID[#SAID + 1] = segs[1].f end, tell = function(p, t) SAID[#SAID + 1] = t end }
for i = 0, 5 do CARS[i] = { lapCount = 0, speedKmh = 120, racePosition = i + 1, splinePosition = 0.5, isAIControlled = i > 0, isInPit = false, isInPitlane = false, fuel = 80, fuelPerLap = 3, isRaceFinished = false } end
D = require('depart'); R = require('relais')
function run(s) for _ = 1, s * 5 do D.update(0.2, SIM, RADIO, -1); R.update(0.2, SIM, RADIO) end end
'''
def monde(cfg):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK); L.execute('local c = {%s}; D.configure(c); R.configure(c)' % cfg)
    return L
said = lambda L: ' | '.join(L.eval('SAID').values())
TESTS = []
def test(f): TESTS.append(f); return f

@test
def tour_de_lancement_puis_drapeau_vert():
    L = monde('ROLLING = 1'); L.execute('run(1)'); assert L.eval('TOP[1]') is None, 'rien avant le depart'
    L.execute('SIM.isSessionStarted = true; run(2)')
    cap = L.eval('TOP[2]'); assert L.eval('D.on') and 100 <= cap <= 200, cap
    assert L.eval('TOP[1]') < cap, 'la premiere voiture mene moins vite pour regrouper'
    assert 'lance_go' in said(L)
    L.execute('CARS[0].speedKmh = 220; run(1)'); assert L.eval('LIFT') > 0, 'le joueur est retenu aussi'
    L.execute('CARS[1].lapCount = 1; run(1)')
    assert not L.eval('D.on') and L.eval('TOP[2]') > 900 and L.eval('THR[2]') == 1 and 'lance_vert' in said(L)
    L.execute('TOP[2] = 5; run(5)'); assert L.eval('TOP[2]') == 5, 'plus rien ensuite'

@test
def depart_arrete_inchange():
    L = monde(''); L.execute('SIM.isSessionStarted = true; run(5)'); assert L.eval('TOP[1]') is None and not L.eval('D.on')
    L = monde('ROLLING = 1'); L.execute('SES.type = 2; SIM.isSessionStarted = true; run(5)'); assert L.eval('TOP[1]') is None

ARRET = 'CARS[0].isInPitlane = true; CARS[0].isInPit = true; CARS[0].speedKmh = 0; run(%d); CARS[0].isInPit = false; CARS[0].speedKmh = 60; run(1); CARS[0].isInPitlane = false; run(2)'
@test
def le_nom_change_a_chaque_arret():
    L = monde("RELAY = 1, COPILOT = 'Samuel Vérel', COPILOT_NAT = 'FRA'"); L.execute('SIM.isSessionStarted = true; run(5); ' + ARRET % 8)
    assert L.eval('NAME') == 'Samuel Vérel' and L.eval('AUTO') is None and 'Samuel' in said(L)
    L.execute(ARRET % 8); assert L.eval('NAME') == 'Gabriel Roger'
    L.execute(ARRET % 8 + '; CARS[0].isRaceFinished = true; run(1)'); assert L.eval('NAME') == 'Gabriel Roger', 'le resultat garde ton nom'

@test
def le_coequipier_roule_son_relais():
    L = monde("RELAY = 2, COPILOT = 'Samuel Vérel'"); L.execute('SIM.isSessionStarted = true; run(5); CARS[0].lapCount = 6; ' + ARRET % 8)
    assert L.eval('AUTO') is True
    L.execute('CARS[0].fuel = 5; run(3)'); assert L.eval('PITREQ') is True, 'il rentre quand il est a sec'
    L.execute(ARRET % 8); assert L.eval('AUTO') is False and L.eval('NAME') == 'Gabriel Roger'
    L.execute('SIM.sessionTimeLeft = 120000; ' + ARRET % 8); assert L.eval('AUTO') is False, 'tu finis toujours la course'

@test
def reprendre_le_volant():
    L = monde("RELAY = 2, COPILOT = 'Samuel Vérel'"); L.execute('SIM.isSessionStarted = true; run(5); ' + ARRET % 8 + '; R.takeBack(RADIO)')
    assert L.eval('AUTO') is False and L.eval('NAME') == 'Gabriel Roger'

@test
def arret_tres_court():
    """Releve en jeu : essence seule, la voiture ne reste que 0,6 s a l'arret, en tremblant autour de 1 km/h."""
    L = monde("RELAY = 1, COPILOT = 'Samuel Vérel'"); L.execute("""SIM.isSessionStarted = true; run(5); local c = CARS[0]
      local function pas(box, v, n) c.isInPitlane, c.isInPit, c.speedKmh = true, box, v; for _ = 1, n do R.update(0.05, SIM, RADIO) end end
      pas(false, 60, 100); pas(true, 0.5, 2); pas(true, 1.2, 1); pas(true, 0, 11); pas(true, 5, 10); pas(false, 60, 60); c.isInPitlane = false; run(1)""")
    assert L.eval('NAME') == 'Samuel Vérel', L.eval('NAME')

@test
def passage_sans_arret():
    L = monde("RELAY = 1, COPILOT = 'S V'"); L.execute('SIM.isSessionStarted = true; run(5); CARS[0].isInPitlane = true; CARS[0].speedKmh = 60; run(10); CARS[0].isInPitlane = false; run(1)')
    assert L.eval('NAME') is None, 'drive-through : pas de changement'

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
