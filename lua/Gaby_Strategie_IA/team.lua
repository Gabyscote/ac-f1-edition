-- Ordres au coequipier : laisser passer, garder sa position, ne pas attaquer, accelerer, attaquer.
-- Agit sur le niveau et l'agressivite de l'IA du coequipier (via le module de stabilite, qui garde la main sur ces valeurs).
-- Gabriel Roger & Claude, 2026
local T = {}

T.mate = -1
T.order = 'free'
T.timer = 0
T.log = {}

local ORDERS = {
  free   = { label = 'Course libre',           reply = 'Compris, je cours librement.' },
  swap   = { label = 'Laisse passer',          reply = 'Compris, je te laisse passer.' },
  hold   = { label = 'Garde ta position',      reply = 'Reçu, on garde les positions.' },
  noatt  = { label = 'N\'attaque pas',         reply = 'OK, je ne t\'attaque pas.' },
  push   = { label = 'Augmente le rythme',     reply = 'Je pousse, je donne tout.' },
  attack = { label = 'Attaque',                reply = 'Compris, j\'attaque !' },
}
T.ORDERS = ORDERS
T.LIST = { 'swap', 'hold', 'noatt', 'push', 'attack', 'free' }

local function mateName()
  local n = T.mate >= 0 and ac.getDriverName(T.mate) or 'Coéquipier'
  return n
end

function T.setMate(i) T.mate = i or -1 end

function T.give(order, Stab)
  if not ORDERS[order] or T.mate < 0 then return end
  T.order = order
  T.timer = 0
  local function fixedReply()
    if T.radio and T.radio.post then T.radio.post(mateName():upper(), ORDERS[order].reply) else pcall(ac.setMessage, 'RADIO · ' .. mateName(), ORDERS[order].reply) end
    if T.radio and T.radio.say then T.radio.say({ 'm_' .. order }) end
  end
  -- reponse libre du coequipier (IA) si disponible, sinon la reponse enregistree
  local aiOk = false
  if T.aiReply then local ok, r = pcall(T.aiReply, order, mateName(), ORDERS[order].label, fixedReply); aiOk = ok and r end
  if not aiOk then fixedReply() end
  T.log[#T.log + 1] = ORDERS[order].label
  if #T.log > 6 then table.remove(T.log, 1) end
  if order == 'free' and Stab then Stab.override[T.mate] = nil end
end

-- ecart (en tours) entre le joueur et le coequipier : > 0 si le coequipier est devant
local function delta()
  local me, m = ac.getCar(0), ac.getCar(T.mate)
  if not me or not m then return 0, nil end
  return (m.lapCount + m.splinePosition) - (me.lapCount + me.splinePosition), m
end

function T.update(dt, sim, Stab, scActive)
  if T.mate < 0 or not Stab or not Stab.override then return end
  local d, m = delta()
  if not m then return end
  T.timer = T.timer + dt
  -- statut de pilote n°1 : si le coequipier te bloque (juste devant) plus de 15 s, l'ecurie lui demande de te laisser passer
  if T.status == 1 and T.order == 'free' and not scActive then
    if d > 0 and d < 0.02 then T.stuck = (T.stuck or 0) + dt else T.stuck = 0 end
    if (T.stuck or 0) > 15 then
      T.stuck = 0
      if T.radio and T.radio.post then T.radio.post('INGÉNIEUR', 'Tu es le pilote n°1 : on demande à ' .. mateName() .. ' de te laisser passer.') end
      T.give('swap', Stab)
    end
  end
  local o = nil
  local close = math.abs(d) < 0.03 -- environ 2,5 s sur un tour de 90 s
  if scActive then o = nil
  elseif T.order == 'swap' then
    if d > 0 and d < 0.05 then o = { level = 0.92, aggr = 0 }        -- devant et proche : il leve le pied
    elseif d <= 0 then                                                -- on est passe : il reste derriere un moment
      o = { level = 0.97, aggr = 0 }
      if T.timer > 25 then T.order = 'hold'; T.timer = 0 end
    elseif T.timer > 40 then T.order = 'free' end                     -- trop loin : ordre abandonne
  elseif T.order == 'hold' then
    if d < 0 and close then o = { level = 0.975, aggr = 0 } end       -- derriere toi : il ne tente rien
  elseif T.order == 'noatt' then
    o = { aggr = 0 }
    if d < 0 and close then o.level = 0.98 end
  elseif T.order == 'push' then
    o = { level = 1.03, aggr = 0.7 }
  elseif T.order == 'attack' then
    o = { level = 1.02, aggr = 1 }
  end
  Stab.override[T.mate] = o
end

-- Boutons configurables dans les commandes de CSP (volant / clavier), si cette version de CSP les gere
local buttons = {}
function T.initButtons()
  if not ac.ControlButton then return end
  for _, k in ipairs(T.LIST) do
    local ok, b = pcall(ac.ControlButton, 'gaby.f1e/Ordre coequipier - ' .. ORDERS[k].label)
    if ok and b then buttons[k] = b end
  end
end
function T.pollButtons(Stab)
  for k, b in pairs(buttons) do
    local ok, p = pcall(function() return b:pressed() end)
    if ok and p then T.give(k, Stab) end
  end
end

-- Fenetre : un bouton par ordre (meme style que les fenetres CMRT : panneau noir, barre d'accent, police Archivo)
local okSty, Sty = pcall(require, 'cmrtstyle')
local function windowPlain(Stab)
  if T.mate < 0 then ui.text('Pas de coéquipier dans cette course.'); return end
  ui.text('Coéquipier : ' .. mateName())
  ui.text('Ordre actuel : ' .. ORDERS[T.order].label)
  ui.separator()
  for _, k in ipairs(T.LIST) do
    if ui.button(ORDERS[k].label, vec2(-0.1, 30)) then T.give(k, Stab) end
  end
end
local function windowStyled(Stab)
  local C = Sty.C
  local W, PAD, RH = 250, 12, 27
  local p0 = ui.getCursor()
  local x0, y0 = p0.x, p0.y
  if T.mate < 0 then
    Sty.panel(x0, y0, W, 46, C.GRAY)
    Sty.text('ORDRES D\'ÉQUIPE', 11, vec2(x0 + PAD, y0 + 6), C.GRAY, 'bold')
    Sty.text('Pas de coéquipier dans cette course', 12, vec2(x0 + PAD, y0 + 23), C.LIGHT, 'med')
    ui.dummy(vec2(W, 46))
    return
  end
  local H = 50 + #T.LIST * RH + 8
  Sty.panel(x0, y0, W, H, C.CYAN)
  Sty.text('ORDRES D\'ÉQUIPE', 11, vec2(x0 + PAD, y0 + 6), C.GRAY, 'bold')
  Sty.text(string.upper(mateName()), 14, vec2(x0 + PAD, y0 + 22), C.WHITE, 'bold')
  local y = y0 + 48
  for _, k in ipairs(T.LIST) do
    local on = T.order == k
    ui.setCursor(vec2(x0 + 6, y))
    local clicked = ui.invisibleButton('##ord_' .. k, vec2(W - 12, RH - 3))
    local hov = ui.itemHovered()
    if on then ui.drawRectFilled(vec2(x0 + 6, y), vec2(x0 + W - 6, y + RH - 3), rgbm(0, 225 / 255, 1, 0.18), 4)
    elseif hov then ui.drawRectFilled(vec2(x0 + 6, y), vec2(x0 + W - 6, y + RH - 3), rgbm(1, 1, 1, 0.08), 4) end
    Sty.mark(x0 + PAD + 5, y + 12, on and 'done' or 'todo')
    Sty.text(ORDERS[k].label, 13, vec2(x0 + PAD + 18, y + 3), (on or hov) and C.WHITE or C.GRAY, on and 'bold' or 'med')
    if clicked then T.give(k, Stab) end
    y = y + RH
  end
  ui.setCursor(vec2(x0, y0))
  ui.dummy(vec2(W, H))
end
function T.window(Stab)
  if okSty and Sty and Sty.panel then
    local ok = pcall(windowStyled, Stab)
    if ok then return end
  end
  windowPlain(Stab)
end

return T
