-- Vue de poursuite : distance et hauteur calculees sur la taille reelle de la voiture.
-- cameraIndex : 1 = proche, 2 = eloignee.
local EXTRA = { 2.6, 4.2 }
local RISE = { 0.55, 0.95 }
local BASE_FOV = { 50, 48 }
local len, height, mesuree = 4.5, 1.2, nil -- mesures dans update : « car » n'existe pas encore au chargement, et change en replay

local dir, slowSpeed, accel, glance = nil, 0, 0, 0

-- 0.5 : gauche, -0.5 : droite, 1 ou -1 : derriere (meme calcul que la camera « base » de CSP ; ac.getDesiredLookDirection plante en regardant derriere)
local function regard()
  local j = ac.getJoystickLook()
  return (ac.looksLeft() and ac.looksRight() or ac.looksBehind()) and (glance < 0 and -1 or 1)
    or ac.looksLeft() and 0.5 or ac.looksRight() and -0.5 or j and j.x or 0
end

function script.update(dt, cameraIndex)
  local i = cameraIndex == 2 and 2 or 1
  if mesuree ~= car.index then
    len, height, dir, mesuree = math.clamp(car.aabbSize.z, 3, 7), math.clamp(car.aabbSize.y, 0.8, 2.2), nil, car.index
  end
  local flat = vec3(car.look.x, 0, car.look.z):normalize()
  -- la camera suit la trajectoire autant que le nez : les glisses se voient
  if car.speedMs > 4 and car.localVelocity.z > 0 then
    local v = vec3(car.velocity.x, 0, car.velocity.z):normalize()
    flat = math.lerp(flat, v, 0.45 * math.saturateN((car.speedMs - 4) / 10)):normalize()
  end
  if not dir or math.dot(dir, flat) < -0.5 then dir = flat:clone() end
  dir = math.applyLag(dir, flat, 0.88, dt):normalize()
  slowSpeed = math.applyLag(slowSpeed, car.speedMs, 0.95, dt)
  accel = math.applyLag(accel, math.clamp(car.acceleration.z, -4, 2), 0.95, dt)
  glance = math.applyLag(glance, regard(), 0.9, dt)

  local a = glance * math.pi
  local sin, cos = math.sin(a), math.cos(a)
  local d = vec3(dir.x * cos + dir.z * sin, 0, dir.z * cos - dir.x * sin)

  local center = car.bodyTransform:transformPoint(vec3(car.aabbCenter.x, 0, car.aabbCenter.z))
  local dist = len / 2 + EXTRA[i] + accel * 0.08
  local pos = center - d * dist + vec3(0, height + RISE[i], 0)
  local target = center + d * 4 + vec3(0, height * 0.55, 0)

  ac.Camera.position = pos
  ac.Camera.direction = (target - pos):normalize()
  ac.Camera.up = (car.up * 0.15 + vec3(0, 1, 0)):normalize()
  ac.Camera.fov = BASE_FOV[i] + 8 * math.saturateN(slowSpeed / 85)
end
