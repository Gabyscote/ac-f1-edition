-- Strategie IA : module "IA plus stables" (v2)
-- Objectif : des IA qui ne partent plus dans le decor toutes seules.
--  1) Anti-glisse : des qu'une IA commence a glisser, elle recoit un peu d'adherence en plus le temps de rattraper
--     la voiture (physics.setExtraAIGrip), puis on revient a la normale. Elle ne gagne pas de temps : elle ne perd
--     juste plus la voiture.
--  2) Pneus froids (depart, sortie des stands) et piste mouillee : petit supplement d'adherence au lieu de rouler
--     moins vite (sinon tout le peloton se bouscule derriere).
--  3) Virages pieges appris (la ou les IA ont deja glisse sur ce circuit) : adherence en plus a l'approche, et un tout
--     petit peu moins d'attaque.
--  4) Premier tour et relance apres safety car : agressivite reduite pour eviter les carambolages, puis normale.
-- Nuzzis FIA App ne touche ni a l'adherence, ni a l'agressivite, ni au niveau : pas de conflit.
-- Gabriel Roger & Claude, 2026

local S = {}

S.config = {
  slideDeg = 7,           -- derive (angle entre la direction de la voiture et sa trajectoire) = glissade
  spinDeg = 35,           -- au-dela = tete-a-queue
  minSpeed = 50,          -- km/h, en dessous on n'analyse pas
  baseGrip = 1.2,         -- adherence IA par defaut de CSP (120 %)
  assist = 1,             -- 0 = coupe, 1 = normal, 2 = fort
  slideGripMax = 0.22,    -- +22 % max pendant une glissade (assist 1)
  slideHold = 1.2,        -- maintien apres la glissade (s)
  slideDecay = 1.0,       -- retour progressif (s)
  coldGripMax = 0.07,     -- +7 % max sur pneus froids
  coldMargin = 8,         -- degres sous la temperature ideale avant d'aider
  wetGrip = 0.05,         -- +5 % sur piste mouillee
  zoneGripMax = 0.06,     -- +6 % dans un virage piege
  zoneLevelMax = 0.02,    -- et au plus -2 % de niveau
  zoneRiskMin = 0.02,     -- un virage est piege si 2 % des tours y ont glisse
  slideBackoff = 0.015,   -- -1,5 % de niveau pendant la glissade
  calmAggression = 0.25,  -- agressivite max au 1er tour / apres safety car
  calmAfterSc = 25,       -- secondes de calme apres une relance
  bins = 200,             -- le tour est decoupe en 200 morceaux
}

-- ---------- Fonctions pures ----------

-- Angle de derive en degres (0 = la voiture va ou elle regarde, 180 = en marche arriere)
function S.driftAngle(look, vel)
  local vx, vz = vel.x, vel.z
  local speed = math.sqrt(vx * vx + vz * vz)
  if speed < 1 then return 0 end
  local lx, lz = look.x, look.z
  local ll = math.sqrt(lx * lx + lz * lz)
  if ll < 1e-6 then return 0 end
  local c = (lx * vx + lz * vz) / (ll * speed)
  if c > 1 then c = 1 elseif c < -1 then c = -1 end
  return math.deg(math.acos(c))
end

-- Risque (glissades par tour) devant la voiture
function S.zoneRisk(zone, spline, cfg)
  if not zone or not zone.laps or zone.laps < 5 then return 0 end
  local bins = zone.bins or {}
  local b = math.floor((spline % 1) * cfg.bins)
  local w = 0
  for k = 0, 3 do -- un peu devant la voiture (environ 2 % du tour)
    local key = tostring((b + k) % cfg.bins)
    w = w + (bins[key] or 0)
  end
  return w / zone.laps
end

function S.zoneFactor(risk, cfg)
  if risk < cfg.zoneRiskMin then return 1 end
  return 1 - math.min(cfg.zoneLevelMax, 0.2 * risk)
end

function S.zoneGrip(risk, cfg)
  if risk < cfg.zoneRiskMin then return 0 end
  return math.min(cfg.zoneGripMax, 0.5 * risk)
end

-- Supplement d'adherence pendant / apres une glissade (angle en degres)
function S.slideGrip(angle, cfg)
  if angle <= 4 then return 0 end
  local k = math.min(1, (angle - 4) / 20)
  return cfg.slideGripMax * k
end

function S.coldGrip(coreTemp, optimum, cfg)
  if not coreTemp or not optimum or optimum <= 0 then return 0 end
  local deficit = optimum - coreTemp - cfg.coldMargin
  if deficit <= 0 then return 0 end
  return math.min(cfg.coldGripMax, deficit * 0.004)
end

-- Niveau d'assistance : 0 coupe, 1 normal, 2 fort
function S.scale(assist)
  if assist <= 0 then return 0 elseif assist >= 2 then return 1.6 end
  return 1
end

-- ---------- En jeu ----------

local cars = {}        -- etat par voiture
S.stats = { slides = 0, spins = 0, interventions = 0, saves = 0, disabled = false, reason = '' }
local hasGrip = physics and physics.setExtraAIGrip ~= nil
local hasAggr = physics and physics.setAIAggression ~= nil
S.features = { grip = hasGrip, aggression = hasAggr }
S.override = {}       -- ordres d'equipe : carIndex -> { level = multiplicateur, aggr = agressivite }

function S.reset()
  for i, st in pairs(cars) do
    if st.applied and st.base then physics.setAILevel(i, st.base * (st.scale or 1)) end
    if st.gripSet and hasGrip then physics.setExtraAIGrip(i, S.config.baseGrip) end
    if st.aggrSet and hasAggr and st.aggr then physics.setAIAggression(i, st.aggr) end
  end
  cars = {}
  S.stats = { slides = 0, spins = 0, interventions = 0, saves = 0, disabled = S.stats.disabled, reason = S.stats.reason }
end

local function zoneOf(data, carID)
  data.zones = data.zones or {}
  local z = data.zones[carID]
  if not z then z = { laps = 0, bins = {} }; data.zones[carID] = z end
  z.bins = z.bins or {}
  return z
end

-- Les vieilles glissades comptent un peu moins a chaque nouvelle session
function S.ageData(data)
  if not data or not data.zones then return end
  for _, z in pairs(data.zones) do
    z.laps = (z.laps or 0) * 0.9
    for k, v in pairs(z.bins or {}) do
      local nv = v * 0.9
      z.bins[k] = (nv > 0.05) and nv or nil
    end
  end
end

local function avgTyres(car)
  local core, opt = 0, 0
  for w = 0, 3 do
    core = core + (car.wheels[w].tyreCoreTemperature or 0)
    opt = opt + (car.wheels[w].tyreOptimumTemperature or 0)
  end
  return core / 4, opt / 4
end

local lastSc = false
local calmTimer = 0

-- enabled : module actif ; data : donnees apprises du circuit ; markDirty : fonction a appeler si data change
-- isRace : course en cours (pour le calme du premier tour)
function S.update(dt, enabled, data, markDirty, scActive, scCarIndex, isRace)
  local sim = ac.getSim()
  local cfg = S.config
  local k = S.scale(cfg.assist or 1)
  -- relance apres safety car : quelques secondes de calme
  if lastSc and not scActive then calmTimer = cfg.calmAfterSc end
  lastSc = scActive
  calmTimer = math.max(0, calmTimer - dt)
  local wet = (sim.rainWetness or 0) > 0.15 or (sim.rainIntensity or 0) > 0.05

  for i = 1, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car and car.isAIControlled and i ~= scCarIndex then
      local st = cars[i]
      if not st then
        st = { base = car.aiLevel, aggr = car.aiAggression, lap = car.lapCount, hold = 0, cooldown = 0, applied = false, scale = 1, check = nil,
          slideBoost = 0, grip = cfg.baseGrip, gripSet = false, aggrSet = false }
        cars[i] = st
      end
      local carID = ac.getCarID(i)
      local zone = zoneOf(data, carID)

      -- Tours effectues (pour savoir si un virage piege souvent)
      if car.lapCount > st.lap then
        if not car.isInPitlane then zone.laps = zone.laps + 1; markDirty() end
        st.lap = car.lapCount
      elseif car.lapCount < st.lap then
        st.lap = car.lapCount
      end

      local racing = not car.isInPitlane and not car.isRaceFinished and not car.isRetired and not scActive
      st.hold = math.max(0, st.hold - dt)
      st.cooldown = math.max(0, st.cooldown - dt)
      local active = enabled and not S.stats.disabled and k > 0

      -- 1) Glissades : detection, apprentissage, et aide immediate
      local angle = 0
      if racing and car.speedKmh > cfg.minSpeed then
        angle = S.driftAngle(car.look, car.velocity)
        if angle > cfg.slideDeg and st.cooldown == 0 then
          local spin = angle > cfg.spinDeg
          local key = tostring(math.floor((car.splinePosition % 1) * cfg.bins))
          zone.bins[key] = (zone.bins[key] or 0) + (spin and 1 or 0.4)
          markDirty()
          st.cooldown = 3
          if spin then S.stats.spins = S.stats.spins + 1 else S.stats.slides = S.stats.slides + 1 end
        end
      end
      local wantSlide = active and racing and S.slideGrip(angle, cfg) * k or 0
      if wantSlide > st.slideBoost then
        if st.slideBoost == 0 and wantSlide > 0.02 then S.stats.saves = S.stats.saves + 1 end
        st.slideBoost = wantSlide
        st.hold = cfg.slideHold
      elseif st.hold <= 0 then
        st.slideBoost = math.max(0, st.slideBoost - dt * cfg.slideGripMax / cfg.slideDecay)
      end

      -- 2) Adherence totale a appliquer
      local risk = S.zoneRisk(zone, car.splinePosition, cfg)
      local extra = 0
      if active and racing then
        local core, opt = avgTyres(car)
        extra = st.slideBoost + (S.coldGrip(core, opt, cfg) + (wet and cfg.wetGrip or 0) + S.zoneGrip(risk, cfg)) * k
      end
      if hasGrip then
        local target = cfg.baseGrip * (1 + extra)
        if math.abs(target - st.grip) > 0.004 then
          physics.setExtraAIGrip(i, target)
          st.grip = target
          st.gripSet = math.abs(target - cfg.baseGrip) > 0.001
          if st.gripSet then S.stats.interventions = S.stats.interventions + 1 end
        end
      end

      -- 3) Calme au premier tour et apres une relance (un ordre d'equipe passe avant)
      local ov = S.override[i]
      if hasAggr and st.aggr then
        local want = ov and ov.aggr
        if want ~= nil then
          if st.ovAggr ~= want then physics.setAIAggression(i, want); st.ovAggr = want; st.aggrSet = false end
        elseif st.ovAggr ~= nil then
          physics.setAIAggression(i, st.aggr); st.ovAggr = nil
        end
      end
      if hasAggr and st.aggr and not (ov and ov.aggr ~= nil) then
        local calm = active and isRace and (car.lapCount < 1 or calmTimer > 0)
        if calm and not st.aggrSet then
          physics.setAIAggression(i, math.min(st.aggr, cfg.calmAggression))
          st.aggrSet = true
        elseif not calm and st.aggrSet then
          physics.setAIAggression(i, st.aggr)
          st.aggrSet = false
        end
      end

      -- 4) Niveau : petit retrait dans les virages pieges et pendant une glissade
      local factor = 1
      if active and racing then
        if st.slideBoost > 0.02 then factor = math.min(factor, 1 - cfg.slideBackoff) end
        factor = math.min(factor, S.zoneFactor(risk, cfg))
        if not hasGrip then
          -- sans la fonction d'adherence (vieux CSP) : on retombe sur l'ancien comportement (lever le pied)
          local core, opt = avgTyres(car)
          local d = opt - core - cfg.coldMargin
          if d > 0 then factor = math.min(factor, 1 - math.min(0.04, d * 0.0015)) end
          if st.hold > 0 then factor = math.min(factor, 0.97) end
        end
      end

      if st.base and st.base > 0 then
        local mul = (ov and ov.level) or 1
        local target = math.min(math.max(1, st.base), st.base * mul) * factor -- un niveau au-dessus de 100 % reste ce qu'il est
        if factor < 0.9995 or math.abs(mul - 1) > 0.0005 then
          if not st.applied or math.abs((st.lastSet or 0) - target) > 0.002 then
            physics.setAILevel(i, target * st.scale)
            st.lastSet = target
            st.applied = true
            st.check = 0.5
          end
        elseif st.applied then
          physics.setAILevel(i, st.base * st.scale)
          st.applied = false
          st.lastSet = nil
          st.check = nil
        end
        -- Garde-fou : le jeu doit bien relire le niveau qu'on a mis
        if st.check then
          st.check = st.check - dt
          if st.check <= 0 then
            st.check = nil
            local expected = st.applied and st.lastSet or st.base
            local read = car.aiLevel
            if expected and expected > 0 and read and math.abs(read / expected - 1) > 0.05 then
              st.scale = (read > 0) and (expected / read) or 1
              physics.setAILevel(i, st.base * st.scale)
              st.applied = false
              S.stats.disabled = true
              S.stats.reason = 'Le jeu ne lit pas le niveau comme prévu : module coupé, niveaux remis.'
              ac.log('[Strategie IA] ' .. S.stats.reason)
            end
          end
        end
      end
    end
  end
end

-- Virages les plus piegeux pour l'affichage : liste de { pos = %, risk = glissades/tour }
function S.topZones(data, carID, n)
  local z = data and data.zones and data.zones[carID]
  if not z or (z.laps or 0) < 5 then return {}, z and z.laps or 0 end
  local list = {}
  local bins = S.config.bins
  for k, v in pairs(z.bins or {}) do
    local b = tonumber(k)
    local prev = z.bins[tostring((b - 1) % bins)] or 0
    if prev <= v then -- debut d'un groupe de morceaux voisins
      local sum, j = 0, b
      while z.bins[tostring(j % bins)] and j < b + 4 do sum = sum + z.bins[tostring(j % bins)]; j = j + 1 end
      list[#list + 1] = { pos = b / bins * 100, risk = sum / z.laps }
    end
  end
  table.sort(list, function(a, b) return a.risk > b.risk end)
  local out = {}
  for i = 1, math.min(n, #list) do out[i] = list[i] end
  return out, z.laps
end

return S
