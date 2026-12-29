-- Mise en grille, a la fin du tour de formation (formation.lua) : adversaires transparents et sans contact pres de la ligne, cadre de la case
-- au sol, radar de placement avec une note et des bips de plus en plus serres. Rien ici ne decide de la course.
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local C = { show = 160, beep = 45, apart = 7, alpha = 0.55, wide = 0.35, long = 0.4, wall = 0.7, post = 2.4, mark = 3.4 }
M.config = C
local UP, DOWN = vec3(0, 1, 0), vec3(0, -1, 0)
local ghosts, box, player = {}, nil, nil
local function clamp(v, a, b) return math.max(a, math.min(b, v)) end

-- ---------- adversaires transparents ----------
-- la vraie voiture est cachee et sa silhouette dessinee a la place : rien n'est change dans ses materiaux
local function show(g, v) pcall(function() g.node = g.node or ac.findNodes('carRoot:' .. g.i); g.node:setVisible(v, false) end) end
function M.ghost(i)
  if ghosts[i] then return end
  local ok = pcall(physics.disableCarCollisions, i, true)
  if not ok then return end
  local g = { i = i }
  ghosts[i] = g
  if M.drawn then show(g, false) end
end
-- force : tout de suite ; sinon une voiture ne redevient solide qu'une fois degagee du joueur
function M.solid(force)
  for i, g in pairs(ghosts) do
    local c, me = ac.getCar(i), ac.getCar(0)
    if force or not c or not me or (c.position - me.position):length() > C.apart then
      pcall(physics.disableCarCollisions, i, false)
      show(g, true)
      ghosts[i] = nil
    end
  end
end
function M.any() return next(ghosts) ~= nil end

-- ---------- la case ----------
local function ground(p)
  local ok, h = pcall(physics.raycastTrack, vec3(p.x, p.y + 1.5, p.z), DOWN, 5)
  return vec3(p.x, (ok and h and h >= 0 and p.y + 1.5 - h or p.y) + 0.04, p.z)
end
-- slot : { pos, look } de la voiture du joueur avant le depart
function M.open(slot)
  if box or not slot.look then return end
  local c = ac.getCar(0)
  local l = math.max(0.01, math.sqrt(slot.look.x ^ 2 + slot.look.z ^ 2))
  local f = vec3(slot.look.x / l, 0, slot.look.z / l)
  local left = vec3(f.z, 0, -f.x)   -- repere du jeu : +z devant, +x a gauche
  local size = c.aabbSize or vec3(2, 1, 5)
  local mid = c.aabbCenter and c.aabbCenter.z or 0
  local a, b = size.x / 2 + C.wide, size.z / 2 + C.long
  box = { pos = slot.pos, f = f, left = left, a = a, b = b, mid = mid, half = vec2(size.x / 2, size.z / 2), wait = 0 }
  local function at(x, z) return ground(vec3(slot.pos.x + left.x * x + f.x * (z + mid), slot.pos.y, slot.pos.z + left.z * x + f.z * (z + mid))) end
  box.p = { at(a, b), at(-a, b), at(-a, -b), at(a, -b) }   -- avant gauche, avant droit, arriere droit, arriere gauche
  return box
end
function M.close() box = nil; M.done = nil end
-- ecart : along > 0 = il reste a avancer, side > 0 = trop a gauche, angle en degres
function M.measure()
  if not box then return end
  local c = ac.getCar(0)
  local d = c.position - box.pos
  local look = c.look or box.f
  local r = { along = -(d.x * box.f.x + d.z * box.f.z), side = d.x * box.left.x + d.z * box.left.z }
  r.angle = math.deg(math.atan2(look.x * box.left.x + look.z * box.left.z, look.x * box.f.x + look.z * box.f.z))
  r.note = math.floor(clamp(100 - 22 * math.max(0, math.abs(r.along) - 0.2) - 40 * math.max(0, math.abs(r.side) - 0.15) - 2 * math.max(0, math.abs(r.angle) - 1.5), 0, 100) + 0.5)
  return r
end
local function word(n) return n >= 90 and 'PARFAIT' or n >= 70 and 'BIEN PLACÉ' or n >= 40 and 'PAS MAL' or 'À CÔTÉ' end
M.word = word
local function advice(r)
  if r.along < -0.6 then return string.format('Trop loin de %.1f m', -r.along) end
  if math.abs(r.side) > 0.35 and r.along < 40 then return r.side > 0 and 'Un peu plus à droite' or 'Un peu plus à gauche' end
  if r.along > 0.6 then return string.format(r.along > 10 and 'Encore %.0f m' or 'Encore %.1f m', r.along) end
  return 'Arrête-toi là'
end
M.advice = advice
local function color(n) return n >= 90 and rgbm(0.1, 0.9, 0.3, 1) or n >= 50 and rgbm(1, 0.75, 0.1, 1) or rgbm(1, 0.25, 0.15, 1) end

-- ---------- bips : plus la case est proche, plus ils se resserrent ----------
local function beep()
  if player == false then return end
  local ok, err = pcall(function()
    if not player then player = ui.MediaPlayer(); player:setSource(ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/bip.wav'):setAutoPlay(false):setLooping(false):setVolume(0.5) end
    player:setCurrentTime(0):play()
  end)
  if ok ~= M.heard then M.heard = ok; ac.log('[F1E grille] bip : ' .. (ok and 'joue' or tostring(err))) end
  if not ok then player = false end
end
function M.update(dt, placed)
  if not box then return end
  local r = M.measure()
  M.now = r
  if placed then M.done = M.done or r return end
  if r.along > C.beep or r.along < -3 then box.wait = 0 return end
  box.wait = box.wait - dt
  if box.wait <= 0 then box.wait = clamp(math.abs(r.along) / 25, 0.12, 1.2); beep() end
end

-- ---------- dessin dans le monde ----------
-- le blanc de reference seul est presque noir au soleil (vu en jeu, midi : x10 est net) : on suit la lumiere du moment, entre x4 (nuit) et x14
local GLOW = [[
  float glow(float low, float high) {
    float sun = dot(gAmbientColor + gLightColor, float3(0.3, 0.6, 0.1));
    return gWhiteRefPoint * clamp(sun / max(gWhiteRefPoint, 0.0001), low, high);
  }
]]
local shape = { async = true, cacheKey = 11, values = { gAlpha = C.alpha }, shader = GLOW .. [[
  float4 main(PS_IN pin) {
    float edge = 1 - abs(dot(normalize(pin.NormalW), normalize(pin.PosC)));
    float3 col = lerp(float3(0.35, 0.45, 0.6), float3(0.8, 0.95, 1), edge * edge) * (0.55 + 0.25 * normalize(pin.NormalW).y);
    return float4(col * glow(4, 10), gAlpha * (0.45 + 0.9 * edge) * pin.FogAlphaMultiplier());
  }
]] }
local quad = { async = true, cacheKey = 12, p1 = vec3(), p2 = vec3(), p3 = vec3(), p4 = vec3(), values = { gColor = rgbm(1, 1, 1, 1), gSize = vec2(1, 1), gWall = 0 }, shader = GLOW .. [[
  float4 main(PS_IN pin) {
    float2 m = min(pin.Tex, 1 - pin.Tex) * gSize;
    float2 c = abs(pin.Tex - 0.5) * 2;
    float a = min(m.x, m.y) < 0.14 ? 0.95 : 0.16;            // sol
    if (gWall > 0.5) a = 0.55 * pin.Tex.y * pin.Tex.y;        // bords
    if (gWall > 1.5) a = 0.85;                                // poteaux
    if (gWall > 2.5) a = saturate((1 - c.x - c.y) * 12) * (c.x + c.y > 0.6 ? 1 : 0.35);   // losange au-dessus de la case
    return float4(gColor.rgb * glow(4, 14), a * gColor.a * pin.FogAlphaMultiplier());
  }
]] }
local mark = { async = true, cacheKey = 12, pos = vec3(), width = 1.4, height = 1.4, up = vec3(0, 1, 0), values = { gColor = rgbm(1, 1, 1, 1), gSize = vec2(1, 1), gWall = 3 }, shader = quad.shader }
local function panel(a, b, c, d, w, h, wall)
  quad.p1, quad.p2, quad.p3, quad.p4 = a, b, c, d
  quad.values.gSize = vec2(w, h); quad.values.gWall = wall
  render.shaderedQuad(quad)
end
function M.draw3D()
  if not box and not next(ghosts) then return end
  render.setBlendMode(render.BlendMode.AlphaBlend); render.setCullMode(render.CullMode.None); render.setDepthMode(render.DepthMode.ReadOnly)
  if box and M.now and M.now.along < C.show then
    quad.values.gColor = color(M.now.note)
    local p, h = box.p, UP * C.wall
    panel(p[1], p[2], p[3], p[4], 2 * box.a, 2 * box.b, 0)
    -- cotes et fond : la case se voit de loin, meme depuis le cockpit
    panel(p[1] + h, p[4] + h, p[4], p[1], 1, 1, 1)
    panel(p[2] + h, p[3] + h, p[3], p[2], 1, 1, 1)
    panel(p[1] + h, p[2] + h, p[2], p[1], 1, 1, 1)
    -- depuis le cockpit, le nez et le halo cachent le sol : un poteau a chaque coin, un losange au-dessus tant qu'on est loin
    local t, l, f = UP * C.post, box.left * 0.06, box.f * 0.06
    for _, q in ipairs(p) do
      panel(q + t + l, q + t - l, q - l, q + l, 1, 1, 2)
      panel(q + t + f, q + t - f, q - f, q + f, 1, 1, 2)
    end
    if M.now.along > 8 then
      mark.values.gColor, mark.pos = quad.values.gColor, box.pos + UP * C.mark
      render.shaderedQuad(mark)
    end
  end
  render.setCullMode(render.CullMode.Back)
  for i, g in pairs(ghosts) do
    local c = ac.getCar(i)
    if c and c.bodyTransform then
      shape.mesh, shape.transform = ac.SimpleMesh.carShape(i, true), c.bodyTransform
      -- la vraie voiture n'est cachee qu'une fois sa silhouette prete
      if render.mesh(shape) then
        M.drawn = true
        if not g.hidden then g.hidden = true; show(g, false) end
      end
    end
  end
end
pcall(function() render.on('main.track.transparent', function()
  if M.broken then return end
  local ok, err = pcall(M.draw3D)
  if not ok then
    -- pas de dessin possible : les adversaires restent visibles, sans contact quand meme
    M.broken, M.drawn = true, nil; ac.log('[F1E grille] dessin : ' .. tostring(err))
    for _, g in pairs(ghosts) do show(g, true) end
  end
end) end)

-- ---------- radar de placement ----------
function M.hud(u)
  local r = M.done or M.now
  if not box or not r or not okS or r.along > C.show then return end
  local w, h = 460 * u, 190 * u
  local x, y = Place.at('course', w, h)
  x = x + w / 2
  local col = color(r.note)
  ui.drawRectFilled(vec2(x - w / 2, y), vec2(x + w / 2, y + h), rgbm(0, 0, 0, 0.72), 4 * u)
  -- vue de dessus : la case ne bouge pas, la voiture arrive par le bas
  local k, cx, cy = 17 * u, x - w / 2 + 80 * u, y + 82 * u
  local bw, bh = box.a * k, box.b * k
  ui.pushClipRect(vec2(x - w / 2, y), vec2(x + w / 2, y + h))
  ui.drawRect(vec2(cx - bw, cy - bh), vec2(cx + bw, cy + bh), col, 3 * u, nil, 3 * u)
  local a = math.rad(r.angle)
  local ca, sa = math.cos(a), math.sin(a)
  local px, py = cx - clamp(r.side, -3.2, 3.2) * k, cy + clamp(r.along, -2.5, 5) * k
  local function corner(sx, sz)
    local dx, dz = sx * box.half.x, sz * box.half.y
    return vec2(px + (dx * ca - dz * sa) * k, py - (dz * ca + dx * sa) * k)
  end
  local c1, c2, c3, c4 = corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)
  ui.drawQuadFilled(c1, c2, c3, c4, rgbm(1, 1, 1, 0.9))
  ui.popClipRect()
  local tx = x - w / 2 + 170 * u
  Style.text(M.done and word(r.note) or 'TA CASE', 20 * u, vec2(tx, y + 14 * u), rgbm(1, 1, 1, 1), 'bold')
  Style.text(tostring(r.note), 62 * u, vec2(tx, y + 40 * u), col, 'bold')
  Style.text('/ 100', 20 * u, vec2(tx + Style.measure(tostring(r.note), 62 * u, 'bold') + 8 * u, y + 78 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
  Style.text(M.done and 'Le départ arrive' or advice(r), 20 * u, vec2(tx, y + 118 * u), rgbm(1, 1, 1, 1), 'med')
  -- jauge : pleine quand la voiture est parfaitement placee
  ui.drawRectFilled(vec2(tx, y + 156 * u), vec2(x + w / 2 - 20 * u, y + 166 * u), rgbm(1, 1, 1, 0.15), 3 * u)
  ui.drawRectFilled(vec2(tx, y + 156 * u), vec2(tx + (x + w / 2 - 20 * u - tx) * r.note / 100, y + 166 * u), col, 3 * u)
  return true
end

function M.leave() M.solid(); M.close(); M.now = nil end
function M.reset() M.solid(true); M.close(); M.now = nil end
pcall(ac.onRelease, function() M.solid(true) end)
return M
