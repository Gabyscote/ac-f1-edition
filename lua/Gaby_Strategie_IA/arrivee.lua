-- Cinematique de fin : quelques plans facon television sur ta voiture, avec ta place et les premiers arrives.
-- Elle ne part jamais toute seule : terminer.lua la lance quand tu choisis de finir la course.
-- Gabriel Roger & Claude, 2026
--
-- En piste, le pilote automatique conduit pendant les plans ; a l'arret ou dans les stands, la camera tourne autour de la voiture. Si le pilote
-- automatique ou la camera ne repond pas, la scene n'a pas lieu : jamais de voiture sans pilote.
-- ac.store('gabyStrat.scene') : 1 = la fin de course tient la camera, 0 = rien (tenu par terminer.lua).
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local Passer = require('passer')
local okH, Hud = pcall(require, 'hud')
local Bilan = require('bilan')

local C = {
  shots = { 3.5, 4.5, 4.5 },       -- s : bord de piste, tour de la voiture, helicoptere
  cruise = 130,                    -- km/h au plus en pilote automatique
  hold = 0.6,                      -- s d'appui pour passer (une palette de vitesse ne suffit pas)
}
M.config = C
M.on = false
local cfg = nil
local V = nil       -- scene en cours

local UP = vec3(0, 1, 0)
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
-- le pilote automatique rentre tranquillement : lance a fond juste apres la ligne, il perdait la voiture au premier virage (vu en jeu)
local function calm(on)
  physics.setAITopSpeed(0, on and C.cruise or 1e9)
  physics.setAIThrottleLimit(0, on and 0.5 or 1)
  physics.setAICaution(0, on and 3 or 1)
end
local function say(t) ac.log('[F1E arrivee] ' .. t) end

-- fin de la scene, dans tous les cas : camera et volant rendus
function M.stop(why)
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  if V.auto then pcall(calm, false); pcall(physics.setCarAutopilot, false) end
  if why then say(why) end
  V, M.on = nil, false
end
function M.configure(c) M.stop(); cfg = okS and c and tonumber(c.CUTSCENE or 0) == 1 and c or nil end

-- ---------- ce qui est affiche ----------
local function multi() local s = tostring(cfg.CLS or ''); return s ~= '' and s:find('[^' .. s:sub(1, 1) .. ']') ~= nil end -- plusieurs categories en piste
local function sum(list)
  local r = { lines = {}, top = {}, title = 'ARRIVÉE', name = tostring(ac.getDriverName(0) or '') }
  for _, o in ipairs(list) do
    if o.fin and #r.top < 3 or o.i == 0 then r.top[#r.top + 1] = o end
    if o.i == 0 then
      local n, d = o.n, o.start and o.start - o.n or 0
      r.pos, r.name = n, o.name
      r.title = n == 1 and 'VICTOIRE' or n <= 3 and 'PODIUM' or n <= (tonumber(cfg.PTS) or 10) and 'DANS LES POINTS' or 'ARRIVÉE'
      if multi() then r.lines[1] = 'Dans ta catégorie' end
      if d ~= 0 then r.lines[#r.lines + 1] = math.abs(d) .. (math.abs(d) > 1 and ' places ' or ' place ') .. (d > 0 and 'gagnée' or 'perdue') .. (math.abs(d) > 1 and 's' or '') end
      if o.d.best then r.lines[#r.lines + 1] = 'Meilleur tour ' .. Style.chrono(o.d.best) end
      if o.pen > 0 then r.lines[#r.lines + 1] = 'Pénalité de ' .. o.pen .. ' s comprise' end
    end
  end
  return r
end

-- ---------- cadrage ----------
-- rien entre les deux points (mur, pont, tribune) ; sans reponse du jeu, on considere que c'est libre
local function free(from, to)
  local d = to - from
  local l = d:length()
  if l < 0.5 then return true, l end
  local ok, hit = pcall(physics.raycastTrack, from, d / l, l)
  if ok and hit and hit > 0 and hit < l - 0.3 then return false, hit end
  return true, l
end
local function heart(car) return car.position + UP * 0.6 end

-- place une camera au bord de la piste, devant la voiture, du cote ou elle ne roule pas
local function trackside(car)
  local at = ac.worldCoordinateToTrack(car.position)
  local len = math.max(1000, ac.getSim().trackLengthM or 5000)
  local z = (at.z + math.max(45, math.min(150, (car.speedMs or 60) * 1.9)) / len) % 1
  local side, target = at.x > 0 and -1 or 1, heart(car)
  local road = ac.trackCoordinateToWorld(vec3(0, 0.8, z))
  for _, p in ipairs({ { side * 1.15, 1.4 }, { side * 1.0, 1.4 }, { -side * 1.15, 1.4 }, { side * 1.1, 4 }, { -side * 1.1, 4 } }) do
    local from = ac.trackCoordinateToWorld(vec3(p[1], p[2], z))
    if free(from, target) and free(from, road) then return from end
  end
end

local function aim(pos, target, fov)
  V.cam.transform.position = pos
  V.cam.transform.look = target - pos
  V.cam.transform.up = vec3(0, 1, 0)
  V.cam.fov = fov
  V.cam.ownShare = 1
end
-- la camera tourne autour de la voiture ; un mur trop pres la rapproche au lieu de la traverser
local function around(car, deg, dist, height, fov)
  local a, h = math.rad(deg), heart(car)
  local flat = vec3(car.look.x, 0, car.look.z):normalize()
  local side = vec3(flat.z, 0, -flat.x)
  local to = h + flat * (math.cos(a) * dist) + side * (math.sin(a) * dist) + UP * height
  local ok, hit = free(h, to)
  if not ok then to = h + (to - h) * (math.max(2.5, hit - 0.4) / (to - h):length()) end
  aim(to, h, fov)
end
local function orbit(car, k) around(car, 35 + 50 * k, 6.5 - k, 0.5 + 0.4 * k, 42) end

local SHOTS = {
  function(car, k)
    if k == 0 or V.spot == nil then V.spot = trackside(car) or false end
    if not V.spot then return orbit(car, k * 0.5) end
    local h = heart(car)
    local d = (h - V.spot):length()
    aim(V.spot, h, math.max(12, math.min(55, math.deg(2 * math.atan(4.5 / math.max(d, 3))))))
  end,
  orbit,
  function(car, k)
    local s = smooth(k)
    if V.sky == nil then V.sky = (free(heart(car), car.position + UP * 25)) end -- sous un pont ou dans un tunnel : on reste pres de la voiture
    if not V.sky then return around(car, 160 - 40 * s, 7, 1.2, 45) end
    around(car, 180 - 45 * s, 20 + 8 * s, 7 + 9 * s, 38)
  end,
}

-- a l'arret : la voiture ou tu l'as laissee
local PARKED = {
  function(car, k) around(car, 25 + 40 * k, 6 - 0.6 * k, 0.4 + 0.3 * k, 42) end,
  function(car, k) around(car, 150 - 50 * k, 6.5, 1.1, 45) end,
  function(car, k) local s = smooth(k); around(car, 200 - 40 * s, 9 + 5 * s, 2 + 5 * s, 42) end,
}

-- ---------- deroulement ----------
-- lance la scene ; faux si elle ne peut pas avoir lieu
function M.start(sim)
  local me = ac.getCar(0)
  if not cfg or V or sim.isVRMode then return false end -- casque : une camera qui bouge seule donne la nausee
  local moving = (me.speedKmh or 0) > 30 and not me.isInPitlane and not me.isInPit
  if moving and not physics.allowed() then say('pilote automatique indisponible sur ce circuit, pas de scene') return false end
  V = { phase = moving and 'auto' or 'pret', t = 0, skip = Passer(C.hold), res = sum(Bilan.ranking()), auto = moving, shots = moving and SHOTS or PARKED }
  if moving then physics.setCarAutopilot(true); pcall(calm, true) end
  return true
end
function M.driving() return V ~= nil and V.auto end
-- vrai tant que la scene dure ; la camera reste sur le dernier plan jusqu'a M.stop
function M.play(dt)
  local me = ac.getCar(0)
  V.t = V.t + dt
  if V.phase ~= 'plans' then
    if V.auto and not me.isAIControlled then
      if V.t > 1 then say('le pilote automatique n\'a pas repondu, pas de scene') return false end
      return true
    end
    local cam, why = ac.grabCamera('AC Paddock : arrivee')
    if not cam then say('camera indisponible : ' .. tostring(why)) return false end
    V.cam, V.phase, V.t, V.shot, M.on = cam, 'plans', 0, 1, true
  end
  if V.over then V.t = math.min(V.t, C.shots[V.shot]) else
    if V.auto and not me.isAIControlled then say('pilote automatique coupe, scene arretee') V.over = true
    elseif V.skip(dt) then V.over = true end
    while not V.over and V.t >= C.shots[V.shot] do
      if not C.shots[V.shot + 1] then V.over = true; V.t = C.shots[V.shot] else V.t, V.shot = V.t - C.shots[V.shot], V.shot + 1 end
    end
  end
  V.shots[V.shot](me, V.t / C.shots[V.shot])
  return not V.over
end

-- ---------- habillage ----------
local RED = rgbm(1, 0.12, 0.12, 1)
local function a(col, k) return rgbm(col.r, col.g, col.b, k) end
local function text(t, size, x, y, k, kind, col) Style.text(t, size, vec2(x, y), a(col or Style.C.WHITE, k), kind) end

local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local left = math.max(90 * u, (e.x - e.y * 2.4) / 2 + 90 * u) -- ecran tres large : on reste vers le centre
  local cr = Hud and okH and Hud.colorOf and Hud.colorOf(0) or RED
  -- fondu tres court a chaque changement de plan
  local dip = math.max(0, 1 - V.t / 0.25)
  if dip > 0 then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, dip)) end
  ui.drawRectFilledMultiColor(vec2(0, e.y * 0.6), e, rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0.85), rgbm(0, 0, 0, 0.85))
  if V.shot < 3 then
    local k = V.shot == 1 and smooth((V.t - 0.6) / 0.5) or 1
    local x, y = left - (1 - k) * 60 * u, e.y - 300 * u
    ui.drawRectFilled(vec2(x, y + 6 * u), vec2(x + 8 * u, y + 196 * u), a(cr, k))
    text(V.res.title, 92 * u, x + 34 * u, y - 10 * u, k, 'bold')
    text((V.res.pos and 'P' .. V.res.pos .. '   ' or '') .. V.res.name, 40 * u, x + 36 * u, y + 98 * u, k, 'bold')
    text(table.concat(V.res.lines, '   ·   '), 26 * u, x + 36 * u, y + 156 * u, k, 'med', Style.C.GRAY)
  else
    -- premiers arrives de ta categorie, puis toi
    local list = V.res.top
    local h = 58 * u
    local y = e.y - 120 * u - #list * h
    text('ARRIVÉE', 40 * u, left, y - 62 * u, 1, 'bold')
    for n, r in ipairs(list) do
      local k = smooth((V.t - 0.2 - n * 0.12) / 0.35)
      local ry, me = y + (n - 1) * h, r.i == 0
      local x = left - (1 - k) * 40 * u
      ui.drawRectFilled(vec2(x, ry), vec2(x + 620 * u, ry + h - 6 * u), me and rgbm(1, 1, 1, 0.92 * k) or rgbm(0, 0, 0, 0.7 * k))
      ui.drawRectFilled(vec2(x, ry), vec2(x + 6 * u, ry + h - 6 * u), a(Hud and okH and Hud.colorOf and Hud.colorOf(r.i) or (me and RED or Style.C.GRAY), k))
      local col = me and rgbm(0.05, 0.05, 0.07, 1) or Style.C.WHITE
      text(tostring(r.n), 30 * u, x + 26 * u, ry + 7 * u, k, 'bold', col)
      text(r.name, 30 * u, x + 90 * u, ry + 7 * u, k, 'med', col)
    end
  end
  local t = 'Maintiens un bouton du volant ou Espace pour passer'
  text(t, 18 * u, e.x - (left + Style.measure(t, 18 * u, 'med')), e.y - 62 * u, 0.7, 'med')
end

-- appele par terminer.lua ; vrai pendant les plans : ni compteurs ni applis
function M.hud()
  if not V or V.phase ~= 'plans' then return false end
  local ok, err = pcall(draw)
  if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
  return true
end
pcall(ac.onRelease, function() M.stop() end)

return M
