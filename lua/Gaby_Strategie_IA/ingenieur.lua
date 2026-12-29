-- Ingenieur de course : decide quoi dire et quand. radio.lua s'occupe de la file d'attente et de la voix.
-- Regle de base : une phrase n'est dite que si elle est vraie au moment ou elle est prononcee.
--   * regime de piste (VSC, FCY, safety car, rouge) et jaunes localises : lus dans ctx.track (direction de course) ;
--   * pendant une neutralisation, plus un mot sur les duels, les ecarts ou le rythme ;
--   * les conseils tiennent compte de la voiture et de la categorie (DRS, ravitaillement, classes, course au temps).
-- ctx.track = { mode = 'green'|'vsc'|'sc'|'red', phase = 'on'|'ending'|nil, label = 'VSC'|'FCY', limit = km/h, where = texte,
--   yellows = { { id, s = position 0..1, sector, turn, name, cars = {..}, double, ahead = metres } } }
-- Gabyscote & Claude, 2026
-- Priorites : 3 et plus = ce qui aide a piloter ou a decider, dit en « important seulement » (reglage par defaut).
--             0 a 2 = ce que l'ecran montre deja (places, ecarts, chronos de course, encouragements), dit seulement en « tout ».
local I = {}

local R = nil
local st = nil
local brief = { t = 0 }
local clock = 0
local lastCtx = nil
local penAt, penMsg = -99, nil
local EMPTY, GREEN = {}, { mode = 'green', yellows = {} }

-- lecture d'un champ qui peut manquer selon la version de CSP
local function rd(o, k) return o[k] end
local function G(o, k, d)
  if o == nil then return d end
  local ok, v = pcall(rd, o, k)
  if ok and v ~= nil then return v end
  return d
end
local function cfg(k, d) local v = R and R.cfg and tonumber(R.cfg[k]); return v or d end

-- ---------- etat de la piste ----------
local function trackOf(ctx)
  if ctx and ctx.track then return ctx.track end
  if ac.load and tonumber(ac.load('gabyStrat.red') or 0) == 1 then return { mode = 'red', yellows = EMPTY } end
  if ctx and ctx.scActive then return { mode = (tonumber(ac.load('gabyStrat.sc') or 0) == 2) and 'vsc' or 'sc', yellows = EMPTY } end
  return GREEN
end
local function modeNow() return trackOf(lastCtx).mode or 'green' end
-- l'ingenieur gere lui-meme les drapeaux (le HUD ne doit pas les annoncer en double)
function I.managed() return lastCtx ~= nil and (lastCtx.track ~= nil or modeNow() ~= 'green') end
function I.recentPenalty() return clock - penAt < 6 end

local function trackLen(sim) local l = G(sim, 'trackLengthM', 0); return l > 500 and l or 5000 end

-- nom de virage : « T10 », « Turn 10 », « Virage 10 » -> numero
local function turnOf(y)
  if y.turn then return y.turn, y.name end
  local n = y.name
  if type(n) ~= 'string' or n == '' then return nil, nil end
  local l = n:lower()
  local num = l:match('^t%s*(%d+)$') or l:match('^turn%s*(%d+)$') or l:match('^virage%s*(%d+)$')
  if num then return tonumber(num), nil end
  return nil, n
end
-- morceaux de phrase « secteur 3, virage 10, L'Épingle »
local function place(y, segs)
  local n = 0
  local function sep() if n > 0 then segs[#segs + 1] = { x = ',' } end; n = n + 1 end
  local sec = tonumber(y.sector)
  if sec and sec >= 1 and sec <= 3 then sep(); segs[#segs + 1] = { f = 'sect' .. math.floor(sec) } end
  local turn, name = turnOf(y)
  if turn then sep(); segs[#segs + 1] = { f = 'turn' }; segs[#segs + 1] = { num = math.floor(turn) } end
  if name then sep(); segs[#segs + 1] = { w = name } end
  if n == 0 then segs[#segs + 1] = { f = 'yl_track' } end
  segs[#segs + 1] = { x = '.' }
  return segs
end
local function aheadOf(y, sim, me)
  if tonumber(y.ahead) then return y.ahead end
  return (((y.s or 0) - (me.splinePosition or 0)) % 1) * trackLen(sim)
end

-- virages nommes du circuit (pour enregistrer leur nom d'avance)
function I.cornerNames()
  local out, seen = {}, {}
  if not ac.getTrackSectorName then return out end
  local okD, D = pcall(require, 'direction')   -- meme lecture des noms que la direction de course
  for k = 0, 249 do
    local ok, n = pcall(ac.getTrackSectorName, k / 250)
    if not ok then return out end
    if type(n) == 'string' and n ~= '' and not seen[n] then
      seen[n] = true
      local _, name
      if okD and D.parseTurn then _, name = D.parseTurn(n) else _, name = turnOf({ name = n }) end
      if name then out[#out + 1] = name end
    end
  end
  return out
end

-- ---------- classement ----------
local function classOf(i)
  local c = R and R.cfg and R.cfg.CLS
  if type(c) ~= 'string' then return '' end
  return c:sub(i + 1, i + 1)
end
local function multi()
  local c = R and R.cfg and R.cfg.CLS
  return type(c) == 'string' and #c > 1 and c ~= c:sub(1, 1):rep(#c)
end
local function isRet(c) return G(c, 'isRetired', false) == true end
local function onTrack(c) return c ~= nil and not c.isInPitlane and not c.isInPit and not isRet(c) end

-- course : ordre officiel d'AC ; essais et qualifs : meilleurs tours. Course multi-classes : seulement les voitures de ta classe.
local function standings(sim, race, scCar)
  local list, mine, mc = {}, classOf(0), multi()
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar and c.isConnected ~= false and (not mc or classOf(i) == mine) then
      local b = c.bestLapTimeMs or 0
      if race then if (c.racePosition or 0) > 0 then list[#list + 1] = { i = i, c = c, k = c.racePosition } end
      else list[#list + 1] = { i = i, c = c, k = b > 0 and b or 1e12 + i } end
    end
  end
  table.sort(list, function(a, b) return a.k < b.k end)
  local idx
  for p, e in ipairs(list) do e.pos = (race and not mc and scCar == nil) and e.k or p; if e.i == 0 then idx = p end end
  return list, idx
end
local function neighbours(list, idx)
  local a, b
  for k = idx - 1, 1, -1 do if onTrack(list[k].c) then a = list[k]; break end end
  for k = idx + 1, #list do if onTrack(list[k].c) then b = list[k]; break end end
  return a, b
end
local function posSegs(p, segs)
  segs = segs or {}
  segs[#segs + 1] = { f = 'you_are' }; segs[#segs + 1] = { p = p }
  if multi() then segs[#segs + 1] = { f = 'in_class' } end
  segs[#segs + 1] = { x = '.' }
  return segs
end
local function scOf(ctx) local s = ctx and ctx.scCar; return (s and s >= 0) and s or nil end
local function myPos(ctx)
  local list, idx = standings(ac.getSim(), ctx.isRace, scOf(ctx))
  return idx and list[idx].pos, list, idx
end
local function gapsMsg(ctx)
  local pos, list, idx = myPos(ctx)
  if not idx then return nil end
  if not ctx.isRace then return posSegs(pos) end
  local a, b = neighbours(list, idx)
  local segs, any = { { p = pos }, { x = '.' } }, false
  if a then local g = R.gapBetween(a.i, 0); if g then segs[#segs + 1] = { n = a.i }; segs[#segs + 1] = { f = 'ahead' }; segs[#segs + 1] = { g = g }; any = true end end
  if b then local g = R.gapBetween(0, b.i); if g then if any then segs[#segs + 1] = { x = ',' } end; segs[#segs + 1] = { n = b.i }; segs[#segs + 1] = { f = 'behind' }; segs[#segs + 1] = { g = g }; any = true end end
  segs[#segs + 1] = { x = '.' }
  return any and segs or nil
end

-- ---------- voiture ----------
local function isWetTyre(car)
  local ok, n = pcall(ac.getTyresName, 0, car.compoundIndex)
  n = ok and tostring(n or ''):lower() or ''
  return n == 'i' or n == 'w' or n == 'in' or n:find('wet') ~= nil or n:find('inter') ~= nil or n:find('rain') ~= nil or n:find('pluie') ~= nil
end
local function dryTypes()
  local n = 0
  for k = 0, 19 do
    local ok, nm = pcall(ac.getTyresName, 0, k)
    if not ok or type(nm) ~= 'string' or nm == '' then break end
    if not isWetTyre({ compoundIndex = k }) then n = n + 1 end
  end
  return n
end
local wearInv = nil
local function wearNow(car)
  local w = 0
  for k = 0, 3 do w = w + (car.wheels[k].tyreWear or 0) end
  w = w / 4
  if wearInv == nil then wearInv = w > 0.5 end
  return wearInv and (1 - w) or w
end
-- tours restants (nombre a virgule depuis ta position) ; nil si inconnu
local function lapsLeft(sim, ctx, me)
  local total = ctx.laps or 0
  if total > 0 then return total - me.lapCount - (me.lapCount == 0 and me.splinePosition > 0.9 and 0 or me.splinePosition) end
  local tl = G(sim, 'sessionTimeLeft', 0) / 1000
  local lt = ((me.previousLapTimeMs or 0) > 0 and me.previousLapTimeMs or me.bestLapTimeMs or 0) / 1000
  if tl > 0 and lt > 20 then return tl / lt + 1 - me.splinePosition end
  return nil
end
local function fuelLaps(me)
  local f = G(me, 'fuelPerLap', 0)
  if f <= 0 or not me.fuel then return nil end
  return me.fuel / f
end
-- le DRS existe-t-il sur cette voiture, dans cette course, a ce tour ?
local function drsOk(sim, me)
  local from = tonumber(ac.load and ac.load('gabyStrat.drsLap') or 0) or 0
  if from >= 900 or G(me, 'drsPresent', false) ~= true then return false end
  return me.lapCount + 1 >= math.max(from, 2) and (sim.rainWetness or 0) < 0.1
end

-- ---------- regime de piste : VSC / FCY / safety car / rouge ----------
local function regime(dt, sim, ctx, me)
  local tr = trackOf(ctx)
  local m, ph = tr.mode or 'green', tr.phase
  if m ~= st.mode then
    if st.cand ~= m then st.cand = m; st.candT = 0 end
    st.candT = st.candT + dt
    if st.candT < 0.3 then return end
    local old = st.mode
    st.mode, st.modeT, st.endSaid, st.cheap = m, 0, false, false
    R.drop(3)
    R.drop(nil, 'piste')
    local fcy = tr.label == 'FCY' or (m == 'green' and st.fcy)
    local still = { topic = 'piste', ok = function() return modeNow() == m end }
    if m == 'vsc' then
      st.fcy = fcy
      local segs = { { f = fcy and 'fcy_on' or 'vsc_on' } }
      if tonumber(tr.limit) then segs[#segs + 1] = { f = 'limit' }; segs[#segs + 1] = { num = math.floor(tr.limit) }; segs[#segs + 1] = { f = 'kmh' } end
      R.push(4, segs, 'vsc_on', 5, still)
    elseif m == 'sc' then R.push(4, { { f = 'sc_on' } }, 'sc_on', 5, still)
    elseif m == 'red' then R.push(4, { { f = 'red_on' } }, 'red_on', 5, still)
    elseif ctx.isRace then
      R.push(4, { { f = old == 'sc' and 'sc_green' or old == 'red' and 'red_green' or fcy and 'fcy_green' or 'vsc_green' } }, 'green', 5, still)
      st.fcy = false
    end
    -- apres une neutralisation, on repart sur une base saine pour les positions et les ecarts
    st.gapA, st.gapB, st.annPos = {}, {}, nil
    return
  end
  st.cand = nil
  if m == 'green' then return end
  st.modeT = st.modeT + dt
  if ph == 'ending' and not st.endSaid then
    st.endSaid = true
    R.drop(3)
    local still = { topic = 'piste', ttl = 6, ok = function() local t = trackOf(lastCtx); return t.mode == m and t.phase == 'ending' end }
    if m == 'vsc' then R.push(4, { { f = st.fcy and 'fcy_end' or 'vsc_end' } }, 'fin_vsc', 5, still)
    elseif m == 'sc' then R.push(4, { { f = 'sc_off' } }, 'fin_sc', 5, still) end
  end
  -- arret moins cher sous neutralisation : seulement s'il a un interet
  if ctx.isRace and not st.cheap and st.modeT > 7 and ph ~= 'ending' and m ~= 'red' then
    st.cheap = true
    local left = lapsLeft(sim, ctx, me)
    if left and left > 4 and not me.isInPitlane and wearNow(me) > 0.35 then
      R.push(3, { { f = 'cheap_stop' } }, 'cheap', 60, { ok = function() local t = trackOf(lastCtx); return t.mode == m and t.phase ~= 'ending' end })
    end
  end
end

-- ---------- drapeaux jaunes localises (essais, qualifs, course) ----------
local function yellowAlive(id) for _, y in ipairs(trackOf(lastCtx).yellows or EMPTY) do if y.id == id then return y end end end
local function near(a, b) local d = math.abs((a or 0) - (b or 0)); return math.min(d, 1 - d) < 0.03 end
local function yellows(sim, ctx, me)
  local tr = trackOf(ctx)
  local list = tr.yellows or EMPTY
  local alive = {}
  for _, y in ipairs(list) do
    alive[y.id] = true
    local s = st.yel[y.id]
    if not s then
      s = { s = y.s, y = y, said = false, t = clock }
      -- meme endroit que l'incident d'avant, deja annonce : on ne repete pas
      for _, o in pairs(st.yelOld) do if near(o.s, y.s) and clock - o.t < 20 then s.said = true; s.last = o.t end end
      st.yel[y.id] = s
    end
    s.y = y
    if (tr.mode or 'green') == 'green' then
      local ahead = aheadOf(y, sim, me)
      local mine, cars = false, y.cars or EMPTY
      for _, i in ipairs(cars) do if i == 0 then mine = true end end
      local inPit = me.isInPitlane or me.isInPit
      if mine and #cars == 1 then
        if not s.said then s.said, s.mine = true, true; R.push(1, { { f = 'you_ok' } }, 'you_ok', 60, { ok = function() return (ac.getCar(0).speedKmh or 0) < 40 end }) end
      elseif not s.said then
        -- essais et qualifs : des que tu es en piste, ou que ce soit. Course : seulement quand ca te concerne (moins de 1,5 km devant toi)
        if not inPit and (not ctx.isRace or ahead < 1500) then
          s.said, s.last = true, clock
          local id = y.id
          local close = ahead < 700 and not inPit
          R.push((close or y.double) and 4 or 3, function()
            local now = yellowAlive(id)
            if not now then return nil end
            local segs = place(now, { { f = now.double and 'yl2' or 'yl' } })
            local who = now.cars or EMPTY
            if close then segs[#segs + 1] = { f = 'yl_near' }
            elseif #who == 1 and who[1] ~= 0 then segs[#segs + 1] = { n = who[1] }; segs[#segs + 1] = { f = 'is_stopped' }
            elseif #who > 1 then segs[#segs + 1] = { f = 'several' } end
            return segs
          end, 'yl_' .. tostring(id), 15, { topic = 'jaune', ttl = 12, ok = function() return modeNow() == 'green' and yellowAlive(id) ~= nil end })
        end
      elseif not s.mine and ahead < 600 and ahead > 80 and not inPit and clock - (s.last or -99) > 25 and (me.speedKmh or 0) > 80 then
        s.last = clock
        local id = y.id
        R.push(2, function() local now = yellowAlive(id); return now and place(now, { { f = 'yl_again' } }) end, 'yl2_' .. tostring(id), 25,
          { topic = 'jaune', ttl = 4, ok = function() return modeNow() == 'green' and yellowAlive(id) ~= nil end })
      end
    else s.said = true end
  end
  for id, s in pairs(st.yel) do
    if not alive[id] then
      st.yel[id] = nil
      if s.last then
        st.yelOld[#st.yelOld + 1] = { s = s.s, t = clock }
        if #st.yelOld > 6 then table.remove(st.yelOld, 1) end
        local spot = s.y
        -- « c'est degage » : seulement si l'endroit l'est vraiment (pas un autre jaune au meme virage, pas une VSC entre-temps)
        R.push(2, function() return place(spot, { { f = 'yl_clear' } }) end, 'clr_' .. tostring(id), 15, { topic = 'jaune', ttl = 10, ok = function()
          if modeNow() ~= 'green' then return false end
          for _, y in ipairs(trackOf(lastCtx).yellows or EMPTY) do if near(y.s, spot.s) then return false end end
          return true
        end })
      end
    end
  end
end

-- ---------- penalites et avertissements de la direction de course (memes messages que le HUD) ----------
local function penalties()
  local m = ac.load and ac.load('gabyStrat.msg')
  if type(m) ~= 'string' then m = '' end
  if penMsg == nil then penMsg = m; return end
  if m == penMsg then return end
  penMsg = m
  local t = m:match('^%d+|(.*)$')
  if not t then return end
  penAt = clock
  -- l'ancienne phrase enregistree dit « ajoutees a ton temps final » : la penalite se fait maintenant au prochain arret
  if t:find('^PÉNALITÉ · %+10') then R.tell(3, 'Limites de piste, dix secondes de pénalité. Tu les feras à ton prochain arrêt, sinon à l\'arrivée.', 'pen_10', 5) return end
  local k = t:match('^LIMITES DE PISTE (%d)')
  local c = t:match('^CONTACT.-(%d+) s')
  local f = k and ('pen_warn' .. k) or (c and (tonumber(c) >= 10 and 'pen_c10' or 'pen_c5')) or (t:find('PNEU', 1, true) and 'pen_tyre')
  if f then R.push((k == '1' or k == '2') and 2 or 3, { { f = f } }, nil) end
end

-- ---------- etat de la voiture : chocs, crevaison ----------
local DMG = { [0] = 'dmg_front', [1] = 'dmg_rear', [2] = 'dmg_side', [3] = 'dmg_side' }
local function carHealth(dt, me)
  local d = G(me, 'damage', nil)
  if d then
    st.dmg = st.dmg or {}
    local worst, at = 0, nil
    for z = 0, 3 do
      local v = tonumber(G(d, z, 0)) or 0
      local prev = st.dmg[z]
      if prev == nil or v < prev then st.dmg[z] = v          -- premier releve, ou voiture reparee
      elseif v - prev > 15 and v - prev > worst then worst, at = v - prev, z end
    end
    if at then
      st.dmgT = (st.dmgT or 0) + dt
      if st.dmgT > 2.5 then                                   -- on laisse passer le choc avant de parler
        for z = 0, 3 do st.dmg[z] = tonumber(G(d, z, 0)) or 0 end
        st.dmgT = 0
        R.push(at >= 2 and 2 or 3, { { f = DMG[at] } }, 'degats', 45)
      end
    end
  end
  local flat = false
  for k = 0, 3 do if G(me.wheels[k], 'isBlown', false) == true then flat = true end end
  if flat and not st.flat and not (Degats and Degats.out(0)) then R.push(4, { { f = 'blown' } }, 'crevaison', 60) end
  st.flat = flat
end

-- ---------- meteo ----------
local function weather(sim, me)
  local wet = sim.rainWetness or 0
  if st.wet == nil then st.wet = wet end
  if wet > st.wet + 0.15 then
    st.wet = wet
    local heavy = wet > 0.4
    R.push(3, { heavy and isWetTyre(me) and { any = { 'rain_heavy_1' } } or { f = heavy and 'rain_heavy' or 'rain_light' } }, 'rain_up', 90)
  elseif wet < st.wet - 0.15 then
    st.wet = wet
    R.push(3, { { f = (isWetTyre(me) and wet < 0.25) and 'rain_dry' or 'dry_up' } }, 'rain_down', 90)
  end
end

-- ---------- essais et qualifications ----------
local function crossed(prev, now, mark) return prev and prev > mark and now <= mark and now > mark - 10 end
local function sessionPart(dt, sim, ctx, me)
  local s = ac.getSession(sim.currentSessionIndex)
  local quali = s ~= nil and s.type == ac.SessionType.Qualify
  if not st.hello then
    st.hello = true
    R.push(2, { { f = quali and 'quali' or 'practice' } }, 'sess', 999)
  end
  local tl = G(sim, 'sessionTimeLeft', 0) / 1000
  if tl > 0 then
    if crossed(st.tl, tl, 300) then R.push(2, { { f = 'p_five' } }, 'p5min', 999) end
    if quali and crossed(st.tl, tl, 120) and not me.isInPit then R.push(3, { { f = 'q_two' } }, 'q2min', 999) end
    st.tl = tl
  end
  if me.isInPitlane then st.pitLap = true end
  if me.lapCount > st.lap then
    st.lap = me.lapCount
    local lt, clean = me.previousLapTimeMs or 0, not st.pitLap and G(me, 'isLastLapValid', true) ~= false
    st.pitLap = me.isInPitlane
    if clean and lt > 0 then
      if not st.best or lt < st.best then
        st.best = lt
        R.push(quali and 3 or 2, function()
          local pos, list, idx = myPos(ctx)
          if not idx then return { { f = 'pb' } } end
          if pos == 1 and quali then return { { f = 'pole' } } end
          local segs = { { f = quali and 'qpos' or 'pb' } }
          if quali then segs[2] = { p = pos }; segs[3] = { x = '.' } else posSegs(pos, segs) end
          local a = list[idx - 1]
          if quali and a and (a.c.bestLapTimeMs or 0) > 0 then
            segs[#segs + 1] = { n = a.i }; segs[#segs + 1] = { f = 'ahead' }; segs[#segs + 1] = { g = (st.best - a.c.bestLapTimeMs) / 1000 }; segs[#segs + 1] = { x = '.' }
          end
          return segs
        end, 'chrono', 5)
      elseif quali and lt - st.best < 3000 then
        R.push(2, { { f = 'nobetter' }, { g = (lt - st.best) / 1000 }, { x = '.' } }, 'chrono', 5)
      end
    end
  end
  -- quelqu'un arrive bien plus vite derriere : juge sur l'ecart en temps, qui doit fondre. Comparer les vitesses ne suffit pas :
  -- dans une epingle, une voiture encore dans la ligne droite d'avant va toujours plus vite que toi sans te rattraper.
  st.fbT = (st.fbT or 0) + dt
  if st.fbT < 1.5 then return end
  local step = st.fbT
  st.fbT = 0
  local old = st.fb or EMPTY
  st.fb = {}
  if me.isInPitlane or me.isInPit or (me.speedKmh or 0) <= 30 then return end
  for i = 1, sim.carsCount - 1 do
    local c = ac.getCar(i)
    local d = onTrack(c) and R.metresBehind(sim, i) or 0
    local g = d > 20 and d < 700 and R.gapBetween(0, i)
    if g and g < 20 then
      local o = old[i]
      local rate = o and (o.g - g) / step or 0
      local n = rate > 0.2 and g / rate < 9 and (o.n + 1) or 0
      st.fb[i] = { g = g, n = n }
      if n >= 2 then
        R.push(4, { { f = 'fast_behind' } }, 'trafic', 25, { ttl = 3, ok = function()
          local now = ac.getCar(i)
          if not onTrack(now) or (now.speedKmh or 0) < 60 then return false end
          local m = R.metresBehind(sim, i)
          return m > 5 and m < 500
        end })
        return
      end
    end
  end
end

-- ---------- course ----------
local function battle(sim, ctx, me, a, b, ga, gb, left)
  local drs = drsOk(sim, me)
  if a and ga then
    local prev = st.gapA[a.i]
    st.gapA = { [a.i] = ga }
    if ga < 1.0 then
      R.push(2, { drs and { f = 'drs_on' } or { any = { 'drs_on_1', 'tow_1' } }, { n = a.i }, { x = '.' } }, 'drs_' .. a.i, 300)
      return true
    elseif prev and ga < 6 and prev - ga > 0.3 then
      local n = math.ceil((ga - 0.8) / (prev - ga))
      local segs = { { f = 'closing' }, { n = a.i }, { x = ',' }, { g = ga }, { x = '.' } }
      if n >= 2 and n <= 10 and left and n < left then segs[#segs + 1] = { f = 'catch' }; segs[#segs + 1] = { num = n }; segs[#segs + 1] = { f = 'laps' } end
      R.push(1, segs, 'close_' .. a.i, 90)
      return true
    end
  end
  if b and gb then
    local prev = st.gapB[b.i]
    st.gapB = { [b.i] = gb }
    if gb < 1.0 then
      local i = b.i
      R.push(2, { { n = i }, drs and { f = 'pressure' } or { any = { 'pressure_2', 'pressure_3' } } }, 'press_' .. i, 240, { ttl = 8, ok = function()
        local g = R.gapBetween(0, i)
        return g ~= nil and g < 1.0 and onTrack(ac.getCar(i)) and R.metresBehind(sim, i) < 150
      end })
      return true
    elseif prev and prev < 3 and gb - prev > 0.6 then
      R.push(1, { { f = 'pulling' }, { n = b.i }, { x = ',' }, { g = gb }, { x = '.' } }, 'pull_' .. b.i, 120)
      return true
    end
  end
  return false
end

-- pourquoi ta position a change : vrai depassement, arret d'un autre, abandon
local function positionMsg(ctx, list, idx, pos)
  local now, gained, lost = {}, {}, {}
  for k = 1, idx - 1 do now[list[k].i] = true end
  for i in pairs(st.front or EMPTY) do if not now[i] then gained[#gained + 1] = i end end
  for i in pairs(now) do if st.front and not st.front[i] then lost[#lost + 1] = i end end
  if pos < st.annPos then
    local pit, out = 0, nil
    for _, i in ipairs(gained) do
      if isRet(ac.getCar(i)) then out = i elseif clock - (st.pitSeen[i] or -999) < 60 then pit = pit + 1 end
    end
    if out and #gained == 1 then R.push(2, posSegs(pos, { { n = out }, { f = 'out_ahead' } }), 'pos', 20)
    elseif pit > 0 and pit + (out and 1 or 0) >= #gained then
      R.push(1, posSegs(pos, pit == 1 and #gained == 1 and { { n = gained[1] }, { f = 'is_pitting' } } or { { f = 'pits_ahead' } }), 'pos', 20)
    else R.push(2, posSegs(pos, { #gained == 1 and { f = 'pos_up' } or { any = { 'pos_up_1', 'pos_up_4' } } }), 'pos', 20) end
  else
    if #lost == 1 and clock - (st.pitSeen[lost[1]] or -999) < 60 then R.push(2, posSegs(pos, { { n = lost[1] }, { f = 'out_front' } }), 'pos', 20)
    else R.push(2, posSegs(pos, { { f = #lost > 1 and 'pos_dnn' or 'pos_dn' } }), 'pos', 20) end
  end
end
local function rememberFront(list, idx, pos)
  st.annPos = pos; st.front = {}
  for k = 1, idx - 1 do st.front[list[k].i] = true end
end

local function tyresAndFuel(dt, sim, ctx, me, left)
  if me.lapCount < 1 or me.isInPitlane or me.isRaceFinished then return end
  local used = wearNow(me)
  if not st.wear0 or used < st.wear0 then st.wear0, st.wearLap, st.warnWear = used, me.lapCount + me.splinePosition, 0 end
  local ran = me.lapCount + me.splinePosition - st.wearLap
  local atEnd = (left and ran > 1.5) and used + (used - st.wear0) / ran * left or nil
  if used > 0.72 and st.warnWear < 2 then
    st.warnWear = 2
    R.push(3, { { f = (left and left < 2.5 or atEnd and atEnd < 0.88) and 'wear_last' or 'wear2' } }, 'wear2', 300)
  elseif used > 0.55 and st.warnWear < 1 and not (left and left < 2.5) then
    st.warnWear = 1
    R.push(2, { { f = atEnd and atEnd < 0.85 and 'wear_ok' or 'wear1' } }, 'wear1', 300)
  end
  -- essence (la consommation au tour n'est fiable qu'apres deux tours)
  local fl = fuelLaps(me)
  if not fl or me.lapCount < 2 then return end
  if cfg('REFUEL', 0) == 1 then
    if left and fl > left then st.fuelStage = 0
    elseif fl > 4 then st.fuelStage = 0
    elseif fl < 1.3 and (st.fuelStage or 0) < 2 then st.fuelStage = 2; R.push(4, { { f = 'fuel_now' } }, 'fuel_now', 60)
    elseif fl < 3.2 and (st.fuelStage or 0) < 1 then
      st.fuelStage = 1
      R.push(3, { { f = 'fuel_box' }, { num = math.max(1, math.floor(fl)) }, { f = 'fuel_laps' }, { f = 'fuel_plan' } }, 'fuel_box', 60)
    end
  elseif left and left > 1 then
    local short = left - fl
    st.fuelT = short > 0.4 and (st.fuelT or 0) + dt or 0
    if st.fuelT > 4 and not st.fuelWarn then st.fuelWarn = true; R.push(3, { { f = 'fuel' } }, 'fuel', 240)
    elseif st.fuelWarn and short < -0.3 then st.fuelWarn = false; R.push(3, { { f = 'fuel_fix' } }, 'fuel_fix', 240) end
  end
end

-- regle des deux gommes : rappel tant que l'arret obligatoire n'est pas fait
local function tyreRule(ctx, me, lapsTo)
  if cfg('TYRERULE', 0) ~= 1 or cfg('PENALTIES', 0) ~= 1 or cfg('SPRINT', 0) == 1 or cfg('LAPS', 0) < 10 or not st.fromStart then return false end
  if st.nTypes == nil then st.nTypes = dryTypes() end
  if st.nTypes < 2 or st.wetUsed then return false end
  local n = 0
  for _ in pairs(st.comps) do n = n + 1 end
  if n >= 2 or me.isInPitlane then return false end
  if lapsTo == 4 or lapsTo == math.floor(ctx.laps * 0.35) then R.push(3, { { f = 'rule_stop' } }, 'regle_pneus', 60); return true end
  return false
end

local function raceLap(sim, ctx, me, list, idx, pos, a, b, left)
  local lap, total = me.lapCount, ctx.laps or 0
  local togo = total > 0 and total - lap or nil
  local lt = me.previousLapTimeMs or 0
  local green = st.mode == 'green' and not st.dirtyLap
  st.dirtyLap = st.mode ~= 'green' or me.isInPitlane
  -- meilleur tour perso / de la course (de ta classe)
  if lt > 0 and lap > 1 and G(me, 'isLastLapValid', true) ~= false and (not st.best or lt < st.best) then
    if st.best and green then
      local fastest = true
      for _, e in ipairs(list) do if e.i ~= 0 and (e.c.bestLapTimeMs or 0) > 0 and e.c.bestLapTimeMs < lt then fastest = false end end
      if fastest and lap > 2 then R.push(2, { { f = 'fastest' } }, 'fastest', 90) else R.push(1, { { f = 'pb' } }, 'pb', 120) end
    end
    st.best = lt
  end
  -- un vainqueur a deja fini : ce passage sur la ligne est ton arrivee, meme avec des tours de retard
  if togo then for _, e in ipairs(list) do if e.c.lapCount >= total then return end end end
  if togo == 1 then R.push(3, { { f = 'lastlap' } }, 'lastlap', 999); return end
  if st.mode ~= 'green' then return end
  if lap == 1 then R.push(2, posSegs(pos, { { f = 'lap1' } }), 'lap1', 999); rememberFront(list, idx, pos); return end
  if togo and tyreRule(ctx, me, togo) then return end
  if togo == 5 and total >= 10 then R.push(2, { { f = 'five_left' } }, 'five', 999); return end
  if togo and total >= 8 and togo == math.floor(total / 2) then R.push(2, posSegs(pos, { { f = 'half' } }), 'half', 999); return end
  if me.isInPitlane then return end
  local ga = a and R.gapBetween(a.i, 0) or nil
  local gb = b and R.gapBetween(0, b.i) or nil
  if battle(sim, ctx, me, a, b, ga, gb, left) then return end
  if lap % 3 == 0 and (not left or left > 1.5) then R.push(1, function() return gapsMsg(ctx) end, 'gaps', 60) end
  if ctx.mate and ctx.mate >= 0 and lap % 6 == 3 then
    local m = ac.getCar(ctx.mate)
    if m and not isRet(m) and (m.racePosition or 0) > 0 then R.push(0, { { f = 'mate_is' }, { p = m.racePosition }, { x = '.' } }, 'mate', 120) end
  end
end

-- briefing sur la grille, feux pas encore eteints : une fois par depart. brief.pos (place de depart) sert au bilan d'arrivee
local function briefing(dt, sim, ctx, me)
  if not ctx.isRace or sim.isSessionStarted then brief.t = 0; return end
  if me.lapCount > 0 or (me.speedKmh or 0) > 10 then return end
  brief.t = brief.t + dt
  if brief.t < 4 or brief.t - dt >= 4 then return end
  local pos = myPos(ctx)
  if not pos then return end
  brief.pos = pos
  local wet = (sim.rainWetness or 0) > 0.05
  R.push(3, { { f = 'brief' }, { p = pos }, { x = '.' }, { f = wet and 'brief_wet' or 'brief_dry' },
    { f = pos == 1 and 'brief_pole' or pos <= 5 and 'brief_front' or pos <= 12 and 'brief_mid' or 'brief_back' } }, 'brief', 60, { ok = function() return not ac.getSim().isSessionStarted end })
end

-- a l'arrivee, la position du jeu se trompe si tu as des tours de retard (P3 au lieu de P8) : on lit le classement final
local function finalPos()
  local ok, list = pcall(function() return Bilan.ranking() end)
  for _, r in ipairs(ok and list or {}) do if r.i == 0 then return r.n end end
end

local function racePart(dt, sim, ctx, me)
  local list, idx = standings(sim, true, scOf(ctx))
  if not idx then return end
  local pos = list[idx].pos
  local green = st.mode == 'green'
  local left = lapsLeft(sim, ctx, me)

  -- arrivee
  if me.isRaceFinished then
    st.finT = (st.finT or 0) + dt
    if not st.finished and st.finT > 1 then -- le temps que le dernier tour soit compte
      st.finished = true
      R.drop(3)
      pos = finalPos() or pos
      if pos == 1 then R.push(4, { { f = 'win' } }, 'end', 999)
      elseif pos <= 3 then R.push(4, { { p = pos }, { x = '!' }, { f = 'podium' } }, 'end', 999)
      elseif pos <= cfg('PTS', 10) then R.push(4, { { p = pos }, { x = '.' }, { f = 'points' } }, 'end', 999)
      else R.push(4, { { p = pos }, { x = '.' }, { f = 'finish' } }, 'end', 999) end
      if brief.pos and R.level >= 2 then
        local d = brief.pos - pos
        local segs = { { f = d == 1 and 'bilan_up1' or d == -1 and 'bilan_dn1' or d > 0 and 'bilan_up' or d < 0 and 'bilan_dn' or 'bilan_eq' } }
        if math.abs(d) > 1 then table.insert(segs, 1, { num = math.abs(d) }) end
        R.push(2, segs, 'bilan', 999, { ttl = 30 })
      end
    end
    return
  end

  -- gommes deja utilisees (regle des deux types)
  local okn, nm = pcall(ac.getTyresName, 0, me.compoundIndex)
  if okn and nm then st.comps[nm] = true; if isWetTyre(me) then st.wetUsed = true end end

  -- stands : « bon arret » seulement si tu t'es vraiment arrete
  if me.isInPitlane then
    if not st.inPit then st.inPit, st.stopped = true, false; if me.lapCount >= 1 then R.push(2, { { f = 'pit_lane' } }, 'pit_in', 30, { ttl = 5 }) end end
    if (me.speedKmh or 0) < 3 and me.lapCount >= 1 then st.stopped = true end
  elseif st.inPit then
    st.inPit = false; st.wear0 = nil; st.dirtyLap = true
    if st.stopped then R.push(3, function() local p = myPos(ctx); return p and posSegs(p, { { f = 'pit_out' } }) end, 'pit_out', 30) end
  end

  -- passages au stand des autres (pour expliquer les changements de position), et des voisins directs
  for _, e in ipairs(list) do
    local inPit = e.c.isInPitlane and not isRet(e.c)
    if inPit and not st.pitNow[e.i] and me.lapCount >= 1 and green and not me.isInPitlane and (not left or left > 2) then
      -- utile pour ta strategie seulement s'il etait vraiment au contact et qu'il reste de quoi jouer l'arret
      local g = e.i == st.na and R.gapBetween(e.i, 0) or e.i == st.nb and R.gapBetween(0, e.i) or nil
      local p = g and g < 4 and (not left or left > 4) and 3 or 2
      if e.i == st.na then R.push(p, { { n = e.i }, { f = 'riv_pit_a' } }, 'riv_' .. e.i, 90, { ttl = 8 })
      elseif e.i == st.nb then R.push(p, { { n = e.i }, { f = 'riv_pit_b' } }, 'riv_' .. e.i, 90, { ttl = 8 }) end
    end
    st.pitNow[e.i] = inPit
    if inPit then st.pitSeen[e.i] = clock end
  end
  local a, b = neighbours(list, idx)
  st.na, st.nb = a and a.i, b and b.i

  -- positions : la nouvelle place doit tenir 8 s, une annonce toutes les 25 s au plus, jamais pendant une neutralisation
  if pos ~= st.pos then st.pos, st.posT = pos, 0 else st.posT = st.posT + dt end
  if st.annPos == nil or not green or me.isInPitlane or me.lapCount < 1 then rememberFront(list, idx, pos)
  elseif pos ~= st.annPos and st.posT >= 8 and clock - st.lastPosMsg > 25 then
    positionMsg(ctx, list, idx, pos)
    st.lastPosMsg = clock
    rememberFront(list, idx, pos)
  end

  -- course au temps : reperes
  if (ctx.laps or 0) <= 0 then
    local tl = G(sim, 'sessionTimeLeft', 0) / 1000
    if tl > 0 then
      st.tlMax = math.max(st.tlMax or 0, tl)
      if st.tlMax > 1500 and crossed(st.tl, tl, 600) then R.push(2, { { f = 't10' } }, 't10', 999) end
      if st.tlMax > 700 and crossed(st.tl, tl, 300) then R.push(2, { { f = 't5' } }, 't5', 999) end
      if st.tlMax > 700 and crossed(st.tl, tl, math.floor(st.tlMax / 2)) and st.fromStart then R.push(2, posSegs(pos, { { f = 'half' } }), 'half', 999) end
      st.tl = tl
    end
  end

  if me.lapCount > st.lap then st.lap = me.lapCount; raceLap(sim, ctx, me, list, idx, pos, a, b, left) end
  tyresAndFuel(dt, sim, ctx, me, left)
end

-- ---------- questions du pilote ----------
function I.answer(what, ctx)
  local sim, me = ac.getSim(), ac.getCar(0)
  if not me or not ctx then return nil end
  if what == 'gaps' then return gapsMsg(ctx) or posSegs(myPos(ctx) or 0)
  elseif what == 'tyres' then local u = wearNow(me); return { { f = u > 0.65 and 'tyres_bad' or u > 0.35 and 'tyres_mid' or 'tyres_ok' } }
  elseif what == 'fuel' then
    local fl, left = fuelLaps(me), ctx.isRace and lapsLeft(sim, ctx, me) or nil
    local segs = {}
    if fl then segs = { { f = 'fuel_box' }, { num = math.floor(fl) }, { f = 'fuel_laps' } } end
    if left and fl then segs[#segs + 1] = { f = fl >= left and 'fuel_ok' or cfg('REFUEL', 0) == 1 and 'fuel_plan' or 'fuel_low' } end
    return #segs > 0 and segs or { { f = 'fuel_ok' } }
  elseif what == 'mate' then
    local m = ctx.mate and ctx.mate >= 0 and ac.getCar(ctx.mate)
    return m and { { f = 'mate_is' }, { p = m.racePosition or 0 }, { x = '.' } } or { { f = 'no_mate' } }
  elseif what == 'box' then return { { f = 'box_now' } }
  elseif what == 'weather' then return { { f = (sim.rainWetness or 0) > 0.05 and 'weather_wet' or 'weather_dry' } }
  elseif what == 'check' then return { { f = 'radio_check' } }
  elseif what == 'flags' then
    local tr = trackOf(ctx)
    if tr.mode == 'vsc' then return { { f = tr.phase == 'ending' and (tr.label == 'FCY' and 'fcy_end' or 'vsc_end') or (tr.label == 'FCY' and 'fcy_on' or 'vsc_on') } }
    elseif tr.mode == 'sc' then return { { f = tr.phase == 'ending' and 'sc_off' or 'sc_on' } }
    elseif tr.mode == 'red' then return { { f = 'red_on' } } end
    local y = (tr.yellows or EMPTY)[1]
    return y and place(y, { { f = 'yl' } }) or { { f = 'all_green' } }
  end
  return nil
end

-- etat de la piste en une ligne, pour les reponses libres
function I.trackText()
  local tr = trackOf(lastCtx)
  local fcy = tr.label == 'FCY'
  if tr.mode == 'vsc' then return (fcy and 'full course yellow' or 'virtual safety car (aucune voiture de sécurité en piste)') .. (tr.phase == 'ending' and ', se termine dans quelques secondes' or ' en cours') end
  if tr.mode == 'sc' then return tr.phase == 'ending' and 'safety car en piste, elle rentre à la fin de ce tour' or 'safety car en piste' end
  if tr.mode == 'red' then return 'drapeau rouge' end
  local out = {}
  for _, y in ipairs(tr.yellows or EMPTY) do out[#out + 1] = (R.build(place(y, {})):gsub('%.$', '')) end
  return #out > 0 and ('drapeau jaune : ' .. table.concat(out, ' ; ')) or 'piste verte, aucun drapeau'
end
function I.drs() local me = ac.getCar(0); return me ~= nil and drsOk(ac.getSim(), me) end
function I.standings(race) return standings(ac.getSim(), race, scOf(lastCtx)) end

-- ---------- boucle ----------
function I.reset()
  brief = { t = 0 }
  st = nil; lastCtx = nil; wearInv = nil; penAt = -99; penMsg = nil
end

function I.update(dt, sim, ctx, radio)
  R = radio
  clock = clock + dt
  lastCtx = ctx
  local me = ac.getCar(0)
  if not me then return end
  briefing(dt, sim, ctx, me)
  if not sim.isSessionStarted then return end
  -- nouvelle seance, ou seance redemarree
  if not st or st.sess ~= sim.currentSessionIndex or st.race ~= ctx.isRace or me.lapCount < st.lap then
    st = { sess = sim.currentSessionIndex, race = ctx.isRace, lap = me.lapCount, mode = 'green', modeT = 0, yel = {}, yelOld = {}, posT = 0, lastPosMsg = -999,
      gapA = {}, gapB = {}, pitSeen = {}, pitNow = {}, comps = {}, warnWear = 0, fromStart = me.lapCount == 0, pitLap = true }
  end
  penalties()
  regime(dt, sim, ctx, me)
  yellows(sim, ctx, me)
  carHealth(dt, me)
  weather(sim, me)
  if ctx.isRace then racePart(dt, sim, ctx, me) else sessionPart(dt, sim, ctx, me) end
end

return I
