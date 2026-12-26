-- Seance de photos : plusieurs voitures sur la grille d'un meme lancement, chacune avec ses livrees (job2.json, ecrit par lib/photos/seance.js).
-- Pour chaque livree, trois images prises sans bouger la camera :
--   n  la voiture sur fond noir ; g  la meme sur fond gris (la difference donne le detourage exact, vitres comprises) ; m  le reflet, vu de sous le sol.
-- Une fois par voiture, plein.png dit en plus ou la carrosserie est pleine : la peinture reflete le fond gris et semblerait transparente.
-- Le fond, le reflet et les vignettes sont assembles par le launcher : aucune couleur de fond n'est prise ici.
local M = {}
local GRIS = 0.6
local FOV, ANGLE, PENTE = 28, math.rad(45), math.rad(8)
local LARGE, HAUT = 0.80, 0.58 -- place maximale de la voiture dans la photo
local function bas(h) return math.min(0.81, 0.52 + h / 2) end -- bas de la voiture, selon sa hauteur dans la photo
local job, co, cam, fond, erreur, fini
local expo, pose, t0 -- pose : exposition de la photo en cours, reimposee a chaque image (sinon le jeu reprend la sienne)

local function clock() return os.preciseClock() end
local function images(n) for _ = 1, n do coroutine.yield() end end
local function attendre(s) local t = clock(); repeat coroutine.yield() until clock() - t >= s end

function M.lire()
  local t = io.load(__dirname .. '/job2.json')
  if not t then return nil end
  local ok, j = pcall(JSON.parse, t)
  if not ok or type(j) ~= 'table' or not j.voitures or #j.voitures == 0 or (tonumber(j.expire) or 0) < os.time() then return nil end
  if ac.getCarID(0) ~= j.joueur then return nil end
  job = j
  return j
end

local function etat(e, texte)
  io.save(job.dossier .. '/seance.json', JSON.stringify({ etat = e, erreur = texte, livrees = M.faites or 0, expo = expo, s = t0 and clock() - t0 or 0 }))
end

-- fond uni derriere et sous la voiture, sans toucher a ses reflets (dessine seulement dans l'image, pas dans le monde)
function M.dessiner()
  if not fond then return end
  render.setBlendMode(render.BlendMode.Opaque)
  render.setCullMode(render.CullMode.None)
  local c, K = rgbm(fond.gris, fond.gris, fond.gris, 1), 60
  local d = fond.fwd
  if fond.reflet then d = vec3(d.x, -d.y, d.z) end
  local r = d:clone():cross(vec3(0, 1, 0)):normalize()
  local u = r:clone():cross(d):normalize()
  local o = fond.centre + d * (fond.rayon + 3)
  render.quad(o - r * K - u * K, o - r * K + u * K, o + r * K + u * K, o + r * K - u * K, c, nil, true)
  if fond.reflet then return end
  local y, x, z = fond.sol + 0.006, fond.centre.x, fond.centre.z
  render.quad(vec3(x - K, y, z - K), vec3(x - K, y, z + K), vec3(x + K, y, z + K), vec3(x + K, y, z - K), c, nil, true)
end

local function solDe(car)
  local y = math.huge
  for w = 0, 3 do y = math.min(y, car.wheels[w].contactPoint.y) end
  return y ~= math.huge and y or car.position.y
end

local function gomme(i, k) pcall(physics.setAITyres, i, k) end
local function noeud(i) return ac.findNodes('carRoot:' .. i) end

-- vecteurs de la vue (droite, haut) pour une direction de regard
local function axes(fwd)
  local r = fwd:clone():cross(vec3(0, 1, 0)):normalize()
  return r, r:clone():cross(fwd):normalize()
end
local function ecran(pt, v, aspect)
  local r, u = axes(v.fwd)
  local d = pt - v.pos
  local z = d:dot(v.fwd)
  if z < 0.05 then return nil end
  local k = 2 * z * math.tan(math.rad(FOV / 2))
  return 0.5 + d:dot(r) / (k * aspect), 0.5 - d:dot(u) / k
end
local function vue(c) -- c : { centre, dist, dx, dy } ; dx, dy : decalage de la visee dans l'image
  local a = math.cos(PENTE)
  local dir = c.car.look * math.cos(ANGLE) + c.car.side * math.sin(ANGLE)
  local pos = c.centre + dir * (c.dist * a) + vec3(0, c.dist * math.sin(PENTE), 0)
  local fwd = (c.centre - pos):normalize()
  local r, u = axes(fwd)
  return { pos = pos, fwd = (c.centre + r * c.dx + u * c.dy - pos):normalize() }
end

-- contour de la voiture dans l'image (petite image detouree) : gauche, droite, haut, bas
local function contour(shot, v, L, H)
  shot:update(v.pos, v.fwd, vec3(0, 1, 0), FOV)
  local data, rate
  shot:accessData(function(err, d) data = d; rate = err or not d end)
  local t = clock()
  while not data and not rate do if clock() - t > 3 then return nil end coroutine.yield() end
  if rate then return nil end
  local x0, x1, y0, y1 = L, -1, H, -1
  local c = rgbm()
  for y = 0, H - 1 do for x = 0, L - 1 do
    data:colorTo(c, x, y)
    if c.mult > 0.4 then x0 = math.min(x0, x); x1 = math.max(x1, x); y0 = math.min(y0, y); y1 = math.max(y1, y) end
  end end
  data:dispose()
  if x1 - x0 < 8 or y1 - y0 < 4 then return nil end
  return x0 / L, (x1 + 1) / L, y0 / H, (y1 + 1) / H
end

-- cadrage : la voiture remplit la meme place dans l'image, quelle que soit sa taille (F1, camion, citadine...)
local function cadrer(i, car, aspect)
  local size = car.aabbSize
  local c = { car = car, centre = vec3(car.position.x, solDe(car) + math.clamp(size.y, 0.6, 4) / 2, car.position.z), dx = 0, dy = 0,
    dist = math.clamp(math.max(size.z, 2.5) * 1.6, 4, 40) }
  local L, H = 320, math.floor(320 / aspect + 0.5)
  local shot = ac.GeometryShot(noeud(i), vec2(L, H), 1, false)
  shot:setClearColor(rgbm(0, 0, 0, 0)); shot:setOpaqueAlphaFix(true)
  local mesure = false
  for _ = 1, 6 do
    local x0, x1, y0, y1 = contour(shot, vue(c), L, H)
    if not x0 then break end
    mesure = true
    local plan = 2 * c.dist * math.tan(math.rad(FOV / 2)) -- hauteur du plan de l'image, a la distance de la voiture
    c.dx = c.dx + ((x0 + x1) / 2 - 0.5) * plan * aspect
    local k = math.max((x1 - x0) / LARGE, (y1 - y0) / HAUT)
    local b = bas((y1 - y0) / k)
    c.dy = c.dy - (y1 - b) * plan
    -- coupee par un bord de l'image : on recule franchement avant de mesurer de nouveau
    if x0 <= 0.002 or x1 >= 0.998 or y0 <= 0.004 or y1 >= 0.996 then k = math.max(k, 1.35) end
    c.dist = math.clamp(c.dist * k, 2, 60)
    if math.abs(k - 1) < 0.006 and math.abs(y1 - b) < 0.004 and math.abs((x0 + x1) / 2 - 0.5) < 0.004 then break end
  end
  shot:dispose()
  if not mesure then c.dist = math.clamp(size.z * 1.55, 5, 40); c.dy = -0.1 * c.dist * 0.5 end
  c.mesure = mesure
  return c
end

local function placer(v, sol, reflet)
  local p, d = v.pos, v.fwd
  if reflet then p = vec3(p.x, 2 * sol - p.y, p.z); d = vec3(d.x, -d.y, d.z) end
  cam.transform.position:set(p); cam.transform.look:set(d); cam.transform.up:set(0, 1, 0)
  cam.fov = FOV; cam.ownShare = 1
end

local function photo(fichier, n)
  local fait, err = false, nil
  ac.makeScreenshot(fichier, { format = fichier:match('png$') and ac.ScreenshotFormat.PNG or ac.ScreenshotFormat.JPG, accumulation = true, iterations = n }, function(e) fait = true; err = e end)
  local t = clock()
  while not fait do
    if clock() - t > 20 then error('photo trop longue') end
    coroutine.yield()
  end
  if err then error('photo : ' .. tostring(err)) end
end

local function studio(car)
  ac.findNodes('trackRoot:yes'):findMeshes('?'):setVisible(false)
  if (job.studio or '') == '' then return end
  local n = ac.findNodes('trackRoot:yes'):createNode('F1E_Studio', true)
  n:loadKN5(job.studio)
  pcall(function() n:findMeshes('{ material:emitter }'):setVisible(false) end)
  if job.soleil ~= false then pcall(function() n:findMeshes('?'):setShadows(false) end) end -- sinon son plafond cache le soleil
  pcall(function()
    local m = n:findMeshes('?')
    m:setMaterialProperty('ksAmbient', 0); m:setMaterialProperty('ksDiffuse', 0)
    m:setMaterialProperty('ksSpecular', 0); m:setMaterialProperty('ksEmissive', vec3(0, 0, 0))
  end)
  return n
end

-- carrosserie pleine, sous le meme angle que la photo (une image par voiture), deux fois plus fine : elle donne aussi des bords lisses
local function plein(i, v, fichier)
  local e = ac.getSim()
  local f = e.windowWidth <= 2600 and 2 or 1
  local shot = ac.GeometryShot(noeud(i), vec2(e.windowWidth * f, e.windowHeight * f), 1, false)
  shot:setClearColor(rgbm(0, 0, 0, 0)); shot:setOpaqueAlphaFix(true)
  shot:update(v.pos, v.fwd, vec3(0, 1, 0), FOV)
  shot:save(fichier, ac.ImageFormat.PNG)
  images(2)
  shot:dispose()
end

local function livree(i, it, c, v, sol, aspect)
  local t = clock()
  pose = it.expo or expo
  fond = { centre = c.centre, fwd = v.fwd, rayon = c.rayon, sol = sol, gris = 0 }
  placer(v, sol, false); images(3)
  photo(it.dossier .. '\\n.png', job.n or 16) -- sans compression : les voitures sombres sont beaucoup eclaircies ensuite
  fond.gris = GRIS; images(3)
  photo(it.dossier .. '\\g.jpg', job.n or 16) -- autant d'images melangees que la premiere : bords identiques
  fond.gris = 0; fond.reflet = true
  placer(v, sol, true); images(3)
  photo(it.dossier .. '\\m.jpg', 8)
  local y0 = 1 -- roue la plus eloignee : le reflet commence la
  for w = 0, 3 do local _, y = ecran(c.car.wheels[w].contactPoint, v, aspect); if y then y0 = math.min(y0, y) end end
  io.save(it.dossier .. '/photo.json', JSON.stringify({ ok = true, sol = y0, dist = c.dist, expo = pose, mesure = c.mesure, lumiere = M.lumiere, ms = math.floor((clock() - t) * 1000) }))
  M.faites = (M.faites or 0) + 1
  etat('photos')
end

local function seance()
  t0 = clock()
  ac.setAppsHidden(true)
  local pourquoi
  cam, pourquoi = ac.grabCamera('AC Paddock : photos')
  if not cam then error('camera indisponible : ' .. tostring(pourquoi)) end
  expo = tonumber(job.expo) or 31 -- fixe : la meme lumiere d'une seance a l'autre
  pose = expo
  cam.exposure = pose
  pcall(function()
    local l, d = ac.getSim().lightDirection, ac.getCar(1).look
    M.lumiere = { lx = l.x, ly = l.y, lz = l.z, vx = d.x, vz = d.z, origine = cam.exposureOriginal }
  end)
  local n = ac.getSim().carsCount
  -- memes pneus pour toutes : le jeu en donne au hasard a chaque voiture
  for i = 1, n - 1 do gomme(i, 0) end
  local decor = studio(ac.getCar(0))
  attendre(job.pneus or 2) -- le jeu charge les inscriptions des pneus en arriere-plan, et seulement tant que la voiture est visible : flancs lisses sinon
  local ecr = ac.getSim()
  local aspect = ecr.windowWidth / math.max(1, ecr.windowHeight)
  for k, vo in ipairs(job.voitures) do
    local i = k -- la voiture 0 est celle du joueur, jamais photographiee
    local car = i < n and ac.getCar(i) or nil
    if car and ac.getCarID(i) == vo.car then
      local ok, err = pcall(function()
        for j = 0, n - 1 do noeud(j):setVisible(j == i) end
        local sol = solDe(car)
        if decor then decor:setPosition(vec3(car.position.x, sol, car.position.z)) end
        local c, v
        for q, it in ipairs(vo.livrees) do
          if not c then placer(vue({ car = car, centre = car.position:clone(), dist = 9, dx = 0, dy = 0 }), sol, false); images(2) end
          -- meme la premiere livree est posee : une voiture restee cachee depuis le chargement a encore les jantes et les pneus d'usine du modele.
          -- on repart des textures d'origine, sinon une livree sans casque ou gants garde ceux de la precedente
          -- (sans toucher aux pneus : une remise a zero complete les deforme sur les voitures a pneus CSP)
          pcall(function() ac.findMeshes('{ carRoot:' .. i .. ' & ^insideWheel:yes }'):resetSkin() end)
          noeud(i):applySkin(ac.getFolder(ac.FolderID.ContentCars) .. '/' .. vo.car .. '/skins/' .. it.skin)
          -- la livree remet les pneus d'usine : un aller-retour de gomme rappelle ceux de la voiture (Pirelli...)
          gomme(i, 1); images(4); gomme(i, 0)
          if not c then
            attendre(k == 1 and 1.5 or job.approche or 0.8) -- modele le plus detaille, reflets et pilote en place
            c = cadrer(i, car, aspect)
            c.rayon = math.max(car.aabbSize.z, 2.5) * 0.5
            v = vue(c)
            plein(i, v, it.dossier .. '\\plein.png')
            c.plein = it.dossier .. '\\plein.png'
          end
          placer(v, sol, false)
          attendre(it.attente or job.attente or (q > 1 and 0.6 or 0.3))
          livree(i, it, c, v, sol, aspect)
          fond = nil
        end
      end)
      if not ok then erreur = tostring(err); ac.log('AC Paddock, photos : ' .. vo.car .. ' : ' .. erreur); etat('photos', erreur) end
    else
      ac.log('AC Paddock, photos : voiture absente de la grille : ' .. vo.car)
    end
  end
end

local function terminer(err)
  fini, fond = true, nil
  etat(err and 'erreur' or 'fini', err or erreur)
  pcall(function() ac.setAppsHidden(false) end)
  if cam then pcall(function() cam:dispose() end) end
  setTimeout(function() ac.shutdownAssettoCorsa() end, 0.3)
end

local depuis = 0
function M.update(dt)
  if fini then return end
  -- les autres voitures restent a l'arret sur la grille
  if physics and physics.allowed and physics.allowed() then
    for i = 1, ac.getSim().carsCount - 1 do pcall(physics.setAIThrottleLimit, i, 0) end
  end
  depuis = depuis + dt
  if depuis < (job.delai or 3) or not ac.getCar(0) then return end
  if cam and pose then cam.exposure = pose end
  co = co or coroutine.create(seance)
  local ok, err = coroutine.resume(co)
  if not ok then ac.log('AC Paddock, photos : ' .. tostring(err)); return terminer(tostring(err)) end
  if coroutine.status(co) == 'dead' then terminer() end
end

return M
