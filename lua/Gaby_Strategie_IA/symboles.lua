-- Symboles des touches, les memes que dans le launcher (app/ui/js/composants/symboles.js) : palette, molette, bouton rond, croix, touche du clavier, manette.
-- Gabyscote & Claude, 2026
--   local Sym = require('symboles')
--   Sym.configure(cfg)                       cfg : f1e_ia.ini ; FORMES = dessin de chaque bouton, choisi ou devine par le launcher
--   local s = Sym.of('GEARUP')               symbole de la touche d'une action (section de controls.ini) ; nil si elle n'en a pas
--   Sym.draw(s, x, y, taille, couleur)       dessine, coin haut gauche en x, y ; rend la largeur
--   Sym.row({ s, 'Avancer' }, taille, x, y)  symboles et textes a la suite, centres sur x ; Sym.width(...) pour la largeur
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local shapes, ini = {}, nil

local VK = { [8] = 'Retour arr.', [9] = 'Tab', [13] = 'Entrée', [16] = 'Maj', [17] = 'Ctrl', [18] = 'Alt', [19] = 'Pause', [27] = 'Échap', [32] = 'Espace', [33] = 'Page haut', [34] = 'Page bas', [35] = 'Fin', [36] = 'Début', [45] = 'Inser', [46] = 'Suppr',
  [106] = 'Num *', [107] = 'Num +', [109] = 'Num -', [110] = 'Num .', [111] = 'Num /' }
local ARROW = { [37] = 0, [38] = 1, [39] = 2, [40] = 3 }
function M.keyName(k)
  if VK[k] then return VK[k] end
  if k >= 48 and k <= 57 or k >= 65 and k <= 90 then return string.char(k) end
  if k >= 96 and k <= 105 then return 'Num ' .. (k - 96) end
  if k >= 112 and k <= 135 then return 'F' .. (k - 111) end
  return 'Touche ' .. k
end
local PAD = { LSHOULDER = 'LB', RSHOULDER = 'RB', BACK = 'Back', START = 'Start', LTHUMB_PRESS = 'L3', RTHUMB_PRESS = 'R3' }
local DPAD = { DPAD_LEFT = 0, DPAD_UP = 1, DPAD_RIGHT = 2, DPAD_DOWN = 3 }
local PADCOL = { A = rgbm(0.36, 0.75, 0.29, 1), B = rgbm(0.89, 0.28, 0.24, 1), X = rgbm(0.25, 0.55, 0.88, 1), Y = rgbm(0.94, 0.72, 0.16, 1) }

-- symboles tout prets
function M.key(k) return ARROW[k] and { t = 'key', a = ARROW[k] } or { t = 'key', n = M.keyName(k) } end
function M.pad(x) return DPAD[x] and { t = 'croix', a = DPAD[x] } or { t = 'pad', n = PAD[x] or x } end

function M.configure(cfg)
  shapes, ini = {}, nil
  for j, b, f in tostring(cfg and cfg.FORMES or ''):gmatch('(%d+):(%d+):([%a%-]+)') do shapes[j .. ':' .. b] = f end
end
local function get(sect, key)
  if ini == nil then local ok, c = pcall(ac.INIConfig.controlsConfig); ini = ok and c or false end
  if not ini then return '' end
  local ok, v = pcall(ini.get, ini, sect, key, '')
  return ok and v ~= nil and tostring(v) or ''
end
-- 'WHEEL', 'X360' ou 'KEYBOARD'
function M.method() local m = get('HEADER', 'INPUT_METHOD'); return m ~= '' and m or 'WHEEL' end
-- def : touche du clavier de l'appli quand l'action n'est pas encore dans controls.ini
function M.of(sect, def)
  local m = M.method()
  if m == 'X360' then
    local x = get(sect, 'XBOXBUTTON')
    if x ~= '' and (PAD[x] or DPAD[x] or PADCOL[x]) then return M.pad(x) end
  elseif m == 'WHEEL' then
    local b, j = tonumber(get(sect, 'BUTTON')) or -1, math.max(0, tonumber(get(sect, 'JOY')) or 0)
    if b >= 0 then
      local s, m = { t = shapes[j .. ':' .. b] or 'rond', n = tostring(b + 1) }, tonumber(get(sect, 'BUTTON_MODIFICATOR')) or -1
      if m >= 0 then s.avec = { t = shapes[j .. ':' .. m] or 'rond', n = tostring(m + 1) } end -- bouton a garder enfonce
      return s
    end
    if (tonumber(get(sect, '__CM_POV')) or -1) >= 0 then return { t = 'croix', a = tonumber(get(sect, '__CM_POV_DIR')) or 0 } end
  end
  local k = get(sect, 'KEY')
  local n = tonumber(k) or -1
  if n > 0 then return M.key(n) end
  return k == '' and get(sect, 'BUTTON') == '' and def and M.key(def) or nil
end

-- ---------- dessin, dans un carre de 32 ----------
local function capText(s) return s.t == 'key' and 0.44 or 0.42 end
function M.width(s, size)
  if type(s) == 'string' then return Style.measure(s, size * 0.66, 'med') end
  if s.avec then return size * 2 + Style.measure('+', size * 0.66, 'med') + size * 0.2 end
  if (s.t == 'key' or s.t == 'pad' and not PADCOL[s.n]) and s.n then return math.max(size * 0.84, Style.measure(s.n, size * capText(s), 'bold') + size * 0.5) end
  return size
end
local function arc(x, y, r, a, b, col, w)
  local n, prev = 14, nil
  for i = 0, n do
    local t = math.rad(a + (b - a) * i / n)
    local p = vec2(x + math.cos(t) * r, y + math.sin(t) * r)
    if prev then ui.drawLine(prev, p, col, w) end
    prev = p
  end
end
local function centered(t, size, x, y, col) Style.text(t, size, vec2(x - Style.measure(t, size, 'bold') / 2, y - size * 0.6), col, 'bold') end
local function triangle(x, y, r, dir, col) -- dir : 0 gauche, 1 haut, 2 droite, 3 bas
  local d = math.rad(({ [0] = 180, 270, 0, 90 })[dir])
  local function p(a) return vec2(x + math.cos(d + a) * r, y + math.sin(d + a) * r) end
  ui.drawTriangleFilled(p(0), p(2.2), p(-2.2), col)
end
function M.draw(s, x, y, size, col)
  col = col or Style.C.WHITE
  local k, w = size / 32, M.width(s, size)
  if type(s) == 'string' then Style.text(s, size * 0.66, vec2(x, y + size * 0.13), col, 'med') return w end
  if s.avec then
    M.draw(s.avec, x, y, size, col)
    M.draw('+', x + size * 1.1, y, size, col)
    M.draw({ t = s.t, n = s.n }, x + w - size, y, size, col)
    return w
  end
  local function P(px, py) return vec2(x + px * k, y + py * k) end
  local soft = Style.fade(col, 0.55)
  if s.t == 'palette-g' or s.t == 'palette-d' then
    local g = s.t == 'palette-g'
    local function X(px) return g and px or 32 - px end
    local prev
    for i = 0, 16 do -- la palette, en tranches ; elle depasse derriere le volant
      local u = i / 16 * 2 - 1
      local py, out, inn = 16 + u * 12.7, 20.5 - 17 * math.sqrt(math.max(0, 1 - u * u)) ^ 0.8, 18.4 + 2.1 * u * u
      if prev then ui.drawQuadFilled(P(X(prev[2]), prev[1]), P(X(prev[3]), prev[1]), P(X(inn), py), P(X(out), py), col) end
      prev = { py, out, inn }
    end
    local a = nil
    for i = 0, 12 do local u = i / 12 * 2 - 1; local p = P(X(23.4 + 5.6 * u * u), 16 + 14 * u); if a then ui.drawLine(a, p, soft, 2.6 * k) end a = p end
  elseif s.t == 'molette-moins' or s.t == 'molette-plus' then
    for i = 0, 17 do arc(x + 16 * k, y + 17.5 * k, 9.5 * k, i * 20, i * 20 + 12, col, 2 * k) end
    centered(s.n, 11 * k, x + 16 * k, y + 17.5 * k, col)
    arc(x + 16 * k, y + 17.5 * k, 13.5 * k, 222, 318, col, 2.2 * k)
    local g = s.t == 'molette-moins'
    ui.drawTriangleFilled(P(g and 3.6 or 28.4, 9.9), P(g and 10.9 or 21.1, 9.6), P(g and 6.7 or 25.3, 3.4), col)
  elseif s.t == 'croix' then
    ui.drawRectFilled(P(12, 3.5), P(20, 28.5), Style.fade(col, 0.28), 1.5 * k)
    ui.drawRectFilled(P(3.5, 12), P(12, 20), Style.fade(col, 0.28), 1.5 * k)
    ui.drawRectFilled(P(20, 12), P(28.5, 20), Style.fade(col, 0.28), 1.5 * k)
    local r = ({ [0] = { 3.5, 12, 13, 20 }, { 12, 3.5, 20, 13 }, { 19, 12, 28.5, 20 }, { 12, 19, 20, 28.5 } })[s.a]
    if r then ui.drawRectFilled(P(r[1], r[2]), P(r[3], r[4]), col, 1.5 * k) end
  elseif s.t == 'key' then
    local a, b = vec2(x, y + 2.5 * k), vec2(x + w, y + 29.5 * k)
    if s.a then b = vec2(x + size, y + 29.5 * k) end
    ui.drawRect(a, b, col, 5 * k, nil, 1.6 * k)
    ui.drawLine(vec2(a.x + 3 * k, b.y - 1.2 * k), vec2(b.x - 3 * k, b.y - 1.2 * k), col, 3 * k)
    if s.a then triangle(x + size / 2, y + 15 * k, 7 * k, s.a, col) else centered(s.n, size * 0.44, x + w / 2, y + 15 * k, col) end
  elseif s.t == 'pad' and PADCOL[s.n] then
    ui.drawCircleFilled(P(16, 16), 13 * k, PADCOL[s.n], 28)
    centered(s.n, 16 * k, x + 16 * k, y + 16 * k, rgbm(0.04, 0.05, 0.06, 1))
  elseif s.t == 'pad' then
    ui.drawRect(vec2(x, y + 4 * k), vec2(x + w, y + 28 * k), col, 12 * k, nil, 1.8 * k)
    centered(s.n, size * 0.42, x + w / 2, y + 16 * k, col)
  else
    ui.drawCircle(P(16, 16), 12.5 * k, col, 28, 2 * k)
    centered(s.n or '', 14 * k, x + 16 * k, y + 16 * k, col)
  end
  return w
end
-- textes et symboles a la suite ; un nombre = un espace (en part de la taille)
local function gap(p) return type(p) == 'number' and p end
function M.rowWidth(parts, size)
  local w = 0
  for i, p in ipairs(parts) do w = w + (gap(p) and p * size or M.width(p, size) + (i < #parts and size * 0.28 or 0)) end
  return w
end
function M.row(parts, size, x, y, col, textCol)
  local px = x - M.rowWidth(parts, size) / 2
  for i, p in ipairs(parts) do
    if gap(p) then px = px + p * size
    else px = px + M.draw(p, px, y, size, type(p) == 'string' and textCol or col) + (i < #parts and size * 0.28 or 0) end
  end
end
M.ok = okS
return M
