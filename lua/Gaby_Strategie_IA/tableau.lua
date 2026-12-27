-- Panneau du tour de cooldown : a la place du classement, il fait defiler l'arrivee, les meilleurs tours, les places gagnees, les vitesses
-- de pointe, les stands et ta course, jusqu'au podium. Pendant ce temps, gabyStrat.tableau = 1 : le classement du HUD CMRT s'efface
-- (correctif F1E_TABLEAU de app/lib/apps.js) ; gabyStrat.lb = « x|y », la place qu'il occupait.
-- Gabriel Roger & Claude, 2026
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')
local Arrivee, Podium, Bilan, Fin = require('arrivee'), require('podium'), require('bilan'), require('fin')
local C = { page = 9, all = 12, rows = 10, slide = 0.35 } -- s par page ; s pour le classement complet ; lignes des autres pages ; s d'apparition
M.config = C
local cfg, V = nil, nil
local PURPLE, UP_, DOWN = rgbm(0.72, 0.35, 1, 1), rgbm(0.04, 0.81, 0.25, 1), rgbm(1, 0.3, 0.26, 1)
local RED, INK, DIM = rgbm(0.88, 0.02, 0.02, 1), rgbm(0.05, 0.05, 0.07, 1), rgbm(0.72, 0.72, 0.76, 1)

local function chrono(ms)
  ms = math.floor(ms + 0.5)
  return string.format('%d:%02d.%03d', math.floor(ms / 60000), math.floor(ms / 1000) % 60, ms % 1000)
end
local function secs(s) return s >= 60 and '+' .. chrono(s * 1000) or string.format('+%.3f', s) end
local function many(n, w) return n .. ' ' .. w .. (n > 1 and 's' or '') end

-- ---------- pages : { titre, lignes = { { r, valeur, couleur, note } }, ou fiche = { { libelle, valeur } } } ----------
-- « top » premiers, et toi a la fin si tu n'en es pas ; k = rang dans la page
local function top(list, row)
  local out = {}
  for k, r in ipairs(list) do
    if k <= C.rows or r.i == 0 then local l = row(r, k); l.k, l.r = k, r; out[#out + 1] = l end
  end
  return out
end
local function by(list, val, up)
  local l = {}
  for _, r in ipairs(list) do if val(r) then l[#l + 1] = r end end
  table.sort(l, function(a, b)
    local x, y = val(a), val(b)
    if x ~= y then if up then return x > y end return x < y end
    return a.n < b.n
  end)
  return l
end
local PAGES = {
  function(list)
    local l = {}
    for k, r in ipairs(list) do
      local v, col = '', DIM
      if r.fin then v = k == 1 and chrono(r.t * 1000) or r.gap and secs(r.gap) or r.down and '+' .. many(r.down, 'tour') or ''
      elseif r.out then v = 'ABANDON' else v = 'EN PISTE' end
      l[k] = { k = k, r = r, v = v, col = k == 1 and Style.C.WHITE or col, note = r.pen > 0 and '+' .. r.pen .. ' s' or nil }
    end
    return { 'ARRIVÉE', l, C.all }
  end,
  function(list)
    local l = by(list, function(r) return r.d.best end)
    if #l < 2 then return end
    return { 'MEILLEURS TOURS', top(l, function(r, k) return { v = chrono(r.d.best), col = k == 1 and PURPLE or nil, note2 = 'T' .. r.d.bestLap } end) }
  end,
  function(list)
    local n = function(r) return r.fin and r.d.start and r.start - r.n or nil end
    local l = by(list, n, true)
    if #l < 2 then return end
    return { 'PLACES GAGNÉES', top(l, function(r)
      local g = n(r)
      return { v = g > 0 and '+' .. g or g < 0 and '-' .. -g or '=', col = g > 0 and UP_ or g < 0 and DOWN or nil, note2 = 'P' .. r.start .. ' à P' .. r.n }
    end) }
  end,
  function(list)
    local l = by(list, function(r) return r.d.vmax > 50 and r.d.vmax end, true)
    if #l < 2 then return end
    return { 'VITESSE DE POINTE', top(l, function(r, k) return { v = math.floor(r.d.vmax + 0.5) .. ' km/h', col = k == 1 and PURPLE or nil } end) }
  end,
  function(list)
    local l = by(list, function(r) return r.d.stops > 0 and r.d.pit / r.d.stops end)
    if #l < 1 then return end
    return { 'PASSAGE AUX STANDS', top(l, function(r, k) return { v = string.format('%.1f s', r.d.pit / r.d.stops), col = k == 1 and PURPLE or nil, note2 = many(r.d.stops, 'arrêt') } end) }
  end,
  function(list)
    local me
    for _, r in ipairs(list) do if r.i == 0 then me = r end end
    if not me then return end
    local d, l = me.d, { { 'Arrivée', me.n .. (me.n == 1 and 're' or 'e') .. ' sur ' .. #list } }
    if me.start then l[#l + 1] = { 'Départ', me.start .. (me.start == 1 and 're' or 'e') } end
    if d.best then l[#l + 1] = { 'Meilleur tour', chrono(d.best) } end
    if #d.laps > 2 then
      local t = 0
      for k = 2, #d.laps do t = t + d.laps[k] end
      l[#l + 1] = { 'Tour moyen', chrono(t / (#d.laps - 1)) } -- sans le premier, arrete au depart
    end
    if d.vmax > 50 then l[#l + 1] = { 'Vitesse de pointe', math.floor(d.vmax + 0.5) .. ' km/h' } end
    l[#l + 1] = { 'Arrêts', tostring(d.stops) }
    l[#l + 1] = { 'Pénalités', me.pen > 0 and '+' .. me.pen .. ' s' or 'aucune' }
    return { 'TA COURSE', nil, nil, l }
  end,
}
local function turn(k)
  local list = Bilan.ranking()
  for s = 0, #PAGES - 1 do
    local n = (k + s - 1) % #PAGES + 1
    local ok, p = pcall(PAGES[n], list)
    if not ok and not M.bad then M.bad = true; ac.log('[F1E tableau] page ' .. n .. ' : ' .. tostring(p)) end
    if ok and p then return n, p end
  end
end

-- ---------- deroulement ----------
local function hide()
  if V then pcall(ac.store, 'gabyStrat.tableau', 0) end
  V = nil
end
function M.configure(c) hide(); pcall(ac.store, 'gabyStrat.tableau', 0); cfg = okS and c or nil end
M.stop = hide
function M.update(dt, sim)
  local d = cfg and Bilan.data()
  local me = d and d.cars[0]
  if not me or not me.fin or Arrivee.busy() or Podium.on or Podium.seen() or Fin.menu(sim) or Fin.over() then return hide() end
  if sim.isPaused and not Fin.own then return end
  if not V then
    if d.clock - me.fin.t < 1 then return end -- la scene d'arrivee part dans la seconde
    V = { t = -0.25, refresh = 0, all = -0.25 } -- le temps que le classement du HUD s'efface
    V.n, V.page = turn(1)
    ac.store('gabyStrat.tableau', 1)
  end
  V.t, V.refresh, V.all = V.t + dt, V.refresh + dt, V.all + dt
  if not V.page or V.t >= (V.page[3] or C.page) then V.t, V.refresh = 0, 0; V.n, V.page = turn((V.n or 0) + 1)
  elseif V.refresh > 1 then -- les derniers finissent encore
    V.refresh = 0
    local n, p = turn(V.n)
    if n == V.n then V.page = p end
  end
end

-- ---------- affichage ----------
local function a(col, k) return rgbm(col.r, col.g, col.b, col.mult * k) end
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
local function fit(name, size, w)
  if Style.measure(name, size, 'med') <= w then return name end
  local first, rest = name:match('^(%S+)%s+(.+)$')
  if first then name = (first:match('^[%z\1-\127\194-\244][\128-\191]*') or '') .. '. ' .. rest end
  while Style.measure(name, size, 'med') > w and #name > 3 do name = name:gsub('[%z\1-\127\194-\244][\128-\191]*$', '') end
  return name
end
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local w, x, y = 470 * u, 40 * u, 60 * u
  local lx, ly = tostring(ac.load('gabyStrat.lb') or ''):match('^(%-?%d+)|(%-?%d+)$')
  if lx and tonumber(lx) + w < e.x / 2 then x, y = math.max(10 * u, tonumber(lx)), math.max(10 * u, tonumber(ly)) end
  local page = V.page
  local rows, card = page[2], page[4]
  local n = rows and #rows or #card
  local head, foot = 50 * u, 16 * u
  local h = math.min(38 * u, (e.y - 20 * u - head - foot) / n)
  y = math.min(y, e.y - 10 * u - head - foot - n * h)
  local size = math.min(20 * u, h * 0.6)
  local k0 = smooth(V.all / 0.5)
  local text = function(t, s, tx, ty, col, k, kind) Style.text(t, s, vec2(tx, ty), a(col, k), kind) end
  local right = function(t, s, tx, ty, col, k, kind) text(t, s, tx - Style.measure(t, s, kind), ty, col, k, kind) end
  -- titre
  ui.drawRectFilled(vec2(x, y), vec2(x + w * k0, y + head), rgbm(0.05, 0.05, 0.07, 0.94))
  ui.drawRectFilled(vec2(x, y), vec2(x + 6 * u, y + head), RED)
  text(page[1], 24 * u, x + 22 * u, y + 10 * u, Style.C.WHITE, smooth(V.t / C.slide) * k0, 'bold')
  -- lignes, l'une apres l'autre
  for k = 1, n do
    local s = smooth((V.t - 0.03 * k) / C.slide)
    local ry = y + head + (k - 1) * h
    local ty, dx = ry + (h - 2 * u - size * 1.25) / 2, -14 * u * (1 - s)
    if card then
      ui.drawRectFilled(vec2(x, ry), vec2(x + w, ry + h - 2 * u), rgbm(0.05, 0.05, 0.07, 0.82 * k0))
      text(card[k][1], size, x + 22 * u + dx, ty, DIM, s, 'med')
      right(card[k][2], size, x + w - 18 * u, ty, Style.C.WHITE, s, 'bold')
    else
      local l = rows[k]
      local r, me = l.r, l.r.i == 0
      local col = me and INK or Style.C.WHITE
      ui.drawRectFilled(vec2(x, ry), vec2(x + w, ry + h - 2 * u), me and rgbm(0.95, 0.95, 0.97, 0.94 * k0) or rgbm(0.05, 0.05, 0.07, 0.82 * k0))
      right(tostring(l.k), size, x + 42 * u + dx, ty, col, s, 'bold')
      ui.drawRectFilled(vec2(x + 54 * u, ry + 6 * u), vec2(x + 59 * u, ry + h - 8 * u), a(okH and Hud and Hud.colorOf and Hud.colorOf(r.i) or DIM, s))
      local vx = x + w - 18 * u
      right(l.v, size, vx, ty, me and INK or l.col or Style.C.WHITE, s, 'bold')
      vx = vx - Style.measure(l.v, size, 'bold') - 12 * u
      if l.note then
        local nw = Style.measure(l.note, size * 0.8, 'bold')
        ui.drawRectFilled(vec2(vx - nw - 10 * u, ty), vec2(vx, ty + size * 1.2), a(RED, s), 3 * u)
        text(l.note, size * 0.8, vx - nw - 5 * u, ty + size * 0.1, Style.C.WHITE, s, 'bold')
        vx = vx - nw - 18 * u
      elseif l.note2 then
        right(l.note2, size * 0.8, vx, ty + size * 0.14, me and INK or DIM, s, 'med')
        vx = vx - Style.measure(l.note2, size * 0.8, 'med') - 8 * u
      end
      text(fit(r.name, size, vx - x - 72 * u), size, x + 70 * u + dx, ty, col, s, 'med')
    end
  end
  -- temps restant avant la page suivante
  local by_ = y + head + n * h
  ui.drawRectFilled(vec2(x, by_), vec2(x + w, by_ + 4 * u), rgbm(1, 1, 1, 0.18 * k0))
  ui.drawRectFilled(vec2(x, by_), vec2(x + w * math.min(1, V.t / (page[3] or C.page)), by_ + 4 * u), a(RED, k0))
end
function M.hud()
  if not V or not V.page or V.all < 0 or Podium.on then return end
  local ok, err = pcall(draw)
  if not ok and not M.err then M.err = true; ac.log('[F1E tableau] affichage : ' .. tostring(err)) end
end
pcall(function() ui.onExclusiveHUD(function(mode) if mode == 'game' then M.hud() end end, true) end) -- « results » : final.lua
pcall(ac.onRelease, hide)
return M
