# -*- coding: utf-8 -*-
"""Qualifications en trois phases (qualifs.lua) avec une seance simulee, dans LuaJIT."""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
CARS, SAID, PARKED, TELE, STORE, SKIP = {}, {}, {}, {}, {}, 0
SESSION = { type = 2, durationMinutes = 12 }
SIM = { currentSessionIndex = 0, isSessionStarted = true, sessionTimeLeft = 12 * 60000 }
ac = { SessionType = { Practice = 1, Qualify = 2, Race = 3 }, SpawnSet = { Pits = 1 }, log = function() end }
function ac.getCar(i) return CARS[i] end
function ac.getSession() return SESSION end
function ac.store(k, v) STORE[k] = v end
function ac.tryToSkipSession() SKIP = SKIP + 1; return true end
TOP, ASKED = {}, {}
physics = { setAITopSpeed = function(i, v) TOP[i] = v end, setAIPitStopRequest = function(i) ASKED[i] = true end, allowed = function() return true end, setAINoInput = function(i, on) PARKED[i] = on end, teleportCarTo = function(i) TELE[i] = (TELE[i] or 0) + 1; CARS[i].isInPitlane = true; CARS[i].isInPit = true end }
RADIO = { push = function(p, segs, key) SAID[#SAID + 1] = segs[1].f end }
-- n voitures, la numero k tourne en 80 s + k dixiemes, sans arret
function grille(n, lent)
  SIM.carsCount = n
  for i = 0, n - 1 do CARS[i] = { lapCount = 0, bestLapTimeMs = 0, splinePosition = 0, isInPitlane = false, isInPit = false, isAIControlled = i > 0, isConnected = true, speedKmh = 200, lap = 80 + (i == 0 and (lent or 5.05) or i) / 10, t = 0 } end
end
Q = require('qualifs')
T = 0
function run(s)
  for _ = 1, s * 5 do
    T = T + 0.2; SIM.sessionTimeLeft = math.max(0, SESSION.durationMinutes * 60000 - T * 1000)
    for i = 0, SIM.carsCount - 1 do local c = CARS[i]
      if not PARKED[i] and not c.isInPitlane then c.t = c.t + 0.2; c.splinePosition = (c.t % c.lap) / c.lap
        local n = math.floor(c.t / c.lap); if n > c.lapCount then c.lapCount = n; if ASKED[i] and not BLOQUE then c.isInPit = true; c.isInPitlane = true end if n > 1 then local ms = c.lap * 1000; if c.bestLapTimeMs == 0 or ms < c.bestLapTimeMs then c.bestLapTimeMs = ms end end end end end
    Q.update(0.2, SIM, RADIO)
  end
end
function nb(t) local n = 0; for _, v in pairs(t) do if v then n = n + 1 end end; return n end
'''
def monde(n=20, conf='5,4,3', lent='nil'):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK); L.execute("grille(%d, %s); Q.configure({ QSTAGES = '%s' })" % (n, lent, conf))
    return L
TESTS = []
def test(f): TESTS.append(f); return f

@test
def nombre_de_places():
    L = monde()
    for n, q2, q3 in ((20, 15, 10), (22, 16, 10), (24, 17, 10), (18, 14, 10), (12, 9, 6), (8, 6, 4)):
        assert tuple(L.eval('{ Q.cuts(%d) }' % n).values()) == (q2, q3), (n, list(L.eval('{ Q.cuts(%d) }' % n).values()))

@test
def trois_phases_et_les_derniers_dehors():
    L = monde()
    L.execute('run(299)'); assert L.eval('nb(PARKED)') == 0 and L.eval('Q.state.stage') == 1
    L.execute('run(120)'); assert L.eval('Q.state.stage') == 2 and L.eval('nb(PARKED)') == 5, L.eval('nb(PARKED)')
    assert L.eval('PARKED[19] and PARKED[16] and PARKED[15]') and not L.eval('PARKED[14]')
    L.execute('run(220)'); assert L.eval('Q.state.stage') == 3 and L.eval('nb(Q.state.out)') == 10, L.eval('nb(Q.state.out)')
    L.execute('run(80)'); assert L.eval('nb(PARKED)') == 10, L.eval('nb(PARKED)')
    assert L.eval('SKIP') == 0
    said = list(L.eval('SAID').values()); assert 'q1_in' in said and 'q2_in' in said, said

@test
def tour_commence_avant_le_drapeau_compte():
    # le joueur est dernier, mais boucle un tour rapide commence avant la fin de Q1
    L = monde(lent='30')
    L.execute('run(270); CARS[0].bestLapTimeMs = 0; CARS[0].t = 270 * 1.0; run(35)')
    assert L.eval('Q.state.stage') == 1 and L.eval('Q.state.flag'), 'on attend les tours en cours'

@test
def joueur_elimine_passe_a_la_course():
    L = monde(lent='90')
    L.execute('run(420)')
    assert 'q1_out' in list(L.eval('SAID').values())
    assert L.eval('Q.state.out[0]') == 1 and L.eval('SKIP') == 1, L.eval('SKIP')
    L.execute('run(30)'); assert L.eval('SKIP') == 1

@test
def les_elimines_rentrent_en_roulant():
    L = monde(); L.execute('run(330)')
    assert L.eval('nb(Q.state.out)') == 5 and L.eval('nb(PARKED)') < 5 and L.eval('next(TELE)') is None, 'personne ne disparait de la piste'
    assert L.eval('TOP[19]') == 200, 'tour de rentree sans pousser'
    L.execute('run(120)'); assert L.eval('nb(PARKED)') == 5 and L.eval('next(TELE)') is None
    L = monde(); L.execute('BLOQUE = true; run(570)')
    assert L.eval('TELE[19]') == 1 and L.eval('PARKED[19]') is True, 'voiture qui ne trouve pas son stand : posee une seule fois'
    L.execute('SESSION = { type = 3, laps = 10 }; SIM.currentSessionIndex = 1; Q.update(0.2, SIM, RADIO)')
    assert L.eval('TOP[19]') == 1e9, 'la limite de vitesse ne reste pas en course'

@test
def rien_hors_qualifs_a_trois_phases():
    L = monde(conf='')
    L.execute('run(500)'); assert L.eval('nb(PARKED)') == 0 and not L.eval('Q.state.on')
    L = monde(); L.execute('SESSION.type = 1; run(500)'); assert L.eval('nb(PARKED)') == 0
    L = monde(n=4); L.execute('run(500)'); assert L.eval('nb(PARKED)') == 0
    L = monde(); L.execute('SIM.isOnlineRace = true; run(500)'); assert L.eval('nb(PARKED)') == 0, 'course en ligne : le serveur mene les seances'

@test
def la_course_libere_les_voitures():
    L = monde(); L.execute('run(420)'); assert L.eval('nb(PARKED)') == 5
    L.execute('SESSION = { type = 3, laps = 10 }; SIM.currentSessionIndex = 1; Q.update(0.2, SIM, RADIO)')
    assert L.eval('nb(PARKED)') == 0 and not L.eval('Q.state.on')

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
