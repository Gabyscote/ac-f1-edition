-- Degats realistes : pneu creve par un choc ou par l'aileron d'un autre, roue arrachee du cote du choc (la voiture ne roule plus),
-- etincelles et fumee. Pour toi et les IA. Gabyscote & Claude, 2026
--
-- Assetto Corsa abime deja la carrosserie et la suspension, mais ne creve jamais un pneu sur un choc et ne sait pas arracher une roue. Ici :
--   crevaison      : physics.blowTyres (CSP), un vrai pneu creve, change au stand comme d'habitude ;
--   roue arrachee  : une imitation. Les pieces de la roue quittent la voiture et roulent toutes seules (les autres voitures passent a travers),
--                    ce coin n'a plus d'adherence et la voiture ne peut plus accelerer.
-- DEGATS (launcher) : 0 = coupe, 1 = leger (crevaisons seulement), 2 = realiste, 3 = severe.
local M = {}

local C = {
  -- creve, arrache : km/h perdus d'un coup dans le choc. aileron : chance de crever sur l'aileron d'un autre
  -- tordue : suspension d'une IA abimee pour de bon (en dessous, l'appli la remet en etat : les IA frolent trop souvent les murs)
  levels = {
    { creve = 45, arrache = math.huge, aileron = 0.25 },
    { creve = 28, arrache = 75, aileron = 0.45, tordue = 55 },
    { creve = 18, arrache = 50, aileron = 0.8, tordue = 38 },
  },
  frein = 60,      -- m/s2 : ralentir moins fort que ca, c'est freiner, pas taper
  window = 0.25,   -- s pendant lesquelles on mesure le choc
  reach = 0.35,    -- m autour du pneu ; un gros choc porte plus loin (reachK m par km/h perdu)
  reachK = 1 / 150,
  wing = 0.35,     -- m apres l'essieu : au-dela, c'est l'aileron ou le pare-chocs
  wingMin = 3,     -- m/s d'ecart entre les deux voitures
  closed = 0.4,    -- voiture a roues couvertes : l'aile protege le pneu
  maxAi = 3,       -- roues arrachees chez les IA, par course ; ensuite, une crevaison a la place
  maxBent = 3,     -- suspensions abimees chez les IA, par course
  fly = 12,        -- s : la roue s'arrete au plus tard
  far = 200,       -- m : pas d'effets au-dela
}
M.config = C
local NAMES = { [0] = 'avant gauche', 'avant droit', 'arrière gauche', 'arrière droit' }
local NAMES_F = { [0] = 'avant gauche', 'avant droite', 'arrière gauche', 'arrière droite' }
local NODES = { [0] = 'WHEEL_LF', 'WHEEL_RF', 'WHEEL_LR', 'WHEEL_RR' }
local lv, race = nil, false
local T, H, V, seen = {}, {}, {}, {}   -- roues arrachees [voiture][roue], chocs en cours, vitesses, contacts deja juges
local clock, tick, aiOut, heal = 0, 0, 0, nil
local blown = {}
local bent, bentN = {}, 0   -- IA a la suspension abimee, en attente de reparation au stand
local sparks, smoke

local function say(t) ac.log('[F1E degats] ' .. t) end
local function who(i) return i == 0 and 'toi' or tostring(ac.getDriverName(i)) end
local function dist(a, b) return math.sqrt((a.x - b.x) ^ 2 + (a.y - b.y) ^ 2 + (a.z - b.z) ^ 2) end
local function cross(a, b) return vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x) end
local function flat(v) local l = math.sqrt(v.x ^ 2 + v.z ^ 2); if l < 1e-4 then return vec3(1, 0, 0) end return vec3(v.x / l, 0, v.z / l) end

-- cette voiture a perdu une roue
function M.out(i) return T[i] ~= nil end
-- IA dont la suspension reste abimee jusqu'a son arret
function M.bent(i) return bent[i] ~= nil end

-- ---------- la roue qui part ----------
local function place(f)
  -- debout puis couchee : l'axe se redresse quand elle ralentit
  local a, w, k, r = f.axle, f.fwd, f.lean, f.turn
  local ck, sk, cr, sr = math.cos(k), math.sin(k), math.cos(r), math.sin(r)
  local ax, ay, az = a.x * ck, sk, a.z * ck
  local bx, by, bz = -a.x * sk, ck, -a.z * sk
  local p = f.pos
  f.node:getTransformationRaw():set(mat4x4(vec4(ax, ay, az, 0),
    vec4(bx * cr - w.x * sr, by * cr, bz * cr - w.z * sr, 0),
    vec4(w.x * cr + bx * sr, by * sr, w.z * cr + bz * sr, 0),
    vec4(p.x, p.y, p.z, 1)))
end
-- les pieces de la roue passent de la voiture a un noeud libre : le jeu ne les bouge plus
local function detach(i, w)
  local s = T[i][w]
  if s.off then return end
  local ok, err = pcall(function()
    s.wheels = s.wheels or ac.findNodes('carRoot:' .. i):findNodes(NODES[w])
    if s.wheels:size() == 0 then return end
    if not s.fly then
      local c = ac.getCar(i)
      local wh, m = c.wheels[w], s.wheels:at(1):getWorldTransformationRaw()
      local a = flat(m.side)
      local x = cross(m.side, m.up)
      local hand = x.x * m.look.x + x.y * m.look.y + x.z * m.look.z < 0 and -1 or 1
      local f = cross(a, vec3(0, 1, 0)); f = vec3(f.x * hand, 0, f.z * hand)
      local v, o = s.v or c.velocity, wh.outside
      local p = wh.position
      s.fly = { pos = vec3(p.x, p.y, p.z), vel = vec3(v.x * 0.7 + o.x * 3, 3.5, v.z * 0.7 + o.z * 3), axle = a, fwd = f, lean = 0, turn = 0, r = wh.tyreRadius or 0.33, w = wh.tyreWidth or 0.3, t = 0 }
    end
    s.node = ac.findNodes('dynamicRoot:yes'):createNode('F1E_ROUE_' .. i .. '_' .. w, false)
    s.fly.node = s.node
    place(s.fly)
    s.kids = s.wheels:at(1):getChildren()
    s.kids:setParent(s.node)
    s.wheels:setVisible(false)     -- modeles simplifies, vus de loin
    s.off = true
  end)
  if not ok then say('roue non detachee : ' .. tostring(err)); s.off = nil end
end
local function attach(i, w)
  local s = T[i] and T[i][w]
  if not s or not s.off then return end
  local ok, err = pcall(function()
    s.kids:setParent(s.wheels:at(1))
    s.wheels:setVisible(true)
    s.node:dispose()
  end)
  if not ok then say('roue non remise : ' .. tostring(err)) end
  s.off = nil
end
local DOWN = vec3(0, -1, 0)
local function roll(dt, f)
  if f.t >= C.fly then return end
  f.t = f.t + dt
  local p, v = f.pos, f.vel
  local sp = math.sqrt(v.x ^ 2 + v.z ^ 2)
  if sp > 0.5 then
    local n, d = vec3(), vec3(v.x / sp, 0, v.z / sp)
    local hit = physics.raycastTrack(p, d, sp * dt + f.r, nil, n)
    if hit >= 0 and math.abs(n.y) < 0.5 then
      local k = v.x * n.x + v.z * n.z
      v.x, v.z = (v.x - 2 * k * n.x) * 0.5, (v.z - 2 * k * n.z) * 0.5
    end
  end
  v.y = v.y - 9.81 * dt
  p.x, p.y, p.z = p.x + v.x * dt, p.y + v.y * dt, p.z + v.z * dt
  local h = f.r + (f.w / 2 - f.r) * math.sin(f.lean)
  local g = physics.raycastTrack(vec3(p.x, p.y + 1, p.z), DOWN, 1 + h)
  if g >= 0 then
    p.y = p.y + h - (g - 1)
    v.y = v.y < -1 and -v.y * 0.45 or 0
    local k = math.exp(-0.5 * dt)
    v.x, v.z = v.x * k, v.z * k
    if sp < 3 then
      f.lean = math.min(math.pi / 2, f.lean + dt * 1.8)
      v.x, v.z = v.x * math.exp(-2 * dt), v.z * math.exp(-2 * dt)
      if sp < 0.1 and f.lean >= math.pi / 2 then f.t = C.fly end
    end
  end
  f.turn = f.turn + (v.x * f.fwd.x + v.z * f.fwd.z) / f.r * dt
  place(f)
end

-- ---------- casser et reparer ----------
local function release(i)
  if i == 0 then pcall(physics.forceUserThrottleFor, 0, 0) pcall(physics.forceUserBrakesFor, 0, 0)
  else pcall(physics.setGentleStop, i, false) pcall(physics.setAIThrottleLimit, i, 1) end
end
local function repair(i, suspension)
  if not T[i] then return end
  for w in pairs(T[i]) do
    attach(i, w)
    pcall(physics.setGripDecrease, i, w, 0)
    if suspension then pcall(physics.setSuspensionDamage, i, w, 0) end
  end
  T[i] = nil
  release(i)
end
local function tear(i, w, v)
  T[i] = T[i] or {}
  if T[i][w] then return end
  T[i][w] = { v = v }
  pcall(physics.blowTyres, i, w)
  pcall(physics.setSuspensionDamage, i, w, 200)
  pcall(physics.setGripDecrease, i, w, 1)
  detach(i, w)
end
local function burst(i, w)
  if blown[i] and blown[i][w] or T[i] and T[i][w] then return false end
  blown[i] = blown[i] or {}; blown[i][w] = true
  pcall(physics.blowTyres, i, w)
  say('crevaison, ' .. who(i) .. ', ' .. NAMES[w])
  if i == 0 then pcall(ac.setMessage, 'CREVAISON', 'Pneu ' .. NAMES[w]) end
  return true
end
local function reset()
  for i in pairs(T) do repair(i) end
  T, H, V, seen, blown, clock, aiOut, heal = {}, {}, {}, {}, {}, 0, 0, nil
  bent, bentN = {}, 0
end

function M.configure(cfg)
  reset()
  lv = C.levels[cfg and tonumber(cfg.DEGATS or 0) or 0]
end

-- ---------- chocs ----------
local function wheelsLocal(c)
  local t = {}
  for w = 0, 3 do t[w] = c.worldToLocal:transformPoint(c.wheels[w].position) end
  return t
end
local function near(c, p, reach)
  local L, t = wheelsLocal(c), {}
  for w = 0, 3 do
    local d = math.sqrt((L[w].x - p.x) ^ 2 + (L[w].z - p.z) ^ 2) - (c.wheels[w].tyreRadius or 0.33)
    if d <= reach then t[#t + 1] = { w = w, d = d } end
  end
  table.sort(t, function(a, b) return a.d < b.d end)
  return t
end
local function shield(c) return c.isOpenWheeler == false and C.closed or 1 end
local function atWing(c, p)
  local L = wheelsLocal(c)
  return p.z > math.max(L[0].z, L[1].z) + C.wing or p.z < math.min(L[2].z, L[3].z) - C.wing
end
local function racing(c) return c and not (c.isInPit or c.isInPitlane or c.isRaceFinished or c.isRetired) end

-- pneu contre aileron : juge une fois par accrochage, dans les deux sens
local function touch(i, j, p)
  local key = math.min(i, j) * 100 + math.max(i, j)
  if seen[key] and clock - seen[key] < 2 then return end
  local a, b = ac.getCar(i), ac.getCar(j)
  if not racing(a) or not racing(b) then return end
  local va, vb = a.velocity, b.velocity
  if dist(va, vb) < C.wingMin then return end
  seen[key] = clock
  local world = a.transform:transformPoint(p)
  local q = b.worldToLocal:transformPoint(world)
  for _, s in ipairs({ { i, a, p, b, q }, { j, b, q, a, p } }) do
    local n = near(s[2], s[3], C.reach)[1]
    if n and atWing(s[4], s[5]) and math.random() < lv.aileron * shield(s[2]) then burst(s[1], n.w) end
  end
end
local function hit(i)
  if not lv then return end
  local c, sim = ac.getCar(i), ac.getSim()
  if not c or sim.isReplayActive or sim.isOnlineRace or not sim.isSessionStarted or Retour and Retour.on or not racing(c) or T[i] then return end
  if Depart and Depart.on or Formation and Formation.on then return end
  local p, o = c.collisionPosition, c.collidedWith or -1
  if not p or o < 0 then return end
  p = vec3(p.x, p.y, p.z)
  if o > 0 and o - 1 ~= i then touch(i, o - 1, p) end
  -- le jeu peut prevenir avant ou apres avoir change la vitesse : l'image d'avant compte aussi
  local s = V[i]
  if not H[i] then H[i] = { t = 0, p = p, dv = s and s.jump or 0, v = s and vec3(s.x, s.y, s.z) or nil } end
end
pcall(function() ac.onCarCollision(-1, function(i) pcall(hit, i) end) end)

local function judge(i, c, h)
  local k, open = h.dv * 3.6, shield(c)
  local t = near(c, h.p, C.reach + k * C.reachK)
  if #t == 0 then return end
  local limit = lv.arrache / (open < 1 and 0.7 or 1)
  if k >= limit and (i == 0 or race and aiOut < C.maxAi) then
    if i > 0 then aiOut = aiOut + 1 end
    tear(i, t[1].w, h.v)
    if t[2] and k >= limit * 2 then tear(i, t[2].w, h.v) end
    say(string.format('roue arrachee, %s, %s, choc de %.0f km/h', who(i), NAMES_F[t[1].w], k))
    if smoke then smoke:emit(c.wheels[t[1].w].position, vec3(0, 2, 0), 1) end
    if i == 0 then
      pcall(ac.setMessage, 'ROUE ARRACHÉE', 'Roue ' .. NAMES_F[t[1].w] .. (race and ' : abandon.' or ' : retourne au stand.'))
      if race and M.radio then M.radio.tell(4, 'On a perdu une roue. C\'est fini pour nous, gare-toi à l\'abri.', 'roue', 999) end
    end
    return
  end
  if i > 0 and race and lv.tordue and k >= lv.tordue and bentN < C.maxBent and not bent[i] then
    bent[i], bentN = { lap = -1 }, bentN + 1
    pcall(physics.setSuspensionDamage, i, t[1].w, k)
    say(string.format('suspension abimee, %s, %s, choc de %.0f km/h', who(i), NAMES_F[t[1].w], k))
  end
  for _, x in ipairs(t) do
    -- une chance sur deux au seuil, sur a partir d'une fois et demie
    if math.random() < (k / lv.creve - 0.5) * open and k >= lv.creve then burst(i, x.w) end
  end
end

-- ---------- effets ----------
local function effects(sim, dt)
  if not sparks then
    sparks = ac.Particles.Sparks({ color = rgbm(1, 0.6, 0.2, 0.8), life = 1.2, size = 0.12, directionSpread = 0.6, positionSpread = 0.15 })
    smoke = ac.Particles.Smoke({ color = rgbm(0.35, 0.35, 0.35, 0.4), life = 2.5, size = 0.25, growK = 1, spreadK = 1 })
  end
  local function trail(i, w, torn)
    local c = ac.getCar(i)
    local x = c and c.wheels[w]
    if not x or c.speedKmh < 20 or c.isInPit or dist(c.position, sim.cameraPosition) > C.far then return end
    local v, p = c.velocity, x.position
    local at = vec3(p.x, p.y - (x.tyreRadius or 0.33) * 0.9, p.z)
    local back = vec3(v.x * 0.5, 1.5, v.z * 0.5)
    if torn then sparks:emit(at, back, math.min(1, c.speedKmh / 150)) else smoke:emit(at, back, math.min(0.5, c.speedKmh / 300)) end
  end
  for i, t in pairs(T) do for w in pairs(t) do trail(i, w, true) end end
  for i, t in pairs(blown) do for w in pairs(t) do if not (T[i] and T[i][w]) then trail(i, w, false) end end end
end

-- ---------- retour en arriere ----------
function M.save()
  local s
  for i, t in pairs(T) do s = s or { t = {}, b = {} }; s.t[i] = {}; for w in pairs(t) do s.t[i][w] = true end end
  for i, t in pairs(blown) do s = s or { t = {}, b = {} }; s.b[i] = {}; for w in pairs(t) do s.b[i][w] = true end end
  if next(bent) then s = s or { t = {}, b = {} }; s.p = {}; for i in pairs(bent) do s.p[i] = true end end
  return s or false
end
local function stays(i) local c = ac.getCar(i); return i > 0 and c and (c.isInPit or c.isInPitlane) end
-- pendant qu'on remonte le temps : la roue est sur la voiture avant le choc, par terre apres
function M.show(s)
  for i, t in pairs(T) do for w in pairs(t) do
    if stays(i) or s and s.t[i] and s.t[i][w] then detach(i, w) else attach(i, w) end
  end end
end
function M.load(s)
  for i in pairs(T) do if not stays(i) and not (s and s.t[i]) then repair(i, true); if i > 0 then aiOut = math.max(0, aiOut - 1) end end end
  M.show(s)
  for i in pairs(bent) do if not stays(i) and not (s and s.p and s.p[i]) then bent[i] = nil; bentN = math.max(0, bentN - 1) end end
  -- CSP devrait rendre les pneus avec le reste de la voiture ; sinon on les remet, une fois que tout roule
  heal = { t = 1, s = s or { t = {}, b = {} } }
  blown = {}
  for i, t in pairs(heal.s.b) do blown[i] = {}; for w in pairs(t) do blown[i][w] = true end end
  H, V, seen = {}, {}, {}
end
local function healTyres(dt, sim)
  heal.t = heal.t - dt
  if heal.t > 0.6 then return end
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and not stays(i) then
      for w = 0, 3 do
        local x = c.wheels[w]
        if x.isBlown and not (heal.s.b[i] and heal.s.b[i][w]) and not (T[i] and T[i][w]) then
          local km, temp = x.tyreVirtualKM or 0, x.tyreCoreTemperature or 80
          pcall(physics.setTyresCompound, i, w, c.compoundIndex or 0)
          pcall(physics.setTyresVirtualKM, i, w, km)
          pcall(physics.setTyresTemperature, i, w, temp, 15)
          say('pneu remis apres un retour, ' .. who(i) .. ', ' .. NAMES[w])
        end
      end
    end
  end
  heal = nil
end

-- replay ouvert : les voitures y sont entieres
function M.replay() for i, t in pairs(T) do for w in pairs(t) do attach(i, w) end end end

function M.update(dt, sim, radio)
  if not lv or sim.isPaused or sim.isOnlineRace then return end
  if not sim.isSessionStarted then if next(T) or next(blown) or clock > 0 then reset() end return end
  M.radio = radio
  local ses = ac.getSession(sim.currentSessionIndex)
  race = ses ~= nil and ses.type == ac.SessionType.Race
  clock = clock + dt
  if heal then healTyres(dt, sim) end
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c then
      local v, s = c.velocity, V[i]
      if s then s.jump = math.max(0, dist(v, s) - C.frein * dt); s.x, s.y, s.z = v.x, v.y, v.z
      else V[i] = { x = v.x, y = v.y, z = v.z, jump = 0 }; s = V[i] end
      local h = H[i]
      if h then
        h.t, h.dv = h.t + dt, h.dv + s.jump
        if h.t >= C.window then H[i] = nil; if racing(c) then judge(i, c, h) end end
      end
    end
  end
  -- pneus creves (par nous ou par le jeu) et pneus neufs apres un arret
  tick = tick + dt
  if tick > 0.5 then
    tick = 0
    for i = 0, sim.carsCount - 1 do
      local c, t = ac.getCar(i), nil
      if c then for w = 0, 3 do if c.wheels[w].isBlown == true then t = t or {}; t[w] = true end end end
      blown[i] = t
      -- suspension abimee : elle rentre (Nuzzi le demande aussi), puis repart reparee
      local b = bent[i]
      if b and c then
        local s = c.splinePosition or 0
        if c.isInPitlane or c.isInPit then b.pit = true
        elseif b.pit then bent[i] = nil
        elseif s >= 0.25 and s < 0.9 and b.lap ~= c.lapCount then b.lap = c.lapCount; pcall(physics.setAIPitStopRequest, i, true) end
      end
    end
  end
  for i, t in pairs(T) do
    local c = ac.getCar(i)
    if c.isInPit and (i > 0 or not race) then repair(i, true) -- au garage ; en course, l'IA reste arretee au stand (slowCarsUpdate)
    else
      for w, s in pairs(t) do
        if not s.off and s.fly then detach(i, w) end          -- retour du replay
        if s.off and s.fly then roll(dt, s.fly) end
      end
      if i == 0 then
        pcall(physics.forceUserThrottleFor, 0.3, 0)
        pcall(physics.forceUserBrakesFor, 0.3, 0.15)          -- le fond frotte par terre
      else
        pcall(physics.setAIThrottleLimit, i, 0)
        pcall(physics.setGentleStop, i, true)
      end
    end
  end
  if next(T) or next(blown) then
    local ok, err = pcall(effects, sim, dt)
    if not ok and not M.err then M.err = true; say('effets : ' .. tostring(err)) end
  end
end
pcall(ac.onRelease, reset)

return M
