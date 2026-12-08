-- Pilote distant (EXPERIMENTAL) : la voiture d'un ami est recopiee en direct dans ta course contre les IA.
-- Le launcher (AC F1 Edition) fait passer les positions entre les deux PC :
--   f1e_mp_out.json  <- ecrit par cette appli (ta voiture)       -> le launcher l'envoie a ton ami
--   f1e_mp_in.json   -> ecrit par le launcher (la voiture de l'ami) <- lu par cette appli
-- Dans ta course, la voiture d'une IA (la place de ton ami) est pilotee a distance : position + vitesse recopiees.
local R = {}

local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local OUT = APP_DIR .. '/f1e_mp_out.json'
local INF = APP_DIR .. '/f1e_mp_in.json'

R.idx = -1            -- index de la voiture IA remplacee par l'ami (-1 = desactive)
R.active = false      -- true quand l'ami est vu en direct
R.status = 'off'

local clock, tOut, tIn, seq = 0, 0, 0, 0
local lastSeq = -1
local lastRecv = -1e9
local st = nil        -- derniere position recue { p, v, l }
local cur = nil       -- position affichee (lissee)

function R.configure(cfg)
  local i = cfg and tonumber(cfg.MPGHOST) or -1
  if i == nil then i = -1 end
  if i ~= R.idx then
    R.release()
    R.idx = i
    lastSeq = -1; lastRecv = -1e9; st = nil; cur = nil
  end
  R.status = R.idx > 0 and 'attente' or 'off'
end

function R.enabled() return R.idx > 0 end

function R.release()
  if R.active and R.idx > 0 then pcall(physics.setAIThrottleLimit, R.idx, 1) end
  R.active = false
end

local function sendMine(sim)
  local c = ac.getCar(0)
  if not c then return end
  local p, l, v = c.position, c.look, c.velocity
  seq = seq + 1
  local s = string.format('%d,%.2f,%.2f,%.2f,%.3f,%.3f,%.3f,%.2f,%.2f,%.2f,%.5f,%d', seq, p.x, p.y, p.z, l.x, l.y, l.z, v.x, v.y, v.z, c.splinePosition or 0, c.lapCount or 0)
  pcall(io.save, OUT, s)
end

local function readTheirs()
  local ok, t = pcall(io.load, INF, '')
  if not ok or type(t) ~= 'string' or t == '' then return end
  local n = {}
  for w in string.gmatch(t, '[^,]+') do n[#n + 1] = tonumber(w) end
  if #n < 11 then return end
  if n[1] == lastSeq then return end
  lastSeq = n[1]
  lastRecv = clock
  st = { p = vec3(n[2], n[3], n[4]), l = vec3(n[5], n[6], n[7]), v = vec3(n[8], n[9], n[10]) }
end

function R.update(dt)
  if R.idx <= 0 then return end
  local sim = ac.getSim()
  if not sim or R.idx >= sim.carsCount then return end
  if not (physics and physics.allowed and physics.allowed()) then R.status = 'physique bloquee'; return end
  clock = clock + dt
  tOut = tOut + dt
  if tOut >= 0.04 then tOut = 0; sendMine(sim) end
  tIn = tIn + dt
  if tIn >= 0.025 then tIn = 0; readTheirs() end
  local age = clock - lastRecv
  if not st or age > 2.0 then
    if R.active then R.release() end
    R.status = st and 'perdu' or 'attente'
    return
  end
  if not R.active then
    R.active = true
    pcall(physics.setAIThrottleLimit, R.idx, 0)
  end
  R.status = 'en direct'
  local a = math.min(age, 0.5)
  local target = st.p + st.v * a
  if not cur or cur:distance(target) > 12 then cur = target
  else cur = cur + (target - cur) * math.min(1, dt * 14) end
  local look = st.l
  if look:length() < 0.1 then look = vec3(0, 0, 1) end
  pcall(physics.setCarPosition, R.idx, cur, look:normalize())
  if physics.setCarVelocity then pcall(physics.setCarVelocity, R.idx, st.v) end
end

return R
