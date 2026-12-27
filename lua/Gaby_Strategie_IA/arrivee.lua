-- Scene d'arrivee : a la fin de la course, quelques plans facon television sur ta voiture, avec ta place et les premiers arrives.
-- Gabriel Roger & Claude, 2026
--
-- Deroule : ligne passee -> pilote automatique -> trois plans -> la vue du joueur revient -> le volant lui est rendu au calme, et le tour de
-- rentree continue. Si le pilote automatique ou la camera ne repond pas, la scene n'a pas lieu : jamais de voiture sans pilote.
-- ac.store('gabyStrat.scene') : 1 = la scene tient la camera, 2 = vue rendue mais pilote automatique encore actif, 0 = rien.
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')

local C = {
  wait = 0.5,                      -- s apres la ligne : le dernier tour est note avant que le pilote automatique n'invalide le suivant
  shots = { 3.5, 4.5, 4.5 },       -- s : bord de piste, tour de la voiture, helicoptere
  give = 3,                        -- s entre le retour de la vue et celui du volant
  calm = 8,                        -- s de plus au maximum pour attendre une ligne droite
  hold = 0.6,                      -- s d'appui pour passer (une palette de vitesse ne suffit pas)
}
M.config = C
M.on = false
local cfg = nil
local S = nil       -- course suivie
local V = nil       -- scene en cours

local UP = vec3(0, 1, 0)
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
local function say(t) ac.log('[F1E arrivee] ' .. t) end
local function flag(v) pcall(ac.store, 'gabyStrat.scene', v) end

local function dropCamera()
  if not V or not V.cam then return end
  pcall(function() V.cam:dispose() end)
  V.cam, V.back = nil, 0
end
-- fin de la scene, dans tous les cas : vue et volant rendus
local function finish(why)
  if not V then return end
  dropCamera()
  if V.auto then pcall(physics.setCarAutopilot, false) end
  if why then say(why) end
  V, M.on = nil, false
  flag(0)
end
M.stop = finish

function M.configure(c)
  finish()
  flag(0)
  S = nil
  cfg = c and tonumber(c.CUTSCENE or 0) == 1 and c or nil
end

-- ---------- ce qui est affiche ----------
local function cls(i) local s = tostring(cfg.CLS or ''); return s:sub(i + 1, i + 1) end
-- place dans sa classe (endurance), sinon au general
local function placeOf(sim, i, sc)
  local me, p, multi = ac.getCar(i), 1, false
  for k = 0, sim.carsCount - 1 do
    local c = ac.getCar(k)
    if c and k ~= i and k ~= sc then
      if cls(k) ~= cls(i) then multi = true
      elseif (c.racePosition or 0) > 0 and c.racePosition < me.racePosition then p = p + 1 end
    end
  end
  return p, multi
end
local function penalty() -- secondes, lues la ou l'appli les publie : « sorties|secondes »
  local ok, v = pcall(ac.load, 'gabyStrat.pen')
  return ok and tonumber(tostring(v or ''):match('|(%d+)')) or 0
end
local function lapText(ms) return string.format('%d:%06.3f', math.floor(ms / 60000), (ms % 60000) / 1000) end
local function sum(me)
  local pos, multi = S.pos, S.multi
  local pen, d = penalty(), S.grid and S.grid - pos or 0
  local r = { pos = pos, name = tostring(ac.getDriverName(0) or ''), lines = {} }
  -- avec une penalite en attente, la place peut encore changer : pas de victoire annoncee trop tot
  r.title = pen > 0 and 'ARRIVÉE' or pos == 1 and 'VICTOIRE' or pos <= 3 and 'PODIUM' or pos <= (tonumber(cfg.PTS) or 10) and 'DANS LES POINTS' or 'ARRIVÉE'
  if multi then r.lines[1] = 'Dans ta catégorie' end
  if d ~= 0 then r.lines[#r.lines + 1] = math.abs(d) .. (math.abs(d) > 1 and ' places ' or ' place ') .. (d > 0 and (math.abs(d) > 1 and 'gagnées' or 'gagnée') or (math.abs(d) > 1 and 'perdues' or 'perdue')) end
  if (me.bestLapTimeMs or 0) > 0 then r.lines[#r.lines + 1] = 'Meilleur tour ' .. lapText(me.bestLapTimeMs) end
  if pen > 0 then r.lines[#r.lines + 1] = 'Pénalité de ' .. pen .. ' s à ajouter' end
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

-- ---------- deroulement ----------
-- une palette ou une vitesse engagee ne passe pas la scene : il faut garder l'appui
local function pressed()
  if ac.isKeyDown(32) or ac.isKeyDown(13) then return true end
  for g = 0, 7 do if ac.isGamepadButtonPressed(g, ac.GamepadButton.A) then return true end end
  for j = 0, ac.getJoystickCount() - 1 do
    for b = 0, ac.getJoystickButtonsCount(j) - 1 do
      local id = j * 1000 + b
      local down = ac.isJoystickButtonPressed(j, b)
      if V.t0 then if not down then V.stuck[id] = nil elseif not V.stuck[id] then return true end
      elseif down then V.stuck[id] = true end -- deja appuye au debut (levier en H, bouton bloque)
    end
  end
  return false
end
local function skipped(dt)
  local ok, p = pcall(pressed)
  V.t0 = true
  V.held = ok and p and V.held + dt or 0
  return V.held >= C.hold
end

local function start(sim, me)
  if sim.isVRMode or me.isInPitlane or me.isInPit or (me.speedKmh or 0) < 60 then return end -- casque : une camera qui bouge seule donne la nausee
  if not physics.allowed() then return say('pilote automatique indisponible sur ce circuit, pas de scene') end
  V = { phase = 'auto', t = 0, held = 0, stuck = {}, mode = sim.cameraMode, res = sum(me), auto = true }
  physics.setCarAutopilot(true)
end

local function release()
  dropCamera()
  V.phase, V.t = 'rendu', 0
end

local function play(dt, sim, me)
  V.t = V.t + dt
  if sim.isInMainMenu or sim.isLookingAtSessionResults or me.isInPitlane then return finish('scene arretee') end
  if V.phase == 'auto' then
    if me.isAIControlled then
      local cam, why = ac.grabCamera('AC Paddock : arrivee')
      if not cam then return finish('camera indisponible : ' .. tostring(why)) end
      V.cam, V.phase, V.t, V.shot = cam, 'plans', 0, 1
      M.on = true
      flag(1)
    elseif V.t > 1 then return finish('le pilote automatique n\'a pas repondu, pas de scene') end
  end
  if V.phase == 'plans' then
    if not me.isAIControlled then return finish('pilote automatique coupe, scene arretee') end
    if skipped(dt) then return release() end
    while V.t >= C.shots[V.shot] do
      V.t, V.shot = V.t - C.shots[V.shot], V.shot + 1
      if not C.shots[V.shot] then return release() end
    end
    return SHOTS[V.shot](me, V.t / C.shots[V.shot])
  end
  if V.phase == 'rendu' then
    if V.back then
      V.back = V.back + dt
      if V.back > 0.3 then
        -- le jeu remet lui-meme la vue d'avant ; s'il est reste en camera libre, on le fait
        if sim.cameraMode == ac.CameraMode.Free and V.mode ~= ac.CameraMode.Free then ac.setCurrentCamera(V.mode) end
        V.back = nil
        flag(2)
      end
    end
    local g = me.acceleration
    local calm = math.abs(g.x) < 1 and (me.brake or 0) < 0.1
    if V.t >= C.give and (calm or V.t >= C.give + C.calm) then return finish() end
  end
end

function M.update(dt, sim, sc)
  if not cfg then return end
  local ses = ac.getSession(sim.currentSessionIndex)
  local me = ac.getCar(0)
  if not me or not ses or ses.type ~= ac.SessionType.Race then if V then finish() end return end
  if sim.isPaused then return end
  if not S or not sim.isSessionStarted and S.seen > 0 then finish(); S = { done = false, seen = 0, order = {}, has = {} } end -- aussi quand la course est recommencee
  if not sim.isSessionStarted then if (me.racePosition or 0) > 0 then S.grid = placeOf(sim, 0, sc) end return end
  -- ordre d'arrivee, note au passage de la ligne : depasser ensuite n'y change rien
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= sc and c.isRaceFinished and not S.has[i] then
      S.has[i] = true
      S.order[#S.order + 1] = { i = i, pos = c.racePosition or 999, name = tostring(ac.getDriverName(i) or ''), cls = cls(i) }
      table.sort(S.order, function(a, b) return a.pos < b.pos end)
    end
  end
  if V then
    local ok, err = pcall(play, dt, sim, me)
    if not ok then finish('erreur : ' .. tostring(err)) end
    return
  end
  if S.done then return end
  if not me.isRaceFinished then S.seen = S.seen + dt return end
  if S.seen < 5 then S.done = true return end -- appli relancee apres l'arrivee
  if not S.pos then S.wait = 0; S.pos, S.multi = placeOf(sim, 0, sc) end -- place figee sur la ligne
  S.wait = S.wait + dt
  if S.wait < C.wait then return end
  S.done = true
  local ok, err = pcall(start, sim, me)
  if not ok then finish('erreur : ' .. tostring(err)) end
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
  if V.phase == 'rendu' then
    local n = math.max(1, math.ceil(C.give - V.t))
    local t = V.t >= C.give and 'Le volant est à toi dans la prochaine ligne droite' or 'Tu reprends le volant dans ' .. n
    local w = Style.measure(t, 30 * u, 'bold')
    ui.drawRectFilled(vec2(e.x / 2 - w / 2 - 28 * u, 150 * u), vec2(e.x / 2 + w / 2 + 28 * u, 212 * u), rgbm(0, 0, 0, 0.78), 6 * u)
    text(t, 30 * u, e.x / 2 - w / 2, 162 * u, 1, 'bold')
    return
  end
  -- fondu tres court a chaque changement de plan
  local dip = math.max(0, 1 - V.t / 0.25)
  if dip > 0 then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, dip)) end
  ui.drawRectFilledMultiColor(vec2(0, e.y * 0.6), e, rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0.85), rgbm(0, 0, 0, 0.85))
  if V.shot < 3 then
    local k = V.shot == 1 and smooth((V.t - 0.6) / 0.5) or 1
    local x, y = left - (1 - k) * 60 * u, e.y - 300 * u
    ui.drawRectFilled(vec2(x, y + 6 * u), vec2(x + 8 * u, y + 196 * u), a(cr, k))
    text(V.res.title, 92 * u, x + 34 * u, y - 10 * u, k, 'bold')
    text('P' .. V.res.pos .. '   ' .. V.res.name, 40 * u, x + 36 * u, y + 98 * u, k, 'bold')
    text(table.concat(V.res.lines, '   ·   '), 26 * u, x + 36 * u, y + 156 * u, k, 'med', Style.C.GRAY)
  else
    -- premiers arrives de ta categorie, puis toi ; les suivants s'ajoutent en passant la ligne
    local list, mine, rank = {}, nil, 0
    for _, o in ipairs(S.order) do
      if o.cls == cls(0) then
        rank = rank + 1
        local r = { n = o.i == 0 and V.res.pos or rank, name = o.i == 0 and V.res.name or o.name, i = o.i }
        if o.i == 0 then mine = r end
        if #list < 3 then list[#list + 1] = r end
      end
    end
    if mine and mine ~= list[1] and mine ~= list[2] and mine ~= list[3] then list[#list + 1] = mine end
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

pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'game' or not V or not okS or not M.on then return end
    local ok, err = pcall(draw)
    if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
    return V.phase == 'plans' and true or nil -- pendant les plans, ni compteurs ni applis ; ensuite tout revient
  end, true)
end)
pcall(ac.onRelease, function() finish() end)

return M
