-- Widgets en jeu AC F1 Edition : classement façon TV F1, bandeau radio, strategie conseillee
-- Gabriel Roger & Claude, 2026
local H = {}

local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local grid = {}            -- index -> { color = rgbm, abbr, team, teamId, player }
local myTeam = nil
local stops, inPit, lastPos, change = {}, {}, {}, {}
local clock = 0

local function hex(h)
  h = (h or ''):gsub('#', '')
  if #h < 6 then return rgbm(0.5, 0.5, 0.5, 1) end
  return rgbm(tonumber(h:sub(1, 2), 16) / 255, tonumber(h:sub(3, 4), 16) / 255, tonumber(h:sub(5, 6), 16) / 255, 1)
end

function H.loadGrid()
  grid, myTeam = {}, nil
  local f = io.open(APP_DIR .. '/f1e_grid.ini', 'r')
  if not f then return end
  for line in f:lines() do
    local i, c, abbr, team, tid, pl = line:match('^C(%d+)=([^|]*)|([^|]*)|([^|]*)|([^|]*)|(%d)')
    if i then
      grid[tonumber(i)] = { color = hex(c), abbr = abbr, team = team, teamId = tid, player = pl == '1' }
      if pl == '1' then myTeam = tid end
    end
  end
  f:close()
end

function H.reset() stops, inPit, lastPos, change = {}, {}, {}, {}; H.loadGrid() end

-- couleur de l'ecurie, nil hors d'une grille du launcher
function H.colorOf(i) return grid[i] and grid[i].color end

local function abbrOf(i)
  local g = grid[i]
  if g and g.abbr ~= '' then return g.abbr end
  local n = ac.getDriverName(i) or ('#' .. i)
  return (n:match('(%S+)$') or n):sub(1, 3):upper()
end

local TYRE_COL = { S = rgbm(0.95, 0.15, 0.15, 1), M = rgbm(1, 0.82, 0.1, 1), H = rgbm(0.95, 0.95, 0.95, 1), I = rgbm(0.2, 0.8, 0.3, 1), W = rgbm(0.15, 0.5, 1, 1) }
local function tyreOf(i, car)
  local g = Gommes and Gommes.of(i)
  if g and #g.names == 3 and g.ok[car.compoundIndex] then -- les trois gommes du Grand Prix
    local softer = 0
    for k in pairs(g.ok) do if g.soft[k] > g.soft[car.compoundIndex] then softer = softer + 1 end end
    return ({ [0] = 'S', 'M', 'H' })[softer]
  end
  local ok, n = pcall(ac.getTyresLongName, i, car.compoundIndex)
  n = (ok and n or ''):lower()
  if n:find('inter') then return 'I' elseif n:find('wet') or n:find('pluie') or n:find('rain') then return 'W'
  elseif n:find('hard') or n:find('dur') then return 'H' elseif n:find('medium') or n:find('med') then return 'M'
  elseif n:find('soft') or n:find('tendre') then return 'S' end
  local ok2, s = pcall(ac.getTyresName, i, car.compoundIndex)
  s = (ok2 and s or '?'):upper():sub(1, 1)
  return s
end

-- place de chaque voiture : celle du jeu, puis l'ordre fige par l'enregistreur des que quelqu'un a passe l'arrivee (tour de cooldown)
local finTxt, finPos = '', {}
local function placeOf(i, c)
  local f = ac.load and ac.load('gabyStrat.fin')
  if type(f) ~= 'string' then f = '' end
  if f ~= finTxt then
    finTxt, finPos = f, {}
    for a, b in f:gmatch('(%d+):(%d+)') do finPos[tonumber(a)] = tonumber(b) end
  end
  return finPos[i] or c.racePosition or 0
end

-- suivi : arrets, changements de position
function H.update(dt, sim, scCar)
  clock = clock + dt
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar then
      if c.isInPitlane and not inPit[i] and sim.isSessionStarted and c.lapCount > 0 then stops[i] = (stops[i] or 0) + 1 end
      inPit[i] = c.isInPitlane
      local p = placeOf(i, c)
      if p > 0 then
        if lastPos[i] and p ~= lastPos[i] and sim.isSessionStarted then change[i] = { d = lastPos[i] - p, t = clock } end
        lastPos[i] = p
      end
    end
  end
end

local function order(sim, scCar)
  local list = {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCar and c.isConnected ~= false then list[#list + 1] = { i = i, c = c, d = c.lapCount + c.splinePosition, p = placeOf(i, c) > 0 and placeOf(i, c) or 999 } end
  end
  table.sort(list, function(a, b) if a.p ~= b.p then return a.p < b.p end return a.d > b.d end)
  return list
end

local BG = rgbm(0.06, 0.06, 0.08, 0.86)
local WHITE, GREY = rgbm(1, 1, 1, 1), rgbm(0.7, 0.7, 0.75, 1)

-- ---------------------------------------------------------------- classement façon TV
function H.leaderboard(sim, scCar, scKind, pen, penAll)
  local list = order(sim, scCar)
  local rowH, w = 26, 300
  local y = 0
  -- bandeau du haut : tour, safety car
  ui.drawRectFilled(vec2(0, 0), vec2(w, 30), rgbm(0.75, 0.02, 0.02, 0.95))
  local me = ac.getCar(0)
  local sess = ac.getSession(sim.currentSessionIndex)
  local lapTxt = (me and sess and sess.laps and sess.laps > 0) and ('TOUR ' .. math.min(sess.laps, me.lapCount + 1) .. ' / ' .. sess.laps) or 'CLASSEMENT'
  ui.dwriteDrawText(lapTxt, 14, vec2(10, 6), WHITE)
  if scKind and scKind > 0 then
    ui.drawRectFilled(vec2(w - 70, 4), vec2(w - 6, 26), rgbm(1, 0.82, 0.05, 1))
    ui.dwriteDrawText(scKind == 2 and 'VSC' or 'SC', 14, vec2(w - (scKind == 2 and 55 or 47), 6), rgbm(0, 0, 0, 1))
  end
  y = 32
  local leaderLap = list[1] and list[1].c.bestLapTimeMs or 0
  for k, e in ipairs(list) do
    local i, c = e.i, e.c
    local g = grid[i] or {}
    local isMe = i == 0
    local mate = (not isMe) and myTeam and g.teamId == myTeam
    local bg = isMe and rgbm(0.85, 0.85, 0.88, 0.95) or (mate and rgbm(g.color.r * 0.35, g.color.g * 0.35, g.color.b * 0.35, 0.92) or BG)
    ui.drawRectFilled(vec2(0, y), vec2(w, y + rowH - 2), bg)
    local tc = isMe and rgbm(0.05, 0.05, 0.07, 1) or WHITE
    ui.dwriteDrawText(tostring(k), 14, vec2(8, y + 4), tc)
    -- fleche de changement de place (4 s)
    local ch = change[i]
    if ch and clock - ch.t < 4 and ch.d ~= 0 then
      ui.dwriteDrawText(ch.d > 0 and '▲' or '▼', 11, vec2(28, y + 6), ch.d > 0 and rgbm(0.2, 0.9, 0.3, 1) or rgbm(1, 0.25, 0.2, 1))
    end
    ui.drawRectFilled(vec2(44, y + 4), vec2(48, y + rowH - 6), g.color or GREY)
    ui.dwriteDrawText(abbrOf(i), 14, vec2(56, y + 4), tc)
    -- ecart avec la voiture devant (s)
    local gapTxt = ''
    if k == 1 then gapTxt = 'Leader'
    elseif c.isInPitlane then gapTxt = 'STAND'
    elseif c.isRetired then gapTxt = 'ABANDON'
    else
      local a = list[k - 1]
      local dl = a.d - e.d
      if dl >= 1 then gapTxt = '+' .. math.floor(dl) .. ' T'
      else local lt = (c.bestLapTimeMs and c.bestLapTimeMs > 0 and c.bestLapTimeMs or (leaderLap > 0 and leaderLap or 90000)) / 1000; gapTxt = string.format('+%.1f', dl * lt) end
    end
    ui.dwriteDrawText(gapTxt, 13, vec2(110, y + 5), isMe and tc or GREY)
    -- pneus + arrets
    local ty = tyreOf(i, c)
    ui.drawCircleFilled(vec2(220, y + rowH / 2 - 1), 8, rgbm(0, 0, 0, 0.8))
    ui.drawCircle(vec2(220, y + rowH / 2 - 1), 8, TYRE_COL[ty] or GREY, 12, 2)
    ui.dwriteDrawText(ty, 10, vec2(216.5, y + 6), TYRE_COL[ty] or GREY)
    ui.dwriteDrawText(tostring(stops[i] or 0), 12, vec2(236, y + 5), isMe and tc or GREY)
    -- penalite (joueur)
    local pv = isMe and pen or (penAll and penAll[i]) or 0
    if pv and pv > 0 then
      ui.drawRectFilled(vec2(252, y + 4), vec2(w - 4, y + rowH - 6), rgbm(0.85, 0.1, 0.1, 1))
      ui.dwriteDrawText('+' .. pv .. 's', 11, vec2(257, y + 6), WHITE)
    end
    y = y + rowH
  end
end

-- ---------------------------------------------------------------- bandeau radio
function H.radio(cur, now, speaking, mic)
  -- carte « radio d'equipe » facon retransmission F1 : pastille avec l'ingenieur + nom + message, qui glisse puis s'efface
  local w, hgt = 380, 82
  if mic == 'listening' or mic == 'closing' then
    -- voyant : la radio est ouverte (le micro ecoute) tant que tu n'as pas re-appuye sur le bouton
    local on = mic == 'listening'
    local pulse = on and (0.6 + 0.4 * math.abs(math.sin(now * 4))) or 0.5
    ui.drawRectFilled(vec2(8, 6), vec2(w - 4, hgt - 4), rgbm(0.04, 0.04, 0.06, 0.92), 10)
    ui.drawRectFilled(vec2(8, 6), vec2(12, hgt - 4), rgbm(0.1, 0.8, 0.25, 1), 2, ui.CornerFlags.Left)
    ui.drawCircleFilled(vec2(44, hgt / 2 + 1), 24, rgbm(0.8 * pulse, 0.05, 0.05, 1), 28)
    local okI = pcall(function() ui.drawIcon(ui.Icons.Microphone, vec2(33, hgt / 2 - 10), vec2(55, hgt / 2 + 12), rgbm(1, 1, 1, 1)) end)
    if not okI then ui.dwriteDrawText('MIC', 14, vec2(30, hgt / 2 - 8), rgbm(1, 1, 1, 1)) end
    ui.dwriteDrawText(on and 'RADIO OUVERTE' or 'FERMETURE…', 15, vec2(80, 14), rgbm(0.4, 1, 0.5, 1))
    ui.dwriteDrawText(on and 'Parle, puis ré-appuie sur le bouton' or 'J\'écoute la fin de ta phrase', 13, vec2(80, 40), rgbm(1, 1, 1, 1))
    return
  end
  if not cur then return end
  local age = now - cur.t
  local life = math.max(5, math.min(11, 3 + #(cur.text or '') * 0.055))
  if age > life then return end
  local a = math.min(1, age / 0.25, (life - age) / 0.5)
  local slide = (1 - math.min(1, age / 0.3)) ^ 2 * 40
  local x0 = -slide
  ui.drawRectFilled(vec2(x0 + 8, 6), vec2(x0 + w - 4, hgt - 4), rgbm(0.04, 0.04, 0.06, 0.90 * a), 10)
  ui.drawRectFilled(vec2(x0 + 8, 6), vec2(x0 + 12, hgt - 4), rgbm(0.88, 0.02, 0.02, a), 2, ui.CornerFlags.Left)
  -- pastille ingenieur
  local cx, cy = x0 + 44, hgt / 2 + 1
  ui.drawCircleFilled(vec2(cx, cy), 24, rgbm(0.14, 0.14, 0.18, a), 28)
  ui.drawCircle(vec2(cx, cy), 24, rgbm(0.9, 0.1, 0.1, a), 28, 2)
  local ok = pcall(function() ui.drawIcon(ui.Icons.Microphone, vec2(cx - 11, cy - 11), vec2(cx + 11, cy + 11), rgbm(1, 1, 1, a)) end)
  if not ok then ui.dwriteDrawText('B', 22, vec2(cx - 7, cy - 13), rgbm(1, 1, 1, a)) end
  local who = tostring(cur.who or 'INGÉNIEUR')
  if who == 'INGÉNIEUR' then who = 'BONO · INGÉNIEUR' end
  ui.dwriteDrawText('RADIO · ' .. who, 11, vec2(x0 + 80, 12), rgbm(0.95, 0.35, 0.35, a))
  if speaking then
    for b = 0, 4 do
      local hb = 3 + math.abs(math.sin(now * 9 + b * 1.3)) * 9
      ui.drawRectFilled(vec2(x0 + w - 56 + b * 8, 22 - hb), vec2(x0 + w - 51 + b * 8, 22), rgbm(1, 1, 1, 0.8 * a), 1)
    end
  end
  -- message long : un peu plus petit plutot que coupe en bas
  local size = 14
  pcall(function() while size > 10 and ui.measureDWriteText(cur.text or '', size, w - 94).y > hgt - 38 do size = size - 0.5 end end)
  ui.dwriteDrawTextClipped(cur.text or '', size, vec2(x0 + 80, 30), vec2(x0 + w - 14, hgt - 8), ui.Alignment.Start, ui.Alignment.Start, true, rgbm(1, 1, 1, a))
end
function H.now() return clock end

-- ---------------------------------------------------------------- strategie conseillee (joueur)
local wear = { lap = -1, last = nil, rate = nil, comp = nil }
function H.strategy(sim, totalLaps)
  local me = ac.getCar(0)
  if not me then return end
  local w = 0
  for k = 0, 3 do w = w + (me.wheels[k].tyreWear or 0) end
  w = w / 4
  if wear.inv == nil then wear.inv = w > 0.5 end
  local used = wear.inv and (1 - w) or w
  if wear.comp ~= me.compoundIndex then wear = { lap = me.lapCount, last = used, rate = nil, comp = me.compoundIndex, inv = wear.inv, stint = me.lapCount } end
  if me.lapCount > wear.lap and not me.isInPitlane then
    if wear.last then local r = used - wear.last; if r > 0 and r < 0.2 then wear.rate = wear.rate and (wear.rate * 0.6 + r * 0.4) or r end end
    wear.last = used; wear.lap = me.lapCount
  end
  local W, Hh = 300, 130
  ui.drawRectFilled(vec2(0, 0), vec2(W, Hh), rgbm(0.05, 0.05, 0.07, 0.86))
  ui.drawRectFilled(vec2(0, 0), vec2(W, 24), rgbm(0.75, 0.02, 0.02, 0.95))
  ui.dwriteDrawText('STRATÉGIE · INGÉNIEUR', 13, vec2(10, 4), WHITE)
  local ty = tyreOf(0, me)
  ui.dwriteDrawText('Pneus ' .. ty .. ' · usure ' .. math.floor(used * 100 + 0.5) .. ' % · ' .. (me.lapCount - (wear.stint or 0)) .. ' tours', 13, vec2(10, 32), WHITE)
  local left = totalLaps and totalLaps > 0 and (totalLaps - me.lapCount) or nil
  local txt, col = 'On mesure l\'usure… (1 à 2 tours)', GREY
  if wear.rate and wear.rate > 0 then
    local lapsTo = math.max(0, math.floor((0.70 - used) / wear.rate))
    if left and lapsTo >= left then txt, col = 'Pas besoin de s\'arrêter : les pneus tiennent jusqu\'au bout.', rgbm(0.3, 0.9, 0.4, 1)
    elseif lapsTo <= 1 then txt, col = 'BOX, BOX : arrêt ce tour-ci.', rgbm(1, 0.3, 0.25, 1)
    else
      local next = left and (left - lapsTo > 18 and 'Durs' or left - lapsTo > 10 and 'Médiums' or 'Tendres') or 'Médiums'
      txt, col = 'Arrêt conseillé dans ' .. lapsTo .. ' tours (tour ' .. (me.lapCount + lapsTo + 1) .. ') · puis ' .. next, rgbm(1, 0.82, 0.2, 1)
    end
  end
  ui.dwriteDrawTextClipped(txt, 14, vec2(10, 54), vec2(W - 8, 96), ui.Alignment.Start, ui.Alignment.Start, true, col)
  if me.fuel and me.fuelPerLap and me.fuelPerLap > 0 then
    ui.dwriteDrawText(string.format('Essence : %.1f L · %.1f tours', me.fuel, me.fuel / me.fuelPerLap), 13, vec2(10, 104), GREY)
  end
end

H.tyreOf, H.TYRES = tyreOf, TYRE_COL
return H
