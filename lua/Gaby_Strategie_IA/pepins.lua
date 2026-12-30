-- Probleme a gerer pendant la course : DRS bloque, moteur qui chauffe ou boite fragile. L'ingenieur dit quoi faire, et ta conduite compte.
-- Decide par le launcher (vivant.js) : PEPIN = drs | chauffe | boite, PEPIN_AT = fraction de course.
-- PEPIN_FATAL=1 : piece usee. Bien geree, elle tient jusqu'au bout ; sinon c'est la panne (PuPanne, appli principale).
-- Globale dans l'appli principale (limite de 60 variables externes de LuaJIT).
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local C = {
  heatUp = 70,       -- s a fond pour faire monter la jauge de 0 a 1
  liftCool = 6,      -- s de lever de pied a haute vitesse pour la vider
  slowCool = 45,     -- s au frein ou a basse vitesse pour la vider
  power = 12,        -- bride ajoutee quand la jauge est pleine
  fatalHeat = 100,   -- s avec la jauge pleine avant la panne (piece usee)
  fast = 0.22,       -- s : deux rapports plus rapproches que ca maltraitent la boite
  hang = 0.5,        -- s : la boite se bloque
  drs = 0.25,        -- fraction de course avant que le DRS remarche
}
M.config = C
local cfg, kind, at, fatal, laps = nil, nil, 0, false, 0
local S = nil

local function clamp(x) return math.max(0, math.min(1, x)) end
local function say(radio, prio, fam, cd) if radio then pcall(radio.push, prio, { { f = fam } }, fam, cd or 60) end end
local function bride(v)
  local car = ac.getCar(0)
  -- un retour en arriere peut remettre l'ancienne bride : on verifie la vraie valeur
  if not S or S.bride == v and car and math.abs((car.restrictor or 0) - (S.base or 0) - v) < 0.6 then return end
  S.bride = v
  pcall(physics.setCarRestrictor, 0, (S.base or 0) + v)
end
local function finish() if S then bride(0) end; M.on = false end

function M.configure(c)
  finish()
  S, cfg = nil, c
  kind = c and tostring(c.PEPIN or '') or ''
  at, fatal, laps = tonumber(c and c.PEPIN_AT or 0) or 0, tonumber(c and c.PEPIN_FATAL or 0) == 1, tonumber(c and c.LAPS or 0) or 0
  if kind == '' or at <= 0 or laps <= 0 then cfg = nil end
end

local STEP = {
  drs = function(_, car, radio, prog)
    if car.drsActive then pcall(physics.setCarDRS, 0, false) end
    if prog >= at + C.drs or S.pitted then say(radio, 3, 'pep_drs_ok'); return true end
  end,
  chauffe = function(dt, car, radio)
    local gas, v = car.gas or 0, car.speedKmh or 0
    if gas > 0.9 and v > 150 then S.j = S.j + dt / C.heatUp
    elseif gas < 0.3 and (car.brake or 0) < 0.05 and v > 120 then S.j = S.j - dt / C.liftCool
    else S.j = S.j - dt / C.slowCool end
    S.j = clamp(S.j)
    bride(math.floor(clamp((S.j - 0.5) * 2) * C.power + 0.5))
    if S.j >= 0.98 then
      if not S.hot then S.hot = true; say(radio, 4, 'pep_chauffe_max', 120) end
      S.full = (S.full or 0) + dt
      if fatal and S.full > C.fatalHeat then return 'panne' end
    elseif S.j <= 0.15 then
      S.hot, S.full = false, 0
      if fatal then say(radio, 3, 'pep_chauffe_tient', 9999) else say(radio, 3, 'pep_chauffe_ok'); return true end
    end
  end,
  boite = function(dt, car, radio)
    S.j = math.max(0.2, S.j - dt / 90)
    S.since = (S.since or 9) + dt
    local g, bad = car.gear or 0, false
    if S.gear and g ~= S.gear and g > 0 and S.gear > 0 then
      bad = S.since < C.fast
      S.since = 0
    end
    if g > 0 or not S.gear then S.gear = g end
    local lim = car.rpmLimiter or 0
    S.over = lim > 0 and (car.gas or 0) > 0.9 and (car.rpm or 0) >= lim - 60 and (S.over or 0) + dt or 0
    if S.over > 0.6 then bad, S.over = true, 0 end
    if bad then
      S.j = clamp(S.j + 0.12)
      pcall(physics.lockUserGearboxFor, C.hang, false)
      say(radio, 3, 'pep_boite_mal', 90)
      if fatal and S.j >= 1 then return 'panne' end
    end
  end,
}

function M.update(dt, sim, radio)
  if not cfg then return end
  local s, car = ac.getSession(sim.currentSessionIndex), ac.getCar(0)
  if not car or not s or s.type ~= ac.SessionType.Race or not sim.isSessionStarted then if S then finish(); S = nil end return end
  if sim.isPaused or Formation and Formation.pending() then return end
  if not S then S = { t = 0, j = kind == 'boite' and 0.4 or 0.6 } end
  if S.done then return end
  if car.isRaceFinished or car.isRetired then finish(); S.done = true; return end
  S.t = S.t + dt
  if S.t < 60 or car.isAIControlled then return end
  local prog = ((Retour and Retour.laps(0, car) or car.lapCount) + (car.splinePosition or 0)) / laps
  if not M.on then
    if prog < at then return end
    if not physics.allowed() then S.done = true; return end
    if kind == 'drs' and (not car.drsPresent or (tonumber(cfg.DRSLAP) or 0) >= 999) then kind = 'chauffe' end
    if not STEP[kind] then S.done = true; return end
    M.on, S.base = true, car.restrictor or 0
    say(radio, 4, 'pep_' .. kind, 9999)
    ac.log('[F1E] probleme a gerer : ' .. kind .. (fatal and ' (piece usee)' or ''))
  end
  if car.isInPitlane then S.pitted = true; return end
  local r = STEP[kind](dt, car, radio, prog)
  if r then
    finish(); S.done = true
    if r == 'panne' and PuPanne then PuPanne() end
  end
end

-- ---------- jauge a l'ecran ----------
local TITLE = { drs = 'DRS BLOQUÉ', chauffe = 'MOTEUR CHAUD', boite = 'BOÎTE FRAGILE' }
local HELP = { drs = 'Défends sans lui, l\'équipe cherche', chauffe = 'Lève le pied avant les freinages', boite = 'Un rapport à la fois' }
local function draw()
  local u = ui.windowSize().y / 1080
  local w = 380 * u
  local x, y = Place.at('course', w, 64 * u)
  local col = S.j > 0.8 and rgbm(1, 0.2, 0.15, 1) or rgbm(1, 0.65, 0.1, 1)
  ui.drawRectFilled(vec2(x, y), vec2(x + w, y + 64 * u), rgbm(0, 0, 0, 0.72), 4 * u)
  ui.drawRectFilled(vec2(x, y), vec2(x + 5 * u, y + 64 * u), col)
  Style.text(TITLE[kind], 20 * u, vec2(x + 20 * u, y + 7 * u), rgbm(1, 1, 1, 1), 'bold')
  Style.text(HELP[kind], 15 * u, vec2(x + 20 * u, y + 32 * u), rgbm(0.8, 0.82, 0.86, 1), 'med')
  if kind ~= 'drs' then
    ui.drawRectFilled(vec2(x + 5 * u, y + 58 * u), vec2(x + w, y + 64 * u), rgbm(1, 1, 1, 0.15))
    ui.drawRectFilled(vec2(x + 5 * u, y + 58 * u), vec2(x + 5 * u + (w - 5 * u) * S.j, y + 64 * u), col)
  end
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode == 'game' and M.on and S and okS then pcall(draw) end
  end, true)
end)
pcall(ac.onRelease, finish)

return M
