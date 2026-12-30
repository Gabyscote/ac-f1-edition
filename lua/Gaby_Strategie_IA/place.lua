-- Panneaux en course a deplacer a la souris, puis a verrouiller d'un clic droit, comme les fenetres du HUD CMRT.
-- Fenetre « CMRT Settings » ouverte : tous se montrent, meme ceux qui n'ont rien a dire (gabyStrat.placement, pose par le HUD CMRT).
-- Un panneau dessine par ui.onExclusiveHUD demande sa place a M.at(id, largeur, hauteur) ; les vraies fenetres appellent M.window(id, titre).
-- Place gardee : ecart au milieu et au haut de l'ecran, en hauteurs d'ecran (reste juste si l'ecran change).
-- Gabyscote & Claude, 2026
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
-- x : bord gauche (mid : milieu) par rapport au milieu de l'ecran ; w, h : cadre montre pendant le placement (pour un ecran de 1080)
local DEF = {
  course = { x = 160, y = 128, w = 460, h = 190, title = 'TOUR DE FORMATION, GRILLE, PROBLÈMES' },
  feux = { x = 0, y = 350, w = 500, h = 100, mid = true, title = 'FEUX DE DÉPART' },
  centre = { x = 0, y = 200, w = 300, h = 90, mid = true, title = 'FIN DE COURSE, RETOUR' },
  musique = { x = -920, y = 800, w = 372, h = 84, title = 'MUSIQUE' },
}
local ORDER = { 'course', 'feux', 'centre', 'musique' }
local P, drag, seen, clock, last = {}, nil, -10, 0, nil

local function get(id)
  local p = P[id]
  if p then return p end
  local d = DEF[id]
  p = { x = d.x / 1080, y = d.y / 1080, lock = false, real = -10, flash = -10 }
  local txt = ''
  pcall(function() p.store = ac.storage('place.' .. id, ''); txt = p.store:get() end)
  local x, y, l = tostring(txt):match('^(%-?[%d%.]+)|(%-?[%d%.]+)|([01])$')
  if tonumber(x) and tonumber(y) then p.x, p.y, p.lock = tonumber(x), tonumber(y), l == '1' end
  P[id] = p
  return p
end
local function save(p) if p.store then pcall(function() p.store:set(string.format('%.4f|%.4f|%d', p.x, p.y, p.lock and 1 or 0)) end) end end
local function clicked(b) local ok, r = pcall(ui.mouseClicked, b); return ok and r == true end
local function held() local ok, r = pcall(ui.mouseDown); return ok and r == true end
local function right() return ui.MouseButton and clicked(ui.MouseButton.Right) end
local function hint(lock) return lock and 'VERROUILLÉ · clic droit pour déverrouiller' or 'déplace-moi · clic droit pour verrouiller' end
local function line(t, size, x, y, w, col, kind)
  size = size * math.min(1, w / math.max(1, Style.measure(t, size, kind)))
  Style.text(t, size, vec2(x - Style.measure(t, size, kind) / 2, y), col, kind)
end

-- coin haut gauche ou dessiner un panneau de w x h ; la souris le deplace, un clic droit le verrouille
local function box(id, w, h)
  local p, d, e = get(id), DEF[id], ui.windowSize()
  return math.max(0, math.min(e.x - w, e.x / 2 + p.x * e.y - (d.mid and w / 2 or 0))), math.max(0, math.min(e.y - h, p.y * e.y))
end
M.box = box -- la place seule, sans rien prendre a la souris
local function at(id, w, h)
  local p, d, e = get(id), DEF[id], ui.windowSize()
  local x, y = box(id, w, h)
  local ok, m = pcall(ui.mouseLocalPos)
  if ok and m then
    local inside = m.x >= x and m.x <= x + w and m.y >= y and m.y <= y + h
    if inside and right() then p.lock, p.flash = not p.lock, clock; save(p) end
    if inside and not p.lock and not drag and clicked() then drag = { id = id, x = m.x - x, y = m.y - y } end
    if drag and drag.id == id then
      if held() and not p.lock then
        x, y = math.max(0, math.min(e.x - w, m.x - drag.x)), math.max(0, math.min(e.y - h, m.y - drag.y))
        p.x, p.y = (x + (d.mid and w / 2 or 0) - e.x / 2) / e.y, y / e.y
      else drag = nil; save(p) end
    end
  end
  p.box = { x, y, w, h }
  return x, y
end
function M.at(id, w, h) get(id).real = clock; return at(id, w, h) end

local function sample(id, u)
  local d, p = DEF[id], get(id)
  local w, h = d.w * u, d.h * u
  local x, y = at(id, w, h)
  ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), rgbm(0.08, 0.08, 0.1, 0.8), 4 * u)
  ui.drawRect(vec2(x + 1, y + 1), vec2(x + w - 1, y + h - 1), p.lock and rgbm(0.9, 0.2, 0.2, 0.8) or rgbm(1, 1, 1, 0.55), 4 * u, nil, 2)
  line(d.title, 18 * u, x + w / 2, y + h / 2 - 24 * u, w - 20 * u, rgbm(1, 1, 1, 1), 'bold')
  line(hint(p.lock), 13 * u, x + w / 2, y + h / 2 + 4 * u, w - 20 * u, rgbm(1, 1, 1, 0.7), 'med')
end

function M.placing()
  local ok, v = pcall(ac.load, 'gabyStrat.placement')
  v = ok and tonumber(v) or nil
  if v ~= last then if last ~= nil then seen = clock end last = v or 0 end
  return clock - seen < 0.6
end

function M.update(dt) clock = clock + dt; M.on = M.placing() end

local function draw()
  if drag and not held() then local p = get(drag.id); drag = nil; save(p) end
  local u = ui.windowSize().y / 1080
  for _, id in ipairs(ORDER) do
    local p = get(id)
    if clock - p.real > 0.2 then
      if M.on then sample(id, u) end
    elseif clock - p.flash < 1.2 then -- le verrou se dit une seconde sous le panneau
      line(p.lock and 'VERROUILLÉ' or 'DÉVERROUILLÉ', 16 * u, p.box[1] + p.box[3] / 2, p.box[2] + p.box[4] + 6 * u, 400 * u, rgbm(1, 1, 1, 1), 'bold')
    end
  end
end
pcall(function() ui.onExclusiveHUD(function(mode) if mode == 'game' and okS then pcall(draw) end end, true) end)

-- vraie fenetre de l'appli, deja deplacable : meme verrou, meme cadre pendant le placement. A appeler a la fin de son dessin.
function M.window(id, title)
  local ok, w = pcall(ac.accessAppWindow, 'IMGUI_LUA_Strategie IA_' .. id)
  if not ok or not w then return end
  local e, m = ui.windowSize(), ui.mouseLocalPos()
  local lock = w:pinned()
  if m.x >= 0 and m.y >= 0 and m.x <= e.x and m.y <= e.y and right() then lock = not lock; w:setPinned(lock) end
  if not M.on or not okS then return end
  ui.drawRectFilled(vec2(0, 0), e, rgbm(0.08, 0.08, 0.1, 0.8), 4)
  ui.drawRect(vec2(1, 1), vec2(e.x - 1, e.y - 1), lock and rgbm(0.9, 0.2, 0.2, 0.8) or rgbm(1, 1, 1, 0.55), 4, nil, 2)
  line(title, 15, e.x / 2, e.y / 2 - 18, e.x - 16, rgbm(1, 1, 1, 1), 'bold')
  line(hint(lock), 12, e.x / 2, e.y / 2 + 3, e.x - 16, rgbm(1, 1, 1, 0.7), 'med')
end

return M
