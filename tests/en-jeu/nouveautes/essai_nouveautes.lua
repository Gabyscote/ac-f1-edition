-- Essai automatique du tour de formation, des problemes a gerer et des arrets aux stands dans la vraie appli. Temporaire : pose par essai.js, jamais livre.
local M = {}
local APP = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/'
local DIR = APP .. 'essai_nouveautes_'
local out, t = {}, 0
local function say(...) out[#out + 1] = string.format('%8.2f ', t) .. string.format(...); io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local genre = (io.load(APP .. 'f1e_ia.ini', '') or ''):match('ESSAI=(%a+)') or 'depasse'
-- le joueur est conduit par le pilote automatique ; l'appli doit croire que c'est gaby qui conduit
local vraie = ac.getCar
local moi = setmetatable({}, { __index = function(_, k) if k == 'isAIControlled' then return false end return vraie(0)[k] end })
ac.getCar = function(i) if i == 0 then return moi end return vraie(i) end

local cases, poses, sauves, touche = {}, {}, 0, false
local function ecart(i) return cases[i] and (vraie(i).position - cases[i]):length() or -1 end

-- fonctions du jeu appelees par nos modules : on les note au passage
local save, load = ac.saveCarStateAsync, ac.loadCarState
ac.saveCarStateAsync = function(cb, i) return save(function(err, d) if d then sauves = sauves + 1 elseif err then say('ETAT REFUSE voiture %s : %s', tostring(i), tostring(err)) end return cb(err, d) end, i) end
ac.loadCarState = function(a, b, f, n, i)
  local av, c = ecart(i), vraie(i)
  local v, laps = c.speedKmh, c.lapCount
  local ok = load(a, b, f, n, i)
  poses[i] = (poses[i] or 0) + 1
  if poses[i] <= 3 then say('replacee %d (fois %d) : retour=%s, elle etait a %.1f m, %.0f km/h, tours=%d', i, poses[i], tostring(ok), av, v, laps) end
  if i == 0 then touche = true end
  return ok
end
local appels, demandes = {}, 0
local function espion(nom)
  local ok, f = pcall(function() return physics[nom] end)
  if not ok or not f then return say('physics.%s absente', nom) end
  local mis = pcall(function() physics[nom] = function(...) appels[nom] = (appels[nom] or 0) + 1 return f(...) end end)
  if not mis then say('physics.%s : pas suivie', nom) end
end
for _, n in ipairs({ 'setCarPosition', 'setAICarPosition', 'setCarVelocity', 'lockUserGearboxFor', 'setCarRestrictor', 'setCarDRS', 'forceUserThrottleFor' }) do espion(n) end
local function appel(n) return appels[n] or 0 end
local dits, Radio = {}, require('radio')
local function suivreRadio() if Radio.push and not dits.f then dits.f = Radio.push; Radio.push = function(p, parts, ...) say('radio : %s', tostring(parts and parts[1] and parts[1].f)); return dits.f(p, parts, ...) end end end

local function etat(tag)
  local c = vraie(0)
  say('%s : moi vit=%.0f rap=%d rpm=%.0f gaz=%.2f frein=%.2f ess=%.2f pneu=%.0f moteur=%.0f bride=%s drs=%s tours=%d spl=%.4f chrono=%d place=%d case=%.2f m stand=%s/%s formation=%s', tag, c.speedKmh, c.gear, c.rpm, c.gas, c.brake, c.fuel, c.wheels[0].tyreCoreTemperature,
    c.engineLifeLeft, tostring(c.restrictor), tostring(c.drsActive), c.lapCount, c.splinePosition, c.lapTimeMs, c.racePosition, ecart(0), tostring(c.isInPit), tostring(c.isInPitlane), tostring(Formation.on))
end
local function toutes(tag)
  local l = {}
  for i = 0, ac.getSim().carsCount - 1 do local c = vraie(i); l[#l + 1] = string.format('%d:%.0fkm/h,%.1fm,P%d,t%d,r%d,%.0ftr,g%.2f,f%.2f%s%s%s', i, c.speedKmh, ecart(i), c.racePosition, c.lapCount, c.gear, c.rpm, c.gas, c.brake, (c.engineLifeLeft or 1000) < 990 and string.format(',MOTEUR %.0f', c.engineLifeLeft) or '', c.isRetired and ',ABANDON' or '', c.isInPitlane and ',STAND' or '') end
  say('%s : %s', tag, table.concat(l, '  '))
end
local function photo(n) pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. n .. '.jpg', d) else say('photo refusee : %s', tostring(err)) end end) end
local function attend(s) local f = t + s; while t < f do coroutine.yield() end end
local function jusque(f, max, chaque, tag) local m, n = t + max, t + (chaque or 1e9); while not f() do if t > m then return false end if t >= n then n = n + chaque; etat(tag); toutes(tag) end coroutine.yield() end return true end

-- le joueur se gare seul : freine a 3 m/s2 pour s'arreter devant sa case
local function gare()
  local me = vraie(0)
  physics.setAITopSpeed(0, 90)
  jusque(function() local d = cases[0] - me.position; return Formation.on and me.splinePosition > 0.8 and d:length() < 90 end, 240, 10, 'formation')
  etat('je reprends la main'); physics.setCarAutopilot(false)
  local f = t + 30
  while t < f and not touche do
    local d = (cases[0] - me.position):dot(me.look)
    local v = me.speedKmh / 3.6
    local but = d > 0.8 and math.sqrt(2 * 3 * (d - 0.8)) or 0
    if v > but + 0.3 then physics.forceUserBrakesFor(0.1, math.min(1, 0.15 + (v - but) * 0.25)) elseif d > 1.5 and v < 4 then physics.engageGear(0, 1); physics.forceUserThrottleFor(0.1, 0.25) end
    if d <= 0.8 and v < 0.3 then break end
    coroutine.yield()
  end
  physics.forceUserBrakesFor(0, 0); etat('gare')
end

-- plusieurs facons de tenir puis de relancer une IA, dans la meme course (essai « depasse ») : la 1 est celle de l'appli
local function methodes()
  local tient, relance, fait = Formation.hold, Formation.wake, {}
  local function m(i) return i <= 4 and 1 or i <= 6 and 2 or i <= 8 and 3 or 4 end
  Formation.hold = function(i)
    local k = genre == 'depasse' and m(i) or 1
    if k == 2 then physics.setAITopSpeed(i, 0); physics.setAIThrottleLimit(i, 0)   -- vitesse limitee a zero
    elseif k == 3 then physics.setAIStopCounter(i, 1)                              -- arret demande a l'IA
    else tient(i) end
  end
  Formation.wake = function(i)
    local k = genre == 'depasse' and m(i) or 1
    fait[i] = (fait[i] or 0) + 1; say('relance %d (fois %d, methode %d)', i, fait[i], k)
    if k == 1 then return relance(i) end
    physics.setAITopSpeed(i, 1000); physics.setAIThrottleLimit(i, 1); physics.setAIStopCounter(i, 0)
    if k == 4 or fait[i] > 1 then physics.engageGear(i, 1) end
    if fait[i] > 1 then relance(i) end
  end
end

local function deroule()
  methodes()
  suivreRadio()
  say('depart demande %d fois', demandes)
  say('genre=%s voitures=%d etats notes=%d formation=%s', genre, ac.getSim().carsCount, sauves, tostring(Formation.on))
  physics.setCarAutopilot(true); attend(3); etat('parti'); toutes('parti'); photo(genre .. '_1_tour')
  if genre == 'gare' then gare()
  else say('case atteinte : %s', tostring(jusque(function() return touche end, 300, 10, 'formation'))); physics.setCarAutopilot(false) end
  attend(0.3); etat('en place'); toutes('en place'); photo(genre .. '_2_place')
  -- les feux partent quand tout le monde est pose
  local n = 0
  while Formation.on and n < 90 do attend(1); n = n + 1; etat('attente'); if n % 3 == 1 then toutes('attente') end photo(genre .. '_3_feux' .. n) end
  physics.setCarAutopilot(true); say('VERT apres %d s, setCarPosition=%d setAICarPosition=%d', n, appel('setCarPosition'), appel('setAICarPosition'))
  for _, s in ipairs({ 1, 2, 3, 5, 10 }) do attend(s); etat('vert +' .. s); toutes('vert +' .. s) end
  if genre == 'gare' then
    -- arret au stand : un ecrou coince a coup sur
    say('=== stand'); Stands.roll = function() return 'coince', 4 end
    physics.setCarAutopilot(false); physics.teleportCarTo(0, ac.SpawnSet.Pits); attend(1); etat('au stand'); attend(3); etat('arret'); photo('gare_4_stand')
    for k = 1, 20 do physics.engageGear(0, 1); physics.forceUserThrottleFor(0.6, 0.6, 'max'); attend(0.5); if k % 2 == 0 then etat('repart ' .. k / 2 .. ' s, retenue=' .. string.format('%.1f', Stands.hold)) end end
    return
  end
  say('=== moteur chaud'); Pepins.config.heatUp = 15
  say('commence : %s', tostring(jusque(function() return Pepins.on end, 90, 15, 'avant'))); etat('debut'); photo('depasse_4_chauffe')
  for _ = 1, 9 do attend(5); etat('chauffe') end
  photo('depasse_5_chauffe'); Pepins.config.slowCool = 2; Pepins.config.liftCool = 2; Pepins.config.heatUp = 400
  say('fini : %s, bride posee %d fois', tostring(jusque(function() return not Pepins.on end, 60, 10, 'refroidit')), appel('setCarRestrictor')); attend(1); etat('apres')
  say('=== boite'); Pepins.configure({ PEPIN = 'boite', PEPIN_AT = 0.01, LAPS = 12 }); appels.lockUserGearboxFor = 0
  jusque(function() return Pepins.on end, 70); photo('depasse_6_boite')
  for _ = 1, 4 do attend(8); etat('boite, blocages=' .. appel('lockUserGearboxFor')) end
  say('=== drs'); Pepins.configure({ PEPIN = 'drs', PEPIN_AT = (vraie(0).lapCount + vraie(0).splinePosition + 0.1) / 12, LAPS = 12, DRSLAP = 1 }); say('drs present=%s', tostring(vraie(0).drsPresent))
  jusque(function() return Pepins.on end, 70); photo('depasse_7_drs')
  local f, vu = t + 60, 0
  while t < f do if vraie(0).drsActive then vu = vu + 1 end if not vraie(0).drsActive and vraie(0).speedKmh > 180 then physics.setCarDRS(0, true) end coroutine.yield() end
  say('drs vu ouvert %d images, coupe %d fois', vu, appel('setCarDRS')); etat('drs')
end
function M.fin()
  local maj, co, lance = script.update, coroutine.create(function() deroule(); toutes('fin'); say('FIN'); attend(1); ac.shutdownAssettoCorsa() end), false
  script.update = function(dt)
    local sim = ac.getSim()
    if not sim.isSessionStarted then
      if not lance then lance = 0; say('voitures=%d physique=%s', sim.carsCount, tostring(physics.allowed())) end
      -- redemande chaque seconde : au premier essai « gare », un seul appel n'avait pas suffi
      lance = lance + dt; if lance >= 1 then lance = 0; demandes = demandes + 1; pcall(ac.tryToStart, true) end
      if demandes == 15 then photo('attente_depart'); demandes = demandes + 1 end
      for i = 0, sim.carsCount - 1 do cases[i] = vraie(i).position:clone() end
    end
    maj(dt)
    if not sim.isSessionStarted or sim.isPaused then return end
    t = t + dt
    if coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co); if not ok then say('ERREUR ESSAI %s', tostring(err)); ac.shutdownAssettoCorsa() end end
  end
end
return M
