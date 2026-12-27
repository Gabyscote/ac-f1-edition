-- Arrets aux stands vivants : au moment de repartir, un ecrou peut coincer et te retenir quelques secondes ; l'arret peut aussi etre parfait.
-- STANDS = niveau des mecaniciens (0 a 100), donne par le launcher ; vide ou -1 = coupe.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT).
local M = { hold = 0 }
local level = -1
local still, done = 0, false

-- tirage d'un arret : nom et secondes en plus. r1 et r2 entre 0 et 1.
function M.roll(lv, r1, r2)
  local k = lv / 100
  local stuck, slow, perfect = 0.15 - 0.11 * k, 0.24 - 0.14 * k, 0.12 + 0.38 * k
  if r1 < stuck then return 'coince', 3 + 4 * r2 end
  if r1 < stuck + slow then return 'lent', 0.9 + 1.3 * r2 end
  if r1 > 1 - perfect then return 'parfait', 0 end
  return 'normal', 0
end

function M.configure(cfg)
  level = cfg and tonumber(cfg.STANDS or -1) or -1
  still, done, M.hold = 0, false, 0
end

function M.update(dt, sim, radio)
  if level < 0 or sim.isPaused then return end
  local s, car = ac.getSession(sim.currentSessionIndex), ac.getCar(0)
  if not car or not s or s.type ~= ac.SessionType.Race or not sim.isSessionStarted then still, done, M.hold = 0, false, 0; return end
  if M.hold > 0 then M.hold = M.hold - dt; return end
  if not car.isInPitlane and not car.isInPit then still, done = 0, false; return end
  if done or car.isAIControlled or car.isRaceFinished then return end
  if car.isInPit and car.speedKmh < 1 then still = still + dt; return end
  if still < 1.5 then return end
  -- la voiture repart : c'est la que l'ecrou coince
  done = true
  local what, sec = M.roll(level, math.random(), math.random())
  if sec > 0 and car.isInPit and physics.allowed() then
    M.hold = sec
    pcall(physics.lockUserControlsFor, sec)
    pcall(physics.forceUserBrakesFor, sec, 1)
  elseif sec > 0 then return end
  if radio and what ~= 'normal' then pcall(radio.push, what == 'coince' and 4 or 3, { { f = 'stand_' .. what } }, 'stand_' .. what, 20) end
  ac.log(string.format('[F1E] arret %s, +%.1f s', what, sec))
end

return M
