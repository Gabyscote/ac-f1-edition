-- AC F1 Edition : vue 360° des livrees d'une voiture, photographiees dans le jeu (rendu reel de CSP, voitures protegees comprises).
-- Decor : piste cachee, studio sombre sans projecteurs (fond noir), bandes aux couleurs de l'ecurie derriere la voiture.
-- Pour chaque angle : une photo normale + une photo prise par une camera symetrique sous le sol (reflet, assemble par le launcher).
-- Plusieurs livrees de la meme voiture a la suite (changement de livree a chaud). Ne fait rien sans job.ini recent pour cette voiture.
local function readJob()
  local t = io.load(__dirname .. '/job.ini')
  if not t then return nil end
  local j = {}
  for k, v in t:gmatch('([%w_]+)=([^\r\n]*)') do j[k] = v end
  if not j.car then return nil end
  if tonumber(j.expires or 0) < os.time() then return nil end
  if ac.getCarID(0) ~= j.car then return nil end
  j.n = tonumber(j.n) or 36; j.angle = math.rad(tonumber(j.angle) or 0); j.dist = tonumber(j.dist) or 6.5; j.height = tonumber(j.height) or 1.4
  j.fov = tonumber(j.fov) or 28; j.delay = tonumber(j.delay) or 8; j.target = tonumber(j.target) or 0.45
  j.aimDrop = tonumber(j.aim_drop) or 0.3; j.step = tonumber(j.step) or 0.35; j.expo = tonumber(j.expo) or 0.9
  j.fast = (j.fast or '0') == '1'; j.bench = (j.bench or '0') == '1'; j.calib = (j.calib or '0') == '1'; j.mirrorEvery = tonumber(j.mirror_every) or 2; j.samples = tonumber(j.samples); j.w = tonumber(j.w) or 1600; j.h = tonumber(j.h) or 900; j.batch = tonumber(j.batch) or 2
  j.list = {}
  -- skins=livree|dossier|#couleur;...
  local function toRgb(hex) hex = hex:gsub('#', ''); return rgb(tonumber(hex:sub(1, 2), 16) / 255, tonumber(hex:sub(3, 4), 16) / 255, tonumber(hex:sub(5, 6), 16) / 255) end
  for item in (j.skins or ''):gmatch('[^;]+') do
    -- livree|dossier|#bande|#bande fine|#filet (couleurs de la voiture de l'annee)
    local skin, out, rest = item:match('^(.-)|(.-)|(.*)$')
    if skin then
      local cols = {}
      for c in rest:gmatch('#?%x%x%x%x%x%x') do cols[#cols + 1] = c end
      local main = cols[1] or '#e10600'
      j.list[#j.list + 1] = { skin = skin, out = out, rgb = toRgb(main), rgb2 = cols[2] and toRgb(cols[2]), rgb3 = cols[3] and toRgb(cols[3]), color = '#' .. main:gsub('#', ''), ef = tonumber(rest:match('|x([%d%.]+)$') or rest:match('^x([%d%.]+)$')) or 1 }
    end
  end
  if #j.list == 0 then return nil end
  return j
end

-- seance de photos du showroom (seance.lua) : passe avant l'ancienne vue 360, gardee pour le banc d'essai
local Seance = require('seance')
local photos = Seance.lire()
if photos then render.on('main.track.transparent', Seance.dessiner) end
local job = not photos and readJob() or nil
local S = { k = 1, i = 0, mirror = false, t = 0, wait = 0, cam = nil, busy = false, finished = false, ground = {}, top = {}, groundY = nil, exposure = nil }
local frame = nil -- camera de la vue en cours (pour les bandes)

local function cur() return job.list[S.k] end

-- piste cachee + studio sombre (modele de showroom d'AC) sous la voiture, projecteurs eteints, tout en noir
local function setStudio(car)
  local track = ac.findNodes('trackRoot:yes')
  pcall(function() track:findMeshes('?'):setVisible(false) end)
  local ground = math.huge
  for w = 0, 3 do local cp = car.wheels[w].contactPoint; if cp.y < ground then ground = cp.y end end
  if ground == math.huge then ground = car.position.y end
  S.groundY = ground
  -- vehicule plus long qu'une F1 (empattement > 3,7 m : camion, limousine...) : camera reculee d'autant, pour qu'il tienne dans la photo
  if not S.distFixed then
    S.distFixed = true
    pcall(function()
      local wb = (car.wheels[0].contactPoint - car.wheels[2].contactPoint):length()
      if wb > 3.7 and wb < 12 then job.dist = job.dist * wb / 3.7 end
    end)
  end
  if not job.studio or job.studio == '' then return end
  local node = track:createNode('F1E_Studio', true)
  node:loadKN5(job.studio)
  node:setPosition(vec3(car.position.x, ground, car.position.z))
  pcall(function() node:findMeshes('{ material:emitter }'):setVisible(false) end)
  pcall(function()
    local m = node:findMeshes('?')
    m:setMaterialProperty('ksAmbient', 0); m:setMaterialProperty('ksDiffuse', 0)
    m:setMaterialProperty('ksSpecular', 0); m:setMaterialProperty('ksEmissive', vec3(0, 0, 0))
  end)
end

-- bandes diagonales (couleur de l'ecurie + filet blanc) sur un plan face camera, loin derriere la voiture
local function bandQuad(o, r, u, hh, aspect, yA, yB, t, color)
  local A = aspect * 1.25
  local function P(x, y) return o + r * (x * hh) + u * (y * hh) end
  render.quad(P(-A, yA - t), P(-A, yA + t), P(A, yB + t), P(A, yB - t), color, nil, true)
end
local function drawBands(fr)
  render.setBlendMode(render.BlendMode.Opaque)
  render.setCullMode(render.CullMode.None)
  local back = 5
  local o = fr.center + fr.fwd * back
  local hh = math.tan(math.rad(job.fov / 2)) * (job.dist + back)
  local it = cur()
  local c = it.rgb
  local c2 = it.rgb2 or rgb(c.r * 0.55, c.g * 0.55, c.b * 0.55)
  local c3 = it.rgb3 or rgb(0.92, 0.92, 0.92)
  bandQuad(o, fr.right, fr.up, hh, fr.aspect, -0.55, 0.75, 0.30, rgbm(c.r, c.g, c.b, 1))
  bandQuad(o, fr.right, fr.up, hh, fr.aspect, -0.95, 0.35, 0.035, rgbm(c3.r, c3.g, c3.b, 1))
  bandQuad(o, fr.right, fr.up, hh, fr.aspect, -0.05, 1.25, 0.07, rgbm(c2.r, c2.g, c2.b, 1))
end
if job then
  render.on('main.track.transparent', function()
    if not frame or S.finished then return end
    if S.mirror then
      -- photo du reflet (camera sous le sol, qui regarde vers le haut) : grand fond noir derriere la voiture, pour que le
      -- reflet ne montre que la voiture (sinon le ciel apparait et voile tout le sol)
      local m = vec3(frame.fwd.x, -frame.fwd.y, frame.fwd.z)
      local o = frame.center + m * 7
      local r = m:clone():cross(vec3(0, 1, 0)):normalize()
      local u = r:clone():cross(m):normalize()
      local k = 60
      render.setBlendMode(render.BlendMode.Opaque)
      render.setCullMode(render.CullMode.None)
      render.quad(o - r * k - u * k, o - r * k + u * k, o + r * k + u * k, o + r * k - u * k, rgbm(0, 0, 0, 1), nil, true)
      return
    end
    drawBands(frame)
  end)
end

local function status(it, state, done, err)
  io.save(it.out .. '/status.json', string.format('{"state":"%s","done":%d,"total":%d,"error":%s}', state, done, job.n,
    err and ('"' .. (tostring(err):gsub('["\\]', "'")) .. '"') or 'null'))
end

local function writeMeta(it)
  local g, tp = {}, {}
  for k = 0, job.n - 1 do g[#g + 1] = string.format('%.4f', S.ground[k] or 0.8); tp[#tp + 1] = string.format('%.4f', S.top[k] or 0.6) end
  io.save(it.out .. '/meta.json', '{"ground":[' .. table.concat(g, ',') .. '],"top":[' .. table.concat(tp, ',') .. '],"mirror":true,"mirrorEvery":' .. job.mirrorEvery .. ',"fast":' .. (job.fast and 'true' or 'false') ..
    ',"ms":' .. string.format('%d', S.ms or 0) .. ',"color":"' .. it.color .. '"}')
end

local nextSkin, finish -- definis plus bas

-- ===== rendu rapide « hors ecran » : CSP dessine seulement la voiture dans une image, sous l'angle voulu, fond transparent =====
local function camFor(car, i)
  local a = 2 * math.pi * i / job.n
  local center = car.position + car.up * job.target
  local dir = car.look * math.cos(a) + car.side * math.sin(a)
  local p = center + dir * job.dist + vec3(0, job.height - job.target, 0)
  local aim = center - vec3(0, job.aimDrop, 0)
  return p, (aim - p):normalize()
end
-- position verticale a l'ecran (0 en haut, 1 en bas) d'un point, pour la camera (p, fwd)
local function screenY(pt, p, fwd)
  local right = fwd:clone():cross(vec3(0, 1, 0)):normalize()
  local up = right:clone():cross(fwd):normalize()
  local d = pt - p
  local z = d:dot(fwd)
  if z <= 0.01 then return nil end
  return 0.5 - d:dot(up) / (z * 2 * math.tan(math.rad(job.fov / 2)))
end
local function makeShot(w, h, v)
  v = v or {}
  local s = ac.GeometryShot(ac.findNodes('carRoot:0'), vec2(w, h), 1, false, v.aa or render.AntialiasingMode.YEBIS)
  s:setBestSceneShotQuality()
  s:setSky(false); s:setParticles(false); s:setGrass(false)
  s:setShadersType(v.shaders or render.ShadersType.Main); s:setTransparentPass(true)
  s:setOriginalLighting(v.original ~= false)
  if v.original == false then
    if v.ambient then s:setAmbientColor(v.ambient) end
    pcall(function() s:overrideReflectionCubemap(v.cubemap or 'menu') end)
  end
  s:setOpaqueAlphaFix(true); s:setClearColor(rgbm(0, 0, 0, 0))
  if v.exposure then s:setExposure(v.exposure) elseif S.exposure then s:setExposure(S.exposure) end
  if v.shadows ~= false then pcall(function() s:setAlternativeShadowsSet('dedicated') end) end
  return s
end

-- calibrage : la meme vue avec plusieurs reglages de lumiere / exposition / anticrenelage, pour choisir le meilleur
local function calibrate(car)
  local E = S.exposure or 1
  local Y, SY, CM = render.AntialiasingMode.YEBIS, render.AntialiasingMode.SimplifiedYEBIS, render.AntialiasingMode.ExtraSharpCMAA
  local V = {
    { 'orig_e025', { exposure = E * 0.25 } }, { 'orig_e05', { exposure = E * 0.5 } }, { 'orig_e1', { exposure = E } },
    { 'orig_sy_e05', { exposure = E * 0.5, aa = SY } }, { 'orig_cmaa', { aa = CM } },
    { 'neutre_e05', { original = false, exposure = E * 0.5 } }, { 'neutre_e1', { original = false, exposure = E } },
    { 'neutre_amb1_e1', { original = false, exposure = E, ambient = rgbm(1, 1, 1, 1) } },
    { 'neutre_cmaa', { original = false, aa = CM } }, { 'neutre_amb1_cmaa', { original = false, aa = CM, ambient = rgbm(1, 1, 1, 1) } },
    { 'simplelights_e05', { original = true, exposure = E * 0.5, shaders = render.ShadersType.SimplifiedWithLights } },
  }
  local it = cur()
  for _, view in ipairs({ math.floor(job.n / 4), math.floor(job.n / 8) }) do
    local p, fwd = camFor(car, view)
    for _, v in ipairs(V) do
      local ok, err = pcall(function()
        local s = makeShot(job.w, job.h, v[2])
        s:update(p, fwd, vec3(0, 1, 0), job.fov)
        s:save(it.out .. '\\calib_' .. v[1] .. '_' .. view .. '.png')
      end)
      if not ok then ac.log('calib ' .. v[1] .. ' : ' .. tostring(err)) end
    end
  end
  io.save(it.out .. '/calib.json', string.format('{"exposure":%.5f}', E))
end
local function fastUpdate(dt, car)
  if not S.exposure then
    -- exposition de la vue de jeu (piste en plein jour), lue une fois sur la camera
    local cam = ac.grabCamera('AC F1 Edition : exposition')
    if cam then S.exposure = cam.exposureOriginal; cam:dispose() else S.exposure = 1 end
  end
  if job.calib then
    S.wait = (S.wait or 0) + dt
    if S.wait < 1.5 then return end
    calibrate(car)
    status(cur(), 'done', job.n)
    return finish()
  end
  if not S.shot then
    local ground = math.huge
    for w = 0, 3 do local cp = car.wheels[w].contactPoint; if cp.y < ground then ground = cp.y end end
    S.groundY = ground ~= math.huge and ground or car.position.y
    -- reglage retenu apres essais : eclairage neutre de studio (reflets du showroom d'AC), anticrenelage net, sans post-traitement
    local look = { original = false, aa = render.AntialiasingMode.ExtraSharpCMAA, ambient = rgbm(4, 4, 4, 1) }
    S.shot = makeShot(job.w, job.h, look)
    S.mshot = makeShot(math.floor(job.w / 2.5), math.floor(job.h / 2.5), look)
    S.wait = -1.0
    S.clock0 = os.clock()
    status(cur(), 'running', 0)
    return
  end
  S.wait = S.wait + dt
  if S.wait < 0 then return end
  local it = cur()
  for _ = 1, job.batch do
    if S.i >= job.n then
      S.ms = math.floor((os.clock() - S.clock0) * 1000)
      nextSkin()
      if S.finished then return end
      S.clock0 = os.clock()
      return
    end
    local p, fwd = camFor(car, S.i)
    S.shot:update(p, fwd, vec3(0, 1, 0), job.fov)
    S.shot:save(it.out .. string.format('\\%03d.png', S.i))
    if S.i % 2 == 0 then
      S.mshot:update(vec3(p.x, 2 * S.groundY - p.y, p.z), vec3(fwd.x, -fwd.y, fwd.z), vec3(0, 1, 0), job.fov)
      S.mshot:save(it.out .. string.format('\\%03d_m.png', S.i))
    end
    local gy, ty = 0, 2
    for w = 0, 3 do
      local y = screenY(car.wheels[w].contactPoint, p, fwd)
      if y then if y > gy then gy = y end; if y < ty then ty = y end end
    end
    S.ground[S.i] = gy > 0 and gy or nil
    S.top[S.i] = ty < 2 and ty or nil
    S.i = S.i + 1
    if S.i % 12 == 0 then status(it, 'running', S.i) end
  end
end

finish = function(err)
  S.finished = true
  frame = nil
  if err then status(cur(), 'error', S.i, err) end
  pcall(function() ac.setAppsHidden(false) end)
  if S.cam then pcall(function() S.cam:dispose() end) end
  setTimeout(function() ac.shutdownAssettoCorsa() end, 1.5)
end

-- livree suivante : changement de textures a chaud
nextSkin = function()
  writeMeta(cur())
  status(cur(), 'done', job.n)
  if S.k >= #job.list then return finish() end
  S.k = S.k + 1; S.i = 0; S.mirror = false; S.ground = {}; S.top = {}
  if S.baseExp then S.exposure = S.baseExp * (cur().ef or 1) end -- voiture claire : moins d'exposition
  local dir = ac.getFolder(ac.FolderID.ContentCars) .. '/' .. job.car .. '/skins/' .. cur().skin
  -- on repart des textures d'origine : sinon une livree sans casque/gants garde ceux de la precedente
  -- (sans toucher aux pneus : un reset complet les remet dans leur etat d'origine, ce qui les deforme sur les voitures a pneus CSP)
  local okq = pcall(function() ac.findMeshes('{ carRoot:0 & ^insideWheel:yes }'):resetSkin() end)
  if not okq then ac.log('reset partiel impossible : textures gardees (pas de reset complet, il deforme les pneus)') end
  local ok, err = pcall(function() ac.findNodes('carRoot:0'):applySkin(dir) end)
  if not ok then ac.log('skin : ' .. tostring(err)) end
  S.wait = -1.5
  status(cur(), 'running', 0)
end


-- ===== banc d'essai : plusieurs facons de photographier la voiture, comparees au rendu actuel (aspect et vitesse) =====
-- 2e essai : la photo du jeu (rendu parfait, 24 echantillons) perd surtout son temps a s'enregistrer en JPG. On mesure plusieurs
-- formats et nombres d'echantillons, puis une livree complete avec le plus rapide, et une image HDR hors ecran (essai de calcul).
-- Resultats dans bench.json, images dans le dossier du banc d'essai.
local function clock() return os.preciseClock and os.preciseClock() or os.clock() end
local function wait(n) for _ = 1, n do coroutine.yield() end end
local function waitSec(t) local t0 = clock(); while clock() - t0 < t do coroutine.yield() end end
local function viewCam(car, i, n, mirror)
  local a = 2 * math.pi * i / n
  local center = car.position + car.up * job.target
  local dir = car.look * math.cos(a) + car.side * math.sin(a)
  local p = center + dir * job.dist + vec3(0, job.height - job.target, 0)
  local aim = center - vec3(0, job.aimDrop, 0)
  local fwd = (aim - p):normalize()
  local right = fwd:clone():cross(vec3(0, 1, 0)):normalize()
  local fr = { center = center, fwd = fwd, right = right, up = right:clone():cross(fwd):normalize() }
  if mirror then p = vec3(p.x, 2 * S.groundY - p.y, p.z); fwd = vec3(fwd.x, -fwd.y, fwd.z) end
  return p, fwd, fr
end

local function benchMain(car)
  local it = cur()
  local out = it.out
  local sim = ac.getSim()
  local W, H = sim.windowWidth, sim.windowHeight
  local N = 360
  local R = { n = N, w = W, h = H, exposure = S.exposure, fov = job.fov, color = it.color, round = 2 }
  local function bstatus(text, pct) io.save(out .. '/status.json', JSON.stringify({ state = 'running', step = text, pct = pct })) end
  local TEST = {}
  for k = 0, 11 do TEST[#TEST + 1] = k * 30 end
  local function fmt(i) return string.format('%03d', i) end
  local function setView(i, mirror)
    local p, fwd, fr = viewCam(car, i, N, mirror)
    S.cam.transform.position:set(p); S.cam.transform.look:set(fwd); S.cam.transform.up:set(0, 1, 0)
    S.cam.fov = job.fov; S.cam.ownShare = 1; S.cam.exposure = S.exposure
    fr.aspect = W / math.max(1, H)
    frame = fr; S.mirror = mirror
    return p, fwd, fr
  end
  -- une photo du jeu : on attend qu'elle soit enregistree avant de bouger la camera (la capture part quelques images apres la demande)
  local function photo(v, name)
    local done, err = false, nil
    local cb = function(e) done = true; err = e end
    if v.simple then
      ac.makeSimpleScreenshot(ac.ScreenshotFormat.JPG, function(e, data)
        if not e and data then io.save(name, data) end
        cb(e)
      end)
    else
      ac.makeScreenshot(name, v.fmt, cb)
    end
    local t = clock()
    while not done do
      if clock() - t > 15 then R.timeouts = (R.timeouts or 0) + 1; return 'trop long' end
      coroutine.yield()
    end
    return err
  end
  local function try(name, fn)
    local ok, err = pcall(fn)
    if not ok then R[name .. '_error'] = tostring(err); ac.log('banc ' .. name .. ' : ' .. tostring(err)) end
  end

  -- 1. reglages de la photo du jeu : format d'enregistrement et nombre d'echantillons (anticrenelage par accumulation)
  local VARS = {
    { id = 'R', ext = '.jpg', fmt = ac.ScreenshotFormat.JPG, label = 'Méthode actuelle' },
    { id = 'J8', ext = '.jpg', fmt = { format = ac.ScreenshotFormat.JPG, accumulation = true, iterations = 8 }, label = 'JPG, 8 échantillons' },
    { id = 'BM24', ext = '.bmp', fmt = ac.ScreenshotFormat.BMP, label = 'BMP, 24 échantillons' },
    { id = 'BM8', ext = '.bmp', fmt = { format = ac.ScreenshotFormat.BMP, accumulation = true, iterations = 8 }, label = 'BMP, 8 échantillons' },
    { id = 'J1', ext = '.jpg', fmt = { format = ac.ScreenshotFormat.JPG, accumulation = false }, label = 'JPG sans accumulation' },
    { id = 'Q', ext = '.jpg', simple = true, label = 'Capture simple' },
    { id = 'DS24', ext = '.dds', fmt = ac.ScreenshotFormat.DDS, label = 'DDS' },
  }
  for k, v in ipairs(VARS) do
    bstatus('Photo du jeu : ' .. v.label, math.floor(2 + 40 * (k - 1) / #VARS))
    try(v.id, function()
      local tot, cnt = 0, 0
      for _, i in ipairs(TEST) do
        local t0 = clock()
        setView(i, false); wait(2)
        local err = photo(v, out .. '\\' .. v.id .. '_' .. fmt(i) .. v.ext)
        if err then R[v.id .. '_error'] = tostring(err) else tot = tot + (clock() - t0); cnt = cnt + 1 end
      end
      if cnt > 0 then R[v.id .. '_ms'] = tot * 1000 / cnt end
    end)
  end

  -- 2. une livree complete (360 vues + un reflet toutes les 6 vues) avec le plus rapide des reglages a 8 echantillons
  local best = nil
  for _, v in ipairs(VARS) do
    if (v.id == 'J8' or v.id == 'BM8' or v.id == 'R') and R[v.id .. '_ms'] and not R[v.id .. '_error'] and (not best or R[v.id .. '_ms'] < R[best.id .. '_ms']) then best = v end
  end
  best = best or VARS[1]
  R.T_from = best.id; R.T_ext = best.ext
  local top, ground = {}, {}
  local t1, shots, errs = clock(), 0, 0
  for i = 0, N - 1 do
    local p, fwd = setView(i, false)
    local gy, ty = 0, 2
    for w = 0, 3 do
      local y = screenY(car.wheels[w].contactPoint, p, fwd)
      if y then if y > gy then gy = y end; if y < ty then ty = y end end
    end
    ground[#ground + 1] = gy > 0 and gy or 0.8
    top[#top + 1] = ty < 2 and ty or 0.6
    wait(2)
    if photo(best, out .. '\\T_' .. fmt(i) .. best.ext) then errs = errs + 1 end
    shots = shots + 1
    if i % 6 == 0 then
      setView(i, true); wait(2)
      if photo(best, out .. '\\T_' .. fmt(i) .. '_m' .. best.ext) then errs = errs + 1 end
      shots = shots + 1
    end
    if i % 10 == 0 then bstatus('Livrée complète (' .. best.label .. ') : vue ' .. i .. ' / ' .. N, 42 + math.floor(48 * i / N)) end
  end
  R.T_ms = (clock() - t1) * 1000; R.T_shots = shots; R.T_errors = errs
  io.save(out .. '/bmeta.json', JSON.stringify({ top = top, ground = ground, mirrorEvery = 6, color = it.color, n = N, ext = best.ext }))

  -- 3. image hors ecran en HDR (avant post-traitement), pour reproduire le rendu du jeu par calcul (essai)
  S.mirror = false
  local scene = ac.findNodes('sceneRoot:yes')
  try('H', function()
    bstatus('Image hors écran HDR', 92)
    local shotFr = nil
    local s = ac.GeometryShot({ reference = scene, transparent = function() if shotFr then drawBands(shotFr) end end }, vec2(W, H), 1, false,
      render.AntialiasingMode.None, render.TextureFormat.R16G16B16A16.Float)
    s:setBestSceneShotQuality(); s:setSky(false); s:setParticles(false); s:setGrass(false)
    s:setOriginalLighting(true); s:setClearColor(rgbm(0, 0, 0, 1))
    local cost = 0
    for _, i in ipairs(TEST) do
      local p, fwd, fr = setView(i, false)
      shotFr = fr
      wait(1)
      local c0 = clock()
      s:update(p, fwd, vec3(0, 1, 0), job.fov)
      s:save(out .. '\\H_' .. fmt(i) .. '.dds', ac.ImageFormat.DDS)
      cost = cost + (clock() - c0)
    end
    R.H_ms = cost * 1000 / #TEST
    pcall(function() s:dispose() end)
  end)
  frame = nil
  io.save(out .. '/bench.json', JSON.stringify(R))
  io.save(out .. '/status.json', JSON.stringify({ state = 'done', step = 'Terminé', pct = 100 }))
  finish()
end

local function benchUpdate(dt, car)
  if not S.cam then
    ac.setAppsHidden(true)
    local cam, why = ac.grabCamera('AC F1 Edition : banc d\'essai')
    if not cam then return finish('camera indisponible : ' .. tostring(why)) end
    S.cam = cam
    S.exposure = (cam.exposureOriginal or 1) * job.expo
    local ok, err = pcall(setStudio, car)
    if not ok then ac.log('studio : ' .. tostring(err)) end
    local p, fwd, fr = viewCam(car, 30, 360, false)
    cam.transform.position:set(p); cam.transform.look:set(fwd); cam.transform.up:set(0, 1, 0)
    cam.fov = job.fov; cam.ownShare = 1; cam.exposure = S.exposure
    local sim = ac.getSim()
    fr.aspect = sim.windowWidth / math.max(1, sim.windowHeight)
    frame = fr
    S.wait = -2.5
    return
  end
  S.wait = S.wait + dt
  if S.wait < 0 then return end
  if S.t > job.delay + 300 then
    pcall(function() io.save(cur().out .. '/status.json', JSON.stringify({ state = 'error', error = 'banc d\'essai trop long, arrêté' })) end)
    return finish()
  end
  if not S.co then S.co = coroutine.create(benchMain) end
  local ok, err = coroutine.resume(S.co, car)
  if not ok then
    ac.log('banc : ' .. tostring(err))
    pcall(function() io.save(cur().out .. '/status.json', JSON.stringify({ state = 'error', error = tostring(err) })) end)
    S.finished = true; frame = nil
    pcall(function() ac.setAppsHidden(false) end)
    setTimeout(function() ac.shutdownAssettoCorsa() end, 1.5)
  end
end

function script.update(dt)
  if photos then return Seance.update(dt) end
  if not job or S.finished then return end
  S.frames = (S.frames or 0) + 1
  S.t = S.t + dt
  if S.t < job.delay then return end
  local car = ac.getCar(0)
  if not car then return end
  if job.bench then return benchUpdate(dt, car) end
  if job.fast then return fastUpdate(dt, car) end
  if not S.cam then
    ac.setAppsHidden(true)
    local cam, why = ac.grabCamera('AC F1 Edition : vue 360')
    if not cam then return finish('camera indisponible : ' .. tostring(why)) end
    S.cam = cam
    -- exposition prise sur la vue de depart (piste en plein jour), avant le fond noir : sinon l'auto-exposition surexpose la voiture
    S.baseExp = (cam.exposureOriginal or 1) * job.expo
    S.exposure = S.baseExp * (cur().ef or 1)
    local ok, err = pcall(setStudio, car)
    if not ok then ac.log('studio : ' .. tostring(err)) end
    S.wait = -2.5 -- le temps que l'exposition se stabilise sur le fond noir
    status(cur(), 'running', 0)
  end
  -- camera sur un cercle autour de la voiture (vue 0 = face avant), visee un peu sous le centre (place pour le reflet)
  local a = 2 * math.pi * S.i / job.n + job.angle
  local center = car.position + car.up * job.target
  local dir = car.look * math.cos(a) + car.side * math.sin(a)
  local p = center + dir * job.dist + vec3(0, job.height - job.target, 0)
  local aim = center - vec3(0, job.aimDrop, 0)
  local fwd = (aim - p):normalize()
  local cp, cl = p, fwd
  if S.mirror and S.groundY then
    cp = vec3(p.x, 2 * S.groundY - p.y, p.z)
    cl = vec3(fwd.x, -fwd.y, fwd.z)
  end
  S.cam.transform.position:set(cp)
  S.cam.transform.look:set(cl)
  S.cam.transform.up:set(0, 1, 0)
  S.cam.fov = job.fov
  S.cam.ownShare = 1
  -- exposition figee une fois stabilisee (meme luminosite pour toutes les vues et toutes les livrees)
  if S.exposure then S.cam.exposure = S.exposure end
  local right = fwd:clone():cross(vec3(0, 1, 0)):normalize()
  local sim = ac.getSim()
  frame = { center = center, fwd = fwd, right = right, up = right:clone():cross(fwd):normalize(), aspect = sim.windowWidth / math.max(1, sim.windowHeight) }
  if S.busy then return end
  if S.i >= job.n then return nextSkin() end
  S.wait = S.wait + dt
  if S.wait < job.step then return end
  if not S.mirror then
    -- points de contact des roues a l'ecran (debut du reflet)
    local gy, ty = 0, 2
    for w = 0, 3 do
      local ok, uv = pcall(render.projectPoint, car.wheels[w].contactPoint)
      if ok and uv and uv.y < 1.2 then if uv.y > gy then gy = uv.y end; if uv.y < ty then ty = uv.y end end
    end
    S.ground[S.i] = gy > 0 and gy or nil
    S.top[S.i] = ty < 2 and ty or nil
  end
  S.busy = true
  local it = cur()
  local name = string.format(S.mirror and '\\%03d_m.jpg' or '\\%03d.jpg', S.i)
  -- 8 images melangees (anticrenelage) au lieu de 24 : meme rendu, deux fois plus rapide (banc d'essai)
  local shotFmt = job.samples and { format = ac.ScreenshotFormat.JPG, accumulation = true, iterations = job.samples } or ac.ScreenshotFormat.JPG
  ac.makeScreenshot(it.out .. name, shotFmt, function(err)
    S.busy = false; S.wait = 0
    if err then return finish(err) end
    -- reflet pris une vue sur deux (le launcher reutilise le plus proche, 3° d'ecart : invisible dans le reflet estompe)
    if S.mirror or not S.groundY or S.i % job.mirrorEvery ~= 0 then
      S.i = S.i + 1; S.mirror = false
      if S.i % 10 == 0 then status(it, 'running', S.i) end
    else S.mirror = true end
  end)
end

function script.windowMain(dt)
  ui.text(job and ('Rendu 360 : livree ' .. S.k .. ' / ' .. #job.list .. ', vue ' .. S.i .. ' / ' .. job.n) or 'Inactif (utilise par AC F1 Edition)')
end
