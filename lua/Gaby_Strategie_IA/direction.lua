-- Direction de course : drapeaux jaunes localises (essais, qualifs, course) et voiture de securite virtuelle (course seulement)
-- Gabyscote & Claude, 2026
--
-- Avant, Nuzzis FIA App sortait une VSC des qu'une voiture roulait sous 16 km/h pendant 7,5 s, ou qu'elle soit, et mettait cette voiture
-- a la retraite. Elle bloquait aussi les drapeaux jaunes d'AC (drapeau vert force) en essais et en qualifs. Maintenant c'est ici que tout se decide :
--   1) une voiture arretee = drapeau jaune a cet endroit, et rien d'autre ;
--   2) VSC seulement si la piste reste vraiment bouchee (voir C.vsc*), avec un nombre limite par course.
--   3) drapeau bleu : voiture sur le point de prendre un tour, ou classe plus rapide en endurance. Les IA doublees levent un peu le pied.
-- Nuzzi (corrige par le launcher, marque F1E_DC) execute la VSC decidee ici et montre ses drapeaux bleus ; la ou il ne tourne pas (sprint,
-- endurance, course perso), ce module le fait.
--
-- D.track est l'etat lu par l'ingenieur (radioCtx.track) :
--   mode 'green'|'vsc'|'sc'|'red', phase nil|'on'|'ending', label 'VSC'|'FCY', limit km/h, left s avant le vert, where texte de l'endroit,
--   blue = { car = index, name } quand tu as un drapeau bleu (course, la ou Nuzzi ne s'en occupe pas),
--   yellows = { { id, s, sector, turn, name, where, cars = {index}, double, ahead = metres devant le joueur } }
local D = {}

local C = {
  stopSpeed = 16,       -- km/h : en dessous, la voiture est consideree comme arretee
  goSpeed = 40,         -- km/h : au dessus, elle est repartie
  yellowAfter = 2.5,    -- s a l'arret avant le jaune (un tete-a-queue rattrape ne compte pas)
  zone = 350,           -- m : les voitures arretees plus pres que ca forment un seul incident
  linger = 2,           -- s de jaune en plus une fois la zone degagee
  flagAhead = 1500,     -- m : drapeau agite dans le HUD quand l'incident est a moins que ca devant toi
  raceQuiet = 15,       -- s apres le depart avant les premiers jaunes
  vscQuiet = 45,        -- s apres le depart avant une VSC possible
  vscOne = 12,          -- s : une seule voiture, mais arretee SUR la piste
  vscTwo = 9,           -- s : deux voitures, dont une sur la piste
  vscThree = 6,         -- s : trois voitures ou plus au meme endroit
  vscGap = 180,         -- s minimum entre deux VSC
  vscMin = 20, vscMax = 75, -- duree (s) avant l'annonce de la fin
  clearRace = 20,       -- s a l'arret avant l'abandon d'une IA (course)
  clearFree = 25,       -- ... avant son retour au stand, d'ou elle repart (essais et qualifs)
  blueOn = 1.2,         -- s : drapeau bleu quand la voiture qui double est plus pres que ca (45 m au moins)
  blueOff = 2,          -- s : fin du drapeau si elle retombe plus loin
  blueLap = 0.75,       -- gaz max d'une IA qui se fait prendre un tour (valeur de Nuzzi)
  blueClass = 0.9,      -- ... d'une IA doublee par une classe plus rapide : elle garde presque son rythme
}
D.config = C

local S = nil
local function newTrack() return { mode = 'green', phase = nil, yellows = {} } end
D.track = newTrack()
D.cfg = nil

local function store(k, v)
  if S.pub[k] ~= v then S.pub[k] = v; pcall(ac.store, 'gabyStrat.' .. k, v) end
end

-- remet les voitures bridees par ce module en vitesse normale
local function release(i)
  if S.capped[i] and i > 0 then
    pcall(physics.setAITopSpeed, i, 1e9)
    pcall(physics.setAIThrottleLimit, i, 1)
    pcall(physics.setAICaution, i, 1)
  end
  S.capped[i] = nil
end

-- l'accelerateur de cette voiture est-il deja limite ici (VSC, drapeau bleu) ?
function D.tient(i) return S.capped[i] ~= nil or S.blue[i] ~= nil end

-- « aucun drapeau » rend la main au jeu mais laisse le dernier affiche (jaune ou bleu jusqu'a l'arrivee, vu en jeu) :
-- on remet donc le vert, puis on rend la main au passage suivant. Quand Nuzzi tourne, il garde le vert comme lui.
local function clearFlag(nuzzi)
  pcall(physics.overrideRacingFlag, ac.FlagType.Start)
  return not nuzzi
end

function D.reset()
  local rendre = false
  if S then
    for i in pairs(S.capped) do release(i) end
    for i in pairs(S.blue) do if i > 0 then pcall(physics.setAIThrottleLimit, i, 1) end end
    for i in pairs(S.out) do pcall(physics.setGentleStop, i, false); pcall(physics.setAIThrottleLimit, i, 1) end
    rendre = S.rendre or false
    if S.flag then rendre = clearFlag(S.nuzziSeen) end
  end
  S = { t = 0, acc = 0, cars = {}, out = {}, inc = {}, nextId = 1, pub = {}, capped = {}, blue = {}, blueT = {}, rendre = rendre, pace = {}, vsc = nil, vscCount = 0, vscEnd = -999, vmax = 0, flag = false, ack = nil, ackT = -99, nuzziSeen = false }
  D.track = newTrack()
  store('dcVsc', 0); store('dcText', '')
end

-- cfg : reglages du launcher (f1e_ia.ini) ; nil = partie qui ne vient pas d'AC Paddock, Nuzzi reprend la main
function D.configure(cfg)
  D.cfg = cfg
  D.reset()
  store('dc', cfg and 1 or 0)
end

-- ---------- endroit ----------
local function sectorOf(sim, s)
  local n, valid = 1, 0
  pcall(function()
    local sp = sim.lapSplits
    for k = 0, #sp - 1 do
      local v = sp[k]
      if v and v > 0.001 and v < 0.999 then valid = valid + 1; if s >= v then n = n + 1 end end
    end
  end)
  if valid == 0 then return math.min(3, math.floor(s * 3) + 1) end -- circuit sans intermediaires : trois tiers
  return n
end
-- nom du virage dans les donnees du circuit : numero (« Turn 10 », « T10 », « Virage 10 ») et/ou nom
function D.parseTurn(txt)
  txt = tostring(txt or ''):gsub('^%s+', ''):gsub('%s+$', '')
  if txt == '' then return nil, nil end
  local low = txt:lower()
  if low:match('^sect[eo][ur]r?%s*%d*$') or low:match('^s%s*%d+$') then return nil, nil end
  local a, b, num = low:find('^turns?%s*(%d+)')
  if not a then a, b, num = low:find('^virage%s*(%d+)') end
  if not a then a, b, num = low:find('^corner%s*(%d+)') end
  if not a then a, b, num = low:find('^curva%s*(%d+)') end
  if not a then a, b, num = low:find('^t%s*(%d+)') end
  if not a then a, b, num = low:find('^(%d+)$') end
  if not a then return nil, txt end
  local rest = txt:sub(b + 1):gsub('^[%s%-:,%.%(]+', ''):gsub('[%s%)]+$', '')
  if #rest < 3 or rest:match('^[%d%s%-/]+$') then rest = nil end
  return tonumber(num), rest
end
local function placeOf(sim, s)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  local turn, name
  -- au point de l'accident, sinon le virage le plus proche a moins de 200 m
  for _, d in ipairs({ 0, -60, 60, -120, 120, -200, 200 }) do
    local ok, txt = pcall(ac.getTrackSectorName, (s + d / L) % 1)
    if ok then turn, name = D.parseTurn(txt) end
    if turn or name then break end
  end
  local sec = sectorOf(sim, s)
  local where = 'secteur ' .. sec
  if turn then where = where .. ', virage ' .. turn .. (name and ' (' .. name .. ')' or '') elseif name then where = where .. ', ' .. name end
  return sec, turn, name, where
end

D.placeOf = placeOf

local function gapM(a, b, L) local d = math.abs(a - b) % 1; return math.min(d, 1 - d) * L end

-- ---------- voitures arretees ----------
local function watchCars(dt, sim, race, scCar, clear)
  local ghost = tonumber(D.cfg.MPGHOST or -1) or -1
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar and i ~= ghost and c.isActive ~= false then
      local st = S.cars[i]
      if not st then st = { t = 0, moved = false }; S.cars[i] = st end
      if S.out[i] then pcall(physics.setAIThrottleLimit, i, 0); pcall(physics.setGentleStop, i, true) end -- abandon : elle reste au stand
      if c.isInPitlane or c.isInPit or c.isRaceFinished then st.t = 0; st.moved = false
      else
        local v = c.speedKmh
        if v > S.vmax and v < 420 then S.vmax = v end
        if v > C.goSpeed then st.t = 0; st.moved = true
        elseif v < C.stopSpeed and st.moved then st.t = st.t + dt end
        st.s = c.splinePosition % 1
        st.on = (c.wheelsOutside or 0) <= 2
        -- IA coincee. En course : abandon, degats gardes. En essais et en qualifs : retour au stand, d'ou elle peut repartir.
        if clear and i > 0 and c.isAIControlled ~= false and st.t > (race and C.clearRace or C.clearFree) then
          st.t = 0; st.moved = false
          if race then S.out[i] = true end
          pcall(physics.teleportCarTo, i, ac.SpawnSet.Pits, race == true)
          ac.log('[F1E direction] ' .. tostring(ac.getDriverName(i)) .. ' coincee : ' .. (race and 'abandon' or 'renvoyee aux stands'))
        end
      end
    end
  end
end

local function updateIncidents(sim)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  for _, e in ipairs(S.inc) do e.cars = {}; e.tMax = 0; e.on = false; e.ai = 0 end
  for i = 0, sim.carsCount - 1 do
    local st = S.cars[i]
    if st and st.t >= C.yellowAfter then
      local best
      for _, e in ipairs(S.inc) do local g = gapM(e.s, st.s, L); if g <= C.zone and (not best or g < best.g) then best = { e = e, g = g } end end
      local e = best and best.e
      if not e then
        e = { id = S.nextId, s = st.s, cars = {}, tMax = 0, on = false, ai = 0 }
        S.nextId = S.nextId + 1
        e.sector, e.turn, e.name, e.where = placeOf(sim, st.s)
        S.inc[#S.inc + 1] = e
        ac.log('[F1E direction] drapeau jaune : ' .. e.where)
      end
      e.cars[#e.cars + 1] = i
      -- le joueur leve un jaune, mais ne declenche jamais une VSC a lui seul
      if i > 0 then e.ai = e.ai + 1; e.tMax = math.max(e.tMax, st.t); if st.on then e.on = true end end
      e.seen = S.t
    end
  end
  for k = #S.inc, 1, -1 do if S.t - (S.inc[k].seen or 0) > C.linger then table.remove(S.inc, k) end end
end

-- ---------- VSC ----------
local function maxVsc(ses)
  if ses and not ses.isTimedRace and (ses.laps or 0) > 0 then return math.max(1, math.min(3, math.ceil(ses.laps / 25))) end
  return math.min(4, 1 + math.floor(((ses and ses.durationMinutes) or 30) / 45))
end
local function nearEnd(sim, ses)
  if not ses then return false end
  if ses.isTimedRace or (ses.laps or 0) <= 0 then return (sim.sessionTimeLeft or 1e9) < 120000 end
  return (sim.leaderLapCount or 0) - (Tour and Tour.on and 1 or 0) >= ses.laps - 1
end
-- l'incident merite-t-il une VSC ?
function D.blocked(e)
  if e.ai >= 3 then return e.tMax >= C.vscThree end
  if not e.on then return false end -- hors de la piste : le jaune suffit
  if e.ai == 2 then return e.tMax >= C.vscTwo end
  return e.ai == 1 and e.tMax >= C.vscOne
end
local function updateVsc(sim, ses)
  local v = S.vsc
  local finished = nearEnd(sim, ses) and (ac.getCar(0) or {}).isRaceFinished
  if v then
    local age = S.t - v.t0
    if v.ending then
      if S.t >= v.ending or finished then S.vsc = nil; S.vscEnd = S.t; ac.log('[F1E direction] ' .. v.label .. ' terminee, drapeau vert') end
      return
    end
    local busy = false
    for _, e in ipairs(S.inc) do if e.ai > 0 then busy = true end end
    if finished or age >= C.vscMax or (age >= C.vscMin and not busy) then v.ending = S.t + 8 + math.random() * 5 end
    return
  end
  if tonumber(D.cfg.VSC or 0) ~= 1 or S.t < C.vscQuiet or S.t - S.vscEnd < C.vscGap or S.vscCount >= maxVsc(ses) or nearEnd(sim, ses) then return end
  for _, e in ipairs(S.inc) do
    if D.blocked(e) then
      local cat = tostring(D.cfg.CAT or '')
      local fcy = cat == 'endurance' or cat == 'gt'
      -- endurance : full course yellow a 80 km/h ; monoplaces : environ la moitie de la vitesse de pointe vue en course
      local limit = fcy and 80 or math.max(100, math.min(160, math.floor(S.vmax * 0.5 / 10 + 0.5) * 10))
      S.vsc = { t0 = S.t, where = e.where, label = fcy and 'FCY' or 'VSC', limit = limit }
      S.vscCount = S.vscCount + 1
      ac.log('[F1E direction] ' .. S.vsc.label .. ' : piste bouchee ' .. e.where .. ' (' .. e.ai .. ' voiture(s), ' .. math.floor(e.tMax) .. ' s)')
      return
    end
  end
end

-- Nuzzi applique-t-il la VSC dans cette seance ? (il compte les images ou il a lu nos ordres)
local function nuzziRuns()
  local a = ac.load('gabyStrat.dcAck')
  if a ~= nil and a ~= S.ack then
    if S.ack ~= nil then S.ackT = S.t; S.nuzziSeen = true end
    S.ack = a
  end
  return S.t - S.ackT < 1
end
-- sinon : meme methode que lui (vitesse de pointe, gaz limites), avec une descente progressive pour que le peloton ne se percute pas
local function applyLimit(dt, sim, scCar)
  local v = S.vsc
  if not v or nuzziRuns() then
    for i in pairs(S.capped) do release(i) end
    return
  end
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar then
      if c.isInPitlane or c.isInPit or c.isRaceFinished then release(i)
      else
        local cap = S.capped[i] or math.max(v.limit, c.speedKmh)
        cap = math.max(v.limit, cap - 30 * dt)
        S.capped[i] = cap
        if i > 0 then
          pcall(physics.setAICaution, i, 2)
          pcall(physics.setAITopSpeed, i, cap)
          pcall(physics.setAIThrottleLimit, i, c.speedKmh > cap + 4 and 0 or 0.75)
        elseif c.speedKmh > cap + 7 then pcall(physics.forceUserThrottleFor, dt + 0.05, 0) end
      end
    end
  end
end

-- ---------- drapeaux bleus (course) ----------
local function classOf(i) local s = tostring(D.cfg.CLS or ''); return s:sub(i + 1, i + 1) end
local function lapped(a, b) -- b a-t-elle au moins un tour d'avance sur a, qu'elle rattrape ?
  return (b.lapCount or 0) >= 1 and (b.lapCount + b.splinePosition) - ((a.lapCount or 0) + a.splinePosition) > 0.5
end
local function updateBlue(sim, scCar)
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  local ghost = tonumber(D.cfg.MPGHOST or -1) or -1
  local on = not S.vsc and not nuzziRuns() and not (ac.load('gabyStrat.sc') == 1)
  local run = {}
  for i = 0, on and sim.carsCount - 1 or -1 do
    local c = ac.getCar(i)
    if c and i ~= scCar and i ~= ghost and c.isActive ~= false and not (c.isInPitlane or c.isInPit or c.isRaceFinished) and c.speedKmh > C.goSpeed then
      run[#run + 1] = { i = i, c = c, s = c.splinePosition % 1, cls = classOf(i) }
      -- rythme de chaque classe : meilleur tour vu en course
      local t, cl = c.bestLapTimeMs or 0, classOf(i)
      if t > 0 and cl ~= '' and t < (S.pace[cl] or 1e9) then S.pace[cl] = t end
    end
  end
  local new = {}
  for _, a in ipairs(run) do
    local best
    for _, b in ipairs(run) do
      if a ~= b then
        local gap = ((a.s - b.s) % 1) * L -- metres entre b et la voiture devant elle, a
        local old = S.blue[a.i] and S.blue[a.i].by == b.i
        local v = b.c.speedKmh / 3.6
        if gap < math.max(45, v * (old and C.blueOff or C.blueOn)) and (not best or gap < best.gap) then
          local pa, pb = S.pace[a.cls], S.pace[b.cls]
          local faster = a.cls ~= b.cls and pa and pb and pb < pa * 0.985
          -- meme classe : un tour de retard ; autre classe : seulement si elle est plus rapide
          if faster or (a.cls == b.cls and lapped(a.c, b.c)) then best = { by = b.i, gap = gap, limit = faster and C.blueClass or C.blueLap } end
        end
      end
    end
    -- sur la ligne, le tour change un instant avant la position : un retard doit durer pour compter
    local seen = S.blueT[a.i]
    if not best then S.blueT[a.i] = nil
    elseif not seen or seen.by ~= best.by then S.blueT[a.i] = { by = best.by, t = S.t }; best = nil
    elseif S.t - seen.t < 0.4 then best = nil end
    new[a.i] = best
  end
  for i in pairs(S.blue) do if not new[i] and i > 0 and not S.capped[i] then pcall(physics.setAIThrottleLimit, i, 1) end end
  for i, b in pairs(new) do if i > 0 then pcall(physics.setAIThrottleLimit, i, b.limit) end end
  S.blue = new
end

-- ---------- etat publie ----------
local function publish(sim, race)
  local T = D.track
  local L = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  local me = ac.getCar(0)
  local ys = {}
  for _, e in ipairs(S.inc) do
    local ahead = me and math.floor(((e.s - me.splinePosition) % 1) * L) or nil
    ys[#ys + 1] = { id = e.id, s = e.s, sector = e.sector, turn = e.turn, name = e.name, where = e.where, cars = e.cars, double = #e.cars >= 2 or (e.on and e.tMax > 6) or false, ahead = ahead }
  end
  table.sort(ys, function(a, b) return (a.ahead or 0) < (b.ahead or 0) end)
  T.yellows = ys
  local v = S.vsc
  T.mode = v and 'vsc' or 'green'
  T.phase = v and (v.ending and 'ending' or 'on') or nil
  T.label, T.limit, T.where = v and v.label or nil, v and v.limit or nil, v and v.where or nil
  T.left = v and v.ending and math.max(0, v.ending - S.t) or nil
  -- bandeau du HUD
  local txt = ''
  if v then
    txt = (v.label == 'FCY' and 'FULL COURSE YELLOW' or 'VIRTUAL SAFETY CAR') .. (v.ending and ' · FIN IMMINENTE' or ' · ' .. v.limit .. ' KM/H')
  elseif ys[1] then
    local y = ys[1]
    txt = (y.double and 'DOUBLE JAUNE' or 'DRAPEAU JAUNE') .. ' · SECTEUR ' .. y.sector .. (y.turn and ' · VIRAGE ' .. y.turn or y.name and ' · ' .. y.name:upper() or '')
    if #ys > 1 then txt = txt .. ' · +' .. (#ys - 1) end
  end
  store('dcText', txt)
  store('dcLimit', v and v.limit or 0)
  store('dcVsc', v and (v.ending and 2 or 1) or 0)
  -- drapeau jaune d'AC : seulement quand l'incident est devant toi (Nuzzi s'occupe du drapeau pendant sa VSC)
  local want = v ~= nil
  if not want and me and not me.isInPitlane and not me.isInPit and not me.isRaceFinished then
    for _, y in ipairs(ys) do if y.ahead and y.ahead < C.flagAhead and not (#y.cars == 1 and y.cars[1] == 0) then want = true end end
  end
  -- le jaune passe avant le bleu
  local blue = race and S.blue[0]
  T.blue = blue and { car = blue.by, name = tostring(ac.getDriverName(blue.by) or '') } or nil
  want = want and ac.FlagType.Caution or blue and ac.FlagType.FasterCar or false
  if want ~= S.flag then
    S.flag = want
    if want then pcall(physics.overrideRacingFlag, want) else S.rendre = clearFlag(S.nuzziSeen and race) end
  end
  -- sans le HUD CMRT, le lieu s'affiche en message
  if txt ~= S.lastTxt then
    S.lastTxt = txt
    if txt ~= '' and not ac.isLuaAppRunning('CMRT-Complete-HUD') then pcall(ac.setMessage, 'Direction de course', txt) end
  end
end

-- opts : { race, scCar, clear = degager aussi les IA coincees en course (sinon slowCarsUpdate s'en charge) }
function D.update(dt, sim, opts)
  if S.rendre then S.rendre = false; pcall(physics.overrideRacingFlag, ac.FlagType.None) end
  if not D.cfg then return end
  if sim.isPaused or sim.isReplayActive then return end
  local race = opts.race
  if race and not sim.isSessionStarted then return end
  S.t = S.t + dt
  S.acc = S.acc + dt
  if S.acc < 0.1 then return end
  local step = S.acc; S.acc = 0
  if race and S.t < C.raceQuiet then return end
  watchCars(step, sim, race, opts.scCar or -1, opts.clear or not race)
  updateIncidents(sim)
  if race then updateVsc(sim, ac.getSession(sim.currentSessionIndex)) end
  if race then updateBlue(sim, opts.scCar or -1) end
  publish(sim, race)
  if race then applyLimit(step, sim, opts.scCar or -1) end
end

D.reset()
-- « Recommencer la session » : tout repart de zero
pcall(function() ac.onSessionStart(function() D.reset() end) end)

return D
