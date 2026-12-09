--------
-- AC F1 Edition : meteo qui change pendant la course.
-- Le launcher ecrit le plan (apps/lua/Gaby_Strategie_IA/f1e_meteo.ini) : meteo des essais et qualifs,
-- puis des phases en fraction de course (0 = depart, 1 = arrivee). La pluie, le film d'eau et les flaques
-- suivent l'avancement de la course (tours du leader), pas l'horloge : une course raccourcie garde le meme scenario.
-- Gabriel Roger & Claude, 2026
--------

local weatherUtils = require('shared/sim/weather')
local humidityPresent = refbool(false)
local pressurePresent = refbool(false)

local PLAN = ac.getFolder(ac.FolderID.Root) .. '\\apps\\lua\\Gaby_Strategie_IA\\f1e_meteo.ini'

-- ===== plan ================================================================
local baseType = ac.getInputWeatherType()
local phases = {}
local laps = 0
do
  local ok, ini = pcall(ac.INIConfig.load, PLAN, ac.INIFormat.Default)
  if ok and ini then
    baseType = math.round(ini:get('PLAN', 'BASE', baseType))
    laps = ini:get('PLAN', 'LAPS', 0)
    local n = ini:get('PLAN', 'PHASES', 0)
    for k = 0, n - 1 do
      local s = 'PHASE_' .. k
      phases[#phases + 1] = { at = ini:get(s, 'AT', 0), type = math.round(ini:get(s, 'TYPE', baseType)) }
    end
  end
end
table.sort(phases, function(a, b) return a.at < b.at end)
if #phases == 0 then phases[1] = { at = 0, type = baseType } end
if phases[1].at > 0 then table.insert(phases, 1, { at = 0, type = baseType }) end

local anyRain = weatherUtils.estimateRainIntensity(baseType) > 0
for _, p in ipairs(phases) do if weatherUtils.estimateRainIntensity(p.type) > 0 then anyRain = true end end
if anyRain then ac.preloadRainFX() end

-- ===== conditions ==========================================================
local conditions = ac.ConditionsSet()
conditions.currentType = baseType
conditions.upcomingType = baseType
conditions.transition = 0
conditions.variableA = 0
conditions.variableB = 0
conditions.variableC = 0
conditions.temperatures = ac.getInputTemperatures()
conditions.wind = ac.getInputWind()
conditions.humidity = ac.getInputHumidity(humidityPresent)
conditions.pressure = ac.getInputPressure(pressurePresent)
conditions.trackState = ac.getInputTrackState()

local TRANS = 0.07        -- duree d'un changement de ciel / de pluie, en fraction de course
local GROW = 22           -- vitesse de mouillage (par unite de course, proportionnelle a l'ecart)
local DRY = 1.0           -- sechage lineaire : film et flaques perdent 1.0 par course entiere

-- avancement de la course : transmis par l'appli Strategie IA, sinon calcule ici
local link = nil
pcall(function() link = ac.connect([[ int f1eMeteoTick; float f1eMeteoProgress; ]], true, ac.SharedNamespace.Shared) end)
local lastTick, tickAge = -1, 99

local function localProgress(sim)
  if laps <= 0 then return nil end
  local best = 0
  local ok = pcall(function()
    local me = ac.getCar(0)
    local cap = me and (me.lapCount + 2) or 1e9
    for i = 0, sim.carsCount - 1 do
      local c = ac.getCar(i)
      if c and c.lapCount <= cap then
        local sp = c.splinePosition or 0
        if c.lapCount == 0 and sp > 0.5 then sp = 0 end
        best = math.max(best, (c.lapCount + sp) / laps)
      end
    end
  end)
  return ok and best or nil
end

local function isRace(sim)
  if sim.raceSessionType ~= nil then return sim.raceSessionType == ac.SessionType.Race end
  local ok, s = pcall(ac.getSession, sim.currentSessionIndex)
  return ok and s ~= nil and s.type == ac.SessionType.Race
end

-- meteo cible a un avancement donne : phase en cours, transition vers la suivante en fin de phase
local function target(prog)
  local cur, nxt = phases[1], nil
  for i, p in ipairs(phases) do
    if prog >= p.at then cur = p; nxt = phases[i + 1] end
  end
  local t = 0
  if nxt then t = math.lerpInvSat(prog, nxt.at - TRANS, nxt.at) end
  local rain = math.lerp(weatherUtils.estimateRainIntensity(cur.type), weatherUtils.estimateRainIntensity(nxt and nxt.type or cur.type), t * t)
  return cur.type, (nxt and nxt.type or cur.type), t, rain
end

local wet, water = 0, 0
local function setStatic(wtype)
  local r = weatherUtils.estimateRainIntensity(wtype)
  wet, water = r, math.sqrt(r)
end
setStatic(baseType)

local lastSess, prog = -1, 0
local sim = ac.getSim()
function script.update(dt)
  sim = ac.getSim()
  local race = isRace(sim)
  if sim.currentSessionIndex ~= lastSess then
    lastSess = sim.currentSessionIndex
    prog = 0
    setStatic(race and phases[1].type or baseType)
  end

  if not race then
    -- essais et qualifs : meteo fixe du plan
    conditions.currentType, conditions.upcomingType, conditions.transition = baseType, baseType, 0
    conditions.rainIntensity = weatherUtils.estimateRainIntensity(baseType)
    conditions.rainWetness, conditions.rainWater = wet, water
  else
    local p = nil
    if link then
      if link.f1eMeteoTick ~= lastTick then lastTick = link.f1eMeteoTick; tickAge = 0 else tickAge = tickAge + dt end
      if tickAge < 3 then p = link.f1eMeteoProgress end
    end
    if p == nil and sim.isSessionStarted then p = localProgress(sim) end
    p = p or prog
    if not sim.isSessionStarted then p = 0 end
    local dp = math.max(0, p - prog)
    prog = math.max(prog, p)
    local ct, ut, tr, rain = target(prog)
    conditions.currentType, conditions.upcomingType, conditions.transition = ct, ut, tr
    conditions.rainIntensity = rain
    -- film d'eau et flaques : montent vite sous la pluie, sechent lineairement apres
    local wt, at = rain, math.sqrt(rain)
    if wet < wt then wet = wet + (wt - wet) * math.min(1, dp * GROW) else wet = math.max(wt, wet - DRY * dp) end
    if water < at then water = water + (at - water) * math.min(1, dp * GROW * 0.8) else water = math.max(at, water - DRY * dp) end
    conditions.rainWetness, conditions.rainWater = wet, water
  end
  weatherUtils.setRoadTemperature(conditions)
  ac.debug('f1e meteo', string.format('course=%s avancement=%.3f pluie=%.3f film=%.3f flaques=%.3f', tostring(race), prog, conditions.rainIntensity, wet, water))
  ac.setConditionsSet2(conditions)
end
