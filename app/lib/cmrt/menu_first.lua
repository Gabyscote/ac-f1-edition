-- F1E_CMRT : menu au volant AC F1 Edition (coequipier, ingenieur, radio), dans le style du HUD CMRT
-- Ouvrir / fermer et valider : deux boutons du volant (a assigner une fois, fenetre « CMRT Settings » ouverte).
-- Naviguer : croix directionnelle (D-pad) du volant, lue directement.
local mod = {}
local settings = require('common.settings')
local players = require('common.players')
local colors = settings.colors
local fonts = settings.fonts

local APPNAME = 'CMRT Menu F1'
local RED = rgbm(0.88, 0.02, 0.02, 1)

-- boutons (assignables)
local function btn(id)
  local ok, b = pcall(ac.ControlButton, 'AC F1 Edition/' .. id)
  if ok and b then pcall(function() b:setAlwaysActive(true) end) return b end
  return nil
end
local B = {
  toggle = btn('Menu : ouvrir - fermer'),
  ok = btn('Menu : valider'),
  up = btn('Menu : haut'), down = btn('Menu : bas'), left = btn('Menu : gauche'), right = btn('Menu : droite'),
}

local CATS = {
  { id = 'team', label = 'COÉQUIPIER', items = {
    { 'Laisse-moi passer', 'team', 'swap' }, { 'Garde ta position', 'team', 'hold' }, { 'Ne m\'attaque pas', 'team', 'noatt' },
    { 'Augmente le rythme', 'team', 'push' }, { 'Attaque', 'team', 'attack' }, { 'Course libre', 'team', 'free' } } },
}

local open = false
local col = 0            -- 0 : categories, 1 : options
local cat, item = 1, 1
local seq = math.floor(os.clock() * 1000) % 100000
local flash, flashT = nil, -10
local held = {}          -- direction -> { t, next }
local wasOpen = false
local savedPreset = nil
local lastDpad = {}

local function send(c, a)
  seq = seq + 1
  pcall(ac.store, 'gabyStrat.cmd', seq .. '|' .. c .. '|' .. a)
end

local function stateOf()
  local s = ac.load and ac.load('gabyStrat.menu')
  local o, mate, lvl, vol, voice = 'free', '', '2', '80', '1'
  if type(s) == 'string' then o, mate, lvl, vol, voice = s:match('^([^|]*)|([^|]*)|([^|]*)|([^|]*)|([^|]*)$') end
  return { order = o or 'free', mate = mate or '', level = tonumber(lvl) or 2, vol = tonumber(vol) or 80, voice = voice ~= '0' }
end

-- croix directionnelle : toutes les manettes (volant), avec repetition si on reste appuye
local function dpadDir()
  local dir = nil
  local n = 0
  pcall(function() n = ac.getJoystickCount() end)
  for j = 0, n - 1 do
    local cnt = 0
    pcall(function() cnt = ac.getJoystickDpadsCount(j) end)
    for d = 0, cnt - 1 do
      local v = -1
      pcall(function() v = ac.getJoystickDpadValue(j, d) end)
      if v and v >= 0 then
        if v >= 31500 or v <= 4500 then dir = 'up' elseif v < 13500 then dir = 'right' elseif v <= 22500 then dir = 'down' else dir = 'left' end
      end
    end
  end
  return dir
end
local function pressedDirs(dt)
  local now = Time
  local out = {}
  local d = dpadDir()
  for _, k in ipairs({ 'up', 'down', 'left', 'right' }) do
    local down = d == k
    pcall(function() if B[k] and B[k]:down() then down = true end end)
    local h = held[k]
    if down then
      if not h then held[k] = { t = now, next = now + 0.38 }; out[k] = true
      elseif now >= h.next then h.next = now + 0.14; out[k] = true end
    else held[k] = nil end
  end
  return out
end

local function act()
  local c = CATS[cat]
  local it = c.items[item]
  if not it then return end
  send(it[2], it[3])
  flash = it[1]; flashT = Time
end

local function itemLabel(it, s)
  if it[2] == 'radio' and it[3] == 'level' then return 'Messages : ' .. (s.level == 2 and 'tous' or s.level == 1 and 'importants' or 'coupés') end
  if it[2] == 'radio' and it[3] == 'voice' then return 'Voix : ' .. (s.voice and 'activée' or 'coupée') end
  if it[2] == 'radio' and it[3]:find('vol') then return it[1] .. '   (' .. s.vol .. ' %)' end
  return it[1]
end

local function draw(scale, s, placing)
  local W, H = 340 * scale, 262 * scale
  local head = 26 * scale
  local lw = 118 * scale
  ui.drawRectFilled(vec2(0, 0), vec2(W, head), colors.DARK_BG or rgbm(0.05, 0.05, 0.07, 0.96))
  ui.drawRectFilled(vec2(0, head), vec2(W, H), colors.BG or rgbm(0.1, 0.1, 0.12, 0.94))
  ui.drawRectFilled(vec2(0, 0), vec2(4 * scale, H), RED)
  ui.pushDWriteFont(fonts.archivo_bold)
  ui.dwriteDrawText('MENU F1', 13 * scale, vec2(12 * scale, 5 * scale), RED)
  local sub = CATS[cat].id == 'team' and (s.mate ~= '' and s.mate:upper() or 'PAS DE COÉQUIPIER') or CATS[cat].label
  ui.dwriteDrawText(sub, 13 * scale, vec2(82 * scale, 5 * scale), colors.WHITE)
  -- categories
  for i, c in ipairs(CATS) do
    local y = head + 8 * scale + (i - 1) * 30 * scale
    local sel = i == cat
    if sel then ui.drawRectFilled(vec2(8 * scale, y), vec2(lw, y + 26 * scale), col == 0 and RED or rgbm(1, 1, 1, 0.14)) end
    ui.dwriteDrawText(c.label, 12 * scale, vec2(16 * scale, y + 6 * scale), sel and colors.WHITE or rgbm(1, 1, 1, 0.6))
  end
  ui.popDWriteFont()
  -- options de la categorie
  ui.pushDWriteFont(fonts.archivo_medium)
  local c = CATS[cat]
  for i, it in ipairs(c.items) do
    local y = head + 8 * scale + (i - 1) * 25 * scale
    local sel = col == 1 and i == item
    if sel then ui.drawRectFilled(vec2(lw + 8 * scale, y), vec2(W - 8 * scale, y + 22 * scale), RED) end
    local cur = c.id == 'team' and it[3] == s.order
    local txt = itemLabel(it, s) .. (cur and '  ●' or '')
    ui.dwriteDrawText(txt, 12 * scale, vec2(lw + 14 * scale, y + 4 * scale), sel and colors.WHITE or rgbm(1, 1, 1, cur and 1 or 0.78))
  end
  -- retour d'action
  if flash and Time - flashT < 2.5 then
    ui.dwriteDrawText('✓ ' .. flash, 11 * scale, vec2(14 * scale, H - 20 * scale), rgbm(0.4, 1, 0.5, 1))
  elseif not placing then
    ui.dwriteDrawText('Croix : naviguer · Valider · Ouvrir/fermer', 10 * scale, vec2(14 * scale, H - 18 * scale), rgbm(1, 1, 1, 0.45))
  end
  ui.popDWriteFont()
end

function mod.on_open() end
function mod.on_close() if wasOpen then pcall(ac.disableQuickMenuPitstop, false) end; open = false; wasOpen = false end

function mod.main()
  local scale = LeaderboardScale or 1
  local app_size = vec2(340, 262) * scale
  local placing = F1E_SETTINGS_SEEN and Time - F1E_SETTINGS_SEEN < 0.6

  -- ouvrir / fermer, valider
  local okp = false
  pcall(function() if B.toggle and B.toggle:pressed() then open = not open; col = 0 end end)
  -- menu ouvert : la croix ne pilote plus le menu des stands d'AC (il est coupe), et on remet le preset choisi a la fermeture
  if open ~= wasOpen then
    wasOpen = open
    pcall(ac.disableQuickMenuPitstop, open)
    if open then pcall(function() savedPreset = ac.getSim().currentQuickPitPreset end)
    elseif savedPreset ~= nil then pcall(ac.setCurrentQuickPitPreset, savedPreset); savedPreset = nil end
  end
  pcall(function() okp = B.ok and B.ok:pressed() end)
  if open then
    local p = pressedDirs()
    if col == 0 then
      if p.up then cat = (cat - 2) % #CATS + 1 end
      if p.down then cat = cat % #CATS + 1 end
      if p.right or okp then col = 1; item = 1; okp = false end
      if p.left then open = false end
    else
      local n = #CATS[cat].items
      if p.up then item = (item - 2) % n + 1 end
      if p.down then item = item % n + 1 end
      if p.left then col = 0 end
      if okp or p.right then act() end
    end
  else held = {} end

  if open or placing then
    local s = stateOf()
    draw(scale, s, placing)
    if placing then
      -- assignation des boutons du volant (a la souris, fenetre « CMRT Settings » ouverte)
      local y0 = app_size.y + 4 * scale
      ui.drawRectFilled(vec2(0, y0), vec2(app_size.x, y0 + 128 * scale), rgbm(0.06, 0.06, 0.08, 0.95))
      ui.setCursor(vec2(10, y0 + 6))
      ui.text('Boutons du volant (clique puis appuie sur le bouton) :')
      for _, k in ipairs({ { 'toggle', 'Ouvrir / fermer' }, { 'ok', 'Valider' }, { 'up', 'Haut (facultatif)' }, { 'down', 'Bas (facultatif)' } }) do
        ui.setCursorX(10)
        ui.text(k[2]); ui.sameLine(130)
        if B[k[1]] then pcall(function() B[k[1]]:control(vec2(190, 0)) end) end
      end
    end
  end

  -- menu ferme : la fenetre, invisible, se fait toute petite ; elle ne prend plus la souris a ce qui est dessous
  local shown = open or placing
  pcall(settings.auto_scale_window, shown and app_size + vec2(0, 136 * scale) or vec2(32, 10), APPNAME)
  pcall(settings.auto_place_once, app_size, APPNAME)
  if shown then pcall(settings.lock_app, app_size / 2, app_size, APPNAME, scale) end
end

return mod
