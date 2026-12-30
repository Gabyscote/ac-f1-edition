-- Essai automatique : entrer pour de vrai sur le serveur avec IA et mesurer les voitures. Temporaire, jamais livre.
local E = {}
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_serveur_'
local out, sim, t, V, last, seance, tent, fini = {}, ac.getSim(), 0, {}, 0, -1, 0, false
local function say(...) out[#out + 1] = string.format('%7.1f ', t) .. string.format(...) io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local function image(n) ac.makeSimpleScreenshot(ac.ScreenshotFormat.JPG, function(e, d) if d then io.save(DIR .. n .. '.jpg', d) end end) end
local function bilan(tag)
  for i = 0, sim.carsCount - 1 do local c, v = ac.getCar(i), V[i]
    if c and v then say('%s v%d %s connecte=%s tours=%d meilleur=%.2f vmax=%.0f sauts=%d (max %.1f m) arrets=%.0fs hors=%.0fs contacts=%d place=%d stand=%s', tag, i, tostring(ac.getDriverName(i)), tostring(c.isConnected), c.lapCount, (c.bestLapTimeMs or 0) / 1000, v.vmax, v.sauts, v.saut, v.arret, v.hors, v.chocs, c.racePosition, tostring(c.isInPitlane)) end
  end
end
local function mesure(dt)
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i)
    if c and c.isConnected and c.isActive then
      local v = V[i] or { vmax = 0, sauts = 0, saut = 0, arret = 0, hors = 0, chocs = 0 } V[i] = v
      local p = c.position:clone()
      if v.p then local d = (p - v.p):length() local att = math.max(c.speedKmh, v.s) / 3.6 * dt
        if d > att * 1.6 + 0.4 then v.sauts = v.sauts + 1 v.saut = math.max(v.saut, d - att) if v.sauts <= 3 then say('saut v%d : %.1f m au lieu de %.1f, %.0f km/h, stand=%s', i, d, att, c.speedKmh, tostring(c.isInPitlane)) end end end
      v.p, v.s, v.vmax = p, c.speedKmh, math.max(v.vmax, c.speedKmh)
      if sim.isSessionStarted and not c.isInPitlane then
        if c.speedKmh < 5 then v.arret = v.arret + dt end
        if (c.wheelsOutside or 0) >= 4 then v.hors = v.hors + dt end
      end
    end
  end
  for i = 0, sim.carsCount - 1 do for j = i + 1, sim.carsCount - 1 do local a, b = V[i], V[j]
    if a and b and a.p and b.p and not ac.getCar(i).isInPitlane then local k = i * 100 + j
      local d = (a.p - b.p):length() if d < 1.9 and not a[k] then a[k] = true a.chocs, b.chocs = a.chocs + 1, b.chocs + 1 say('contact v%d v%d : %.1f m', i, j, d) elseif d > 6 then a[k] = nil end end end end
end
function E.fin()
  local maj = script.update
  script.update = function(dt)
    maj(dt) t = t + dt
    if fini then return end
    if sim.currentSessionIndex ~= seance then
      if seance >= 0 then bilan('fin seance ' .. seance) end
      seance = sim.currentSessionIndex V = {} E.debut = t E.img = 0
      local s = ac.getSession(seance) say('=== seance %d type=%s voitures=%d en ligne=%s serveur=%s physique=%s', seance, tostring(s and s.type), sim.carsCount, tostring(sim.isOnlineRace), tostring(ac.getServerName()), tostring(physics.allowed()))
    end
    if sim.isInMainMenu then tent = tent + dt if tent > 2 then tent = 0 say('prendre la piste : %s', tostring(ac.tryToStart(true))) end return end
    if not E.auto then E.auto = true say('pilote auto : %s', tostring(pcall(physics.setCarAutopilot, true))) image('piste') end
    mesure(dt)
    local s = ac.getSession(seance) local course = s and s.type == ac.SessionType.Race
    -- a l'arret, on regarde une IA pour voir si elle avance sans a-coups
    if t - E.debut > 15 and not E.vue then E.vue = true ac.focusCar(3) ac.setCurrentCamera(ac.CameraMode.Drivable) end
    if t - E.debut > 20 + 25 * E.img and E.img < 4 then E.img = E.img + 1 image('s' .. seance .. '_' .. E.img) end
    if t - last > 60 then last = t bilan('point') end
    if course and sim.isSessionStarted then if (E.course or 0) > 4 and not E.stand then E.stand = true say("retour au stand : %s", tostring(ac.tryToTeleportToPits())) end E.course = (E.course or 0) + dt end
    if (E.course or 0) > 660 or t > 1500 then fini = true bilan('fin') say('FIN') ac.shutdownAssettoCorsa() end
  end
end
return E
