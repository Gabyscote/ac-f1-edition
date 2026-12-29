-- Essai automatique des degats dans la vraie appli. Temporaire : pose par essai.js, jamais livre.
-- A lire dans le journal : les roues sont-elles trouvees, un pneu creve revient-il apres un retour, la roue part-elle, l'IA s'arrete-t-elle.
local M = {}
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_degats_'
local out, main, wasMain, pal = {}, false, false, 0
local function say(...) out[#out + 1] = string.format('%8.2f ', os.preciseClock()) .. string.format(...); io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local vraie, bouton, journal = ac.getCar, ac.ControlButton, ac.log
-- le joueur est conduit par le pilote automatique ; l'appli doit croire que c'est gaby qui conduit
local moi = setmetatable({}, { __index = function(_, k) if k == 'isAIControlled' then return false end return vraie(0)[k] end })
ac.getCar = function(i) if i == 0 then return moi end return vraie(i) end
ac.log = function(t) if type(t) == 'string' and (t:find('degats', 1, true) or t:find('retour', 1, true)) then say('appli : %s', t) end return journal(t) end
ac.ControlButton = function(id, d)
  if not id:find('Retour en arriere', 1, true) then return bouton(id, d) end
  return { down = function() return main end, pressed = function() local p = main and not wasMain; wasMain = main; return p end, boundTo = function() return 'J' end, control = function() end }
end
ac.isControllerGearDownPressed = function() return pal < 0 end
ac.isControllerGearUpPressed = function() return pal > 0 end
local function photo(n) pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. n .. '.jpg', d) else say('photo refusee : %s', tostring(err)) end end) end

local t = 0
local function attend(s) local f = t + s; while t < f do coroutine.yield() end end
local function jusque(f, max) local m = t + max; while not f() do if t > m then return false end coroutine.yield() end return true end
local function appui() main = true attend(0.1) main = false attend(0.1) end
local function repart() appui(); return jusque(function() return not Retour.on end, 10) end
local function etat(tag, i)
  i = i or 0
  local c, w = vraie(i), {}
  for k = 0, 3 do local x = c.wheels[k]; w[#w + 1] = string.format('%s susp %.2f %.1f km', x.isBlown and 'CREVE' or 'bon', x.suspensionDamage or -1, x.tyreVirtualKM or -1) end
  say('%s v%d : %.0f km/h, moteur %.0f, stand %s, roue perdue %s, ecran %s | %s', tag, i, c.speedKmh, c.engineLifeLeft, tostring(c.isInPitlane), tostring(Degats.out(i)), tostring(Retour.on), table.concat(w, ' ; '))
end
local function jeter(i, lateral, avant) local c = vraie(i); physics.setCarVelocity(i, c.side * lateral + c.look * avant) end
local dtMax, n, somme = 0, 0, 0
local function deroule()
  attend(0.2); physics.setCarAutopilot(true)
  pcall(function() ac.setCurrentCamera(ac.CameraMode.Drivable); ac.setCurrentDrivableCamera(ac.DrivableCamera.Chase) end)
  for i = 0, ac.getSim().carsCount - 1, 4 do for _, k in ipairs({ 'WHEEL_LF', 'WHEEL_RF', 'WHEEL_LR', 'WHEEL_RR' }) do local r = ac.findNodes('carRoot:' .. i):findNodes(k); say('v%d %s : %d noeuds, %d pieces', i, k, r:size(), r:size() > 0 and r:at(1):getChildrenCount() or 0) end end
  attend(45)
  if vraie(0).isInPitlane or vraie(0).speedKmh < 25 then etat('RATE : ma voiture ne roule pas'); attend(1); ac.shutdownAssettoCorsa() return end
  say('=== 1. pneu creve, puis retour'); etat('avant'); physics.blowTyres(0, 0); attend(1.5); etat('creve'); photo('1_creve'); attend(3); etat('creve +3')
  appui(); pal = -1 attend(1.6) pal = 0; attend(0.3); etat('recule de 8 s (rendu par CSP seul ?)'); repart(); attend(2); etat('reparti'); attend(6); etat('reparti +6')
  say('=== 2. roue arrachee contre le mur')
  jusque(function() return vraie(0).speedKmh > 180 end, 90); etat('avant choc')
  physics.setCarAutopilot(false); jeter(0, 45, 35)
  local ok = jusque(function() return Degats.out(0) end, 3)
  if not ok then say('pas arrachee a 75 km/h : seuil baisse a 15'); Degats.config.levels[2].arrache = 15; jeter(0, 40, 30); ok = jusque(function() return Degats.out(0) end, 4) end
  etat(ok and 'ARRACHEE' or 'PAS ARRACHEE'); photo('2_choc'); attend(0.5); photo('3_choc'); jusque(function() return Retour.on end, 4); etat('ecran'); attend(0.6); photo('4_avant_le_choc')
  pal = 1 attend(2) pal = 0; attend(0.3); photo('5_apres_le_choc'); repart(); attend(1); etat('garde sans la roue'); photo('6_sans_roue')
  attend(6); etat('+6 (doit s\'arreter)'); photo('7_arret'); say('ecran rouvert en boucle : %s', tostring(Retour.on))
  appui(); pal = -1 attend(3.4) pal = 0; attend(0.3); photo('8_remise'); physics.setCarAutopilot(true); repart(); attend(2); etat('reparti'); photo('9_reparti'); attend(10); etat('reparti +10')
  say('=== 3. IA'); Degats.config.levels[2].arrache = 15
  jusque(function() local c = vraie(3); return c.speedKmh > 150 end, 60); jeter(3, 45, 30)
  say('IA : %s', tostring(jusque(function() return Degats.out(3) end, 5))); etat('IA', 3); attend(8); etat('IA +8', 3); attend(25); etat('IA +33 (doit etre au stand)', 3)
  say('=== 4. course normale, 2 min'); Degats.config.levels[2].arrache = 75; attend(120)
  for i = 0, ac.getSim().carsCount - 1 do etat('fin', i) end
  say('image : moyenne %.1f ms, pire %.0f ms', somme / math.max(1, n) * 1000, dtMax * 1000)
  say('FIN'); attend(1); ac.shutdownAssettoCorsa()
end
function M.fin()
  local maj, co, lance = script.update, coroutine.create(deroule), false
  script.update = function(dt)
    local sim = ac.getSim()
    if not sim.isSessionStarted and not lance then lance = true; say('voitures=%d physique=%s', sim.carsCount, tostring(physics.allowed())); pcall(ac.tryToStart, true) end
    maj(dt)
    if not sim.isSessionStarted or sim.isPaused then return end
    t = t + dt
    if t > 10 then n, somme, dtMax = n + 1, somme + dt, math.max(dtMax, dt) end
    if t % 1 < dt then physics.setAIPitStopRequest(0, false) end
    if coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co); if not ok then say('ERREUR ESSAI %s', tostring(err)); ac.shutdownAssettoCorsa() end end
  end
end
return M
