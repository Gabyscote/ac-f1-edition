-- Tour de formation (reglage FORMATION=1) : apres les feux du jeu, un tour lent derriere la premiere voiture, chaque IA vient se ranger sur sa case,
-- puis les feux du HUD CMRT (les notres s'il ne les montre pas) et un depart arrete. AUCUNE relance de seance (choix de gaby) : pneus, freins et essence restent ceux du tour, et le joueur part
-- d'ou il s'est arrete. Trop loin : tant pis pour lui ; trop avance : penalite.
-- Le jeu met en abandon toute IA immobile 10 a 25 s : physics.preventAIFromRetiring, rappele a chaque image, l'en empeche.
-- Le launcher ajoute un tour a la course ; tour.lua (global Tour) le retire partout ou un tour est lu.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT). Au moindre souci, tout le monde est relache et la course continue.
local F = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local Grille = require('grille')   -- fin du tour : adversaires sans contact, cadre de la case, radar de placement
local FREE = 1000
-- gap : s entre deux voitures au depart du tour, dans l'ordre de la grille (demande de gaby : de la place pour chauffer ses pneus) ;
-- moved : m parcourus qui font un depart
-- jam : s a l'arret en plein tour avant qu'une voiture devienne traversable ; ghost : m avant sa case ou les adversaires ne genent plus ;
-- line : m avant sa case ou l'IA se decale vers sa file ; still : s a l'arret avant de lire le point mort ; neutral : s a l'arret qui en tiennent lieu ; park : m ou l'arret compte ;
-- gone : m au-dela de la case, le joueur est reparti ; late, lateMe : attente apres la premiere IA garee, plus longue si c'est le joueur qui manque ;
-- settle : s avant les feux ; lights : s du compte a rebours du HUD CMRT, tous rouges a la fin ; red : s ou s'allume le premier rouge ; still4 : s avant la fin
-- ou le compte s'arrete un temps tire au sort, feux tous rouges ; ahead, far2 : m devant sa case pour +5 s, +10 s ; ramp : s pour quitter sa file ; wake : s ou l'on surveille les departs
local C = { near = 300, line = 220, park = 60, late = 45, lateMe = 60, max = 480, hold = 1.5, ghost = 400, still = 0.8, neutral = 10, moved = 0.5, jam = 3, gone = 25,
  gap = 1.5, clear = 4, settle = 1, lights = 8.75, red = 2.2, still4 = 1.5, ahead = 0.6, far2 = 8, ramp = 4, wake = 8 }
F.config = C
local enabled, S = false, nil

local function say(radio, prio, fam) if radio then pcall(radio.push, prio, { { f = fam } }, fam, 30) end end
local function setOn(v) F.on = v; pcall(ac.store, 'gabyStrat.formation', v and 1 or 0); if Depart then Depart.on = v end end -- comme le depart lance : ni drapeaux, ni combats, ni voitures lentes
local function car(i) return Tour and Tour.car(i) or ac.getCar(i) end
local function shift(v)
  if not Tour then return end
  pcall(ac.store, 'gabyStrat.tour', v); Tour.poll()
  pcall(ac.disableExtraHUDElements, 'sessionTime', Tour.on)   -- le compteur de tours du jeu compte aussi le tour de formation
end
-- le vrai depart n'est pas encore donne (appele avant F.update dans la meme image)
function F.pending() return F.on or enabled and S ~= nil and S.phase == 'grille' end

-- compte a rebours donne au HUD CMRT a la place de celui du jeu (ms, negatif apres le vert ; '' = rien) : app/lib/apps.js
local function lights(ms) pcall(ac.store, 'gabyStrat.feux', ms and math.floor(ms) or '') end
-- arret sur la grille : le jeu croit a des voitures en panne et sort le jaune ; meme methode que direction.lua pour le cacher puis le rendre
-- grille : pendant ce temps, le HUD n'affiche pas « drapeau vert » (gabyStrat.grille). Apres le feu vert, on garde C.clear s : le jeu voit
-- encore des voitures presque arretees (jaune de 1,5 s vu en jeu).
local function flag(hide, grid)
  pcall(function() physics.overrideRacingFlag(hide and ac.FlagType.Start or ac.FlagType.None) end)
  pcall(ac.store, 'gabyStrat.grille', grid and 1 or 0)
end

local function free(i) pcall(physics.setAITopSpeed, i, FREE); pcall(physics.setAIThrottleLimit, i, 1); pcall(physics.setAICaution, i, 1); pcall(physics.setAIStopCounter, i, 0) end
local function side(i, k) local g = S.slot[i]; if g and g.side then pcall(physics.setAISplineAbsoluteOffset, i, g.side * k, k > 0) end end

-- ---------- temps du premier tour : du feu vert a la ligne ----------
local function chronoStart(sim)
  if not Tour or not Tour.on then return end
  S.base, S.add = {}, {}
  for i = 0, sim.carsCount - 1 do
    local c = car(i)
    if c then
      S.base[i] = { n = c.lapCount or 0, t = c.lapTimeMs or 0 }
      if S.base[i].n > 0 then S.add[i] = -S.base[i].t; S.fresh = true end   -- grille apres la ligne : le tour du jeu est deja commence
    end
  end
end
local function chronoFollow()
  for i, b in pairs(S.base or {}) do
    local c = not S.add[i] and car(i)
    if c and c.lapCount > b.n then S.add[i] = (c.previousLapTimeMs or 0) - b.t; S.fresh = true end
  end
  if not S.fresh then return end
  S.fresh = nil
  local t = {}
  for i, ms in pairs(S.add) do t[#t + 1] = i .. ':' .. math.floor(ms) end
  shift('1|' .. table.concat(t, ';'))
end

local function stop(sim, why)
  if F.on then
    sim = sim or ac.getSim()
    for i = 1, sim.carsCount - 1 do free(i); side(i, 0) end
    setOn(false); lights(); flag(false)
    if S then pcall(chronoStart, sim) end
  end
  Grille.leave()   -- en piste : une voiture ne redevient solide qu'une fois degagee (F.update continue de regarder)
  if S then S.phase = 'fini' end
  if why then ac.log('[F1E formation] ' .. why) end
end

function F.configure(cfg)
  stop(); S = nil
  enabled = cfg ~= nil and tonumber(cfg.FORMATION or 0) == 1 and tonumber(cfg.ROLLING or 0) ~= 1
end

-- voiture arrivee : elle s'arrete la, et le jeu ne la compte pas en abandon
local function hold(i)
  physics.setAITopSpeed(i, 0); physics.setAIThrottleLimit(i, 0); physics.setCarVelocity(i, vec3(0, 0, 0))
  pcall(physics.preventAIFromRetiring, i)
end

-- chemin fait par chaque voiture depuis sa case (1 = un tour), quelle que soit la place de la ligne d'arrivee ; premiere IA et derniere voiture
local function track(sim, sc)
  local lead, best, tail = nil, -9, 9
  for i, g in pairs(S.slot) do
    local c = i ~= sc and ac.getCar(i)
    if c then
      local s = (c.splinePosition or 0) % 1
      g.run = (g.run or 0) + (s - (g.prev or g.s) + 0.5) % 1 - 0.5
      g.prev = s
      if not S.placed[i] then
        g.p = g.run + (g.s - S.slot[S.lead].s + 0.5) % 1 - 0.5
        if i > 0 and g.p > best then lead, best = i, g.p end
        if (S.stuck[i] or 0) < 10 then tail = math.min(tail, g.p) end
      end
    end
  end
  return lead, tail
end

-- le joueur se gare lui-meme, ou il veut. Arrete puis au point mort (demande de gaby) : sa place est prise, la case et le radar disparaissent,
-- et le depart peut venir. Rien ne le retient : s'il bouge avant le premier feu, la case revient ; apres, c'est un depart anticipe. Une boite automatique ne donne pas toujours le point mort : apres C.neutral s d'arret, c'est pareil.
local function mine(dt, c, g, left, L)
  g.left = left
  if S.set then
    local d = c.position - S.spot
    local front = c.look and d.x * c.look.x + d.z * c.look.z or d:length()
    if S.phase == 'feux' and S.p >= C.settle + C.red then
      if front > C.moved and not S.jump then
        S.jump = true
        ac.log('[F1E formation] depart anticipe')
        if F.jump then F.jump() end
      end
      return
    elseif d:length() <= C.moved then return end
    S.set, S.seat, S.still, S.phase = false, nil, 0, 'tour'
    lights()
  end
  if left < math.min(C.ghost, L * 0.15) and g.run > 0.5 then
    S.close = true
    Grille.open(g)
  end
  S.still = S.close and left < C.park and c.speedKmh < 1.5 and (S.still or 0) + dt or 0
  S.gone = S.close and left < -C.gone
  S.set = not S.gone and S.still > C.still and (c.gear == 0 or S.still > C.neutral)
  S.placed[0] = S.gone or S.set or nil
  if S.set then
    S.seat, S.spot = Grille.measure(), c.position:clone()
    ac.log(string.format('[F1E formation] joueur en place (%s)', c.gear == 0 and 'point mort' or 'arret prolonge'))
    Grille.close()
  elseif not S.placed[0] and c.speedKmh > S.cap * 1.5 + 3 then pcall(physics.forceUserThrottleFor, 0.25, 0) end
end

local function lap(dt, sim, sc)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  if S.t > 2 and not S.dim then S.dim = true; lights() end   -- le compte a rebours du jeu est passe
  local all, first, tail = true, track(sim, sc)
  for i = 0, sim.carsCount - 1 do
    local c, g = ac.getCar(i), S.slot[i]
    if c and g and i ~= sc then
      local left = (1 - g.run) * L
      S.stuck[i] = c.speedKmh < 5 and S.t > g.go + 10 and (S.stuck[i] or 0) + dt or 0
      if i > 0 and S.stuck[i] > C.jam then Grille.ghost(i) end
      if i > 0 then pcall(physics.preventAIFromRetiring, i) end
      if i == 0 then mine(dt, c, g, left, L)
      elseif S.placed[i] or S.t < g.go then hold(i)
      elseif not g.off then g.off = true; free(i); pcall(physics.engageGear, i, 1)
      elseif left < 0.2 then S.placed[i] = true; S.late = S.late or 0; hold(i)
      else
        -- celles de devant ralentissent quand le peloton s'etire, pour que tout le monde arrive ensemble sur la grille
        local top = i == first and S.cap * 0.88 or S.cap
        -- (d'abord l'ecart pris au depart, puis il se resserre dans la derniere partie du tour)
        local wide = math.min(L * 0.35, C.gap * S.cap / 3.6 * sim.carsCount)
        local room = 12 * sim.carsCount + 40
        room = math.max(room, room + (wide - room) * math.max(0, math.min(1, (0.85 - g.p) / 0.25)))
        if g.p > 0.2 then top = math.max(45, top - math.max(0, (g.p - tail) * L - room) * 0.5) end
        -- on ne double pas : chacun suit la voiture partie juste avant lui (contact vu en jeu), sauf si elle est arretee ou perdue loin derriere
        local fg = g.front and not S.placed[g.front] and (S.stuck[g.front] or 0) < 2 and S.slot[g.front]
        local sep = 14 + 14 * math.max(0, math.min(1, (0.85 - g.p) / 0.25))   -- de quoi chauffer ses pneus, puis serre pour la grille
        local gap = fg and fg.p and (fg.p - g.p) * L
        if gap and gap > -40 and gap < 60 then top = math.min(top, math.max(30, ac.getCar(g.front).speedKmh + (gap - sep) * 1.5)) end
        if left < C.near then top = math.min(top, 14 + left * 0.35) end
        pcall(physics.setAITopSpeed, i, top)
        pcall(physics.setAIThrottleLimit, i, c.speedKmh < 30 and (left < C.near and 0.5 or 1) or 0.7)
        pcall(physics.setAICaution, i, i == first and 1 or 3)
        if left < C.line and g.run > 0.5 then side(i, math.min(1, (C.line - left) / 130)) end
        -- derniers metres : freinage doux jusqu'a la case
        local v, vmax = c.speedKmh / 3.6, math.sqrt(3 * left) + 0.8
        -- bloquee tout pres de sa case (vu une fois en jeu, 20 m avant) : elle y roule au pas
        if left < 60 and g.run > 0.5 and S.stuck[i] > C.jam and c.look then
          pcall(physics.engageGear, i, 1); physics.setCarVelocity(i, vec3(c.look.x * 3, c.look.y * 3, c.look.z * 3))
        elseif left < 40 and v > vmax and c.velocity then
          local k = vmax / v
          physics.setCarVelocity(i, vec3(c.velocity.x * k, c.velocity.y * k, c.velocity.z * k))
        end
      end
      if not S.placed[i] and not (i > 0 and S.stuck[i] > 10) then all = false end
    end
  end
  if S.close then for i in pairs(S.slot) do if i > 0 and i ~= sc then Grille.ghost(i) end end end
  Grille.update(dt, S.still > C.still)
  if S.late then S.late = S.late + dt end
  S.all = all and (S.all or 0) + dt or nil
  -- tout le monde est la, ou les derniers tardent trop
  return (S.all or 0) > C.hold or (S.late or 0) > (S.placed[0] and C.late or C.lateMe) or S.t > C.max + S.last
end

-- feu vert : le joueur part d'ou il est. Devant sa case, il est puni ; derriere, il a seulement perdu des metres.
local function judge()
  local g, r = S.slot[0], S.seat or Grille.measure()
  if not g or not r or not g.left or g.left > C.park then return end
  local ahead = S.gone and C.gone or -r.along
  if ahead <= C.ahead then return end
  local sec = ahead > C.far2 and 10 or 5
  ac.log(string.format('[F1E formation] joueur %.1f m devant sa case : +%d s', ahead, sec))
  if F.penalty then F.penalty(sec, S.gone and 'CASE DÉPASSÉE' or 'DEVANT TA CASE') end
end

local function green(sim, radio)
  pcall(judge)
  chronoStart(sim)
  -- une IA ne sait pas zigzaguer pour chauffer ses pneus : elle part avec des pneus aussi chauds que les tiens, jamais plus
  pcall(function()
    local w = ac.getCar(0).wheels
    local mine = (w[0].tyreCoreTemperature + w[1].tyreCoreTemperature + w[2].tyreCoreTemperature + w[3].tyreCoreTemperature) / 4
    for i in pairs(S.slot) do
      if i > 0 and ac.getCar(i).wheels[0].tyreCoreTemperature < mine then physics.setTyresTemperature(i, ac.Wheel.All, mine) end
    end
  end)
  S.phase, S.p, S.react = 'vert', 0, {}
  for i in pairs(S.slot) do
    if i > 0 then S.react[i] = S.placed[i] and 0.15 + 0.35 * math.random() or 0 end
  end
  setOn(false); lights(0); flag(true)
  Grille.leave()
  say(radio, 4, 'form_vert')
  ac.log('[F1E formation] feu vert')
end

-- juste apres le vert : chaque IA part a son temps de reaction, puis quitte sa file en douceur ; une voiture restee sur place est relancee
local function away(dt, sc)
  S.p = S.p + dt
  if S.p > C.clear and not S.clear then S.clear = true; flag(false) end
  if S.p < 1.2 then lights(-1000 * S.p) elseif not S.dark then S.dark = true; lights() end
  for i, at in pairs(S.react) do
    if i ~= sc then
      if at and S.p < at then hold(i)
      elseif at then S.react[i] = false; free(i)
      elseif S.p <= C.ramp + dt then side(i, math.max(0, 1 - S.p / C.ramp)) end
      if not S.react[i] and S.p > 2.5 and S.placed[i] and S.p - (S.woke or 0) > 1 and (ac.getCar(i).speedKmh or 0) < 2 and not ac.getCar(i).isInPitlane then
        free(i); pcall(physics.engageGear, i, 1); pcall(physics.preventAIFromRetiring, i)
        S.again = true; ac.log('[F1E formation] voiture ' .. i .. ' relancee')
      end
    end
  end
  if S.again then S.woke, S.again = S.p, nil end
  if S.p > C.wake then S.phase = 'fini'; for i in pairs(S.react) do side(i, 0) end end
end

local function note(sim, sc)
  S = { t = 0, phase = 'grille', slot = {}, placed = {}, stuck = {}, lead = 1, last = 0 }
  local L, best = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000, 999
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= sc then
      local g = { pos = c.position:clone(), look = c.look and c.look:clone(), s = (c.splinePosition or 0) % 1 }
      S.slot[i] = g
      if (c.racePosition or 999) < best then best, S.lead = c.racePosition, i end
      -- ecart de la case a la trajectoire des IA (m, + a droite) : c'est la qu'elles viendront se ranger
      pcall(function()
        local a, b = ac.trackProgressToWorldCoordinate(g.s), ac.trackProgressToWorldCoordinate((g.s + 10 / L) % 1)
        local fx, fz = b.x - a.x, b.z - a.z
        local l = math.sqrt(fx * fx + fz * fz)
        if l < 1 or l > 30 then return end
        g.side = math.max(-9, math.min(9, ((g.pos.z - a.z) * fx - (g.pos.x - a.x) * fz) / l))
      end)
    end
  end
  -- l'ordre de la grille, une voiture apres l'autre
  local line = {}
  for i in pairs(S.slot) do line[#line + 1] = { i = i, p = ac.getCar(i).racePosition or 999 } end
  table.sort(line, function(a, b) if a.p ~= b.p then return a.p < b.p end return a.i < b.i end)
  for k, e in ipairs(line) do S.slot[e.i].go = (k - 1) * C.gap; S.slot[e.i].front = k > 1 and line[k - 1].i or nil; S.last = S.slot[e.i].go end
end

function F.update(dt, sim, radio, sc)
  if not F.on and Grille.any() then Grille.solid() end
  local s = enabled and not sim.isPaused and ac.getSession(sim.currentSessionIndex)
  if not s then if not enabled and Tour and Tour.on then shift('0') end return end
  if s.type ~= ac.SessionType.Race or sim.isOnlineRace then if F.on then stop(sim) end; S = nil; if Tour and Tour.on then shift('0') end return end
  if not sim.isSessionStarted then
    if S and S.phase ~= 'grille' and Fin and Fin.own then return end -- resultats du jeu ouverts : la course est finie, rien n'est a refaire
    if F.on then stop(sim) end
    Grille.reset()
    if physics.allowed() and not (Tour and Tour.on and S and S.phase == 'grille') then shift('1') end
    if physics.allowed() then lights(99999); pcall(ac.store, 'gabyStrat.grille', 1); pcall(ac.store, 'gabyStrat.formation', 1) end   -- les feux de CMRT attendent le vrai depart
    note(sim, sc)   -- avant les feux : on note la case de chacun
    return
  end
  if not S then return end   -- appli rechargee en pleine course : Tour garde ce qui etait publie
  if S.phase == 'vert' then
    local ok, err = pcall(away, dt, sc)
    if not ok then for i in pairs(S.react) do free(i); side(i, 0) end; S.phase = 'fini'; flag(false); ac.log('[F1E formation] erreur : ' .. tostring(err)) end
  end
  if S.phase == 'vert' or S.phase == 'fini' then pcall(chronoFollow) return end
  if S.phase == 'grille' then
    if not physics.allowed() then S.phase = 'fini'; shift('0'); lights(); setOn(false); flag(false); ac.log('[F1E formation] pas possible sur ce circuit'); return end
    S.phase = 'tour'
    S.cap = math.max(100, math.min(200, (sim.trackLengthM or 5000) / 130 * 3.6))
    setOn(true); flag(true, true)   -- voitures a l'arret qui attendent leur tour : pas de jaune
    say(radio, 4, 'form_go')
  end
  local ok, err = pcall(function()
    S.t = S.t + dt
    local ready = lap(dt, sim, sc)
    if S.phase == 'tour' then
      if ready then S.phase, S.p, S.go = 'feux', 0, C.settle + C.lights + 0.2 + 2 * math.random(); pcall(ac.store, 'gabyStrat.feuxVus', 0) end
      return
    end
    S.p = S.p + dt
    if S.p >= S.go then return green(sim, radio) end
    if S.p >= C.settle then lights(1000 * math.max(S.p < C.settle + C.lights - C.still4 and C.lights + C.settle - S.p or math.min(C.still4, S.go - S.p), 0.001)) end
  end)
  if not ok then stop(sim, 'erreur : ' .. tostring(err)) end
end

-- ---------- a l'ecran ----------
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local vus = tonumber(ac.load('gabyStrat.feuxVus') or 0) == 1
  if not vus and (S.phase == 'feux' and S.p > C.settle + 0.5 or S.phase == 'vert') then
    -- HUD CMRT absent, ou ses feux coupes : les notres, au meme rythme
    local n = S.phase == 'feux' and math.max(0, math.min(5, math.floor(S.p - C.settle - C.red) + 1)) or 0
    local x, y = Place.at('feux', 500 * u, 100 * u)
    ui.drawRectFilled(vec2(x, y), vec2(x + 500 * u, y + 100 * u), rgbm(0.03, 0.03, 0.04, 0.92), 10 * u)
    for k = 1, 5 do
      local a = x + (250 + (k - 3) * 92) * u
      ui.drawRectFilled(vec2(a - 34 * u, y + 16 * u), vec2(a + 34 * u, y + 84 * u), k <= n and rgbm(1, 0.05, 0.03, 1) or rgbm(0.16, 0.16, 0.18, 1), 34 * u)
    end
  end
  if S.phase == 'vert' or S.jump then return end
  if S.close and Grille.hud(u) then return end
  -- debut du tour : on attend son tour, feu rouge, puis feu vert
  local wait = not S.placed[0] and S.slot[0] and S.slot[0].go - (S.phase == 'grille' and 0 or S.t)
  if wait and wait > -4 then
    local go = wait <= 0 and S.phase == 'tour'
    local a, b = go and 'À TOI, VAS-Y' or 'TOUR DE FORMATION : ATTENDS', go and 'Chauffe tes pneus et garde ta position' or S.phase == 'grille' and 'Les voitures partent une par une'
      or string.format('Tu pars dans %d s', math.ceil(wait))
    local x, y = Place.at('course', 460 * u, 64 * u)
    ui.drawRectFilled(vec2(x, y), vec2(x + 460 * u, y + 64 * u), rgbm(0, 0, 0, 0.72), 4 * u)
    ui.drawRectFilled(vec2(x + 14 * u, y + 14 * u), vec2(x + 50 * u, y + 50 * u), go and rgbm(0.1, 0.9, 0.25, 1) or rgbm(1, 0.05, 0.03, 1), 18 * u)
    local sa = 22 * u * math.min(1, 370 * u / math.max(1, Style.measure(a, 22 * u, 'bold')))
    Style.text(a, sa, vec2(x + 66 * u, y + 6 * u), rgbm(1, 1, 1, 1), 'bold')
    Style.text(b, 15 * u, vec2(x + 66 * u, y + 36 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
    return
  end
  local t = S.placed[0] and 'EN PLACE' or 'TOUR DE FORMATION'
  local r = S.seat
  local h = r and r.along < -C.ahead and string.format('%.1f m devant ta case : pénalité au départ', -r.along) or r and 'Place notée ' .. r.note .. ' / 100, le départ arrive' or S.placed[0] and 'Le départ arrive' or 'Garde ta position et reviens sur ta case'
  local x, y = Place.at('course', 460 * u, 64 * u)
  x = x + 230 * u
  ui.drawRectFilled(vec2(x - 230 * u, y), vec2(x + 230 * u, y + 64 * u), rgbm(0, 0, 0, 0.72), 4 * u)
  Style.text(t, 22 * u, vec2(x - Style.measure(t, 22 * u, 'bold') / 2, y + 6 * u), rgbm(1, 1, 1, 1), 'bold')
  Style.text(h, 15 * u, vec2(x - Style.measure(h, 15 * u, 'med') / 2, y + 36 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode == 'game' and okS and S and (F.on or S.phase == 'vert' and S.p < 2 or enabled and S.phase == 'grille' and Tour and Tour.on and (ac.getSim().timeToSessionStart or 1e9) < 12000) then pcall(draw) end
  end, true)
end)
pcall(ac.onRelease, function() stop() end)

return F
