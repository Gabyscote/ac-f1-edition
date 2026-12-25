-- Depart lance (endurance et GT) : apres les feux, un tour de lancement en file a vitesse limitee,
-- puis drapeau vert quand la premiere voiture repasse la ligne. Le tour de lancement compte comme premier tour.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT).
local D = { on = false }
local FREE = 1000
local enabled, done, acc, cap, last = false, false, 0, 140, nil

local function release(sim)
  for i = 0, sim.carsCount - 1 do
    pcall(physics.setAITopSpeed, i, FREE); pcall(physics.setAIThrottleLimit, i, 1); pcall(physics.setAICaution, i, 1)
  end
end

function D.configure(cfg)
  enabled = cfg ~= nil and tonumber(cfg.ROLLING or 0) == 1
  D.on, done, acc, last = false, false, 0, nil
end

function D.update(dt, sim, radio, scCar)
  if not enabled then return end
  local s = ac.getSession(sim.currentSessionIndex)
  if not s or s.type ~= ac.SessionType.Race or not sim.isSessionStarted or sim.isOnlineRace then
    if D.on then D.on = false; release(sim) end
    done = false; last = nil   -- course redemarree : on refait le tour de lancement
    return
  end
  if done or not physics.allowed() then return end
  acc = acc + dt
  if acc < 0.1 then return end
  acc = 0
  local lead, leadPos, finished = 1, 999, false
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar then
      if c.lapCount > 0 then finished = true end
      if c.racePosition < leadPos and i > 0 then lead, leadPos = i, c.racePosition end
    end
  end
  if not D.on then
    if finished then done = true; return end   -- appli relancee en pleine course
    D.on = true
    -- environ 2 min 20 de tour de lancement, sans rouler ni trop vite ni au pas
    cap = math.max(100, math.min(200, (sim.trackLengthM or 5000) / 140 * 3.6))
    if radio then pcall(radio.push, 3, { { f = 'lance_go' } }, 'lance_go', 60) end
  end
  if finished then
    D.on, done = false, true
    release(sim)
    if radio then pcall(radio.push, 4, { { f = 'lance_vert' } }, 'lance_vert', 60) end
    return
  end
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar then
      if i > 0 and c.isAIControlled ~= false then
        -- la premiere mene un peu moins vite, le peloton se regroupe derriere elle
        local top = (i == lead and (c.splinePosition or 0) < 0.9) and cap * 0.88 or cap
        pcall(physics.setAITopSpeed, i, top)
        pcall(physics.setAIThrottleLimit, i, c.speedKmh < 30 and 1 or 0.7)
        pcall(physics.setAICaution, i, i == lead and 1 or 3)
      elseif i == 0 and c.speedKmh > cap + 3 then
        pcall(physics.forceUserThrottleFor, 0.25, 0)
      end
    end
  end
end

return D
