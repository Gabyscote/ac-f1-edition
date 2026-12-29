-- Essai automatique de la mise en grille : adversaires transparents et sans contact, cadre, radar, relance. Temporaire : pose par essai.js, jamais livre.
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
else say('contacts suivis : %s', tostring(pcall(function() physics.disableCarCollisions = function(i, v) sans[i] = v or nil; return couper(i, v) end end))) end
local function photo(n) pcall(ac.makeSimpleScreenshot, ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. 'grille_' .. n .. '.jpg', d) else say('photo refusee : %s', tostring(err)) end end) end
local function etat(tag)
  local G, me, l, n = require('grille'), vraie(0), {}, 0
  for _ in pairs(sans) do n = n + 1 end
  for i = 1, ac.getSim().carsCount - 1 do local c = vraie(i); l[#l + 1] = string.format('%d:%.0fkm/h,%.1fm%s', i, c.speedKmh, (c.position - me.position):length(), c.isRetired and ',ABANDON' or '') end
  local r = G.done or G.now
  say('%s : vit=%.0f spl=%.4f formation=%s relance=%s fantomes=%s sans contact=%d silhouettes=%s panne=%s note=%s avance=%s cote=%s angle=%s | %s', tag, me.speedKmh, me.splinePosition, tostring(Formation.on), tostring(Formation.restart), tostring(G.any()), n, tostring(G.drawn), tostring(G.broken),
    r and r.note or '-', r and string.format('%.2f', r.along) or '-', r and string.format('%.2f', r.side) or '-', r and string.format('%.1f', r.angle) or '-', table.concat(l, ' '))
end
local function attend(s) local f = t + s; while t < f do coroutine.yield() end end
local function jusque(f, max, chaque, tag) local m, n = t + max, t + (chaque or 1e9); while not f() do if t > m then return false end if t >= n then n = n + chaque; etat(tag) end coroutine.yield() end return true end
local function reste() return (cases[0] - vraie(0).position):dot(vraie(0).look) end

local function deroule()
  local G, me = require('grille'), vraie(0)
  physics.setCarAutopilot(true); attend(3); etat('parti')
  say('fantomes : %s', tostring(jusque(G.any, 400, 15, 'tour'))); attend(0.5); etat('fantomes'); photo('1_fantomes')
  -- un adversaire pose dans la voiture du joueur : rien ne doit bouger
  local v = me.speedKmh
  physics.setAICarPosition(11, me.position + me.look * 1.0, -me.look); physics.setCarVelocity(11, me.velocity)
  local pire = 0
  for k = 1, 40 do coroutine.yield(); pire = math.max(pire, math.abs(me.speedKmh - v)); v = me.speedKmh; if k % 10 == 0 then say('superposees %d : ecart=%.2f m, touchee=%s, vit=%.0f', k, (vraie(11).position - me.position):length(), tostring(me.collidedWith), me.speedKmh) end end
  say('superposition : plus gros saut de vitesse %.1f km/h', pire); photo('2_superposees')
  physics.setAITopSpeed(0, 80)
  say('pres de la case : %s', tostring(jusque(function() return (cases[0] - me.position):length() < 90 end, 120, 2, 'approche'))); photo('3_approche')
  physics.setCarAutopilot(false)
  local f, vu = t + 40, false
  while t < f and not G.done do
    local d, s = reste(), me.speedKmh / 3.6
    local but = d > 0.3 and math.sqrt(2 * 3 * (d - 0.3)) or 0
    if d < 25 and not vu then vu = true; photo('4_radar'); etat('radar') end
    if s > but + 0.3 then physics.forceUserBrakesFor(0.1, math.min(1, 0.15 + (s - but) * 0.25)) elseif d > 0.8 and s < 3 then physics.engageGear(0, 1); physics.forceUserThrottleFor(0.1, 0.2) end
    coroutine.yield()
  end
  physics.forceUserBrakesFor(0, 0); etat('gare'); attend(0.5); photo('5_note')
  say('relance : %s', tostring(jusque(function() return Formation.restart end, 60, 2, 'attente'))); etat('relance')
  -- le temps ne compte que seance partie : la suite est donc apres le vrai depart
  jusque(function() return not Formation.restart end, 60); physics.setCarAutopilot(true); etat('vrai depart'); photo('6_depart')
  for _, s in ipairs({ 1, 4, 10, 20 }) do attend(s); etat('course +' .. s) end
  photo('7_course')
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
    if coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co); if not ok then say('ERREUR ESSAI %s', tostring(err)); ac.shutdownAssettoCorsa() end end
  end
end
return M
