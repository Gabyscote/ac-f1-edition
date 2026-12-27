-- Tour de formation (reglage FORMATION=1) : apres les feux du jeu, un tour lent derriere la premiere voiture, chacun reprend sa place
-- sur la grille, puis cinq feux et depart arrete. Le launcher ajoute un tour a la course : la distance ne change pas.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT). Au moindre souci, tout le monde est relache.
local F = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local FREE = 1000
local C = { near = 300, park = 12, wait = 40, max = 420, settle = 2.5, own = 3.5, react = 0.3, wake = 6 }
F.config = C
local enabled, S = false, nil

local function say(radio, prio, fam) if radio then pcall(radio.push, prio, { { f = fam } }, fam, 30) end end
local function setOn(v) F.on = v; if Depart then Depart.on = v end end -- comme le depart lance : ni drapeaux, ni combats, ni voitures lentes
-- essaye en jeu le 2026-12-27 : une IA arretee par setAINoInput ne repart plus, puis le jeu la compte en abandon. Comme le retour en arriere :
-- son etat est recharge a chaque image, puis elle repart avec celui de son vrai depart, note juste apres les feux du jeu.
local function hold(i)
  local g = S.slot[i]
  if g.state then pcall(ac.loadCarState, g.state, nil, 0, 5, i)
  else pcall(physics.setCarVelocity, i, vec3(0, 0, 0)) end
  pcall(physics.setAIStopCounter, i, 0)
end
local function wake(i)
  local g = S and S.slot[i]
  if g and g.go then pcall(ac.loadCarState, g.go, nil, 0, 5, i) else pcall(physics.engageGear, i, 1) end
  pcall(physics.setAIStopCounter, i, 0)
end
F.hold, F.wake = hold, wake
local function freeAll(sim)
  for i = 0, sim.carsCount - 1 do
    if i > 0 then
      pcall(physics.setAITopSpeed, i, FREE); pcall(physics.setAIThrottleLimit, i, 1); pcall(physics.setAICaution, i, 1)
    end
  end
  pcall(physics.lockUserControlsFor, 0); pcall(physics.lockUserGearboxFor, 0)
end
local function stop(sim, why)
  if F.on then
    freeAll(sim or ac.getSim()); setOn(false)
    if why ~= 'vert' and S then for i in pairs(S.placed) do if i > 0 then pcall(F.wake, i) end end end
  end
  if why == 'vert' then return end
  if S then S.phase = 'fini' end
  if why then ac.log('[F1E formation] ' .. why) end
end

function F.configure(cfg)
  stop()
  S = nil
  enabled = cfg ~= nil and tonumber(cfg.FORMATION or 0) == 1 and tonumber(cfg.ROLLING or 0) ~= 1
end

-- feu vert : chaque IA part apres son temps de reaction ; une voiture restee sur place est relancee
local function green(dt)
  S.p = S.p + dt
  for i, at in pairs(S.last) do
    if at and S.p < at then F.hold(i)
    elseif at then S.last[i] = false; F.wake(i)
    elseif not S.again and S.p > 3 and ac.getCar(i).speedKmh < 2 and (ac.getCar(i).position - S.slot[i].pos):length() < 4 then
      F.wake(i); ac.log('[F1E formation] voiture ' .. i .. ' relancee')
    end
  end
  if S.p > 3 then S.again = true end
  if S.p > C.wake then S.phase = 'fini' end
end

-- pose la voiture sur sa case et l'y garde
-- (essaye en jeu le 2026-12-27 : setCarPosition cale le moteur et fait perdre le tour ; on recharge plutot l'etat note avant les feux)
local function place(i)
  local g, c = S.slot[i], ac.getCar(i)
  S.placed[i] = true
  if i == 0 then
    physics.lockUserControlsFor(0.5)
    -- bien gare : sa place est la sienne, pneus chauds gardes
    if S.phase == 'tour' and c.speedKmh < 4 and (c.position - g.pos):length() < C.own then g.pos = c.position:clone(); return end
  end
  local ok, done = pcall(function() return g.state and ac.loadCarState(g.state, nil, 0, 30, i) end)
  if not (ok and g.state and done ~= false) then
    if not S.old then S.old = true; ac.log('[F1E formation] etat indisponible : voitures posees autrement') end
    if i == 0 then physics.setCarPosition(0, g.pos, nil) else physics.setAICarPosition(i, g.pos, nil) end
  end
  physics.setCarVelocity(i, vec3(0, 0, 0))
end
-- etat complet de chaque voiture sur sa case, note avant les feux
local function note(sim, sc)
  for i = 0, sim.carsCount - 1 do
    local g = S.slot[i]
    if g and i ~= sc then pcall(ac.saveCarStateAsync, function(_, d) if d then g.state = d end end, i) end
  end
end

-- les IA posees restent sur leur case
local function holdAll() for i in pairs(S.placed) do if i > 0 then F.hold(i) end end end

local function lap(dt, sim, sc)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  local all = true
  for i = 0, sim.carsCount - 1 do
    local c, g = ac.getCar(i), S.slot[i]
    if c and g and i > 0 and i ~= sc and not g.asked and c.speedKmh > 5 then
      g.asked = true
      if c.speedKmh < 25 then pcall(ac.saveCarStateAsync, function(_, d) if d then g.go = d end end, i) end
    end
    if c and g and i ~= sc and not S.placed[i] then
      local s = (c.splinePosition or 0) % 1
      if s > 0.35 and s < 0.65 then S.half[i] = true end
      local left = ((g.s - s) % 1) * L
      local here = S.half[i] and (left > L / 2 and s > 0.65 or s < 0.3)   -- deja passe sa case
      local close = S.half[i] and left < C.near
      S.stuck[i] = close and c.speedKmh < 5 and (S.stuck[i] or 0) + dt or 0
      if i == 0 then
        -- le joueur se gare lui-meme : on attend qu'il s'arrete, ou qu'il depasse sa case
        if (here or close and left < C.park) and c.speedKmh < 4 or here and (c.position - g.pos):length() > C.own then place(0)
        elseif c.speedKmh > S.cap * 1.2 + 3 then pcall(physics.forceUserThrottleFor, 0.25, 0) end
      elseif here or close and left < C.park or S.stuck[i] > 10 then place(i)
      else
        local top = i == S.lead and s < 0.9 and S.cap * 0.88 or S.cap
        if close then top = math.min(top, 14 + left * 0.35) end
        pcall(physics.setAITopSpeed, i, top)
        pcall(physics.setAIThrottleLimit, i, c.speedKmh < 30 and (close and 0.5 or 1) or 0.7)
        pcall(physics.setAICaution, i, i == S.lead and 1 or 3)
      end
      if not S.placed[i] then all = false end
    end
  end
  if S.placed[S.lead] then S.late = (S.late or 0) + dt end
  if not all and ((S.late or 0) > C.wait or S.t > C.max) then
    for i = 0, sim.carsCount - 1 do if S.slot[i] and i ~= sc and not S.placed[i] then place(i) end end
    all = true
  end
  return all
end

local function step(dt, sim, radio, sc)
  S.t = S.t + dt
  if S.phase == 'tour' then
    holdAll()
    if lap(dt, sim, sc) then S.phase, S.p = 'feux', 0; S.go = C.settle + 5 + 0.6 + 2 * math.random() end
    if S.placed[0] then pcall(physics.lockUserControlsFor, 0.5) end
    return
  end
  S.p = S.p + dt
  if S.p >= S.go then
    stop(sim, 'vert'); S.phase, S.p, S.last = 'vert', 0, {}
    for i in pairs(S.placed) do if i > 0 then S.last[i] = C.react * (0.7 + math.random()) end end
    return say(radio, 4, 'form_vert')
  end
  holdAll()
  -- pendant les feux : pedales libres, boite tenue comme sur une vraie grille ; la voiture ne quitte pas sa case
  if S.p < C.settle then physics.lockUserControlsFor(0.3) else physics.lockUserGearboxFor(0.3, false) end
  local me, g = ac.getCar(0), S.slot[0]
  if g and (me.position - g.pos):length() > 1.5 then place(0) end
end

function F.update(dt, sim, radio, sc)
  if not enabled or sim.isPaused then return end
  local s = ac.getSession(sim.currentSessionIndex)
  if not s or s.type ~= ac.SessionType.Race or sim.isOnlineRace then if F.on then stop(sim) end; S = nil; return end
  if not sim.isSessionStarted then
    if F.on then stop(sim) end
    -- avant les feux : on note la case de chacun
    local w, last, slot = (S and S.phase == 'grille' and S.w or 0) + dt, S and S.phase == 'grille' and S.last or 0, S and S.phase == 'grille' and S.slot or {}
    S = { t = 0, w = w, last = last, phase = 'grille', slot = slot, half = {}, placed = {}, stuck = {}, lead = 1 }
    local best = 999
    for i = 0, sim.carsCount - 1 do
      local c = ac.getCar(i)
      if c and i ~= sc then
        S.slot[i] = { pos = c.position:clone(), s = (c.splinePosition or 0) % 1, state = slot[i] and slot[i].state }
        if (c.racePosition or 999) < best then best, S.lead = c.racePosition, i end
      end
    end
    if S.w - S.last >= 1 then S.last = S.w; note(sim, sc) end
    return
  end
  if not S or S.phase == 'fini' then return end
  if S.phase == 'vert' then pcall(green, dt) return end
  if S.phase == 'grille' then
    if not physics.allowed() then S.phase = 'fini'; ac.log('[F1E formation] pas possible sur ce circuit'); return end
    S.phase = 'tour'
    S.cap = math.max(100, math.min(200, (sim.trackLengthM or 5000) / 130 * 3.6))
    setOn(true)
    say(radio, 4, 'form_go')
  end
  local ok, err = pcall(step, dt, sim, radio, sc)
  if not ok then stop(sim, 'erreur : ' .. tostring(err)) end
end

-- ---------- a l'ecran ----------
local function draw()
  local e = ui.windowSize()
  local u, x = e.y / 1080, e.x / 2
  if S.phase == 'tour' then
    local t = S.placed[0] and 'EN PLACE' or 'TOUR DE FORMATION'
    local h = S.placed[0] and 'On attend les derniers' or 'Garde ta position et reviens sur ta case'
    x = x + 390 * u   -- a droite du radar du HUD, qui occupe le centre
    ui.drawRectFilled(vec2(x - 230 * u, 128 * u), vec2(x + 230 * u, 192 * u), rgbm(0, 0, 0, 0.72), 4 * u)
    Style.text(t, 22 * u, vec2(x - Style.measure(t, 22 * u, 'bold') / 2, 134 * u), rgbm(1, 1, 1, 1), 'bold')
    Style.text(h, 15 * u, vec2(x - Style.measure(h, 15 * u, 'med') / 2, 164 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
    return
  end
  local n = S.phase == 'feux' and math.max(0, math.min(5, math.floor(S.p - C.settle) + 1)) or 0
  -- sous le radar, au-dessus de la voiture
  ui.drawRectFilled(vec2(x - 175 * u, 383 * u), vec2(x + 175 * u, 453 * u), rgbm(0.03, 0.03, 0.04, 0.92), 10 * u)
  for k = 1, 5 do
    local a = x + (k - 3) * 66 * u
    ui.drawRectFilled(vec2(a - 26 * u, 392 * u), vec2(a + 26 * u, 444 * u), k <= n and rgbm(1, 0.05, 0.03, 1) or rgbm(0.16, 0.16, 0.18, 1), 26 * u)
  end
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode == 'game' and okS and S and (F.on or S.phase == 'vert' and S.p < 0.7) then pcall(draw) end
  end, true)
end)
pcall(ac.onRelease, function() stop() end)

return F
