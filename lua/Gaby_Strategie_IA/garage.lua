-- Menu d'avant la piste : tu es assis dans ta voiture et notre menu remplace celui d'Assetto Corsa (partir, reglages, pneus et essence,
-- classement, recommencer, seance suivante, quitter). Echap rend le menu d'origine, et il revient seul si quelque chose se bloque.
-- Gabriel Roger & Claude, 2026
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')
local okP, Parc = pcall(require, 'parcferme')

local C = {
  fade = 0.45,        -- s de noir a l'ouverture : cache le saut de camera
  list = 0.25,        -- s entre deux lectures des reglages de la voiture
  start = 3,          -- s laissees au jeu pour quitter son menu avant de le rendre
  delay = 0.4,        -- s d'appui avant qu'une fleche se repete
  rate = 0.07,        -- s entre deux repetitions
  paddle = 0.06,      -- s d'attente avant qu'un bouton valide : une palette est aussi un bouton
  camera = 12,        -- essais de vue cockpit du jeu avant de placer la camera nous-memes
}
M.config = C
local cfg, V, freed, seat = nil, nil, false, nil

local function say(t) ac.log('[F1E garage] ' .. t) end
local function try(f, ...) if not f then return nil end local ok, r = pcall(f, ...); if ok then return r end end
local function num(v) return (string.format('%.2f', v):gsub('%.?0+$', ''):gsub('%.', ',')) end

-- ---------- vue ----------
-- la vue avec laquelle tu roules (cockpit, capot...) t'est rendue au depart ; la camera F6 n'est pas notee, l'appli Cameras s'en sert
local function driving(sim)
  if not sim.isSessionStarted or sim.isPaused or sim.focusedCar ~= 0 then return end
  if sim.cameraMode == ac.CameraMode.Cockpit then seat = { mode = sim.cameraMode }
  elseif sim.cameraMode == ac.CameraMode.Drivable then seat = { mode = sim.cameraMode, sub = sim.driveableCameraMode } end
end
local function cockpit(sim, dt)
  if V.cam then
    local c = ac.getCar(0)
    V.cam.transform.position = c.bodyTransform:transformPoint(c.driverEyesPosition)
    V.cam.transform.look, V.cam.transform.up = c.look, c.up
    V.cam.fov, V.cam.ownShare = sim.firstPersonCameraFOV or 56, 1
    return
  end
  if sim.focusedCar ~= 0 then try(ac.focusCar, 0) end
  V.camT = V.camT - dt
  if sim.cameraMode == ac.CameraMode.Cockpit or V.camT > 0 or V.noCam then return end
  V.camT, V.camN = 0.1, V.camN + 1
  if V.camN <= C.camera then try(ac.setCurrentCamera, ac.CameraMode.Cockpit) return end
  V.cam = try(ac.grabCamera, 'AC Paddock : garage')
  V.noCam = not V.cam
  say(V.cam and 'le jeu refuse la vue cockpit : camera placee a la main' or 'vue cockpit impossible')
end

-- ---------- ouvrir / fermer ----------
local function close()
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  V, M.on = nil, false
end
function M.stop() close(); freed = false end
-- rend le menu du jeu jusqu'au prochain passage au stand
function M.release(why)
  if V then say('menu du jeu rendu : ' .. why) end
  close(); freed = true
end
function M.configure(c)
  M.stop(); M.err = nil
  cfg = okS and c and tonumber(c.GARAGE or 0) == 1 and c or nil
end

-- ---------- reglages de la voiture ----------
local CORNER = { LF = 'avant gauche', RF = 'avant droit', LR = 'arrière gauche', RR = 'arrière droit', HF = 'avant, central', HR = 'arrière, central' }
local NAMES = { -- { debut du nom de section d'Assetto Corsa, nom affiche, groupe }
  { 'PRESSURE', 'Pression', 'pneus' }, { 'CAMBER', 'Carrossage', 'geo' }, { 'TOE_OUT', 'Pincement', 'geo' }, { 'ROD_LENGTH', 'Hauteur', 'geo' },
  { 'SPRING_RATE', 'Ressort', 'susp' }, { 'DAMP_FAST_BUMP', 'Compression rapide', 'susp' }, { 'DAMP_FAST_REBOUND', 'Détente rapide', 'susp' },
  { 'DAMP_BUMP', 'Compression lente', 'susp' }, { 'DAMP_REBOUND', 'Détente lente', 'susp' }, { 'PACKER_RANGE', 'Débattement', 'susp' }, { 'BUMP_STOP_RATE', 'Butée', 'susp' },
  { 'ARB_FRONT', 'Barre antiroulis avant', 'susp' }, { 'ARB_REAR', 'Barre antiroulis arrière', 'susp' },
  { 'FRONT_BIAS', 'Répartition du freinage', 'frein' }, { 'BRAKE_POWER_MULT', 'Puissance de freinage', 'frein' },
  { 'DIFF_POWER', 'Différentiel à l\'accélération', 'frein' }, { 'DIFF_COAST', 'Différentiel au lever de pied', 'frein' }, { 'DIFF_PRELOAD', 'Précharge du différentiel', 'frein' },
  { 'INTERNAL_GEAR', nil, 'boite' }, { 'FINAL_', 'Rapport final', 'boite' }, { 'GEAR', nil, 'boite' }, { 'ENGINE_LIMITER', 'Limiteur moteur', 'boite' }, { 'WING', nil, 'aero' },
}
local GROUPS = { { 'aero', 'Ailerons' }, { 'pneus', 'Pressions des pneus' }, { 'susp', 'Suspension' }, { 'geo', 'Géométrie et hauteur' }, { 'frein', 'Freins et différentiel' }, { 'boite', 'Boîte de vitesses' }, { 'autre', 'Électronique et autres' } }
local WING = { ['front wing'] = 'Aileron avant', ['rear wing'] = 'Aileron arrière' }
local function identify(s)
  local n = string.upper(s.name)
  if n == 'FUEL' then return 'fuel', 'Essence' end
  if n == 'TYRES' or n:find('COMPOUND', 1, true) then return 'tyres', 'Gomme' end
  for _, d in ipairs(NAMES) do
    if n:sub(1, #d[1]) == d[1] then
      local corner = CORNER[n:match('_(%u%u)$') or '']
      local label = d[2] and (corner and d[2] .. ' ' .. corner or d[2]) or s.label
      return d[3], WING[string.lower(label or '')] or label or s.name
    end
  end
  return 'autre', s.label ~= '' and s.label or s.name
end
local function spinners()
  if V.sp and V.t - V.spT < C.list then return V.sp end
  local out = {}
  for _, s in ipairs(try(ac.getSetupSpinners) or {}) do
    if s and s.name and s.visible ~= false and s.min and s.max and s.max > s.min and s.value then
      local g, label = identify(s)
      out[#out + 1] = { s = s, group = g, label = label, locked = s.readOnly or okP and Parc.locked and Parc.locked(s.name) or false }
    end
  end
  V.sp, V.spT = out, V.t
  return out
end
local function editable() return try(ac.isSetupAvailableToEdit) == true end
local function shown(x)
  local s = x.s
  if x.group == 'tyres' then return try(ac.getTyresLongName, 0, s.value - s.min, false) or try(ac.getTyresName, 0, s.value - s.min) or tostring(s.value) end
  if s.items and s.items[s.value - s.min + 1] then return s.items[s.value - s.min + 1] end
  if x.group == 'fuel' then return num(s.value) .. ' L' end
  return num(s.value * (s.displayMultiplier or 1)) .. (s.units and s.units ~= '' and ' ' .. s.units or '')
end
local function row(x)
  local s = x.s
  return { label = x.label, value = shown(x), locked = x.locked or not editable(), at = (s.value - s.min) / (s.max - s.min),
    move = function(d, fast)
      local step = (s.step and s.step > 0 and s.step or 1) * (fast and x.group == 'fuel' and 5 or 1)
      local v = math.max(s.min, math.min(s.max, s.value + d * step))
      if v ~= s.value and try(ac.setSetupSpinnerValue, s.name, v) ~= false then s.value = v; V.spT = V.t end
    end }
end

-- ---------- pages ----------
local PAGES = {}
local function open(page, arg)
  if (page == 'reglages' or page == 'pneus') and not V.setup then V.setup = true; try(ac.tryToOpenRaceMenu, 'setup') end -- charger un reglage exige cet ecran, cache derriere
  V.page, V.arg, V.sel, V.first, V.note = page, arg, 1, 1, nil
end
local function back()
  if V.page == 'groupe' or V.page == 'fichiers' then return open('reglages') end
  V.page, V.sel, V.note = nil, V.home or 1, nil
end
local BACK = { label = '‹  Retour', go = back }
local function note(t) V.note, V.noteT = t, 4 end
local function advanced() try(ac.tryToOpenRaceMenu, 'setup'); M.release('reglages complets') end

local function lastRace(sim) return (sim.currentSessionIndex or 0) >= (sim.sessionsCount or 1) - 1 end
local function kind(sim) local s = ac.getSession(sim.currentSessionIndex); return s and s.type, s end
local function go() V.start, V.page = 0, nil end
local function home(sim)
  local T, ty = ac.SessionType, kind(sim)
  local L = { { label = ty == T.Race and 'Rejoindre la grille' or 'Prendre la piste', main = true, go = go } }
  L[#L + 1] = { label = 'Réglages de la voiture', page = 'reglages' }
  L[#L + 1] = { label = 'Pneus et essence', page = 'pneus' }
  L[#L + 1] = { label = ty == T.Race and 'Grille de départ' or 'Classement', page = 'temps' }
  L[#L + 1] = { label = 'Recommencer la séance', page = 'sur', arg = { 'Recommencer la séance ?', 'Les temps de cette séance seront perdus.', 'Oui, recommencer', function() if try(ac.tryToRestartSession) ~= true then note('Le jeu refuse de recommencer cette séance.') end end } }
  if not lastRace(sim) then L[#L + 1] = { label = 'Séance suivante', page = 'sur', arg = { 'Passer à la séance suivante ?', 'Cette séance s\'arrête ici, avec tes temps actuels.', 'Oui, passer', function() if try(ac.tryToSkipSession) ~= true then note('Le jeu refuse de passer cette séance.') end end } } end
  L[#L + 1] = { label = 'Quitter', page = 'sur', arg = { 'Quitter et revenir au launcher ?', 'La séance en cours ne sera pas terminée.', 'Oui, quitter', function() say('quitter'); try(ac.shutdownAssettoCorsa) end } }
  for _, r in ipairs(L) do if r.page then r.go = function() V.home = V.sel; open(r.page, r.arg) end end end
  return L
end
function PAGES.reglages()
  local L, n = { BACK }, {}
  for _, x in ipairs(spinners()) do n[x.group] = (n[x.group] or 0) + 1 end
  for _, g in ipairs(GROUPS) do if n[g[1]] then L[#L + 1] = { label = g[2], value = n[g[1]] .. '  ›', go = function() open('groupe', g) end } end end
  if editable() then
    L[#L + 1] = { label = 'Charger un réglage enregistré', value = '›', go = function() V.files = nil; open('fichiers') end }
    L[#L + 1] = { label = 'Enregistrer ce réglage', go = function()
      local name = 'Reglage ' .. os.date('%d-%m-%Y %Hh%M')
      note(try(ac.saveCurrentSetup, ac.getTrackID() .. '/' .. name .. '.ini') and 'Enregistré : ' .. name or 'Le jeu a refusé d\'enregistrer.')
    end }
    L[#L + 1] = { label = 'Remettre les réglages d\'origine', go = function() V.sp = nil; note(try(ac.resetSetupToDefault) and 'Réglages d\'origine remis.' or 'Le jeu a refusé.') end }
  end
  L[#L + 1] = { label = 'Ouvrir l\'écran complet du jeu', go = advanced }
  return 'RÉGLAGES DE LA VOITURE', L, not editable() and 'Les réglages sont bloqués dans cette séance.' or nil
end
function PAGES.groupe()
  local L, locked = { BACK }, false
  for _, x in ipairs(spinners()) do if x.group == V.arg[1] then L[#L + 1] = row(x); locked = locked or x.locked end end
  return string.upper(V.arg[2]:gsub('é', 'É'):gsub('î', 'Î')), L, locked and 'Certains réglages sont bloqués (parc fermé ou voiture).' or nil
end
function PAGES.pneus()
  local L, hint, car = { BACK }, nil, ac.getCar(0)
  for _, g in ipairs({ 'tyres', 'fuel', 'pneus' }) do for _, x in ipairs(spinners()) do if x.group == g then
    local r = row(x)
    if g == 'fuel' and (car.fuelPerLap or 0) > 0 then hint = 'Avec ' .. shown(x) .. ' : environ ' .. math.floor(x.s.value / car.fuelPerLap) .. ' tours.' end
    L[#L + 1] = r
  end end end
  if Gommes and Gommes.list then hint = (hint and hint .. '  ' or '') .. 'Autorisés ici : ' .. tostring(try(Gommes.text, 0) or '') end
  if #L == 1 then hint = 'Cette voiture ne laisse rien changer ici.' end
  return 'PNEUS ET ESSENCE', L, hint
end
function PAGES.fichiers()
  if not V.files then
    V.files = {}
    local dir = ac.getFolder(ac.FolderID.UserSetups) .. '/' .. ac.getCarID(0) .. '/'
    for _, d in ipairs({ ac.getTrackID(), 'generic' }) do
      for _, f in ipairs(try(io.scanDir, dir .. d, '*.ini') or {}) do V.files[#V.files + 1] = { f:gsub('%.ini$', ''), d == 'generic' and 'Tous circuits' or 'Ce circuit', dir .. d .. '/' .. f } end
    end
  end
  local L = { BACK }
  for _, f in ipairs(V.files) do L[#L + 1] = { label = f[1], value = f[2], go = function() V.sp = nil; note(try(ac.loadSetup, f[3]) and 'Chargé : ' .. f[1] or 'Le jeu a refusé ce réglage.') end } end
  return 'CHARGER UN RÉGLAGE', L, #V.files == 0 and 'Aucun réglage enregistré pour cette voiture.' or nil
end
function PAGES.temps(sim)
  local cars, race = {}, kind(sim) == ac.SessionType.Race
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c then cars[#cars + 1] = { i = i, pos = c.racePosition or 99, best = c.bestLapTimeMs or 0 } end end
  table.sort(cars, function(a, b) return a.pos < b.pos or a.pos == b.pos and a.i < b.i end)
  local top = cars[1] and cars[1].best or 0
  local rows = {}
  for k, c in ipairs(cars) do
    local t = race and '' or c.best <= 0 and 'Pas de temps' or k == 1 and Style.chrono(c.best) or top > 0 and string.format('+%.3f', (c.best - top) / 1000) or Style.chrono(c.best)
    rows[k] = { n = k, name = tostring(ac.getDriverName(c.i) or ''), value = t, me = c.i == 0, color = okH and Hud and Hud.colorOf and try(Hud.colorOf, c.i) }
  end
  return race and 'GRILLE DE DÉPART' or 'CLASSEMENT', { BACK }, nil, rows
end
function PAGES.sur()
  local a = V.arg
  return a[1], { { label = 'Non, revenir', go = back }, { label = a[3], go = function() back(); a[4]() end } }, a[2]
end

-- ---------- commandes : croix du volant ou de la manette, palettes, fleches ; tout autre bouton valide ----------
local function held()
  local K, G = ui.KeyIndex, ac.GamepadButton
  local h = { up = ac.isKeyDown(K.Up), down = ac.isKeyDown(K.Down), left = ac.isKeyDown(K.Left), right = ac.isKeyDown(K.Right), ok = ac.isKeyDown(K.Return) or ac.isKeyDown(32), back = ac.isKeyDown(8), esc = ac.isKeyDown(27) }
  for g = 0, 7 do
    local b = function(x) return ac.isGamepadButtonPressed(g, x) end
    h.up, h.down, h.left, h.right = h.up or b(G.DPadUp), h.down or b(G.DPadDown), h.left or b(G.DPadLeft), h.right or b(G.DPadRight)
    h.ok, h.back = h.ok or b(G.A), h.back or b(G.B)
  end
  h.paddle = false
  if try(ac.isControllerGearUpPressed) then h.right, h.paddle = true, true end
  if try(ac.isControllerGearDownPressed) then h.left, h.paddle = true, true end
  for j = 0, ac.getJoystickCount() - 1 do
    for d = 0, (try(ac.getJoystickDpadsCount, j) or 0) - 1 do
      local a = try(ac.getJoystickDpadValue, j, d) or -1
      if a >= 0 and a <= 36000 then
        if a >= 31500 or a <= 4500 then h.up = true elseif a < 13500 then h.right = true elseif a <= 22500 then h.down = true else h.left = true end
      end
    end
    for b = 0, ac.getJoystickButtonsCount(j) - 1 do
      local id = j * 1000 + b
      if not ac.isJoystickButtonPressed(j, b) then V.stuck[id] = nil
      elseif not V.armed or h.paddle then V.stuck[id] = true -- deja enfonce a l'ouverture (levier en H), ou palette
      elseif not V.stuck[id] then h.wheel = true end
    end
  end
  return h
end
local function inputs(dt)
  local h, p, out = held(), V.prev, {}
  V.prev = h
  if not V.armed then
    for _, v in pairs(h) do if v then return out end end
    V.armed = true
    return out
  end
  for _, k in ipairs({ 'up', 'down', 'left', 'right' }) do
    if h[k] then
      V.hold[k] = (p[k] and V.hold[k] or 0) + dt
      if not p[k] then out[k] = true
      elseif V.hold[k] > C.delay then V.hold[k] = V.hold[k] - C.rate; V.rep = (V.rep or 0) + 1; out[k], out.fast = true, V.rep > 12 end
    end
  end
  if not (h.up or h.down or h.left or h.right) then V.rep = 0 end
  if h.wheel and not p.wheel then V.wait = 0 end
  if V.wait then
    V.wait = V.wait + dt
    if h.paddle then V.wait = nil elseif V.wait >= C.paddle then V.wait, out.ok = nil, true end
  end
  out.ok = out.ok or h.ok and not p.ok
  out.back, out.esc = h.back and not p.back, h.esc and not p.esc
  if next(out) and (h.up or h.down or h.left or h.right or h.ok or h.wheel) or V.wait then V.padT = V.t end
  return out
end

-- ce que montre le menu a cet instant : lignes du menu principal, puis celles de la page ouverte
local function build(sim)
  V.menu = home(sim)
  if V.page then
    local title, rows, hint, extra = PAGES[V.page](sim)
    V.panel = { title = title, rows = rows, hint = hint, extra = extra }
  else V.panel = nil end
  V.rows = V.panel and V.panel.rows or V.menu
  V.sel = math.max(1, math.min(#V.rows, V.sel))
end
local function act(r, dir, fast)
  if not r or r.locked then return end
  if r.move then if dir then r.move(dir, fast) end
  elseif r.go and not dir then r.go() end
end

function M.update(dt, sim)
  if not cfg then return end
  if sim.isVRMode or sim.isOnlineRace then return M.stop() end
  if not sim.isInMainMenu or sim.isLookingAtSessionResults or sim.isReplayActive then
    if V then
      close()
      -- la vue de conduite, rendue une fois le menu parti ; sinon le jeu garde la vue cockpit
      if seat and sim.cameraMode == ac.CameraMode.Cockpit and seat.mode ~= sim.cameraMode then
        if seat.sub then try(ac.setCurrentDrivableCamera, seat.sub) end
        try(ac.setCurrentCamera, seat.mode)
      end
    end
    freed = false
    return driving(sim)
  end
  if freed then return end
  local ok, err = pcall(function()
    if not V then
      V = { t = 0, sel = 1, first = 1, camT = 0, camN = 0, stuck = {}, hold = {}, prev = {}, padT = -9, spT = -9, idle = 0 }
      M.on = true
    end
    V.t, V.idle = V.t + dt, 0
    cockpit(sim, dt)
    if V.note then V.noteT = V.noteT - dt; if V.noteT <= 0 then V.note = nil end end
    if V.start then
      if V.start == 0 or not V.sent then V.sent = try(ac.tryToStart) == true end
      V.start = V.start + dt
      if V.start > C.start then M.release('le jeu ne part pas') end
      return
    end
    build(sim)
    local i = inputs(dt)
    if i.esc or i.back then
      if V.page then back() elseif i.esc then return M.release('Echap') end
    elseif i.up or i.down then V.sel = (V.sel - 1 + (i.down and 1 or -1)) % #V.rows + 1
    elseif i.left or i.right then act(V.rows[V.sel], i.right and 1 or -1, i.fast)
    elseif i.ok then act(V.rows[V.sel]) end
    if V and not V.start then build(sim) end
  end)
  if not ok and not M.err then M.err = true; say('erreur : ' .. tostring(err)) end
  if not ok then M.release('erreur') end
end

-- ---------- affichage ----------
local BRAND = { f1 = 'F1 GRAND PRIX', classic = 'F1 CLASSIQUE', f2 = 'FORMULE 2', f3 = 'FORMULE 3', f4 = 'FORMULE 4', indy = 'INDYCAR', sf = 'SUPER FORMULA', fe = 'FORMULE E', endurance = 'ENDURANCE', gt = 'GRAND TOURISME' }
local TV, a = okS and Style.TV or {}, okS and Style.fade
local function clock(ms) local s = math.max(0, math.floor(ms / 1000)); return s >= 3600 and string.format('%d:%02d:%02d', math.floor(s / 3600), math.floor(s / 60) % 60, s % 60) or string.format('%d:%02d', math.floor(s / 60), s % 60) end
local function heading(sim)
  local T, ty, s = ac.SessionType, kind(sim)
  local name = ty == T.Practice and 'ESSAIS LIBRES' or ty == T.Qualify and 'QUALIFICATIONS' or ty == T.Race and (tonumber(cfg.SPRINT or 0) == 1 and 'COURSE SPRINT' or 'COURSE')
    or (ty == T.Hotlap or ty == T.TimeAttack) and 'CONTRE-LA-MONTRE' or string.upper(tostring(try(ac.getSessionName, sim.currentSessionIndex) or 'SÉANCE'))
  local sub
  if ty == T.Race then
    sub = 'Départ P' .. (ac.getCar(0).racePosition or 1) .. ((s.laps or 0) > 0 and '   ·   ' .. s.laps .. ' tours' or (s.durationMinutes or 0) > 0 and '   ·   ' .. num(s.durationMinutes) .. ' min' or '')
  elseif (sim.sessionTimeLeft or 0) > 0 and (ty == T.Practice or ty == T.Qualify) then sub = 'Temps restant   ' .. clock(sim.sessionTimeLeft) end
  return name, sub
end
-- texte raccourci s'il depasse, sans couper une lettre accentuee
local function fit(t, size, w, kind)
  if Style.measure(t, size, kind) <= w then return t end
  while #t > 1 and Style.measure(t .. '…', size, kind) > w do t = t:gsub('[%z\1-\127\194-\244][\128-\191]*$', '') end
  return t .. '…'
end

local function draw()
  local sim, e = ac.getSim(), ui.windowSize()
  local u, W, C_ = math.min(e.y / 1080, e.x / 1600), e.x, Style.C
  local Z = {}
  local function text(t, s, x, y, c, k) Style.text(t, s * u, vec2(x, y), c, k) end
  local function right(t, s, x, y, c, k) text(t, s, x - Style.measure(t, s * u, k), y, c, k) end
  local function box(x, y, w, h, c, r) ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), c, r) end
  local night = function(k) return a(TV.NIGHT, k) end
  if V.start then box(0, 0, W, e.y, rgbm(0, 0, 0, math.min(1, V.start / 0.4))) return end

  local x, w, top = 72 * u, 470 * u, 70 * u
  ui.drawRectFilledMultiColor(vec2(0, 0), vec2(x + w + 260 * u, e.y), night(0.94), night(0), night(0), night(0.94))
  -- bandeau du bas : commandes a gauche, conditions a droite
  local by = e.y - 62 * u
  box(0, by, W, 62 * u, night(0.9))

  -- titre
  local name, sub = heading(sim)
  box(x, top, 8 * u, 92 * u, TV.RED)
  text(BRAND[string.lower(tostring(cfg.CAT or ''))] or 'COURSE PERSO', 20, x + 26 * u, top - 4 * u, TV.DIM, 'bold')
  text(fit(name, 44 * u, w + 200 * u, 'bold'), 44, x + 26 * u, top + 16 * u, C_.WHITE, 'bold')
  text(fit(tostring(try(ac.getTrackName) or ''), 22 * u, w, 'med'), 22, x + 26 * u, top + 70 * u, C_.WHITE, 'med')
  if sub then text(sub, 22, x, top + 122 * u, C_.WHITE, 'bold') end

  -- menu principal
  local y = top + 176 * u
  for k, r in ipairs(V.menu or {}) do
    local h = (r.main and 84 or 60) * u
    local on = not V.page and V.sel == k
    local opened = V.page and V.home == k
    local slide = 0
    if r.main then box(x, y, w, h, on and TV.ME or a(TV.RED, V.page and 0.55 or 1), 4 * u)
    else box(x, y, w, h, on and TV.ME or opened and a(TV.CARD, 1) or a(TV.CARD, V.page and 0.5 or 0.8), 4 * u) end
    if on or opened then box(x, y, 7 * u, h, TV.RED) end
    local s = r.main and 32 or 25
    text(r.label, s, x + 28 * u + slide, y + h / 2 - s * 0.62 * u, on and TV.INK or a(C_.WHITE, V.page and not opened and 0.6 or 1), (r.main or on) and 'bold' or 'med')
    if not r.main and r.page ~= 'sur' then right('›', 28, x + w - 20 * u, y + h / 2 - 19 * u, on and TV.INK or a(TV.DIM, 0.8), 'med') end
    Z[#Z + 1] = { x, y, x + w, y + h, menu = k }
    y = y + h + 8 * u
  end
  -- etat de la voiture, sous le menu
  local car = ac.getCar(0)
  local tyre = try(ac.getTyresLongName, 0, -1, false) or try(ac.getTyresName, 0, -1)
  local laps = (car.fuelPerLap or 0) > 0 and ' (' .. math.floor(car.fuel / car.fuelPerLap) .. ' tours)' or ''
  box(x, y + 4 * u, w, 78 * u, a(TV.CARD, 0.8), 4 * u)
  y = y + 14 * u
  for _, l in ipairs({ { 'Pneus montés', tyre or '?' }, { 'Essence', num(math.floor((car.fuel or 0) + 0.5)) .. ' L' .. laps } }) do
    text(l[1], 19, x + 28 * u, y, TV.DIM, 'med'); right(l[2], 19, x + w - 20 * u, y, C_.WHITE, 'bold')
    y = y + 32 * u
  end

  -- page ouverte
  local P = V.panel
  if P then
    local px, py, pw = x + w + 28 * u, top + 176 * u, math.min(700 * u, W - x - w - 28 * u - 60 * u)
    local rh, gap = 50 * u, 4 * u
    local free = by - py - 30 * u - 74 * u - ((P.hint or V.note) and 46 * u or 0) - 16 * u
    if not P.extra and #P.rows * (rh + gap) > free then rh = math.max(42 * u, free / #P.rows - gap) end -- un peu plus serre plutot que de defiler
    local n = P.extra and 1 or math.max(1, math.min(#P.rows, math.floor(free / (rh + gap) + 0.01)))
    if V.sel < V.first then V.first = V.sel elseif V.sel > V.first + n - 1 then V.first = V.sel - n + 1 end
    V.first = math.max(1, math.min(V.first, #P.rows - n + 1))
    local eh = P.extra and math.min(34 * u, (free - rh - gap) / #P.extra) or 0
    local ph = 74 * u + n * (rh + gap) + (P.extra and #P.extra * eh + 8 * u or 0) + ((P.hint or V.note) and 46 * u or 0) + 16 * u
    box(px, py, pw, ph, night(0.93), 6 * u)
    box(px, py, pw, 5 * u, TV.RED)
    text(fit(P.title, 28 * u, pw - 160 * u, 'bold'), 28, px + 24 * u, py + 22 * u, C_.WHITE, 'bold')
    if #P.rows > n then right((V.first) .. ' à ' .. (V.first + n - 1) .. ' sur ' .. #P.rows, 17, px + pw - 24 * u, py + 32 * u, TV.DIM, 'med') end
    local ry, x1, x2 = py + 74 * u, px + 14 * u, px + pw - 14 * u
    for k = V.first, math.min(#P.rows, V.first + n - 1) do
      local r, on = P.rows[k], V.sel == k
      local ink = on and TV.INK or C_.WHITE
      local faint = r.locked and 0.45 or 1
      box(x1, ry, x2 - x1, rh, on and TV.ME or a(TV.CARD, 0.95), 4 * u)
      if on then box(x1, ry, 6 * u, rh, TV.RED) end
      local ty = ry + rh / 2 - 14 * u
      local vw = 0
      if r.move then
        vw = 300 * u
        local cx = x2 - vw / 2 - 10 * u
        local v = fit(r.value, 22 * u, vw - 96 * u, 'bold')
        text(v, 22, cx - Style.measure(v, 22 * u, 'bold') / 2, ty - 3 * u, a(ink, faint), 'bold')
        box(cx - 70 * u, ry + rh - 9 * u, 140 * u, 3 * u, a(ink, 0.2))
        box(cx - 70 * u, ry + rh - 9 * u, 140 * u * math.max(0, math.min(1, r.at)), 3 * u, a(TV.RED, faint))
        if not r.locked then
          text('‹', 32, x2 - vw + 6 * u, ry + rh / 2 - 22 * u, ink, 'bold'); right('›', 32, x2 - 26 * u, ry + rh / 2 - 22 * u, ink, 'bold')
          Z[#Z + 1] = { x2 - vw - 10 * u, ry, x2 - vw + 50 * u, ry + rh, row = k, dir = -1 }
          Z[#Z + 1] = { x2 - 70 * u, ry, x2, ry + rh, row = k, dir = 1 }
        end
      elseif r.value then right(r.value, 20, x2 - 20 * u, ty + 1 * u, on and TV.INK or TV.DIM, 'med'); vw = Style.measure(r.value, 20 * u, 'med') + 20 * u end
      text(fit(r.label, 22 * u, x2 - x1 - vw - 50 * u, on and 'bold' or 'med'), 22, x1 + 22 * u, ty, a(ink, faint), on and 'bold' or 'med')
      Z[#Z + 1] = { x1, ry, x2, ry + rh, row = k }
      ry = ry + rh + gap
    end
    if P.extra then
      ry = ry + 6 * u
      local s = math.min(20, eh / u * 0.6)
      for _, r in ipairs(P.extra) do
        box(x1, ry, x2 - x1, eh - 3 * u, r.me and TV.ME or a(TV.CARD, 0.95), 3 * u)
        box(x1, ry, 5 * u, eh - 3 * u, r.color or TV.DIM)
        local ink, ty = r.me and TV.INK or C_.WHITE, ry + (eh - 3 * u) / 2 - s * 0.62 * u
        right(tostring(r.n), s, x1 + 48 * u, ty, ink, 'bold')
        text(fit(r.name, s * u, 380 * u, 'med'), s, x1 + 68 * u, ty, ink, r.me and 'bold' or 'med')
        right(r.value, s, x2 - 18 * u, ty, ink, 'bold')
        ry = ry + eh
      end
    end
    local h = V.note or P.hint
    if h then text(fit(h, 19 * u, pw - 48 * u, 'med'), 19, px + 24 * u, ry + 10 * u, V.note and C_.YELLOW or TV.DIM, 'med') end
  elseif V.note then text(V.note, 20, x + 4 * u, y + 6 * u, C_.YELLOW, 'med') end

  -- bandeau du bas
  local help = V.page and 'Croix : choisir et changer     Autre bouton : valider     Échap : retour' or 'Croix : choisir     Autre bouton : valider     Échap : menu d\'origine'
  text(help, 18, x, by + 20 * u, TV.DIM, 'med')
  local cx = W - 72 * u
  local wet = (sim.rainIntensity or 0) > 0.01 and 'Pluie' or (sim.rainWetness or 0) > 0.05 and 'Mouillée' or 'Sèche'
  for _, c in ipairs({ { 'Piste', wet }, { 'Adhérence', math.floor((sim.roadGrip or 1) * 100 + 0.5) .. ' %' }, { 'Sol', math.floor((sim.roadTemperature or 0) + 0.5) .. ' °C' }, { 'Air', math.floor((sim.ambientTemperature or 0) + 0.5) .. ' °C' } }) do
    right(c[2], 20, cx, by + 18 * u, C_.WHITE, 'bold'); cx = cx - Style.measure(c[2], 20 * u, 'bold') - 8 * u
    right(c[1], 18, cx, by + 20 * u, TV.DIM, 'med'); cx = cx - Style.measure(c[1], 18 * u, 'med') - 34 * u
  end
  if V.t < C.fade * 2 then box(0, 0, W, e.y, rgbm(0, 0, 0, V.t < C.fade and 1 or 2 - V.t / C.fade)) end
  return Z
end

-- souris. CSP deplace aussi le curseur et clique avec la croix et les boutons du volant : on l'ignore juste apres un appui, deja compte
local function mouse(Z)
  try(ui.captureMouse, true)
  if V.t - V.padT < 0.35 or not V.armed then return end
  local m, d = ui.mouseLocalPos(), ui.mouseDelta()
  local wheel = ui.mouseWheel()
  if wheel ~= 0 and V.page then V.sel = math.max(1, math.min(#V.rows, V.sel - (wheel > 0 and 1 or -1))) return end
  local z
  for _, r in ipairs(Z) do if m.x >= r[1] and m.x < r[3] and m.y >= r[2] and m.y < r[4] and (not z or not z.dir) then z = r end end
  if not z then return end
  local click = ui.mouseClicked()
  if z.row and (click or d.x ~= 0 or d.y ~= 0) then V.sel = z.row end
  if z.menu and not V.page and (click or d.x ~= 0 or d.y ~= 0) then V.sel = z.menu end
  if not click then return end
  if z.menu then
    if V.page then V.page = nil; V.sel = z.menu end
    act(V.menu[z.menu])
  else act(V.rows[z.row], z.dir) end
end

pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'menu' or not V or not (V.menu or V.start) then return end
    V.idle = V.idle + 1
    if V.idle > 120 then return M.release('l\'appli ne repond plus') end
    local ok, err = pcall(function() local Z = draw(); if Z then mouse(Z) end end)
    if ok then return true end
    if not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
    M.release('erreur d\'affichage')
  end, true)
end)
pcall(ac.onRelease, close)
return M
