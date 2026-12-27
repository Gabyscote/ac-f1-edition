-- Cameras AC Paddock : camera TV Pod placee selon la voiture, active seulement sur la vue capot d'AC, et contour de visiere en vue interieure.
-- Copie adaptee de « Cameras Auto » (projet Perfect Assetto corsa). Ne fait rien hors d'une course lancee par AC Paddock.
-- La hauteur du toit ou de la prise d'air est mesuree sur le modele 3D : rien n'est modifie dans les voitures.
local sim = ac.getSim()

-- Pas de ac.grabCamera : pendant la prise, CSP peut annoncer une autre vue que la vue capot, et l'appli prenait et rendait
-- la camera en boucle (vues et son saccades). A la place : une camera embarquee du jeu (F6), deplacee en memoire le temps de la vue.

local function lireIni(rel)
  local f = io.open(ac.getFolder(ac.FolderID.ACAppsLua) .. rel, 'r')
  if not f then return nil end
  local c = {}
  for l in f:lines() do local k, v = l:match('^(%u+)=([^\r]*)') if k then c[k] = v end end
  f:close()
  return c
end

-- Reglage ecrit par le launcher au lancement (partie.ini), valable seulement avec la partie en cours (f1e_partie.ini, efface a la fermeture du jeu).
-- nil : course lancee ailleurs (Content Manager...), l'appli reste en veille.
local function lirePartie()
  local p, c = lireIni('/Gaby_Strategie_IA/f1e_partie.ini'), lireIni('/AC_Paddock_Cameras/partie.ini')
  if not p or not c or not p.STAMP or c.STAMP ~= p.STAMP then return nil end
  if (sim.isOnlineRace == true) ~= (p.ONLINE == '1') or math.abs(os.time() - (tonumber(p.STAMP) or 0)) > 12 * 3600 then return nil end
  local function same(a, b) return a == nil or a == '' or a:lower() == tostring(b):lower() end
  return same(p.TRACK, ac.getTrackID()) and same(p.CAR, ac.getCarID(0)) and c or nil
end
local lu, PARTIE = pcall(lirePartie)
if not lu then ac.log('Cameras AC Paddock : ' .. tostring(PARTIE)) PARTIE = nil end

local PRESETS = {
  formule = { nom = 'Formule', x = 0.10, haut = 0.07, pitch = -15, fov = 54 },
  proto   = { nom = 'Endurance', x = 0, haut = 0.13, pitch = -9, fov = 56 },
  gt      = { nom = 'GT / tourisme', x = 0, haut = 0.13, pitch = -9, fov = 54 },
  route   = { nom = 'Route', x = 0, haut = 0.12, pitch = -8, fov = 56 },
}

local TAGS = {
  { 'formule', { 'singleseater', 'open wheeler', 'openwheeler', 'formula', 'f1' } },
  { 'proto', { 'lmh', 'lmdh', 'lmp', 'lmp1', 'lmp2', 'lmp3', 'lmgt', 'prototype', 'prototype c', 'proto c' } },
}

-- champ absent de cette version de CSP : nil au lieu d'une erreur
local function champ(car, k)
  local ok, v = pcall(function() return car[k] end)
  return ok and v or nil
end

local function classOf(index, car)
  -- voiture du joueur : le launcher connait sa categorie, plus sure que les etiquettes des mods
  if index == 0 and PARTIE and PRESETS[PARTIE.TYPE] then return PARTIE.TYPE end
  local id = (ac.getCarID(index) or ''):lower()
  local tags = {}
  for _, t in ipairs(ac.getCarTags(index) or {}) do tags[t:lower():gsub('^#', '')] = true end
  if champ(car, 'isOpenWheeler') or id:match('^f1') or id:match('^cim_') or id:match('^forbys_') or id:match('^gp_20') or id:match('formula') then
    return 'formule'
  end
  for _, g in ipairs(TAGS) do
    for _, t in ipairs(g[2]) do if tags[t] then return g[1] end end
  end
  return champ(car, 'isRacingCar') and 'gt' or 'route'
end

-- Hauteur du point le plus haut de la carrosserie a cette position (repere voiture), ou nil.
local function topAt(root, car, x, z)
  local T, start = car.bodyTransform, 3
  local d = root:raycast(render.createRay(T:transformPoint(vec3(x, start, z)), T:transformVector(vec3(0, -1, 0)), 3))
  if d and d > 0 then return start - d end
end

-- Camera T-cam fournie par l'auteur de la voiture (cameras F6), si elle existe.
local function authorTcam(index, car)
  if index ~= 0 then return nil end
  local e, best = car.driverEyesPosition, nil
  for i = 0, (car.carCamerasCount or 0) - 1 do
    local c = ac.accessCarCamera(i)
    if c then
      local p, f = c.transform.position, -c.transform.look
      if f.z > 0.9 and math.abs(p.x) < 0.3 and p.y > e.y + 0.15 and p.y < e.y + 0.6
        and p.z > e.z - 0.9 and p.z < e.z + 0.2 and c.fov >= 35 and c.fov <= 75
        and (not best or p.y > best.pos.y) then
        best = { cam = i, pos = p:clone(), pitch = math.deg(math.asin(math.clamp(f.y, -1, 1))), yaw = math.deg(math.atan2(f.x, f.z)), fov = c.fov }
      end
    end
  end
  return best
end

local function place(index, car)
  local class = classOf(index, car)
  local P, e = PRESETS[class], car.driverEyesPosition
  local out = { class = class, preset = P, pitch = P.pitch, yaw = 0, fov = P.fov, cam = 0 }
  local root = ac.findNodes('carRoot:' .. index)
  if class == 'formule' then
    local own = authorTcam(index, car)
    if own then
      out.cam, out.pos, out.pitch, out.yaw, out.fov, out.source = own.cam, own.pos, own.pitch, own.yaw, own.fov, 'T-cam de la voiture'
      return out
    end
    local y, z = -1, e.z - 0.4
    for i = 0, 17 do
      local zi = e.z - 0.25 - i * 0.05
      local h = topAt(root, car, 0, zi)
      if h and h > y then y, z = h, zi end
    end
    y = math.clamp(y, e.y + 0.12, e.y + 0.45)
    out.pos = vec3(P.x, y + P.haut, z + 0.08)
  else
    local roof, z, heights = -1, e.z + 0.2, {}
    for i = 0, 22 do
      local zi = e.z - 0.3 + i * 0.05
      local h = topAt(root, car, 0, zi)
      heights[#heights + 1] = { zi, h or -1 }
      if h and h > roof then roof = h end
    end
    for _, h in ipairs(heights) do if h[2] > roof - 0.05 then z = h[1] end end
    roof = math.clamp(roof, e.y + 0.1, e.y + 0.6)
    out.pos = vec3(P.x, roof + P.haut, z)
  end
  out.source = 'mesuree sur la voiture'
  return out
end

local cache, stores = {}, {}
local function infoFor(index)
  local id = ac.getCarID(index)
  local c = cache[index]
  if not c or c.id ~= id then
    local ok, r = pcall(place, index, ac.getCar(index))
    if not ok then
      ac.log('Cameras AC Paddock : ' .. tostring(r))
      r = { failed = true }
    end
    r.id, c = id, r
    cache[index] = c
  end
  stores[id] = stores[id] or ac.storage({ x = 0, y = 0, z = 0, pitch = 0, fov = 0 }, id .. ':')
  return c, stores[id]
end

local cfg = ac.storage({ actif = true, visiere = true, taille = 0, force = 1 }, 'general:')
-- tenue : la camera du jeu deplacee, avec ses valeurs d'origine ; attendue tant que le jeu n'a pas confirme la vue
local tenue, seen, temps, entrees, bloque = nil, 0, 0, {}, nil

local function release()
  if not tenue then return end
  local c, o = tenue.cam, tenue.origine
  c.transform.position:set(o.position) c.transform.look:set(o.look) c.transform.up:set(o.up) c.transform.side:set(o.side)
  c.fov, c.externalSound = o.fov, o.son
  tenue = nil
end

local function arreter(raison)
  bloque = raison
  ac.log('Cameras AC Paddock : ' .. raison)
  release()
end

local function surCapot()
  return sim.cameraMode == ac.CameraMode.Drivable and sim.driveableCameraMode == ac.DrivableCamera.Bonnet
end

local function regler(c, s)
  local t, o = tenue.cam.transform, tenue.origine
  local pitch, yaw = math.rad(c.pitch + s.pitch), math.rad(c.yaw)
  local av = vec3(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))
  local droite = vec3(av.z, 0, -av.x):normalize() -- horizontale
  local haut = vec3(av.y * droite.z - av.z * droite.y, av.z * droite.x - av.x * droite.z, av.x * droite.y - av.y * droite.x):normalize()
  t.position:set(vec3(c.pos.x + s.x, c.pos.y + s.y, c.pos.z + s.z))
  t.look:set(av * -1) -- le jeu range cette direction a l'envers
  t.up:set(haut)
  t.side:set(droite * (math.dot(o.side, vec3(-o.look.z, 0, o.look.x)) < 0 and -1 or 1)) -- meme cote que la camera d'origine
  tenue.cam.fov = c.fov + s.fov
  tenue.cam.externalSound = false -- son embarque
end

-- le reglage du jeu ne porte que sur la voiture du joueur
local function permis()
  return PARTIE and PARTIE.TV == '1' and cfg.actif and not bloque and not sim.isInMainMenu and sim.focusedCar == 0
end

local function entrer(c, s)
  local cam = (ac.getCar(0).carCamerasCount or 0) > c.cam and ac.accessCarCamera(c.cam)
  if not cam then return arreter('cette voiture n\'a pas de camera embarquee, vue capot gardee') end
  -- garde-fou : jamais de va-et-vient entre deux vues
  while entrees[1] and temps - entrees[1] > 5 do table.remove(entrees, 1) end
  entrees[#entrees + 1] = temps
  if #entrees > 5 then return arreter('trop de changements de vue, TV Pod coupee pour cette course') end
  local t = cam.transform
  tenue = { cam = cam, index = c.cam, attente = 0, origine = { position = t.position:clone(), look = t.look:clone(), up = t.up:clone(), side = t.side:clone(), fov = cam.fov, son = cam.externalSound } }
  regler(c, s)
  ac.setCurrentCarCamera(c.cam)
  ac.setCurrentCamera(ac.CameraMode.Car)
end

function script.update(dt)
  temps = temps + dt
  -- scene de fin de course (Gaby_Strategie_IA/arrivee.lua) : elle tient la camera, puis la vue d'avant revient telle quelle
  if tonumber(ac.load('gabyStrat.scene') or 0) == 1 then return end
  if tenue then
    local la = sim.cameraMode == ac.CameraMode.Car and sim.carCameraIndex == tenue.index
    if not permis() then
      release()
      if la and not sim.isInMainMenu then ac.setCurrentCamera(ac.CameraMode.Drivable) end
      return
    end
    if la then
      tenue.attente = nil
      return regler(infoFor(0))
    end
    if tenue.attente then
      tenue.attente = tenue.attente + 1
      if tenue.attente > 30 then arreter('le jeu a refuse la vue TV Pod') end
      return
    end
    -- le joueur a change de vue ; si le jeu le ramene sur la vue capot, passer a la suivante au lieu de l'enfermer
    release()
    seen = 0
    if surCapot() then ac.setCurrentDrivableCamera(ac.DrivableCamera.Bumper) end
    return
  end
  if not permis() or not surCapot() then seen = 0 return end
  seen = seen + 1
  if seen < 3 then return end -- laisse AC finir son propre changement de camera
  seen = 0
  local c, s = infoFor(0)
  if c.failed then return arreter('voiture non reconnue, vue capot gardee') end
  entrer(c, s)
end

ac.onRelease(release)

-- Contour de visiere : une image dessinee avant toute l'interface, donc sous les applis et les textes du jeu.
-- Elle depasse de l'ecran (MARGE, voir visiere.py) pour bouger un peu avec les G, comme une tete dans son casque.
local MARGE, tete = 0.06, { x = 0, y = 0 }
local function visiere()
  if not PARTIE or PARTIE.CASQUE ~= '1' or not cfg.visiere or sim.isInMainMenu or sim.isVRMode
    or sim.focusedCar ~= 0 or sim.cameraMode ~= ac.CameraMode.Cockpit then return end
  local e, g = ui.windowSize(), ac.getCar(0).acceleration
  if not sim.isPaused then
    local vers = math.min(ui.deltaTime() * 6, 1)
    tete.x = tete.x + (math.clamp(g.x / 5, -1, 1) - tete.x) * vers
    tete.y = tete.y + (math.clamp(g.z / 5, -1, 1) - tete.y) * vers
  end
  local mx, my = e.x * (MARGE - cfg.taille) / 2, e.y * (MARGE - cfg.taille) / 2
  local dx, dy = tete.x * e.x * 0.008, tete.y * e.y * 0.010
  ui.drawImage('visiere.png', vec2(dx - mx, dy - my), vec2(e.x + dx + mx, e.y + dy + my), rgbm(1, 1, 1, cfg.force))
end
ui.onExclusiveHUD(function(mode)
  if mode == 'game' or mode == 'replay' or mode == 'pause' then visiere() end
end, true)

function windowMain(dt)
  if not PARTIE then return ui.text('En veille : cameras non demandees pour cette course.') end
  if PARTIE.CASQUE == '1' then
    if ui.checkbox('Contour de visiere (vue interieure)', cfg.visiere) then cfg.visiere = not cfg.visiere end
    ui.setNextItemWidth(300) cfg.taille = -ui.slider('##t', -cfg.taille * 100, 0, 20, 'Ouverture : +%.0f%%') / 100
    ui.setNextItemWidth(300) cfg.force = ui.slider('##o', cfg.force * 100, 30, 100, 'Force : %.0f%%') / 100
  end
  if PARTIE.TV ~= '1' then return end
  if ui.checkbox('Activer la camera TV Pod', cfg.actif) then cfg.actif = not cfg.actif end
  if bloque then return ui.text('TV Pod arretee : ' .. bloque .. '.') end
  if sim.focusedCar ~= 0 then return end
  local c, s = infoFor(0)
  if c.failed then return ui.text('Voiture non reconnue, vue d\'origine gardee.') end
  ui.text('Type : ' .. c.preset.nom)
  ui.text('Position : ' .. c.source)
  ui.setNextItemWidth(300) s.y = ui.slider('##y', s.y * 100, -30, 30, 'Hauteur : %.0f cm') / 100
  ui.setNextItemWidth(300) s.z = ui.slider('##z', s.z * 100, -80, 80, 'Avancer : %.0f cm') / 100
  ui.setNextItemWidth(300) s.x = ui.slider('##x', s.x * 100, -40, 40, 'Cote : %.0f cm') / 100
  ui.setNextItemWidth(300) s.pitch = ui.slider('##p', s.pitch, -15, 15, 'Inclinaison : %.1f')
  ui.setNextItemWidth(300) s.fov = ui.slider('##f', s.fov, -20, 20, 'Champ de vision : %.0f')
  if ui.button('Remettre cette voiture par defaut') then s.x, s.y, s.z, s.pitch, s.fov = 0, 0, 0, 0, 0 end
end
