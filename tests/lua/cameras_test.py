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
  acceleration = vec3(), aabbSize = vec3(2, 1.1, 5), aabbCenter = vec3(), carCamerasCount = 0 }, { __index = function(_, k) error('champ inconnu ' .. k) end })
SIM = { isInMainMenu = false, focusedCar = 0, cameraMode = 1, driveableCameraMode = 2, isPaused = false, isOnlineRace = false }
PRISES, LIBEREES, TEXTES, CAM, TAGS = 0, 0, {}, nil, {}
script = {}
ac = { FolderID = { ACAppsLua = 1 }, CameraMode = { Drivable = 1 }, DrivableCamera = { Bonnet = 2 }, Camera = {}, getSim = function() return SIM end, getCar = function() return VOITURE end,
  getFolder = function() return DOSSIER end, getTrackID = function() return 'spa' end, getCarID = function() return 'auto_x' end, getCarTags = function() return TAGS end, log = function(t) error(t) end,
  onRelease = function() end, storage = function(t) return t end, findNodes = function() return { raycast = function(_, r) local h = r.z > 0.4 and 0.9 or 1.1 return 3 - h end } end,
  grabCamera = function() PRISES = PRISES + 1 CAM = { transform = { position = vec3(), look = vec3(), up = vec3() }, exposureOriginal = 1, dispose = function() LIBEREES = LIBEREES + 1 end } return CAM end,
  looksLeft = function() return GAUCHE end, looksRight = function() return DROITE end, looksBehind = function() return ARRIERE end, getJoystickLook = function() return nil end }
render = { createRay = function(p) return p end }
ui = { text = function(t) TEXTES[#TEXTES + 1] = t end, checkbox = function() end, setNextItemWidth = function() end, slider = function(_, v) return v end, button = function() end }
function images(n, i) for _ = 1, n do script.update(0.016, i) end end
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
C = lambda t='gt', s=S: 'TV=1\r\nTYPE=' + t + '\r\nSTAMP=' + s + '\r\n'

L = tv(P, C()); L.execute('images(10) windowMain(0)'); g = L.globals()
assert g.PRISES == 1 and abs(g.CAM.transform.position.y - 1.23) < 1e-6, g.CAM.transform.position.y  # toit 1,10 + 13 cm
assert g.CAM.transform.look.z > 0.9 and g.CAM.transform.look.y < 0 and g.CAM.fov == 54 and g.CAM.ownShare < 1
L.execute('SIM.driveableCameraMode = 0 images(1)'); assert g.LIBEREES == 1  # autre vue : camera rendue
L.execute('SIM.driveableCameraMode = 2 images(5)'); assert g.PRISES == 2
fov = lambda t, tags='{}': (lambda L: (L.execute('TAGS = ' + tags + ' images(5)'), L.globals().CAM.transform.look.y)[1])(tv(P, C(t)))
assert fov('formule') < fov('proto') < fov('route')
assert fov('', "{ '#F1' }") == fov('formule') and fov('', "{ 'LMP2' }") == fov('proto') and fov('') == fov('route')  # sans type : etiquettes, sans planter
# Content Manager, autre circuit, vieux fichier, en ligne : en veille
for p, c in ((None, C()), (P, None), (P.replace('spa', 'monza'), C()), (P.replace('auto_x', 'autre'), C()), (P, C(s='123')), (P.replace(S, '123'), C(s='123')), (P.replace('ONLINE=0', 'ONLINE=1'), C())):
    L = tv(p, c); L.execute('images(10) windowMain(0)')
    assert L.globals().PRISES == 0 and 'veille' in L.globals().TEXTES[1]
L = tv(P.replace('TRACK=spa\r\nCAR=auto_x\r\nONLINE=0', 'TRACK=\r\nCAR=\r\nONLINE=1'), C(), 'SIM.isOnlineRace = true'); L.execute('images(10)')
assert L.globals().PRISES == 1  # multijoueur rejoint depuis le launcher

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
