-- Tour de formation (reglage FORMATION=1) : apres les feux du jeu, un tour lent derriere la premiere voiture, chacun revient sur sa case,
-- puis la seance est relancee : le vrai depart du jeu, avec les feux du HUD et des IA qui partent normalement.
-- (essaye en jeu le 2026-12-29 : le jeu met en abandon toute IA immobile depuis 10 a 25 s ; les retenir sur la grille le temps de nos propres feux
-- etait donc impossible.) La relance remet la course a zero : pas de tour en plus.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT). Au moindre souci, tout le monde est relache et la course continue.
local F = { on = false, restart = false }
local okS, Style = pcall(require, 'cmrtstyle')
local Grille = require('grille')   -- fin du tour : adversaires transparents, cadre de la case, radar de placement
local FREE = 1000
-- jam : s a l'arret en plein tour avant qu'une voiture devienne traversable (carambolage vu en jeu : le peloton restait bloque, 9 abandons) ;
-- ghost : m avant sa case ou les adversaires ne genent plus ; still : s a l'arret pour etre gare (stillFar si l'on est encore a plus de far metres : on peut se rapprocher) ; late, lateMe : attente apres la premiere IA garee,
-- plus longue si le joueur est en train de se garer ; own : m au-dela de la case
local C = { near = 300, park = 12, wait = 30, late = 9, lateMe = 25, max = 420, own = 8, hold = 2.5, start = 12, ghost = 400, still = 0.8, jam = 3, far = 3, stillFar = 4 }
F.config = C
local enabled, S = false, nil

local function say(radio, prio, fam) if radio then pcall(radio.push, prio, { { f = fam } }, fam, 30) end end
local function setOn(v) F.on = v; if Depart then Depart.on = v end end -- comme le depart lance : ni drapeaux, ni combats, ni voitures lentes
local function freeAll(sim)
  for i = 1, sim.carsCount - 1 do
    pcall(physics.setAITopSpeed, i, FREE); pcall(physics.setAIThrottleLimit, i, 1); pcall(physics.setAICaution, i, 1)
  end
  pcall(physics.lockUserControlsFor, 0)
end
local function stop(sim, why)
  if F.on then freeAll(sim or ac.getSim()); setOn(false) end
  F.restart = false
  Grille.leave()   -- en piste : une voiture ne redevient solide qu'une fois loin du joueur (F.update continue de regarder)
  if S then S.phase = 'fini' end
  if why then ac.log('[F1E formation] ' .. why) end
end

function F.configure(cfg)
  -- la relance fait relire la configuration : surtout ne pas oublier qu'on attend le vrai depart
  if not F.restart then stop(); S = nil end
  enabled = cfg ~= nil and tonumber(cfg.FORMATION or 0) == 1 and tonumber(cfg.ROLLING or 0) ~= 1
end

-- voiture arrivee : elle s'arrete la
local function hold(i)
  if i == 0 then return physics.lockUserControlsFor(0.5) end
  physics.setAITopSpeed(i, 0); physics.setAIThrottleLimit(i, 0); physics.setCarVelocity(i, vec3(0, 0, 0))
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

local function lap(dt, sim, sc)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  local all, first, tail = true, track(sim, sc)
  for i = 0, sim.carsCount - 1 do
    local c, g = ac.getCar(i), S.slot[i]
    if c and g and i ~= sc then
      local left = (1 - g.run) * L
      S.stuck[i] = c.speedKmh < 5 and S.t > 10 and (S.stuck[i] or 0) + dt or 0
      if i > 0 and S.stuck[i] > C.jam then Grille.ghost(i) end
      if S.placed[i] then hold(i)
      elseif i == 0 then
        -- le joueur se gare lui-meme : on attend qu'il s'arrete, ou qu'il depasse sa case
        if left < math.min(C.ghost, L * 0.15) and g.run > 0.5 then
          S.close = true
          Grille.open(g)
        end
        S.still = left < C.park and c.speedKmh < 1.5 and (S.still or 0) + dt or 0
        if S.still > (left < C.far and C.still or C.stillFar) or left <= 0 and (c.position - g.pos):length() > C.own then S.placed[0] = true; S.me = 0
        elseif c.speedKmh > S.cap * 1.2 + 3 then pcall(physics.forceUserThrottleFor, 0.25, 0) end
      elseif left < C.park then S.placed[i] = true; S.late = S.late or 0
      else
        -- celles de devant ralentissent quand le peloton s'etire, pour que tout le monde arrive ensemble sur la grille
        local top = i == first and S.cap * 0.88 or S.cap
        if g.p > 0.2 then top = math.max(45, top - math.max(0, (g.p - tail) * L - 12 * sim.carsCount - 40) * 0.5) end
        if left < C.near then top = math.min(top, 14 + left * 0.35) end
        pcall(physics.setAITopSpeed, i, top)
        pcall(physics.setAIThrottleLimit, i, c.speedKmh < 30 and (left < C.near and 0.5 or 1) or 0.7)
        pcall(physics.setAICaution, i, i == first and 1 or 3)
      end
      if not S.placed[i] then all = false end
    end
  end
  if S.close then for i in pairs(S.slot) do if i > 0 and i ~= sc then Grille.ghost(i) end end end
  Grille.update(dt, S.placed[0])
  if S.late then S.late = S.late + dt end
  if S.me then S.me = S.me + dt end
  S.all = all and (S.all or 0) + dt or nil
  -- tout le monde est la, ou les derniers tardent trop
  return (S.all or 0) > C.hold or (S.me or 0) > C.wait or (S.late or 0) > (S.close and (S.placed[0] and S.me > C.hold and C.late or C.lateMe) or C.late) or S.t > C.max
end

function F.update(dt, sim, radio, sc)
  if not F.on and not F.restart and Grille.any() then Grille.solid() end
  if not enabled or sim.isPaused then return end
  local s = ac.getSession(sim.currentSessionIndex)
  if not s or s.type ~= ac.SessionType.Race or sim.isOnlineRace then if F.on or F.restart then stop(sim) end; S = nil; return end
  if F.restart then
    -- seance relancee : on part tout seul vers les feux, sans repasser par le menu
    S.p = S.p + dt
    if not sim.isSessionStarted then
      if not S.off then Grille.reset() end   -- chacun est revenu sur sa case : les voitures redeviennent solides
      S.off = true
      S.ask = (S.ask or 1) + dt
      if sim.isInMainMenu and S.ask >= 1 then S.ask = 0; pcall(ac.tryToStart, true) end
      -- le jeu ne part pas : le menu revient, et le joueur demarre sans refaire de tour de formation
      if sim.isInMainMenu and S.p > C.start then stop(sim, 'depart refuse : retour au menu'); S.skip = true end
    elseif S.off then Grille.reset(); F.restart = false; S.phase = 'fini'; ac.log('[F1E formation] vrai depart')
    elseif S.p > C.start then stop(sim, 'relance refusee : la course continue') end
    return
  end
  if not sim.isSessionStarted then
    if S and S.skip then return end
    if F.on then stop(sim) end
    Grille.reset()
    -- avant les feux : on note la case de chacun
    S = { t = 0, phase = 'grille', slot = {}, placed = {}, stuck = {}, lead = 1 }
    local best = 999
    for i = 0, sim.carsCount - 1 do
      local c = ac.getCar(i)
      if c and i ~= sc then
        S.slot[i] = { pos = c.position:clone(), look = c.look and c.look:clone(), s = (c.splinePosition or 0) % 1 }
        if (c.racePosition or 999) < best then best, S.lead = c.racePosition, i end
      end
    end
    return
  end
  if not S or S.phase == 'fini' then if S then S.skip = nil end; return end
  if S.phase == 'grille' then
    if not physics.allowed() then S.phase = 'fini'; ac.log('[F1E formation] pas possible sur ce circuit'); return end
    S.phase = 'tour'
    S.cap = math.max(100, math.min(200, (sim.trackLengthM or 5000) / 130 * 3.6))
    setOn(true)
    say(radio, 4, 'form_go')
  end
  local ok, err = pcall(function()
    S.t = S.t + dt
    if not lap(dt, sim, sc) then return end
    freeAll(sim); setOn(false)
    S.p, F.restart = 0, true
    local fait, r = pcall(ac.tryToRestartSession)
    if not fait or r == false then stop(sim, 'relance impossible : la course continue') end
  end)
  if not ok then stop(sim, 'erreur : ' .. tostring(err)) end
end

-- ---------- a l'ecran ----------
local function draw()
  local e = ui.windowSize()
  local u, x = e.y / 1080, e.x / 2 + 390 * e.y / 1080   -- a droite du radar du HUD, qui occupe le centre
  if S.close and Grille.hud(x, 128 * u, u) then return end
  local t = S.placed[0] and 'EN PLACE' or 'TOUR DE FORMATION'
  local h = S.placed[0] and 'Le départ arrive' or 'Garde ta position et reviens sur ta case'
  ui.drawRectFilled(vec2(x - 230 * u, 128 * u), vec2(x + 230 * u, 192 * u), rgbm(0, 0, 0, 0.72), 4 * u)
  Style.text(t, 22 * u, vec2(x - Style.measure(t, 22 * u, 'bold') / 2, 134 * u), rgbm(1, 1, 1, 1), 'bold')
  Style.text(h, 15 * u, vec2(x - Style.measure(h, 15 * u, 'med') / 2, 164 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode == 'game' and okS and S and F.on then pcall(draw) end
  end, true)
end)
pcall(ac.onRelease, function() stop() end)

return F
