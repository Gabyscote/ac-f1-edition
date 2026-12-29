# -*- coding: utf-8 -*-
"""Fin de course (terminer.lua, arrivee.lua, final.lua, pages.lua, fin.lua) avec un faux Assetto Corsa. python3 tests/lua/arrivee_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
local Vm = {} Vm.__index = Vm
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, Vm) end
Vm.__add = function(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
Vm.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
Vm.__mul = function(a, b) if type(a) == 'number' then a, b = b, a end return vec3(a.x * b, a.y * b, a.z * b) end
Vm.__div = function(a, b) return a * (1 / b) end
function Vm:length() return math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function Vm:normalize() local l = self:length() self.x, self.y, self.z = self.x / l, self.y / l, self.z / l return self end
function vec2(x, y) return { x = x, y = y } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
CARS, STORE, LOG, DRAW, KEY, BTN, MUR, FOV = {}, {}, {}, {}, false, {}, nil, {}
AUTO, REFUS, PRISE, PRISES, RENDUES, PHYS = false, false, true, 0, 0, true
SIM = { currentSessionIndex = 0, isSessionStarted = false, trackLengthM = 5000, carsCount = 6, cameraMode = 0, isVRMode = false, isPaused = false, isInMainMenu = false, isLookingAtSessionResults = false }
SES = { type = 3 }
script = {}
ac = { FolderID = {}, getFolder = function() return '/nulle/part' end, SessionType = { Race = 3 }, CameraMode = { Cockpit = 0, Free = 6 }, GamepadButton = { A = 1 },
  log = function(t) LOG[#LOG + 1] = t end, getCar = function(i) return CARS[i] end, getSim = function() return SIM end, getSession = function() return SES end,
  getDriverName = function(i) return i == 0 and 'Gabriel Roger' or 'Pilote ' .. i end, store = function(k, v) STORE[k] = v end, load = function(k) return STORE[k] end,
  setCurrentCamera = function(m) SIM.cameraMode = m end, isKeyDown = function() return KEY end, isGamepadButtonPressed = function() return false end,
  getJoystickCount = function() return 1 end, getJoystickButtonsCount = function() return 12 end, isJoystickButtonPressed = function(_, b) return BTN[b] == true end,
  -- piste droite le long de z, 12 m de large
  worldCoordinateToTrack = function(p) return vec3(p.x / 6, p.y, (p.z / 5000) % 1) end, trackCoordinateToWorld = function(p) return vec3(p.x * 6, p.y, p.z * 5000) end,
  onRelease = function(f) QUITTER = f end,
  grabCamera = function() if not PRISE then return nil, 'prise par un autre' end PRISES = PRISES + 1 SIM.cameraMode = 6 CAM = { transform = {}, dispose = function() RENDUES = RENDUES + 1 end } return CAM end }
physics = { allowed = function() return PHYS end, setCarAutopilot = function(a) AUTO = a if not REFUS then CARS[0].isAIControlled = a end end,
  raycastTrack = function(from, dir, l) return MUR and MUR(from, dir, l) or -1 end }
ui = { CornerFlags = {}, DWriteFont = function(n) return n end, pushDWriteFont = function(n) POLICE = n end, popDWriteFont = function() end, windowSize = function() return vec2(W or 1920, H or 1080) end,
  measureDWriteText = function(t, s) return vec2(MESURE and MESURE(t, s, POLICE) or #t * s * 0.5, s) end, dwriteDrawText = function(t, s, p, c) DRAW[#DRAW + 1] = { 'T', t, s, p.x, p.y, c, POLICE } end,
  drawRectFilled = function(p, q, c) DRAW[#DRAW + 1] = { 'R', p.x, p.y, q.x, q.y, c } end, drawRectFilledMultiColor = function(p, q, c, d, e) DRAW[#DRAW + 1] = { 'G', p.x, p.y, q.x, q.y, e } end,
  onExclusiveHUD = function(f) HUD = f end }
for i = 0, 5 do CARS[i] = { position = vec3(1, 0, 4990 - i * 20), look = vec3(0, 0, 1), speedMs = 70, speedKmh = 252, racePosition = i + 1, isRaceFinished = false, isInPitlane = false, isInPit = false,
  isAIControlled = i > 0, acceleration = vec3(), brake = 0, bestLapTimeMs = 92456 } end
function hud() DRAW = {} return HUD('game') end
function dit(t) for _, d in ipairs(DRAW) do if d[1] == 'T' and d[2]:find(t, 1, true) then return true end end return false end
M = require('arrivee')
'''

# course entiere : 6 voitures, stands le long de z a 14 m de l'axe ; les modules tournent dans l'ordre de l'appli
SUITE = r'''
HUDS, FERME, POSE, TOUCHE, FREIN, PALETTE, CLIC = {}, 0, {}, nil, 0, 0, nil
ui.onExclusiveHUD = function(f) HUDS[#HUDS + 1] = f end
for _, n in ipairs({ 'drawLine', 'drawCircle', 'drawCircleFilled', 'drawRect', 'drawTriangleFilled', 'drawQuadFilled' }) do ui[n] = function(...) DRAW[#DRAW + 1] = { n, ... } end end
ui.KeyIndex = { Return = 13, J = 74, Left = 37, Right = 39 }
ui.mouseClicked = function() return CLIC ~= nil end ui.mouseLocalPos = function() return CLIC end
ac.ControlButton = function(n, d) return { down = function() return TOUCHE == d.keyboard.key or ROUE ~= nil and BTN[ROUE] == true and n:find('Terminer') ~= nil end } end
ac.isKeyDown = function(k) return TOUCHE == k end
ac.isControllerGearUpPressed = function() return PALETTE == 1 end ac.isControllerGearDownPressed = function() return PALETTE == -1 end
ac.getJoystickDpadsCount = function() return 0 end
ac.shutdownAssettoCorsa = function() FERME = FERME + 1 end
ac.getTrackName = function() return 'Circuit' end
ac.getTyresLongName = function(_, k) return ({ [0] = 'Soft', 'Medium', 'Hard' })[k] end ac.getTyresName = function(_, k) return 'X' .. k end
ac.INIConfig = { controlsConfig = function() return { get = function(_, s, k) if k == 'INPUT_METHOD' then return METHODE or 'WHEEL' end
  if s == 'GEARUP' and k == 'BUTTON' then return '1' elseif s == 'GEARDN' and k == 'BUTTON' then return '0' elseif ROUE and s:find('Terminer') and k == 'BUTTON' then return tostring(ROUE) end return '' end } end }
physics.setCarPosition = function(i, p, d) POSE[#POSE + 1] = p CARS[i].position = vec3(p.x, p.y, p.z) CARS[i].look = ENVERS and d or d * -1 CARS[i].speedKmh = 0 CARS[i].isInPitlane, CARS[i].isInPit = true, true end
physics.lockUserControlsFor = function() end physics.forceUserBrakesFor = function() FREIN = FREIN + 1 end
SIM.sessionsCount = 1
for i = 0, 5 do CARS[i].lapCount, CARS[i].previousLapTimeMs, CARS[i].compoundIndex = 0, 90000 + ({ [0] = 100, 300, 400, 0, 500, 200 })[i], i % 3 CARS[i].wheels = { [0] = { tyreVirtualKM = 1 } } CARS[i].pitTransform = { position = vec3(14, 0, 500 + i * 7), look = vec3(0, 0, 1) } end
BILAN, M, TAB, FIN, FINAL = require('bilan'), require('terminer'), require('tableau'), require('fin'), require('final')
function hud(mode) DRAW = {} local r for _, f in ipairs(HUDS) do r = r or f(mode or 'game') end return r end
CONF = { CUTSCENE = 1, FINAL = 1, PTS = 10 }
ROULE = true
function avance(s) for _ = 1, math.floor(s * 50 + 0.5) do
  if ROULE then for i = 0, 5 do if CARS[i].speedKmh > 2 then CARS[i].position.z = CARS[i].position.z + 1.4 end end end
  FIN.update(0.02, SIM) BILAN.update(0.02, SIM, -1) M.update(0.02, SIM) TAB.update(0.02, SIM) FINAL.update(0.02, SIM)
  if CAM and PRISES > RENDUES and CAM.transform.look then local l = CAM.transform.look assert(l.x == l.x and l:length() > 0.9, 'cadrage') FOV[#FOV + 1] = CAM.fov end end end
function garer(i) local c = CARS[i] c.position = vec3(14, 0, 500 + i * 7) c.look = vec3(0, 0, 1) c.isInPitlane, c.isInPit, c.speedKmh = true, true, 0 end
function tour() for i = 0, 5 do CARS[i].lapCount = CARS[i].lapCount + 1 end avance(0.1) end
function fini(...) for _, i in ipairs({ ... }) do CARS[i].isRaceFinished = true CARS[i].racePosition = 1 avance(1) end end
function appui(s) TOUCHE = 13 avance(s or 0.9) TOUCHE = nil avance(0.04) end
function depart() for _, m in ipairs({ BILAN, require('arrivee'), M, TAB, FIN, FINAL }) do m.configure(CONF) end avance(0.1) SIM.isSessionStarted = true avance(5.5) tour() tour() avance(4.5) end
'''
def monde(avant='', conf=None):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]'); L.execute(MOCK.replace("M = require('arrivee')", '')); L.execute("Place = require('place')"); L.execute(SUITE)
    if conf is not None: L.execute('CONF = {%s}' % conf)
    L.execute(avant); L.execute('depart()'); return L
etat = lambda L: L.eval("STORE['gabyStrat.scene']")
log = lambda L: ' | '.join(L.eval('LOG').values())
dit = lambda L, t: L.eval('dit')(t)
def au_repos(L): return L.eval('AUTO') is False and etat(L) in (0, None) and L.eval('PRISES') == L.eval('RENDUES') and not L.eval('M.on')
RES = 'SIM.isLookingAtSessionResults = true '
def caches(L): assert L.eval("hud('results')") in (True, 'apps'), 'le menu du jeu est visible : ' + log(L)
FINI = 'fini(3, 0, 5, 1, 2, 4) '
TESTS = []
def test(f): TESTS.append(f); return f

@test
def rien_sans_le_bouton():
    L = monde(); L.execute('hud()'); assert not dit(L, 'terminer'), 'rien pendant la course'
    L.execute(FINI + RES + 'avance(600)')
    assert au_repos(L) and L.eval('PRISES') == 0 and L.eval('FERME') == 0 and not L.eval('FINAL.on'), 'jamais de scene toute seule : ' + log(L)
    caches(L); assert dit(L, 'enfoncé pour terminer la course') and L.eval("STORE['gabyStrat.tableau']") == 1
    # gare ou il veut, meme tres longtemps : rien ne part
    L.execute('garer(0) CARS[0].position.x = 9 avance(600)'); caches(L); assert L.eval('PRISES') == 0 and dit(L, 'terminer') and dit(L, 'quel bouton'), log(L)

@test
def bouton_en_roulant():
    L = monde(); L.execute(FINI + 'avance(1) TOUCHE = 13 avance(0.4) TOUCHE = nil avance(3)'); assert au_repos(L) and L.eval('PRISES') == 0, 'appui trop court'
    L.execute('BTN[3] = true avance(4) BTN[3] = false'); assert L.eval('PRISES') == 0, 'en roulant, un autre bouton ne termine pas'
    L.execute('appui() avance(1)'); assert L.eval('AUTO') is True and etat(L) == 1 and L.eval('PRISES') == 1 and L.eval('hud()') is True
    assert dit(L, 'PODIUM') and dit(L, 'P2') and L.eval('#POSE') == 0 and L.eval('FREIN') == 0
    L.execute('avance(8.5) hud()'); assert dit(L, 'Gabriel Roger') and dit(L, 'Pilote 3') and dit(L, 'Pilote 5') and not dit(L, 'Pilote 1')
    L.execute('avance(4.5)'); assert L.eval('AUTO') is False and L.eval('#POSE') == 1 and L.eval('CARS[0].position.x') == 14, log(L)
    L.execute('avance(1) hud()'); assert L.eval('FINAL.on') and dit(L, 'CLASSEMENT FINAL') and not L.eval('M.on')
    assert all(11 < x < 61 for x in L.eval('FOV').values())
    L.execute('avance(900)'); assert L.eval('FERME') == 0 and L.eval('FINAL.on'), 'on lit aussi longtemps qu\'on veut'
    L.execute('appui()  avance(1)'); assert L.eval('FERME') == 1

@test
def gare_ou_il_veut():
    L = monde(); L.execute(FINI + 'garer(0) CARS[0].position.x = 9 avance(2) BTN[3] = true avance(1.5) BTN[3] = false avance(2)')
    assert L.eval('PRISES') == 1 and L.eval('AUTO') is False and L.eval('FREIN') > 0 and L.eval('hud()') is True, log(L)
    L.execute('avance(13)'); assert L.eval('FINAL.on') and L.eval('#POSE') == 0 and L.eval('CARS[0].position.x') == 9, 'la voiture reste ou elle est'

@test
def a_l_envers():
    L = monde('ENVERS = true'); L.execute(FINI + 'appui() avance(16)'); assert L.eval('#POSE') == 2 and L.eval('CARS[0].look.z') == 1 and L.eval('FINAL.on')

@test
def passer_la_cinematique():
    L = monde('BTN[7] = true'); L.execute('TOUCHE = 13 ' + FINI + 'avance(3)'); assert L.eval('PRISES') == 0, 'touche encore enfoncee depuis la course'
    L.execute('TOUCHE = nil avance(0.1) TOUCHE = 13 avance(3)'); assert L.eval('PRISES') == 1 and not L.eval('FINAL.on') and L.eval('#POSE') == 0, 'l\'appui qui lance ne passe pas la scene'
    L.execute('TOUCHE = nil BTN[1] = true avance(0.1) BTN[1] = false avance(0.2) BTN[3] = true avance(0.7) BTN[3] = false avance(1.5)'); assert L.eval('FINAL.on') and L.eval('AUTO') is False and L.eval('#POSE') == 1, log(L)

@test
def jamais_sans_pilote():
    for avant, mot in (('REFUS = true', 'pilote automatique'), ('ac.grabCamera = function() return nil, "prise" end', 'camera'), ('PHYS = false', 'indisponible'), ('', None)):
        L = monde(avant, None if mot else 'CUTSCENE = 0, FINAL = 1'); L.execute(FINI + 'appui() avance(4)')
        assert L.eval('AUTO') is False and L.eval('FINAL.on') and (not mot or mot in log(L)), (avant, log(L))
    L = monde(); L.execute(FINI + 'appui() avance(2) CARS[0].isAIControlled = false avance(2)'); assert L.eval('FINAL.on')
    L = monde(); L.execute(FINI + 'appui() avance(2) ac.trackCoordinateToWorld = nil raycast = nil CARS[0].look = nil avance(3)'); assert L.eval('AUTO') is False and not L.eval('M.on'), log(L)

@test
def murs():
    L = monde('MUR = function(_, _, l) return math.min(3, l * 0.5) end'); L.execute(FINI + 'appui() avance(5)')
    assert etat(L) == 1 and L.eval('(CAM.transform.position - CARS[0].position):length()') < 4

@test
def pages():
    L = monde("STORE['gabyStrat.penAll'] = '2:5' CARS[4].speedKmh = 0"); L.execute('CARS[0].isInPitlane = true avance(3) CARS[0].compoundIndex = 2 CARS[0].isInPitlane = false avance(1) tour() fini(3, 0, 5, 1, 2) appui() avance(16)')
    vus = []
    def titre(): L.execute('hud()'); assert not L.eval('FINAL.err'), log(L); return [d[2] for d in L.eval('DRAW').values() if d[1] == 'T']
    t = titre(); assert 'CLASSEMENT' in t and '+5 s' in t and 'ABANDON' in t and 'POINTE' in t, t
    suivante = 'PALETTE = 1 avance(0.3) PALETTE = 0 avance(0.5)'
    L.execute(suivante); t = titre(); assert 'Régularité' not in t and 'Tour moyen' not in t and '2e sur 6' in t and 'T3' in t and 'STAND' in t and '1:30.100  (T1)' in t, t
    L.execute(suivante + ' avance(1)'); t = titre(); assert 'Départ' in t and any(d[1] == 'drawLine' for d in L.eval('DRAW').values()), t
    L.execute(suivante); t = titre(); assert any(x.startswith('1 arrêt, 3.0') for x in t) and 'S  2' in t and 'H  1' in t, t
    L.execute(suivante); t = titre(); assert 'MEILLEURS TOURS' in t and 'VITESSE DE POINTE' in t and 'PASSAGE AUX STANDS' in t, t
    L.execute(suivante); assert 'POINTE' in titre(), 'on revient a la premiere'
    L.execute('PALETTE = -1 avance(3) PALETTE = 0'); assert 'MEILLEURS TOURS' in titre() and L.eval('FERME') == 0, 'une page par appui'
    # la palette est aussi un bouton du volant : la garder ne quitte pas
    L.execute('PALETTE = 1 BTN[1] = true avance(5)'); assert L.eval('FERME') == 0
    L.execute('PALETTE = 0 BTN[1] = false avance(0.5) BTN[4] = true avance(0.9) BTN[4] = false avance(1)'); assert L.eval('FERME') == 1

@test
def souris():
    L = monde(); L.execute(FINI + 'appui() avance(16) hud()')
    x = [d for d in L.eval('DRAW').values() if d[1] == 'T' and d[2] == 'RECORDS'][0]
    L.execute('CLIC = vec2(%f, %f) hud() CLIC = nil avance(0.5) hud()' % (x[4] + 5, x[5] + 5)); assert dit(L, 'MEILLEURS TOURS')
    x = [d for d in L.eval('DRAW').values() if d[1] == 'T' and d[2] == 'FINIR LA COURSE'][0]
    L.execute('CLIC = vec2(%f, %f) hud() CLIC = nil avance(1)' % (x[4] + 5, x[5] + 5)); assert L.eval('FERME') == 1

@test
def bouton_montre():
    for avant, mot in (('', 'Entrée'), ('ROUE = 11', '12'), ("METHODE = 'KEYBOARD'", 'Entrée')):
        L = monde(avant); L.execute(FINI + 'avance(2) hud()'); assert dit(L, mot), (avant, [d[2] for d in L.eval('DRAW').values() if d[1] == 'T'])
    L = monde('ROUE = 11'); L.execute(FINI + 'avance(2) BTN[11] = true avance(1) BTN[11] = false'); assert L.eval('PRISES') == 1

@test
def le_jeu_se_fige_aux_resultats():
    for fige in ('', 'SIM.isPaused = true ', 'SIM.isSessionStarted = false '):
        L = monde(); L.execute(FINI + RES + fige + 'CARS[0].speedKmh = 0 avance(5)'); caches(L); assert dit(L, 'terminer') and L.eval('PRISES') == 0, fige
        L.execute('appui() avance(16)'); caches(L); assert L.eval('FINAL.on'), fige + log(L)
        L.execute('appui() avance(1)'); assert L.eval('FERME') == 1

@test
def musique_de_fin():
    faux = '''SON = {n = 0, v = 0, on = false} ui.MediaPlayer = function() SON.n = SON.n + 1 local x = {} function x:setSource(f) SON.f = f return x end function x:setAutoPlay(b) SON.on = b return x end
      function x:setLooping() return x end function x:setVolume(v) SON.v = v return x end function x:pause() SON.on = false return x end return x end '''
    L = monde(faux, "CUTSCENE = 1, FINAL = 1, MUSIQUE = 'D:/data/fin.mp3', MUSIQUE_VOL = 50")
    L.execute(FINI + RES + 'avance(30)'); assert L.eval('SON.n') == 0
    L.execute('appui() avance(8)'); assert L.eval('SON.n') == 1 and L.eval('SON.f') == 'D:/data/fin.mp3' and abs(L.eval('SON.v') - 0.5) < 0.01, log(L)
    L.execute('avance(25)'); assert L.eval('FINAL.on') and L.eval('SON.n') == 1, 'un seul lecteur, sans coupure'

@test
def abandon():
    L = monde(); L.execute('CARS[0].speedKmh = 0 fini(3, 5, 1, 2, 4) ' + RES + 'avance(4)'); caches(L); assert L.eval('FINAL.on'), log(L)
    L.execute('appui() avance(1)'); assert L.eval('FERME') == 1

@test
def echap_rend_le_menu():
    for avant in ('avance(2)', 'appui() avance(3)', 'appui() avance(25)'):
        L = monde(); L.execute(FINI + RES + avant); caches(L)
        L.execute('TOUCHE = 27 avance(0.1) TOUCHE = nil avance(3)')
        assert L.eval("hud('results')") is None and L.eval('FERME') == 0 and au_repos(L), (avant, log(L))
        L.execute('CARS[0].speedKmh = 0 appui() avance(20)'); assert L.eval("hud('results')") is None, 'le menu reste'

@test
def corrections_vues_en_jeu():
    # le jeu change de camera avec ses resultats : ta vue revient, puis tu la changes comme tu veux
    L = monde('SIM.cameraMode = 0'); L.execute(FINI + RES + 'SIM.cameraMode = 5 avance(0.1)'); assert L.eval('SIM.cameraMode') == 0, 'vue rendue'
    L.execute('avance(3) SIM.cameraMode = 2 avance(1)'); assert L.eval('SIM.cameraMode') == 2, 'vue choisie ensuite'
    # a ton stand, le menu d'arret du jeu prend la place du panneau
    L = monde(); L.execute('fini(0) avance(2)'); assert L.eval("STORE['gabyStrat.tableau']") == 1
    L.execute('garer(0) avance(0.1)'); assert L.eval("STORE['gabyStrat.tableau']") == 0
    L.execute('fini(3, 5, 1, 2, 4) ' + RES + 'avance(2)'); assert L.eval("STORE['gabyStrat.tableau']") == 1
    # tours annules : le temps reste lisible ; gomme nommee C4 : jamais une lettre seule
    L = monde("CARS[0].isLastLapValid = false ac.getTyresLongName = function() return 'Slick C4' end ac.getTyresName = function() return 'C4' end Gommes = require('gommes')")
    assert L.eval('BILAN.data().cars[1].tyres[1].n') == 'C4', L.eval('BILAN.data().cars[1].tyres[1].n')
    L.execute(FINI + RES + 'appui() avance(16) hud()'); assert dit(L, 'annulé'), log(L)

@test
def pilote_automatique_tranquille():
    L = monde('VITE = {} physics.setAITopSpeed = function(i, v) VITE[#VITE + 1] = v end physics.setAIThrottleLimit = function() end physics.setAICaution = function() end')
    L.execute(FINI + 'appui() avance(3)'); assert L.eval('AUTO') and L.eval('VITE[#VITE]') <= 150
    L.execute('avance(20)'); assert not L.eval('AUTO') and L.eval('VITE[#VITE]') > 1000, 'limites rendues'

@test
def jamais_bloque():
    L = monde('ac.shutdownAssettoCorsa = function() end'); L.execute(FINI + RES + 'appui() avance(16) appui() avance(12)')
    assert L.eval("hud('results')") is None and 'ne se ferme pas' in log(L), log(L)
    L = monde('FINAL.update = function() end'); L.execute(FINI + RES + 'appui() avance(200)'); assert L.eval("hud('results')") is None, 'scene en panne'
    L = monde('ac.grabCamera = nil'); L.execute(FINI + RES + 'appui() avance(16)'); assert L.eval("hud('results')") in (None, True), log(L)
    if L.eval("hud('results')"): L.execute('appui() avance(1)'); assert L.eval('FERME') == 1

@test
def le_menu_reste_quand_il_faut():
    for avant, conf in (('', 'CUTSCENE = 1, FINAL = 0'), ('SES.type = 1', None), ('SIM.sessionsCount = 2', None), ('SIM.isVRMode = true', None)):
        L = monde(avant, conf); L.execute(FINI + RES + 'appui() avance(60)'); assert L.eval("hud('results')") is None and L.eval('FERME') == 0 and L.eval('PRISES') == 0, (avant, conf, log(L))
    L = monde(); L.execute('avance(1)'); assert L.eval("hud('pause')") is None and L.eval("hud('menu')") is None
    # course recommencee : le bouton revient a la fin
    L = monde(); L.execute(FINI + 'appui() avance(3) SIM.isSessionStarted = false for i = 0, 5 do CARS[i].isRaceFinished = false end avance(1)'); assert au_repos(L), log(L)
    L.execute('SIM.isSessionStarted = true avance(10) ' + FINI + 'avance(2) hud()'); assert dit(L, 'terminer')

@test
def tient_a_l_ecran():
    for w, h, n, tours in ((1920, 1080, 6, 10), (3440, 1440, 20, 57), (1280, 720, 30, 12), (5120, 1440, 22, 78), (1600, 1200, 20, 66)):
        L = monde('W, H = %d, %d for i = 6, %d do CARS[i] = {} for k, v in pairs(CARS[5]) do CARS[i][k] = v end CARS[i].racePosition = i + 1 CARS[i].pitTransform = { position = vec3(14, 0, 500 + i * 7), look = vec3(0, 0, 1) } end SIM.carsCount = %d ' % (w, h, n - 1, n) + "STORE['gabyStrat.penAll'] = '2:5'")
        L.execute('for t = 1, %d do for i = 0, %d do CARS[i].lapCount = CARS[i].lapCount + 1 end avance(0.04) end for i = 0, %d do fini(i) end avance(2) hud()' % (tours, n - 1, n - 1))
        for p in range(6):
            if p: L.execute(('appui() avance(16)' if p == 1 else 'PALETTE = 1 avance(0.2) PALETTE = 0 avance(3)') + ' hud()')
            if p: assert L.eval('FINAL.on') and not L.eval('FINAL.err'), log(L)
            for x in (list(v.values()) for v in L.eval('DRAW').values()):
                if x[0] == 'T': assert x[3] >= 0 and x[4] >= 0 and x[3] + len(x[1]) * x[2] * 0.5 <= w + 1 and x[4] + x[2] <= h, (w, h, p, x[:5])
                elif x[0] == 'R': assert x[1] >= -60 and x[3] <= w + 1 and x[4] <= h + 1, (w, h, p, x[:5])

if __name__ == '__main__':
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
