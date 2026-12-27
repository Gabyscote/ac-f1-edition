# -*- coding: utf-8 -*-
"""Menu d'avant la piste (garage.lua) avec un faux Assetto Corsa. python3 tests/lua/garage_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arrivee_test import MOCK, APP
SUITE = r'''
K, PAD, DPAD, VITESSE, SOURIS, CLIC = {}, {}, -1, nil, vec2(-1, -1), false
FAIT, NB = {}, 0
local function note(n, r) return function(...) FAIT[#FAIT + 1] = n .. (select('#', ...) > 0 and ':' .. tostring((...)) or '') if REFUSE == n then return false end if r then return r(...) end return true end end
ac.SessionType = { Practice = 1, Qualify = 2, Race = 3, Hotlap = 4, TimeAttack = 5 }
ac.CameraMode = { Cockpit = 0, Car = 1, Drivable = 2, Free = 6, Start = 9 }
ac.GamepadButton = { A = 1, B = 2, DPadUp = 3, DPadDown = 4, DPadLeft = 5, DPadRight = 6 }
ac.FolderID.UserSetups = 11
ui.KeyIndex = { Up = 38, Down = 40, Left = 37, Right = 39, Return = 13 }
ac.isKeyDown = function(k) return K[k] == true end
ac.isGamepadButtonPressed = function(g, b) return g == 0 and PAD[b] == true end
ac.isControllerGearUpPressed = function() return VITESSE == 1 end
ac.isControllerGearDownPressed = function() return VITESSE == -1 end
ac.getJoystickDpadsCount = function() return 1 end
ac.getJoystickDpadValue = function() return DPAD end
ac.setCurrentCamera = function(m) if not FIGE then SIM.cameraMode = m end end
ac.setCurrentDrivableCamera = function(m) SIM.driveableCameraMode = m end
ac.focusCar = function(i) SIM.focusedCar = i end
ac.tryToStart = note('partir', function() SIM.isInMainMenu = false SIM.isSessionStarted = true return true end)
ac.tryToRestartSession, ac.tryToSkipSession, ac.shutdownAssettoCorsa = note('recommencer'), note('suivante'), note('quitter')
ac.tryToOpenRaceMenu, ac.loadSetup, ac.saveCurrentSetup, ac.resetSetupToDefault = note('menu'), note('charger'), note('enregistrer'), note('origine')
ac.isSetupAvailableToEdit = function() return not BLOQUE end
ac.getCarID, ac.getTrackID, ac.getTrackName = function() return 'porsche' end, function() return 'ks_silverstone' end, function() return 'Silverstone Grand Prix' end
io.scanDir = function(d) return d:find('generic') and { 'last.ini' } or { 'Course.ini', 'Qualifs.ini' } end
ac.getTyresLongName = function(_, i) if i < 0 then i = CARS[0].compoundIndex end return ({ [0] = 'Soft C4', 'Medium C3', 'Hard C2', 'Intermédiaire', 'Pluie' })[i] end
local function sp(n, l, a, b, v, u, m) return { name = n, label = l, min = a, max = b, step = 1, value = v, units = u, displayMultiplier = m or 1, visible = true, readOnly = false } end
REG = { sp('FUEL', 'Fuel', 1, 110, 35, 'L'), sp('TYRES', 'Tyres', 0, 4, 1), sp('WING_1', 'Front Wing', 0, 50, 24, '°', 0.5), sp('WING_2', 'Rear Wing', 0, 40, 18, '°', 0.5),
  sp('PRESSURE_LF', 'Pressure LF', 15, 30, 22, 'psi'), sp('PRESSURE_RF', 'Pressure RF', 15, 30, 22, 'psi'), sp('PRESSURE_LR', 'Pressure LR', 15, 30, 20, 'psi'), sp('PRESSURE_RR', 'Pressure RR', 15, 30, 20, 'psi'),
  sp('CAMBER_LF', 'Camber', -40, 0, -32, '°', 0.1), sp('ARB_FRONT', 'ARB', 0, 10, 5), sp('ARB_REAR', 'ARB', 0, 10, 4), sp('FRONT_BIAS', 'Bias', 50, 70, 57, '%'), sp('DIFF_POWER', 'Diff', 0, 100, 40, '%'), sp('CUSTOM_SCRIPT_ITEM_1', 'ERS Map', 0, 5, 2) }
for _, w in ipairs({ 'LF', 'RF', 'LR', 'RR' }) do for _, n in ipairs({ 'SPRING_RATE_', 'DAMP_BUMP_', 'DAMP_REBOUND_', 'PACKER_RANGE_' }) do REG[#REG + 1] = sp(n .. w, n, 1, 20, 8) end end
for g = 1, 8 do REG[#REG + 1] = sp('INTERNAL_GEAR_' .. g, 'Gear ' .. g, 0, 9, 4) end
ac.getSetupSpinners = function() local o = {} for i, s in ipairs(REG) do local c = {} for k, v in pairs(s) do c[k] = v end o[i] = c end return o end
ac.setSetupSpinnerValue = function(n, v) if BLOQUE then return false end for _, s in ipairs(REG) do if s.name == n then s.value = v end end return true end
function reg(n) for _, s in ipairs(REG) do if s.name == n then return s.value end end end
ui.mouseLocalPos, ui.mouseDelta, ui.mouseWheel = function() return SOURIS end, function() return vec2(BOUGE or 0, 0) end, function() return ROUE or 0 end
ui.mouseClicked = function() local c = CLIC CLIC = false return c end
ui.captureMouse = function() end
CARS[0].bodyTransform = { transformPoint = function(_, p) return p end } CARS[0].driverEyesPosition = vec3(0, 1, 0) CARS[0].up = vec3(0, 1, 0)
CARS[0].fuel, CARS[0].fuelPerLap, CARS[0].compoundIndex, CARS[0].racePosition = 35, 2.6, 1, 3
for i = 1, 5 do CARS[i].racePosition = i < 3 and i or i + 1 CARS[i].bestLapTimeMs = 92456 + i * 210 end
SIM.isInMainMenu, SIM.cameraMode, SIM.focusedCar, SIM.driveableCameraMode, SIM.sessionsCount, SIM.sessionTimeLeft = true, 9, 0, 0, 3, 1122000
SIM.rainIntensity, SIM.rainWetness, SIM.roadGrip, SIM.roadTemperature, SIM.ambientTemperature, SIM.firstPersonCameraFOV = 0, 0, 0.97, 31, 22, 56
SES.type, SES.laps, SES.durationMinutes = 2, 0, 18
M = require('garage')
CONF = { GARAGE = 1, CAT = 'f1' }
function avance(s) for _ = 1, math.max(1, math.floor(s * 50 + 0.5)) do M.update(0.02, SIM) hud() end end
function hud(mode) DRAW = {} return HUD(mode or 'menu') end
function touche(k, n) for _ = 1, n or 1 do K[k] = true avance(0.04) K[k] = nil avance(0.04) end end
function bouton(b) BTN[b] = true avance(0.1) BTN[b] = nil avance(0.04) end
function croix(d, n) for _ = 1, n or 1 do DPAD = d avance(0.04) DPAD = -1 avance(0.04) end end
function fait(n) for _, f in ipairs(FAIT) do if f == n or f:find('^' .. n .. ':') then return true end end return false end
function ou(t) for _, d in ipairs(DRAW) do if d[1] == 'T' and d[2] == t then return vec2(d[4] + 5, d[5] + 5) end end end
function clic(t) hud() SOURIS = assert(ou(t), t) CLIC = true hud() avance(0.04) end
'''
def monde(avant='', conf=None):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK.replace("M = require('arrivee')", '')); L.execute(SUITE)
    if conf is not None: L.execute('CONF = {%s}' % conf)
    L.execute(avant); L.execute('M.configure(CONF) avance(1)'); return L
log = lambda L: ' | '.join(L.eval('LOG').values())
dit = lambda L, t: L.eval('dit')(t)
def notre(L): return L.eval('hud()') is True
TESTS = []
def test(f): TESTS.append(f); return f

@test
def assis_dans_la_voiture():
    L = monde(); assert notre(L) and L.eval('SIM.cameraMode') == 0 and L.eval('PRISES') == 0
    for t in ('F1 GRAND PRIX', 'QUALIFICATIONS', 'Silverstone Grand Prix', 'Prendre la piste', '18:42', 'Medium C3', '35 L (13 tours)', 'Séance suivante', '97 %'): assert dit(L, t), t
    for m in ('game', 'pause', 'results', 'replay'): assert L.eval("hud('%s')" % m) is None, m
    L = monde('FIGE = true'); L.execute('avance(3)'); assert L.eval('PRISES') == 1 and L.eval('CAM.transform.position.y') == 1, log(L)
    L.execute('SIM.isInMainMenu = false avance(0.1)'); assert L.eval('RENDUES') == 1
    L = monde('FIGE = true PRISE = false'); L.execute('avance(3)'); assert notre(L), 'sans camera, le menu marche quand meme'

@test
def partir_et_retrouver_sa_vue():
    L = monde('SIM.isInMainMenu = false SIM.isSessionStarted = true SIM.cameraMode = 2 SIM.driveableCameraMode = 4')
    L.execute('SIM.isInMainMenu = true SIM.cameraMode = 9 avance(1)'); assert notre(L) and L.eval('SIM.cameraMode') == 0
    L.execute('bouton(4) avance(0.2)'); assert L.eval("fait('partir')") and L.eval('SIM.cameraMode') == 2 and L.eval('SIM.driveableCameraMode') == 4 and not notre(L), log(L)
    L.execute('SIM.isInMainMenu = true avance(1)'); assert notre(L), 'retour au stand'

@test
def jamais_bloque():
    L = monde("REFUSE = 'partir'"); L.execute('touche(13) avance(4)'); assert not notre(L) and 'ne part pas' in log(L), log(L)
    L = monde(); L.execute('touche(27)'); assert not notre(L) and 'Echap' in log(L)
    L.execute('SIM.isInMainMenu = false avance(0.1) SIM.isInMainMenu = true avance(1)'); assert notre(L), 'il revient au passage suivant'
    L = monde(); L.execute('for i = 1, 200 do hud() end'); assert not notre(L), 'appli arretee : le menu du jeu revient'
    L = monde(); L.execute("ac.getTrackName = nil ui.windowSize = function() error('x') end"); assert L.eval('hud()') is None and 'affichage' in log(L), log(L)
    L.execute('avance(1)'); assert L.eval('hud()') is None
    L = monde(); L.execute('ac.getCar = function() error("y") end avance(0.1)'); assert L.eval('hud()') is None and 'erreur' in log(L)

@test
def pas_a_nous():
    for avant, conf in (('', 'GARAGE = 0'), ('SIM.isVRMode = true', None), ('SIM.isOnlineRace = true', None), ('SIM.isReplayActive = true', None), ('SIM.isLookingAtSessionResults = true', None)):
        L = monde(avant, conf); assert L.eval('hud()') is None and L.eval('SIM.cameraMode') == 9, (avant, conf)

@test
def reglages_au_volant():
    L = monde(); L.execute('croix(18000, 2) bouton(4)'); assert dit(L, 'PNEUS ET ESSENCE') and L.eval("fait('menu')"), log(L)
    L.execute('croix(18000) croix(9000)'); assert L.eval("reg('TYRES')") == 2 and dit(L, 'Hard C2')
    L.execute('croix(18000) croix(27000, 3)'); assert L.eval("reg('FUEL')") == 32 and dit(L, 'environ 12 tours')
    L.execute('VITESSE = 1 BTN[5] = true avance(0.04) VITESSE = nil BTN[5] = nil avance(0.2)'); assert L.eval("reg('FUEL')") == 33 and dit(L, 'PNEUS ET ESSENCE'), 'palette : change la valeur et ne valide pas'
    L.execute('BTN[5] = true avance(0.02) VITESSE = 1 avance(0.04) BTN[5] = nil VITESSE = nil avance(0.2)'); assert L.eval("reg('FUEL')") == 34 and not L.eval("fait('partir')")
    L.execute('DPAD = 9000 avance(3) DPAD = -1'); assert L.eval("reg('FUEL')") == 110, "maintenu : ca defile jusqu'au plein"
    L.execute('touche(27)'); assert notre(L) and not dit(L, 'PNEUS ET ESSENCE')

@test
def reglages_par_groupe():
    L = monde(); L.execute("clic('Réglages de la voiture')"); assert dit(L, 'Ailerons') and dit(L, 'Suspension') and dit(L, 'Boîte de vitesses')
    L.execute("avance(0.5) clic('Ailerons')"); assert dit(L, 'AILERONS') and dit(L, 'Aileron avant') and dit(L, '12 °'), [d[2] for d in L.eval('DRAW').values() if d[1] == 'T']
    L.execute('avance(0.5) touche(40) touche(39)'); assert L.eval("reg('WING_1')") == 25 and dit(L, '12,5 °')
    L.execute("touche(8) avance(0.5) clic('Charger un réglage enregistré')"); assert dit(L, 'Qualifs') and dit(L, 'Tous circuits')
    L.execute("avance(0.5) clic('Qualifs')"); assert L.eval("fait('charger')") and dit(L, 'Chargé : Qualifs')
    L.execute("touche(8) avance(0.5) clic('Enregistrer ce réglage')"); assert L.eval("fait('enregistrer')")
    L.execute("avance(0.5) clic('Ouvrir l\\'écran complet du jeu')"); assert not notre(L)

@test
def reglages_bloques():
    L = monde('BLOQUE = true'); L.execute("clic('Réglages de la voiture')"); assert dit(L, 'bloqués') and not dit(L, 'Charger')
    L.execute("avance(0.5) clic('Ailerons') touche(40) touche(39)"); assert L.eval("reg('WING_1')") == 24
    parc = "SES.type = 3 REG2 = ac.getSetupSpinners() PF = require('parcferme') PF.enabled = true PF.key = 'x' ac.getSim = function() return SIM end SES.type = 2 PF.update(1) SES.type = 3 PF.update(1) "
    L = monde(parc); L.execute("clic('Réglages de la voiture') avance(0.5) clic('Ailerons') touche(40) touche(39)"); assert L.eval("reg('WING_1')") == 24 and dit(L, 'parc fermé'), log(L)
    L.execute("touche(8) avance(0.5) clic('Pneus et essence') touche(40, 2) touche(39)"); assert L.eval("reg('FUEL')") == 36, 'essence libre en parc ferme'

@test
def confirmations():
    for nom, oui, fn in (('Recommencer la séance', 'Oui, recommencer', 'recommencer'), ('Séance suivante', 'Oui, passer', 'suivante'), ('Quitter', 'Oui, quitter', 'quitter')):
        L = monde(); L.execute("clic('%s')" % nom); assert not L.eval("fait('%s')" % fn) and dit(L, oui)
        L.execute('touche(13)'); assert not L.eval("fait('%s')" % fn) and not dit(L, oui), 'par defaut : non'
        L.execute("avance(0.5) clic('%s') avance(0.5) clic('%s')" % (nom, oui)); assert L.eval("fait('%s')" % fn), nom
    L = monde('SIM.currentSessionIndex = 2 SES.type = 3 SES.laps = 13'); assert not dit(L, 'Séance suivante') and dit(L, 'Rejoindre la grille') and dit(L, 'Départ P3') and dit(L, '13 tours')

@test
def boutons_deja_enfonces():
    L = monde('BTN[7] = true'); L.execute('avance(1)'); assert notre(L) and not L.eval("fait('partir')")
    L.execute('bouton(3)'); assert L.eval("fait('partir')")

@test
def croix_du_volant_et_curseur_de_csp():
    L = monde(); L.execute("hud() SOURIS = ou('Quitter') BOUGE = 5 croix(18000) CLIC = true hud()")
    assert not dit(L, 'Oui, quitter'), 'le clic que CSP simule juste apres un appui ne compte pas'

@test
def tient_a_l_ecran():
    plus = "for i = 6, 21 do CARS[i] = {} for k, v in pairs(CARS[5]) do CARS[i][k] = v end CARS[i].racePosition = i + 1 end SIM.carsCount = 22 "
    for w, h in ((1920, 1080), (3440, 1440), (1280, 720), (1600, 900), (5120, 1440), (1280, 1024)):
        L = monde(plus + 'W, H = %d, %d' % (w, h))
        for aller in ('', "clic('Réglages de la voiture')", "clic('Suspension')", "touche(38)", "touche(8, 2) avance(.5) clic('Pneus et essence')", "clic('Classement')", "clic('Quitter')"):
            L.execute('avance(0.5) ' + aller + ' hud()')
            for x in [list(x.values()) for x in L.eval('DRAW').values()]:
                if x[0] == 'T': assert x[3] >= 0 and x[4] >= 0 and x[4] + x[2] <= h and x[3] + len(x[1].encode()) * x[2] * 0.5 <= w + 1, (w, h, aller, x)
                else: assert x[1] >= 0 and x[3] <= w + 1 and x[4] <= h + 1, (w, h, aller, x[:5])
            if aller == "clic('Classement')": assert sum(1 for x in L.eval('DRAW').values() if x[1] == 'T' and ('Pilote' in x[2] or 'Gabriel' in x[2])) == 22

if __name__ == '__main__':
    bad = 0
    for t in TESTS:
        try: t(); print('ok', t.__name__)
        except Exception: bad += 1; print('RATE', t.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
