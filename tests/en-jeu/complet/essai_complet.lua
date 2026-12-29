-- Course lancee par le launcher : la voiture du joueur roule en pilote automatique, le jeu se ferme comme pour gaby. Temporaire, jamais livre.
local M = {}
local F = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_complet_journal.log'
local out, t = {}, 0
local function say(...) out[#out + 1] = string.format('%8.1f ', t) .. string.format(...); io.save(F, table.concat(out, '\n')) end
function M.fin()
  local maj, ses, tent, pil, tours, fini, dern = script.update, -1, 0, false, 0, nil, 0
  script.update = function(dt)
    local sim, me = ac.getSim(), ac.getCar(0)
    t = t + dt
    if sim.currentSessionIndex ~= ses then
      ses = sim.currentSessionIndex; pil = false; tours = me.lapCount
      local s = ac.getSession(ses)
      say('=== seance %d type=%s voitures=%d tours=%s duree=%s menu=%s', ses, tostring(s and s.type), sim.carsCount, tostring(s and s.laps), tostring(s and s.durationMinutes), tostring(sim.isInMainMenu))
    end
    maj(dt)
    tent = tent + dt
    if tent > 1 then
      tent = 0
      if sim.isInMainMenu then if t - dern > 8 then say('prendre la piste %s', tostring(ac.tryToStart(true))) end pil = false
      elseif not pil and sim.isSessionStarted then pil = true; dern = t; physics.setCarAutopilot(true); say('pilote automatique, P%d', me.racePosition) end
    end
    if me.lapCount ~= tours then tours = me.lapCount; say('tour %d : %.3f s, P%d', tours, me.previousLapTimeMs / 1000, me.racePosition) end
    local R = package.loaded['relais']
    local course = ac.getSession(ses).type == ac.SessionType.Race and sim.isSessionStarted
    if course then M.c = (M.c or 0) + dt end
    if (M.c or 0) > 180 and not M.arret and R and tonumber((AI_CFG or {}).RELAY or 1) ~= 0 then M.arret = true; say('arret demande') ; pcall(physics.setAIPitStopRequest, 0, true) end
    local nom, pit, on = ac.getDriverName(0), me.isInPitlane, Depart and Depart.on
    if nom ~= M.nom then M.nom = nom say('pilote au volant : %s', tostring(nom)) end
    if pit ~= M.pit then M.pit = pit say('voie des stands %s, essence %.1f', tostring(pit), me.fuel) end
    if pit then
      local cle = string.format('box=%s vite=%s', tostring(me.isInPit), me.speedKmh < 1 and 'arret' or 'roule')
      if cle ~= M.cle then M.cle = cle say('stand : %s, relais mate=%s', cle, tostring(R and R.mate)) end
    end
    if (M.c or 0) > 330 and not M.arret2 then M.arret2 = true; say('arret 2 demande'); pcall(physics.setAIPitStopRequest, 0, true) end
    if on ~= M.on then M.on = on say('depart lance %s, P%d, %.0f km/h, tour %d', tostring(on), me.racePosition, me.speedKmh, me.lapCount) end
    if me.isRaceFinished and not fini then fini = t; say('ARRIVEE P%d', me.racePosition) end
    -- fin de course : le bouton, la cinematique, les pages du classement, puis quitter
    if fini and Terminer and Terminer.wanted() and t > fini + 25 and not M.bouton then M.bouton = true; say('bouton pour terminer') Terminer.go() end
    if Final and Final.on then
      if not M.pages then M.pages = t; say('classement final') end
      local k = math.floor((t - M.pages) / 4)
      if k ~= (M.page or 0) then M.page = k; if k < 5 then Final.turn(1) say('page %d', k + 1) elseif k == 5 then say('finir la course') Final.go() end end
    end
    if fini and t > fini + 240 or t > 1500 then say('fermeture forcee'); t = -1e9; ac.shutdownAssettoCorsa() end
  end
end
return M
