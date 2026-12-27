-- Trace des tours : temps, vitesse, frein et accelerateur tous les ~10 m, pour l'ecran « Où je perds du temps » du launcher.
-- Gabriel Roger & Claude, 2026
--
-- Tous tes tours sont gardes (les 40 derniers et le meilleur), et le meilleur tour de chaque adversaire de ta classe.
-- Un fichier par seance dans data/tours, ecrit quand tu boucles un tour : rien n'est ecrit pendant que tu roules.
-- Le launcher fait tous les calculs (app/lib/tours.js).
local T = {}

local MAX_LAPS = 40
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/data/tours'

T.cfg = nil
local S = nil

local function floor(x) return math.floor(x + 0.5) end
local function str(s) return '"' .. tostring(s or ''):gsub('[%c"\\]', ' ') .. '"' end
local function get(o, k) local ok, v = pcall(function() return o[k] end); if ok then return v end end
local function clsOf(i) local s = tostring(T.cfg.CLS or ''); return s:sub(i + 1, i + 1) end

local function save()
  if not S or not S.dirty or #S.laps == 0 then return end
  S.dirty = false
  local laps, others = {}, {}
  for k, l in ipairs(S.laps) do laps[k] = l.txt end
  for _, o in pairs(S.best) do others[#others + 1] = o.txt end
  local c = T.cfg
  local splits = {} -- debut des secteurs, pour la presentation d'avant-course
  pcall(function() local sp = ac.getSim().lapSplits; for k = 0, #sp - 1 do splits[#splits + 1] = string.format('%.4f', sp[k]) end end)
  io.createDir(DIR)
  io.save(DIR .. '/' .. S.id .. '.json', '{"v":1,"when":' .. S.when .. ',"type":' .. str(S.type) .. ',"track":' .. str(ac.getTrackID()) .. ',"layout":' .. str(ac.getTrackLayout())
    .. ',"len":' .. floor(S.len) .. ',"n":' .. S.n .. ',"splits":[' .. table.concat(splits, ',') .. '],"car":' .. str(ac.getCarID(0)) .. ',"mode":' .. str(c.MODE) .. ',"cat":' .. str(c.CAT)
    .. ',"pos":[' .. (S.pos or '') .. '],"laps":[' .. table.concat(laps, ',\n') .. '],"others":[' .. table.concat(others, ',\n') .. ']}')
end
T.save = save

-- cfg : reglages du launcher (f1e_ia.ini) ; nil = partie qui ne vient pas d'AC Paddock. Appele au debut de chaque seance.
function T.configure(cfg)
  if S then pcall(save) end
  S = nil
  T.cfg = cfg
end

local TYPES = nil
local function begin(sim)
  local ses = ac.getSession(sim.currentSessionIndex)
  local len = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  TYPES = TYPES or { [ac.SessionType.Practice] = 'practice', [ac.SessionType.Qualify] = 'quali', [ac.SessionType.Race] = 'race' }
  local when = os.time()
  -- le chrono du tour lu dans le jeu ; s'il n'existe pas dans cette version de CSP, on compte nous-memes
  S = { id = when .. '_' .. sim.currentSessionIndex, idx = sim.currentSessionIndex, when = when, type = ses and TYPES[ses.type] or 'hotlap', len = len, n = math.max(200, math.min(1200, floor(len / 10))),
    laps = {}, best = {}, cars = {}, clock = 0, native = type(get(ac.getCar(0), 'lapTimeMs')) == 'number', dirty = false }
end

-- tour en cours d'une voiture. p : avancement depuis la ligne (0 a 1), deroule pour ne pas sauter au passage de la ligne
local function newLap(st, s, now)
  st.p = s > 0.5 and s - 1 or s
  st.s, st.t0, st.tp = s, now, nil
  st.k = math.max(0, math.floor(st.p * S.n) + 1) -- prochain point a noter
  st.k0 = st.k
  st.t, st.v, st.b, st.g, st.x = {}, {}, {}, {}, {}
  st.bad, st.pit, st.sc = false, false, false
end

-- complete les quelques points manquants autour de la ligne (elle n'est pas exactement au debut du trace), puis met le tour en texte
local function encode(st, ms)
  local n, step = S.n, S.len / S.n
  local last = st.k - 1
  if st.bad or st.k0 > n * 0.03 or last < n * 0.97 then return nil end
  for k = st.k0 - 1, 0, -1 do
    st.v[k], st.b[k], st.g[k], st.x[k] = st.v[k + 1], st.b[k + 1], st.g[k + 1], st.x[k + 1]
    st.t[k] = st.t[k + 1] - step / math.max(5, st.v[k] / 3.6) * 1000
  end
  for k = last + 1, n do
    st.v[k], st.b[k], st.g[k], st.x[k] = st.v[k - 1], st.b[k - 1], st.g[k - 1], st.x[k - 1]
    st.t[k] = st.t[k - 1] + step / math.max(5, st.v[k] / 3.6) * 1000
  end
  if math.abs(st.t[n] - st.t[0] - ms) > 2500 then return nil end -- le chrono et la trace ne racontent pas le meme tour
  -- temps : ecart avec le point d'avant (plus court a ecrire), sans cumuler les arrondis
  local t, v, b, g, prev = {}, {}, {}, {}, 0
  for k = 0, n do
    local at = floor(st.t[k] - st.t[0])
    t[k + 1] = at - prev; prev = at
    v[k + 1], b[k + 1], g[k + 1] = floor(st.v[k]), floor(st.b[k] * 100), floor(st.g[k] * 100)
  end
  return '"ms":' .. ms .. ',"t":[' .. table.concat(t, ',') .. '],"s":[' .. table.concat(v, ',') .. '],"b":[' .. table.concat(b, ',') .. '],"g":[' .. table.concat(g, ',') .. ']'
end

local function endLap(i, car, st, sim)
  local ms = floor(car.previousLapTimeMs or 0)
  if ms < 20000 then return end
  if i > 0 then
    local old = S.best[i]
    if st.pit or st.sc or old and old.ms <= ms then return end
    local txt = encode(st, ms)
    if not txt then return end
    S.best[i] = { ms = ms, txt = '{"i":' .. i .. ',"name":' .. str(ac.getDriverName(i)) .. ',"car":' .. str(ac.getCarID(i)) .. ',"wet":' .. (st.wet and 1 or 0) .. (tonumber(T.cfg.TMATE or -1) == i and ',"mate":1' or '') .. ',' .. txt .. '}' }
    S.dirty = true
    return
  end
  local txt = encode(st, ms)
  if not txt then return end
  local valid = car.isLastLapValid ~= false
  local ok = valid and not st.pit and not st.sc
  if not S.pos or ok and (not S.bestMs or ms < S.bestMs) then
    -- le trace du circuit : ta trajectoire sur ton meilleur tour, en decimetres
    local p = {}
    for k = 0, S.n do local x = st.x[k]; p[#p + 1] = floor(x[1] * 10); p[#p + 1] = floor(x[2] * 10) end
    S.pos = table.concat(p, ',')
  end
  if ok and (not S.bestMs or ms < S.bestMs) then S.bestMs = ms end
  S.laps[#S.laps + 1] = { ms = ms, ok = ok, txt = '{"lap":' .. car.lapCount .. ',"valid":' .. (valid and 1 or 0) .. ',"pit":' .. (st.pit and 1 or 0) .. ',"sc":' .. (st.sc and 1 or 0) .. ',"wet":' .. (st.wet and 1 or 0)
    .. ',"tyre":' .. str(ac.getTyresName(0, car.compoundIndex)) .. ',' .. txt .. '}' }
  if #S.laps > MAX_LAPS then
    for k, l in ipairs(S.laps) do if not (l.ok and l.ms == S.bestMs) then table.remove(S.laps, k); break end end
  end
  S.dirty = true
  save()
end

local function follow(i, car, sim, neutral)
  local s = (car.splinePosition or 0) % 1
  local st = S.cars[i]
  if not st then S.cars[i] = { lap = car.lapCount, off = true }; return end
  local lapN = car.lapCount
  local now = S.native and car.lapTimeMs or S.clock
  if lapN ~= st.lap then
    if lapN == st.lap + 1 and not st.off then endLap(i, car, st, sim) end
    st.lap = lapN
    st.off = false -- le premier tour vu (depart arrete, sortie des stands) n'est jamais complet : on commence au passage de la ligne
    newLap(st, s, S.native and 0 or now)
  end
  if st.off or st.bad then return end
  local t = now - st.t0
  local ds = s - st.s
  if ds > 0.5 then ds = ds - 1 elseif ds < -0.5 then ds = ds + 1 end
  -- a la ligne, le compteur de tours et le chrono peuvent changer a une image d'ecart : on attend l'autre
  if not st.tp and t > 5000 then st.p, st.s = st.p + ds, s; return end
  if st.tp and t < st.tp and st.p > 0.97 then return end
  -- teleportation, chrono remis a zero sans nouveau tour, ligne passee sans nouveau tour : tour inutilisable
  if math.abs(ds) > 0.03 or st.tp and t < st.tp or st.p + ds > 1.05 then st.bad = true; return end
  local p0, t0 = st.p, st.tp or t
  local p = p0 + ds
  st.p, st.s, st.tp = p, s, t
  if car.isInPitlane then st.pit = true end
  if neutral then st.sc = true end
  while st.k <= S.n and st.k / S.n <= p do
    local k = st.k
    local f = p > p0 and math.max(0, math.min(1, (k / S.n - p0) / (p - p0))) or 1
    st.t[k], st.v[k], st.b[k], st.g[k] = t0 + (t - t0) * f, car.speedKmh, car.brake or 0, car.gas or 0
    if i == 0 then st.x[k] = { car.position.x, car.position.z } end
    if k == math.floor(S.n / 2) then st.wet = (sim.rainWetness or 0) > 0.1 end
    st.k = k + 1
  end
end

-- retour en arriere : les tours en cours ne sont plus d'un seul tenant
function T.jump() if S then for _, st in pairs(S.cars) do st.bad = true end end end

function T.update(dt, sim, neutral)
  if not T.cfg or sim.isPaused or sim.isReplayActive then return end
  if S and S.idx ~= sim.currentSessionIndex then pcall(save); S = nil end
  if not S then begin(sim) end
  S.clock = S.clock + dt * 1000
  local mine = clsOf(0)
  local ghost = tonumber(T.cfg.MPGHOST or -1) or -1
  for i = 0, sim.carsCount - 1 do
    if i ~= ghost and (i == 0 or clsOf(i) == mine) then
      local car = ac.getCar(i)
      if car and car.isActive ~= false then follow(i, car, sim, neutral) end
    end
  end
end

return T
