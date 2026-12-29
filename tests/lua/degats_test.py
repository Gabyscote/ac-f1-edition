# -*- coding: utf-8 -*-
"""Degats (degats.lua) dans la vraie appli, avec le faux Assetto Corsa du retour en arriere. python3 tests/lua/degats_test.py (pip install lupa)"""
import os, shutil, sys, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import retour_test as R
AVANT = r'''
local v3 = {}; v3.__index = v3; v3.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
function v3:length() return math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, v3) end
function vec4(a, b, c, d) return { a, b, c, d } end
mat4x4 = function(a, b, c, d) return { side = a, up = b, look = c, position = d } end
math.random = function() return ALEA or 0.3 end
P, EMIS, NOEUDS, MSG, MUR = { grip = {}, susp = {}, gaz = {}, stop = {}, gomme = {} }, 0, {}, '', nil
physics.blowTyres = function(i, w) CARS[i].wheels[w].isBlown = true end
physics.setGripDecrease = function(i, w, v) P.grip[i * 10 + w] = v end
physics.setSuspensionDamage = function(i, w, v) P.susp[i * 10 + w] = v end
physics.forceUserThrottleFor = function(t) P.gaz[0] = t > 0 end
physics.forceUserBrakesFor = function() end
physics.setGentleStop = function(i, v) P.stop[i] = v end
physics.setTyresCompound = function(i, w) P.gomme[i * 10 + w] = true CARS[i].wheels[w].isBlown = false end
physics.raycastTrack = function(p, d, l, _, n)
  if d.y < 0 then return p.y <= l and p.y or -1 end
  if MUR and p.z < MUR and p.z + d.z * l >= MUR then n.z = -1 return MUR - p.z end
  return -1 end
ac.setMessage = function(a, b) MSG = MSG .. a .. ' ' .. b .. '|' end
local E = { emit = function() EMIS = EMIS + 1 end }
ac.Particles = { Sparks = function() return E end, Smoke = function() return E end }
SIM.cameraPosition = vec3()
-- noeuds 3D : chaque roue a ses pieces, qu'on peut changer de parent
local function noeud(nom)
  local n = { nom = nom, vu = true, parent = nom, raw = { side = vec3(1, 0, 0), up = vec3(0, 1, 0), look = vec3(0, 0, 1) } }
  n.raw.set = function(_, m) n.m = m end
  n.at = function() return n end n.size = function() return 1 end n.setVisible = function(_, v) n.vu = v end
  n.getWorldTransformationRaw = function() return n.raw end n.getTransformationRaw = function() return n.raw end
  n.kids = { parent = nom, setParent = function(k, p) k.parent = p.nom end } n.getChildren = function() return n.kids end
  n.dispose = function() n.mort = true end
  NOEUDS[nom] = n return n end
ac.findNodes = function(s) return { findNodes = function(_, w) return NOEUDS[s .. w] or noeud(s .. w) end, createNode = function(_, nom) return noeud(nom) end } end
for i = 0, 2 do
  local c, W = CARS[i], {}
  for w = 0, 3 do W[w] = { tyreWear = 0.1, tyreCoreTemperature = 90, tyreVirtualKM = 5, tyreRadius = 0.33, tyreWidth = 0.3, isBlown = false, x = w % 2 == 0 and 0.8 or -0.8, z = w < 2 and 1.7 or -1.7 } end
  c.wheels, c.isOpenWheeler, c.transform = W, true, { transformPoint = function(_, p) return vec3(p.x, p.y, p.z + c.d) end }
end
local place0 = place
function place(i) place0(i) local c = CARS[i] if i == 0 then SIM.cameraPosition = vec3(0, 0, c.d) end
  c.position, c.velocity = vec3(0, 0, c.d), vec3(0, 0, c.v)
  c.worldToLocal = { transformPoint = function(_, p) return vec3(p.x, p.y, p.z - c.d) end }
  for w = 0, 3 do local x = c.wheels[w] x.position, x.outside = vec3(x.x, 0.33, x.z + c.d), vec3(x.x > 0 and 1 or -1, 0, 0) end end
for i = 0, 2 do place(i) end
-- choc de la voiture i contre un mur (ou la voiture j), a l'endroit x, z de la voiture, en perdant dv km/h
function tape(i, x, z, dv, j) local c = CARS[i] c.collisionPosition, c.collidedWith = vec3(x, 0.3, z), j and j + 1 or 0
  for _, f in ipairs(ONHIT) do f(i) end c.v = c.v - dv / 3.6 run(0.4) end
function creves(i) local n = '' for w = 0, 3 do if CARS[i].wheels[w].isBlown then n = n .. w end end return n end
'''
def monde(niveau=2, retours=0, extra='', avant=''):
    cfg = 'DEGATS=%d\nDC_ONLY=1\nPENALTIES=1\nIA_STYLE=propre\nIA_COMBAT=1\nASSIST=1\nSTAMP=%d\n%s' % (niveau, time.time(), extra)
    L, _ = R.monde(retours, cfg, AVANT + avant); L.execute('run(12)'); return L
def fini(L): R.propre(L); assert 'effets :' not in L.eval('LOGS') and 'non detachee' not in L.eval('LOGS') and 'non remise' not in L.eval('LOGS'), L.eval('LOGS')
TESTS = []
def test(f): TESTS.append(f); return f

@test
def pneu_creve_contre_un_mur():
    L = monde(); L.execute('tape(0, 1, 1.9, 45)'); assert L.eval('creves(0)') == '0' and 'CREVAISON Pneu avant gauche' in L.eval('MSG') and not L.eval('Degats.out(0)')
    L.execute('E0 = EMIS run(1)'); assert L.eval('EMIS > E0'), 'fumee du pneu'
    L = monde(); L.execute('tape(0, -1, -1.9, 45)'); assert L.eval('creves(0)') == '3', 'du cote du choc'
    L = monde(); L.execute('tape(0, 1, 1.9, 12)'); assert L.eval('creves(0)') == '', 'petite touchette'
    L = monde(); L.execute('tape(0, 0, 4.5, 45)'); assert L.eval('creves(0)') == '', 'le nez seulement, loin des roues'
    L = monde(); L.execute('ALEA = 0 CARS[0].collidedWith = 0 CARS[0].collisionPosition = vec3(1, 0.3, 1.9) for _, f in ipairs(ONHIT) do f(0) end for _ = 1, 25 do CARS[0].v = CARS[0].v - 50 * 0.02 step(0.02) end')
    assert L.eval('creves(0)') == '', 'un gros freinage en frolant le mur n\'est pas un choc'
    fini(L)

@test
def roue_arrachee():
    L = monde(); L.execute('tape(0, 1, 1.9, 120)')
    assert L.eval('Degats.out(0)') and 'ROUE ARRACHÉE Roue avant gauche : abandon.' in L.eval('MSG')
    assert L.eval('P.grip[0]') == 1 and L.eval('P.susp[0]') == 200 and L.eval('P.gaz[0]') and L.eval('P.grip[1]') is None
    assert L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'F1E_ROUE_0_0'
    L.execute('Z0 = NOEUDS.F1E_ROUE_0_0.m.position[3] run(1)'); assert L.eval('NOEUDS.F1E_ROUE_0_0.m.position[3] - Z0') > 15, 'elle roule'
    L.execute('run(14)'); m = L.eval('NOEUDS.F1E_ROUE_0_0.m'); p = m.position
    L.execute('Z1 = NOEUDS.F1E_ROUE_0_0.m.position[3] run(2)'); assert L.eval('NOEUDS.F1E_ROUE_0_0.m.position[3] - Z1') == 0, 'puis s\'arrete'
    assert 0.1 < p[2] < 0.4, p[2]
    # au stand par le menu : toujours abandon en course
    L.execute('CARS[0].isInPit = true run(2)'); assert L.eval('Degats.out(0)') and L.eval('P.gaz[0]')
    fini(L)

@test
def la_roue_rebondit_sur_le_mur():
    L = monde(); L.execute('MUR = CARS[0].d + 15 tape(0, 1, 1.9, 120) run(8)'); assert L.eval('NOEUDS.F1E_ROUE_0_0.m.position[3] < MUR'); fini(L)

@test
def choc_enorme_et_essais():
    L = monde(); L.execute('CARS[0].v = 80 run(1) tape(0, 0.4, 2.4, 250)'); assert L.eval('P.grip[0]') == 1 and L.eval('P.grip[1]') == 1, 'deux roues'
    L = monde(avant='SESSION.type = 1'); L.execute('tape(0, 1, 1.9, 120)'); assert L.eval('Degats.out(0)') and 'retourne au stand' in L.eval('MSG')
    L.execute('CARS[0].isInPit = true run(1)'); assert not L.eval('Degats.out(0)') and L.eval('P.grip[0]') == 0 and L.eval('P.susp[0]') == 0 and L.eval('P.gaz[0]') is False
    assert L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'carRoot:0WHEEL_LF' and L.eval('NOEUDS.F1E_ROUE_0_0.mort'); fini(L)
    L = monde(avant='SESSION.type = 1'); L.execute('tape(1, 1, 1.9, 120)'); assert not L.eval('Degats.out(1)') and L.eval('creves(1)') == '0', 'pas d\'IA garee sur la piste en essais'

@test
def pneu_contre_aileron():
    # la voiture 1 met son aileron avant contre ton pneu arriere droit
    dessin = 'CARS[1].d = CARS[0].d - 4.2 CARS[1].v = CARS[0].v + %d place(1) tape(0, -0.9, -1.9, 0, 1)'
    L = monde(); L.execute(dessin % 6); assert L.eval('creves(0)') == '3' and L.eval('creves(1)') == ''
    L = monde(); L.execute(dessin % 1); assert L.eval('creves(0)') == '', 'simple frottement'
    L = monde(); L.execute('ALEA = 0.6 ' + dessin % 6); assert L.eval('creves(0)') == ''
    L = monde(3); L.execute('ALEA = 0.6 ' + dessin % 6); assert L.eval('creves(0)') == '3', 'severe'
    L = monde(); L.execute('CARS[0].isOpenWheeler = false ' + dessin % 6); assert L.eval('creves(0)') == '', 'roue couverte'
    # dans l'autre sens : ton aileron contre son pneu
    L = monde(); L.execute('CARS[1].d = CARS[0].d + 4.2 CARS[1].v = CARS[0].v - 6 place(1) tape(0, 0.9, 2.3, 0, 1)'); assert L.eval('creves(1)') == '2' and L.eval('creves(0)') == '', (L.eval('creves(0)'), L.eval('creves(1)'))
    fini(L)

@test
def les_ia():
    L = monde(); L.execute('tape(1, 1, 1.9, 120)'); assert L.eval('Degats.out(1)') and L.eval('P.stop[1]') and L.eval('MSG') == ''
    L.execute('CARS[1].isInPit = true run(1)'); assert not L.eval('Degats.out(1)')
    L = monde(); L.execute('Degats.config.maxAi = 1 tape(1, 1, 1.9, 120) tape(2, 1, 1.9, 120)'); assert L.eval('Degats.out(1)') and not L.eval('Degats.out(2)') and L.eval('creves(2)') == '0'
    fini(L)

@test
def suspension_des_ia():
    prep = "ALEA = 0.99 for i = 0, 2 do CARS[i].suspensionDamage = { [0] = 0, 0, 0, 0 } end DEM = 0 physics.setAIPitStopRequest = function(i, v) if v then DEM = DEM + 1 end end "
    L = monde(); L.execute(prep + 'tape(1, 1, 1.9, 40) CARS[1].suspensionDamage[0] = 0.3 run(1)'); assert not L.eval('Degats.bent(1)') and L.eval('P.susp[-1 + 1 * 10 + 1]') is None
    assert not L.eval('Degats.bent(1)'), 'mur frole : remise en etat'
    L = monde(); L.execute(prep + 'P.remis = 0 local f = physics.setSuspensionDamage physics.setSuspensionDamage = function(i, w, v) if v == 0 then P.remis = P.remis + 1 else f(i, w, v) end end tape(1, 1, 1.9, 60) CARS[1].suspensionDamage[0] = 0.5 run(2)')
    assert L.eval('Degats.bent(1)') and L.eval('P.susp[10]') >= 55 and L.eval('P.remis') == 0, (L.eval('P.susp[10]'), L.eval('P.remis'))
    L.execute('CARS[1].v = 0 CARS[1].d = 0.5 * SIM.trackLengthM place(1) CARS[1].splinePosition = 0.5 run(1)'); assert L.eval('DEM') >= 1, 'elle demande son arret'
    L.execute('CARS[1].isInPitlane = true run(1) CARS[1].isInPitlane = false run(1)'); assert not L.eval('Degats.bent(1)') and L.eval('P.remis') > 0, 'reparee'
    L = monde(); L.execute(prep + 'Degats.config.maxBent = 1 tape(1, 1, 1.9, 60) tape(2, 1, 1.9, 60)'); assert L.eval('Degats.bent(1)') and not L.eval('Degats.bent(2)')
    L = monde(1); L.execute(prep + 'tape(1, 1, 1.9, 60)'); assert not L.eval('Degats.bent(1)'), 'leger : jamais'
    L = monde(); L.execute(prep + 'S0 = Degats.save() tape(1, 1, 1.9, 60) Degats.load(S0)'); assert not L.eval('Degats.bent(1)'), 'retour en arriere'

@test
def niveaux():
    L = monde(1); L.execute('tape(0, 1, 1.9, 150)'); assert not L.eval('Degats.out(0)') and L.eval('creves(0)') == '0'
    L = monde(3); L.execute('tape(0, 1, 1.9, 60)'); assert L.eval('Degats.out(0)')
    L = monde(0); L.execute('tape(0, 1, 1.9, 150)'); assert not L.eval('Degats.out(0)') and L.eval('creves(0)') == ''
    for q in ('SIM.isOnlineRace = true', 'SIM.isReplayActive = true', 'CARS[0].isInPitlane = true', 'CARS[0].isRaceFinished = true'):
        L = monde(); L.execute(q + ' tape(0, 1, 1.9, 150)'); assert not L.eval('Degats.out(0)') and L.eval('creves(0)') == '', q

@test
def replay_et_nouvelle_course():
    L = monde(); L.execute('tape(0, 1, 1.9, 120) SIM.isReplayActive = true run(0.1)'); assert L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'carRoot:0WHEEL_LF', 'entiere dans le replay'
    L.execute('SIM.isReplayActive = false run(0.1)'); assert L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'F1E_ROUE_0_0'
    L.execute('SIM.isSessionStarted = false run(0.5)'); assert not L.eval('Degats.out(0)') and L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'carRoot:0WHEEL_LF'; fini(L)

@test
def retour_en_arriere():
    L = monde(retours=3); L.execute('run(10) tape(0, 1, 1.9, 120) run(0.2)'); assert L.eval('Degats.out(0)') and not L.eval('Retour.on')
    L.execute('run(1)'); assert L.eval('Retour.on') and 'ROUE ARRACHÉE' in L.eval('hud()')
    assert L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'carRoot:0WHEEL_LF', 'avant le choc, la roue est sur la voiture'
    L.execute('repart() run(3)')
    assert not L.eval('Degats.out(0)') and L.eval('P.grip[0]') == 0 and L.eval('P.gaz[0]') is False and L.eval('creves(0)') == '' and L.eval('P.gomme[0]') and not L.eval('Retour.on')
    # garder l'accident : la roue reste arrachee, l'ecran ne revient pas en boucle
    L.execute("run(12) CARS[0].v = 60 run(1) tape(0, 1, 1.9, 120) run(1.2) PADDLE = 'droite' run(2) PADDLE = nil repart() run(8)")
    assert L.eval('Degats.out(0)') and not L.eval('Retour.on') and L.eval("NOEUDS['carRoot:0WHEEL_LF'].kids.parent") == 'F1E_ROUE_0_0'
    fini(L)

@test
def retour_et_crevaison():
    # creve avant l'instant choisi : le pneu reste creve
    L = monde(retours=3); L.execute('run(10) tape(0, 1, 1.9, 45) run(10) appui() recule(3) repart() run(2)'); assert L.eval('creves(0)') == '0' and L.eval('P.gomme[0]') is None
    L.execute('run(12) CARS[0].wheels[0].isBlown = false run(10) tape(0, 1, 1.9, 45) appui() recule(5) repart() run(2)'); assert L.eval('creves(0)') == '' and L.eval('P.gomme[0]'); fini(L)

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    for r in R.APPS: shutil.rmtree(r, ignore_errors=True)
    sys.exit(1 if bad else 0)
