# -*- coding: utf-8 -*-
"""Retour au stand et podium (podium.lua, bonhomme.lua) avec un faux Assetto Corsa. python3 tests/lua/podium_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arrivee_test import MOCK, APP
SUITE = r'''
package.loaded.arrivee = nil
-- squelette de pilote assis : positions des os, comme dans content/driver/driver.kn5
local OS = { { 'Center', nil, 0, 0.49, 0.12 }, { 'Hips', 'Center', 0, 0.69, 0.05 }, { 'Cest', 'Hips', 0, 0.92, 0.01 }, { 'Nek', 'Cest', 0, 1.14, 0.02 }, { 'Head', 'Nek', 0, 1.2, 0.03 } }
for _, s in ipairs({ { 'L', 1 }, { 'R', -1 } }) do for _, o in ipairs({ { 'Clave', 'Cest', 0.01, 1.11, 0 }, { 'Arm', 'Clave', 0.19, 1.01, 0.01 }, { 'ForeArm', 'Arm', 0.27, 1.01, 0.31 }, { 'ForeArm_END', 'ForeArm', 0.27, 1.02, 0.42 },
  { 'HAND', 'ForeArm_END', 0.28, 1.03, 0.53 }, { 'Leg', 'Center', 0.1, 0.48, 0.12 }, { 'Shin', 'Leg', 0.12, 0.67, 0.45 }, { 'Hill', 'Shin', 0.15, 0.52, 0.83 }, { 'Foot', 'Hill', 0.16, 0.59, 0.94 } }) do
  OS[#OS + 1] = { o[1] .. '_' .. s[1], (o[2] == 'Cest' or o[2] == 'Center') and o[2] or o[2] .. '_' .. s[1], o[3] * s[2], o[4], o[5] } end end
local function rig()
  local at, r = {}, {}
  for _, o in ipairs(OS) do
    local p = at[o[2]] or { 0, 0, 0 }
    at[o[1]] = { o[3], o[4], o[5] }
    r['DRIVER:RIG_' .. o[1]] = { row1 = vec3(1, 0, 0), row2 = vec3(0, 1, 0), row3 = vec3(0, 0, 1), row4 = vec3(o[3] - p[1], o[4] - p[2], o[5] - p[3]) }
  end
  return r
end
NODES, ABSENT, IACAR, FREIN, DOUX = {}, {}, {}, 0, {}
local N = {} N.__index = N
local function node(name) local n = setmetatable({ name = name, kids = {} }, N) NODES[#NODES + 1] = n return n end
function N:createBoundingSphereNode(n) return node(n) end
function N:createNode(n) local k = node(n) self.kids[#self.kids + 1] = k return k end
function N:loadKN5(f) if ABSENT[f] then return nil end self.file = f if f:find('driver') then self.rig = rig() end return self end
function N:findNodes(n) local t = self.rig and self.rig[n] local o = self return { size = function() return t and 1 or 0 end, getTransformationRaw = function() return t end, 
  setVisible = function(_, v) o.vus = o.vus or {} o.vus[n] = v and {} or nil end,
  setPosition = function(q, p) o.vus[n].pos = p + o.pos return q end, setOrientation = function(q, l) o.vus[n].look = l return q end } end
function N:findAny() return self end N.findMeshes = N.findAny N.findSkinnedMeshes = N.findAny
function N:setMaterialsFrom() return self end function N:setVisible() return self end
function N:setPosition(p) self.pos = p return self end function N:setOrientation(l) self.look = l return self end
function N:dispose() self.gone = true for _, k in ipairs(self.kids) do k:dispose() end end
function vivants(p) local n = 0 for _, x in ipairs(NODES) do if not x.gone and x.name:find(p) then n = n + 1 end end return n end
function panneaux() local r = {} for _, x in ipairs(NODES) do if not x.gone and x.name == 'F1E_PARC' then for k, v in pairs(x.vus or {}) do r[tonumber(k:match('%d+'))] = v end end end return r end
function rgb(r, g, b) return { r = r, g = g, b = b } end
ac.findNodes = function() return node('racine') end
ac.FolderID.Root = 0; ac.LightType = { Regular = 1 }; ac.LightSource = function() return { dispose = function() end } end
ac.INIConfig = { carData = function() return { get = function() return MODELE or '' end } end }
io.fileExists = function() return true end
physics.setAICarPosition = function(i, p, d) IACAR[i] = p CARS[i].position = vec3(p.x, p.y, p.z) CARS[i].look = ENVERS and d or d * -1 end
physics.setAINoInput = function() end physics.lockUserControlsFor = function() end physics.forceUserBrakesFor = function() FREIN = FREIN + 1 end
physics.setGentleStop = function(i, on) DOUX[i] = on end
-- sol a y = 0 ; stands le long de z, a 14 m a gauche de l'axe, un emplacement tous les 7 m ; mur des stands (x = 5) et garages (x = 18)
SOL = function(p) return p.x > 5 and p.x < 18 end
physics.raycastTrack = function(from, dir, l)
  if dir.y < -0.9 then return SOL(from) and from.y or -1 end
  for _, x in ipairs({ 5, 18 }) do if math.abs(dir.x) > 1e-3 then local h = (x - from.x) / dir.x if h > 0 and h < l and (from.y + dir.y * h) < (x == 5 and 1 or 6) then return h end end end
  return -1
end
for i = 0, 5 do CARS[i].lapCount = 10 CARS[i].pitTransform = { position = vec3(14, 0, 500 + i * 7), look = vec3(0, 0, 1) } end
function avance(s) for _ = 1, math.floor(s * 50 + 0.5) do BILAN.update(0.02, SIM, -1) M.update(0.02, SIM, -1)
  if M.on and CAM.transform.look and STORE['gabyStrat.scene'] == 1 then local l = CAM.transform.look assert(l.x == l.x and l:length() > 1, 'cadrage') PLANS = PLANS or {} PLANS[#PLANS + 1] = CAM.transform.position end end end
function garer(i) local c = CARS[i] c.position = vec3(14, 0, 500 + i * 7) c.look = vec3(0, 0, 1) c.isInPitlane, c.isInPit, c.speedKmh = true, true, 0 end
function fini(...) for _, i in ipairs({ ... }) do CARS[i].isRaceFinished = true CARS[i].racePosition = 1 avance(1) end end
M = require('podium') BILAN = require('bilan')
CONF = { PODIUM = 1 }
function depart() BILAN.configure(CONF) M.configure(CONF) avance(0.1) SIM.isSessionStarted = true avance(10) end
'''
def monde(avant='', conf=None):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK.replace("M = require('arrivee')", '')); L.execute(SUITE)
    if conf is not None: L.execute('CONF = {%s}' % conf)
    L.execute(avant); L.execute('depart()'); return L
log = lambda L: ' | '.join(L.eval('LOG').values())
dit = lambda L, t: L.eval('dit')(t)
def rangee(L, i): return round((L.eval('CARS[%d].position.z' % i) - 500) / 7, 2)
TESTS = []
def test(f): TESTS.append(f); return f

@test
def vainqueur_au_milieu():
    # depart au milieu de la rangee : ta voiture a l'emplacement 2, voisins 1 et 3
    L = monde('for i, k in pairs({ [0] = 2, 1, 0, 3, 4, 5 }) do CARS[i].pitTransform.position.z = 500 + k * 7 end')
    L.execute('hud()'); assert not dit(L, 'stand') and L.eval("vivants('F1E_PARC')") == 0, 'rien pendant la course'
    L.execute('fini(0, 4, 5) hud()'); assert dit(L, 'rentre au stand')
    L.execute('avance(10) hud()'); assert not dit(L, 'rentre au stand'), 'le rappel ne reste pas'
    L.execute('for i = 1, 5 do garer(i) CARS[i].position.z = CARS[i].pitTransform.position.z end')
    L.execute('CARS[0].isInPitlane = true CARS[0].speedKmh = 60 CARS[0].position = vec3(9, 0, 450) avance(1.1) hud()')
    assert dit(L, '1re place') and dit(L, ' m') and dit(L, 'panneau 1'), log(L)
    pan = {n: (round(v.pos.x, 1), round(v.pos.z, 1), v.look.z) for n, v in L.eval('panneaux()').items()}
    assert pan == {1: (16, 516.4, -1), 2: (16, 523.4, -1), 3: (16, 509.4, -1)}, pan  # du cote des garages, a hauteur du nez
    assert L.eval('PRISES') == 0, 'pas de scene en roulant'
    L.execute('CARS[0].position = vec3(14, 0, 514.5) CARS[0].speedKmh = 0 avance(1.2)'); assert L.eval('PRISES') == 1 and L.eval("STORE['gabyStrat.scene']") == 1
    L.execute('avance(1.5) hud()'); assert L.eval('hud()') is True and dit(L, 'PODIUM') and dit(L, 'Gabriel Roger') and dit(L, 'Pilote 4') and dit(L, 'Pilote 5'), log(L)
    assert (rangee(L, 4), rangee(L, 5)) == (3, 1), 'deuxieme et troisieme de chaque cote'
    assert sorted(rangee(L, i) for i in range(6)) == [0, 1, 2.07, 3, 4, 5], [rangee(L, i) for i in range(6)]  # une voiture par place
    assert L.eval("vivants('F1E_PODIUM')") == 1 and L.eval("vivants('F1E_PILOTE')") == 3 and L.eval("vivants('F1E_TROPHEE')") == 1, log(L)
    pod = [n for n in L.eval('NODES').values() if n.name == 'F1E_PODIUM'][0]; assert 7.6 < pod.pos.x < 11.5, pod.pos.x  # entre le mur et les voitures
    L.execute('avance(8) hud()'); L.execute('avance(20)')
    assert not L.eval('M.on') and L.eval('PRISES') == L.eval('RENDUES') == 1 and L.eval("STORE['gabyStrat.scene']") == 0
    assert L.eval("vivants('F1E_PODIUM')") == 0 and L.eval('SIM.cameraMode') == 0 and L.eval('hud()') is None
    L.execute('avance(30)'); assert L.eval('PRISES') == 1, 'une seule fois'

@test
def deuxieme_troisieme_et_au_dela():
    for ordre, moi, places in (((3, 0, 5), 0, {3: 1, 5: 2}), ((3, 5, 0), 0, {3: 1, 5: 2}), ((5, 4, 3, 0), 0, {5: 2, 4: 1, 3: 3})):
        L = monde(); L.execute('fini(%s) for i = 0, 5 do garer(i) end avance(4)' % ','.join(map(str, ordre)))
        assert L.eval('M.on'), log(L)
        for i, r in places.items(): assert rangee(L, i) == r, (ordre, i, rangee(L, i))
        L.execute('hud()'); assert dit(L, 'Gabriel Roger')
        assert L.eval('panneaux()[%d]' % (ordre.index(0) + 1)).pos.z == 502.4, 'ton panneau est a ta place'

@test
def parc_pour_tout_le_monde():
    # sixieme sur six, tout le monde arrive sauf une voiture qui roule encore et garde sa course
    L = monde(); L.execute('fini(5, 1, 4, 2, 0) garer(0) CARS[3].position = vec3(0, 0, 2000) avance(1.1) hud()'); assert dit(L, '5e place') or L.eval('M.on')
    L.execute('avance(3)'); assert L.eval('M.on'), log(L)
    assert L.eval('CARS[3].position.z') == 2000, 'elle finit sa course'
    r = {i: rangee(L, i) for i in (0, 1, 2, 4, 5)}
    assert r[0] == 0 and len(set(r.values())) == 5 and (r[1], r[5], r[4]) == (1, 2, 3) and r[2] in (4, 5), r
    assert set(L.eval('panneaux()')) == {1, 2, 3, 4, 5}
    L.execute('PLANS = {} avance(4.5) PLANS = {} avance(6)'); z = [p.z for p in L.eval('PLANS').values()]
    assert max(z) - min(z) > 15 and all(5 < p.x < 14 for p in L.eval('PLANS').values()), (min(z), max(z))  # on longe le parc sans passer le mur

@test
def penalite_compte():
    L = monde(); L.execute("fini(0, 1, 2) STORE['gabyStrat.pen'] = '4|5' for i = 0, 5 do garer(i) end avance(4) hud()")
    noms = [d[2] for d in L.eval('DRAW').values() if d[1] == 'T' and ('Pilote' in d[2] or 'Gabriel' in d[2])]
    assert noms == ['Pilote 1', 'Pilote 2', 'Gabriel Roger'], noms

@test
def voiture_posee_a_l_envers_retournee():
    L = monde('ENVERS = true'); L.execute('fini(3, 0, 5) for i = 0, 5 do garer(i) end avance(4)')
    assert L.eval('CARS[3].look.z') == 1

@test
def pas_de_place_pour_le_podium():
    L = monde('SOL = function(p) return p.x > 12 and p.x < 16 end'); L.execute('fini(0, 1, 2) for i = 0, 5 do garer(i) end avance(5)')
    assert L.eval('M.on') and L.eval("vivants('F1E_PODIUM')") == 0 and 'pas de place' in log(L)
    L.execute('hud()'); assert dit(L, 'PODIUM'); L.execute('avance(10)'); assert not L.eval('M.on') and L.eval('RENDUES') == 1

@test
def modele_de_la_voiture_illisible():
    L = monde("MODELE = 'protege' ABSENT['content/driver/protege.kn5'] = true"); L.execute('fini(0, 1, 2) for i = 0, 5 do garer(i) end avance(5)')
    f = [n.file for n in L.eval('NODES').values() if 'PILOTE' in n.name and not n.gone]; assert f == ['content/driver/driver.kn5'] * 3, f

@test
def bonhomme_debout():
    L = monde(); L.execute("B = require('bonhomme') H = B.new(ac.findNodes('x'), 0, 'P')")
    for g, haut in (('calme', False), ('trophee', True), ('poing', None), ('salut', None)):
        for t in (0, 1, 2, 5, 9):
            L.execute("H:pose('%s', %s)" % (g, t)); f = L.eval('H.feet'); x, y, z = L.eval('H:grip()')
            assert -0.6 < f < -0.3, f  # jambes tendues sous le bassin
            if haut and t > 2: assert y - f > 1.75 and abs(x) < 0.02, (y - f, x)
            if haut is False: assert y - f < 1.1

@test
def rien_quand_il_ne_faut_pas():
    for avant, conf in (('', 'PODIUM = 0'), ('SIM.isVRMode = true', None), ('SES.type = 1', None), ('PRISE = false', None)):
        L = monde(avant, conf); L.execute('fini(0, 1, 2) for i = 0, 5 do garer(i) end avance(5)'); assert not L.eval('M.on') and L.eval('PRISES') == 0, avant
    L = monde(); L.execute('for i = 0, 5 do garer(i) end avance(5)'); assert L.eval('PRISES') == 0, 'arret au stand pendant la course'

@test
def interruptions():
    for coupure in ('SIM.isInMainMenu = true', 'SIM.isLookingAtSessionResults = true', 'KEY = true', 'QUITTER()', "ac.worldCoordinateToTrack = nil CARS[0].position = nil"):
        L = monde(); L.execute('fini(0, 1, 2) for i = 0, 5 do garer(i) end avance(4)'); assert L.eval('M.on')
        L.execute('hud() %s pcall(avance, 1)' % coupure)
        assert not L.eval('M.on') and L.eval('PRISES') == L.eval('RENDUES'), coupure + log(L)
        assert L.eval("vivants('F1E_PODIUM')") == 0 and not any(L.eval('DOUX').values()), coupure
    L = monde(); L.execute('fini(0, 1, 2) for i = 0, 5 do garer(i) end avance(4) SIM.isSessionStarted = false avance(0.1)')
    assert L.eval("vivants('F1E_')") == 0, 'course recommencee : tout est enleve'

if __name__ == '__main__':
    bad = 0
    for t in TESTS:
        try: t(); print('ok', t.__name__)
        except Exception: bad += 1; print('RATE', t.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
