-- Bonhomme debout : le modele de pilote du jeu (assis, mains sur le volant) mis debout et anime, pour le podium.
-- Gabriel Roger & Claude, 2026
--
-- Chaque os est tourne pour que l'os suivant parte dans la direction voulue. Tous les pilotes d'AC ont les memes noms d'os (les
-- animations de volant en dependent) ; si l'un manque, on prend le pilote d'origine du jeu.
-- Repere du modele : +z devant, +x sa gauche, +y en haut.
local M = {}
local BASE = 'content/driver/driver.kn5'
-- os, parent, os vise
local BONES = {
  { 'Center' }, { 'Hips', 'Center' }, { 'Cest', 'Hips' }, { 'Nek', 'Cest' }, { 'Head', 'Nek' },
  { 'Clave_L', 'Cest' }, { 'Arm_L', 'Clave_L', 'ForeArm_L' }, { 'ForeArm_L', 'Arm_L', 'ForeArm_END_L' }, { 'ForeArm_END_L', 'ForeArm_L' }, { 'HAND_L', 'ForeArm_END_L' },
  { 'Clave_R', 'Cest' }, { 'Arm_R', 'Clave_R', 'ForeArm_R' }, { 'ForeArm_R', 'Arm_R', 'ForeArm_END_R' }, { 'ForeArm_END_R', 'ForeArm_R' }, { 'HAND_R', 'ForeArm_END_R' },
  { 'Leg_L', 'Center', 'Shin_L' }, { 'Shin_L', 'Leg_L', 'Hill_L' }, { 'Hill_L', 'Shin_L', 'Foot_L' }, { 'Foot_L', 'Hill_L' },
  { 'Leg_R', 'Center', 'Shin_R' }, { 'Shin_R', 'Leg_R', 'Hill_R' }, { 'Hill_R', 'Shin_R', 'Foot_R' }, { 'Foot_R', 'Hill_R' },
}
local STAND = { Leg_L = { 0.1, -1, 0.02 }, Shin_L = { 0.03, -1, -0.05 }, Hill_L = { 0.25, -0.45, 1 }, Leg_R = { -0.1, -1, 0.02 }, Shin_R = { -0.03, -1, -0.05 }, Hill_R = { -0.25, -0.45, 1 } }
local SOLE = 0.081 -- m entre l'os du pied et le sol

-- matrice : 3 lignes d'axes et une de position, un point se multiplie a gauche (comme dans le jeu)
local function mul(a, b)
  local r = {}
  for i = 0, 3 do for j = 1, 3 do
    r[i * 3 + j] = a[i * 3 + 1] * b[j] + a[i * 3 + 2] * b[3 + j] + a[i * 3 + 3] * b[6 + j] + (i == 3 and b[9 + j] or 0)
  end end
  return r
end
local function inv(m) -- axes orthogonaux, echelle possible
  local r = {}
  for i = 0, 2 do
    local l = m[i * 3 + 1] ^ 2 + m[i * 3 + 2] ^ 2 + m[i * 3 + 3] ^ 2
    for j = 0, 2 do r[j * 3 + i + 1] = m[i * 3 + j + 1] / l end
  end
  for j = 1, 3 do r[9 + j] = -(m[10] * r[j] + m[11] * r[3 + j] + m[12] * r[6 + j]) end
  return r
end
local function unit(x, y, z) local l = math.sqrt(x * x + y * y + z * z); return x / l, y / l, z / l end
-- plus petite rotation qui amene la direction d sur t, autour de l'origine de m
local function aim(m, dx, dy, dz, t)
  dx, dy, dz = unit(dx, dy, dz)
  local tx, ty, tz = unit(t[1], t[2], t[3])
  local x, y, z = dy * tz - dz * ty, dz * tx - dx * tz, dx * ty - dy * tx
  local c = dx * tx + dy * ty + dz * tz
  if c < -0.999 then return m end
  local k, r = 1 / (1 + c), {}
  for i = 0, 2 do
    local a, b, d = m[i * 3 + 1], m[i * 3 + 2], m[i * 3 + 3]
    local s = (x * a + y * b + z * d) * k
    r[i * 3 + 1], r[i * 3 + 2], r[i * 3 + 3] = a * c + (y * d - z * b) + x * s, b * c + (z * a - x * d) + y * s, d * c + (x * b - y * a) + z * s
  end
  r[10], r[11], r[12] = m[10], m[11], m[12]
  return r
end
local function read(t) return { t.row1.x, t.row1.y, t.row1.z, t.row2.x, t.row2.y, t.row2.z, t.row3.x, t.row3.y, t.row3.z, t.row4.x, t.row4.y, t.row4.z } end
local function write(t, m)
  local n = 0
  for _, r in ipairs({ t.row1, t.row2, t.row3, t.row4 }) do r.x, r.y, r.z = m[n + 1], m[n + 2], m[n + 3]; n = n + 3 end
end

-- ---------- gestes : direction du haut et du bas des bras ----------
local function mix(a, b, k) return { a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k } end
local DOWN = { { 0.22, -1, 0.02 }, { 0.06, -1, 0.3 } }
local function arm(p, s, up, fore) p['Arm_' .. s] = s == 'L' and up or { -up[1], up[2], up[3] }; p['ForeArm_' .. s] = s == 'L' and fore or { -fore[1], fore[2], fore[3] } end
local function ease(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
M.gestes = {
  calme = function(p, t) for _, s in ipairs({ 'L', 'R' }) do arm(p, s, DOWN[1], DOWN[2]) end end,
  -- le trophee leve a deux mains, plusieurs fois
  trophee = function(p, t)
    local k = ease((t - 0.8) / 0.9) * (0.86 + 0.14 * math.sin(t * 3.2))
    for _, s in ipairs({ 'L', 'R' }) do arm(p, s, mix({ 0.22, -0.9, 0.5 }, { 0.42, 0.85, 0.4 }, k), mix({ -0.32, 0.25, 1 }, { -0.36, 1, 0.12 }, k)) end
  end,
  -- le poing leve
  poing = function(p, t)
    arm(p, 'L', DOWN[1], DOWN[2])
    local k = ease((t - 0.5) / 0.7)
    arm(p, 'R', mix(DOWN[1], { 0.5, 0.75, 0.25 }, k), mix(DOWN[2], { 0.05, 1, 0.15 + 0.25 * math.sin(t * 5) }, k))
  end,
  -- salut de la main
  salut = function(p, t)
    arm(p, 'R', DOWN[1], DOWN[2])
    local k = ease((t - 0.9) / 0.7)
    arm(p, 'L', mix(DOWN[1], { 0.8, 0.45, 0.25 }, k), mix(DOWN[2], { 0.15 + 0.35 * math.sin(t * 4.5), 1, 0.2 }, k))
  end,
}

local B = {}
B.__index = B
-- geste : nom dans M.gestes ; t : s depuis le debut de la scene
function B:pose(geste, t)
  local want = {}
  M.gestes[geste](want, t)
  local W = {}
  for _, b in ipairs(BONES) do
    local n, parent, child = b[1], b[2], b[3]
    local w = parent and mul(self.rest[n], W[parent]) or self.rest[n]
    local dir = child and (want[n] or STAND[n])
    if dir then
      local c = self.rest[child]
      w = aim(w, c[10] * w[1] + c[11] * w[4] + c[12] * w[7], c[10] * w[2] + c[11] * w[5] + c[12] * w[8], c[10] * w[3] + c[11] * w[6] + c[12] * w[9], dir)
    end
    if n == 'Head' then w = aim(w, 0, 1, 0, { 0.05 * math.sin(t * 1.3), 1, 0.06 + 0.05 * math.sin(t * 0.9) }) end
    W[n] = w
    if dir or n == 'Head' then write(self.raw[n], mul(w, inv(W[parent]))) end
  end
  self.hands = { W.HAND_L, W.HAND_R }
  self.feet = math.min(W.Foot_L[11], W.Foot_R[11]) - SOLE -- hauteur des semelles dans le modele
  return self
end
-- milieu des deux mains, dans le repere du modele
function B:grip()
  local l, r = self.hands[1], self.hands[2]
  return (l[10] + r[10]) / 2, (l[11] + r[11]) / 2, (l[12] + r[12]) / 2
end

local function rig(node)
  local o = setmetatable({ node = node, raw = {}, rest = {} }, B)
  for _, b in ipairs(BONES) do
    local n = node:findNodes('DRIVER:RIG_' .. b[1])
    if not n or n:size() ~= 1 then return nil end
    o.raw[b[1]] = n:getTransformationRaw()
    if not o.raw[b[1]] then return nil end
    o.rest[b[1]] = read(o.raw[b[1]])
  end
  o:pose('calme', 0)
  local tall = -o.feet + o.rest.Center[11]
  if not (tall > 0.5 and tall < 2.5) then return nil end
  return o
end
local function model(car)
  local ok, n = pcall(function() return ac.INIConfig.carData(car, 'driver3d.ini'):get('MODEL', 'NAME', '') end)
  local f = ok and tostring(n or '') ~= '' and 'content/driver/' .. n .. '.kn5' or nil
  return f and io.fileExists(ac.getFolder(ac.FolderID.Root) .. '/' .. f) and f or nil
end
-- pilote de la voiture `car`, debout, sous le noeud `parent` ; nil si rien ne marche
function M.new(parent, car, name)
  local own = model(car)
  for _, f in ipairs(own and own ~= BASE and { own, BASE } or { BASE }) do
    local holder = parent:createNode(name, false)
    local ok, r = pcall(function()
      local k = holder:loadKN5(f)
      local o = k and rig(holder)
      if not o then return nil end
      pcall(function() holder:findAny('?HANS?'):setVisible(false) end) -- la protection du cou reste dans la voiture
      -- casque et combinaison : les memes matieres que le pilote assis dans sa voiture
      if f == own then pcall(function()
        local seat = ac.findNodes('carRoot:' .. car)
        holder:findMeshes('?'):setMaterialsFrom(seat:findMeshes('driverPiece:yes'))
        holder:findSkinnedMeshes('?'):setMaterialsFrom(seat:findSkinnedMeshes('driverPiece:yes'))
      end) end
      return o
    end)
    if ok and r then r.holder, r.file = holder, f; return r end
    pcall(function() holder:dispose() end)
  end
end
return M
