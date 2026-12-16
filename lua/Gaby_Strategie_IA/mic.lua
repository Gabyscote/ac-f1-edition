-- Ingenieur a la voix : tu parles (ou tu ecris), il repond avec sa voix et dans le widget radio.
-- Reconnaissance vocale : moteur Windows (System.Speech) lance en tache de fond ; aucune connexion internet.
-- Gabriel Roger & Claude, 2026
local M = {}
-- prenom du pilote (PLAYER dans f1e_ia.ini, ecrit par le launcher)
local function pname() local n = M.cfg and M.cfg.PLAYER; return (type(n) == 'string' and n ~= '') and n or 'Gabriel' end

M.radio = nil            -- module radio
M.continuous = true      -- reste a l'ecoute tant que la fenetre est ouverte
M.state = 'idle'         -- idle | listening | thinking
M.heard = ''
M.answer = ''
M.err = nil
M.text = ''
M.log = {}

local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local DATA_DIR = APP_DIR .. '/data'
local NAMES = DATA_DIR .. '/mic_noms.txt'
local OUT = DATA_DIR .. '/mic_sortie.txt'
local STOPF = DATA_DIR .. '/mic_stop.txt'
-- journal de diagnostic (data/radio_diag.log)
local function diag(m)
  pcall(function() local f = io.open(DATA_DIR .. '/radio_diag.log', 'a'); if f then f:write(os.date('%H:%M:%S') .. ' ' .. tostring(m) .. '\n'); f:close() end end)
end
M.diag = diag

local LISTEN_S = 7

local lastDraw = -99
local nextListen = 0
local proc = nil
local startedAt = 0
local fails = 0
local btn = nil

-- ---------- texte : minuscules sans accents ----------
local ACC = { ['é']='e', ['è']='e', ['ê']='e', ['ë']='e', ['à']='a', ['â']='a', ['ä']='a', ['î']='i', ['ï']='i', ['ô']='o', ['ö']='o', ['ù']='u', ['û']='u', ['ü']='u', ['ç']='c',
  ['É']='e', ['È']='e', ['À']='a', ['Ç']='c', ['ø']='o', ['ö']='o', ['ñ']='n', ['ó']='o', ['á']='a', ['í']='i', ['ú']='u', ['ć']='c', ['š']='s', ['č']='c', ['ž']='z', ['ł']='l' }
local function norm(s)
  s = tostring(s or '')
  for k, v in pairs(ACC) do s = s:gsub(k, v) end
  s = s:lower():gsub('[^%w]+', ' '):gsub('^%s+', ''):gsub('%s+$', '')
  return s
end
local function lastName(i) local n = ac.getDriverName(i) or ''; return n:match('(%S+)$') or n end

-- ---------- les pilotes en piste ----------
local function drivers()
  local sim = ac.getSim()
  local list = {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.isConnected ~= false then
      local n = ac.getDriverName(i) or ''
      if n ~= '' then list[#list + 1] = { i = i, name = n, last = lastName(i), key = norm(lastName(i)), full = norm(n) } end
    end
  end
  return list
end

local function writeNames()
  local seen, out = {}, {}
  for _, d in ipairs(drivers()) do
    if d.last ~= '' and not seen[d.last] and #d.last >= 3 then seen[d.last] = true; out[#out + 1] = d.last end
  end
  pcall(function() local f = io.open(NAMES, 'w'); if f then f:write(table.concat(out, '\n')); f:close() end end)
end

local function findDriver(text)
  local t = ' ' .. norm(text) .. ' '
  local best, bl
  for _, d in ipairs(drivers()) do
    if d.key ~= '' and #d.key >= 3 and t:find(' ' .. d.key .. ' ', 1, true) and (not bl or #d.key > bl) then best, bl = d, #d.key end
  end
  return best
end

-- ---------- classement ----------
local function isRace()
  local ok, ty = pcall(function() return ac.getSession(ac.getSim().currentSessionIndex).type end)
  return ok and ty == ac.SessionType.Race
end
local function rankOf(i)
  local c = ac.getCar(i)
  if not c then return 0 end
  if isRace() and (c.racePosition or 0) > 0 then return c.racePosition end
  -- essais / qualifs : classement au meilleur tour
  local list = {}
  for k = 0, ac.getSim().carsCount - 1 do
    local x = ac.getCar(k)
    if x and x.isConnected ~= false then list[#list + 1] = { k = k, t = (x.bestLapTimeMs and x.bestLapTimeMs > 0) and x.bestLapTimeMs or 1e12 } end
  end
  table.sort(list, function(a, b) return a.t < b.t end)
  for p, e in ipairs(list) do if e.k == i then return p end end
  return 0
end
local function fmtLap(ms)
  if not ms or ms <= 0 then return '—' end
  local m = math.floor(ms / 60000)
  local s = (ms - m * 60000) / 1000
  return (string.format('%d:%06.3f', m, s):gsub('%.', ','))
end
local function fmtGap(s) return (string.format('%.1f', math.abs(s)):gsub('%.', ',')) end

-- ---------- reponses ----------
local function speak(segs, plain)
  local R = M.radio
  if not R then return end
  M.answer = plain
  if R.ask then R.ask(segs, plain) else R.post('INGÉNIEUR', plain) end
end
local function textOnly(plain)
  M.answer = plain
  local R = M.radio
  if R and R.post then pcall(R.post, 'INGÉNIEUR', plain) end
  -- reponse simple : dite quand meme a voix haute (voix de l'ingenieur, via le launcher)
  if web and web.post and JSON and R and R.playFile then
    local port = math.floor(tonumber(M.cfg and M.cfg.ENG_PORT) or 8726)
    local okB, body = pcall(JSON.stringify, { text = plain })
    if okB then pcall(web.post, 'http://127.0.0.1:' .. port .. '/api/say', { ['Content-Type'] = 'application/json' }, body, function(err, resp)
      local okP, j = pcall(JSON.parse, resp and resp.body or '')
      if not err and okP and type(j) == 'table' and j.wav then pcall(R.playFile, j.wav, j.dur) else diag('voix simple : echec ' .. tostring(err)) end
    end) end
  end
end

local function whereIs(d)
  local R = M.radio
  local sim = ac.getSim()
  local c = ac.getCar(d.i)
  if not c then return textOnly('Je ne trouve pas ' .. d.name .. '.') end
  if d.i == 0 then
    local p = rankOf(0)
    return speak({ { f = 'you_are' }, { p = p } }, 'Tu es P' .. p .. '.')
  end
  if c.isRetired then return textOnly(d.last .. ' est hors course.') end
  local pos, mine = rankOf(d.i), rankOf(0)
  if not isRace() then
    local me = ac.getCar(0)
    local bt = c.bestLapTimeMs
    local txt = d.last .. ' : P' .. pos .. ' au chrono'
    if bt and bt > 0 then txt = txt .. ', meilleur tour ' .. fmtLap(bt) end
    if bt and bt > 0 and me and me.bestLapTimeMs and me.bestLapTimeMs > 0 then
      local g = (bt - me.bestLapTimeMs) / 1000
      txt = txt .. (g < 0 and (', ' .. fmtGap(g) .. ' s plus rapide que toi') or (', ' .. fmtGap(g) .. ' s plus lent que toi'))
    end
    if c.isInPitlane then txt = txt .. ' (aux stands)' end
    return textOnly(txt .. '.')
  end
  local ahead = pos < mine
  local g
  if R and R.gapBetween then g = ahead and R.gapBetween(d.i, 0) or R.gapBetween(0, d.i) end
  local segs = { { n = d.i }, { p = pos }, { f = ahead and 'ahead' or 'behind' }, { g = g or 99 } }
  local plain = d.last .. ', P' .. pos .. (ahead and ', devant à ' or ', derrière à ') .. (g and (fmtGap(g) .. ' s') or 'plus de 10 s') .. '.'
  if c.isInPitlane then return textOnly(d.last .. ' est aux stands, P' .. pos .. '.') end
  speak(segs, plain)
end

local function byPos(p)
  for _, d in ipairs(drivers()) do if rankOf(d.i) == p then return d end end
end

local function has(t, ...)
  for _, w in ipairs({ ... }) do if t:find(w, 1, true) then return true end end
  return false
end


-- ---------- cerveau IA : l'ingenieur comprend les phrases libres et repond comme un humain ----------
local wearInv = nil
local function tyreLong(i, c)
  local ok, n = pcall(ac.getTyresLongName, i, c.compoundIndex)
  if ok and n and n ~= '' then return n end
  local ok2, s = pcall(ac.getTyresName, i, c.compoundIndex)
  return ok2 and s or '?'
end
local function factsText(text)
  local sim = ac.getSim()
  local me = ac.getCar(0)
  if not me then return '' end
  local R = M.radio
  local L = {}
  local function add(s) L[#L + 1] = s end
  local race = isRace()
  local ok, ses = pcall(ac.getSession, sim.currentSessionIndex)
  local lapsTot = (ok and ses and ses.laps and ses.laps > 0) and ses.laps or 0
  add('Séance : ' .. (race and 'course' or ((ok and ses and tostring(ses.name)) or 'essais')) .. (lapsTot > 0 and (' de ' .. lapsTot .. ' tours') or ''))
  local p = rankOf(0)
  add(pname() .. ' est P' .. p .. ' sur ' .. sim.carsCount .. ' voitures' .. (race and '' or ' (classement au meilleur tour)'))
  add('Tour en cours : ' .. (me.lapCount + 1) .. (lapsTot > 0 and (' sur ' .. lapsTot .. ' (reste ' .. math.max(0, lapsTot - me.lapCount) .. ')') or ''))
  local function gapTxt(a, b)
    local g = R and R.gapBetween and R.gapBetween(a, b)
    return g and (' à ' .. fmtGap(g) .. ' s') or ''
  end
  local ah, bh = byPos(p - 1), byPos(p + 1)
  if ah then add('Devant : P' .. (p - 1) .. ' ' .. ah.last .. (race and gapTxt(ah.i, 0) or '')) end
  if bh then add('Derrière : P' .. (p + 1) .. ' ' .. bh.last .. (race and gapTxt(0, bh.i) or '')) end
  local top = {}
  for k = 1, math.min(5, sim.carsCount) do local x = byPos(k); if x then top[#top + 1] = 'P' .. k .. ' ' .. x.last end end
  if #top > 0 then add('Tête du classement : ' .. table.concat(top, ', ')) end
  local mate = R and R.lastCtx and R.lastCtx.mate
  if mate and mate >= 0 then
    local mc = ac.getCar(mate)
    if mc then add('Coéquipier : ' .. lastName(mate) .. ' P' .. rankOf(mate) .. (rankOf(mate) < p and ' (devant ' .. pname() .. ')' or ' (derrière ' .. pname() .. ')')) end
  end
  if me.bestLapTimeMs and me.bestLapTimeMs > 0 then add('Meilleur tour de ' .. pname() .. ' : ' .. fmtLap(me.bestLapTimeMs) .. ' ; dernier tour : ' .. fmtLap(me.previousLapTimeMs)) end
  -- pneus
  local used = nil
  pcall(function()
    local w = 0
    for k = 0, 3 do w = w + (me.wheels[k].tyreWear or 0) end
    w = w / 4
    if wearInv == nil then wearInv = w > 0.5 end
    used = wearInv and (1 - w) or w
  end)
  add('Pneus : ' .. tyreLong(0, me) .. (used and (', usure ' .. math.floor(used * 100 + 0.5) .. ' %') or '') .. ' ; arrêts au stand déjà faits : ' .. (M.stops or 0))
  if me.fuel and me.fuel > 0 then
    add(string.format('Essence : %.1f L', me.fuel) .. ((me.fuelPerLap and me.fuelPerLap > 0) and string.format(' (≈ %.1f tours de carburant)', me.fuel / me.fuelPerLap) or ''))
  end
  pcall(function()
    local rain, wet = sim.rainIntensity or 0, sim.rainWetness or 0
    add('Météo : ' .. ((rain > 0.05) and 'il pleut' or (wet > 0.15 and 'piste humide' or 'sec')) .. (sim.ambientTemperature and string.format(', air %.0f °C, piste %.0f °C', sim.ambientTemperature, sim.roadTemperature or 0) or ''))
  end)
  if me.isInPitlane then add(pname() .. ' est aux stands') end
  local dd = findDriver(text or '')
  if dd and dd.i ~= 0 then
    local c = ac.getCar(dd.i)
    if c then add('Pilote cité : ' .. dd.last .. ' P' .. rankOf(dd.i) .. ((c.bestLapTimeMs and c.bestLapTimeMs > 0) and (', meilleur tour ' .. fmtLap(c.bestLapTimeMs)) or '') .. (c.isRetired and ', hors course' or '') .. ((race and rankOf(dd.i) < p) and gapTxt(dd.i, 0) or (race and gapTxt(0, dd.i) or ''))) end
  end
  return table.concat(L, '\n')
end

local aiBusy, aiFails = false, 0
local function askAI(text, fallback, extra)
  local cfg = M.cfg
  if not (cfg and tonumber(cfg.ENG_AI) and tonumber(cfg.ENG_AI) > 0 and web and web.post and JSON) then diag('IA coupee (cfg ' .. tostring(cfg and cfg.ENG_AI) .. ')'); return false end
  if aiBusy then diag('IA occupee'); return false end
  if aiFails >= 3 then diag('IA : 3 echecs, pause'); return false end
  local okF, facts = pcall(factsText, text)
  if not okF then diag('donnees course : erreur ' .. tostring(facts)); facts = 'Séance en cours (données détaillées indisponibles).' end
  -- classement en direct (noms par position) : le launcher en tire l'effet sur le championnat
  local order = {}
  pcall(function()
    if isRace() then
      for k = 1, ac.getSim().carsCount do local x = byPos(k); order[#order + 1] = x and x.name or '' end
    end
  end)
  local payload = { q = text, facts = facts, mode = (tonumber(cfg.ENG_AI) == 2) and 'local' or 'auto', order = order, race = isRace() }
  if extra then for k, v in pairs(extra) do if k ~= 'who' then payload[k] = v end end end
  local okB, body = pcall(JSON.stringify, payload)
  if not okB then return false end
  aiBusy = true; M.state = 'thinking'
  diag('IA -> ' .. tostring(text):sub(1, 80))
  local url = 'http://127.0.0.1:' .. tostring(math.floor(tonumber(cfg.ENG_PORT) or 8726)) .. '/api/engineer'
  local done = false
  local function finishAI(j)
    if done then return end
    done = true; aiBusy = false; M.state = 'idle'
    local R = M.radio
    if j and j.text and j.text ~= '' then
      aiFails = 0; M.answer = j.text
      if R then
        pcall(R.post, (extra and extra.who) or 'INGÉNIEUR', j.text)
        if j.wav and R.playFile then pcall(R.playFile, j.wav, j.dur) end
      end
    else
      aiFails = aiFails + 1
      if aiFails >= 3 then setTimeout(function() aiFails = 0 end, 20) end
      diag('IA echec n' .. aiFails .. ' -> reponse simple')
      pcall(fallback)
    end
  end
  local ok = pcall(web.post, url, { ['Content-Type'] = 'application/json' }, body, function(err, resp)
    local j = nil
    diag('IA <- err=' .. tostring(err) .. ' status=' .. tostring(resp and resp.status) .. ' ' .. tostring(resp and resp.body):sub(1, 160))
    if not err and resp and resp.body then local okP, v = pcall(JSON.parse, resp.body); if okP and type(v) == 'table' then j = v end end
    finishAI(j)
  end)
  if not ok then finishAI(nil) end
  -- filet de securite : si rien ne revient au bout de 15 s, on repasse en mode simple
  setTimeout(function() finishAI(nil) end, 15)
  return true
end

-- ---------- reponses du coequipier, annonces de course et briefing (IA) ----------
function M.mateReply(order, mateName, label, fallback)
  local q = '[COÉQUIPIER ' .. tostring(mateName) .. '] ' .. pname() .. ' lui demande par radio : « ' .. tostring(label) .. ' ». Réponds en tant que ' .. tostring(mateName) .. ', une phrase courte avec ton caractère de pilote professionnel.'
  return askAI(q, fallback, { who = tostring(mateName):upper(), voice = 'mate' })
end

local cm = { t = 0, cool = 0, n = 0, prev = {}, sess = -1, sessClock = 0, briefed = -1 }
local function aiOn() local c = M.cfg; return c and tonumber(c.ENG_AI) and tonumber(c.ENG_AI) > 0 end
local function commentUpdate(dt)
  if not aiOn() or aiBusy or aiFails >= 3 then return end
  cm.t = cm.t + dt
  if cm.t < 1 then return end
  cm.t = 0
  local sim = ac.getSim()
  if sim.isPaused or sim.isReplayActive or not isRace() then return end
  local me = ac.getCar(0)
  if not me or me.isRaceFinished then return end
  local R = M.radio
  local now = os.clock()
  if sim.currentSessionIndex ~= cm.sess then cm.sess = sim.currentSessionIndex; cm.sessClock = now; cm.n = 0; cm.cool = now + 120; cm.prev = {} end
  if R and R.speaking and R.speaking() then return end
  -- briefing d'avant-course : une seule fois, sur la grille
  if cm.briefed ~= cm.sess and me.lapCount == 0 and (me.speedKmh or 0) < 10 and now - cm.sessClock > 10 then
    cm.briefed = cm.sess
    local q = '[BRIEFING AVANT-COURSE] ' .. pname() .. ' est sur la grille. Fais un briefing radio de deux phrases courtes : sa place de départ, les pneus et la météo, et un objectif simple pour la course.'
    askAI(q, function() end)
    return
  end
  local p = rankOf(0)
  local ev = nil
  for _, d in ipairs(drivers()) do
    if d.i ~= 0 then
      local c = ac.getCar(d.i)
      if c then
        local pos = rankOf(d.i)
        local near = math.abs(pos - p) <= 3
        local pv = cm.prev[d.i]
        if pv and near and me.lapCount >= 1 and not me.isInPitlane then
          if c.isRetired and not pv.ret then ev = ev or ('[ÉVÉNEMENT] ' .. d.last .. ' (P' .. pos .. ') vient d\'abandonner. Dis à ' .. pname() .. ' ce que ça change pour lui, en une phrase.') end
          if c.isInPitlane and not pv.pit and pos < p and not c.isRetired then ev = ev or ('[ÉVÉNEMENT] ' .. d.last .. ', juste devant à P' .. pos .. ', rentre aux stands. Dis à ' .. pname() .. ' ce que ça peut changer pour sa stratégie, en une phrase.') end
          if c.isInPitlane and not pv.pit and pos > p and pos - p <= 2 and not c.isRetired then ev = ev or ('[ÉVÉNEMENT] ' .. d.last .. ', juste derrière à P' .. pos .. ', rentre aux stands : attention à l\'undercut. Une phrase à ' .. pname() .. '.') end
        end
        cm.prev[d.i] = { ret = c.isRetired, pit = c.isInPitlane }
      end
    end
  end
  -- au plus un message de ce genre toutes les ~4 minutes, 6 par course : l'ingenieur ne bavarde pas
  if ev and now > cm.cool and cm.n < 6 then
    cm.cool = now + 200 + math.random() * 80
    cm.n = cm.n + 1
    askAI(ev, function() end)
  end
end

-- ordres au coequipier a la voix : « laisse-moi passer », « garde ta position », « attaque »...
local function orderOf(t)
  if has(t, ' laisse passer', ' laisse moi passer', ' laisser passer', ' me laisser passer', ' de passer', ' passe moi', ' laisse le passage', ' laisse la place') then return 'swap' end
  if has(t, ' garde la position', ' garde ta position', ' gardez la position', ' garde les positions', ' tiens ta position', ' reste derriere', ' pas de depassement') then return 'hold' end
  if has(t, ' attaque pas', ' attaques pas', ' n attaque', ' ne m attaque', ' ne l attaque', ' evite de l attaquer') then return 'noatt' end
  if has(t, ' course libre', ' roule librement', ' fais ce que tu veux', ' libre ') then return 'free' end
  if has(t, ' augmente le rythme', ' augmente ton rythme', ' accelere', ' pousse', ' plus vite') then return 'push' end
  if has(t, ' attaque') then return 'attack' end
  return nil
end

-- musique (Apple Music, Spotify...) : touches multimedia envoyees par le launcher
local function mediaAction(t)
  if has(t, ' skip', ' musique suivante', ' chanson suivante', ' morceau suivant', ' change de musique', ' change la musique', ' changer de musique', ' passe la musique', ' passe la chanson', ' passe ce morceau', ' autre musique', ' autre chanson', ' prochaine musique', ' prochaine chanson') then return 'next', 'Musique suivante.' end
  if has(t, ' musique precedente', ' chanson precedente', ' morceau precedent', ' reviens a la musique', ' musique d avant') then return 'prev', 'Musique précédente.' end
  if has(t, ' pause la musique', ' mets pause', ' coupe la musique', ' stop la musique', ' arrete la musique', ' remets la musique', ' relance la musique', ' lance la musique', ' mets la musique') then return 'playpause', 'Musique : pause / lecture.' end
  return nil
end
local function doMedia(action, label)
  local cfg = M.cfg
  local port = math.floor(tonumber(cfg and cfg.ENG_PORT) or 8726)
  local ok = web and web.post and pcall(web.post, 'http://127.0.0.1:' .. port .. '/api/media', { ['Content-Type'] = 'application/json' }, '{"action":"' .. action .. '"}', function(err, resp)
    if err or not (resp and resp.body and tostring(resp.body):find('"ok":true')) then
      M.answer = 'Musique : le launcher n\'a pas pu envoyer la commande.'
      if M.radio then pcall(M.radio.post, 'INGÉNIEUR', M.answer) end
    end
  end)
  M.answer = label
  if M.radio then pcall(M.radio.post, 'INGÉNIEUR', label) end
  return ok
end

function M.ask(text)
  text = tostring(text or '')
  diag('question : ' .. text)
  M.heard = text
  local t = ' ' .. norm(text) .. ' '
  local R = M.radio
  if t == '  ' then return end
  table.insert(M.log, 1, text); if #M.log > 8 then M.log[#M.log] = nil end
  local ma, ml = mediaAction(t)
  if ma then doMedia(ma, ml); return end
  local d = findDriver(text)
  local mate = R and R.lastCtx and R.lastCtx.mate
  -- ordre au coequipier (si un autre pilote est cite, ce n'est pas un ordre pour le coequipier)
  local TM = M.team
  if TM and TM.mate and TM.mate >= 0 and (not d or d.i == TM.mate or has(t, ' coequipier')) then
    local o = orderOf(t)
    if o then TM.give(o, M.stab); M.answer = TM.ORDERS[o].label; return end
  end
  if askAI(text, function() M.askRules(text) end) then return end
  return M.askRules(text)
end

-- reponses simples (sans IA) : phrases fixes avec la voix preenregistree
function M.askRules(text)
  text = tostring(text or '')
  local t = ' ' .. norm(text) .. ' '
  local R = M.radio
  local d = findDriver(text)
  local mate = R and R.lastCtx and R.lastCtx.mate
  -- pilote cite d'abord (ou « coequipier »)
  -- rythme d'un pilote
  if d and has(t, ' rythme', ' chrono', ' temps') then
    local c = ac.getCar(d.i)
    if c then return textOnly(d.last .. ' : dernier tour ' .. fmtLap(c.previousLapTimeMs) .. ', meilleur ' .. fmtLap(c.bestLapTimeMs) .. '.') end
  end
  if has(t, ' tours restant', ' combien de tour', ' reste ') then
    local ok, ses = pcall(ac.getSession, ac.getSim().currentSessionIndex)
    local me = ac.getCar(0)
    if ok and ses and ses.laps and ses.laps > 0 and me then return textOnly('Encore ' .. math.max(0, ses.laps - me.lapCount) .. ' tours.') end
    return textOnly('Séance au temps, pas au nombre de tours.')
  end
  if has(t, ' plan', ' strategie') then
    local me = ac.getCar(0)
    local st = M.stops or 0
    return textOnly('Plan : ' .. st .. ' arrêt' .. (st > 1 and 's' or '') .. ' fait' .. (st > 1 and 's' or '') .. ' pour l\'instant. Demande « pneus » pour l\'usure et « essence » pour le carburant.')
  end
  if has(t, ' coequipier') and not has(t, ' ecart') then if R then R.request('mate', R.lastCtx) end; return end
  if d then return whereIs(d) end
  if has(t, ' radio check', ' check radio') then if R then R.request('check', R.lastCtx) end; return end
  if has(t, ' repete') then if R then R.request('repeat', R.lastCtx) end; return end
  if has(t, ' pneu') then if R then R.request('tyres', R.lastCtx) end; return end
  if has(t, ' essence', ' carburant') then if R then R.request('fuel', R.lastCtx) end; return end
  if has(t, ' meteo', ' pluie') then if R then R.request('weather', R.lastCtx) end; return end
  if has(t, ' stand', ' rentre') then if R then R.request('box', R.lastCtx) end; return end
  if has(t, ' ecart') then if R then R.request('gaps', R.lastCtx) end; return end
  if has(t, ' tete', ' premier', ' leader') then local x = byPos(1); if x then return whereIs(x) end end
  if has(t, ' devant') then local x = byPos(rankOf(0) - 1); if x then return whereIs(x) end; return textOnly('Tu es en tête.') end
  if has(t, ' derriere') then local x = byPos(rankOf(0) + 1); if x then return whereIs(x) end; return textOnly('Personne derrière toi.') end
  if has(t, ' position', ' suis je') then
    local p = rankOf(0)
    return speak({ { f = 'you_are' }, { p = p } }, 'Tu es P' .. p .. '.')
  end
  if has(t, ' meilleur tour', ' record') then
    local best, bt
    for _, x in ipairs(drivers()) do local c = ac.getCar(x.i); if c and c.bestLapTimeMs and c.bestLapTimeMs > 0 and (not bt or c.bestLapTimeMs < bt) then best, bt = x, c.bestLapTimeMs end end
    if best then return textOnly('Meilleur tour : ' .. best.last .. ' en ' .. fmtLap(bt) .. '.') end
    return textOnly('Pas encore de tour chronométré.')
  end
  textOnly('Je n\'ai pas compris « ' .. text .. ' ». Essaie : « Où est Hamilton ? », « écarts », « pneus », « essence ».')
end

-- ---------- micro ----------
local function finish(out)
  proc = nil
  local kind, msg = tostring(out or ''):match('^(%u+)|(.*)')
  msg = (msg or ''):gsub('[\r\n]+$', '')
  if kind == 'HEARD' and msg ~= '' then
    fails = 0; M.err = nil; M.state = 'idle'
    M.ask(msg)
  elseif kind == 'ERR' then
    M.err = msg; M.state = 'idle'; fails = fails + 1
  else
    M.state = 'idle'
  end
end

function M.listen(toggle)
  if proc or M.state == 'listening' then return end
  M.mode = 'p'
  if not os.runConsoleProcess then M.err = 'Cette version de CSP ne sait pas lancer le micro.'; return end
  writeNames()
  pcall(function() local f = io.open(OUT, 'w'); if f then f:write(''); f:close() end end)
  pcall(function() os.remove(STOPF) end)
  M.toggle = toggle and true or false
  M.state = 'listening'; M.err = nil; startedAt = os.clock()
  local ok, p = pcall(os.runConsoleProcess, {
    filename = (os.getenv and os.getenv('SystemRoot') or 'C:\\Windows') .. '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    arguments = { '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', APP_DIR .. '/mic.ps1', NAMES, tostring(LISTEN_S), OUT, toggle and STOPF or 'none' },
    workingDirectory = APP_DIR, terminateWithScript = true, timeout = (toggle and 45 or (LISTEN_S + 10)) * 1000,
  }, function(err, data)
    local out = data and data.stdout or ''
    if (not out or out == '') then pcall(function() local f = io.open(OUT, 'r'); if f then out = f:read('*a') or ''; f:close() end end) end
    if err and (not out or out == '') then out = 'ERR|' .. tostring(err) end
    finish(out)
  end)
  if not ok then M.state = 'idle'; M.err = 'Impossible de lancer le micro (' .. tostring(p) .. ')' else proc = p or true end
end

-- un appui ouvre la radio, un second appui la ferme (la phrase est alors envoyee a l'ingenieur)
-- 1) Whisper via le launcher (reconnaissance fiable) ; 2) sinon reconnaissance Windows
local function launcherUrl(r) return 'http://127.0.0.1:' .. tostring(math.floor(tonumber(M.cfg and M.cfg.ENG_PORT) or 8726)) .. '/api/mic/' .. r end
local function toast(t) if ui and ui.toast then pcall(ui.toast, ui.Icons.Microphone, t) end end
local function promptWords()
  local w = { 'Bono', 'pneus', 'essence', 'coéquipier', 'stratégie', 'essais libres', 'qualifications', 'musique', 'laisse-moi passer', 'roule à fond', 'tiens ta position', 'ne m\'attaque pas', 'pousse' }
  pcall(function() local seen = {}; for _, d in ipairs(drivers()) do if d.name and d.name ~= '' and not seen[d.name] then seen[d.name] = true; w[#w + 1] = d.name end end end)
  return 'Radio F1 : ' .. table.concat(w, ', ') .. '.'
end
function M.press()
  diag('appui (etat ' .. tostring(M.state) .. ', mode ' .. tostring(M.mode) .. ')')
  if M.state == 'listening' and M.mode == 'w' then
    M.state = 'closing'; startedAt = os.clock()
    toast('Radio fermée : je réfléchis…')
    local okB, body = pcall(JSON.stringify, { prompt = promptWords() })
    local ok = pcall(web.post, launcherUrl('stop'), { ['Content-Type'] = 'application/json' }, okB and body or '{}', function(err, resp)
      diag('stop <- err=' .. tostring(err) .. ' ' .. tostring(resp and resp.body):sub(1, 200))
      if err and not M.stopRetried then
        M.stopRetried = true; M.state = 'listening'
        return M.press()
      end
      M.stopRetried = false
      local j = nil
      if not err and resp and resp.body then local okP, v = pcall(JSON.parse, resp.body); if okP and type(v) == 'table' then j = v end end
      M.state = 'idle'
      local txt = j and j.text or ''
      if txt ~= '' then M.err = nil; M.ask(txt)
      else M.heard = ''; M.answer = 'Pas entendu (vérifie le micro par défaut de Windows).'; toast(M.answer) end
    end)
    if not ok then M.state = 'idle' end
  elseif M.state == 'listening' and M.toggle then
    pcall(function() local f = io.open(STOPF, 'w'); if f then f:write('1'); f:close() end end)
    M.state = 'closing'
    toast('Radio fermée : j\'écoute la fin…')
  elseif M.state == 'idle' then
    -- on montre tout de suite que la radio est ouverte
    M.state = 'listening'; M.mode = 'w'; M.toggle = true; M.err = nil; startedAt = os.clock()
    toast('Radio OUVERTE : parle, puis ré-appuie pour fermer')
    local ok = web and web.post and pcall(web.post, launcherUrl('start'), { ['Content-Type'] = 'application/json' }, '{}', function(err, resp)
      diag('start <- err=' .. tostring(err) .. ' ' .. tostring(resp and resp.body):sub(1, 200))
      local good = not err and resp and resp.body and tostring(resp.body):find('"started":true', 1, true)
      if not good and M.mode == 'w' and M.state == 'listening' then
        -- Whisper pas encore pret : reconnaissance Windows
        M.state = 'idle'; M.mode = 'p'; M.listen(true)
      end
    end)
    if not ok then diag('web.post impossible -> micro Windows'); M.state = 'idle'; M.mode = 'p'; M.listen(true) end
  end
end

-- debrief radio apres le drapeau a damier : reaction adaptee a ta place et a l'effet sur le championnat
function M.finishRadio(pos)
  if not isRace() then return end
  local q = '[FIN DE COURSE] ' .. pname() .. ' vient de passer sous le drapeau à damier en P' .. tostring(pos) .. '. Fais-lui un court debrief radio, avec l\'émotion qui correspond (victoire, podium, bonne course, déception), en citant ce que ça change au championnat.'
  setTimeout(function() pcall(askAI, q, function() end, { final = true }) end, 7)
end

function M.init(radio)
  M.radio = radio
  if radio then radio.onFinish = M.finishRadio end
  if ac.ControlButton and not btn then
    local ok, b = pcall(ac.ControlButton, 'gaby.f1e/Parler a Bono')
    if ok and b then btn = b end
  end
end

local wasPit = false
-- ordre de course enregistre toutes les 5 s : si tu quittes en pleine course, le launcher peut la relancer dans cet ordre
local snapT = 0
local function snapshotUpdate(dt)
  snapT = snapT + dt
  if snapT < 5 then return end
  snapT = 0
  local sim = ac.getSim()
  if not isRace() or not sim.isSessionStarted or sim.isReplayActive then return end
  local list, lap = {}, 0
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and (c.racePosition or 0) > 0 then list[#list + 1] = { i = i, p = c.racePosition }; if c.racePosition == 1 then lap = c.lapCount end end
  end
  if #list < 2 or lap < 1 then return end
  table.sort(list, function(a, b) return a.p < b.p end)
  local out = {}
  for _, e in ipairs(list) do out[#out + 1] = tostring(e.i) end
  pcall(function() local f = io.open(DATA_DIR .. '/ordre_course.txt', 'w'); if f then f:write('L ' .. lap .. '\n' .. table.concat(out, ',')); f:close() end end)
end

function M.update(dt)
  pcall(commentUpdate, dt)
  pcall(snapshotUpdate, dt)
  local si = ac.getSim().currentSessionIndex
  if si ~= M.sess then M.sess = si; M.stops = 0; wasPit = true end
  local me0 = ac.getCar(0)
  if me0 then if me0.isInPitlane and not wasPit then M.stops = (M.stops or 0) + 1 end; wasPit = me0.isInPitlane end
  if btn then
    local ok, p = pcall(function() return btn:pressed() end)
    if ok and p then M.press() end
  end
  if (M.state == 'listening' or M.state == 'closing') and os.clock() - startedAt > (M.toggle and 50 or (LISTEN_S + 12)) then proc = nil; M.state = 'idle' end
  -- ecoute continue tant que la fenetre est ouverte
  local open = os.clock() - lastDraw < 0.6
  if open and M.continuous and M.state == 'idle' and not M.err and fails < 3 and os.clock() > nextListen then
    if not (M.radio and M.radio.speaking and M.radio.speaking()) then M.listen() end
  end
end

-- fenetre « Ingenieur radio »
function M.draw()
  local t = os.clock()
  if t - lastDraw > 0.8 then nextListen = t + 0.4; fails = 0; M.err = nil end   -- fenetre (re)ouverte : le micro s'allume
  lastDraw = t
  ui.pushFont(ui.Font.Title); ui.text('Ingénieur radio'); ui.popFont()
  local col = M.state == 'listening' and rgbm(0.2, 0.9, 0.3, 1) or rgbm(0.7, 0.7, 0.7, 1)
  ui.textColored(M.state == 'listening' and '● Radio ouverte : parle, puis ré-appuie pour fermer' or (M.state == 'closing' and '… j\'écoute la fin de ta phrase' or '○ Radio fermée'), col)
  if ui.button(M.state == 'listening' and 'Fermer la radio' or (M.state == 'closing' and 'Envoi…' or 'Ouvrir la radio')) then M.press() end
  ui.sameLine()
  if ui.checkbox('Écoute continue', M.continuous) then M.continuous = not M.continuous end
  if M.err then
    ui.textColored('Micro indisponible : ' .. M.err, rgbm(1, 0.6, 0.2, 1))
    if ui.button('Réessayer le micro') then M.err = nil; fails = 0 end
  end
  ui.separator()
  ui.text('Tu peux aussi écrire ta question :')
  local nt, changed, enter = ui.inputText('##question', M.text, ui.InputTextFlags.EnterReturnsTrue)
  M.text = nt or M.text
  if enter and M.text ~= '' then M.ask(M.text); M.text = '' end
  ui.separator()
  if M.heard ~= '' then ui.textWrapped('Toi : ' .. M.heard) end
  if M.answer ~= '' then ui.textWrapped('Ingénieur : ' .. M.answer) end
  ui.separator()
  ui.textWrapped('Exemples : « Où est Hamilton ? » · « Écarts » · « Pneus » · « Essence » · « Mon coéquipier » · « Qui est devant ? » · « Météo » · « Répète » · « Laisse-moi passer » (ordre au coéquipier) · « Rythme de Leclerc » · « Combien de tours ? » · « Le plan ».')
  ui.text('Bouton pour parler à Bono :')
  if btn and btn.control then pcall(function() btn:control(vec2(240, 26), nil, 'Cliquer ici puis appuyer sur un bouton') end) end
  ui.textWrapped('Aussi dans Options > Commandes, tout en bas : « Parler a Bono ».')
end

return M
