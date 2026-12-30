-- Qualifications en trois phases dans une seule seance d'Assetto Corsa (AC F1 Edition).
-- A la fin de Q1 et de Q2, les tours deja commences vont au bout, puis les derniers rentrent au stand en roulant et n'en ressortent plus.
-- Les chronos se gardent d'une phase a l'autre : la grille que le jeu construit seul est donc toujours la bonne.
-- Globale dans l'appli principale : script.update est pres de la limite de 60 variables externes de LuaJIT.
local Q = { state = { on = false, stage = 0, out = {} } }
local MIN_CARS = 6
local WAIT_MAX = 150      -- s : attente maximale des tours en cours apres le drapeau
local HOME_MAX = 180      -- s : une voiture eliminee qui n'est toujours pas a son stand y est posee
local HOME_SPEED = 200    -- km/h au plus sur ce tour de rentree
local SKIP_AFTER = 12     -- s : le joueur elimine lit son resultat, puis la course arrive

local conf, S = nil, nil

local function minutes(t)
  local out = {}
  for n in tostring(t or ''):gmatch('%d+') do out[#out + 1] = tonumber(n) end
  return #out == 3 and out or nil
end

-- voitures gardees apres Q1 et apres Q2 (meme calcul dans app/lib/qualifs.js)
function Q.cuts(n)
  if n >= 16 then return 10 + math.floor((n - 10) / 2), 10 end
  return math.ceil(n * 0.75), math.ceil(n * 0.5)
end

local function release()
  if S then for i in pairs(S.parked) do pcall(physics.setAINoInput, i, false); if S.home[i] then pcall(physics.setAITopSpeed, i, 1e9) end end end
  S = nil
  Q.state = { on = false, stage = 0, out = {} }
  if ac.store then pcall(ac.store, 'gabyStrat.quali', '') end
end

function Q.configure(cfg)
  release()
  conf = cfg and minutes(cfg.QSTAGES) or nil
end

local function say(radio, prio, fam, key)
  if radio and radio.push then pcall(radio.push, prio, { { f = fam } }, key, 999) end
end

-- classement des voitures encore en course pour la pole, puis des eliminees
local function ranking(sim, excl)
  local list = {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= excl then
      local b = c.bestLapTimeMs or 0
      list[#list + 1] = { i = i, c = c, b = b > 0 and b or math.huge }
    end
  end
  table.sort(list, function(a, b) if a.b ~= b.b then return a.b < b.b end return a.i < b.i end)
  return list
end

local function start(sim, excl, dur)
  local n = 0
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c and i ~= excl and c.isConnected ~= false then n = n + 1 end end
  S = { idx = sim.currentSessionIndex, n = n, parked = {}, home = {}, laps = {}, t0 = {}, wait = nil, skipT = nil, acc = 1, last = 0 }
  if n < MIN_CARS then S.off = true; return end
  local q2, q3 = Q.cuts(n)
  S.keep = { q2, q3 }
  local k = dur / ((conf[1] + conf[2] + conf[3]) * 60)   -- si la seance n'a pas la duree prevue, les phases gardent leurs proportions
  S.ends = { conf[1] * 60 * k, (conf[1] + conf[2]) * 60 * k, dur }
  Q.state = { on = true, stage = 1, out = {}, n = n, keep = q2, left = S.ends[1], flag = false }
end

-- fin d'une phase : tout le monde a fini son tour, on arrete les derniers
local function verdict(sim, radio, excl)
  local st, list = Q.state, ranking(sim, excl)
  local keep = S.keep[st.stage]
  for k, e in ipairs(list) do
    if k > keep and not st.out[e.i] then
      st.out[e.i] = st.stage
      if e.i > 0 and e.c.isAIControlled ~= false then S.parked[e.i] = true; S.acc = 1 end
      if e.i == 0 then say(radio, 4, 'q' .. st.stage .. '_out', 'q_out'); S.skipT = 0 end
    end
  end
  if not st.out[0] then say(radio, 3, 'q' .. st.stage .. '_in', 'q_in' .. st.stage) end
  st.stage = st.stage + 1
  st.keep = S.keep[st.stage] or 1
  st.flag, S.wait, S.zone = false, nil, nil
end

function Q.update(dt, sim, radio, excl)
  local s = ac.getSession(sim.currentSessionIndex)
  local quali = conf and not sim.isOnlineRace and s and s.type == ac.SessionType.Qualify
  if S and (not quali or S.idx ~= sim.currentSessionIndex) then release() end
  if not quali or not sim.isSessionStarted then return end
  local dur = (s.durationMinutes or 0) * 60
  local left = (sim.sessionTimeLeft or 0) / 1000
  if dur <= 0 then return end
  local now = math.max(0, dur - left)
  if S and now < S.last - 5 then release() end   -- seance redemarree
  if not S then start(sim, excl, dur) end
  S.last = now
  if S.off then return end
  local st = Q.state

  -- debut du tour en cours de chaque voiture (nil : tour de sortie, il ne compte pas)
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c then
      if c.isInPitlane or c.isInPit then S.t0[i] = nil; S.laps[i] = c.lapCount
      elseif S.laps[i] ~= c.lapCount then
        if S.laps[i] ~= nil and c.lapCount > S.laps[i] then S.t0[i] = now end
        S.laps[i] = c.lapCount
      end
    end
  end

  local fin = S.ends[st.stage]
  st.left = math.max(0, fin - now)
  if st.stage < 3 then
    if now >= fin then
      st.flag = true
      S.wait = (S.wait or 0) + dt
      local busy = false
      for i, t in pairs(S.t0) do if i ~= excl and not st.out[i] and t and t < fin then busy = true end end
      if not busy or S.wait > WAIT_MAX then verdict(sim, radio, excl) end
    elseif st.left < 75 and not S.zone and not st.out[0] then
      S.zone = true
      for k, e in ipairs(ranking(sim, excl)) do if e.i == 0 and k > S.keep[st.stage] then say(radio, 3, 'q_zone', 'q_zone' .. st.stage) end end
    end
  end

  -- les elimines restent au stand
  S.acc = S.acc + dt
  if S.acc >= 1 and physics.allowed() then
    S.acc = 0
    for i in pairs(S.parked) do
      local c = ac.getCar(i)
      if c and not c.isInPit then
        -- elle rentre par la piste, sans gener. La demande d'arret attend un quart de tour : plus tot, le jeu pose la voiture au stand
        local h = S.home[i] or { t = now }
        S.home[i] = h
        if now - h.t > HOME_MAX then
          pcall(physics.teleportCarTo, i, ac.SpawnSet.Pits)
          pcall(physics.setAINoInput, i, true)
        else
          pcall(physics.setAITopSpeed, i, HOME_SPEED)
          if not h.asked and not c.isInPitlane and (c.splinePosition or 0) >= 0.25 then h.asked = true; pcall(physics.setAIPitStopRequest, i, true) end
        end
      else pcall(physics.setAINoInput, i, true) end
    end
  end
  -- le joueur elimine n'attend pas la fin : la course arrive
  if S.skipT then
    S.skipT = S.skipT + dt
    if S.skipT >= SKIP_AFTER then
      S.skipT = nil
      if ac.tryToSkipSession then local ok, r = pcall(ac.tryToSkipSession); ac.log('[F1E qualifs] elimine : passage a la course ' .. tostring(ok and r)) end
    end
  end
  if ac.store then pcall(ac.store, 'gabyStrat.quali', string.format('%d|%d|%d|%d', st.stage, math.floor(st.left), st.keep, st.flag and 1 or 0)) end
end

return Q
