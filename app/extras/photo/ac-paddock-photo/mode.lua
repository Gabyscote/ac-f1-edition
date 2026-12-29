-- Mode photo d'AC Paddock : un mode de jeu de CSP, ouvert par le launcher (lib/v2/mode-photo.js) avec la cle __CM_CUSTOM_MODE de race.ini.
-- Gabriel Roger & Claude, 2026
--
-- Trois etats : a pied, en volant, au volant. A pied et en volant la camera est a nous (ac.grabCamera) et aucune voiture n'est pilotee
-- (physics.setUserControlledCar(-1), reserve aux modes de jeu : une simple appli ne pourrait conduire que la voiture 0).
-- scene.json (ecrit par le launcher) : voitures, places connues et fichier ou noter les nouvelles.
local sim = ac.getSim()
local UP, DOWN = vec3(0, 1, 0), vec3(0, -1, 0)
local C = { eye = 1.7, body = 0.3, walk = 2.2, run = 6, fly = 9, fast = 45, slow = 1.5, reach = 5, far = 80, turn = 6, mouse = 0.0022 }
local KEY = { fwd = { 90, 87, 38 }, back = { 83, 40 }, left = { 81, 65, 37 }, right = { 68, 39 }, up = { 82 }, down = { 67 }, fast = { 16 }, slow = { 17 },
  fly = 70, enter = 69, photo = 32, help = 72, focus = 66, lights = 76, driver = 80, later = 84, earlier = 71 }
local P = { mode = 'attente', pos = nil, yaw = 0, pitch = 0, fov = 50, focus = false, help = true, hour = 0, t = 0, down = {}, hit = {} }
local cam, scene, held, driving, shot, note, flip = nil, nil, nil, nil, nil, nil, -1

local function log(t) ac.log('[AC Paddock photo] ' .. t) end
local function say(t, s) note = { t = t, left = s or 3 } end
local function flat(v) local r = vec3(v.x, 0, v.z) local l = r:length() return l > 0.001 and r / l or vec3(0, 0, 1) end
local function dot(a, b) return a.x * b.x + a.y * b.y + a.z * b.z end
local function clamp(x, a, b) return math.max(a, math.min(b, x)) end
local function look() local c = math.cos(P.pitch) return vec3(math.sin(P.yaw) * c, math.sin(P.pitch), math.cos(P.yaw) * c) end
local function aimAt(pt) local d = pt - P.pos P.yaw = math.atan2(d.x, d.z) P.pitch = math.atan2(d.y, math.sqrt(d.x * d.x + d.z * d.z)) end
local function key(list) for _, k in ipairs(list) do if ac.isKeyDown(k) then return true end end return false end
-- vrai une seule fois par appui ; relu a chaque image, meme quand personne ne demande la touche
local function taps() for _, k in pairs(KEY) do if type(k) == 'number' then local d = ac.isKeyDown(k) P.hit[k] = d and not P.down[k] P.down[k] = d end end end
local function tap(k) return P.hit[k] end

-- hauteur du sol sous un point, ou nil
local function ground(p, above, depth)
  local d = physics.raycastTrack(p + UP * above, DOWN, above + depth)
  if d and d >= 0 then return p.y + above - d end
end

-- ---------- volumes des voitures ----------
local function box(i)
  local c = ac.getCar(i)
  local s, m, f = c.aabbSize, c.aabbCenter, c.look
  if not s or s.z < 1 then s, m = vec3(2, 1.2, 5), vec3(0, 0.6, 0) end
  return { o = c.position + f * m.z + c.up * m.y, x = c.side, y = c.up, z = f, h = vec3(s.x / 2, s.y / 2, s.z / 2) }
end
-- distance de l'entree du rayon dans la boite, ou nil
local function hit(b, from, dir)
  local t0, t1, d = 0, 1e9, b.o - from
  for _, a in ipairs({ 'x', 'y', 'z' }) do
    local e, f = dot(b[a], d), dot(b[a], dir)
    if math.abs(f) < 1e-6 then if math.abs(e) > b.h[a] then return nil end
    else
      local u, v = (e - b.h[a]) / f, (e + b.h[a]) / f
      if u > v then u, v = v, u end
      t0, t1 = math.max(t0, u), math.min(t1, v)
      if t0 > t1 then return nil end
    end
  end
  return t0
end
local function aimed()
  local best, dist = nil, 60
  local d = look()
  for i = 0, sim.carsCount - 1 do local t = hit(box(i), P.pos, d) if t and t < dist then best, dist = i, t end end
  return best, dist
end
-- deux voitures posees se touchent-elles, vues de dessus ?
local function overlap(i, j)
  local a, b = box(i), box(j)
  if math.abs(a.o.y - b.o.y) > a.h.y + b.h.y then return false end -- pont
  local ax, az, bx, bz, d = flat(a.x), flat(a.z), flat(b.x), flat(b.z), b.o - a.o
  for _, n in ipairs({ ax, az, bx, bz }) do
    local ra = math.abs(dot(ax, n)) * a.h.x + math.abs(dot(az, n)) * a.h.z
    local rb = math.abs(dot(bx, n)) * b.h.x + math.abs(dot(bz, n)) * b.h.z
    if math.abs(d.x * n.x + d.z * n.z) > ra + rb + 0.05 then return false end
  end
  return true
end

-- ---------- voitures ----------
local function park(i, on)
  if i == 0 then physics.setCarNoInput(on) else physics.setAINoInput(i, on, on) end
end
local function put(i, p, f)
  local d = flat(f) * flip
  if i == 0 then physics.setCarPosition(0, p, d) else physics.setAICarPosition(i, p, d) end
  physics.setCarVelocity(i, vec3(0, 0, 0))
end
local function save()
  if not scene or not scene.sortie then return end
  local cars = {}
  for i = 0, sim.carsCount - 1 do
    local c, s = ac.getCar(i), scene.cars[i + 1]
    if c and s then cars[#cars + 1] = { car = s.car, skin = s.skin, p = { c.position.x, c.position.y, c.position.z }, d = { c.look.x, c.look.y, c.look.z } } end
  end
  io.save(scene.sortie, JSON.stringify({ track = scene.track, layout = scene.layout, cars = cars }), true)
end

local function read()
  local t = io.load(ac.getFolder(ac.FolderID.ScriptOrigin) .. '/scene.json')
  local ok, s = pcall(JSON.parse, t or '')
  if not ok or type(s) ~= 'table' or type(s.cars) ~= 'table' or #s.cars ~= sim.carsCount then return nil end
  for i, c in ipairs(s.cars) do if ac.getCarID(i - 1) ~= c.car then return nil end end -- mode ouvert ailleurs, avec d'autres voitures
  return s
end

-- place de depart numero n : deux par deux apres la ligne ; sans ligne de course, la voiture reste au stand
local function slot(n)
  local len = sim.trackLengthM or 0
  if len < 300 or 25 + n * 5 > len then return end
  local z, x = (25 + math.floor(n / 2) * 9) / len, n % 2 == 0 and -0.45 or 0.45
  local p, q = ac.trackCoordinateToWorld(vec3(x, 0, z)), ac.trackCoordinateToWorld(vec3(x, 0, (z + 5 / len) % 1))
  local y = ground(p, 3, 20)
  return vec3(p.x, y or p.y, p.z), q - p
end

local function arrange()
  local at, used, n = {}, {}, 0
  for i = 0, sim.carsCount - 1 do
    local s = scene and scene.places and scene.places[i + 1]
    if type(s) == 'table' and s.p and s.d then
      local p = vec3(s.p[1], s.p[2], s.p[3])
      p.y = ground(p, 2, 6) or p.y
      at[i] = { p, vec3(s.d[1], s.d[2], s.d[3]) }
      used[#used + 1] = p
    end
  end
  for i = 0, sim.carsCount - 1 do
    while not at[i] do -- voiture ajoutee depuis : premiere place libre
      local p, f = slot(n)
      n = n + 1
      if not p then break end
      local free = true
      for _, q in ipairs(used) do if (q - p):length() < 6.5 then free = false end end
      if free then at[i] = { p, f } end
    end
    if at[i] then
      put(i, at[i][1], at[i][2])
      P.want = P.want or { i = i, f = flat(at[i][2]) }
    end
    park(i, true)
    ac.hideCarLabels(i, true)
  end
end

-- ---------- camera ----------
local function take()
  if cam then return true end
  local why
  cam, why = ac.grabCamera('AC Paddock : mode photo')
  if not cam and not P.said then P.said = true log('camera indisponible : ' .. tostring(why)) say('La caméra est prise par une autre appli : ' .. tostring(why), 8) end
  return cam ~= nil
end
local function giveBack() if cam then pcall(function() cam:dispose() end) cam = nil end end

local function onFoot(near)
  physics.setUserControlledCar(-1)
  ac.setAppsHidden(true)
  local c = ac.getCar(near)
  local b = box(near)
  if P.mode == 'attente' then P.pos = c.position + c.look * (b.h.z + 5) + c.side * 3 else P.pos = c.position + c.side * (b.h.x + 1) end
  P.pos.y = (ground(P.pos, 2, 8) or c.position.y) + C.eye
  P.mode, driving = 'pied', nil
  aimAt(b.o)
  return take()
end

local function getIn(i)
  driving, P.mode, P.since, P.next, P.seat = i, 'volant', 0, 10, nil
  park(i, false)
  physics.awakeCar(i)
  physics.setUserControlledCar(i)
  ac.focusCar(i)
  ac.setTargetCar(i)
  if i > 0 then pcall(function() physics.setAssists(ac.getAssists(), i) end) end
  giveBack()
  ac.setAppsHidden(false)
  say('Au volant. E pour descendre, une fois arrêté.', 5)
end
local function getOut()
  local i = driving
  if (ac.getCar(i).speedKmh or 0) > 5 then return say('Arrête d\'abord la voiture') end
  park(i, true)
  physics.setCarVelocity(i, vec3(0, 0, 0))
  onFoot(i)
  save()
end

-- ---------- deplacement ----------
local function blocked(p)
  for i = 0, sim.carsCount - 1 do
    if not held or held.i ~= i then
      local b = box(i)
      local d = p - UP * 0.9 - b.o
      if math.abs(dot(d, b.x)) < b.h.x + C.body and math.abs(dot(d, b.y)) < b.h.y + 0.9 and math.abs(dot(d, b.z)) < b.h.z + C.body then return true end
    end
  end
  return false
end
local function walk(dt, move)
  local v = move * ((key(KEY.fast) and C.run or C.walk) * dt)
  -- un axe apres l'autre : on glisse le long d'un mur ou d'une voiture au lieu de s'y coller
  for _, s in ipairs({ vec3(v.x, 0, 0), vec3(0, 0, v.z) }) do
    local l = s:length()
    if l > 1e-5 then
      local wall = physics.raycastTrack(P.pos - UP * 0.9, s / l, l + C.body)
      if not (wall and wall >= 0) and (not blocked(P.pos + s) or blocked(P.pos)) then P.pos = P.pos + s end
    end
  end
  local y = ground(P.pos, 0, 60)
  if y then
    local to = y + C.eye
    P.pos.y = to > P.pos.y and P.pos.y + (to - P.pos.y) * math.min(1, dt * 12) or math.max(to, P.pos.y - 9 * dt) -- monte en douceur, descend sans tomber d'un coup
  end
end
local function fly(dt, move)
  local s = key(KEY.fast) and C.fast or key(KEY.slow) and C.slow or C.fly
  P.pos = P.pos + move * (s * dt)
  local y = ground(P.pos, 3, 4)
  if y and P.pos.y < y + 0.12 then P.pos.y = y + 0.12 end -- au ras du sol, jamais dessous
end

-- ---------- attraper et poser ----------
-- point vise sur le plan horizontal de la voiture tenue, a distance raisonnable
local function plane(y)
  local d = look()
  local f, k = flat(d), C.far
  if d.y < -0.001 then k = math.min(k, (P.pos.y - y) / -d.y * math.sqrt(1 - d.y * d.y)) end
  k = clamp(k, 1.5, C.far)
  return vec3(P.pos.x + f.x * k, y, P.pos.z + f.z * k)
end
local function grab(i)
  local c = ac.getCar(i)
  held = { i = i, y = c.position.y, f = flat(c.look), p = c.position:clone(), p0 = c.position:clone(), f0 = flat(c.look), t = 0 }
  held.off = held.p - plane(held.y)
  physics.disableCarCollisions(i, true)
end
local function drop(back)
  local i = held.i
  if back then put(i, held.p0, held.f0)
  else
    for j = 0, sim.carsCount - 1 do if j ~= i and overlap(i, j) then return say('Trop près d\'une autre voiture') end end
  end
  physics.disableCarCollisions(i, false)
  held = nil
  P.saveIn = 0.6 -- la voiture se pose d'abord sur ses roues
end
local function carry(dt, wheel)
  if wheel ~= 0 then
    local a = math.rad(wheel * (key(KEY.fast) and 1 or C.turn))
    held.f = vec3(held.f.x * math.cos(a) + held.f.z * math.sin(a), 0, held.f.z * math.cos(a) - held.f.x * math.sin(a))
  end
  local p = plane(held.y) + held.off
  local y = ground(vec3(p.x, held.y, p.z), 2.5, 30)
  if y then p.y, held.y = y, y held.p = p end -- hors du circuit : elle attend la ou il y a encore du sol
  held.t = held.t - dt
  if held.t <= 0 then held.t = 0.03 put(held.i, held.p, held.f) end
end

-- ---------- photo ----------
local function photo()
  shot = { wait = 3 } -- l'interface disparait d'abord de l'image
end
local function shooting(dt)
  if not shot then return false end
  if shot.wait > 0 then
    shot.wait = shot.wait - 1
    if shot.wait == 0 then
      shot.t = 0
      ac.makeScreenshot(nil, { format = ac.ScreenshotFormat.Auto, accumulation = true, iterations = 32 }, function(err)
        shot = nil
        say(err and 'Photo ratée : ' .. tostring(err) or 'Photo enregistrée dans Documents\\Assetto Corsa\\screens')
      end)
    end
  else
    shot.t = shot.t + dt
    if shot.t > 20 then shot = nil say('Photo ratée : le jeu n\'a pas répondu') end
  end
  return true
end

local function apply(seen)
  cam.transform.position = P.pos
  cam.transform.look = look()
  cam.transform.up = vec3(0, 1, 0)
  cam.fov = P.fov
  cam.ownShare = 1
  if P.focus and not shot then P.dist = seen or C.far end
  cam.dofFactor = P.focus and 1 or 0
  if P.focus then cam.dofDistance = P.dist or 10 end
end

local function free(dt)
  if not take() then return end
  local u = ac.getUI()
  if shooting(dt) then return apply() end -- rien ne bouge pendant la prise
  local m = ac.accessMouseDelta('camera', true, true)
  local k = C.mouse * P.fov / 50 -- zoome, la souris est plus douce
  P.yaw, P.pitch = P.yaw - m.x * k, clamp(P.pitch - m.y * k, -1.5, 1.5)
  local d = look()
  local f = P.mode == 'pied' and flat(d) or d
  local r = vec3(-math.cos(P.yaw), 0, math.sin(P.yaw))
  local move = vec3(0, 0, 0)
  if key(KEY.fwd) then move = move + f end
  if key(KEY.back) then move = move - f end
  if key(KEY.right) then move = move + r end
  if key(KEY.left) then move = move - r end
  if P.mode == 'vol' and key(KEY.up) then move = move + UP end
  if P.mode == 'vol' and key(KEY.down) then move = move - UP end
  if move:length() > 1 then move = move / move:length() end
  if P.mode == 'pied' then walk(dt, move) else fly(dt, move) end

  local i, dist = aimed()
  P.aim = not held and i or nil
  local wheel = u.mouseWheel or 0
  if held then
    carry(dt, wheel)
    if u.isMouseLeftKeyClicked then drop() elseif u.isMouseRightKeyClicked then drop(true) end
  else
    if wheel ~= 0 then P.fov = clamp(P.fov - wheel * (P.fov > 25 and 3 or 1), 5, 100) end
    if u.isMouseLeftKeyClicked and i then grab(i) end
  end
  if tap(KEY.fly) then P.mode = P.mode == 'pied' and 'vol' or 'pied' say(P.mode == 'pied' and 'À pied' or 'Dans le ciel : R monte, C descend') end
  if tap(KEY.photo) then if held then say('Pose d\'abord la voiture') else photo() end end
  if tap(KEY.help) then P.help = not P.help end
  if tap(KEY.focus) then P.focus = not P.focus say(P.focus and 'Arrière-plan flou, net sur ce que tu vises' or 'Tout est net') end
  if tap(KEY.lights) and i then ac.setTargetCar(i) ac.setHeadlights(not ac.getCar(i).headlightsActive) end
  if tap(KEY.driver) and i then ac.setDriverVisible(i, not ac.getCar(i).isDriverVisible) end
  for k2, s in pairs({ later = 900, earlier = -900 }) do
    if tap(KEY[k2]) then
      if ac.setWeatherTimeOffset(P.hour + s, true) then P.hour = P.hour + s say('Lumière décalée d\'un quart d\'heure') else say('L\'heure ne peut pas changer ici : règle-la dans le launcher') end
    end
  end
  if tap(KEY.enter) and not held then
    if i and dist <= C.reach then return getIn(i) end
    say(i and 'Approche-toi de la voiture pour monter' or 'Vise une voiture pour monter dedans')
  end
  apply(i and dist or select(1, physics.raycastTrack(P.pos, d, C.far)))
end

local function stop(err)
  P.mode = 'arret'
  log(tostring(err))
  if held then pcall(physics.disableCarCollisions, held.i, false) held = nil end
  giveBack()
  pcall(ac.setAppsHidden, false)
  pcall(physics.setUserControlledCar, 0)
  pcall(physics.setCarNoInput, false)
end

local function step(dt)
  P.t = P.t + dt
  taps()
  if note then note.left = note.left - dt if note.left <= 0 then note = nil end end
  if P.mode == 'arret' then return end
  if P.mode == 'attente' then
    if sim.isInMainMenu or P.t < 1 then return end
    if not physics.allowed() then stop('physique refusee') return say('CSP refuse de déplacer les voitures : le mode photo ne peut pas marcher ici.', 20) end
    if not P.placed then P.placed = P.t scene = read() ac.disableQuickMenuPitstop(true) ac.disableCarRecovery(true) arrange() return end
    if P.t - P.placed < 0.6 then return end
    -- le sens attendu par le jeu est verifie une fois sur une vraie voiture
    if P.want and dot(flat(ac.getCar(P.want.i).look), P.want.f) < -0.5 then
      if flip == -1 then flip, P.placed = 1, P.t P.want = nil arrange() P.want = nil return end
    end
    P.want = nil
    onFoot(0)
    return
  end
  -- le jeu rend parfois la main a ses pilotes
  P.keep = (P.keep or 0) - dt
  if P.keep <= 0 then P.keep = 1 for i = 0, sim.carsCount - 1 do if i ~= driving and not (i == 0 and driving) then park(i, true) end end end -- pas la 0 : setCarNoInput vise la voiture du joueur
  if P.saveIn then P.saveIn = P.saveIn - dt if P.saveIn <= 0 then P.saveIn = nil save() end end
  if driving then
    P.since = P.since + dt
    if P.since > (P.next or 10) then P.next = P.since + 10 save() end
    -- apres notre camera, le jeu reste parfois en vue libre
    if not P.seat and P.since > 0.3 then P.seat = true if sim.cameraMode ~= ac.CameraMode.Cockpit then ac.setCurrentCamera(ac.CameraMode.Cockpit) end end
    if tap(KEY.enter) then getOut() end
    return
  end
  free(dt)
end

function script.update(dt)
  if sim.isPaused or sim.isReplayActive or (sim.isInMainMenu and P.mode ~= 'attente') then return end
  if sim.isWindowForeground == false and not driving then return end -- souris rendue des qu'on passe a une autre fenetre
  local ok, err = pcall(step, dt)
  if not ok then stop(err) say('Le mode photo s\'est arrêté : ' .. tostring(err), 20) end
end

-- ---------- affichage ----------
local HELP = { { 'ZQSD', 'se déplacer (Maj : vite)' }, { 'F', 'à pied ou dans le ciel' }, { 'R / C', 'monter, descendre (dans le ciel)' }, { 'Clic gauche', 'attraper, poser une voiture' }, { 'Clic droit', 'la remettre où elle était' },
  { 'Molette', 'zoom, ou tourner la voiture tenue' }, { 'E', 'monter dans la voiture, en descendre' }, { 'L / P', 'phares, pilote de la voiture visée' }, { 'B', 'flou d\'arrière-plan' }, { 'T / G', 'plus tard, plus tôt' }, { 'Espace', 'photo' }, { 'H', 'cacher l\'aide' } }
local function text(t, size, x, y, font, col) ui.pushDWriteFont(font) ui.dwriteDrawText(t, size, vec2(x, y), col or rgbm(1, 1, 1, 1)) ui.popDWriteFont() end
local function width(t, size, font) ui.pushDWriteFont(font) local w = ui.measureDWriteText(t, size).x ui.popDWriteFont() return w end
local MED, BOLD = 'Segoe UI;Weight=SemiBold', 'Segoe UI;Weight=Bold'
local function pill(t, e, y, u)
  local w = width(t, 22 * u, MED)
  ui.drawRectFilled(vec2(e.x / 2 - w / 2 - 20 * u, y), vec2(e.x / 2 + w / 2 + 20 * u, y + 44 * u), rgbm(0, 0, 0, 0.72), 4 * u)
  text(t, 22 * u, e.x / 2 - w / 2, y + 7 * u, MED)
end
local function hud()
  if shot or sim.isPaused or sim.isInMainMenu then return end
  local e = ui.windowSize()
  local u = e.y / 1080
  if note then pill(note.t, e, driving and 250 * u or e.y - 130 * u, u) end -- au volant, le compteur est en bas
  if P.mode ~= 'pied' and P.mode ~= 'vol' then return end
  ui.drawCircleFilled(e / 2, 3 * u, held and rgbm(1, 0.12, 0.12, 1) or rgbm(1, 1, 1, 0.8), 16)
  if held then pill('Vise l\'endroit, molette pour tourner, clic pour poser', e, e.y - 190 * u, u)
  elseif P.aim then pill(ac.getCarName(P.aim), e, e.y - 190 * u, u) end
  if not P.help then return end
  local x = math.max(40 * u, (e.x - e.y * 2.4) / 2 + 40 * u)
  local h, y = 30 * u, e.y - 60 * u - #HELP * 30 * u
  ui.drawRectFilled(vec2(x, y - 16 * u), vec2(x + 470 * u, y + #HELP * h + 12 * u), rgbm(0, 0, 0, 0.62), 4 * u)
  for n, l in ipairs(HELP) do
    text(l[1], 18 * u, x + 20 * u, y + (n - 1) * h, BOLD)
    text(l[2], 18 * u, x + 140 * u, y + (n - 1) * h, MED, rgbm(0.85, 0.86, 0.9, 1))
  end
end

-- a pied, dans le ciel et pendant la photo, le HUD de course disparait : setAppsHidden ne suffit pas a cacher les applis (vu en jeu)
local seul = pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'game' or (P.mode ~= 'pied' and P.mode ~= 'vol') then return end
    pcall(hud)
    return true
  end, true)
end)
function script.drawUI()
  if not seul or (P.mode ~= 'pied' and P.mode ~= 'vol') then hud() end
end

ac.onRelease(function() giveBack() pcall(ac.setAppsHidden, false) end)
