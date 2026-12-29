-- Releve d'une course d'IA dans le vrai jeu : position et commandes de chaque voiture deux fois par seconde, contacts, photos des attaques.
-- Temporaire : pose par essai.js, jamais livre.
local M = {}
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_ia_'
local out, lignes, bloc, t, tCsv, photos, foto = {}, {}, 0, 0, 0, 0, nil
local function say(...) out[#out + 1] = string.format('%8.2f ', t) .. string.format(...); io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local function vider() if #lignes > 0 then bloc = bloc + 1; io.save(DIR .. string.format('%03d.csv', bloc), table.concat(lignes, '\n')); lignes = {} end end
local function e(i) return Combat and Combat.etat(i) or {} end
local function releve(sim)
  for i = 0, sim.carsCount - 1 do
    local c, s = ac.getCar(i), e(i)
    lignes[#lignes + 1] = string.format('%.2f,%d,%d,%.5f,%.1f,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%s,%.2f,%s,%.1f,%s,%d,%d', t, i, c.lapCount, c.splinePosition, c.speedKmh, c.position.x, c.position.z, c.localVelocity.x, c.localVelocity.z, c.gas, c.brake,
      s.mode or '-', s.off or 0, tostring(s.cible or '-'), s.prud or 1, s.gaz and tostring(s.gaz) or '-', c.racePosition, (c.isInPitlane and 1 or 0) + (c.isRaceFinished and 2 or 0) + ((c.wheelsOutside or 0) > 3 and 4 or 0))
  end
end
local vus = {}
function M.fin()
  ac.onCarCollision(-1, function(i)
    local a = ac.getCar(i); local j = a.collidedWith - 1
    local k = math.min(i, j) * 100 + math.max(i, j)
    if t - (vus[k] or -99) < 4 then return end
    vus[k] = t
    local b = j >= 0 and ac.getCar(j)
    say('choc %d avec %s : %.0f et %s km/h, spl %.4f, modes %s et %s', i, j >= 0 and tostring(j) or 'mur', a.speedKmh, b and string.format('%.0f', b.speedKmh) or '-', a.splinePosition, tostring(e(i).mode), tostring(e(j).mode))
  end)
  local maj, lance, fini, pilote = script.update, false, nil, false
  script.update = function(dt)
    local sim = ac.getSim()
    if not sim.isSessionStarted and not lance then lance = true; say('voitures=%d physique=%s longueur=%.0f', sim.carsCount, tostring(physics.allowed()), sim.trackLengthM); pcall(ac.tryToStart, true) end
    maj(dt)
    if not sim.isSessionStarted or sim.isPaused then return end
    t = t + dt; tCsv = tCsv + dt
    if t > 1 and not pilote then pilote = true; physics.setCarAutopilot(true); say('pilote automatique') end
    if tCsv >= 0.5 then tCsv = 0; releve(sim) end
    if #lignes >= 2400 then vider() end
    -- photo de six attaques, a hauteur de l'autre voiture
    if not foto and photos < 6 then
      for i = 1, sim.carsCount - 1 do if e(i).mode == 'attaque' and e(i).duree and e(i).duree > 1 and not fini then foto = { i = i, a = t + 1.2 }; pcall(ac.focusCar, i); pcall(ac.setCurrentCamera, ac.CameraMode.Drivable); break end end
    elseif foto and t > foto.a then
      photos = photos + 1; local n, i = photos, foto.i
      pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(_, d) if d then io.save(DIR .. 'attaque_' .. n .. '_voiture_' .. i .. '.jpg', d) end end)
      foto = nil
    end
    if not fini then for i = 0, sim.carsCount - 1 do if ac.getCar(i).isRaceFinished then fini = t; say('premier arrive : %d', i) break end end end
    if (fini and t > fini + 25) or t > 1200 then
      local r = Combat and Combat.stats or {}
      say('FIN attaques=%s reussies=%s renonce=%s defenses=%s cote=%s evite=%s contacts=%s contactsMoi=%s signe=%s', tostring(r.attaques), tostring(r.reussies), tostring(r.renonce), tostring(r.defenses), tostring(r.cote), tostring(r.evite), tostring(r.contacts), tostring(r.contactsMoi), tostring(Combat and Combat.memo.signe))
      vider(); if Combat then Combat.reset() end
      t = -1e9; setTimeout(function() ac.shutdownAssettoCorsa() end, 1)
    end
  end
end
return M
