-- Radio de l'ingenieur : messages utiles au bon moment, sans repetition, avec voix (synthese Windows) et bips radio
-- Gabriel Roger & Claude, 2026
local R = {}

local PH = {}
pcall(function() PH = require('phrases') end)

local queue = {}          -- messages en attente { prio, segs, key, t }
local lastShown = -999    -- temps du dernier message affiche
local said = {}           -- cle -> temps (anti-repetition)
local st = nil            -- etat de la course
local clock = 0
local GAP_MIN = 10        -- secondes minimum entre deux messages ordinaires
R.level = 2               -- 0 coupe, 1 important seulement, 2 tout
R.enabled = true
R.voice = true
R.volume = 0.8
R.lastText = nil

-- ---------- phrases : familles de variantes (nom_1, nom_2...) ----------
local families = {}
for k, _ in pairs(PH) do
  local fam = k:match('^(.-)_%d+$')
  if fam then families[fam] = families[fam] or {}; table.insert(families[fam], k) end
end
for _, l in pairs(families) do table.sort(l) end
local lastVariant = {}
local function pick(fam)
  local l = families[fam]
  if not l then return PH[fam] and fam or nil end
  if #l == 1 then return l[1] end
  local k
  for _ = 1, 4 do k = l[math.random(#l)]; if k ~= lastVariant[fam] then break end end
  lastVariant[fam] = k
  return k
end

-- ---------- voix : index des phrases enregistrees (cle -> duree, texte) ----------
local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local VOICE_DIR = 'apps/lua/Gaby_Strategie_IA/voice/'
local voiceIdx = nil
local function loadVoice()
  voiceIdx = {}
  local f = io.open(APP_DIR .. '/voice/index.ini', 'r')
  if not f then return end
  for line in f:lines() do
    local k, d, t = line:match('^([%w_]+)=([%d%.]+)|(.*)$')
    if k and k ~= 'VERSION' then voiceIdx[k] = { d = tonumber(d), t = t } end
  end
  f:close()
end

local function fmtGap(s) return (string.format('%.1f', math.abs(s)):gsub('%.', ',')) end
local function gapClip(s) s = math.abs(s); if s >= 9.95 then return 'g_far' end; local t = math.floor(s * 10 + 0.5); return 'g' .. math.floor(t / 10) .. '_' .. (t % 10) end
local ACC = { ['é']='e', ['è']='e', ['ê']='e', ['ë']='e', ['É']='e', ['È']='e', ['à']='a', ['â']='a', ['ä']='a', ['á']='a', ['ã']='a', ['å']='a', ['Á']='a',
  ['î']='i', ['ï']='i', ['í']='i', ['ô']='o', ['ö']='o', ['ó']='o', ['ø']='o', ['õ']='o', ['Ö']='o', ['ù']='u', ['û']='u', ['ü']='u', ['ú']='u', ['Ü']='u',
  ['ç']='c', ['ñ']='n', ['ý']='y', ['ß']='ss', ['ł']='l', ['š']='s', ['č']='c', ['ž']='z', ['ć']='c', ['ř']='r', ['ő']='o', ['ű']='u' }
local function slug(n)
  n = n or ''
  for k, v in pairs(ACC) do n = n:gsub(k, v) end
  n = n:lower():gsub('[^%w]+', '_'):gsub('^_+', ''):gsub('_+$', '')
  return n
end
local function lastName(i) local n = ac.getDriverName(i) or ('#' .. i); return n:match('(%S+)$') or n end
local function nameClip(i) local n = ac.getDriverName(i) or ''; return 'n_' .. slug(n:match('(%S+)$') or n) end

-- un message = suite de morceaux : { f = famille } (phrase avec variantes), { p = position }, { n = voiture }, { g = ecart }, { x = texte libre }
-- -> texte affiche + liste de fichiers voix (nil si une voix manque)
local function build(segs)
  if not voiceIdx then loadVoice() end
  local txt, clips, ok = {}, {}, true
  for _, s in ipairs(segs) do
    local t, c
    if s.f then c = pick(s.f); t = c and (PH[c] or (voiceIdx[c] and voiceIdx[c].t)) or s.f
    elseif s.p then t = 'P' .. s.p; c = 'p' .. s.p
    elseif s.n then t = lastName(s.n); c = nameClip(s.n)
    elseif s.g then t = fmtGap(s.g) .. ' s'; c = gapClip(s.g)
    elseif s.x then t = s.x end
    if t and t ~= '' then txt[#txt + 1] = t end
    if c then if voiceIdx[c] then clips[#clips + 1] = c else ok = false end end
  end
  local text = table.concat(txt, ' '):gsub(' ([,%.!?:])', '%1'):gsub('%s+', ' ')
  return text, (ok and #clips > 0) and clips or nil
end

-- ---------- lecture : bip d'ouverture, morceaux, bip de fermeture ----------
local playing = nil       -- { clips, i, t, audio }
-- les sons lus depuis un fichier sont tres faibles par defaut dans AC : le HUD CMRT les joue a x5 ; on fait pareil
local VOL_GAIN = 10
local function startClip(k)
  local ok, a = pcall(ac.AudioEvent.fromFile, { filename = (k:sub(1, 1) == '@') and k:sub(2) or (VOICE_DIR .. k .. '.wav'), stream = { name = '', size = 0 }, use3D = false, loop = false }, false)
  if ok and a then pcall(function() a.volume = R.volume * VOL_GAIN; a:start() end); return a end
  return nil
end
local function stopAudio(a) if a then pcall(function() a:stop() end); pcall(function() a:dispose() end) end end
local fileDur = {}
local function clipDur(k)
  if fileDur[k] then return fileDur[k] end
  if k == 'radio_in' then return 0.62 end
  if k == 'radio_out' then return 0.55 end
  return (voiceIdx[k] and voiceIdx[k].d or 1) + 0.03
end
-- pendant que l'ingenieur parle, le son du jeu (moteur, pneus, vent, adversaires...) baisse, puis remonte doucement
local DUCK_CH = { 'engine', 'transmission', 'tyres', 'wind', 'opponents', 'surfaces', 'dirt', 'carComponents', 'track', 'weather', 'rain' }
local duck = { f = 1, base = nil }
R.duckLevel = 0.3
local function duckUpdate(dt, speaking)
  local target = speaking and R.duckLevel or 1
  if math.abs(duck.f - target) < 0.001 and (target == 1 and not duck.base) then return end
  if not duck.base then
    duck.base = {}
    for _, ch in ipairs(DUCK_CH) do local ok, v = pcall(ac.getAudioVolume, ch, -1, -1); if ok and v and v >= 0 then duck.base[ch] = v end end
  end
  local k = math.min(1, dt * (speaking and 6 or 2.5))
  duck.f = duck.f + (target - duck.f) * k
  if not speaking and duck.f > 0.995 then duck.f = 1 end
  for ch, v in pairs(duck.base) do pcall(ac.setAudioVolume, ch, v * duck.f, -1, false) end
  if duck.f == 1 then duck.base = nil end
end
function R.release()
  if duck.base then for ch, v in pairs(duck.base) do pcall(ac.setAudioVolume, ch, v, -1, false) end end
  duck.base = nil; duck.f = 1
end

local function voiceUpdate(dt)
  duckUpdate(dt, playing ~= nil)
  if not playing then return end
  playing.t = playing.t - dt
  if playing.t > 0 then return end
  stopAudio(playing.audio)
  playing.i = playing.i + 1
  local k = playing.clips[playing.i]
  if not k then playing = nil; return end
  playing.audio = startClip(k)
  playing.t = clipDur(k)
end
local function play(clips)
  if not R.voice or not clips or #clips == 0 then return false end
  if playing then stopAudio(playing.audio) end
  local seq = { 'radio_in' }
  for _, c in ipairs(clips) do seq[#seq + 1] = c end
  seq[#seq + 1] = 'radio_out'
  playing = { clips = seq, i = 0, t = 0 }
  voiceUpdate(0)
  return true
end
-- phrase generee a la volee (IA de l'ingenieur) : fichier wav + duree en secondes
function R.playFile(path, dur)
  if not path or path == '' then return false end
  local k = '@' .. path
  fileDur[k] = (tonumber(dur) or 3) + 0.05
  return play({ k })
end
-- compatibilite : R.say({ 'famille' ou 'cle' })
function R.say(list)
  local segs = {}
  for _, k in ipairs(list or {}) do segs[#segs + 1] = { f = k } end
  local _, clips = build(segs)
  return play(clips)
end

-- message affiche : dans le widget « CMRT Radio » s'il est ouvert, sinon en message en haut de l'ecran
function R.post(who, text)
  R.current = { who = who, text = text, t = clock }
  R.seq = (R.seq or 0) + 1
  pcall(ac.store, 'gabyStrat.radio', R.seq .. '|' .. tostring(who or 'INGÉNIEUR') .. '|' .. tostring(text or ''))
  -- petite notification discrete dans le coin (plus de gros bandeau en haut de l'ecran)
  if clock - (R.widgetSeen or -99) > 1 and ui and ui.toast then
    pcall(ui.toast, ui.Icons.Microphone, (who == 'INGÉNIEUR' and 'Ingénieur' or tostring(who)) .. ' : ' .. tostring(text or ''))
  end
end
function R.clock() return clock end
function R.seen() R.widgetSeen = clock end
function R.speaking() return playing ~= nil end
function R.reloadVoice() voiceIdx = nil end

-- prio : 0 info, 1 normal, 2 utile, 3 important, 4 urgent ; key : anti-repetition (cooldown en s)
local function push(prio, segs, key, cooldown)
  if not R.enabled or R.level == 0 then return end
  if R.level == 1 and prio < 2 then return end
  if type(segs) == 'string' then segs = { { x = segs } } end
  if key and said[key] and clock - said[key] < (cooldown or 60) then return end
  if key then said[key] = clock end
  for _, q in ipairs(queue) do if key and q.key == key then return end end
  queue[#queue + 1] = { prio = prio, segs = segs, key = key, t = clock }
  table.sort(queue, function(a, b) return a.prio > b.prio or (a.prio == b.prio and a.t < b.t) end)
  while #queue > 4 do table.remove(queue) end
end
R.push = push

local function show()
  if #queue == 0 then return end
  local q = queue[1]
  if clock - q.t > 20 and q.prio < 3 then table.remove(queue, 1); return end  -- plus d'actualite
  if clock - lastShown < (q.prio >= 3 and 3 or GAP_MIN) then return end
  if playing and q.prio < 4 then return end -- on ne coupe pas l'ingenieur, sauf urgence
  table.remove(queue, 1)
  lastShown = clock
  local text, clips = build(q.segs)
  R.lastText = text
  R.post('INGÉNIEUR', text)
  play(clips)
  ac.log('[F1E radio] ' .. text)
end

-- ---------- chronometrage : ecarts exacts (temps reel entre deux voitures au meme point de la piste) ----------
local NB = 400
local timing = {}
local function timingUpdate(sim)
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c then
      local tm = timing[i]
      if not tm then tm = { t = {}, b = nil }; timing[i] = tm end
      local b = math.floor((c.splinePosition % 1) * NB)
      if tm.b == nil then tm.b = b; tm.t[b] = clock
      elseif b ~= tm.b then
        local k = tm.b
        local n = 0
        repeat k = (k + 1) % NB; tm.t[k] = clock; n = n + 1 until k == b or n > NB / 4
        tm.b = b
      end
    end
  end
end
-- temps (s) entre la voiture « devant » et la voiture « derriere » : depuis quand celle de devant est passee la ou est celle de derriere
local function gapBetween(ahead, behind)
  local cb, ta = ac.getCar(behind), timing[ahead]
  if not cb or not ta then return nil end
  local b = math.floor((cb.splinePosition % 1) * NB)
  local t = ta.t[b]
  if not t then return nil end
  local g = clock - t
  if g < 0 or g > 200 then return nil end
  return g
end
R.gapBetween = gapBetween

-- classement (ordre officiel d'AC) ; les voitures aux stands / arretees ne comptent pas comme « juste devant / derriere »
local function onTrack(c)
  if not c then return false end
  if c.isInPitlane or c.isInPit then return false end
  local ret = false
  pcall(function() ret = c.isRetired == true end)
  return not ret
end
local function standings(sim)
  local list = {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.isConnected ~= false and (c.racePosition or 0) > 0 then list[#list + 1] = { i = i, c = c, pos = c.racePosition } end
  end
  table.sort(list, function(a, b) return a.pos < b.pos end)
  return list
end
local function neighbours(list, idx, scIdx)
  local a, b
  for k = idx - 1, 1, -1 do local e = list[k]; if e.i ~= scIdx and onTrack(e.c) then a = e; break end end
  for k = idx + 1, #list do local e = list[k]; if e.i ~= scIdx and onTrack(e.c) then b = e; break end end
  return a, b
end

local function gapsMsg(list, idx, pos, scIdx)
  local a, b = neighbours(list, idx, scIdx)
  local segs = { { p = pos }, { x = '.' } }
  local any = false
  if a then local g = gapBetween(a.i, 0); if g then segs[#segs + 1] = { n = a.i }; segs[#segs + 1] = { f = 'ahead' }; segs[#segs + 1] = { g = g }; any = true end end
  if b then local g = gapBetween(0, b.i); if g then if any then segs[#segs + 1] = { x = ',' } end; segs[#segs + 1] = { n = b.i }; segs[#segs + 1] = { f = 'behind' }; segs[#segs + 1] = { g = g }; any = true end end
  segs[#segs + 1] = { x = '.' }
  return any and segs or nil
end

-- ---------- annonces du HUD CMRT (drapeaux, spotter, depart, arrivee) dites par l'ingenieur ----------
local CMRT = {
  CMRT_EXT_yellow_flag = { 'flag_yellow', 3 }, CMRT_EXT_green_flag = { 'flag_green', 2 },
  CMRT_EXT_green_flag_clear = { 'flag_clear', 2 }, CMRT_EXT_blue_flag = { 'flag_blue', 3 },
  CMRT_EXT_blue_flag_warn = { 'flag_blue', 3 }, CMRT_EXT_red_flag = { 'flag_red', 4 },
  CMRT_EXT_black_flag = { 'flag_black', 4 }, CMRT_EXT_penalty_flag = { 'flag_pen', 3 },
  CMRT_EXT_white_flag = { 'flag_white', 3 }, CMRT_EXT_white_flag_last = { 'lastlap', 3, 'lastlap' },
  CMRT_EXT_race_start = { 'start', 4, 'start' },
}
local SPOT = { left = 'sp_left', right = 'sp_right', middle = 'sp_both', triple = 'sp_three', clear = 'sp_clear', still = 'sp_still', hold = 'sp_hold' }
local cmrtSeen = nil
local function spotKey(name)
  if name:find('triple') then return SPOT.triple end
  if name:find('clear') then return SPOT.clear end
  if name:find('left') then return SPOT.left end
  if name:find('right') then return SPOT.right end
  if name:find('middle') then return SPOT.middle end
  if name:find('still') then return SPOT.still end
  if name:find('hold') then return SPOT.hold end
  return nil
end
local function cmrtPoll()
  local log = ac.load and ac.load('gabyStrat.cmrt')
  if type(log) ~= 'string' or log == '' then return end
  for ns, name in log:gmatch('(%d+):([%w_]+)') do
    local n = tonumber(ns)
    if cmrtSeen == nil then cmrtSeen = n end
    if n > cmrtSeen then
      cmrtSeen = n
      local m = CMRT[name]
      if m then push(m[2], { { f = m[1] } }, m[3] or ('cmrt_' .. m[1]), m[3] and 999 or 8)
      elseif not name:find('win') and not name:find('podium') and not name:find('finish') then
        local sk = spotKey(name)
        if sk and not playing then local _, c = build({ { f = sk } }); if c and R.voice then playing = { clips = c, i = 0, t = 0 }; voiceUpdate(0) end end -- spotter : tout de suite, sans bip
      end
    end
  end
end

function R.reset()
  R.release()
  queue = {}; said = {}; st = nil; lastShown = -999; timing = {}
  if playing then stopAudio(playing.audio); playing = nil end
  voiceIdx = nil
end

-- reponse a une question posee a l'ingenieur : segments avec voix si possible, sinon texte seul
function R.ask(segs, plain)
  local lvl = R.level
  R.level = 2
  local _, clips = build(segs)
  if clips and R.voice then
    push(5, segs, nil)
  else
    R.post('INGÉNIEUR', plain or (build(segs)))
  end
  R.level = lvl
  lastShown = -999
end

-- ---------- demandes du menu au volant ----------
function R.request(what, ctx)
  local sim = ac.getSim()
  local me = ac.getCar(0)
  if what == 'repeat' then
    if R.lastText then R.post('INGÉNIEUR', R.lastText) end
    return
  end
  local segs
  if what == 'gaps' then
    local list = standings(sim)
    local idx
    for k, e in ipairs(list) do if e.i == 0 then idx = k end end
    if idx then segs = gapsMsg(list, idx, list[idx].pos, ctx and ctx.scCar) end
  elseif what == 'tyres' then
    local w = 0
    for k = 0, 3 do w = w + (me.wheels[k].tyreWear or 0) end
    w = w / 4
    local used = (st and st.wearInv) and (1 - w) or w
    segs = { { f = used > 0.65 and 'tyres_bad' or used > 0.35 and 'tyres_mid' or 'tyres_ok' } }
  elseif what == 'fuel' then
    local total = ctx and ctx.laps or 0
    local low = total > 0 and me.fuelPerLap and me.fuelPerLap > 0 and me.fuel < me.fuelPerLap * (total - me.lapCount - 0.5)
    segs = { { f = low and 'fuel_low' or 'fuel_ok' } }
  elseif what == 'mate' then
    if ctx and ctx.mate and ctx.mate >= 0 then
      local m = ac.getCar(ctx.mate)
      segs = { { f = 'mate_is' }, { p = m and m.racePosition or 0 } }
    else segs = { { f = 'no_mate' } } end
  elseif what == 'box' then segs = { { f = 'box_now' } }
  elseif what == 'weather' then segs = { { f = (sim.rainWetness or 0) > 0.05 and 'weather_wet' or 'weather_dry' } }
  elseif what == 'check' then segs = { { f = 'radio_check' } } end
  if segs then
    local lvl = R.level
    R.level = 2
    push(5, segs, nil)
    R.level = lvl
    lastShown = -999
  end
end

-- ctx : { isRace, scActive, scCar, mate, laps (total), penalties }
function R.update(dt, sim, ctx)
  clock = clock + dt
  R.lastCtx = ctx
  voiceUpdate(dt)
  timingUpdate(sim)
  local seenVal = ac.load and ac.load('gabyStrat.radioSeen')
  if seenVal ~= nil and seenVal ~= R.lastSeenVal then R.lastSeenVal = seenVal; R.widgetSeen = clock end
  pcall(ac.store, 'gabyStrat.radioSpk', playing ~= nil and 1 or 0)
  R.pubT = (R.pubT or 0) - dt
  if R.pubT <= 0 then
    R.pubT = 1
    if not voiceIdx then loadVoice() end
    pcall(ac.store, 'gabyStrat.voice', (R.voice and R.enabled and R.level > 0 and voiceIdx and voiceIdx.sp_left_1) and 1 or 0)
  end
  cmrtPoll()
  show()
  local me = ac.getCar(0)
  if not me or not sim.isSessionStarted then return end

  -- essais / qualifs : annonce de seance, position provisoire a chaque tour
  if not ctx.isRace then
    local sidx = sim.currentSessionIndex
    if not st or st.sess ~= sidx or st.race then
      st = { sess = sidx, race = false, lap = me.lapCount, best = nil }
      local s = ac.getSession(sidx)
      local quali = s and s.type == ac.SessionType.Qualify
      push(1, { { f = quali and 'quali' or 'practice' } }, 'sess_' .. sidx, 999)
    end
    if me.lapCount > st.lap then
      st.lap = me.lapCount
      local lt = me.previousLapTimeMs or 0
      local valid = true
      pcall(function() valid = me.isLastLapValid ~= false end)
      if valid and lt > 0 and (not st.best or lt < st.best) then
        st.best = lt
        local s = ac.getSession(sidx)
        if s and s.type == ac.SessionType.Qualify and (me.racePosition or 0) > 0 then push(2, { { f = 'qpos' }, { p = me.racePosition } }, 'qpos', 20)
        else push(1, { { f = 'pb' } }, 'pb', 30) end
      end
    end
    return
  end

  if not st or not st.race then
    st = { race = true, lap = me.lapCount, pos = nil, sc = false, wet = sim.rainWetness or 0, best = nil, warnWear = 0, fuelWarn = false,
      finished = false, gapA = {}, gapB = {}, out = {}, mateOut = false, inPit = false, lastPosMsg = -999 }
  end
  local list = standings(sim)
  local idx
  for k, e in ipairs(list) do if e.i == 0 then idx = k end end
  if not idx then return end
  local pos = list[idx].pos
  local total = ctx.laps or 0
  if st.pos == nil then st.pos = pos; st.annPos = pos end

  -- Safety car
  if ctx.scActive and not st.sc then push(4, { { f = 'sc_on' } }, 'sc_on', 30)
  elseif not ctx.scActive and st.sc then push(4, { { f = 'sc_off' } }, 'sc_off', 30) end
  st.sc = ctx.scActive

  -- meteo
  local wet = sim.rainWetness or 0
  if wet > st.wet + 0.15 then push(3, { { f = wet > 0.4 and 'rain_heavy' or 'rain_light' } }, 'rain_up', 90); st.wet = wet
  elseif wet < st.wet - 0.15 then push(3, { { f = 'rain_dry' } }, 'rain_down', 90); st.wet = wet end

  -- stands
  if me.isInPitlane and not st.inPit then st.inPit = true; push(2, { { f = 'pit_in' } }, 'pit_in', 30)
  elseif not me.isInPitlane and st.inPit then st.inPit = false; st.warnWear = 0; push(2, { { f = 'pit_out' } }, 'pit_out', 30) end

  -- changements de position : annonce seulement si la nouvelle position tient 8 s (pas de message pour un echange immediat),
  -- et au plus un message de position toutes les 25 s
  if pos ~= st.pos then st.pos = pos; st.posT = 0 else st.posT = (st.posT or 0) + dt end
  if pos ~= st.annPos and (st.posT or 0) >= 8 and not ctx.scActive and not me.isInPitlane and clock - st.lastPosMsg > 25 and me.lapCount >= 1 then
    if pos < st.annPos then push(2, { { f = 'pos_up' }, { f = 'you_are' }, { p = pos }, { x = '.' } }, 'pos', 20)
    else push(1, { { f = 'pos_dn' }, { f = 'you_are' }, { p = pos }, { x = '.' } }, 'pos', 20) end
    st.annPos = pos; st.lastPosMsg = clock
  elseif me.isInPitlane or ctx.scActive then st.annPos = pos end

  -- abandons : rival juste devant, coequipier
  for _, e in ipairs(list) do
    local ret = false
    pcall(function() ret = e.c.isRetired == true end)
    if ret and not st.out[e.i] then
      st.out[e.i] = true
      if e.i == ctx.mate and not st.mateOut then st.mateOut = true; push(2, { { f = 'mate_out' } }, 'mate_out', 999)
      elseif e.pos == pos - 1 or (e.pos < pos and e.pos >= pos - 2) then push(1, { { n = e.i }, { f = 'out_ahead' } }, 'out_' .. e.i, 999) end
    end
  end

  -- a chaque tour boucle
  if me.lapCount > st.lap then
    st.lap = me.lapCount
    local lap = me.lapCount
    local left = total > 0 and (total - lap) or nil
    local a, b = neighbours(list, idx, ctx.scCar)
    local ga = a and gapBetween(a.i, 0) or nil
    local gb = b and gapBetween(0, b.i) or nil
    -- meilleur tour personnel / meilleur tour en course
    local lt = me.previousLapTimeMs or 0
    if lt > 0 and lap > 1 then
      local fastest = true
      for _, e in ipairs(list) do if e.i ~= 0 and (e.c.bestLapTimeMs or 0) > 0 and e.c.bestLapTimeMs < lt then fastest = false end end
      if (not st.best or lt < st.best) then
        if st.best then
          if fastest and lap > 2 then push(2, { { f = 'fastest' } }, 'fastest', 90) else push(1, { { f = 'pb' } }, 'pb', 120) end
        end
        st.best = lt
      end
    end
    if lap == 1 then push(1, { { f = 'lap1' }, { f = 'you_are' }, { p = pos }, { x = '.' } }, 'lap1', 999)
    elseif left == 1 then push(3, { { f = 'lastlap' } }, 'lastlap', 999)
    elseif left == 5 and total >= 10 then push(2, { { f = 'five_left' } }, 'five', 999)
    elseif left and total >= 8 and left == math.floor(total / 2) then push(1, { { f = 'half' }, { f = 'you_are' }, { p = pos }, { x = '.' } }, 'half', 999)
    else
      -- duel devant : DRS / on revient ; derriere : pression / on creuse ; sinon point des ecarts tous les 3 tours
      local said1 = false
      if a and ga then
        local prev = st.gapA[a.i]
        if ga < 1.0 then push(2, { { f = 'drs_on' }, { n = a.i }, { x = '.' } }, 'drs_' .. a.i, 120); said1 = true
        elseif prev and ga < 3 and prev - ga > 0.4 then push(1, { { f = 'closing' }, { n = a.i }, { x = ':' }, { g = ga }, { x = '.' } }, 'close_' .. a.i, 90); said1 = true end
        st.gapA = { [a.i] = ga }
      end
      if b and gb and not said1 then
        local prev = st.gapB[b.i]
        if gb < 1.0 then push(2, { { n = b.i }, { f = 'pressure' } }, 'press_' .. b.i, 90); said1 = true
        elseif prev and prev < 3 and gb - prev > 0.6 then push(1, { { f = 'pulling' }, { n = b.i }, { x = ':' }, { g = gb }, { x = '.' } }, 'pull_' .. b.i, 120); said1 = true end
        st.gapB = { [b.i] = gb }
      end
      if not said1 and lap % 3 == 0 and left and left > 1 then
        local segs = gapsMsg(list, idx, pos, ctx.scCar)
        if segs then push(0, segs, 'gaps', 60) end
      end
    end
    -- coequipier
    if ctx.mate and ctx.mate >= 0 and lap % 6 == 3 and not st.mateOut then
      local m = ac.getCar(ctx.mate)
      if m and (m.racePosition or 0) > 0 then push(0, { { f = 'mate_is' }, { p = m.racePosition }, { x = '.' } }, 'mate', 120) end
    end
  end

  -- pneus : usure moyenne
  local w = 0
  for k = 0, 3 do w = w + (me.wheels[k].tyreWear or 0) end
  w = w / 4
  if st.wearInv == nil then st.wearInv = w > 0.5 end
  local used = st.wearInv and (1 - w) or w
  if used > 0.55 and st.warnWear < 1 then st.warnWear = 1; push(2, { { f = 'wear1' } }, 'wear1', 600)
  elseif used > 0.72 and st.warnWear < 2 then st.warnWear = 2; push(3, { { f = 'wear2' } }, 'wear2', 600) end

  -- essence
  if total > 0 and me.fuel and me.fuelPerLap and me.fuelPerLap > 0 and not st.fuelWarn then
    local left = total - me.lapCount
    if me.fuel < me.fuelPerLap * (left - 0.5) and left > 1 then st.fuelWarn = true; push(3, { { f = 'fuel' } }, 'fuel', 999) end
  end

  -- arrivee
  if me.isRaceFinished and not st.finished then
    st.finished = true
    if pos == 1 then push(4, { { f = 'win' } }, 'end', 999)
    elseif pos <= 3 then push(4, { { p = pos }, { x = '!' }, { f = 'podium' } }, 'end', 999)
    elseif pos <= 10 then push(4, { { p = pos }, { x = '.' }, { f = 'points' } }, 'end', 999)
    else push(4, { { p = pos }, { x = '.' }, { f = 'finish' } }, 'end', 999) end
    if R.onFinish then pcall(R.onFinish, pos) end
  end
end

return R
