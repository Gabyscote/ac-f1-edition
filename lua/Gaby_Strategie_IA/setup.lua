-- Programme d'essais libres : l'ingenieur donne des missions, mesure la voiture pendant tes tours
-- et regle la voiture pour le circuit (ailerons, equilibre, freins, pressions, carrossage).
-- Gabriel Roger & Claude, 2026
local S = {}

S.enabled = true          -- SETUP=1 dans f1e_ia.ini (reglage du launcher)
S.downforce = 'med'       -- DOWNFORCE=low|med|high (type de circuit, envoye par le launcher)
S.radio = nil             -- module radio (pour afficher les messages)

local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local DIR = APP_DIR .. '/data/reglages'

local LAPS_PER_MISSION = 3
local MAX_TUNE = 2        -- nombre maximum de reglages proposes par seance
local st = nil            -- etat du programme pour la seance en cours
local function NEED() return (st and st.need) or LAPS_PER_MISSION end

local function say(text)
  if S.radio and S.radio.post then pcall(S.radio.post, 'INGÉNIEUR', text) else pcall(ac.setMessage, 'Ingénieur', text) end
  ac.log('[F1E reglages] ' .. text)
  if st then table.insert(st.log, 1, text); if #st.log > 12 then st.log[#st.log] = nil end end
end

local function fmtLap(ms)
  if not ms or ms <= 0 then return '—' end
  local m = math.floor(ms / 60000)
  local s = (ms - m * 60000) / 1000
  return string.format('%d:%06.3f', m, s):gsub('%.', ',')
end

local function key()
  local car = ac.getCarID(0) or 'car'
  local layout = ac.getTrackLayout() or ''
  local k = car .. '__' .. ac.getTrackID() .. ((layout ~= '') and ('__' .. layout) or '')
  return (string.gsub(k, '[^%w_%-]', '_'))
end

-- ---------- reglages de la voiture (menu de reglage d'AC) ----------
local function spinners()
  local ok, list = pcall(ac.getSetupSpinners)
  if not ok or type(list) ~= 'table' then return {} end
  local out = {}
  for _, s in ipairs(list) do
    if s and s.name and not s.readOnly and s.visible ~= false and s.max and s.min and s.max > s.min then out[#out + 1] = s end
  end
  return out
end

-- reconnait le role de chaque reglage (par nom de section AC, puis par libelle)
local function role(s)
  local n = string.upper(s.name or '')
  local l = string.lower(s.label or '')
  local corner = n:match('_(LF)$') or n:match('_(RF)$') or n:match('_(LR)$') or n:match('_(RR)$')
  if n:find('^PRESSURE_') and corner then return 'pressure', corner end
  if n:find('^CAMBER_') and corner then return 'camber', corner end
  if n == 'ARB_FRONT' or (l:find('anti') and l:find('front')) then return 'arbF' end
  if n == 'ARB_REAR' or (l:find('anti') and l:find('rear')) then return 'arbR' end
  if n == 'FRONT_BIAS' or l:find('bias') then return 'bias' end
  if n == 'FINAL_RATIO' or n == 'FINAL_GEAR_RATIO' or n == 'FINAL_DRIVE' or (l:find('final') and (l:find('ratio') or l:find('gear') or l:find('drive'))) then return 'final' end
  if n:find('WING') or l:find('wing') or l:find('aileron') then
    if l:find('front') or l:find('avant') or n == 'WING_1' then return 'wingF' end
    if l:find('rear') or l:find('arri') or n == 'WING_2' then return 'wingR' end
  end
  return nil
end

local function byRole()
  local t = { pressure = {}, camber = {} }
  for _, s in ipairs(spinners()) do
    local r, c = role(s)
    if r == 'pressure' or r == 'camber' then t[r][c] = s
    elseif r and not t[r] then t[r] = s end
  end
  return t
end

local function canEdit()
  local ok, v = pcall(ac.isSetupAvailableToEdit)
  return ok and v
end

-- applique une liste de changements { name, steps, why } ; renvoie le texte des changements faits
local function apply(changes, remember)
  local done = {}
  local cur = {}
  for _, s in ipairs(spinners()) do cur[s.name] = s end
  for _, c in ipairs(changes) do
    local s = cur[c.name]
    if s then
      local step = (s.step and s.step > 0) and s.step or 1
      local v = c.value or (s.value + c.steps * step)
      v = math.max(s.min, math.min(s.max, v))
      if v ~= s.value then
        local ok, res = pcall(ac.setSetupSpinnerValue, s.name, v)
        if ok and res ~= false then
          if remember then remember[#remember + 1] = { name = s.name, value = s.value } end
          done[#done + 1] = c.why
        end
      end
    end
  end
  return done
end

local function saveSetupFile(tag)
  local f = ac.getTrackID() .. '/F1E ' .. tag .. '.ini'
  local ok, res = pcall(ac.saveCurrentSetup, f)
  return ok and res ~= false
end

-- valeurs des reglages geres par l'ingenieur (pas l'essence ni la gomme)
local function snapshot()
  local t = {}
  for _, s in ipairs(spinners()) do if role(s) then t[s.name] = s.value end end
  return t
end

-- ---------- mesures pendant un tour ----------
local function newLap()
  return { t = 0, ft = 0, top = 0, limiter = 0, lockF = 0, lockR = 0, spin = 0, balN = 0, balSum = 0,
    temp = { { n = 0, i = 0, m = 0, o = 0, opt = 0 }, { n = 0, i = 0, m = 0, o = 0, opt = 0 }, { n = 0, i = 0, m = 0, o = 0, opt = 0 }, { n = 0, i = 0, m = 0, o = 0, opt = 0 } },
    lockArm = { false, false }, spinArm = false, outLap = false, wear0 = nil, fuel0 = nil }
end

local function sample(dt, car, L)
  L.t = L.t + dt
  if car.isInPitlane then L.outLap = true end
  if car.gas > 0.97 then L.ft = L.ft + dt end
  if car.speedKmh > L.top then L.top = car.speedKmh end
  local lim = car.rpmLimiter or 0
  if lim > 0 and car.rpm > lim * 0.985 and car.gas > 0.95 and (car.gearCount == nil or car.gear >= car.gearCount) then L.limiter = L.limiter + dt end
  -- rapport le plus haut : regime par km/h (sens du rapport final) et regime maxi atteint
  if car.gearCount and car.gear >= car.gearCount and car.speedKmh > 150 and car.gas > 0.9 then
    L.rkS = (L.rkS or 0) + car.rpm / car.speedKmh; L.rkN = (L.rkN or 0) + 1
    if lim > 0 then L.topPct = math.max(L.topPct or 0, car.rpm / lim) end
  end
  local w = car.wheels
  -- blocages au freinage (par essieu), patinage en sortie de virage
  if car.brake > 0.5 and car.speedKmh > 60 then
    local f = math.min(w[0].slipRatio, w[1].slipRatio)
    local r = math.min(w[2].slipRatio, w[3].slipRatio)
    if f < -0.18 then if not L.lockArm[1] then L.lockF = L.lockF + 1; L.lockArm[1] = true end else L.lockArm[1] = false end
    if r < -0.18 then if not L.lockArm[2] then L.lockR = L.lockR + 1; L.lockArm[2] = true end else L.lockArm[2] = false end
  else L.lockArm[1] = false; L.lockArm[2] = false end
  if car.gas > 0.7 and car.speedKmh > 30 and car.speedKmh < 200 and math.max(w[2].slipRatio, w[3].slipRatio) > 0.14 then
    if not L.spinArm then L.spin = L.spin + 1; L.spinArm = true end
  else L.spinArm = false end
  -- equilibre en virage (milieu et sortie) : derive des roues avant - derive des roues arriere (> 0 = sous-virage)
  local lat = math.abs(car.acceleration.x or 0)
  if lat > 1.2 and car.speedKmh > 80 and car.brake < 0.1 then
    local fr = (math.abs(w[0].slipAngle) + math.abs(w[1].slipAngle)) / 2
    local rr = (math.abs(w[2].slipAngle) + math.abs(w[3].slipAngle)) / 2
    L.balSum = L.balSum + (fr - rr) * dt; L.balN = L.balN + dt
  end
  -- temperatures des pneus (en charge, a vitesse de course)
  if car.speedKmh > 120 then
    for k = 0, 3 do
      local x = L.temp[k + 1]
      x.n = x.n + 1; x.i = x.i + w[k].tyreInsideTemperature; x.m = x.m + w[k].tyreMiddleTemperature; x.o = x.o + w[k].tyreOutsideTemperature
      x.opt = x.opt + (w[k].tyreOptimumTemperature or 0)
    end
  end
end

-- moyenne de plusieurs tours valides
local function summary(laps)
  local s = { n = #laps, best = nil, avg = 0, ft = 0, top = 0, limiter = 0, lockF = 0, lockR = 0, spin = 0, bal = 0, balN = 0,
    temp = { { i = 0, m = 0, o = 0, opt = 0, n = 0 }, { i = 0, m = 0, o = 0, opt = 0, n = 0 }, { i = 0, m = 0, o = 0, opt = 0, n = 0 }, { i = 0, m = 0, o = 0, opt = 0, n = 0 } } }
  if #laps == 0 then return s end
  local times = {}
  for _, L in ipairs(laps) do
    times[#times + 1] = L.time
    s.ft = s.ft + L.ft / math.max(1, L.t)
    s.top = math.max(s.top, L.top)
    s.limiter = s.limiter + L.limiter
    s.lockF = s.lockF + L.lockF; s.lockR = s.lockR + L.lockR; s.spin = s.spin + L.spin
    if (L.rkN or 0) > 0 then s.rkS = (s.rkS or 0) + L.rkS / L.rkN; s.rkN = (s.rkN or 0) + 1 end
    s.topPct = math.max(s.topPct or 0, L.topPct or 0)
    s.bal = s.bal + L.balSum; s.balN = s.balN + L.balN
    for k = 1, 4 do
      local a, b = s.temp[k], L.temp[k]
      if b.n > 0 then a.i = a.i + b.i / b.n; a.m = a.m + b.m / b.n; a.o = a.o + b.o / b.n; a.opt = a.opt + b.opt / b.n; a.n = a.n + 1 end
    end
  end
  table.sort(times)
  s.best = times[1]
  -- moyenne des 2 meilleurs tours (un tour rate ne fausse pas la comparaison)
  s.avg = (#times >= 2) and (times[1] + times[2]) / 2 or times[1]
  local n = #laps
  s.ft = s.ft / n; s.limiter = s.limiter / n; s.lockF = s.lockF / n; s.lockR = s.lockR / n; s.spin = s.spin / n
  s.bal = s.balN > 0 and s.bal / s.balN or 0
  s.rk = (s.rkN or 0) > 0 and s.rkS / s.rkN or 0
  for k = 1, 4 do local a = s.temp[k]; if a.n > 0 then a.i = a.i / a.n; a.m = a.m / a.n; a.o = a.o / a.n; a.opt = a.opt / a.n end end
  return s
end

-- ---------- decisions de l'ingenieur ----------
local CORNER = { 'LF', 'RF', 'LR', 'RR' }
local function plan(sum, iteration)
  local R = byRole()
  local ch = {}
  local add = function(s, steps, why) if s and steps ~= 0 then ch[#ch + 1] = { name = s.name, steps = steps, why = why } end end
  -- 1. appui aerodynamique selon le circuit (premier passage) et le temps a fond
  if iteration == 1 then
    local d = S.downforce == 'low' and -2 or (S.downforce == 'high' and 2 or 0)
    if sum.ft > 0.72 then d = d - 1 elseif sum.ft < 0.42 then d = d + 1 end
    d = math.max(-3, math.min(3, d))
    if d ~= 0 then
      add(R.wingR, d, (d < 0 and 'moins' or 'plus') .. ' d\'aileron arrière')
      add(R.wingF, d > 0 and math.ceil(d / 2) or -math.ceil(-d / 2), (d < 0 and 'moins' or 'plus') .. ' d\'aileron avant')
    end
  end
  -- 2. equilibre : sous-virage / survirage en courbe
  if sum.bal > 1.1 then
    if R.wingF and iteration > 1 then add(R.wingF, 1, 'aileron avant +1 (sous-virage)')
    elseif R.arbF then add(R.arbF, -1, 'barre avant plus souple (sous-virage)')
    elseif R.arbR then add(R.arbR, 1, 'barre arrière plus dure (sous-virage)') end
  elseif sum.bal < -0.35 then
    if R.arbR then add(R.arbR, -1, 'barre arrière plus souple (survirage)')
    elseif R.wingR then add(R.wingR, 1, 'aileron arrière +1 (survirage)') end
  end
  -- 3. freins : l'essieu qui bloque le plus
  if R.bias then
    if sum.lockF > 1.5 and sum.lockF > sum.lockR * 1.5 then add(R.bias, -1, 'répartition de freinage vers l\'arrière (blocages avant)')
    elseif sum.lockR > 1.0 and sum.lockR > sum.lockF then add(R.bias, 1, 'répartition de freinage vers l\'avant (blocages arrière)') end
  end
  -- 4. pressions : milieu de la bande plus chaud que les bords = trop gonfle (et inversement)
  local np, nc = 0, 0
  for k = 1, 4 do
    local t, s = sum.temp[k], R.pressure[CORNER[k]]
    if s and t.n > 0 then
      local d = t.m - (t.i + t.o) / 2
      if d > 4 then add(s, -1, nil); np = np + 1 elseif d < -4 then add(s, 1, nil); np = np + 1 end
    end
  end
  -- 5. carrossage : l'interieur du pneu doit etre un peu plus chaud que l'exterieur (avant ~8 °C, arriere ~6 °C)
  for k = 1, 4 do
    local t, s = sum.temp[k], R.camber[CORNER[k]]
    if s and t.n > 0 then
      local spread, target = t.i - t.o, k <= 2 and 8 or 6
      -- valeur plus grande = carrossage moins negatif
      if spread > target + 5 then add(s, 1, nil); nc = nc + 1 elseif spread < target - 5 then add(s, -1, nil); nc = nc + 1 end
    end
  end
  -- 6. rapport final : au rupteur en bout de ligne droite = trop court ; jamais pres du rupteur = trop long.
  --    Le sens du reglage depend de la voiture : on essaie, on mesure le regime par km/h, et on corrige si besoin.
  local finalDone = false
  if R.final and st then
    st.fsign = st.fsign or (st.best and st.best.fsign) or 1
    local want = nil
    if sum.limiter > 1.0 then want = 'long'
    elseif (sum.topPct or 0) > 0 and sum.topPct < 0.86 and sum.top > 200 then want = 'short' end
    if want then
      add(R.final, want == 'long' and st.fsign or -st.fsign, want == 'long' and 'rapport final plus long (rupteur en bout de ligne droite)' or 'rapport final plus court (le moteur ne prend pas tous ses tours)')
      st.finalTry = { want = want, rk = sum.rk }
      finalDone = true
    end
  end
  for _, c in ipairs(ch) do if not c.why then c.why = '' end end
  local notes = {}
  if np > 0 then notes[#notes + 1] = 'pressions ajustées sur ' .. np .. ' pneu' .. (np > 1 and 's' or '') end
  if nc > 0 then notes[#notes + 1] = 'carrossage ajusté sur ' .. nc .. ' roue' .. (nc > 1 and 's' or '') end
  if sum.limiter > 1.0 and not finalDone then notes[#notes + 1] = 'tu es au rupteur en bout de ligne droite : rapport final plus long si ta voiture le permet' end
  return ch, notes
end

-- ---------- programme de la seance ----------
local function loadBest()
  io.createDir(DIR)
  local raw = io.load(DIR .. '/' .. key() .. '.json', nil)
  if not raw or raw == '' then return nil end
  local ok, t = pcall(JSON.parse, raw)
  return ok and type(t) == 'table' and t or nil
end
local function saveBest(t)
  io.createDir(DIR)
  pcall(io.save, DIR .. '/' .. key() .. '.json', JSON.stringify(t))
end

function S.reset()
  st = nil
end

local function start()
  st = { mission = 1, laps = {}, cur = nil, lastLapCount = -1, iteration = 0, ref = nil, undo = nil, pendingApply = nil, log = {}, done = false,
    best = loadBest(), loadedBest = false, wait = 0 }
  say('Programme d\'essais : fais ' .. LAPS_PER_MISSION .. ' tours lancés au rythme qualif, je mesure la voiture.')
end

-- reglage deja valide la derniere fois sur ce circuit : on le recharge au stand
local function tryLoadBest(car)
  if st.loadedBest or not st.best or not st.best.values then return end
  if not car.isInPit or not canEdit() then return end
  st.loadedBest = true
  local ch = {}
  for name, v in pairs(st.best.values) do ch[#ch + 1] = { name = name, value = v, why = name } end
  local done = apply(ch)
  if #done > 0 then say('J\'ai remis ton réglage validé la dernière fois ici (' .. fmtLap(st.best.lap) .. '). On repart de là.') end
end

local function finishLap(car)
  local L = st.cur
  st.cur = newLap()
  if not L then return end
  local valid = car.isLastLapValid ~= false and not L.outLap and car.previousLapTimeMs > 0
  if not valid or st.pendingApply or st.mission == 3 then return end -- reglage en attente : ce tour ne compte pas
  L.time = car.previousLapTimeMs
  st.laps[#st.laps + 1] = L
  local left = NEED() - #st.laps
  if left > 0 then say('Tour en ' .. fmtLap(L.time) .. '. Encore ' .. left .. ' tour' .. (left > 1 and 's' or '') .. '.') end
end

local function endMission()
  local sum = summary(st.laps)
  st.laps = {}
  -- rapport final change au passage precedent : est-il parti dans le bon sens ?
  if st.finalTry and (st.finalTry.rk or 0) > 0 and (sum.rk or 0) > 0 then
    local longer = sum.rk < st.finalTry.rk * 0.995
    local shorter = sum.rk > st.finalTry.rk * 1.005
    if (st.finalTry.want == 'long' and shorter) or (st.finalTry.want == 'short' and longer) then
      st.fsign = -(st.fsign or 1)
      say('Le rapport final est parti dans le mauvais sens sur cette voiture : je corrige au prochain réglage.')
    end
    if st.best then st.best.fsign = st.fsign end
  end
  st.finalTry = nil
  if st.mission == 1 or st.mission == 2 then
    -- comparaison avec le passage precedent
    if st.ref and st.undo then
      local gain = st.ref.avg - sum.avg
      if gain < -150 then
        st.pendingApply = { changes = st.undo, label = 'retour au réglage précédent', revert = true }
        say((string.format('Plus lent de %.2f s : je remets le réglage précédent au prochain passage au stand. Ensuite, relais de 6 tours au rythme course.', -gain / 1000):gsub('%.', ',', 1)))
        st.mission = 3
        return
      else
        say((string.format('Gain de %.2f s sur tes 2 meilleurs tours. On garde.', gain / 1000):gsub('%.', ',', 1)))
        st.best = { lap = sum.best, values = snapshot(), when = (os.time and os.time() or 0) }
        saveBest(st.best); saveSetupFile('Ingenieur')
      end
    elseif not st.best or (sum.best and sum.best < (st.best.lap or 1e9)) then
      st.best = { lap = sum.best, values = snapshot(), when = (os.time and os.time() or 0) }
      saveBest(st.best)
    end
    st.ref = sum
    st.iteration = st.iteration + 1
    -- assez de temps de seance pour un nouveau reglage ? (sortie + N tours + rentree)
    if st.iteration <= MAX_TUNE then
      local okT, left = pcall(function() return ac.getSim().sessionTimeLeft end)
      local lapT = sum.avg or sum.best or 95000
      if okT and left and left > 0 then
        if left >= (LAPS_PER_MISSION + 2.2) * lapT then st.need = LAPS_PER_MISSION
        elseif left >= 4.2 * lapT then st.need = 2
        else
          local mins = string.format('%.0f', left / 60000)
          st.iteration = MAX_TUNE + 1
          if left >= 7.5 * lapT then
            say('Il ne reste que ' .. mins .. ' min : pas assez pour tester un nouveau réglage. On garde le meilleur et on passe au relais de 6 tours.')
            st.mission = 3
          else
            say('Il ne reste que ' .. mins .. ' min : pas assez pour un nouveau réglage ni le relais. On garde le meilleur réglage. Programme terminé.')
            st.mission = 3; st.done = true
            if st.best then saveBest(st.best); saveSetupFile('Ingenieur') end
          end
          return
        end
      end
    end
    if st.iteration <= MAX_TUNE then
      local ch, notes = plan(sum, st.iteration)
      if #ch == 0 then
        say('Voiture équilibrée, rien à changer. ' .. (notes[1] or '') .. ' Mission suivante : relais de 6 tours au rythme course.')
        st.mission = 3
      else
        st.pendingApply = { changes = ch, notes = notes, label = 'nouveau réglage' }
        say('Réglage ' .. st.iteration .. '/' .. MAX_TUNE .. ' prêt (' .. #ch .. ' changement' .. (#ch > 1 and 's' or '') .. '). Rentre au stand, je l\'applique, puis ' .. NEED() .. ' tours pour le valider.')
        st.mission = 2
      end
    else
      say('Réglage terminé (' .. fmtLap(st.best and st.best.lap) .. '), enregistré sous « F1E Ingenieur ». Dernière mission : relais de 6 tours au rythme course.')
      st.mission = 3
    end
  end
end

function S.update(dt, sim, ctx)
  if not S.enabled or not ctx then return end
  local car = ac.getCar(0)
  if not car then return end
  -- qualifications sans essais libres avant : on remet seulement le reglage valide la derniere fois ici
  if ctx.quali and not ctx.practice then
    if not st then st = { best = loadBest(), loadedBest = false, log = {}, quiet = true, mission = 0, laps = {} } end
    tryLoadBest(car)
    return
  end
  if not ctx.practice then return end
  if not st then start() end
  tryLoadBest(car)
  -- au stand : on applique le reglage prepare
  if st.pendingApply and car.isInPit then
    if canEdit() then
      local p = st.pendingApply
      st.pendingApply = nil
      local undo = {}
      local done = apply(p.changes, undo)
      st.undo = (not p.revert) and undo or nil
      if #done > 0 then
        local named = {}
        for _, w in ipairs(done) do if w ~= '' then named[#named + 1] = w end end
        local txt = (p.revert and 'Réglage précédent remis.' or ('Appliqué : ' .. (#named > 0 and table.concat(named, ', ') or (#done .. ' réglages')) .. '.'))
        if p.notes and #p.notes > 0 then txt = txt .. ' ' .. table.concat(p.notes, ' ; ') .. '.' end
        say(txt .. (p.revert and '' or ' Repars pour ' .. NEED() .. ' tours.'))
        saveSetupFile('Ingenieur')
      else
        say('Je n\'ai rien pu changer (réglages bloqués sur cette voiture).')
        st.mission = 3
      end
    end
  end
  -- tours
  if car.lapCount ~= st.lastLapCount then
    if st.lastLapCount >= 0 then finishLap(car) end
    st.lastLapCount = car.lapCount
    if not st.cur then st.cur = newLap() end
  end
  if st.cur and car.speedKmh > 5 then sample(dt, car, st.cur) end
  if (st.mission == 1 or st.mission == 2) and #st.laps >= NEED() and not st.pendingApply then endMission() end
  -- relais : usure et essence par tour (pour la strategie)
  if st.mission == 3 then
    st.run = st.run or { laps = 0 }
    local R = st.run
    if not R.wear0 then R.wear0 = (car.wheels[0].tyreWear + car.wheels[1].tyreWear + car.wheels[2].tyreWear + car.wheels[3].tyreWear) / 4; R.fuel0 = car.fuel; R.lc = car.lapCount end
    if car.isInPitlane then R.wear0 = nil; R.laps = 0 end
    if R.lc and car.lapCount > R.lc then
      R.laps = car.lapCount - R.lc
      if R.laps >= 6 and not st.done then
        st.done = true
        local wear = ((car.wheels[0].tyreWear + car.wheels[1].tyreWear + car.wheels[2].tyreWear + car.wheels[3].tyreWear) / 4 - R.wear0) / R.laps
        local fuel = (R.fuel0 - car.fuel) / R.laps
        st.longrun = { wear = wear, fuel = fuel, laps = R.laps }
        local lifeLaps = wear > 0 and math.floor(0.70 / wear) or 99
        say((string.format('Relais fini : usure %.1f %% par tour (pneus à changer vers %d tours), %.1f L d\'essence par tour.', wear * 100, lifeLaps, fuel):gsub('%.(%d)', ',%1')))
        -- strategie conseillee pour la course, a partir des mesures du relais
        local N = S.raceLaps or 0
        if N > 0 then
          local txt
          if lifeLaps >= N then
            txt = S.noMandatory and 'Course : les pneus tiennent toute la distance, pas d\'arrêt.' or ('Course : les pneus tiennent, mais deux gommes sont obligatoires : 1 arrêt vers le tour ' .. math.max(2, math.floor(N * 0.55)) .. ', en tendres puis durs.')
          elseif lifeLaps * 2 >= N then
            txt = 'Course : 1 arrêt vers le tour ' .. math.max(2, math.min(lifeLaps, N - 2)) .. '.'
          else
            local a = math.max(2, math.floor(N / 3)); txt = 'Course : 2 arrêts, vers les tours ' .. a .. ' et ' .. math.min(N - 2, a * 2) .. '.'
          end
          if fuel > 0 then txt = txt .. string.format(' Essence : %.0f L pour toute la course.', fuel * (N + 1) + 1) end
          say(txt .. ' Programme terminé.')
        else
          say('Programme terminé.')
        end
        if st.best then st.best.longrun = st.longrun; saveBest(st.best) end
      end
    end
  end
end

-- ---------- fenetre ----------
-- etat des missions pour la fenetre « Objectifs »
function S.status()
  if not S.enabled or not st then return nil end
  return { mission = st.mission, done = st.done, laps = #(st.laps or {}), need = NEED(), iter = st.iteration or 0, maxIter = MAX_TUNE, pending = st.pendingApply ~= nil,
    runLaps = st.run and st.run.laps or 0, best = st.best and st.best.lap or nil }
end

function S.draw()
  ui.text('Programme d\'essais libres')
  if not S.enabled then ui.textWrapped('Coupé dans le launcher (Réglages > Ingénieur : réglages automatiques).'); return end
  if not st then ui.textWrapped('Démarre au début des essais libres.'); return end
  local names = { 'Mission 1 : tours de référence', 'Mission 2 : valider le nouveau réglage', 'Mission 3 : relais au rythme course' }
  for k = 1, 3 do
    local cur = st.mission == k and not st.done
    ui.textColored((st.mission > k or st.done) and '✓ ' .. names[k] or ((cur and '▸ ' or '  ') .. names[k]), (st.mission > k or st.done) and rgbm(0.4, 0.9, 0.5, 1) or (cur and rgbm(1, 1, 1, 1) or rgbm(0.6, 0.6, 0.6, 1)))
  end
  if (st.mission == 1 or st.mission == 2) and not st.done then ui.text('Tours mesurés : ' .. #st.laps .. ' / ' .. NEED()) end
  if st.best and st.best.lap then ui.text('Meilleur réglage : ' .. fmtLap(st.best.lap)) end
  if st.pendingApply then ui.textColored('Rentre au stand : réglage prêt', rgbm(1, 0.6, 0.1, 1)) end
  ui.separator()
  for _, l in ipairs(st.log) do ui.textWrapped(l) end
end

return S
