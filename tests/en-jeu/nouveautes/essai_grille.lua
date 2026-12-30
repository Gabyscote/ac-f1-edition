-- Essai automatique de la mise en grille : adversaires sans contact ranges sur leur case, cadre, radar, nos feux, depart sans relance. Temporaire : pose par essai.js, jamais livre.
local M = {}
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/essai_nouveautes_'
local out, t, demandes = {}, 0, 0
local function say(...) out[#out + 1] = string.format('%8.2f ', t) .. string.format(...); io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local vraie = ac.getCar
-- conduit par le pilote automatique, mais l'appli doit croire que c'est gaby
local moi = setmetatable({}, { __index = function(_, k) if k == 'isAIControlled' then return false end return vraie(0)[k] end })
ac.getCar = function(i) if i == 0 then return moi end return vraie(i) end
local cases, sans = {}, {}
local couper = physics.disableCarCollisions
if not couper then say('physics.disableCarCollisions ABSENTE')
else say('contacts suivis : %s', tostring(pcall(function() physics.disableCarCollisions = function(i, v) if v and not sans[i] and M.bouchon then M.bouchon(i) end; sans[i] = v or nil; return couper(i, v) end end))) end
local function photo(n) pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. 'grille_' .. n .. '.jpg', d) else say('photo refusee : %s', tostring(err)) end end) end
local function etat(tag)
  local G, me, l, n = require('grille'), vraie(0), {}, 0
  for _ in pairs(sans) do n = n + 1 end
  for i = 1, ac.getSim().carsCount - 1 do local c = vraie(i); l[#l + 1] = string.format('%d:%.0fkm/h,%.1fm%s', i, c.speedKmh, (c.position - me.position):length(), c.isRetired and ',ABANDON' or '') end
  local r = G.done or G.now
  say('%s : vit=%.0f spl=%.4f formation=%s fantomes=%s sans contact=%d panne=%s note=%s avance=%s cote=%s angle=%s | %s', tag, me.speedKmh, me.splinePosition, tostring(Formation.on), tostring(G.any()), n, tostring(G.broken),
    r and r.note or '-', r and string.format('%.2f', r.along) or '-', r and string.format('%.2f', r.side) or '-', r and string.format('%.1f', r.angle) or '-', table.concat(l, ' '))
end
local function attend(s) local f = t + s; while t < f do coroutine.yield() end end
local function jusque(f, max, chaque, tag) local m, n = t + max, t + (chaque or 1e9); while not f() do if t > m then return false end if t >= n then n = n + chaque; etat(tag) end coroutine.yield() end return true end
local AVANCE = tonumber((io.load(ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/f1e_ia.ini') or ''):match('AVANCE=(%-?[%d%.]+)')) or 0 -- m devant (+) ou derriere (-) la case
local function reste() return AVANCE + (cases[0] - vraie(0).position):dot(vraie(0).look) end

-- cadre : coins calcules et resultat de chaque dessin
local boite, dessins = nil, {}
do
  local G = require('grille')
  local ouvrir = G.open
  G.open = function(s) local b = ouvrir(s); if b then boite = b; say('cadre ouvert : case=%s devant=%s a=%.2f b=%.2f mid=%.2f', tostring(b.pos), tostring(b.f), b.a, b.b, b.mid); for k, p in ipairs(b.p) do say('  coin %d = %s (hauteur / case %.2f)', k, tostring(p), p.y - b.pos.y) end end return b end
  local quad = render.shaderedQuad
  say('dessin suivi : %s', tostring(pcall(function() render.shaderedQuad = function(q) local v = quad(q); local k = 'mur' .. tostring(q.values.gWall) .. '=' .. tostring(v); dessins[k] = (dessins[k] or 0) + 1; return v end end)))
end
-- vues exterieures, l'une apres l'autre, sans arreter la conduite
local vues, cam, fv = {}, nil, 0
local function vue(n, pos, cible) vues[#vues + 1] = { n = n, pos = pos, cible = cible } end
local function filme()
  local v = vues[1]
  if not v then return end
  if not cam then local why; cam, why = ac.grabCamera('essai grille'); fv = 0; if not cam then say('camera refusee : %s', tostring(why)); table.remove(vues, 1) return end end
  local p, c = v.pos(), v.cible()
  cam.transform.position, cam.transform.look, cam.transform.up, cam.fov, cam.ownShare = p, (c - p):normalize(), vec3(0, 1, 0), 55, 1
  fv = fv + 1
  if fv == 6 then photo(v.n) elseif fv >= 16 then table.remove(vues, 1); fv = 0; if #vues == 0 then cam:dispose(); cam = nil end end
end
local function autour(i, a, l, h) return function() local c = vraie(i); return c.position + c.look * a + c.side * l + vec3(0, h, 0) end end
local function surCase(a, l, h) return function() return boite.pos + boite.f * a + boite.left * l + vec3(0, h, 0) end end
-- parti dernier (essai.js ... 12) : contacts actifs pendant tout le tour, ma voiture suit de loin et ne touche a rien ; tout ce qui arrive aux IA est note
local dernier, arret, dit, retire, bouchons = false, {}, {}, {}, 0
local function ou(i) local c = vraie(i); return string.format('voiture %d : spl=%.4f vit=%.0f, a %.0f m de moi', i, c.splinePosition, c.speedKmh, (c.position - vraie(0).position):length()) end
M.bouchon = function(i)
  if boite or not Formation.on then return end
  say('TRAVERSABLE en plein tour, %s, arretee depuis %.1f s', ou(i), arret[i] or 0)
  bouchons = bouchons + 1
  if bouchons <= 3 then vue('0_bouchon_' .. bouchons, autour(i, -14, 7, 6), autour(i, 0, 0, 0)) end
end
-- bouchon provoque (essai.js ... 12 1) : les deux premieres IA sont retenues 8 s au premier virage serre ; le peloton doit repartir
local provoque, retenues = (io.load(ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/f1e_ia.ini') or ''):find('BOUCHON=1', 1, true) ~= nil, nil
local function bloque()
  if not provoque then return end
  local s = vraie(1).splinePosition
  if not retenues and t > 15 and s > 0.38 and s < 0.5 then retenues = t + 8; say('BOUCHON PROVOQUE : voitures 1 et 2 retenues 8 s, %s', ou(1)) end
  if retenues and t < retenues then physics.setCarVelocity(1, vec3()); physics.setCarVelocity(2, vec3()) elseif retenues then provoque = false; say('voitures 1 et 2 relachees') end
end
local function guette(dt)
  if not Formation.on then return end
  bloque()
  for i = 0, ac.getSim().carsCount - 1 do
    local c = vraie(i)
    local w = c.collidedWith
    if w ~= -1 and t - (dit[i .. '/' .. w] or -9) > 1 then say('contact %s avec %s, %s', boite and '(mise en grille)' or 'EN PLEIN TOUR', w == 0 and 'le decor' or 'la voiture ' .. (w - 1), ou(i)) end
    if w ~= -1 then dit[i .. '/' .. w] = t end
    if c.speedKmh < 5 and t > 5 then
      local a = (arret[i] or 0) + dt
      if a >= 1 and (arret[i] or 0) < 1 and not boite then say('arretee, %s', ou(i)) end
      arret[i] = a
    else
      if (arret[i] or 0) >= 1 and not boite then say('repart apres %.1f s, %s', arret[i], ou(i)) end
      arret[i] = 0
    end
    if c.isRetired and not retire[i] then retire[i] = true; say('ABANDON, %s', ou(i)) end
  end
end
-- le joueur reste derriere la voiture partie juste devant lui, comme dans un vrai tour de formation
local suivre = true
local function rang()
  if not suivre then return end
  local L, me, c = ac.getSim().trackLengthM, vraie(0), vraie(3)
  if dernier then
    -- 45 m derriere la derniere IA qui roule encore
    local pres = 1e9
    c = nil
    for i = 1, ac.getSim().carsCount - 1 do
      local v = vraie(i)
      local e = (v.splinePosition - me.splinePosition) % 1 * L
      if not v.isRetired and (arret[i] or 0) < 4 and e < L / 2 and e < pres then pres, c = e, v end
    end
    physics.setAITopSpeed(0, c and math.max(0, math.min(110, c.speedKmh + (pres - 45) * 1.2)) or 60)
    return
  end
  local d = ((c.splinePosition - me.splinePosition + 0.5) % 1 - 0.5) * L
  physics.setAITopSpeed(0, math.max(25, math.min(130, c.speedKmh + (d - 30) * 1.2)))
end

local function deroule()
  local G, me = require('grille'), vraie(0)
  -- un carambolage pendant le tour empeche de juger la mise en grille : pas de contact jusque-la, puis ma voiture redevient solide
  dernier = me.racePosition == ac.getSim().carsCount
  say('place de depart %d, contacts %s', me.racePosition, dernier and 'actifs' or 'coupes jusqu\'a la mise en grille')
  if not dernier then for i = 0, ac.getSim().carsCount - 1 do pcall(couper, i, true) end end
  physics.setCarAutopilot(true); attend(3); etat('parti')
  do local s = ac.getSim(); say('heure de la scene : %02d:%02d', s.timeHours, s.timeMinutes) end
  say('fantomes : %s', tostring(jusque(function() return boite and G.any() or not Formation.on end, 400, 10, 'tour') and boite ~= nil));
  if not boite then error('pas de mise en grille : essai annule') end
  if not dernier then say('ma voiture solide : %s', tostring(pcall(couper, 0, false))) end attend(0.5); etat('fantomes'); photo('1_fantomes')
  if not dernier then
    -- un adversaire pose dans la voiture du joueur : rien ne doit bouger
    local v = me.speedKmh
    local p11, l11 = vraie(11).position:clone(), vraie(11).look:clone()
    physics.setAICarPosition(11, me.position + me.look * 1.0, -me.look); physics.setCarVelocity(11, me.velocity)
    local pire = 0
    for k = 1, 40 do coroutine.yield(); pire = math.max(pire, math.abs(me.speedKmh - v)); v = me.speedKmh; if k % 10 == 0 then say('superposees %d : ecart=%.2f m, touchee=%s, vit=%.0f', k, (vraie(11).position - me.position):length(), tostring(me.collidedWith), me.speedKmh) end end
    say('superposition : plus gros saut de vitesse %.1f km/h', pire); photo('2_superposees')
    vue('2b_dehors', autour(0, -10, 5, 4), autour(0, 0, 0, 0.5)); attend(0.5)
    -- l'intrus retourne d'ou il vient, sinon il se gare trop tot et declenche la relance
    physics.setAICarPosition(11, p11, -l11)
    attend(1.5)
  end
  say('pres de la case : %s', tostring(jusque(function() return (cases[0] - me.position):length() < 90 end, 120, 2, 'approche'))); photo('3_approche')
  suivre = false; physics.setAITopSpeed(0, 1000)
  physics.setCarAutopilot(false)
  -- le pilote automatique roule sur la trajectoire, a 4 m de la case : on remet la voiture dans l'axe, comme un joueur qui vise sa case
  jusque(function() return reste() < 60 end, 20)
  physics.setCarPosition(0, boite.pos - boite.f * (dernier and 35 or 45), -boite.f); attend(0.05); physics.setCarVelocity(0, boite.f * 15)
  attend(0.2); etat('dans l\'axe')
  vue('3b_case_de_haut', surCase(-9, 5, 6), surCase(0, 0, 0))
  local f, vu = t + 40, false
  local loin = { 40, 32, 18, 11, 6, 3 }
  while t < f and not G.done do
    local d, s = reste(), me.speedKmh / 3.6
    if loin[1] and d < loin[1] and #vues == 0 then photo('4_cockpit_' .. loin[1] .. 'm'); table.remove(loin, 1) end
    local but = d > 0.3 and math.sqrt(2 * 3 * (d - 0.3)) or 0
    if d < 25 and not vu then vu = true; photo('4_radar'); etat('radar'); vue('4b_derriere', autour(0, -7, 0, 3), surCase(0, 0, 0)); vue('4c_cote', surCase(2, 9, 2.5), surCase(0, 0, 0)) end
    if s > but + 0.3 then physics.forceUserBrakesFor(0.1, math.min(1, 0.15 + (s - but) * 0.25)) elseif d > 0.8 and s < 3 then physics.engageGear(0, 1); physics.forceUserThrottleFor(0.1, 0.2) end
    coroutine.yield()
  end
  physics.forceUserBrakesFor(0, 0); etat('gare'); attend(0.5); photo('5_note'); attend(0.5)
  do local l = {}; for k, n in pairs(dessins) do l[#l + 1] = k .. ' x' .. n end; say('dessins du cadre : %s', table.concat(l, ' ')) end
  vue('5b_devant', surCase(11, -5, 3), surCase(0, 0, 0)); vue('5c_dessus', surCase(-8, 5, 6), surCase(0, 0, 0))
  vue('5z_grille', surCase(-22, 6, 9), surCase(10, 0, 0))
  -- chaque IA doit etre sur sa case, sans abandon, et ma voiture garder ses pneus chauds
  local function rangees(tag)
    local l = {}
    for i = 1, ac.getSim().carsCount - 1 do
      local c, d = vraie(i), vraie(i).position - cases[i]
      l[#l + 1] = string.format('%d:%.1fm(%.1f devant)%s', i, d:length(), d:dot(c.look), c.isRetired and ' ABANDON' or c.isInPitlane and ' STANDS' or '')
    end
    local w = me.wheels[0]
    say('%s, IA a leur case : %s | moi : pneu %.0f deg, usure %.4f, essence %.1f, tour du jeu %d, tour affiche %d', tag, table.concat(l, ' '), w.tyreCoreTemperature, w.tyreWear, me.fuel, me.lapCount, ac.getCar(0).lapCount)
  end
  physics.engageGear(0, 0); attend(1); say('point mort : rapport %d, cadre encore la : %s', me.gear, tostring(G.measure() ~= nil)); photo('5_point_mort')
  local n = 0
  while Formation.on and n < 60 do attend(2); n = n + 1; rangees('attente'); if n % 3 == 0 then photo('5_attente_' .. n) end end
  rangees('VERT'); say('penalite : %s', tostring(ac.load('gabyStrat.pen'))); vue('6_depart_dehors', surCase(-22, 6, 9), surCase(10, 0, 0))
  physics.setCarAutopilot(true); photo('6_depart')
  for _, s in ipairs({ 1, 4, 10, 20 }) do attend(s); etat('course +' .. s) end
  photo('7_course')
  say('premier tour boucle : %s', tostring(jusque(function() return ac.getCar(0).lapCount >= 1 end, 200, 20, 'premier tour'))); attend(1)
  say('tour affiche %d, tour du jeu %d, temps affiche %d, temps du jeu %d, tours de la course %d', ac.getCar(0).lapCount, me.lapCount, ac.getCar(0).previousLapTimeMs, me.previousLapTimeMs, ac.getSession(0).laps)
  attend(4)
end
function M.fin()
  local maj, co, lance, avant = script.update, coroutine.create(function() deroule(); say('FIN'); attend(1); ac.shutdownAssettoCorsa() end), 0, nil
  script.update = function(dt)
    local sim = ac.getSim()
    if not sim.isSessionStarted then
      lance = lance + dt; if lance >= 1 then lance = 0; demandes = demandes + 1; pcall(ac.tryToStart, true) end
      if t == 0 then for i = 0, sim.carsCount - 1 do cases[i] = vraie(i).position:clone() end end
    end
    maj(dt)
    if avant ~= sim.isSessionStarted and t > 0 then etat('seance partie=' .. tostring(sim.isSessionStarted)) end
    avant = sim.isSessionStarted
    if not sim.isSessionStarted or sim.isPaused then return end
    t = t + dt
    local bon, pb = pcall(function() guette(dt); rang(); filme() end); if not bon and not M.dit then M.dit = true; say('ERREUR SUIVI %s', tostring(pb)) end
    if coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co); if not ok then say('ERREUR ESSAI %s', tostring(err)); ac.shutdownAssettoCorsa() end end
  end
end
return M
