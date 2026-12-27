# -*- coding: utf-8 -*-
"""Imprevus de course (pepins.lua, stands.lua, formation.lua) avec un faux Assetto Corsa. python3 tests/lua/imprevus_test.py (pip install lupa)"""
import os, re, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
local Vm = {} Vm.__index = Vm
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, Vm) end
Vm.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
function Vm:length() return math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function Vm:clone() return vec3(self.x, self.y, self.z) end
function vec2(x, y) return { x = x, y = y } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
CARS, LOG, DITS, TXT, PHYS, HUDS, N = {}, {}, {}, {}, true, {}, 6
L = 5000
SIM = { currentSessionIndex = 0, isSessionStarted = false, trackLengthM = L, carsCount = N, isPaused = false }
SES = { type = 3 }
ac = { FolderID = {}, getFolder = function() return '/nulle/part' end, SessionType = { Race = 3 }, log = function(t) LOG[#LOG + 1] = t end, getCar = function(i) return CARS[i] end, getSim = function() return SIM end,
  getSession = function() return SES end, onRelease = function(f) end }
V = { restrictor = {}, drs = 0, lock = 0, gear = 0, brake = 0, coupe = 0, pose = {}, tenu = {}, top = {}, aggr = 0 }
physics = { allowed = function() return PHYS end,
  setCarRestrictor = function(_, v) CARS[0].restrictor = v V.restrictor[#V.restrictor + 1] = v end, setCarDRS = function(_, v) V.drs = V.drs + 1 CARS[0].drsActive = v end,
  lockUserControlsFor = function(t) V.lock = t end, lockUserGearboxFor = function(t) V.gear = t end, forceUserBrakesFor = function(t) V.brake = t end, forceUserThrottleFor = function() V.coupe = V.coupe + 1 end,
  setAINoInput = function(i, v) V.tenu[i] = v end, setAITopSpeed = function(i, v) V.top[i] = v end, setAIThrottleLimit = function(i, v) end, setAICaution = function() end,
  setCarVelocity = function(i) CARS[i].speedKmh = 0 end,
  setCarPosition = function(i, p) V.pose[i] = (V.pose[i] or 0) + 1 CARS[i].dist = GRILLE[i] + CARS[i].tours * L CARS[i].position = p:clone() end }
physics.setAICarPosition = physics.setCarPosition
ui = { CornerFlags = {}, DWriteFont = function(n) return n end, pushDWriteFont = function() end, popDWriteFont = function() end, windowSize = function() return vec2(1920, 1080) end,
  measureDWriteText = function(t, s) return vec2(#t * s * 0.5, s) end, dwriteDrawText = function(t) TXT[#TXT + 1] = t end, drawRectFilled = function() end, onExclusiveHUD = function(f) HUDS[#HUDS + 1] = f end }
Radio = { push = function(prio, parts, key) DITS[#DITS + 1] = parts[1].f PRIO = prio end }
GRILLE = {}
for i = 0, N - 1 do GRILLE[i] = L - 20 - i * 8
  CARS[i] = { dist = GRILLE[i], tours = 0, position = vec3(0, 0, GRILLE[i]), splinePosition = GRILLE[i] / L, speedKmh = 0, racePosition = i + 1, lapCount = 0, isAIControlled = i > 0, gas = 0, brake = 0, gear = 3, rpm = 9000,
    rpmLimiter = 12000, restrictor = 4, drsPresent = true, drsActive = false, isInPit = false, isInPitlane = false, isRaceFinished = false, isRetired = false } end
function dits(k) local n = 0 for _, d in ipairs(DITS) do if d == k then n = n + 1 end end return n end
function hud() TXT = {} for _, f in ipairs(HUDS) do f('game') end return table.concat(TXT, '|') end
function log() return table.concat(LOG, '|') end
'''
def monde(mod, avant=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK); L.execute(avant); L.execute("M = require('%s')" % mod); return L
TESTS = []
def test(f): TESTS.append(f); return f

# ---- problemes a gerer
def course(conf, avant=''):
    L = monde('pepins', avant)
    L.execute('''PANNES = 0 function PuPanne() PANNES = PANNES + 1 end
      function run(s, f) for k = 1, math.floor(s * 20 + 0.5) do if f then f(k / 20) end M.update(0.05, SIM, Radio) end end
      M.configure({ LAPS = 10, DRSLAP = 2, %s }) SIM.isSessionStarted = true CARS[0].lapCount = 1 CARS[0].splinePosition = 0.5 run(70)''' % conf)
    return L
FOND = 'function() CARS[0].gas, CARS[0].brake, CARS[0].speedKmh = 1, 0, 280 end'
SAGE = 'function(t) local c = CARS[0] c.brake = 0 c.speedKmh = 280 local p = t % 20 c.gas = p < 14 and 1 or p < 16 and 0 or 0 c.brake = p >= 16 and 1 or 0 end'

@test
def moteur_chaud_bien_gere():
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.3")
    assert L.eval('M.on') is False and L.eval('#DITS') == 0, 'rien avant le moment prevu'
    L.execute('CARS[0].lapCount = 3 run(1)'); assert L.eval('M.on') and L.eval("dits('pep_chauffe')") == 1 and 'MOTEUR CHAUD' in L.eval('hud()')
    L.execute('run(200, %s)' % SAGE)
    assert L.eval('M.on') is False and L.eval("dits('pep_chauffe_ok')") == 1 and L.eval('CARS[0].restrictor') == 4, 'bride d\'origine rendue'
    assert L.eval('hud()') == '' and L.eval('PANNES') == 0
    L.execute('run(60, %s)' % FOND); assert L.eval("dits('pep_chauffe')") == 1, 'une seule fois'

@test
def moteur_chaud_ignore():
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.1"); L.execute('run(300, %s)' % FOND)
    assert L.eval('M.on') and L.eval('CARS[0].restrictor') == 16 and L.eval("dits('pep_chauffe_max')") == 1 and L.eval('PANNES') == 0, 'lent mais jamais arrete'
    L.execute('CARS[0].isRaceFinished = true run(0.1)'); assert L.eval('CARS[0].restrictor') == 4 and not L.eval('M.on')

@test
def piece_usee():
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.1, PEPIN_FATAL = 1"); L.execute('run(300, %s)' % FOND); assert L.eval('PANNES') == 1 and not L.eval('M.on')
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.1, PEPIN_FATAL = 1"); L.execute('run(600, %s)' % SAGE); assert L.eval('PANNES') == 0 and L.eval("dits('pep_chauffe_tient')") >= 1 and L.eval('M.on')

VITE = 'function(t) local c = CARS[0] local k = math.floor(t * 20) % 40 c.gear = k < 2 and 3 or k < 4 and 4 or k < 6 and 5 or 6 end'
LENT = 'function(t) CARS[0].gear = 3 + math.floor(t) % 4 end'
@test
def boite():
    L = course("PEPIN = 'boite', PEPIN_AT = 0.1"); L.execute('V.gear = 0 run(60, %s)' % LENT); assert L.eval('V.gear') == 0 and L.eval('M.on'), 'un rapport a la fois : rien'
    L.execute('run(30, %s)' % VITE); assert L.eval('V.gear') == 0.5 and L.eval("dits('pep_boite_mal')") >= 1 and L.eval('PANNES') == 0
    L = course("PEPIN = 'boite', PEPIN_AT = 0.1, PEPIN_FATAL = 1"); L.execute('run(60, %s)' % VITE); assert L.eval('PANNES') == 1
    L = course("PEPIN = 'boite', PEPIN_AT = 0.1, PEPIN_FATAL = 1"); L.execute('run(400, %s)' % LENT); assert L.eval('PANNES') == 0
    # passage par le point mort d'une boite en H : un seul changement
    L = course("PEPIN = 'boite', PEPIN_AT = 0.1"); L.execute('V.gear = 0 run(60, function(t) local p = t % 2 CARS[0].gear = p < 0.1 and 0 or 3 + math.floor(t / 2) % 3 end)'); assert L.eval('V.gear') == 0

@test
def drs():
    L = course("PEPIN = 'drs', PEPIN_AT = 0.1"); L.execute('CARS[0].drsActive = true run(0.1)'); assert L.eval('CARS[0].drsActive') is False and 'DRS BLOQUÉ' in L.eval('hud()')
    L.execute('CARS[0].lapCount = 5 run(0.2) CARS[0].drsActive = true run(1)'); assert L.eval("dits('pep_drs_ok')") == 1 and L.eval('CARS[0].drsActive') is True
    for avant, conf in (('CARS[0].drsPresent = false', 'x = 1'), ('', 'DRSLAP = 999')):
        L = course("PEPIN = 'drs', PEPIN_AT = 0.1, " + conf, avant); assert L.eval("dits('pep_chauffe')") == 1, 'pas de DRS : le moteur a la place'

@test
def pepin_absent():
    for conf, avant in (("PEPIN = '', PEPIN_AT = 0.1", ''), ("PEPIN = 'chauffe', PEPIN_AT = 0", ''), ("PEPIN = 'chauffe', PEPIN_AT = 0.1", 'SES.type = 2'), ("PEPIN = 'chauffe', PEPIN_AT = 0.1", 'PHYS = false')):
        L = course(conf, avant); L.execute('run(100, %s)' % FOND); assert not L.eval('M.on') and L.eval('#DITS') == 0 and L.eval('#V.restrictor') == 0, (conf, avant)
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.1"); L.execute('run(120, %s) M.configure(nil)' % FOND); assert L.eval('CARS[0].restrictor') == 4, 'appli arretee : bride rendue'

# ---- arrets aux stands
@test
def tirage_des_arrets():
    L = monde('stands'); L.execute('''function part(lv) local r = { coince = 0, lent = 0, parfait = 0, normal = 0 } for i = 0, 999 do local w, s = M.roll(lv, i / 1000, 0.5) r[w] = r[w] + 1 assert(s >= 0 and s <= 7) end return r end''')
    a, b = dict(L.eval('part(10)')), dict(L.eval('part(95)'))
    assert a['coince'] > 2 * b['coince'] and b['parfait'] > 2 * a['parfait'] and all(x['normal'] > 300 for x in (a, b)), (a, b)

@test
def arret_au_stand():
    def arret(r, conf='STANDS = 50', avant=''):
        L = monde('stands', avant); L.execute('''math.random = function() return %s end function run(s) for _ = 1, math.floor(s * 20 + 0.5) do M.update(0.05, SIM, Radio) end end
          M.configure({ %s }) SIM.isSessionStarted = true local c = CARS[0] c.isInPitlane, c.speedKmh = true, 80 run(5) c.isInPit, c.speedKmh = true, 0 run(4) assert(V.lock == 0) c.speedKmh = 3 run(0.1)''' % (r, conf)); return L
    L = arret(0.01); assert 3 <= L.eval('V.lock') <= 7 and L.eval('V.brake') == L.eval('V.lock') and L.eval("dits('stand_coince')") == 1
    L.execute('CARS[0].speedKmh = 0 run(8) CARS[0].speedKmh = 20 run(1)'); assert L.eval('#DITS') == 1, 'un seul tirage par arret'
    L.execute('CARS[0].isInPit = false CARS[0].isInPitlane = false run(60) local c = CARS[0] c.isInPitlane = true c.isInPit = true c.speedKmh = 0 run(4) c.speedKmh = 3 run(0.1)'); assert L.eval('#DITS') == 2, 'arret suivant'
    L = arret(0.99); assert L.eval('V.lock') == 0 and L.eval("dits('stand_parfait')") == 1
    assert arret(0.5).eval('#DITS') == 0
    for conf, avant in (('STANDS = -1', ''), ('x = 1', ''), ('STANDS = 50', 'SES.type = 1')): L = arret(0.01, conf, avant); assert L.eval('V.lock') == 0 and L.eval('#DITS') == 0

# ---- tour de formation : 6 voitures qui roulent vraiment
def grille(conf='FORMATION = 1', avant='', joueur='nil'):
    L = monde('formation', avant); L.execute('''Depart = { on = false }
      JOUEUR = %s
      function run(s) for _ = 1, math.floor(s * 20 + 0.5) do
        for i = 0, N - 1 do local c = CARS[i] local v = SIM.isSessionStarted and (i == 0 and (JOUEUR and JOUEUR(c) or c.pilote or 150) or math.min(V.top[i] or 300, 250)) or 0
          if V.tenu[i] or (i == 0 and V.lock > 0) or c.panne then v = 0 end
          c.speedKmh = v c.dist = c.dist + v / 3.6 * 0.05
          if c.dist >= (c.tours + 1) * L then c.tours = c.tours + 1 c.lapCount = c.tours end
          c.splinePosition = (c.dist %% L) / L c.position = vec3(0, 0, c.dist %% L) end
        V.lock = math.max(0, V.lock - 0.05) V.gear = math.max(0, V.gear - 0.05)
        T = (T or 0) + 0.05 M.update(0.05, SIM, Radio) end end
      M.configure({ %s }) run(3) SIM.isSessionStarted = true T = 0''' % (joueur, conf)); return L
@test
def formation_complete():
    L = grille(); L.execute('run(1)'); assert L.eval('M.on') and L.eval('Depart.on') and L.eval("dits('form_go')") == 1 and 'TOUR DE FORMATION' in L.eval('hud()')
    assert L.eval('V.top[1]') < 200
    L.execute('run(30)'); assert L.eval('M.on') and L.eval('V.pose[1]') is None and L.eval('V.pose[0]') is None, 'personne n\'est pose en plein tour'
    L.execute('while M.on and T < 500 do run(0.5) end'); assert L.eval('T') < 260, L.eval('T')
    assert L.eval("dits('form_vert')") == 1 and L.eval('Depart.on') is False
    for i in range(6):
        assert L.eval('V.pose[%d]' % i) and abs(L.eval('(CARS[%d].dist - GRILLE[%d]) / L' % (i, i)) - 1) < 0.02, i   # un seul tour, sur sa case
        assert i == 0 or (L.eval('V.tenu[%d]' % i) is None and L.eval('V.top[%d]' % i) >= 1000)
    assert L.eval('V.lock') <= 0.3
    L.execute('run(200)'); assert L.eval("dits('form_go')") == 1 and not L.eval('M.on'), 'jamais relance'

@test
def formation_feux():
    L = grille(); L.execute("while T < 500 and not (V.pose[5] and V.pose[0] and V.pose[1] and V.pose[2] and V.pose[3] and V.pose[4]) do run(0.1) end n0 = V.pose[0] run(1)")
    assert L.eval('M.on') and L.eval('V.lock') > 0, 'volant tenu avant les feux'
    L.execute('run(2.5)'); assert L.eval('V.lock') == 0 or L.eval('V.gear') > 0
    L.execute('while M.on do run(0.05) end'); assert L.eval('V.lock') == 0 and L.eval('V.gear') == 0, 'tout est rendu au vert'

ETATS = '''ETAT, REFUS = {}, false
ac.saveCarStateAsync = function(cb, i) cb(nil, { i = i, dist = CARS[i].dist }) end
ac.loadCarState = function(a, b, _, _, i) assert(a.i == i and b == nil) if REFUS then return false end
  ETAT[i] = (ETAT[i] or 0) + 1 CARS[i].dist = a.dist + CARS[i].tours * L CARS[i].position = vec3(0, 0, a.dist % L) return true end'''
@test
def formation_etats():
    # etat note avant les feux recharge : setCarPosition (moteur cale, tour perdu) ne sert plus
    L = grille(avant=ETATS); L.execute('while T < 5 or M.on do run(0.5) if T > 600 then break end end')
    assert L.eval('T') < 260 and L.eval('next(V.pose)') is None and all(L.eval('ETAT[%d]' % i) for i in range(6))
    assert all(abs(L.eval('(CARS[%d].dist - GRILLE[%d]) / L' % (i, i)) - 1) < 0.02 for i in range(6))
    L = grille(avant=ETATS + ' REFUS = true'); L.execute('while T < 5 or M.on do run(0.5) if T > 600 then break end end')
    assert L.eval('V.pose[0]') and L.eval('V.pose[3]') and 'etat indisponible' in L.eval('log()'), 'refus du jeu : ancienne methode'
    # l'etat du vrai depart (en mouvement) relance chaque IA, une seule fois si elle roule
    L = grille(avant=ETATS + ''' GO = {} local s = ac.saveCarStateAsync ac.saveCarStateAsync = function(cb, i) if CARS[i].speedKmh > 5 then cb(nil, { i = i, dist = CARS[i].dist, go = true }) else s(cb, i) end end
      local l = ac.loadCarState ac.loadCarState = function(a, b, c, d, i) if a.go then GO[i] = (GO[i] or 0) + 1 end return l(a, b, c, d, i) end''', joueur='function() return 100 end')
    L.execute('while T < 5 or M.on do for i = 1, 5 do if T < 0.2 then V.top[i] = 15 end end run(0.05) if T > 600 then break end end run(10)')
    assert all(L.eval('GO[%d]' % i) == 1 for i in range(1, 6)) and L.eval('GO[0]') is None, dict(L.eval('GO'))
    # joueur bien gare a 2 m de sa case : on ne touche pas a sa voiture, mais elle ne peut pas avancer aux feux
    L = grille(avant=ETATS, joueur='function(c) return POUSSE or c.dist < GRILLE[0] + L - 2 and 100 or 0 end')
    L.execute('while T < 500 and not (M.on and V.gear > 0) do run(0.05) end'); assert L.eval('M.on') and L.eval('ETAT[0]') is None
    L.execute('POUSSE = 3 run(3) POUSSE = nil'); assert L.eval('ETAT[0]') >= 1, 'depart vole : remis sur sa case'

@test
def pepin_et_retour():
    # course remontee : le tour deja compte par le jeu ne fait pas arriver le probleme trop tot, et la bride est reposee
    L = course("PEPIN = 'chauffe', PEPIN_AT = 0.3", 'RECUL = 1 Retour = { laps = function(_, c) return c.lapCount - RECUL end }')
    L.execute('CARS[0].lapCount = 3 run(1)'); assert not L.eval('M.on')
    L.execute('RECUL = 0 run(300, %s)' % FOND); assert L.eval('CARS[0].restrictor') == 16
    L.execute('CARS[0].restrictor = 4 run(1, %s)' % FOND); assert L.eval('CARS[0].restrictor') == 16

@test
def formation_retardataires():
    L = grille(avant='CARS[3].panne = true'); L.execute('while M.on ~= false or T < 5 do run(0.5) if T > 600 then break end end'); assert L.eval('M.on') is False and L.eval('T') < 450, L.eval('T')
    # joueur qui s'arrete dans le dernier virage : pose sur sa case apres l'attente
    L = grille(joueur='function(c) return c.dist < 2 * L - 600 and 150 or 0 end'); L.execute('while T < 5 or M.on do run(0.5) if T > 600 then break end end'); assert L.eval('T') < 450 and L.eval('V.pose[0]') >= 1
    # joueur trop rapide : gaz coupes
    L = grille(joueur='function() return 300 end'); L.execute('run(10)'); assert L.eval('V.coupe') > 10

@test
def formation_absente():
    for conf, avant in (('FORMATION = 0', ''), ('FORMATION = 1, ROLLING = 1', ''), ('FORMATION = 1', 'SES.type = 2'), ('FORMATION = 1', 'PHYS = false')):
        L = grille(conf, avant); L.execute('run(20)'); assert not L.eval('M.on') and L.eval('next(V.top)') is None and L.eval('#DITS') == 0, (conf, avant)
    L = grille(); L.execute('run(10) M.configure(nil)'); assert L.eval('Depart.on') is False and L.eval('V.top[2]') == 1000, 'appli arretee : tout le monde relache'
    L = grille(); L.execute('run(10) physics.setAITopSpeed = nil CARS[2].speedKmh = nil S = nil ac.getCar = function() error("x") end M.update(0.05, SIM, Radio)'); assert not L.eval('M.on') and 'erreur' in L.eval('log()')

@test
def phrases_presentes():
    P = monde('phrases'); src = ''.join(open(os.path.join(APP, f + '.lua'), encoding='utf8').read() for f in ('pepins', 'stands', 'formation'))
    fams = set(re.findall(r"'((?:pep|form)_[a-z_]+)'", src)) | {'pep_drs', 'pep_chauffe', 'pep_boite', 'stand_coince', 'stand_lent', 'stand_parfait'}
    fams = {f for f in fams if not f.endswith('_')}
    t = open(os.path.join(APP, 'phrases.lua'), encoding='utf8').read()
    for f in fams: assert re.search(r'\b%s_1 = "' % f, t), f

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
