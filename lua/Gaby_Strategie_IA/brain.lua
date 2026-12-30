-- Strategie IA : le "cerveau" (fonctions pures, testables sans le jeu)
-- Gabyscote & Claude, 2026

local Brain = {}

local INF = 1e18

local function clamp(v, lo, hi)
  if v < lo then return lo end
  if v > hi then return hi end
  return v
end
Brain.clamp = clamp

-- Durete d'une gomme : 0 = la plus dure, 1 = la plus tendre
function Brain.softRank(shortName, longName, index, count)
  local s = string.lower((shortName or '') .. ' ' .. (longName or ''))
  local c = tonumber(string.match(s, 'c(%d)'))
  if c then return clamp((c - 1) / 5, 0, 1) end
  if string.find(s, 'super%s*hard') then return 0 end   -- la plus dure de 2018, pas une tendre
  if string.find(s, 'hyper', 1, true) then return 1 end
  if string.find(s, 'ultra', 1, true) then return 0.95 end
  if string.find(s, 'super', 1, true) then return 0.9 end
  if string.find(s, 'soft', 1, true) or string.find(s, 'tendre', 1, true) then return 0.85 end
  if string.find(s, 'medium', 1, true) then return 0.5 end
  if string.find(s, 'hard', 1, true) then return 0.15 end
  local w = ' ' .. (string.gsub(s, '[%(%)%[%]_%-/]', ' ')) .. ' '
  if string.find(w, ' s ', 1, true) then return 0.85 end
  if string.find(w, ' m ', 1, true) then return 0.5 end
  if string.find(w, ' h ', 1, true) then return 0.15 end
  -- Sinon : convention Nuzzi, l'index 0 est le plus tendre
  if count and count > 1 then return 1 - index / (count - 1) end
  return 0.5
end

-- Gomme pluie / intermediaire ?
function Brain.isWet(shortName, longName)
  local s = string.lower((shortName or '') .. ' ' .. (longName or ''))
  if string.find(s, 'wet', 1, true) or string.find(s, 'inter', 1, true) or string.find(s, 'rain', 1, true) or string.find(s, 'pluie', 1, true) then
    return true
  end
  local w = ' ' .. (string.gsub(s, '[%(%)%[%]_%-/]', ' ')) .. ' '
  return string.find(w, ' w ', 1, true) ~= nil or string.find(w, ' i ', 1, true) ~= nil
end

-- Etat de la piste : 0 = sec, 1 = intermediaires, 2 = pluie
function Brain.wetClass(sim)
  local w = math.max(sim.rainWetness or 0, (sim.rainIntensity or 0) * 2, (sim.rainWater or 0) * 0.6)
  if w > 0.55 then return 2 end
  if w > 0.12 then return 1 end
  return 0
end

-- Modele par gomme : ecart de rythme (s/tour), degradation (s/tour par tour d'age), duree de vie (tours)
-- compounds : { {index, short, long, rank, dry}, ... }
-- stats     : table apprise { ["0"] = {n, sx, sy, sxx, sxy, wn, wsum}, ... } (peut etre nil)
function Brain.buildModel(compounds, stats, raceLaps, settings)
  local model = {}
  for _, c in ipairs(compounds) do
    if c.dry then
      local m = {
        index = c.index, name = c.short, rank = c.rank,
        defaultOffset = 0.5 - 1.0 * c.rank,
        offset = 0.5 - 1.0 * c.rank,
        deg = 0.02 + 0.06 * c.rank,
        -- duree de vie realiste : calculee sur la distance d'un vrai Grand Prix (et l'usure choisie), pas sur la longueur
        -- de cette course (sinon, en course a 25 %, une C5 « ne tenait » que 4 tours et les IA finissaient en C1)
        life = math.max(settings.minStint + 2, math.floor((settings.fullLaps or raceLaps) * (0.85 - 0.5 * c.rank) / math.max(0.25, settings.wearRate or 1))),
        learnedPace = false, learnedWear = false, laps = 0,
      }
      local st = stats and stats[tostring(c.index)]
      if st then
        m.laps = st.n or 0
        if (st.n or 0) >= 6 then
          local den = st.n * st.sxx - st.sx * st.sx
          if den > 1e-6 then
            local slope = (st.n * st.sxy - st.sx * st.sy) / den
            m.deg = clamp(slope, 0, 0.6)
            m.intercept = (st.sy - slope * st.sx) / st.n
            m.learnedPace = true
          end
        end
        if (st.wn or 0) >= 4 and (st.wsum or 0) > 0 then
          local wpl = st.wsum / st.wn
          if wpl > 1e-5 then
            m.wearPerLap = wpl
            m.life = clamp(math.floor(settings.wearLimit / wpl * (settings.learnedWearRate or 1) / math.max(0.25, settings.wearRate or 1)), settings.minStint, 200)
            m.learnedWear = true
          end
        end
      end
      model[#model + 1] = m
    end
  end
  -- Ecarts de rythme : on garde l'echelle des valeurs par defaut, recalee sur ce qui a ete appris
  local nL, sumI, sumD = 0, 0, 0
  for _, m in ipairs(model) do
    if m.learnedPace then nL = nL + 1; sumI = sumI + m.intercept; sumD = sumD + m.defaultOffset end
  end
  if nL >= 2 then
    local meanI, meanD = sumI / nL, sumD / nL
    for _, m in ipairs(model) do
      if m.learnedPace then m.offset = m.intercept - meanI + meanD end
    end
  end
  return model
end

local function stintCost(m, L)
  return L * m.offset + m.deg * L * (L - 1) / 2
end
Brain.stintCost = stintCost

-- Meilleur decoupage des relais pour une suite de gommes donnee (programmation dynamique)
function Brain.bestSplit(seq, N, minStint)
  local k = #seq
  local dp, arg = { [0] = { [0] = 0 } }, {}
  for j = 1, k do
    dp[j], arg[j] = {}, {}
    local m = seq[j]
    local maxL = math.min(m.life, N)
    local prevRow = dp[j - 1]
    for l = j * minStint, N do
      local best, bestL = INF, nil
      local upper = math.min(maxL, l - (j - 1) * minStint)
      for L = minStint, upper do
        local prev = prevRow[l - L]
        if prev then
          local v = prev + stintCost(m, L)
          if v < best then best, bestL = v, L end
        end
      end
      if bestL then dp[j][l] = best; arg[j][l] = bestL end
    end
  end
  local total = dp[k][N]
  if not total then return nil end
  local stints, l = {}, N
  for j = k, 1, -1 do
    local L = arg[j][l]
    stints[j] = L
    l = l - L
  end
  return total, stints
end

-- Toutes les strategies possibles (0 a maxStops arrets), triees de la plus rapide a la plus lente
function Brain.candidates(model, N, settings)
  local list = {}
  local D = #model
  if D == 0 or N < 2 then return list end
  local maxStops = math.min(settings.maxStops, math.floor(N / settings.minStint) - 1)
  if maxStops < 0 then maxStops = 0 end
  local seq = {}
  local function rec()
    if #seq >= 1 then
      local ok = true
      if settings.twoCompoundRule and D >= 2 then
        ok = false
        for i = 2, #seq do
          if seq[i].index ~= seq[1].index then ok = true; break end
        end
      end
      if ok then
        local total, stints = Brain.bestSplit(seq, N, settings.minStint)
        if total then
          local copy = {}
          for i = 1, #seq do copy[i] = seq[i] end
          list[#list + 1] = { time = total + (#seq - 1) * settings.pitLoss, seq = copy, stints = stints }
        end
      end
    end
    if #seq < maxStops + 1 then
      for i = 1, D do
        seq[#seq + 1] = model[i]
        rec()
        seq[#seq] = nil
      end
    end
  end
  rec()
  -- course trop courte pour un arret : sans strategie, l'appli des stands appliquerait la sienne ; on garde au moins le sans-arret
  if #list == 0 and settings.twoCompoundRule then
    local s2 = {}
    for k, v in pairs(settings) do s2[k] = v end
    s2.twoCompoundRule = false
    return Brain.candidates(model, N, s2)
  end
  table.sort(list, function(a, b) return a.time < b.time end)
  return list
end

-- Chaque IA choisit une strategie parmi les meilleures (plus elle est rapide, plus elle a de chances)
function Brain.pickForDriver(list, settings, rnd)
  if #list == 0 then return nil end
  local best = list[1].time
  local tau = math.max(0.5, settings.variety / 3)
  local pool, wsum = {}, 0
  for _, c in ipairs(list) do
    local d = c.time - best
    if d > settings.variety then break end
    local w = math.exp(-d / tau)
    pool[#pool + 1] = { c = c, w = w }
    wsum = wsum + w
  end
  local r = rnd() * wsum
  for _, p in ipairs(pool) do
    r = r - p.w
    if r <= 0 then return p.c end
  end
  return pool[#pool].c
end

-- Plan final d'une IA : gomme de depart, tours d'arret, gommes montees (avec +/- 1 tour de hasard)
function Brain.makePlan(cand, N, settings, rnd)
  local laps, tyres = {}, {}
  local acc = 0
  for j = 1, #cand.stints - 1 do
    acc = acc + cand.stints[j]
    laps[j] = acc
    tyres[j] = cand.seq[j + 1].index
  end
  for j = 1, #laps do
    local jit = math.floor(rnd() * 3) - 1
    if jit ~= 0 then
      local newLap = laps[j] + jit
      local prev = (j == 1) and 0 or laps[j - 1]
      local nextL = (j == #laps) and N or laps[j + 1]
      local s1, s2 = newLap - prev, nextL - newLap
      if s1 >= settings.minStint and s2 >= settings.minStint and s1 <= cand.seq[j].life and s2 <= cand.seq[j + 1].life then
        laps[j] = newLap
      end
    end
  end
  return { start = cand.seq[1].index, laps = laps, tyres = tyres, time = cand.time, seq = cand.seq }
end

-- shift : tours comptes par le jeu avant le depart (tour de formation) ; Nuzzi Pit lit le compteur du jeu
function Brain.serialize(plan, shift)
  local laps = {}
  for k, l in ipairs(plan.laps) do laps[k] = l + (shift or 0) end
  -- Nuzzi compte aussi les arrets imprevus (crevaison, suspension) et prend la gomme de rang egal a ce compte : sans gomme a ce rang, son appli
  -- s'arretait sur une erreur. On ajoute donc des arrets jamais atteints (tour 999), avec la derniere gomme prevue.
  local tyres = {}
  for k, t in ipairs(plan.tyres) do tyres[k] = t end
  for _ = 1, 4 do laps[#laps + 1] = 999; tyres[#tyres + 1] = tyres[#tyres] or plan.start end
  return 'start=' .. plan.start .. '|laps=' .. table.concat(laps, ',') .. '|tyres=' .. table.concat(tyres, ',')
end

-- Prochain arret a faire (index dans plan.laps) quand la voiture a boucle lapCount tours
function Brain.nextStopIndex(plan, lapCount)
  for j = 1, #plan.laps do
    if plan.laps[j] >= lapCount + 1 then return j end
  end
  return nil
end

-- Faut-il avancer le prochain arret ? Renvoie le nouveau tour d'arret, ou nil
-- ctx : { lapCount, N, scActive, spline, wearNow }
function Brain.adjust(plan, ctx, settings)
  if not plan.seq then return nil end   -- arret meteo (weatherStops) : deja au plus tot, rien a avancer
  local j = Brain.nextStopIndex(plan, ctx.lapCount)
  if not j then return nil end
  local planned = plan.laps[j]
  local nextLap = ctx.lapCount + 1
  local prevStop = plan.laps[j - 1] or 0
  local nextStintEnd = plan.laps[j + 1] or ctx.N
  local nextM = plan.seq[j + 1]
  local nextLife = nextM and nextM.life or 999

  -- 1) Safety car ou VSC : arret "pas cher" si l'arret prevu est proche
  if settings.scStops and ctx.scActive and planned > nextLap and planned - nextLap <= settings.scWindow
    and nextLap - prevStop >= settings.minStint and nextStintEnd - nextLap <= nextLife
    and ctx.spline >= 0.25 and ctx.spline <= 0.85 then
    return nextLap, 'sc'
  end

  -- 2) Pneus qui s'usent plus vite que prevu
  local m = plan.seq[j]
  if m and m.learnedWear and m.wearPerLap and ctx.wearNow then
    local projected = ctx.wearNow + m.wearPerLap * (planned - ctx.lapCount)
    if projected > settings.wearLimit then
      local lapsLeft = math.floor((settings.wearLimit - ctx.wearNow) / m.wearPerLap)
      local minLap = nextLap + ((ctx.spline > 0.85) and 1 or 0)
      local newLap = math.max(minLap, ctx.lapCount + lapsLeft)
      if newLap < planned and newLap - prevStop >= settings.minStint and nextStintEnd - newLap <= nextLife then
        return newLap, 'usure'
      end
    end
  end
  return nil
end

return Brain
