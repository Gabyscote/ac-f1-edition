-- Pages du classement final (final.lua) : classement, ta course tour par tour, places au fil des tours, pneus et arrets, records.
-- Chaque page : { titre, dessin(G, liste) } ; G = { x, y, w, h : place libre, u : echelle, t : s depuis l'ouverture de la page,
-- text, right : ecrire a gauche ou a droite d'un point }. Gabriel Roger & Claude, 2026
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')
local Tableau = require('tableau')
local PURPLE, UP_, DOWN, YELLOW = rgbm(0.72, 0.35, 1, 1), rgbm(0.04, 0.81, 0.25, 1), rgbm(1, 0.3, 0.26, 1), rgbm(1, 0.82, 0.1, 1)
local TV = okS and Style.TV or {}
local INK, DIM, WHITE = TV.INK, TV.DIM, okS and Style.C.WHITE
local a, chrono = okS and Style.fade, okS and Style.chrono
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
local function color(i) return okH and Hud and Hud.colorOf and Hud.colorOf(i) or DIM end
local function best(list) local b for _, r in ipairs(list) do if r.d.best and (not b or r.d.best < b.d.best) then b = r end end return b end
local function rect(x, y, x2, y2, col, r) ui.drawRectFilled(vec2(x, y), vec2(x2, y2), col, r) end
local function many(n, w) return n .. ' ' .. w .. (n > 1 and 's' or '') end

-- ligne d'un pilote : fond, couleur d'equipe, place ; rend la couleur du texte
local function row(G, r, k, x, y, w, h, size, s)
  local me = r.i == 0
  local col = me and INK or WHITE
  rect(x, y, x + w, y + h, a(me and TV.ME or TV.CARD, s))
  rect(x, y, x + 6 * G.u, y + h, a(color(r.i), s))
  G.right(tostring(k), size, x + 48 * G.u, y + (h - size * 1.25) / 2, col, s, 'bold')
  return col, y + (h - size * 1.25) / 2
end

local function classement(G, list)
  local u, x, w = G.u, G.x, G.w
  local h = math.min(44 * u, (G.h - 28 * u) / #list)
  local size, y, top = math.min(23 * u, h * 0.6), G.y + 28 * u, best(list)
  local cE, cT, cV, cA, cG = x + w - 24 * u, x + w * 0.83, x + w * 0.69, x + w * 0.575, x + w * 0.48
  for _, c in ipairs({ { 'ÉCART', cE }, { 'MEILLEUR TOUR', cT }, { 'POINTE', cV }, { 'ARRÊTS', cA }, { 'PLACES', cG } }) do G.right(c[1], 16 * u, c[2], G.y, DIM, 1, 'med') end
  for k, r in ipairs(list) do
    local s = smooth((G.t - k * 0.04) / 0.3)
    local rx, me = x - 40 * u * (1 - s), r.i == 0
    local col, ty = row(G, r, k, rx, y + (k - 1) * h, w, h - 4 * u, size, s)
    local pw = r.pen > 0 and Style.measure('+' .. r.pen .. ' s', size * 0.8, 'bold') + 12 * u or 0
    local name = Style.fit(r.name, size, w * 0.4 - 80 * u - pw, 'bold')
    G.text(name, size, rx + 70 * u, ty, col, s, 'bold')
    if r.pen > 0 then
      local px = rx + 84 * u + Style.measure(name, size, 'bold')
      rect(px, ty, px + pw, ty + size * 1.2, a(TV.RED, s), 3 * u)
      G.text('+' .. r.pen .. ' s', size * 0.8, px + 6 * u, ty + size * 0.1, WHITE, s, 'bold')
    end
    local g = r.start and r.fin and r.start - r.n
    if g then G.right(g > 0 and '+' .. g or tostring(g):gsub('^0$', '='), size, cG, ty, g > 0 and UP_ or g < 0 and DOWN or me and INK or DIM, s, 'bold') end
    G.right(tostring(r.d.stops), size, cA, ty, col, s, 'med')
    if r.d.vmax > 50 then G.right(math.floor(r.d.vmax + 0.5) .. ' km/h', size, cV, ty, col, s, 'med') end
    if r.d.best then G.right(chrono(r.d.best), size, cT, ty, r == top and PURPLE or col, s, r == top and 'bold' or 'med')
    elseif r.d.any then G.right('annulé  ' .. chrono(r.d.any), size * 0.85, cT, ty + size * 0.1, me and INK or DIM, s, 'med') end
    G.right(Style.gap(r), size, cE, ty, col, s, 'bold')
  end
end

local function mine(list) for _, r in ipairs(list) do if r.i == 0 then return r end end end
local function course(G, list)
  local me, u = mine(list), G.u
  if not me then return G.text('Pas de données pour ta course', 26 * u, G.x, G.y, DIM, 1, 'med') end
  local d, n = me.d, #me.d.laps
  local function th(k) return k .. (k == 1 and 're' or 'e') end
  local card = { { 'Arrivée', me.out and 'Abandon' or th(me.n) .. ' sur ' .. #list } }
  local function add(l, v) card[#card + 1] = { l, v } end
  if me.start then add('Départ', th(me.start)) end
  if me.fin and me.n > 1 and Style.gap(me) ~= '' then add('Écart avec le premier', Style.gap(me)) end
  if d.best then add('Meilleur tour', chrono(d.best) .. (d.bestLap and '  (T' .. d.bestLap .. ')' or ''))
  elseif d.any then add('Meilleur tour', chrono(d.any) .. '  (annulé)') end
  local top = best(list)
  if d.best and top ~= me then add('Écart au record du jour', string.format('+%.3f', (d.best - top.d.best) / 1000)) end
  -- rythme : sans le premier tour ni ceux passes par les stands
  local sum, sq, m = 0, 0, 0
  for k = 2, n do if not d.ins[k] and not d.ins[k - 1] then sum, sq, m = sum + d.laps[k], sq + d.laps[k] ^ 2, m + 1 end end
  if m > 1 then
    add('Tour moyen', chrono(sum / m))
    add('Régularité', string.format('± %.3f s', math.sqrt(math.max(0, sq / m - (sum / m) ^ 2)) / 1000))
  end
  if d.vmax > 50 then add('Vitesse de pointe', math.floor(d.vmax + 0.5) .. ' km/h') end
  add('Arrêts', d.stops == 0 and 'aucun' or d.stops .. '  (' .. string.format('%.1f s', d.pit) .. ' aux stands)')
  add('Pénalités', me.pen > 0 and '+' .. me.pen .. ' s' or 'aucune')
  local w1 = math.min(500 * u, G.w * 0.36)
  for k, c in ipairs(card) do
    local s, y = smooth((G.t - k * 0.04) / 0.3), G.y + (k - 1) * 46 * u
    rect(G.x, y, G.x + w1, y + 42 * u, a(TV.CARD, s))
    G.text(c[1], 20 * u, G.x + 18 * u, y + 9 * u, DIM, s, 'med')
    G.right(c[2], 21 * u, G.x + w1 - 18 * u, y + 8 * u, WHITE, s, 'bold')
  end
  -- tous les tours, sur 4 colonnes au plus
  local x0, w = G.x + w1 + 24 * u, G.w - w1 - 24 * u
  if n == 0 then return G.text('Aucun tour bouclé', 22 * u, x0, G.y + 8 * u, DIM, 1, 'med') end
  local cols = math.min(4, math.ceil(n / math.max(1, math.floor(G.h / (34 * u)))))
  local rows = math.max(math.ceil(n / cols), 1)
  local h, cw = math.min(46 * u, G.h / rows), w / cols
  local size = math.min(20 * u, h * 0.6)
  for k = 1, n do
    local c, q = math.floor((k - 1) / rows), (k - 1) % rows
    local s, x, y = smooth((G.t - 0.1 - q * 0.015 - c * 0.08) / 0.3), x0 + c * cw, G.y + q * h
    local ty, r, t = y + (h - 3 * u - size * 1.25) / 2, x + cw - 8 * u, d.laps[k]
    rect(x, y, r, y + h - 3 * u, a(TV.CARD, s))
    G.right('T' .. k, size * 0.9, x + 52 * u, ty + size * 0.06, DIM, s, 'med')
    G.text(chrono(t), size, x + 66 * u, ty, t == d.best and PURPLE or WHITE, s, 'bold')
    local px = r - 12 * u
    if d.pos[k] then G.right('P' .. d.pos[k], size * 0.9, px, ty + size * 0.06, WHITE, s, 'med'); px = px - 50 * u end
    local note = d.ins[k] and 'STAND' or d.best and t ~= d.best and string.format('+%.1f', (t - d.best) / 1000) or nil
    if note and px - Style.measure(note, size * 0.8, 'med') > x + 76 * u + Style.measure(chrono(t), size, 'bold') then G.right(note, size * 0.8, px, ty + size * 0.13, d.ins[k] and YELLOW or DIM, s, 'med') end
  end
end

local function laps(list) local n = 1 for _, r in ipairs(list) do n = math.max(n, #r.d.laps) end return n end
local function ticks(n) for _, s in ipairs({ 1, 2, 5, 10, 20, 50, 100 }) do if n / s <= 12 then return s end end return 200 end
local function places(G, list)
  local u, N, n = G.u, laps(list), #list
  local x, x2, y, h = G.x + 40 * u, G.x + G.w - 270 * u, G.y + 8 * u, G.h - 48 * u
  local step = n > 1 and h / (n - 1) or 0
  local X, Y = function(k) return x + (x2 - x) * k / N end, function(p) return y + (p - 1) * step end
  rect(G.x, G.y - 14 * u, G.x + G.w, G.y + G.h, a(TV.CARD, 0.7))
  for k = 0, N, ticks(N) do
    ui.drawLine(vec2(X(k), y), vec2(X(k), y + h), rgbm(1, 1, 1, 0.09), 1)
    local t = k == 0 and 'Départ' or 'T' .. k
    G.text(t, 16 * u, X(k) - Style.measure(t, 16 * u, 'med') / 2, y + h + 14 * u, DIM, 1, 'med')
  end
  local shown = N * smooth(G.t / 1.2) -- les courbes avancent avec la course
  local size = math.max(9 * u, math.min(20 * u, step * 0.62))
  local function line(r)
    local me, p = r.i == 0, {}
    if r.start then p[1] = { 0, r.start } end
    for k, v in ipairs(r.d.pos) do if v and not (r.fin and k == #r.d.laps) then p[#p + 1] = { k, v } end end
    if r.fin then p[#p + 1] = { N, r.n } end -- place finale, penalites comprises
    local col = me and WHITE or a(color(r.i), 0.75)
    for k = 2, #p do
      local q, b = p[k - 1], p[k]
      if q[1] < shown then
        local f = math.min(1, (shown - q[1]) / (b[1] - q[1]))
        ui.drawLine(vec2(X(q[1]), Y(q[2])), vec2(X(q[1] + (b[1] - q[1]) * f), Y(q[2] + (b[2] - q[2]) * f)), col, (me and 5 or 2.5) * u)
      end
    end
    local l = p[#p]
    if l and not r.fin and l[1] <= shown then ui.drawCircleFilled(vec2(X(l[1]), Y(l[2])), 5 * u, col, 12) end -- abandon ou encore en piste
  end
  for _, r in ipairs(list) do if r.i ~= 0 then line(r) end end
  local me = mine(list)
  if me then line(me) end
  for k, r in ipairs(list) do
    local ty = Y(k) - size * 0.62
    G.right(tostring(k), size, x - 10 * u, ty, DIM, 1, 'med')
    G.right(tostring(k), size, x2 + 40 * u, ty, r.i == 0 and WHITE or DIM, 1, 'bold')
    G.text(Style.fit(r.name, size, 205 * u, 'bold'), size, x2 + 52 * u, ty, r.fin and (r.i == 0 and WHITE or color(r.i)) or DIM, 1, 'bold')
  end
end

local function pneus(G, list)
  local u, N = G.u, laps(list)
  local h = math.min(40 * u, (G.h - 34 * u) / #list)
  local size, y = math.min(20 * u, h * 0.6), G.y + 28 * u
  local x, x2 = G.x + 330 * u, G.x + G.w - 230 * u
  G.text('TOURS FAITS AVEC CHAQUE TRAIN DE PNEUS', 16 * u, x, G.y, DIM, 1, 'med')
  G.right('ARRÊTS, TEMPS AUX STANDS', 16 * u, G.x + G.w - 18 * u, G.y, DIM, 1, 'med')
  for k, r in ipairs(list) do
    local s, ry = smooth((G.t - k * 0.03) / 0.35), y + (k - 1) * h
    local col, ty = row(G, r, k, G.x, ry, G.w, h - 3 * u, size, s)
    G.text(Style.fit(r.name, size, 245 * u, 'bold'), size, G.x + 66 * u, ty, col, s, 'bold')
    local done = #r.d.laps
    rect(x - 4 * u, ry + 2 * u, x2 + 4 * u, ry + h - 5 * u, a(TV.INK, s), 3 * u)
    for q, t in ipairs(r.d.tyres) do
      local to = r.d.tyres[q + 1] and r.d.tyres[q + 1].at or done
      if to > t.at then
        local c = okH and Hud and Hud.TYRES and Hud.TYRES[t.n] or DIM
        local bx, bx2 = x + (x2 - x) * t.at / N * s, x + (x2 - x) * to / N * s - 3 * u
        rect(bx, ry + 5 * u, bx2, ry + h - 8 * u, a(c, s), 3 * u)
        local label = t.n .. '  ' .. to - t.at
        if Style.measure(label, size * 0.85, 'bold') + 12 * u < bx2 - bx then G.text(label, size * 0.85, bx + 8 * u, ty + size * 0.08, (t.n == 'S' or t.n == 'W') and WHITE or INK, s, 'bold') end
      end
    end
    local d = r.d
    G.right(d.stops == 0 and 'aucun arrêt' or many(d.stops, 'arrêt') .. string.format(', %.1f s', d.pit), size * 0.9, G.x + G.w - 18 * u, ty + size * 0.06, col, s, 'med')
  end
end

local function records(G, list)
  local u, gap = G.u, 28 * G.u
  local w, hh = (G.w - gap) / 2, (G.h - gap) / 2
  for n, p in ipairs(Tableau.records(list, 5)) do
    local x, y = G.x + ((n - 1) % 2) * (w + gap), G.y + math.floor((n - 1) / 2) * (hh + gap)
    local s0 = smooth((G.t - n * 0.06) / 0.3)
    rect(x, y + 4 * u, x + 6 * u, y + 32 * u, a(TV.RED, s0))
    G.text(p[1], 24 * u, x + 18 * u, y + 2 * u, WHITE, s0, 'bold')
    local h = math.min(46 * u, (hh - 44 * u) / 6)
    local size = math.min(21 * u, h * 0.6)
    for k, l in ipairs(p[2]) do
      local s, ry = smooth((G.t - n * 0.06 - k * 0.04) / 0.3), y + 44 * u + (k - 1) * h
      local col, ty = row(G, l.r, l.k, x, ry, w, h - 3 * u, size, s)
      G.right(l.v, size, x + w - 16 * u, ty, l.r.i == 0 and INK or l.col or WHITE, s, 'bold')
      local vx = x + w - 34 * u - Style.measure(l.v, size, 'bold')
      if l.note2 then G.right(l.note2, size * 0.8, vx, ty + size * 0.14, l.r.i == 0 and INK or DIM, s, 'med'); vx = vx - Style.measure(l.note2, size * 0.8, 'med') - 14 * u end
      G.text(Style.fit(l.r.name, size, vx - x - 66 * u, 'bold'), size, x + 66 * u, ty, col, s, 'bold')
    end
  end
end

return { { 'CLASSEMENT', classement }, { 'TA COURSE', course }, { 'TOUR PAR TOUR', places }, { 'PNEUS ET ARRÊTS', pneus }, { 'RECORDS', records } }
