# Seance de photos dans le jeu, avec un faux Assetto Corsa : cadrage, ordre des images, voitures cachees. python3 tests/lua/seance_test.py (pip install lupa)
import json, os
import lupa.luajit21 as lupa
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'app', 'assets', 'F1E_Rendu', 'seance.lua')
FAUX = r'''
local V = {} V.__index = V
function vec3(x, y, z) return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, V) end
function vec2(x, y) return { x = x, y = y } end
function rgb(r, g, b) return { r = r, g = g, b = b } end
function rgbm(r, g, b, m) return { r = r or 0, g = g or 0, b = b or 0, mult = m or 0 } end
V.__add = function(a, b) return vec3(a.x + b.x, a.y + b.y, a.z + b.z) end
V.__sub = function(a, b) return vec3(a.x - b.x, a.y - b.y, a.z - b.z) end
V.__mul = function(a, b) if type(a) == 'number' then a, b = b, a end return vec3(a.x * b, a.y * b, a.z * b) end
function V:clone() return vec3(self.x, self.y, self.z) end
function V:set(x, y, z) if type(x) == 'table' then x, y, z = x.x, x.y, x.z end self.x, self.y, self.z = x, y, z return self end
function V:dot(o) return self.x * o.x + self.y * o.y + self.z * o.z end
function V:cross(o) return self:set(self.y * o.z - self.z * o.y, self.z * o.x - self.x * o.z, self.x * o.y - self.y * o.x) end
function V:length() return math.sqrt(self:dot(self)) end
function V:normalize() local l = self:length() return self:set(self.x / l, self.y / l, self.z / l) end
function math.clamp(v, a, b) return math.max(a, math.min(b, v)) end
T, DESSINS, PHOTOS, VISIBLE, FICHIERS, FERME, SKINS = 0, {}, {}, {}, {}, false, {}
os.preciseClock = function() return T end
io = { load = function() return JOB end, save = function(f, t) FICHIERS[f] = t end }
__dirname = '.'
JSON = { parse = function(x) return x end, stringify = function(x) return x end }
function setTimeout(f) f() end
VOITURES = {}
for i, s in ipairs({ { 1.6, 1.4, 3.5 }, { 2, 1, 5.6 }, { 1.7, 1.45, 3.7 }, { 2.5, 3.6, 9 } }) do -- F1, citadine, camion
  local z = i * 12
  local w = {}
  for k = 0, 3 do w[k] = { contactPoint = vec3((k % 2 == 0 and -1 or 1) * s[1] * 0.45, 0, z + (k < 2 and 1 or -1) * s[3] * 0.3) } end
  VOITURES[i - 1] = { position = vec3(0, 0.3, z), look = vec3(0, 0, 1), side = vec3(1, 0, 0), up = vec3(0, 1, 0), aabbSize = vec3(s[1], s[2], s[3]), wheels = w }
end
local noeud = function(s) return setmetatable({ s = s }, { __index = { setVisible = function(n, v) local i = n.s:match('^carRoot:(%d)$') if i then VISIBLE[tonumber(i)] = v end return n end,
  findMeshes = function(n) return n end, createNode = function(n) return n end, loadKN5 = function() end, setPosition = function() end, setMaterialProperty = function() end, setShadows = function() OMBRES = false end, applySkin = function(n, d) SKINS[#SKINS + 1] = d end, resetSkin = function(n) return n end } }) end
CAM = { transform = { position = vec3(), look = vec3(), up = vec3() }, exposureOriginal = 30, dispose = function() CAM.rendue = true end }
physics = { allowed = function() return true end, setAITyres = function() end, setAIThrottleLimit = function(i, v) FREIN = (FREIN or 0) + 1 end }
render = { BlendMode = {}, CullMode = {}, setBlendMode = function() end, setCullMode = function() end, quad = function(a, b, c, d, col) DESSINS[#DESSINS + 1] = col.r end }
ac = { FolderID = {}, ImageFormat = { PNG = 2 }, ScreenshotFormat = { JPG = 2, PNG = 1 }, LightType = {}, getCarID = function(i) return ({ [0] = 'joueur', 'f1', 'mini', 'camion' })[i] end, log = function(t) JOURNAL = t end,
  getCar = function(i) return VOITURES[i] end, getSim = function() return { carsCount = 4, windowWidth = 1920, windowHeight = 1080 } end, findNodes = noeud, findMeshes = noeud, getFolder = function() return 'cars' end,
  setAppsHidden = function() end, grabCamera = function() return CAM end, shutdownAssettoCorsa = function() FERME = true end,
  makeScreenshot = function(f, o, cb)
    DESSINS = {}; M.dessiner()
    local seules = 0 for _, v in pairs(VISIBLE) do if v then seules = seules + 1 end end
    PHOTOS[#PHOTOS + 1] = { f = f, y = CAM.transform.position.y, gris = DESSINS[1], quads = #DESSINS, n = o.iterations, visibles = seules }
    T = T + 0.15; cb(nil)
  end,
  -- image detouree : la boite de la voiture, projetee point par point
  GeometryShot = function(n, taille) local i = tonumber(n.s:match('%d+')) return { setClearColor = function() end, setOpaqueAlphaFix = function() end, dispose = function() end, save = function(s, f) PLEINS = (PLEINS or 0) + 1 end,
    update = function(s, p, f, _, fov) s.p, s.fwd, s.fov = p, f, fov end,
    accessData = function(s, cb)
      local c, r = VOITURES[i], s.fwd:clone():cross(vec3(0, 1, 0)):normalize()
      local u = r:clone():cross(s.fwd):normalize()
      local x0, x1, y0, y1 = 9, -9, 9, -9
      for a = -1, 1, 2 do for b = 0, 1 do for d = -1, 1, 2 do
        local q = vec3(c.position.x + a * c.aabbSize.x / 2, b * c.aabbSize.y, c.position.z + d * c.aabbSize.z / 2) - s.p
        local k = 2 * q:dot(s.fwd) * math.tan(math.rad(s.fov / 2))
        local x, y = 0.5 + q:dot(r) / (k * taille.x / taille.y), 0.5 - q:dot(u) / k
        x0, x1, y0, y1 = math.min(x0, x), math.max(x1, x), math.min(y0, y), math.max(y1, y)
      end end end
      BOITE = { x0, x1, y0, y1 }
      cb(nil, { dispose = function() end, colorTo = function(_, o, x, y) x, y = (x + 0.5) / taille.x, (y + 0.5) / taille.y o.mult = (x >= x0 and x <= x1 and y >= y0 and y <= y1) and 1 or 0 end })
    end } end }
'''
L = lupa.LuaRuntime(unpack_returned_tuples=True)
L.execute(FAUX)
def table(v):
    if isinstance(v, dict): return L.table_from({k: table(x) for k, x in v.items()})
    if isinstance(v, list): return L.table_from([table(x) for x in v])
    return v
L.globals().JOB = table({'expire': 9e12, 'dossier': 'D', 'joueur': 'joueur', 'studio': 's.kn5', 'voitures': [
    {'car': 'f1', 'livrees': [{'skin': 'a', 'dossier': 'D/0'}, {'skin': 'b', 'dossier': 'D/1'}]},
    {'car': 'mini', 'livrees': [{'skin': 'a', 'dossier': 'D/2'}]},
    {'car': 'camion', 'livrees': [{'skin': 'a', 'dossier': 'D/3'}]}]})
L.globals().M = L.execute(open(ICI, encoding='utf8').read())
g = L.globals()
assert g.M.lire() is not None
boites = []
for _ in range(4000):
    g.T += 0.01
    n = len(g.PHOTOS)
    g.M.update(0.01)
    if len(g.PHOTOS) > n and len(g.PHOTOS) % 3 == 1: boites.append([round(v, 3) for v in g.BOITE.values()])
    if g.FERME: break
assert g.FERME and g.CAM.rendue, g.JOURNAL
assert g.JOURNAL is None, g.JOURNAL
P = [dict(p.items()) for p in g.PHOTOS.values()]
assert [p['f'][-5:] for p in P] == ['n.png', 'g.jpg', 'm.jpg'] * 4, P
for n, gr, m in zip(P[::3], P[1::3], P[2::3]):
    assert n['gris'] == 0 and abs(gr['gris'] - 0.6) < 1e-6 and m['gris'] == 0
    assert n['quads'] == 2 and m['quads'] == 1 and n['y'] > 0 > m['y'] and n['y'] == gr['y'] and n['n'] >= 16
    assert n['visibles'] == 1
for b in boites: # meme place dans l'image pour toutes les tailles
    assert abs(b[3] - min(0.81, 0.52 + (b[3] - b[2]) / 2)) < 0.02 and abs((b[0] + b[1]) / 2 - 0.5) < 0.02, b
    assert abs(max((b[1] - b[0]) / 0.80, (b[3] - b[2]) / 0.58) - 1) < 0.03, b
assert list(g.SKINS.values()) == ['cars/f1/skins/a', 'cars/f1/skins/b', 'cars/mini/skins/a', 'cars/camion/skins/a'] and g.FREIN > 0 and g.PLEINS == 3 and g.OMBRES is False
assert g.FICHIERS['D/seance.json'].etat == 'fini' and g.FICHIERS['D/seance.json'].livrees == 4
print('seance_test : ok', boites, 'duree simulee', round(g.T, 1))
