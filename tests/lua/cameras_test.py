# Cameras par type de voiture : les deux scripts du jeu avec un faux Assetto Corsa. python3 tests/lua/cameras_test.py (pip install lupa)
import os, tempfile
import lupa.luajit21 as lupa

ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'app', 'extras', 'cameras')
FAUX = r'''
local V = {} V.__index = V
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, V) end
V.__add = function(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
V.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
V.__mul = function(a, b) if type(a) == 'number' then a, b = b, a end return vec3(a.x * b, a.y * b, a.z * b) end
V.__unm = function(a) return a * -1 end
function V:clone() return vec3(self.x, self.y, self.z) end
function V:set(o) self.x, self.y, self.z = o.x, o.y, o.z return self end
function V:normalize() local l = math.sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) return self:set(l == 0 and self or self * (1 / l)) end
function math.clamp(v, a, b) return math.max(a, math.min(b, v)) end
function math.saturateN(v) return math.clamp(v, 0, 1) end
function math.lerp(a, b, t) return a * (1 - t) + b * t end
function math.dot(a, b) return a.x * b.x + a.y * b.y + a.z * b.z end
function math.applyLag(v, t, lag, dt) return v + (t - v) * (1 - lag) end
local T = { transformPoint = function(_, p) return p:clone() end, transformVector = function(_, p) return p:clone() end }
-- toit : bosse a 1,1 m au-dessus du pilote ; strict : lire un champ inconnu de CSP est une erreur, comme dans le jeu
VOITURE = setmetatable({ index = 0, driverEyesPosition = vec3(0, 0.8, 0), bodyTransform = T, speedMs = 0, up = vec3(0, 1, 0), look = vec3(0, 0, 1), velocity = vec3(), localVelocity = vec3(),
  acceleration = vec3(), aabbSize = vec3(2, 1.1, 5), aabbCenter = vec3(), carCamerasCount = 2 }, { __index = function(_, k) error('champ inconnu ' .. k) end })
-- cameras F6 : regard range a l'envers, comme dans CSP
local function f6(x) return { transform = { position = vec3(x, 1, 1), look = vec3(0, 0, -1), up = vec3(0, 1, 0), side = vec3(1, 0, 0) }, fov = 42, exposure = 20, externalSound = true } end
F6 = { [0] = f6(0.3), f6(-0.3) }
-- vues demandees par l'appli : le jeu les applique a l'image suivante ; REFUS : il ne les applique jamais
DEMANDE, REFUS, BASCULES = {}, false, 0
SIM = { isInMainMenu = false, focusedCar = 0, cameraMode = 2, carCameraIndex = 0, driveableCameraMode = 2, isPaused = false, isOnlineRace = false, isVRMode = false }
PRISES, LIBEREES, TEXTES, CAM, TAGS = 0, 0, {}, nil, {}
script = {}
ac = { FolderID = { ACAppsLua = 1 }, CameraMode = { Cockpit = 0, Car = 1, Drivable = 2 }, DrivableCamera = { Bonnet = 2, Bumper = 3 }, Camera = {}, getSim = function() return SIM end, getCar = function() return VOITURE end,
  getFolder = function() return DOSSIER end, getTrackID = function() return 'spa' end, getCarID = function() return 'auto_x' end, getCarTags = function() return TAGS end, log = function(t) if not JOURNAL then error(t) end JOURNAL = t end,
  onRelease = function() end, load = function() return SCENE end, storage = function(t) return t end, findNodes = function() return { raycast = function(_, r) local h = r.z > 0.4 and 0.9 or 1.1 return 3 - h end } end,
  grabCamera = function() error('prise de camera interdite') end, accessCarCamera = function(i) return F6[i] end,
  setCurrentCamera = function(m) DEMANDE.cameraMode = m end, setCurrentCarCamera = function(i) DEMANDE.carCameraIndex = i end, setCurrentDrivableCamera = function(m) DEMANDE.driveableCameraMode = m end,
  looksLeft = function() return GAUCHE end, looksRight = function() return DROITE end, looksBehind = function() return ARRIERE end, getJoystickLook = function() return nil end }
render = { createRay = function(p) return p end }
function vec2(x, y) return { x = x, y = y } end function rgbm(r, g, b, m) return m end
ui = { onExclusiveHUD = function(f) HUD = f end, windowSize = function() return vec2(1920, 1080) end, deltaTime = function() return 0.016 end,
  drawImage = function(_, a, b, m) IMAGE = { a = a, b = b, m = m } end, text = function(t) TEXTES[#TEXTES + 1] = t end, checkbox = function() end, setNextItemWidth = function() end, slider = function(_, v) return v end, button = function() end }
function images(n, i) for _ = 1, n do
  script.update(0.016, i)
  if DEMANDE.cameraMode and not REFUS and DEMANDE.cameraMode ~= SIM.cameraMode then BASCULES = BASCULES + 1 end
  if not REFUS then for k, v in pairs(DEMANDE) do SIM[k] = v end end
  DEMANDE = {}
end end
'''
def jeu(fichier, avant='', **g):
    L = lupa.LuaRuntime()
    for k, v in g.items(): L.globals()[k] = v
    L.execute(FAUX + avant)
    L.execute(open(os.path.join(ICI, *fichier.split('/')), encoding='utf8').read())
    return L

def tv(partie, cam, avant=''):
    d = tempfile.mkdtemp()
    for nom, txt in (('Gaby_Strategie_IA/f1e_partie.ini', partie), ('AC_Paddock_Cameras/partie.ini', cam)):
        os.makedirs(os.path.join(d, os.path.dirname(nom)), exist_ok=True)
        if txt: open(os.path.join(d, nom), 'w', newline='').write(txt)
    return jeu('AC_Paddock_Cameras/AC_Paddock_Cameras.lua', avant, DOSSIER=d)

import time
S = str(int(time.time()))
P = 'TRACK=spa\r\nCAR=auto_x\r\nONLINE=0\r\nSTAMP=' + S + '\r\n'
C = lambda t='gt', s=S, o='TV=1\r\nCASQUE=0': o + '\r\nTYPE=' + t + '\r\nSTAMP=' + s + '\r\n'

L = tv(P, C()); L.execute('images(300) windowMain(0)'); g = L.globals(); cam = g.F6[0]
assert g.SIM.cameraMode == 1 and g.BASCULES == 1, g.BASCULES  # une seule bascule : pas de va-et-vient entre les vues
assert abs(cam.transform.position.y - 1.23) < 1e-6, cam.transform.position.y  # toit 1,10 + 13 cm
assert cam.transform.look.z < -0.9 and cam.transform.look.y > 0 and cam.fov == 54 and cam.externalSound is False  # vers l'avant et le bas, son embarque
assert cam.transform.side.x == 1 and cam.transform.up.y > 0.9 and cam.transform.up.z > 0
def origine(c, x): return (c.transform.position.x, c.transform.position.y, c.transform.look.z, c.transform.up.y, c.fov, c.externalSound) == (x, 1, -1, 1, 42, True)
assert origine(g.F6[1], -0.3)  # l'autre camera du jeu n'est pas touchee
# bouton de vue : la camera du jeu est remise, et on n'est jamais ramene de force dans TV Pod
L.execute('SIM.cameraMode = 0 images(50)'); assert g.SIM.cameraMode == 0 and origine(g.F6[0], 0.3)
L.execute('SIM.cameraMode = 2 SIM.driveableCameraMode = 0 images(50)'); assert g.SIM.driveableCameraMode == 0 and g.BASCULES == 1
L.execute('SIM.driveableCameraMode = 2 images(50)'); assert g.SIM.cameraMode == 1 and g.BASCULES == 2
L.execute('SIM.cameraMode = 2 images(50)'); assert (g.SIM.cameraMode, g.SIM.driveableCameraMode) == (2, 3)  # le jeu revient sur la vue capot : vue suivante
L.execute('SIM.driveableCameraMode = 2 images(50) SIM.carCameraIndex = 1 images(50)'); assert g.SIM.carCameraIndex == 1 and origine(g.F6[0], 0.3)  # F6
L.execute('SIM.cameraMode = 2 SIM.driveableCameraMode = 2 images(50) SIM.isInMainMenu = true images(5)'); assert origine(g.F6[0], 0.3)
# scene d'arrivee (arrivee.lua) : l'appli attend sans rien changer, puis la vue TV Pod reprend
L = tv(P, C()); L.execute('images(50) SCENE = 1 SIM.cameraMode = 6 images(50) SIM.cameraMode = 1 images(1) SCENE = 2 images(50)'); g = L.globals()
assert g.SIM.cameraMode == 1 and g.BASCULES == 1 and g.F6[0].fov == 54
# un autre programme se bat pour la vue, le jeu refuse, ou la voiture n'a pas de camera : l'appli s'arrete seule et le dit
L = tv(P, C(), 'JOURNAL = ""'); L.execute('for _ = 1, 100 do SIM.cameraMode, SIM.driveableCameraMode = 2, 2 images(5) end windowMain(0)'); g = L.globals()
assert g.BASCULES <= 5 and 'trop de changements' in g.JOURNAL and 'arretee' in g.TEXTES[1] and origine(g.F6[0], 0.3)
L = tv(P, C(), 'JOURNAL = "" REFUS = true'); L.execute('images(100)'); assert 'refuse' in L.globals().JOURNAL and origine(L.globals().F6[0], 0.3)
L = tv(P, C(), 'JOURNAL = ""'); L.execute('VOITURE.carCamerasCount = 0 images(50)'); assert 'pas de camera' in L.globals().JOURNAL and L.globals().SIM.cameraMode == 2
fov = lambda t, tags='{}': (lambda L: (L.execute('TAGS = ' + tags + ' VOITURE.carCamerasCount = 1 images(5)'), -L.globals().F6[0].transform.look.y)[1])(tv(P, C(t)))
assert fov('formule') < fov('proto') < fov('route')
assert fov('', "{ '#F1' }") == fov('formule') and fov('', "{ 'LMP2' }") == fov('proto') and fov('') == fov('route')  # sans type : etiquettes, sans planter
# Content Manager, autre circuit, vieux fichier, en ligne : en veille
for p, c in ((None, C()), (P, None), (P.replace('spa', 'monza'), C()), (P.replace('auto_x', 'autre'), C()), (P, C(s='123')), (P.replace(S, '123'), C(s='123')), (P.replace('ONLINE=0', 'ONLINE=1'), C())):
    L = tv(p, c); L.execute('images(10) windowMain(0)')
    assert L.globals().BASCULES == 0 and 'veille' in L.globals().TEXTES[1]
L = tv(P.replace('TRACK=spa\r\nCAR=auto_x\r\nONLINE=0', 'TRACK=\r\nCAR=\r\nONLINE=1'), C(), 'SIM.isOnlineRace = true'); L.execute('images(10)')
assert L.globals().BASCULES == 1  # multijoueur rejoint depuis le launcher

# visiere : en vue interieure seulement, couvre toujours l'ecran, sans toucher aux vues ni aux autres elements de l'interface
def hud(avant, partie=P, o='TV=0\r\nCASQUE=1', mode='game'):
    L = tv(partie, C(o=o)); L.execute('SIM.cameraMode = 0 ' + avant + ' for _ = 1, 100 do RETOUR = HUD("' + mode + '") end images(20) windowMain(0)')
    assert L.globals().RETOUR is None; return L.globals()
for g in ('', 'VOITURE.acceleration = vec3(9, 0, -9)', 'VOITURE.acceleration = vec3(-9, 0, 9)'):
    i = hud(g).IMAGE; assert i.a.x < 0 and i.a.y < 0 and i.b.x > 1920 and i.b.y > 1080 and i.m == 1, g
assert hud('', mode='replay').IMAGE and not hud('', mode='menu').IMAGE and not hud('', o='TV=1\r\nCASQUE=0').IMAGE
for g in ('SIM.cameraMode = 2', 'SIM.focusedCar = 1', 'SIM.isInMainMenu = true', 'SIM.isVRMode = true'): assert not hud(g).IMAGE, g
assert not hud('', partie=None).IMAGE and hud('SIM.cameraMode = 2').BASCULES == 0  # hors du launcher ; TV Pod non demandee : vue capot normale

# poursuite : derriere la voiture, meme sens de regard que la camera « base » de CSP
def poursuite(etat, i=1):
    L = jeu('ac-paddock/camera.lua'); L.execute('car = VOITURE ' + etat + ' images(400, %d)' % i); return L.globals().ac.Camera
c = poursuite(''); assert c.position.z < -4 and c.position.y > 1.1 and c.direction.z > 0.9
assert poursuite('', 2).position.z < c.position.z
assert abs(poursuite('VOITURE.aabbSize = vec3(2, 1, 3.5)').position.z) < abs(c.position.z)
# base : droite = cross(dir, up) = -x ici ; position = voiture + droite * sin(0,5 pi)
assert poursuite('GAUCHE = true').position.x < -4 and poursuite('DROITE = true').position.x > 4
assert poursuite('ARRIERE = true').position.z > 4
print('ok')
