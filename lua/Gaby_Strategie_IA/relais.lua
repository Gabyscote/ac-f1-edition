-- Changement de pilote a l'arret (endurance et GT). RELAY=1 : le nom au volant change, tu conduis tous les relais.
-- RELAY=2 : le coequipier conduit vraiment son relais (pilote automatique du jeu), tu reprends a l'arret suivant.
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT).
local R = { mate = false }
local STOP = 0.4   -- s a l'arret dans son emplacement : un arret pour l'essence seule dure moins d'une seconde
local LAST_STINT = 240   -- s : trop pres de l'arrivee, tu gardes le volant
local mode, mateName, mateNat, me = 0, '', '', nil
local still, swapped, asked = 0, false, false

local function first(n) return tostring(n):match('^(%S+)') or tostring(n) end
local function setName(n, nat) pcall(physics.setDriverName, n, nat or '') end

local function give(toMate, radio)
  R.mate = toMate
  setName(toMate and mateName or me, toMate and mateNat or R.nat)
  if mode == 2 then pcall(physics.setCarAutopilot, toMate, false) end
  asked = false
  if ac.store then pcall(ac.store, 'gabyStrat.pilote', toMate and mateName or me) end
  if radio then
    local t = toMate and ('Changement de pilote. ' .. first(mateName) .. (mode == 2 and ' prend le volant pour ce relais.' or ' prend le relais.'))
      or 'Changement de pilote. À toi de jouer, le volant est à toi.'
    pcall(radio.tell, 3, t, 'relais', 5)
  end
end

function R.configure(cfg)
  if R.mate then give(false) end
  mode = cfg and math.floor(tonumber(cfg.RELAY or 0) or 0) or 0
  mateName = cfg and tostring(cfg.COPILOT or '') or ''
  mateNat = cfg and tostring(cfg.COPILOT_NAT or '') or ''
  R.nat = cfg and tostring(cfg.PLAYER_NAT or '') or ''
  if mateName == '' then mode = 0 end
  R.mate, me, still, swapped, asked = false, nil, 0, false, false
end

-- « je reprends le volant » (micro) : tout de suite, sans attendre l'arret suivant
function R.takeBack(radio)
  if not (R.mate and mode == 2) then return false end
  give(false, radio)
  return true
end

function R.update(dt, sim, radio)
  if mode == 0 then return end
  local s = ac.getSession(sim.currentSessionIndex)
  local c = ac.getCar(0)
  if not c or not s or s.type ~= ac.SessionType.Race or not sim.isSessionStarted or sim.isOnlineRace then
    if R.mate then give(false) end
    return
  end
  if not me then me = ac.getDriverName(0) end
  if c.isRaceFinished then if R.mate then give(false) end; return end   -- le resultat garde ton nom
  if not c.isInPitlane and not c.isInPit then
    still, swapped = 0, false
    -- a sec dans moins de deux tours : le coequipier rentre et te rend la voiture
    if R.mate and mode == 2 and not asked and (c.fuelPerLap or 0) > 0 and c.fuel < c.fuelPerLap * 2 then
      asked = true
      pcall(physics.setAIPitStopRequest, 0, true)
    end
    return
  end
  if c.isInPit and c.speedKmh < 1 then still = still + dt end   -- cumule : la voiture tremble un peu a l'arret
  if still > STOP and not swapped then
    swapped = true
    if R.mate then give(false, radio)
    elseif not (mode == 2 and (sim.sessionTimeLeft or 1e9) / 1000 < LAST_STINT) then give(true, radio) end
  end
end

return R
