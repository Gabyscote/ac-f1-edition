-- Radio de l'ingenieur : messages utiles au bon moment, sans repetition, avec voix (synthese Windows) et bips radio
-- Gabriel Roger & Claude, 2026
local R = {}

local PH = {}
pcall(function() PH = require('phrases') end)
local okIng, Ing = pcall(require, 'ingenieur')   -- decide quoi dire et quand ; ce fichier-ci s'occupe de la voix et de la file d'attente

local queue = {}          -- messages en attente { prio, segs, key, t }
local lastShown = -999    -- temps du dernier message affiche
local said = {}           -- cle -> temps (anti-repetition)
local clock = 0
local GAP_MIN = 10        -- secondes minimum entre deux messages ordinaires
R.level = 2               -- 0 coupe, 1 important seulement (ce qui aide a piloter ou a decider : priorite 3 et plus), 2 tout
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
    local k, d, t = line:gsub('%s+$', ''):match('^([%w_]+)=([%d%.]+)|(.*)$')   -- le fichier peut avoir des fins de ligne Windows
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

-- mots enregistres par le launcher (phrases recentes, virages, pilotes, nombres) : texte -> { wav, dur }
local words = {}
local fileDur = {}
local function wordClip(t)
  local w = t and words[t]
  if not w then return nil end
  local k = '@' .. w.wav
  fileDur[k] = (tonumber(w.dur) or 1) + 0.03
  return k
end

-- un message = suite de morceaux : { f = famille } (phrase avec variantes), { any = { cles } } (une de ces phrases), { p = position },
-- { n = voiture }, { g = ecart }, { num = nombre }, { w = nom de virage } (affiche ; dit seulement si le launcher l'a enregistre), { x = texte libre }
-- -> texte affiche + liste de fichiers voix (nil si une voix manque : la phrase entiere est alors demandee au launcher)
local function build(segs)
  if not voiceIdx then loadVoice() end
  local txt, clips, ok = {}, {}, true
  for _, s in ipairs(segs) do
    local t, c
    if s.f or s.any then
      local k = s.any and s.any[math.random(#s.any)] or pick(s.f)
      t = k and (PH[k] or (voiceIdx[k] and voiceIdx[k].t)) or s.f
      -- la voix enregistree doit dire exactement le texte affiche
      c = (k and voiceIdx[k] and voiceIdx[k].t == t) and k or wordClip(t)
      if not c then ok = false end
    elseif s.p then t = 'P' .. s.p; c = voiceIdx['p' .. s.p] and ('p' .. s.p) or wordClip(t); if not c then ok = false end
    elseif s.n then t = lastName(s.n); c = voiceIdx[nameClip(s.n)] and nameClip(s.n) or wordClip(t); if not c then ok = false end
    elseif s.g then t = fmtGap(s.g) .. ' s'; c = voiceIdx[gapClip(s.g)] and gapClip(s.g); if not c then ok = false end
    elseif s.num then t = tostring(s.num); c = wordClip(t); if not c then ok = false end
    elseif s.w then t = s.w; c = wordClip(t)
    elseif s.x then t = s.x; if t:find('%w') then ok = false end end
    if t and t ~= '' then txt[#txt + 1] = t end
    if c then clips[#clips + 1] = c end
  end
  local text = table.concat(txt, ' '):gsub(' ([,%.])', '%1'):gsub('%s+', ' '):gsub(',%.', '.'):gsub(',,', ','):gsub('([%.!?])%.', '%1')
  return text, (ok and #clips > 0) and clips or nil
end
R.build = build

-- texte ecrit -> texte a prononcer (temps au tour, unites, positions)
function R.spoken(t)
  t = tostring(t or '')
  t = t:gsub('(%d+):(%d%d),(%d)%d%d', function(m, s, d) return m .. ' minute ' .. tonumber(s) .. ' et ' .. d .. ' dixièmes' end)
  t = t:gsub('(%d) s([%s%.,%)])', '%1 secondes%2'):gsub('(%d) s$', '%1 secondes'):gsub('P(%d+)', 'P %1'):gsub(' · ', ', ')
  return t
end

local function http(route, payload, cb)
  if not (web and web.post and JSON) then return false end
  local okB, body = pcall(JSON.stringify, payload)
  if not okB then return false end
  local url = 'http://127.0.0.1:' .. tostring(math.floor(tonumber(R.cfg and R.cfg.ENG_PORT) or 8726)) .. route
  return (pcall(web.post, url, { ['Content-Type'] = 'application/json' }, body, function(err, resp)
    local j
    if not err and resp and resp.body then local okP, v = pcall(JSON.parse, resp.body); if okP and type(v) == 'table' then j = v end end
    cb(j)
  end))
end

-- au debut de la seance : le launcher enregistre d'avance tout ce qui manque (il garde les fichiers pour les fois suivantes)
local prep = { t = 5, tries = 0, busy = false, list = nil }
local function prepList()
  local seen, out = {}, {}
  local function add(t) if t and t ~= '' and not seen[t] and not words[t] then seen[t] = true; out[#out + 1] = t end end
  local keys = {}
  for k in pairs(PH) do keys[#keys + 1] = k end
  table.sort(keys)
  for _, k in ipairs(keys) do if not (voiceIdx[k] and voiceIdx[k].t == PH[k]) then add(PH[k]) end end
  for n = 1, 60 do add(tostring(n)) end
  add('80')
  for i = 0, ac.getSim().carsCount - 1 do
    if ac.getDriverName(i) and not voiceIdx[nameClip(i)] then add(lastName(i)) end
  end
  if okIng then for _, n in ipairs(Ing.cornerNames()) do add(n) end end
  return out
end
local function prepUpdate(dt)
  if not R.voice or R.level == 0 or prep.busy or prep.tries >= 20 then return end
  prep.t = prep.t - dt
  if prep.t > 0 then return end
  if not voiceIdx then loadVoice() end
  local list = prepList()
  if #list == 0 then prep.tries = 99; return end
  prep.busy = true; prep.tries = prep.tries + 1; prep.t = 15
  local sent = http('/api/voix/preparer', { texts = list }, function(j)
    prep.busy = false
    if j and type(j.ready) == 'table' then for _, w in ipairs(j.ready) do if w.text and w.wav then words[w.text] = { wav = w.wav, dur = w.dur } end end end
  end)
  if not sent then prep.busy = false; prep.tries = 99 end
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
  if R.saveNotes then R.saveNotes() end
  if duck.base then for ch, v in pairs(duck.base) do pcall(ac.setAudioVolume, ch, v, -1, false) end end
  duck.base = nil; duck.f = 1
end

-- journal de ce que l'ingenieur a dit (celui du jeu est efface a chaque lancement) : garde en memoire, ecrit en fin de seance
R.journal = true
local notes = {}
local function note(kind, text)
  ac.log('[F1E radio] ' .. text)
  if #notes < 400 then notes[#notes + 1] = string.format('%s %6.1f s [%s] %s', os.date('%d/%m %H:%M:%S'), clock, tostring(kind or '-'), text) end
end
local function saveNotes()
  if not R.journal or #notes == 0 then return end
  local list = notes
  notes = {}
  pcall(function()
    local p = APP_DIR .. '/data/radio_journal.log'
    local f = io.open(p, 'r')
    local big = f ~= nil and f:seek('end') > 200000
    if f then f:close() end
    f = io.open(p, big and 'w' or 'a')
    if f then f:write(table.concat(list, '\n'), '\n'); f:close() end
  end)
end
R.saveNotes = saveNotes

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

-- prio : 0 info, 1 normal, 2 utile, 3 important, 4 urgent, 5 reponse au pilote ; key : anti-repetition (cooldown en s)
-- segs : morceaux, texte, ou fonction qui les fabrique au moment de parler (chiffres toujours a jour ; nil = plus rien a dire)
-- opt : { ttl = duree de vie (s), ok = fonction « est-ce encore vrai ? », who = qui parle, topic = sujet (voir R.drop) }
local TTL = { [0] = 12, [1] = 15, [2] = 20, [3] = 20, [4] = 12, [5] = 30 }
local function push(prio, segs, key, cooldown, opt)
  if not R.enabled then return end
  if prio < 5 and (R.level == 0 or (R.level == 1 and prio < 3)) then return end
  if type(segs) == 'string' then segs = { { x = segs } } end
  if key and said[key] and clock - said[key] < (cooldown or 60) then return end
  for _, q in ipairs(queue) do if key and q.key == key then return end end
  if key then said[key] = clock end
  opt = opt or {}
  queue[#queue + 1] = { prio = prio, segs = segs, key = key, t = clock, ttl = opt.ttl or TTL[prio] or 20, ok = opt.ok, who = opt.who, topic = opt.topic }
  table.sort(queue, function(a, b) return a.prio > b.prio or (a.prio == b.prio and a.t < b.t) end)
  while #queue > 6 do table.remove(queue) end
end
R.push = push
-- message ecrit par un autre module (essais, parc ferme, meteo...) : meme file d'attente, meme voix
function R.tell(prio, text, key, cooldown, opt)
  if R.level == 0 or (R.level == 1 and prio < 3) then R.post((opt and opt.who) or 'INGÉNIEUR', text); return end   -- ces consignes restent affichees, sans voix
  opt = opt or {}; opt.ttl = opt.ttl or 45
  push(prio, text, key, cooldown, opt)
end
-- la situation a change : on jette ce qui attendait (priorite <= maxPrio, ou un sujet precis)
function R.drop(maxPrio, topic)
  for k = #queue, 1, -1 do
    local q = queue[k]
    if (topic and q.topic == topic) or (not topic and q.prio <= maxPrio) then table.remove(queue, k) end
  end
end

-- moment calme : on ne parle pas en plein freinage ou en plein virage pour une simple information
local function calm()
  local me = ac.getCar(0)
  if not me then return true end
  local ok, busy = pcall(function() return (me.brake or 0) > 0.15 or math.abs(me.acceleration.x) > 0.9 end)
  return not (ok and busy)
end

local asking = nil        -- phrase demandee au launcher : { t, q, clips }
local WAIT = 3.5          -- au-dela, on se contente des morceaux deja enregistres
-- la phrase d'un seul souffle n'est pas arrivee : on assemble les morceaux enregistres, si c'est encore vrai
local function playSpare(a)
  if a.clips and not playing and (not a.q.ok or a.q.ok()) then play(a.clips); if playing then playing.prio = a.q.prio end end
end
local function sayLive(text, q, clips)
  if not R.voice then return end
  local a = { t = clock, q = q, clips = clips }
  asking = a
  local sent = http('/api/say', { text = R.spoken(text), sansSecours = clips ~= nil }, function(j)
    if asking ~= a then return end
    asking = nil
    -- trop tard, ou plus vrai : le texte est deja a l'ecran, on se tait
    if j and j.wav and clock - a.t < 9 and not playing and (not q.ok or q.ok()) then R.playFile(j.wav, j.dur); if playing then playing.prio = q.prio end
    elseif not (j and j.wav) then playSpare(a) end
  end)
  if not sent then asking = nil; playSpare(a) end
end

local function show()
  if asking and clock - asking.t > (asking.clips and WAIT or 9) then local a = asking; asking = nil; playSpare(a) end
  local k = 1
  while queue[k] do
    local q = queue[k]
    if clock - q.t > q.ttl or (q.ok and not q.ok()) then table.remove(queue, k); if q.key and said[q.key] == q.t then said[q.key] = nil end
    else k = k + 1 end
  end
  local q = queue[1]
  if not q then return end
  if clock - lastShown < (q.prio >= 5 and 0 or q.prio == 4 and 1 or q.prio == 3 and 5 or GAP_MIN) then return end
  -- on ne coupe pas l'ingenieur, sauf urgence ; une urgence ne coupe pas une autre urgence
  if playing and (q.prio < 4 or (playing.prio or 0) >= 4) then return end
  if asking and q.prio < 4 then return end
  if q.prio <= 2 and clock - q.t < math.min(10, q.ttl - 2) and not calm() then return end
  table.remove(queue, 1)
  local segs = q.segs
  if type(segs) == 'function' then local ok, v = pcall(segs); segs = ok and v or nil end
  if not segs then return end
  lastShown = clock
  local text, clips = build(segs)
  R.lastText = text; R.lastSegs = segs
  R.post(q.who or 'INGÉNIEUR', text)
  asking = nil
  -- plusieurs morceaux colles sonnent robotique : sauf urgence, la phrase entiere est demandee d'un seul souffle
  if clips and (#clips == 1 or q.prio == 4) then play(clips); if playing then playing.prio = q.prio end
  else
    if playing then stopAudio(playing.audio); playing = nil end
    sayLive(text, q, clips)
  end
  note(q.key, text)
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

-- ---------- ou sont vraiment les autres voitures (verifie juste avant de parler) ----------
local function onTrack(c) return c ~= nil and not c.isInPitlane and not c.isInPit and c.isRetired ~= true and c.isConnected ~= false end
-- distance (m) entre toi et une voiture qui te suit sur la piste
local function metresBehind(sim, i)
  local me, c = ac.getCar(0), ac.getCar(i)
  local len = (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000
  return ((me.splinePosition - c.splinePosition) % 1) * len
end
R.metresBehind = metresBehind
-- nombre de voitures cote a cote avec toi
local function alongside()
  local me, n = ac.getCar(0), 0
  if not onTrack(me) or (me.speedKmh or 0) < 40 then return 0 end
  for i = 1, ac.getSim().carsCount - 1 do
    local c = ac.getCar(i)
    if onTrack(c) then
      local dx, dz = c.position.x - me.position.x, c.position.z - me.position.z
      local along = dx * me.look.x + dz * me.look.z
      local side = math.sqrt(math.max(0, dx * dx + dz * dz - along * along))
      if math.abs(along) < 7 and side > 0.8 and side < 7 and math.abs(c.position.y - me.position.y) < 3 then n = n + 1 end
    end
  end
  return n
end
-- drapeau bleu : une voiture qui te prend un tour est vraiment la, juste derriere
local function lapperBehind()
  local sim, me = ac.getSim(), ac.getCar(0)
  if not onTrack(me) then return false end
  for i = 1, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if onTrack(c) and (c.lapCount + c.splinePosition) - (me.lapCount + me.splinePosition) > 0.5 then
      local d, g = metresBehind(sim, i), gapBetween(0, i)
      if d > 3 and d < 300 and (not g or g < 4) then return true end
    end
  end
  return false
end

-- ---------- annonces du HUD CMRT (drapeaux, spotter, depart, arrivee) dites par l'ingenieur ----------
local CMRT = {
  CMRT_EXT_yellow_flag = { 'flag_yellow', 3 }, CMRT_EXT_green_flag = { 'flag_green', 2 },
  CMRT_EXT_green_flag_clear = { 'flag_clear', 2 }, CMRT_EXT_blue_flag = { 'flag_blue_1', 3 },
  CMRT_EXT_blue_flag_warn = { 'flag_blue_1', 3 }, CMRT_EXT_red_flag = { 'flag_red', 4 },
  CMRT_EXT_black_flag = { 'flag_black', 4 }, CMRT_EXT_penalty_flag = { 'flag_pen', 3 },
  CMRT_EXT_white_flag = { 'flag_white', 3 }, CMRT_EXT_white_flag_last = { 'lastlap', 3, 'lastlap' },
  CMRT_EXT_race_start = { 'start', 2, 'start' },
}
-- drapeaux que l'ingenieur annonce lui-meme, avec l'endroit et le bon regime (VSC, safety car...) : le HUD ne les double pas
local OWN = { CMRT_EXT_yellow_flag = true, CMRT_EXT_green_flag = true, CMRT_EXT_green_flag_clear = true, CMRT_EXT_red_flag = true, CMRT_EXT_white_flag = true }
-- spotter : seulement une voiture qui arrive a cote, et quand c'est degage. Les rappels (« toujours la », « tiens ta ligne ») ne servent a rien.
local SPOT = { left = 'sp_left', right = 'sp_right', middle = 'sp_both', triple = 'sp_three', clear = 'sp_clear' }
local spotAt = -99         -- derniere voiture annoncee a cote de toi
local cmrtSeen = nil
local function spotKey(name)
  if name:find('triple') then return SPOT.triple end
  if name:find('clear') then return SPOT.clear end
  if name:find('left') then return SPOT.left end
  if name:find('right') then return SPOT.right end
  if name:find('middle') then return SPOT.middle end
  return nil
end
local function spotter(sk)
  if playing or not R.voice or not R.enabled or R.level == 0 then return end
  local n = alongside()
  if sk == SPOT.clear then
    if n > 0 or clock - spotAt > 20 then return end
    spotAt = -99
  else
    if n < ((sk == SPOT.middle or sk == SPOT.triple) and 2 or 1) then return end
    spotAt = clock
  end
  local text, c = build({ { f = sk } })
  if c then playing = { clips = c, i = 0, t = 0 }; voiceUpdate(0); note('spotter', text) end   -- tout de suite, sans bip
end
local function cmrtPoll()
  local log = ac.load and ac.load('gabyStrat.cmrt')
  if type(log) ~= 'string' or log == '' then return end
  local last = tonumber(log:match('(%d+):[%w_]+$'))
  -- premiere lecture, ou HUD recharge : ce qui est deja dans la liste est du passe
  if last and (cmrtSeen == nil or last < cmrtSeen) then cmrtSeen = last end
  for ns, name in log:gmatch('(%d+):([%w_]+)') do
    local n = tonumber(ns)
    if n > cmrtSeen then
      cmrtSeen = n
      local m = CMRT[name]
      if m then
        local mute = (OWN[name] and okIng and Ing.managed()) or (name == 'CMRT_EXT_penalty_flag' and okIng and Ing.recentPenalty())
        local blue = m[1] == 'flag_blue_1'
        -- bleu : AC le laisse parfois affiche alors que personne n'arrive ; hors course, voir « voiture plus rapide » dans ingenieur.lua
        if blue and not (R.lastCtx and R.lastCtx.isRace and lapperBehind()) then mute = true end
        if not mute then push(m[2], { blue and { any = { m[1] } } or { f = m[1] } }, m[3] or ('cmrt_' .. m[1]), m[3] and 999 or (blue and 40 or 8), blue and { ttl = 5, ok = lapperBehind } or nil) end
      elseif not name:find('win') and not name:find('podium') and not name:find('finish') then
        local sk = spotKey(name)
        if sk then spotter(sk) end
      end
    end
  end
end

function R.reset()
  R.release()
  queue = {}; said = {}; lastShown = -999; timing = {}; asking = nil
  prep = { t = 5, tries = 0, busy = false }
  if okIng then Ing.reset() end
  if playing then stopAudio(playing.audio); playing = nil end
  voiceIdx = nil
end

-- reponse a une question posee a l'ingenieur : passe devant tout le reste
function R.ask(segs, plain)
  local _, clips = build(segs)
  push(5, clips and segs or (plain or segs), nil)
end

-- ---------- demandes du menu au volant ----------
function R.request(what, ctx)
  if what == 'repeat' then
    if R.lastSegs then push(5, R.lastSegs, nil) end
    return
  end
  local segs = okIng and Ing.answer(what, ctx or R.lastCtx)
  if segs then push(5, segs, nil) end
end

-- ctx : { isRace, scActive, scCar, mate, laps (total), track (etat de la piste, voir ingenieur.lua) }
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
  pcall(prepUpdate, dt)
  if okIng then
    local ok, err = pcall(Ing.update, dt, sim, ctx, R)
    if not ok and not R.ingErr then R.ingErr = true; ac.log('[F1E radio] erreur ingenieur : ' .. tostring(err)) end
  elseif not R.ingErr then R.ingErr = true; ac.log('[F1E radio] ingenieur absent : ' .. tostring(Ing)) end
  cmrtPoll()
  show()
end

return R
