-- Essai automatique du retour en arriere dans la vraie appli. Temporaire : pose par essai.js, jamais livre.
local M = {}
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_retour_'
local out, main, wasMain, pal = {}, false, false, 0
local function say(...) out[#out + 1] = string.format('%8.2f ', os.preciseClock()) .. string.format(...); io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local vraie, bouton, saveV = ac.getCar, ac.ControlButton, ac.saveCarStateAsync
-- le joueur est conduit par le pilote automatique ; l'appli doit croire que c'est gaby qui conduit
local moi = setmetatable({}, { __index = function(_, k) if k == 'isAIControlled' then return false end return vraie(0)[k] end })
ac.getCar = function(i) if i == 0 then return moi end return vraie(i) end
ac.ControlButton = function(id, d)
  if not id:find('Retour en arriere', 1, true) then return bouton(id, d) end
  return { down = function() return main end, pressed = function() local p = main and not wasMain; wasMain = main; return p end, boundTo = function() return 'J' end, control = function() end }
end
local gd, gu = ac.isControllerGearDownPressed, ac.isControllerGearUpPressed
ac.isControllerGearDownPressed = function() return pal < 0 end
ac.isControllerGearUpPressed = function() return pal > 0 end
local nRec, tRec = 0, 0
ac.saveCarStateAsync = function(...) nRec = nRec + 1; local t = os.preciseClock(); saveV(...); tRec = tRec + os.preciseClock() - t end

local function dmg(c) local t = {}; for k = 0, 4 do t[#t + 1] = string.format('%.0f', c.damage[k]) end return table.concat(t, ',') end
local function etat(tag)
  local c = vraie(0)
  say('%s : moi vit=%.0f rap=%d rpm=%.0f ess=%.2f pneu=%.0f moteur=%.0f degats=%s tours=%d/%d spl=%.4f chrono=%d place=%d restants=%s ecran=%s', tag, c.speedKmh, c.gear, c.rpm, c.fuel, c.wheels[0].tyreCoreTemperature, c.engineLifeLeft, dmg(c), c.lapCount, Retour.laps(0, c), c.splinePosition, c.lapTimeMs, c.racePosition, tostring(Retour.left()), tostring(Retour.on))
end
local function lentes(tag)
  local l, sim = {}, ac.getSim()
  for i = 0, sim.carsCount - 1 do local c = vraie(i); if c.speedKmh < 25 then l[#l + 1] = string.format('%d(%.0f km/h, spl %.3f, rap %d, moteur %.0f, stand %s)', i, c.speedKmh, c.splinePosition, c.gear, c.engineLifeLeft, tostring(c.isInPitlane)) end end
  say('%s : %d voitures sous 25 km/h : %s', tag, #l, table.concat(l, ' ; '))
end
local mes = {}
local function mesure(cle, dt, n) local m = mes[cle] or { n = 0, s = 0, max = 0 }; mes[cle] = m; m.n, m.s, m.max = m.n + 1, m.s + dt, math.max(m.max, dt); if dt > 0.025 then m.l = (m.l or 0) + 1 end end
local function photo(n) pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. n .. '.jpg', d) else say('photo refusee : %s', tostring(err)) end end) end

-- deroule : une coroutine ; attend(s) rend la main pendant s secondes de jeu
local t = 0
local function attend(s) local f = t + s; while t < f do coroutine.yield() end end
local function jusque(f, max) local m = t + max; while not f() do if t > m then return false end coroutine.yield() end return true end
local function appui() main = true attend(0.1) main = false attend(0.1) end
local pos
nLignes = 0
local function note() pos = {}; for i = 0, ac.getSim().carsCount - 1 do pos[i] = vraie(i).position:clone() end end
local function bouge() local m = 0; for i, p in pairs(pos) do m = math.max(m, (vraie(i).position - p):length()) end return m end
local function suivi(tag) for _, s in ipairs({ 1, 4, 10, 15 }) do attend(s); etat(tag .. ' +' .. s); lentes(tag .. ' +' .. s) end end
-- rapport, regime et vie du moteur de toutes les voitures, image par image juste apres le depart : seulement ce qui parait anormal
local suivre = 0
local function rapports(dt)
  if Retour.on then suivre = 1.5 elseif suivre > 0 then suivre = suivre - dt end
  if suivre <= 0 then return end
  for i = 0, ac.getSim().carsCount - 1 do
    local c = vraie(i)
    if (c.rpmLimiter or 0) > 0 and c.rpm > c.rpmLimiter * 1.02 and nLignes < 150 then nLignes = nLignes + 1; say('surregime v%d ecran=%s : %.0f tr/min (limite %.0f) rap=%d vit=%.0f vie=%.0f', i, tostring(Retour.on), c.rpm, c.rpmLimiter, c.gear, c.speedKmh, c.engineLifeLeft) end
  end
end
local engage, vie = physics.engageGear, physics.setCarEngineLife
physics.engageGear = function(i, g) if nLignes < 300 then nLignes = nLignes + 1; local c = vraie(i); say('rapport remis v%d : %d vers %d, %.0f tr/min, %.0f km/h', i, c.gear, g, c.rpm, c.speedKmh) end return engage(i, g) end
physics.setCarEngineLife = function(i, l) if nLignes < 300 then nLignes = nLignes + 1; say('vie moteur remise v%d : %.0f vers %.0f', i, vraie(i).engineLifeLeft, l) end return vie(i, l) end
M.rapports = rapports
local function deroule()
  attend(0.2); physics.setCarAutopilot(true); say('pilote automatique'); attend(50)
  if vraie(0).isInPitlane or vraie(0).speedKmh < 25 then etat('RATE : ma voiture ne roule pas'); attend(1); ac.shutdownAssettoCorsa() return end
  etat('avant'); lentes('avant')
  say('=== 1. bouton'); appui(); attend(0.5); etat('ecran ouvert'); note(); attend(2); say('voitures figees : la plus deplacee a bouge de %.2f m', bouge()); photo('1_maintenant')
  pal = -1 attend(1.6) pal = 0; attend(0.3); etat('recule de 8 s'); note(); attend(2); say('tenues 2 s : %.2f m', bouge()); photo('2_recule')
  appui(); attend(1.5); photo('3_decompte'); say('repart : %s', tostring(jusque(function() return not Retour.on end, 10))); suivi('apres 1')
  say('=== 4. par-dessus la ligne'); local n = vraie(0).lapCount
  if jusque(function() return vraie(0).lapCount > n end, 150) then attend(1.5); etat('ligne passee'); appui(); attend(0.3); pal = -1 attend(1) pal = 0; attend(0.2); etat('recule de 5 s'); appui(); jusque(function() return not Retour.on end, 10); suivi('apres 4') end
  -- 2 : vrai choc, la voiture est lancee vers le mur
  say('=== 2. crash')
  jusque(function() return vraie(0).speedKmh > 200 end, 90); etat('avant choc')
  local c = vraie(0); physics.setCarAutopilot(false); physics.setCarVelocity(0, c.side * 45 + c.look * 45)
  local ok = jusque(function() return Retour.on end, 12); etat(ok and 'ecran ouvert tout seul' or 'PAS OUVERT')
  if not ok then appui() pal = -1 attend(1.5) pal = 0 end
  attend(1); photo('4_crash'); physics.setCarAutopilot(true); appui(); jusque(function() return not Retour.on end, 10); suivi('apres 2')
  say('=== 3. moteur'); etat('avant panne'); physics.setCarEngineLife(0, 0)
  ok = jusque(function() return Retour.on end, 8); etat(ok and 'ecran ouvert tout seul' or 'PAS OUVERT')
  if not ok then appui() pal = -1 attend(1.5) pal = 0 end
  attend(1); photo('5_moteur'); appui(); jusque(function() return not Retour.on end, 10); suivi('apres 3')
  -- 5 : remonte sans arret pendant 5 s, pour la fluidite
  attend(20); say('=== 5. aller-retour'); appui(); pal = -1 attend(4.5) pal = 1 attend(4.5) pal = 0; attend(0.3); etat('revenu a maintenant'); appui(); jusque(function() return not Retour.on end, 10); suivi('apres 5')
  for k, m in pairs(mes) do say('image %s : moyenne %.1f ms, pire %.0f ms, %d au-dessus de 25 ms sur %d', k, m.s / m.n * 1000, m.max * 1000, m.l or 0, m.n) end
  say('enregistrement : %.3f ms par voiture', tRec / math.max(1, nRec) * 1000)
  say('FIN'); attend(1); ac.shutdownAssettoCorsa()
end
function M.fin()
  local maj, co, lance, avant = script.update, coroutine.create(deroule), false, 0
  script.update = function(dt)
    local sim = ac.getSim()
    if not sim.isSessionStarted and not lance then lance = true; say('voitures=%d physique=%s reset=%s', sim.carsCount, tostring(physics.allowed()), tostring(ac.isCarResetAllowed())); pcall(ac.tryToStart, true) end
    local n = nRec
    maj(dt)
    if not sim.isSessionStarted or sim.isPaused then return end
    t = t + dt
    M.rapports(dt)
    if t % 1 < dt then physics.setAIPitStopRequest(0, false) end
    if t > 10 then mesure(Retour.on and 'pendant l\'ecran' or avant > 0 and 'juste apres un enregistrement' or 'normale', dt) end
    avant = nRec > n and 1 or 0
    if coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co); if not ok then say('ERREUR ESSAI %s', tostring(err)); ac.shutdownAssettoCorsa() end end
  end
end
return M
