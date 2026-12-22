-- Cameras AC Paddock : camera TV Pod placee selon la voiture, active seulement sur la vue capot d'AC.
-- Copie adaptee de « Cameras Auto » (projet Perfect Assetto corsa). Ne fait rien hors d'une course lancee par AC Paddock.
-- La hauteur du toit ou de la prise d'air est mesuree sur le modele 3D : rien n'est modifie dans les voitures.
local sim = ac.getSim()

-- ownShare reste sous 1 : a 1, CSP passerait en camera libre et changerait le son et la pluie.
local SHARE = 0.9999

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
  if not p or not c or c.TV ~= '1' or not p.STAMP or c.STAMP ~= p.STAMP then return nil end
  if (sim.isOnlineRace == true) ~= (p.ONLINE == '1') or math.abs(os.time() - (tonumber(p.STAMP) or 0)) > 12 * 3600 then return nil end
  local function same(a, b) return a == nil or a == '' or a:lower() == tostring(b):lower() end
  return same(p.TRACK, ac.getTrackID()) and same(p.CAR, ac.getCarID(0)) and c or nil
end
local lu, PARTIE = pcall(lirePartie)
if not lu then ac.log('Cameras AC Paddock : ' .. tostring(PARTIE)) PARTIE = nil end

local PRESETS = {
  formule = { nom = 'Formule', x = 0.10, haut = 0.07, pitch = -15, fov = 54, gyro = 0.5 },
  proto   = { nom = 'Endurance', x = 0, haut = 0.13, pitch = -9, fov = 56, gyro = 0.25 },
  gt      = { nom = 'GT / tourisme', x = 0, haut = 0.13, pitch = -9, fov = 54, gyro = 0.25 },
  route   = { nom = 'Route', x = 0, haut = 0.12, pitch = -8, fov = 56, gyro = 0.2 },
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
        best = { pos = p:clone(), pitch = math.deg(math.asin(math.clamp(f.y, -1, 1))), yaw = math.deg(math.atan2(f.x, f.z)), fov = c.fov }
      end
    end
  end
  return best
end

local function place(index, car)
  local class = classOf(index, car)
  local P, e = PRESETS[class], car.driverEyesPosition
  local out = { class = class, preset = P, pitch = P.pitch, yaw = 0, fov = P.fov, gyro = P.gyro }
  local root = ac.findNodes('carRoot:' .. index)
  if class == 'formule' then
    local own = authorTcam(index, car)
    if own then
      out.pos, out.pitch, out.yaw, out.fov, out.source = own.pos, own.pitch, own.yaw, own.fov, 'T-cam de la voiture'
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

local cfg = ac.storage({ actif = true, vibration = 0.3 }, 'general:')
local cam, retry, time, seen = nil, 0, 0, 0

local function release()
  if cam then cam:dispose() cam = nil end
end

local function wanted()
  return PARTIE and cfg.actif and not sim.isInMainMenu and sim.focusedCar >= 0
    and sim.cameraMode == ac.CameraMode.Drivable and sim.driveableCameraMode == ac.DrivableCamera.Bonnet
end

function script.update(dt)
  retry = retry - dt
  if not wanted() then seen = 0 return release() end
  seen = seen + 1
  if seen < 3 then return end -- laisse AC finir son propre changement de camera
  local car = ac.getCar(sim.focusedCar)
  local c, s = infoFor(sim.focusedCar)
  if not car or c.failed then return release() end
  if not cam then
    if retry > 0 then return end
    cam = ac.grabCamera('Cameras AC Paddock : TV Pod')
    if not cam then retry = 1 return end
  end
  if not sim.isPaused then time = time + dt end
  local T = car.bodyTransform
  local pitch, yaw = math.rad(c.pitch + s.pitch), math.rad(c.yaw)
  local v = cfg.vibration * math.min(car.speedMs / 80, 1) * 0.0008
  pitch = pitch + v * (math.sin(time * 71) + math.sin(time * 113 + 1.3)) * 0.5
  yaw = yaw + v * math.sin(time * 89 + 0.7) * 0.5
  local look = T:transformVector(vec3(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
  local up = math.lerp(car.up, vec3(0, 1, 0), car.up.y > 0.7 and c.gyro or 0)
  cam.transform.position:set(T:transformPoint(vec3(c.pos.x + s.x, c.pos.y + s.y, c.pos.z + s.z)))
  cam.transform.look:set(look)
  cam.transform.up:set(up:normalize())
  cam.fov = c.fov + s.fov
  cam.exposure = cam.exposureOriginal
  cam.dofFactor = 0
  cam.ownShare = SHARE
end

ac.onRelease(release)

function windowMain(dt)
  if not PARTIE then return ui.text('En veille : TV Pod non demandee pour cette course.') end
  if ui.checkbox('Activer la camera TV Pod', cfg.actif) then cfg.actif = not cfg.actif end
  if sim.focusedCar < 0 then return end
  local c, s = infoFor(sim.focusedCar)
  if c.failed then return ui.text('Voiture non reconnue, vue d\'origine gardee.') end
  ui.text('Type : ' .. c.preset.nom)
  ui.text('Position : ' .. c.source)
  ui.setNextItemWidth(300) s.y = ui.slider('##y', s.y * 100, -30, 30, 'Hauteur : %.0f cm') / 100
  ui.setNextItemWidth(300) s.z = ui.slider('##z', s.z * 100, -80, 80, 'Avancer : %.0f cm') / 100
  ui.setNextItemWidth(300) s.x = ui.slider('##x', s.x * 100, -40, 40, 'Cote : %.0f cm') / 100
  ui.setNextItemWidth(300) s.pitch = ui.slider('##p', s.pitch, -15, 15, 'Inclinaison : %.1f')
  ui.setNextItemWidth(300) s.fov = ui.slider('##f', s.fov, -20, 20, 'Champ de vision : %.0f')
  ui.setNextItemWidth(300) cfg.vibration = ui.slider('##v', cfg.vibration * 100, 0, 200, 'Vibrations : %.0f%%') / 100
  if ui.button('Remettre cette voiture par defaut') then s.x, s.y, s.z, s.pitch, s.fov = 0, 0, 0, 0, 0 end
end
