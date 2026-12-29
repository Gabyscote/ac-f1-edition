-- Pneus autorises au Grand Prix : le launcher envoie les gommes seches choisies par le manufacturier pour ce circuit et
-- cette annee (GOMMES=C3,C4,C5 ou GOMMES=S,SS,US dans f1e_ia.ini). Ici : quelles gommes de chaque voiture y correspondent,
-- les IA n'ont que celles-la, et les menus du joueur sautent les autres. Le joueur peut toujours
-- monter les pneus pluie ; une IA ne les garde pas sur une piste seche.
-- Gabyscote & Claude, 2026
local Brain = require('brain')
local G = { list = nil, want = {} }   -- want[i] : pneu que le launcher vient de demander pour l'IA i

local LEGACY = { H = 1, M = 2, S = 3, SS = 4, US = 5, HS = 6 }
local FR = { H = 'dur', M = 'médium', S = 'tendre', SS = 'super tendre', US = 'ultra tendre', HS = 'hyper tendre' }
-- memes gommes d'une epoque a l'autre (nouveaux noms de Pirelli en 2019 : hyper tendre = C5, ultra tendre = C4, tendre = C3...)
local TO_C = { H = 'C1', M = 'C2', S = 'C3', SS = 'C4', US = 'C5', HS = 'C5' }
local TO_C_2018 = { H = 'C1', M = 'C2', S = 'C3', SS = 'C3', US = 'C4', HS = 'C5' }
local FROM_C = { C0 = 'H', C1 = 'H', C2 = 'M', C3 = 'S', C4 = 'SS', C5 = 'US', C6 = 'US' }
local FROM_C_2018 = { C0 = 'H', C1 = 'H', C2 = 'M', C3 = 'S', C4 = 'US', C5 = 'HS', C6 = 'HS' }

local cache, AI_EVERY, MENU_EVERY = {}, 0.5, 0.1
local st = {}
local function reset() st = { ai = 0, menu = 0, last = {}, tries = 0, aiAt = {}, aiTry = {}, aiOut = {}, clock = 0, saidAt = -99 } end
reset()

function G.configure(cfg)
  G.list, cache, G.want = nil, {}, {}
  reset()
  local txt = cfg and cfg.GOMMES
  if type(txt) ~= 'string' then return end
  local l = {}
  for n in txt:upper():gmatch('[%w]+') do if LEGACY[n] or n:match('^C%d$') then l[#l + 1] = n end end
  if #l >= 2 then G.list = l end
end

-- nom officiel d'une gomme (C3, SS, M...) ; nil pour une gomme hors serie (essais, pneus speciaux d'un circuit)
function G.official(short, long)
  local s, l = string.upper(short or ''), string.lower(long or '')
  local c = s:match('^C(%d)') or l:match('%f[%w]c(%d)%f[%W]')
  if c then return 'C' .. c end
  if l:find('stripe', 1, true) or l:find('fuji', 1, true) or l:find('test', 1, true) then return nil end
  if LEGACY[s] then return s end
  if l:find('super%s*hard') then return nil end
  if l:find('hyper', 1, true) then return 'HS' end
  if l:find('ultra', 1, true) then return 'US' end
  if l:find('super', 1, true) then return 'SS' end
  if l:find('soft', 1, true) then return 'S' end
  if l:find('medium', 1, true) then return 'M' end
  if l:find('hard', 1, true) then return 'H' end
  return nil
end
local function softness(n) return LEGACY[n] or tonumber(n:sub(2)) end

-- wanted : noms du Grand Prix ; tyres : { { short, long }, ... } dans l'ordre de la voiture (index 0 en premier)
-- renvoie nil (pas de limite) ou { ok = { [index] = true }, names = { du plus dur au plus tendre }, wet, soft, count }
function G.match(wanted, tyres)
  if not wanted then return nil end
  local dry, wet, seen, nDry, isC, has2018 = {}, {}, {}, 0, false, false
  for k, t in ipairs(tyres) do
    if Brain.isWet(t[1], t[2]) then wet[k - 1] = true
    else
      nDry = nDry + 1
      local n = G.official(t[1], t[2])
      if n and not seen[n] then
        seen[n] = true; dry[#dry + 1] = { index = k - 1, name = n, soft = softness(n) }
        if n:match('^C') then isC = true end
        if n == 'HS' then has2018 = true end
      end
    end
  end
  if nDry <= #wanted or #dry < 2 then return nil end   -- la voiture n'a deja que les gommes d'un week-end
  local wantHS = false
  for _, n in ipairs(wanted) do if n == 'HS' then wantHS = true end end
  local left, exact = {}, 0
  local r = { ok = {}, names = {}, wet = wet, soft = {}, count = #tyres }
  local chosen = {}
  local function take(d) d.used = true; r.ok[d.index] = true; chosen[#chosen + 1] = d end
  for _, n in ipairs(wanted) do
    local w = n
    if isC and LEGACY[n] then w = (wantHS and TO_C_2018 or TO_C)[n]
    elseif not isC and not LEGACY[n] then w = (has2018 and FROM_C_2018 or FROM_C)[n] end
    local hit = false
    for _, d in ipairs(dry) do if d.name == w and not d.used then take(d); hit = true; exact = exact + 1; break end end
    if not hit then left[#left + 1] = softness(w) end
  end
  if exact == 0 then return nil end
  -- gomme que la voiture n'a pas (C6 sur les packs 2025) : la plus proche encore libre, pour garder le meme nombre de choix
  for _, s in ipairs(left) do
    local best
    for _, d in ipairs(dry) do if not d.used and (not best or math.abs(d.soft - s) < math.abs(best.soft - s)) then best = d end end
    if best then take(best) end
  end
  table.sort(chosen, function(a, b) return a.soft < b.soft end)
  for _, d in ipairs(chosen) do r.names[#r.names + 1] = d.name end
  for _, d in ipairs(dry) do r.soft[d.index] = d.soft end
  return r
end

function G.of(car)
  if not G.list then return nil end
  if cache[car] == nil then
    local t = {}
    for k = 0, 10 do
      local n = ac.getTyresName(car, k)
      if not n or n == '' then break end
      t[#t + 1] = { n, ac.getTyresLongName(car, k) or '' }
    end
    if #t == 0 then return nil end
    cache[car] = G.match(G.list, t) or false
  end
  return cache[car] or nil
end
function G.allows(car, index)
  local r = G.of(car)
  return not r or r.ok[index] == true or r.wet[index] == true
end
-- gomme autorisee la plus proche (a egalite, la plus tendre)
function G.nearest(car, index)
  local r = G.of(car)
  if not r then return index end
  local s, best, bd = r.soft[index] or 3, index, 99
  for k in pairs(r.ok) do
    local d = math.abs(r.soft[k] - s) - (r.soft[k] > s and 0.1 or 0)
    if d < bd then best, bd = k, d end
  end
  return best
end
local function isWetTyre(car, k) return Brain.isWet(ac.getTyresName(car, k), ac.getTyresLongName(car, k)) end
-- la gomme seche du milieu de la gamme (voiture sans liste de gommes) ; nil si la voiture n'a que des pneus pluie
local function middleDry(car)
  local dry, count = {}, 0
  while count <= 10 do local n = ac.getTyresName(car, count); if not n or n == '' then break end; count = count + 1 end
  for k = 0, count - 1 do
    if not isWetTyre(car, k) then dry[#dry + 1] = { k, Brain.softRank(ac.getTyresName(car, k), ac.getTyresLongName(car, k), k, count) } end
  end
  table.sort(dry, function(a, b) if a[2] ~= b[2] then return a[2] < b[2] end return a[1] < b[1] end)
  local d = dry[math.ceil(#dry / 2)]
  return d and d[1]
end
-- pneu a remettre a l'IA, nil si le sien convient. L'ordre de monter les slicks se perd parfois : la voiture gardait alors
-- ses intermediaires toute la course sur le sec, puisque les pneus pluie sont « autorises ».
local function aiFix(i, idx, dryTrack)
  local function bad(k) return not G.allows(i, k) or (dryTrack and isWetTyre(i, k)) end
  if not bad(idx) then return nil end
  if G.want[i] and not bad(G.want[i]) then return G.want[i] end
  if G.of(i) then return G.nearest(i, idx) end
  return middleDry(i)
end
-- le joueur fait defiler un menu : on saute les gommes interdites dans le sens ou il va
function G.step(car, from, to)
  if G.allows(car, to) then return to end
  local r = G.of(car)
  if from and from ~= to then
    local d = to > from and 1 or -1
    local k = to + d
    while k >= 0 and k < r.count do
      if G.allows(car, k) then return k end
      k = k + d
    end
    if G.allows(car, from) then return from end
  end
  return G.nearest(car, to)
end

function G.text(car)
  local r = G.of(car)
  if not r then return nil end
  local out, n = {}, #r.names
  for k = n, 1, -1 do
    local role = n == 3 and ({ 'dur', 'médium', 'tendre' })[k]
    out[#out + 1] = r.names[k]:match('^C') and (r.names[k] .. (role and ' (' .. role .. ')' or '')) or FR[r.names[k]]
  end
  return table.concat(out, ', ')
end

local function say(radio, txt)
  if st.clock - st.saidAt < 6 then return end
  st.saidAt = st.clock
  if radio and radio.post then pcall(radio.post, 'DIRECTION DE COURSE', txt) else pcall(ac.setMessage, 'Pneus', txt) end
end

local function snap(key, value, base, set, radio)
  local k = math.floor(value - base + 0.5)
  if k < 0 then return end          -- « ne pas changer » dans le menu d'arret rapide
  local to = G.step(0, st.last[key], k)
  if to ~= k and pcall(set, to + base) then
    say(radio, 'Ces pneus ne sont pas autorisés ici. Tu as droit à : ' .. G.text(0) .. '.')
  end
  st.last[key] = to
end

local function menus(radio)
  local count = G.of(0).count
  -- ecran des reglages, au stand
  local okE, edit = pcall(ac.isSetupAvailableToEdit)
  if okE and edit then
    local ok, list = pcall(ac.getSetupSpinners)
    if ok and list then
      for _, s in ipairs(list) do
        local n = string.upper(tostring(s.name))
        if (n == 'TYRES' or n:find('COMPOUND', 1, true)) and not s.readOnly and s.value and s.max - s.min + 1 == count then
          snap('setup', s.value, s.min, function(v) ac.setSetupSpinnerValue(s.name, v) end, radio)
        end
      end
    end
  end
  -- menu d'arret rapide (le preset affiche)
  if ac.getPitstopSpinners and ac.setPitstopSpinnerValue then
    local ok, list = pcall(ac.getPitstopSpinners)
    if ok and list then
      local preset = ac.getSim().currentQuickPitPreset
      for _, s in ipairs(list) do
        if s.type == 'compound' and not s.readOnly and s.value and s.max == count - 1 then
          snap('arret' .. tostring(preset), s.value, 0, function(v) ac.setPitstopSpinnerValue(s.name, v, preset) end, radio)
        end
      end
    end
  end
end

function G.update(dt, sim, radio, scCar)
  st.clock = st.clock + dt
  st.menu = st.menu + dt
  st.ai = st.ai + dt
  local mine = G.of(0)
  if mine and st.menu >= MENU_EVERY then
    st.menu = 0
    if not st.told and st.clock > 4 then st.told = true; st.saidAt = -99; say(radio, 'Pneus autorisés pour ce Grand Prix : ' .. G.text(0) .. '. Pluie toujours permise.') end
    menus(radio)
  end
  if st.ai < AI_EVERY then return end
  st.ai = 0
  if not physics.allowed() then return end
  local dryTrack = Brain.wetClass(sim) == 0
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar then
      local atRest = c.isInPitlane or c.isInPit or not sim.isSessionStarted
      if not atRest then
        -- arret d'urgence : Nuzzis Pit App remet la gomme la plus tendre a chaque image jusqu'a la sortie de la voie des stands.
        -- La voiture ressort donc avec un pneu interdit : on le change des qu'elle est dehors (3 essais au plus).
        if i > 0 and st.aiAt[i] then
          local to, n = aiFix(i, c.compoundIndex, dryTrack), (st.aiOut[i] or 0) + 1
          if to and n <= 3 and c.isAIControlled then
            st.aiOut[i] = n
            pcall(physics.setAITyres, i, to)
            ac.log(string.format('[F1E] pneus : IA %d sortie des stands en %s, on monte %s', i, tostring(ac.getTyresName(i, c.compoundIndex)), tostring(ac.getTyresName(i, to))))
          else st.aiAt[i], st.aiOut[i] = nil, nil end
        end
        st.aiTry[i] = nil
        if i == 0 then st.tries = 0 end
      elseif i > 0 then
        local to = aiFix(i, c.compoundIndex, dryTrack)
        if not to then G.want[i], st.aiAt[i] = nil, nil
        else
          -- Nuzzis Pit App (ou la gomme montee d'office au depart) a mis un pneu qui ne va pas : on pose le plus proche.
          -- On attend 2 s avant d'agir (le bon pneu est peut-etre deja demande), et 4 essais au plus par passage au stand.
          st.aiAt[i] = st.aiAt[i] or st.clock
          if c.isAIControlled and st.clock - st.aiAt[i] >= 2 and (st.aiTry[i] or 0) < 4 then
            st.aiAt[i] = st.clock; st.aiTry[i] = (st.aiTry[i] or 0) + 1
            pcall(physics.setAITyres, i, to)
            ac.log(string.format('[F1E] pneus : IA %d etait en %s, on monte %s (piste seche : %s)', i, tostring(ac.getTyresName(i, c.compoundIndex)), tostring(ac.getTyresName(i, to)), tostring(dryTrack)))
          end
        end
      elseif not G.allows(0, c.compoundIndex) then
        local to = G.nearest(0, c.compoundIndex)
        if (c.speedKmh or 0) < 5 and st.tries < 3 then
          st.tries = st.tries + 1
          if physics.setTyresCompound and ac.Wheel then pcall(physics.setTyresCompound, 0, ac.Wheel.All, to) else pcall(physics.setAITyres, 0, to) end
        elseif st.tries >= 3 and not st.warned then
          st.warned = true
          say(radio, 'Tu es sur un pneu non autorisé. Change au stand pour : ' .. G.text(0) .. '.')
        end
      end
    end
  end
end

return G
