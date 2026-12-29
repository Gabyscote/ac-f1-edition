-- Retour en arriere : un bouton fige la course, on remonte le temps jusqu'a l'endroit voulu, puis tout le monde repart de la.
-- S'ouvre aussi tout seul apres un gros crash ou un moteur casse. Gabriel Roger & Claude, 2026
--
-- L'etat complet de chaque voiture (CSP : ac.saveCarStateAsync / ac.loadCarState) est garde 5 fois par seconde. Essaye en course contre des IA
-- le 2026-12-27 : vitesse, rapport, essence, pneus et tour en cours reviennent. Replacer par physics.setCarPosition ne convient pas (moteur
-- cale, plein refait, tour perdu). Le chrono et le compteur de tours du jeu, eux, ne reculent pas : lire M.lapTime et M.laps.
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local Sym = require('symboles')

local C = {
  step = 0.2,         -- s entre deux etats
  keep = 20,          -- s gardees
  speed = 5,          -- s remontees par seconde d'appui
  first = 5,          -- s remontees des l'ouverture apres un crash
  count = 3,          -- s de decompte avant de repartir
  min = 0.5,          -- s : en dessous, rien n'a ete remonte, le retour n'est pas compte
  crash = 60,         -- km/h perdus d'un coup dans un choc = gros crash
  wait = 1.2,         -- s laissees au crash avant d'ouvrir l'ecran
  hold = 0.6,         -- s d'appui sur un autre bouton du volant pour valider
  warm = 5,           -- s de course avant le premier retour
  guard = 2.5,        -- s apres le depart : moteurs proteges (M.guard)
  settle = 0.3,       -- s apres le depart : la position en piste lue dans le jeu a une image de retard
}
M.config = C
M.hooks = nil         -- { save = function() end, load = function(etat) end } : penalites et sorties de piste, dans Gaby_Strategie_IA.lua
local max, S, V = 0, nil, nil
local btn, note = nil, nil

local function say(t) ac.log('[F1E retour] ' .. t) end
local function left() return max < 0 and math.huge or math.max(0, max - S.used) end
M.left = function() return S and left() or 0 end
local function flash(t) note = { text = t, t = 3 } end

function M.configure(cfg)
  max = cfg and tonumber(cfg.RETOURS or 0) or 0
  Sym.configure(cfg)
  S, V, M.on, note = nil, nil, false, nil
  if max ~= 0 and not btn and ac.ControlButton then
    local ok, b = pcall(ac.ControlButton, 'gaby.f1e/Retour en arriere', { keyboard = { key = ui.KeyIndex.J } })
    btn = ok and b or nil
  end
end
-- ---------- chrono et tours, corriges ----------
-- temps du dernier tour d'une voiture (ms), sans le temps annule ni la pause
function M.lapTime(i, c)
  local f = S and S.fix[i]
  return f and c.previousLapTimeMs and math.max(1, c.previousLapTimeMs - f * 1000) or c.previousLapTimeMs
end
-- tours boucles : apres un retour d'avant la ligne, le jeu garde le tour deja compte jusqu'a ce que la voiture la repasse
function M.laps(i, c) return (c.lapCount or 0) - (S and S.over[i] and 1 or 0) end
local function countLaps(sim)
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    local n = c.lapCount or 0
    if S.count[i] and n > S.count[i] then S.fix[i], S.wait[i] = S.wait[i], nil end
    S.count[i] = n
    if (c.splinePosition or 0) < 0.5 then S.over[i] = nil end
  end
end

-- course quittee, relancee ou replay ouvert
function M.stop() V, M.on = nil, false; if S then S.ring, S.settle = {}, nil end end

-- ---------- enregistrement ----------
local function record(sim)
  local e = { t = S.clock, st = {}, pit = {}, box = {}, lap = {}, life = {}, gear = {}, x = M.hooks and M.hooks.save() }
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    e.pit[i], e.box[i] = c.isInPitlane or c.isInPit, c.compoundIndex
    e.lap[i], e.life[i], e.gear[i] = M.laps(i, c), c.engineLifeLeft or 1000, c.gear or 0
    ac.saveCarStateAsync(function(err, data)
      if data then e.st[i] = data
      elseif not S.err then S.err = true; say('etat refuse, voiture ' .. i .. ' : ' .. tostring(err)) end
    end, i)
  end
  local r = S.ring
  r[#r + 1] = e
  while r[1].t < S.clock - C.keep do table.remove(r, 1) end
end
-- les etats arrivent un peu apres la demande : un instant incomplet ne sert pas
local function whole(e, n) for i = 0, n - 1 do if not e.st[i] then return false end end return true end

-- ---------- replacer ----------
-- voiture aux stands maintenant ou a cet instant, ou pneus changes entre les deux : l'arret ne se rejoue pas, elle reste ou elle est
local function stays(i, e, now) return i > 0 and (e.pit[i] or now.pit[i] or e.box[i] ~= now.box[i]) end
local function put(sim, iter)
  local r, now = V.ring, V.ring[#V.ring]
  local p = math.max(V.at, r[1].t)
  local k = #r
  while k > 1 and r[k].t > p do k = k - 1 end
  local a, b = r[k], r[k + 1]
  local f = b and math.max(0, math.min(1, (p - a.t) / (b.t - a.t))) or 0
  for i = 0, sim.carsCount - 1 do
    local ok
    if stays(i, a, now) then ok = ac.loadCarState(now.st[i], nil, 0, iter, i)
    else ok = ac.loadCarState(a.st[i], b and b.st[i] or nil, f, iter, i) end
    if ok == false then return false end
  end
  V.cur = a
  if M.hooks and M.hooks.show then M.hooks.show(a.x) end -- roue arrachee : sur la voiture avant le choc
  return true
end

-- ---------- ouvrir / fermer ----------
local function fresh() return { ring = {}, clock = 0, last = -1, used = 0, fin = {}, count = {}, fix = {}, wait = {}, over = {} } end
local function open(sim, auto)
  local ring = {}
  for _, e in ipairs(S.ring) do if whole(e, sim.carsCount) then ring[#ring + 1] = e end end
  if #ring < 2 then return end
  local now = ring[#ring].t
  V = { ring = ring, now = now, at = auto and math.max(ring[1].t, now - C.first) or now, auto = auto, phase = 'choix', held = 0, armed = false, stuck = {} }
  if not put(sim, 5) then V = nil; S.dead = true; say('le jeu refuse de replacer les voitures'); flash('Retour en arrière impossible dans cette course') return end
  M.on = true
  S.crash = nil
end
-- Vu en jeu : en repartant, une voiture peut se retrouver sur un rapport trop court (retrogradage en cours, palette encore demandee) et casser
-- son moteur en une seconde. Pendant quelques instants, en surregime seulement, on remet un rapport plus long, et on rend la vie du moteur.
local function guard(dt, sim)
  local g = S.guard
  g.t = g.t + dt
  for i = 0, sim.carsCount - 1 do
    local c, was = ac.getCar(i), g.e.gear[i]
    local n = c.gear or 0
    if g.t < 1 and n > 0 and g.t > (g.up[i] or 0) and (c.rpmLimiter or 0) > 0 and (c.rpm or 0) > c.rpmLimiter * 1.02 then
      g.up[i] = g.t + 0.15
      physics.engageGear(i, math.max(n + 1, g.t < 0.3 and was or 0))
    end
    if g.e.life[i] > 0 and (c.engineLifeLeft or 1000) < g.e.life[i] then physics.setCarEngineLife(i, g.e.life[i]) end
  end
  if g.t > C.guard then S.guard = nil end
end
local function close(sim)
  -- repartir d'un etat garde tel quel : entre deux etats, la vitesse et le rapport peuvent ne pas aller ensemble
  local best = V.ring[1]
  for _, e in ipairs(V.ring) do if math.abs(e.t - V.at) < math.abs(best.t - V.at) then best = e end end
  V.at = best.t
  put(sim, 30)
  local back = V.now - V.at
  local D = S.clock - V.at -- temps annule, pause comprise : a retirer du tour en cours
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if i > 0 and c.isAIControlled then pcall(physics.setAIStopCounter, i, 0) end
    S.wait[i] = (S.wait[i] or 0) + D
    if not stays(i, V.cur, V.ring[#V.ring]) and V.cur.lap[i] < (c.lapCount or 0) then S.over[i] = true end
  end
  local now, g = V.ring[#V.ring], { life = {}, gear = {} }
  for i = 0, sim.carsCount - 1 do local e = stays(i, V.cur, now) and now or V.cur; g.life[i], g.gear[i] = e.life[i], e.gear[i] end
  if back >= C.min then
    S.used = S.used + 1
    say(string.format('retour de %.1f s, %d utilise(s)', back, S.used))
  end
  if M.hooks then M.hooks.load(back >= C.min and V.cur.x or V.ring[#V.ring].x) end
  V, S.ring, S.speed, S.crash, S.hit = nil, {}, nil, nil, nil
  S.guard = { t = 0, e = g, up = {} }
  S.broken = g.life[0] <= 0 -- reparti avec le moteur casse : on ne rouvre pas l'ecran en boucle
  S.settle = C.settle
end

-- ---------- commandes ----------
local function gear(up)
  local ok, v = pcall(up and ac.isControllerGearUpPressed or ac.isControllerGearDownPressed)
  return ok and v == true
end
local function pad(axis, a, b)
  for g = 0, 3 do
    if (ac.getGamepadAxisValue(g, axis) or 0) > 0.3 or ac.isGamepadButtonPressed(g, a) or b and ac.isGamepadButtonPressed(g, b) then return true end
  end
  return false
end
-- un autre bouton du volant garde enfonce ; ceux deja appuyes a l'ouverture (levier en H, bouton bloque) ne comptent pas
local function wheel(skip)
  local hit = false
  for j = 0, ac.getJoystickCount() - 1 do
    for b = 0, ac.getJoystickButtonsCount(j) - 1 do
      local id = j * 1000 + b
      local down = ac.isJoystickButtonPressed(j, b)
      if not down then V.stuck[id] = nil
      elseif not V.armed or skip then V.stuck[id] = true
      elseif not V.stuck[id] then hit = true end
    end
  end
  return hit
end
local function inputs(dt)
  local K = ui.KeyIndex
  local back = gear(false) or ac.isKeyDown(K.Left) or pad(ac.GamepadAxis.LeftTrigger, ac.GamepadButton.DPadLeft)
  local fwd = gear(true) or ac.isKeyDown(K.Right) or pad(ac.GamepadAxis.RightTrigger, ac.GamepadButton.DPadRight)
  local ok = ac.isKeyDown(K.Return)
  for g = 0, 3 do ok = ok or ac.isGamepadButtonPressed(g, ac.GamepadButton.A) end
  local main = btn and btn:down() or false
  local other = wheel(back or fwd or main)
  if not V.armed then
    -- pedales et boutons encore enfonces au moment du crash : on attend qu'ils soient relaches
    if not back and not fwd and not ok and not main then V.armed = true end
    return 0, false
  end
  V.held = other and V.held + dt or 0
  return (fwd and 1 or 0) - (back and 1 or 0), ok or main or V.held >= C.hold
end

local function play(dt, sim)
  if V.phase == 'choix' then
    local dir, valid = inputs(dt)
    if dir ~= 0 then V.at = math.max(V.ring[1].t, math.min(V.now, V.at + dir * C.speed * dt)) end
    if valid then V.phase, V.t = 'depart', C.count end
  else
    V.t = V.t - dt
    if V.t <= 0 then return close(sim) end
  end
  if not put(sim, 5) then V, M.on, S.dead = nil, false, true; say('le jeu refuse de replacer les voitures') end
end

-- ---------- gros crash, moteur casse ----------
local function watch(dt, me)
  local v = me.speedKmh or 0
  S.speed = S.speed or {}
  local h = S.speed
  h[#h + 1] = { S.clock, v }
  while h[1][1] < S.clock - 0.3 do table.remove(h, 1) end
  local life = (me.engineLifeLeft or 1000)
  if life > 0 then S.broken = false end
  local wheel = Degats ~= nil and Degats.out(0)
  if wheel and not S.torn then S.crash, S.why = S.crash or C.wait, 'ROUE ARRACHÉE' end
  S.torn = wheel -- continuer sans la roue : l'ecran ne revient pas en boucle
  if S.crash then S.crash = S.crash - dt return S.crash <= 0 and S.why end
  if life <= 0 and not S.broken then S.broken, S.crash, S.why = true, C.wait, S.hit and S.clock - S.hit < 1.5 and 'GROS CRASH' or 'MOTEUR CASSÉ'
  elseif S.hit and S.clock - S.hit < 0.3 and h[1][2] - v >= C.crash then S.crash, S.why = C.wait, 'GROS CRASH' end
  return false
end
pcall(function() ac.onCarCollision(0, function() if S then S.hit = S.clock end end) end)

function M.update(dt, sim)
  if note then note.t = note.t - dt; if note.t <= 0 then note = nil end end
  if max == 0 or sim.isOnlineRace then return end
  local ses, me = ac.getSession(sim.currentSessionIndex), ac.getCar(0)
  if not me or not ses or ses.type ~= ac.SessionType.Race then return M.stop() end
  if sim.isPaused then return end
  if not sim.isSessionStarted then if S and S.clock > 0 or not S then M.stop(); S = fresh() end return end
  if not S then S = fresh() end
  S.clock = S.clock + dt
  if S.guard then local ok, err = pcall(guard, dt, sim); if not ok then S.guard = nil; say('moteurs : ' .. tostring(err)) end end
  if S.settle then S.settle = S.settle - dt; if S.settle <= 0 then S.settle, M.on = nil, false end return end
  if not V then countLaps(sim) end
  if S.dead then return end
  if V then
    local ok, err = pcall(play, dt, sim)
    if not ok then V, M.on, S.dead = nil, false, true; say('erreur : ' .. tostring(err)) end
    return
  end
  -- une voiture qui a fini le reste : on ne remonte jamais avant une arrivee
  for i = 0, sim.carsCount - 1 do if ac.getCar(i).isRaceFinished and not S.fin[i] then S.fin[i] = true; S.ring = {} end end
  if S.fin[0] or Arrivee and Arrivee.on or Depart and Depart.on then S.ring = {} return end
  -- aux stands, ou voiture confiee au pilote automatique (changement de pilote) : rien a remonter
  if me.isInPitlane or me.isInPit or me.isAIControlled then S.ring, S.crash = {}, nil return end
  local press = btn and btn:pressed()
  if left() == 0 then if press then flash('Plus de retour en arrière') end return end
  if S.clock - S.last >= C.step then
    S.last = S.clock
    if not S.ok then S.ok = true; if ac.isCarResetAllowed() == false then S.dead = true; say('non autorise dans cette seance') return end end
    record(sim)
  end
  local crash = watch(dt, me)
  if S.clock > C.warm and (press or crash) then open(sim, crash) end
end

-- ---------- affichage ----------
local function centered(t, size, x, y, kind, col) Style.text(t, size, vec2(x - Style.measure(t, size, kind) / 2, y), col or Style.C.WHITE, kind) end
local function fit(t, size, w, kind) return size * math.min(1, w / math.max(1, Style.measure(t, size, kind))) end
-- reculer, avancer, repartir : les symboles de tes vraies touches
local function controls()
  local m = Sym.method()
  local back, fwd, go = Sym.key(37), Sym.key(39), Sym.of('gaby.f1e/Retour en arriere', 74) or Sym.key(13)
  if m == 'WHEEL' then back, fwd = Sym.of('GEARDN') or back, Sym.of('GEARUP') or fwd
  elseif m == 'X360' then back, fwd, go = Sym.pad('LT'), Sym.pad('RT'), Sym.pad('A') end
  return { back, 'Reculer', 1.1, fwd, 'Avancer', 1.1, go, 'Repartir' }, m == 'WHEEL' and 'Garde n\'importe quel autre bouton du volant enfoncé pour repartir aussi' or nil
end
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  if not V then
    local w = Style.measure(note.text, 30 * u, 'bold') + 56 * u
    local x, y = Place.at('centre', w, 62 * u)
    ui.drawRectFilled(vec2(x, y), vec2(x + w, y + 62 * u), rgbm(0, 0, 0, 0.78), 6 * u)
    return centered(note.text, 30 * u, x + w / 2, y + 12 * u, 'bold')
  end
  -- en haut au centre : en bas, le compteur de vitesse du HUD passe par-dessus
  local w, go = 900 * u, V.phase == 'depart'
  local x, y = Place.at('centre', w + 80 * u, 236 * u)
  x = x + w / 2 + 40 * u
  ui.drawRectFilled(vec2(x - w / 2 - 40 * u, y), vec2(x + w / 2 + 40 * u, y + 236 * u), rgbm(0, 0, 0, 0.85), 8 * u)
  local n = left()
  local r = n == math.huge and 'Sans limite' or n .. (n > 1 and ' restants' or ' restant')
  local rw = Style.measure(r, 22 * u, 'med')
  Style.text(r, 22 * u, vec2(x + w / 2 - rw, y + 26 * u), Style.C.GRAY, 'med')
  local title = (V.auto and V.auto .. '  ·  ' or '') .. 'RETOUR EN ARRIÈRE'
  Style.text(title, fit(title, 34 * u, w - rw - 40 * u, 'bold'), vec2(x - w / 2, y + 18 * u), Style.C.WHITE, 'bold')
  local span = V.now - V.ring[1].t
  local f = span > 0 and (V.at - V.ring[1].t) / span or 1
  local by = y + 82 * u
  ui.drawRectFilled(vec2(x - w / 2, by), vec2(x + w / 2, by + 12 * u), rgbm(1, 1, 1, 0.2), 4 * u)
  ui.drawRectFilled(vec2(x - w / 2, by), vec2(x - w / 2 + w * f, by + 12 * u), Style.C.RED, 4 * u)
  ui.drawRectFilled(vec2(x - w / 2 + w * f - 4 * u, by - 10 * u), vec2(x - w / 2 + w * f + 4 * u, by + 22 * u), Style.C.WHITE, 3 * u)
  if go then return centered('Prépare-toi : départ dans ' .. math.max(1, math.ceil(V.t)), 48 * u, x, by + 50 * u, 'bold') end
  local back = V.now - V.at
  centered(back < C.min and 'Maintenant : continuer sans retour' or string.format('%.1f s en arrière', back):gsub('%.', ','), 32 * u, x, by + 28 * u, 'bold')
  local parts, tip = controls()
  local size = 40 * u
  size = size * math.min(1, w / Sym.rowWidth(parts, size))
  Sym.row(parts, size, x, by + 74 * u, Style.C.WHITE, Style.C.GRAY)
  if tip then centered(tip, 17 * u, x, by + 124 * u, 'med', Style.fade(Style.C.GRAY, 0.8)) end
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'game' or not okS or not (V or note) then return end
    local ok, err = pcall(draw)
    if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
  end, true)
end)
-- a appeler dans la fenetre de l'appli : choisir le bouton
function M.settings()
  if not btn then return end
  ui.text('Bouton du retour en arrière')
  btn:control(vec2(240, 0))
end

return M
