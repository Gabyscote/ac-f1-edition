-- Penalites de temps faites a l'arret, comme en vrai : au prochain arret, la voiture reste immobile autant de secondes que sa penalite.
-- Pas d'arret avant l'arrivee : la penalite s'ajoute au temps final (launcher), comme avant. Pour toi et les IA.
-- La retenue commence quand la voiture veut repartir : les mecaniciens ont fini, le temps perdu est le meme.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT).
local M = {}
local C = {
  still = 1.5,  -- s a l'arret : en dessous, ce n'est pas un arret
  maxAi = 10,   -- s : au plus pour une IA (le jeu peut mettre en abandon une voiture immobile environ 20 s) ; le reste a l'arret suivant ou a l'arrivee
}
M.config = C
local st = {}

-- une IA arretee derriere une autre dans la voie des stands n'est pas a son emplacement (Nuzzi l'arrete a moins de 50 m du sien)
local function nearBox(c)
  local ok, d = pcall(function() local a, b = c.position, c.pitTransform.position; return math.sqrt((a.x - b.x) ^ 2 + (a.z - b.z) ^ 2) end)
  return not ok or d < 50
end
local function hold(i, on)
  if i == 0 then
    pcall(physics.lockUserControlsFor, on and 0.2 or 0)
    pcall(physics.forceUserBrakesFor, on and 0.2 or 0, 1)
  elseif on then
    pcall(physics.setAITopSpeed, i, 0); pcall(physics.setAIThrottleLimit, i, 0)
    pcall(physics.setCarVelocity, i, vec3(0, 0, 0))
    pcall(physics.preventAIFromRetiring, i)
  else pcall(physics.setAITopSpeed, i, 1e9); pcall(physics.setAIThrottleLimit, i, 1) end
end

-- seance recommencee, retour en arriere : plus personne n'est retenu
function M.reset()
  for i, s in pairs(st) do if s.hold then hold(i, false) end end
  st = {}
end

-- opts : { owes = function(i) secondes a faire, paid = function(i, s), start = function(i, s), sc = voiture de securite }
function M.update(dt, sim, race, opts)
  if sim.isPaused then return end
  if not race or not sim.isSessionStarted or sim.isOnlineRace then if next(st) then M.reset() end return end
  for i = 0, sim.carsCount - 1 do
    local c, s = ac.getCar(i), st[i]
    if c and i ~= opts.sc then
      local there = c.isInPit or i > 0 and c.isInPitlane and nearBox(c)
      if s and s.hold then
        if i > 0 or not (Stands and Stands.hold > 0) then   -- l'ecrou coince d'abord
          s.hold = s.hold - dt
          if s.hold > 0 then hold(i, true) else s.hold = nil; hold(i, false); opts.paid(i, s.sec) end
        end
      elseif not c.isInPit and not c.isInPitlane or c.isRaceFinished then st[i] = nil
      elseif there and not (s and s.done) and (c.isAIControlled == true) == (i > 0) then
        if not s then s = { t = 0 }; st[i] = s end
        if c.speedKmh < 1 then s.t = s.t + dt
        elseif s.t >= C.still then
          s.done = true
          local n = opts.owes(i)
          if i > 0 then n = math.min(n, C.maxAi) end
          if n > 0 then s.sec, s.hold = n, n; hold(i, true); opts.start(i, n) end
        end
      end
    end
  end
end

return M
