-- Musique du joueur (Spotify, Apple Music, YouTube Music...) : titre affiche 5 s a chaque nouveau morceau, touches pour changer de morceau, mettre en
-- pause et regler le son. Le titre et le son de la seule appli de musique passent par le launcher (lib/lecteur.js).
-- La souris passee sur le panneau montre des boutons. Marche dans toute partie d'AC Paddock, en ligne aussi (f1e_partie.ini : LECTEUR=1, PORT).
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT). Rien a voir avec musique.lua (musique de fin de course).
-- Gabyscote & Claude, 2026
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local Place = require('place')
local C = {
  show = 5,       -- s a l'ecran, animations comprises
  slide = 0.35,   -- s : entree et sortie
  poll = 0.25,    -- s entre deux lectures
  quick = 0.1,    -- s : apres un changement demande par le joueur
  retry = 2,      -- s : launcher absent
  skip = 3,       -- s : attente du nouveau morceau avant de montrer celui en cours
  settle = 0.4,   -- s : titre sans artiste, il arrive peut-etre apres
  step = 5,       -- points de volume par appui
  flash = 1.2,    -- s : icone de l'action
  mouse = 1.5,    -- s : boutons gardes apres le dernier mouvement de souris
  answer = 6,     -- s : le launcher n'a pas repondu, on n'attend plus
  twin = 0.15,    -- s : le meme appui vu par CSP puis par nous ne compte qu'une fois
  logs = 40,      -- lignes de journal par partie
}
M.config = C
local W, H = 372, 84
local cfg, btns = nil, nil
local clock, polled, known, cand, candAt = 0, -10, nil, nil, 0
local song = nil           -- morceau lu : { title, artist, on, pos, dur, src, cover }
local V = { k = 0, till = 0, swap = 1 } -- k : 0 cache, 1 en place ; till : heure (clock) de fin
local vol = { pend = 0, busy = false, value = nil, err = nil, t = -10 }
local ask = { busy = false, t = -10, miss = 0, csp = false } -- demande du titre au launcher
local skip, prime = nil, false -- skip : le joueur a change de morceau, l'ancien titre n'est plus montre { id, till }
local act, mouse, drawn = nil, { t = -10 }, false
local logged = 0
local function note(t) if logged < C.logs then logged = logged + 1; ac.log('[F1E] musique : ' .. t) end end -- custom_shaders_patch.log

-- meme regle que la garde de partage.js : seulement la partie lancee par AC Paddock
local function load()
  local ok, c = pcall(function()
    local f = io.open(ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/f1e_partie.ini', 'r')
    if not f then return false end
    local c = {}
    for l in f:lines() do local k, v = l:match('^(%u+)=([^\r]*)'); if k then c[k] = v end end
    f:close()
    local function same(a, b) return a == nil or a == '' or a:lower() == tostring(b):lower() end
    return c.LECTEUR == '1' and (ac.getSim().isOnlineRace == true) == (c.ONLINE == '1') and math.abs(os.time() - (tonumber(c.STAMP) or 0)) <= 12 * 3600
      and same(c.TRACK, ac.getTrackID()) and same(c.CAR, ac.getCarID(0)) and c
  end)
  return ok and c or false
end

local function base() return 'http://127.0.0.1:' .. (tonumber(cfg.PORT) or 8726) .. '/api/musique/' end
local function show() V.till = clock + C.show end
local function did(kind) act = { kind = kind, t = clock }; show() end

-- ---------- actions ----------
local function send()
  if vol.busy then return end
  local d, src = vol.pend, song and song.src or '' -- source vide : le launcher prend l'appli de musique ouverte
  local id = {}
  vol.pend, vol.busy, vol.sent = 0, id, clock
  local function done(err, r)
    if vol.busy ~= id then return end -- reponse trop tardive
    vol.busy = false
    note(string.format('son %d, source « %s », réponse %s', d, src, tostring(err or r and r.body)))
    local ok, j = pcall(JSON.parse, r and r.body or '')
    if err or not ok or type(j) ~= 'table' then vol.value, vol.err = nil, 'Son : le launcher ne répond pas'
    elseif j.ok then vol.value, vol.err = tonumber(j.volume), nil
    else vol.value, vol.err = nil, 'Son : appli de musique introuvable' end
    if vol.pend ~= 0 then send() end
  end
  local ok = pcall(web.post, base() .. 'volume', { ['Content-Type'] = 'application/json' },
    JSON.stringify({ source = src, pas = d }), done)
  if not ok then vol.busy = false; note('web.post refusé'); vol.err = 'Son : le launcher ne répond pas' end
end
local function volume(d)
  vol.pend, vol.t = vol.pend + d, clock
  if vol.value then vol.value = math.max(0, math.min(100, vol.value + d)) end -- tout de suite a l'ecran, corrige par la reponse
  did(d > 0 and 'plus' or 'moins')
  send()
end
local function jump(kind, f)
  pcall(f)
  act = { kind = kind, t = clock }
  if not song then return end
  skip, polled = { id = song.title .. '\n' .. song.artist, till = clock + C.skip }, clock -- le panneau s'ouvre avec le nouveau titre
  if V.till > clock then show() end
end
local ACTIONS = {
  prev = function() jump('prev', ac.mediaPreviousTrack) end,
  play = function() pcall(ac.mediaPlayPause); if song then song.on = not song.on; polled = clock + 0.5 end; did('play') end, -- Windows met un instant a l'annoncer
  next = function() jump('next', ac.mediaNextTrack) end,
  moins = function() volume(-C.step) end,
  plus = function() volume(C.step) end,
}
M.actions = ACTIONS
-- noms des sections de controls.ini : les memes que dans app/lib/donnees/touches.js
local KEYS = { { 'prev', 'Musique precedente' }, { 'play', 'Musique pause' }, { 'next', 'Musique suivante' }, { 'moins', 'Musique moins fort', 0.2 }, { 'plus', 'Musique plus fort', 0.2 } }
-- « bouton maintenu + molette » lu aussi par nous : rien ne garantit que CSP rende ces combinaisons aux applis (molettes.lua lit le meme fichier)
local function combo(sect)
  local ok, ini = pcall(ac.INIConfig.controlsConfig)
  if not ok or not ini then return nil end
  local function num(k) return tonumber(ini:get(sect, k, '-1')) or -1 end
  local b, m = num('BUTTON'), num('BUTTON_MODIFICATOR')
  if b < 0 or m < 0 or ini:get('HEADER', 'INPUT_METHOD', 'WHEEL') ~= 'WHEEL' then return nil end
  local j = math.max(0, num('JOY'))
  local jm = num('JOY_MODIFICATOR')
  return { j = j, b = b, jm = jm >= 0 and jm or j, m = m, was = true }
end
local function buttons()
  btns = {}
  if not ac.ControlButton then return end
  for _, k in ipairs(KEYS) do
    local sect = 'gaby.f1e/' .. k[2]
    local ok, b = pcall(ac.ControlButton, sect, k[3] and { period = k[3] } or nil) -- son : rester appuye continue
    if ok and b then
      local x = { b = b, act = k[1], period = k[3], own = combo(sect), t = -10 }
      btns[#btns + 1] = x
      note(string.format('%s : %s%s', k[2], b:configured() and 'réglée' or 'pas de touche', x.own and string.format(', bouton %d avec %d tenu', x.own.b + 1, x.own.m + 1) or ''))
    end
  end
end
-- 'csp', 'nous' ou nil ; un appui vu des deux cotes ne part qu'une fois
local function pressed(x)
  local by, o = x.b:pressed() and 'csp' or nil, x.own
  if o then
    local down = ac.isJoystickButtonPressed(o.j, o.b) and ac.isJoystickButtonPressed(o.jm, o.m)
    if down and (not o.was or x.period and clock - (o.t or clock) >= x.period) then o.t = clock; by = by or 'nous' end
    o.was = down
  end
  if not by or x.by and x.by ~= by and clock - x.t < C.twin then return nil end
  x.by, x.t = by, clock
  return by
end

-- ---------- lecture ----------
-- p : title, artist, isPlaying, trackPosition, trackDuration, sourceID ; cover : image a dessiner ou nil
local function heard(p, cover)
  if (p.title or '') == '' then song, cand = nil, nil return end
  local new = song == nil
  song = song or {}
  local id = p.title .. '\n' .. (p.artist or '')
  if new and p.isPlaying then for _, x in ipairs(btns) do if x.act == 'plus' and x.b:configured() then prime = true break end end end
  local back = skip and song.pos and (p.trackPosition or -1) >= 0 and p.trackPosition < song.pos - 2 -- « precedent » : le meme morceau repart du debut
  song.title, song.artist, song.on, song.pos, song.dur, song.src, song.cover = p.title, p.artist or '', p.isPlaying == true, p.trackPosition or -1, p.trackDuration or -1, tostring(p.sourceID or ''), cover
  if prime then prime = false; send() end -- prepare le reglage du son
  if skip and (id ~= skip.id or back) then skip = nil; known = id; V.swap = V.k > 0 and 0 or 1; show() return end -- demande par le joueur : montre d'un coup
  if not song.on or id == known then cand = nil return end
  if id ~= cand then cand, candAt = id, clock end
  if clock - candAt < (song.artist == '' and C.settle or 0) then return end
  known, cand, V.swap = id, nil, V.k > 0 and 0 or 1
  if not skip then show() end
end
-- le launcher lit le titre : ac.currentlyPlaying fige le jeu 30 a 70 ms a chaque morceau, il ne sert que si le launcher ne sait pas faire
local function poll()
  if skip and clock > skip.till then skip = nil; if V.k <= 0 then show() end end -- rien n'a change : le morceau en cours
  if ask.busy and clock - ask.t > C.answer then ask.busy = false; ask.miss = ask.miss + 1 end
  if ask.busy or clock < polled + (skip and C.quick or ask.miss > 0 and C.retry or C.poll) then return end
  polled = clock
  if ask.csp then
    local ok, p = pcall(ac.currentlyPlaying)
    if ok and p then heard(p, p.hasCover and p or nil) else song, cand = nil, nil end
    return
  end
  local id = {}
  ask.busy, ask.t = id, clock
  local ok = pcall(web.post, base() .. 'titre', { ['Content-Type'] = 'application/json' }, '{}', function(err, r)
    if ask.busy ~= id then return end
    ask.busy = false
    local good, j = pcall(JSON.parse, r and r.body or '')
    if err or not good or type(j) ~= 'table' then ask.miss = ask.miss + 1; if ask.miss == 1 then note('titre : le launcher ne répond pas, ' .. tostring(err)) end return end
    ask.miss = 0
    if j.absent then ask.csp = true; note('titre lu par CSP') return end
    if j.ok then heard({ title = j.titre, artist = j.artiste, isPlaying = j.joue, trackPosition = tonumber(j.pos), trackDuration = tonumber(j.duree), sourceID = j.source }, (j.image or '') ~= '' and j.image or nil) end
  end)
  if not ok then ask.busy = false; ask.miss = ask.miss + 1 end
end

function M.update(dt, sim)
  if cfg == nil then cfg = load(); if cfg then buttons() end end
  if not cfg then return end
  clock = clock + dt
  if vol.busy and clock - vol.sent > C.answer then vol.busy = false; vol.value, vol.err = nil, 'Son : le launcher ne répond pas'; note('launcher muet') end
  poll()
  if not drawn and V.till > clock then V.till = V.till + dt -- chargement, pause, menu : le panneau attend d'etre a l'ecran
  else V.k = math.max(0, math.min(1, V.k + (V.till - clock > C.slide and dt or -dt) / C.slide)) end
  drawn = false
  V.swap = math.min(1, V.swap + dt / C.slide)
  if sim.isPaused or Retour and Retour.on then return end -- retour en arriere : le volant sert a remonter le temps
  for _, x in ipairs(btns) do
    local by = pressed(x)
    if by then note('appui ' .. x.act .. ' (' .. by .. ')'); ACTIONS[x.act]() end
  end
end

-- ---------- dessin ----------
local function tri(a, b, c, col) ui.drawTriangleFilled(a, b, c, col) end
local function icon(kind, x, y, r, col) -- centre x, y ; r : demi-hauteur
  if kind == 'next' or kind == 'prev' then
    local s = kind == 'next' and 1 or -1
    for i = 0, 1 do
      local bx = x + s * (i - 1) * r * 0.85
      if s > 0 then tri(vec2(bx, y - r * 0.75), vec2(bx + r * 0.85, y), vec2(bx, y + r * 0.75), col) else tri(vec2(bx, y - r * 0.75), vec2(bx, y + r * 0.75), vec2(bx - r * 0.85, y), col) end
    end
    local a, b = x + s * r * 0.85, x + s * r * 1.08
    ui.drawRectFilled(vec2(math.min(a, b), y - r * 0.75), vec2(math.max(a, b), y + r * 0.75), col)
  elseif kind == 'play' then tri(vec2(x - r * 0.6, y - r * 0.85), vec2(x + r * 0.85, y), vec2(x - r * 0.6, y + r * 0.85), col)
  elseif kind == 'pause' then
    ui.drawRectFilled(vec2(x - r * 0.65, y - r * 0.8), vec2(x - r * 0.18, y + r * 0.8), col)
    ui.drawRectFilled(vec2(x + r * 0.18, y - r * 0.8), vec2(x + r * 0.65, y + r * 0.8), col)
  else -- haut-parleur, avec - ou +
    ui.drawRectFilled(vec2(x - r * 1.1, y - r * 0.32), vec2(x - r * 0.7, y + r * 0.32), col)
    ui.drawQuadFilled(vec2(x - r * 0.7, y - r * 0.32), vec2(x - r * 0.1, y - r * 0.8), vec2(x - r * 0.1, y + r * 0.8), vec2(x - r * 0.7, y + r * 0.32), col)
    ui.drawRectFilled(vec2(x + r * 0.2, y - r * 0.1), vec2(x + r * 1.1, y + r * 0.1), col)
    if kind == 'plus' then ui.drawRectFilled(vec2(x + r * 0.55, y - r * 0.45), vec2(x + r * 0.75, y + r * 0.45), col) end
  end
end
-- texte entier : il glisse s'il est trop long, le temps du panneau
local function line(t, size, x, y, w, col, kind, age)
  local over = Style.measure(t, size, kind) - w
  if over <= 0 then return Style.text(t, size, vec2(x, y), col, kind) end
  local f = math.max(0, math.min(1, (age - 0.9) / math.max(1, C.show - 2.4)))
  ui.pushClipRect(vec2(x, y - size * 0.2), vec2(x + w, y + size * 1.5), true)
  pcall(Style.text, t, size, vec2(x - over * f, y), col, kind)
  ui.popClipRect()
end

local ORDER = { 'prev', 'play', 'next', 'moins', 'plus' }
local function draw()
  drawn = true
  local u = ui.windowSize().y / 1080
  local w, h = W * u, H * u
  -- souris en mouvement sur la place du panneau : il se montre, avec ses boutons
  local ok, m = pcall(ui.mouseLocalPos)
  local bx, by = Place.box('musique', w, h)
  local over = ok and m and m.x >= bx and m.x <= bx + w and m.y >= by and m.y <= by + h
  if ok and m then
    if mouse.x and (m.x ~= mouse.x or m.y ~= mouse.y) and over then mouse.t = clock end
    mouse.x, mouse.y = m.x, m.y
  end
  local hover = over and clock - mouse.t < C.mouse
  if hover and song then V.till = math.max(V.till, clock + C.slide + 0.5) end
  if V.k <= 0 then return end
  local x, y = Place.at('musique', w, h)
  local e = 1 - (1 - V.k) ^ 3
  local dx = (x + w / 2 < ui.windowSize().x / 2 and -1 or 1) * (1 - e) * 60 * u -- entre par le bord le plus proche
  x = x + dx
  local function c(col, k) return Style.fade(col, e * (k or 1)) end
  local T, WHITE = Style.TV, Style.C.WHITE
  ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), c(T.CARD), 8 * u)
  -- pochette
  local s, px, py = 64 * u, x + 10 * u, y + 10 * u
  if song and song.cover and not skip then ui.drawImageRounded(song.cover, vec2(px, py), vec2(px + s, py + s), c(WHITE), vec2(0, 0), vec2(1, 1), 5 * u)
  else
    ui.drawRectFilled(vec2(px, py), vec2(px + s, py + s), c(WHITE, 0.12), 5 * u)
    ui.drawCircleFilled(vec2(px + s * 0.38, py + s * 0.68), s * 0.12, c(WHITE), 20)
    ui.drawRectFilled(vec2(px + s * 0.45, py + s * 0.24), vec2(px + s * 0.5, py + s * 0.68), c(WHITE))
    ui.drawQuadFilled(vec2(px + s * 0.45, py + s * 0.24), vec2(px + s * 0.68, py + s * 0.34), vec2(px + s * 0.68, py + s * 0.46), vec2(px + s * 0.45, py + s * 0.36), c(WHITE))
  end
  local tx, side = x + 86 * u, 52 * u
  local tw = x + w - side - tx - 6 * u
  -- titre et artiste ; un nouveau morceau pousse l'ancien
  local sw = skip and 0 or 1 - (1 - V.swap) ^ 3 -- morceau demande : l'ancien disparait tout de suite
  local age = C.show - (V.till - clock)
  local ty = y + 12 * u + (1 - sw) * 14 * u
  line(song and song.title or 'Aucune musique', 19 * u, tx, ty, tw, c(WHITE, sw), 'bold', age)
  local second = clock - vol.t < C.show and vol.err or song and song.artist or 'Lance un morceau dans ton appli'
  local low = y + 41 * u
  if hover then
    local step = (w - 96 * u) / #ORDER
    local click = ui.mouseClicked()
    for i, k in ipairs(ORDER) do
      local cx, cy = tx + step * (i - 0.5), y + 57 * u
      local on = math.abs(m.x - cx) < step / 2 and m.y > y + 40 * u
      if on then ui.drawRectFilled(vec2(cx - step / 2 + 3 * u, cy - 16 * u), vec2(cx + step / 2 - 3 * u, cy + 16 * u), c(WHITE, 0.16), 5 * u) end
      icon(k == 'play' and song and song.on and 'pause' or k, cx, cy, 9 * u, c(WHITE, on and 1 or 0.8))
      if on and click then ACTIONS[k]() end
    end
  elseif vol.value and clock - vol.t < C.show and act and (act.kind == 'plus' or act.kind == 'moins') then
    local bw = tw + side - 52 * u
    ui.drawRectFilled(vec2(tx, low + 10 * u), vec2(tx + bw, low + 16 * u), c(WHITE, 0.2), 3 * u)
    ui.drawRectFilled(vec2(tx, low + 10 * u), vec2(tx + bw * vol.value / 100, low + 16 * u), c(WHITE), 3 * u)
    Style.text(string.format('%d %%', vol.value), 15 * u, vec2(tx + bw + 8 * u, low + 3 * u), c(WHITE), 'bold')
  else line(second, 15 * u, tx, low, tw, c(T.DIM, sw), 'med', age) end
  -- a droite : l'action faite, sinon l'egaliseur
  local ix, iy = x + w - 32 * u, y + 25 * u
  local since = act and clock - act.t or 99
  if since < C.flash then
    local kind = act.kind == 'play' and song and not song.on and 'pause' or act.kind
    icon(kind, ix, iy, (10 + 3 * math.max(0, 1 - since / 0.25)) * u, c(WHITE, math.min(1, (C.flash - since) / 0.3)))
  elseif song then
    for i = 0, 3 do
      local v = song.on and 0.3 + 0.7 * math.abs(math.sin(clock * (3.1 + i * 0.9) + i * 1.7)) or 0.18
      ui.drawRectFilled(vec2(ix + (i * 6 - 11) * u, iy + (9 - 18 * v) * u), vec2(ix + (i * 6 - 7) * u, iy + 9 * u), c(T.RED), 1 * u)
    end
  end
  if song and song.dur > 0 and song.pos >= 0 and not hover and not skip then
    local a, b = tx, x + w - 12 * u
    ui.drawRectFilled(vec2(a, y + h - 13 * u), vec2(b, y + h - 10 * u), c(WHITE, 0.15), 1.5 * u)
    ui.drawRectFilled(vec2(a, y + h - 13 * u), vec2(a + (b - a) * math.min(1, song.pos / song.dur), y + h - 10 * u), c(WHITE, 0.75), 1.5 * u)
  end
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'game' or not okS or not cfg or M.err then return end
    local ok, err = pcall(draw)
    if not ok then M.err = true; ac.log('[F1E musique en jeu] affichage : ' .. tostring(err)) end
  end, true)
end)
function M.visible() return V.k end

return M
