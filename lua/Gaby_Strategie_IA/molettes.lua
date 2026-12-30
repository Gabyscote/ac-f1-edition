-- « Bouton maintenu + molette » (page Touches du launcher) : une seule des deux fonctions doit partir.
-- Les fonctions d'origine d'Assetto Corsa (TC, ABS, repartition, frein moteur, energie, phares) ne regardent pas BUTTON_MODIFICATOR : elles partent
-- avec la molette, bouton tenu ou non. Ici, des qu'une molette partagee tourne, celles qui ne devaient pas bouger reprennent leur valeur d'avant.
-- Les fonctions de CSP et de nos applis (__EXT_..., gaby.f1e/...) sont filtrees par CSP ; ce qui part vraiment est note dans custom_shaders_patch.log.
-- Gabyscote & Claude, 2026
local M = {}
local C = { hold = 0.2, lag = 4, tries = 6, logs = 40 } -- s de garde apres l'appui ; images avant qu'une valeur compte comme stable ; essais ; lignes de journal

local function set(...) local n = { ... } return function(v) for _, k in ipairs(n) do if ac[k] then pcall(ac[k], v) return end end end end
local VALUES = {
  BALANCE = { 'brakeBias', set('setBrakeBias') }, TC = { 'tractionControlMode', set('setTractionControl', 'setTC') }, ABS = { 'absMode', set('setABS') },
  ENGINE_BRAKE = { 'currentEngineBrakeSetting', set('setEngineBrakeSetting') }, MGUK_DELIVERY = { 'mgukDelivery', set('setMGUKDelivery') },
  MGUK_RECOVERY = { 'mgukRecovery', set('setMGUKRecovery') }, MGUH_MODE = { 'mguhChargingBatteries', set('setMGUHCharging') }, ACTION_HEADLIGHTS = { 'headlightsActive', set('setHeadlights') },
}
local ORIGINAL = { MGUH_MODE = 'MGUH_MODE', ACTION_HEADLIGHTS = 'ACTION_HEADLIGHTS', BALANCEDN = 'BALANCE', BALANCEUP = 'BALANCE', TCDN = 'TC', TCUP = 'TC', ABSDN = 'ABS', ABSUP = 'ABS' }
for _, k in ipairs({ 'ENGINE_BRAKE', 'MGUK_DELIVERY', 'MGUK_RECOVERY' }) do ORIGINAL[k .. '_DN'], ORIGINAL[k .. '_UP'] = k, k end

local knobs = nil -- { { j, b, mods = { bouton = true }, uses = { { val, mod } }, others = { { name, mod, btn } } } } ; false : aucun bouton maintenu
local state = {} -- valeur -> { ref, hist, guard, off, wait, tries }
local logged = 0

local function load()
  local ok, ini = pcall(ac.INIConfig.controlsConfig)
  if not ok or not ini or not ini.sections then return false end
  local function num(s, k) return tonumber(ini:get(s, k, '-1')) or -1 end
  if ini:get('HEADER', 'INPUT_METHOD', 'WHEEL') ~= 'WHEEL' then return false end
  local by, out = {}, {}
  for name in pairs(ini.sections) do
    local b, m = num(name, 'BUTTON'), num(name, 'BUTTON_MODIFICATOR')
    if b >= 0 then
      local j = math.max(0, num(name, 'JOY'))
      local id = j * 1000 + b
      local k = by[id] or { j = j, b = b, mods = {}, uses = {}, others = {}, down = true }
      by[id] = k
      if m >= 0 then k.mods[m], k.shared = true, true end
      if ORIGINAL[name] then k.uses[#k.uses + 1] = { val = ORIGINAL[name], mod = m >= 0 and m or nil }
      else k.others[#k.others + 1] = { name = name, mod = m >= 0 and m or nil } end
    end
  end
  for _, k in pairs(by) do if k.shared then
    for _, o in ipairs(k.others) do local good, x = pcall(ac.ControlButton, o.name); o.btn = good and x or nil end
    out[#out + 1] = k
  end end
  return #out > 0 and out or false
end

local function same(a, b) if type(a) == 'number' and type(b) == 'number' then return math.abs(a - b) < 1e-4 end return a == b end
local function held(k, mod) return mod ~= nil and ac.isJoystickButtonPressed(k.j, mod) end
-- cette fonction doit-elle partir ? avec son bouton tenu, ou sans aucun des boutons qui changent le role de cette molette
local function wanted(k, u)
  if u.mod then return held(k, u.mod) end
  for m in pairs(k.mods) do if held(k, m) then return false end end
  return true
end

local function watch(k, dt)
  local down = ac.isJoystickButtonPressed(k.j, k.b)
  if down and not k.down then
    local yes, no, names = {}, {}, {}
    for _, u in ipairs(k.uses) do if wanted(k, u) then yes[u.val] = true end end
    for _, u in ipairs(k.uses) do if not yes[u.val] then no[u.val] = true end end
    for v in pairs(yes) do names[#names + 1] = v end
    for _, o in ipairs(knobs) do for v in pairs(yes) do if o.no then o.no[v] = nil end end end -- l'autre sens de la molette vient peut-etre de la bloquer
    k.no, k.till, k.seen = no, C.hold, nil
    if logged < C.logs then
      logged, k.seen = logged + 1, {}
      k.text = string.format('[F1E] molette %d : voulu=%s', k.b + 1, table.concat(names, ','))
      for m in pairs(k.mods) do if held(k, m) then k.text = k.text .. ' tenu=' .. (m + 1) end end
    end
  end
  k.down = down
  if not k.till then return end
  k.till = down and C.hold or k.till - dt
  if k.seen then for _, o in ipairs(k.others) do if o.btn and o.btn:pressed() then k.seen[o.name .. (o.mod and '+' .. (o.mod + 1) or '')] = true end end end
  for v in pairs(k.no) do if state[v] then state[v].guard = true end end
  if k.till > 0 then return end
  if k.seen then
    for n in pairs(k.seen) do k.text = k.text .. ' | parti ' .. n end
    for v in pairs(k.no) do k.text = k.text .. ' | retenu ' .. v .. '=' .. tostring(state[v] and state[v].ref) end
    ac.log(k.text)
  end
  k.till, k.no, k.seen = nil, nil, nil
end

function M.update(dt, sim)
  if knobs == nil then knobs = load() end
  local car = knobs and ac.getCar(0)
  if not car or sim.isPaused then return end
  for v in pairs(VALUES) do local s = state[v] or { hist = {}, off = 0 }; state[v] = s; s.guard = false end
  for _, k in ipairs(knobs) do watch(k, dt) end
  for v, s in pairs(state) do
    local x = car[VALUES[v][1]]
    if x == nil then -- pas sur cette voiture
    elseif not s.guard or s.ref == nil then
      s.tries, s.wait = nil, nil
      s.hist[#s.hist + 1] = x
      if #s.hist > C.lag then table.remove(s.hist, 1) end
      s.ref = s.hist[1] -- la valeur d'il y a quelques images : jamais celle que la molette vient de changer
    elseif not same(x, s.ref) then
      s.hist = { s.ref }
      if (s.wait or 0) > 0 then s.wait = s.wait - 1
      elseif (s.tries or 0) < C.tries then
        if s.tries and type(x) == 'number' and v ~= 'BALANCE' and math.abs(x - s.ref) == 1 then s.off = math.max(-1, math.min(1, s.off + s.ref - x)) end -- rendu a un cran pres : le reglage et la lecture ne comptent pas a partir du meme nombre
        s.tries, s.wait = (s.tries or 0) + 1, 3
        if ac.setTargetCar then pcall(ac.setTargetCar, 0) end -- ers.lua s'en sert pour les IA
        VALUES[v][2](type(x) == 'number' and s.ref + s.off or s.ref)
      end
    else s.hist = { x } end
  end
end
return M
