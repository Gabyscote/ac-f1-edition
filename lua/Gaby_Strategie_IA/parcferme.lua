-- Parc ferme : apres les qualifications, les reglages sont bloques pour la course (comme en F1),
-- sauf si la meteo change franchement (piste seche -> mouillee ou l'inverse).
-- Gabriel Roger & Claude, 2026
local PF = { enabled = false, key = '', radio = nil }
local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local DIR = APP_DIR .. '/data'
local snap, wetQ, sessType, t, lastMsg, freed = nil, nil, nil, 0, -99, false

local function file() return DIR .. '/parcferme_' .. (PF.key ~= '' and PF.key or 'x') .. '.ini' end
-- libres en parc ferme : essence, pneus (gomme et pressions)
local function free(n) n = tostring(n):upper(); return n:find('FUEL', 1, true) or n:find('COMPOUND', 1, true) or n:find('PRESSURE', 1, true) end
local function spinners()
  local ok, list = pcall(ac.getSetupSpinners)
  local out = {}
  -- l'essence reste libre en parc ferme (en F1 on peut ajuster le carburant)
  if ok and list then for _, s in ipairs(list) do if s and s.name and not s.readOnly and not free(s.name) then out[#out + 1] = s end end end
  return out
end
local function say(txt)
  if PF.radio and PF.radio.tell then pcall(PF.radio.tell, 2, txt) else pcall(ac.setMessage, 'Parc fermé', txt) end
end
local lastSaved = nil
local function save()
  if not snap then return end
  local l = { 'WET=' .. string.format('%.1f', wetQ or 0) }
  for k, v in pairs(snap) do l[#l + 1] = k .. '=' .. tostring(v) end
  table.sort(l)
  local txt = table.concat(l, '\n')
  if txt == lastSaved then return end
  lastSaved = txt
  pcall(io.save, file(), txt)
end
local function load()
  local f = io.open(file(), 'r')
  if not f then return nil end
  local s, w = {}, 0
  for line in f:lines() do
    local k, v = line:match('^([^=]+)=(.*)$')
    if k == 'WET' then w = tonumber(v) or 0 elseif k then s[k] = tonumber(v) end
  end
  f:close()
  return s, w
end

-- ce reglage est-il bloque en ce moment ? (menu garage.lua)
function PF.locked(n) return PF.enabled and snap ~= nil and not freed and sessType == ac.SessionType.Race and snap[n] ~= nil end

function PF.reset()
  sessType, t, freed = nil, 0, false
end

function PF.update(dt)
  if not PF.enabled then return end
  local sim = ac.getSim()
  local ok, ses = pcall(ac.getSession, sim.currentSessionIndex)
  local ty = ok and ses and ses.type
  t = t + dt
  if t < 0.5 then return end
  t = 0
  local wet = sim.rainWetness or 0
  if ty == ac.SessionType.Qualify then
    -- on note les reglages utilises en qualifs
    local cur = {}
    for _, s in ipairs(spinners()) do cur[s.name] = s.value end
    if next(cur) then snap = cur; wetQ = wet; sessType = ty; save() end
  elseif ty == ac.SessionType.Race then
    if sessType ~= ty then
      sessType = ty
      if not snap then snap, wetQ = load() end
      if snap then say('Parc fermé : tes réglages de qualifs sont gardés pour la course.') end
    end
    if not snap or freed then return end
    if math.abs(wet - (wetQ or 0)) > 0.25 then
      freed = true
      say('La météo a changé : la FIA lève le parc fermé, tu peux modifier tes réglages.')
      return
    end
    local changed = false
    for _, s in ipairs(spinners()) do
      local v = snap[s.name]
      if v ~= nil and v ~= s.value then
        if pcall(ac.setSetupSpinnerValue, s.name, v) then changed = true end
      end
    end
    if changed and os.clock() - lastMsg > 8 then
      lastMsg = os.clock()
      say('Parc fermé : on ne touche pas aux réglages entre les qualifs et la course. Réglages de qualifs remis.')
    end
  end
end

return PF
