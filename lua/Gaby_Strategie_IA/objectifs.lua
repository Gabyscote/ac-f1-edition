-- Fenetre « Objectifs » (facon menu des stands) : missions des essais libres + objectifs du week-end et de la saison,
-- avec leur etat en direct. Les objectifs viennent du launcher (f1e_objectifs.ini).
-- Gabriel Roger & Claude, 2026
local O = { setup = nil }
local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local list, title, loadedT = {}, '', -99
local RED, GREEN, GREY, WHITE, YEL = rgbm(0.88, 0.02, 0.02, 1), rgbm(0.3, 0.9, 0.45, 1), rgbm(0.65, 0.65, 0.7, 1), rgbm(1, 1, 1, 1), rgbm(1, 0.8, 0.1, 1)

local function load()
  list, title = {}, ''
  local f = io.open(APP_DIR .. '/f1e_objectifs.ini', 'r')
  if not f then return end
  for line in f:lines() do
    local k, v = line:match('^(%w+)=(.*)$')
    if k == 'TITLE' then title = v
    elseif k == 'O' then
      local kind, txt, a, b = v:match('^([^|]*)|([^|]*)|?([^|]*)|?(.*)$')
      if kind then list[#list + 1] = { kind = kind, text = txt, a = a, b = b } end
    end
  end
  f:close()
end

local function sessType()
  local ok, ses = pcall(ac.getSession, ac.getSim().currentSessionIndex)
  return ok and ses and ses.type
end
local function myPos()
  local me = ac.getCar(0)
  return me and me.racePosition or 0
end
local function carByName(n)
  local sim = ac.getSim()
  n = tostring(n or ''):lower()
  for i = 1, sim.carsCount - 1 do local d = (ac.getDriverName(i) or ''):lower(); if d ~= '' and (d == n or d:find(n, 1, true)) then return i end end
  return nil
end

-- etat en direct d'un objectif : true (tenu), false (rate pour l'instant), nil (pas mesurable)
local function live(o)
  local race = sessType() == ac.SessionType.Race
  if not race then return nil end
  if o.kind == 'top' then local t = tonumber(o.a); return t and myPos() > 0 and myPos() <= t or false end
  if o.kind == 'beat' then local i = carByName(o.a); local c = i and ac.getCar(i); return c and myPos() > 0 and myPos() < (c.racePosition or 99) or false end
  if o.kind == 'mate' then local i = tonumber(o.a); local c = i and i >= 0 and ac.getCar(i); return c and myPos() > 0 and myPos() < (c.racePosition or 99) or false end
  return nil
end

local function line(icon, col, text, sub)
  ui.pushFont(ui.Font.Main)
  ui.textColored(icon .. ' ' .. text, col)
  ui.popFont()
  if sub and sub ~= '' then ui.pushFont(ui.Font.Small); ui.textColored('     ' .. sub, GREY); ui.popFont() end
end

function O.draw()
  if os.clock() - loadedT > 5 then loadedT = os.clock(); load() end
  local p0 = ui.getCursor()
  ui.drawRectFilled(vec2(0, 0), ui.windowSize(), rgbm(0.04, 0.04, 0.06, 0.88))
  ui.drawRectFilled(vec2(0, 0), vec2(ui.windowSize().x, 4), RED)
  ui.setCursor(p0 + vec2(8, 8))
  ui.beginGroup()
  ui.pushFont(ui.Font.Title); ui.text('OBJECTIFS'); ui.popFont()
  if title ~= '' then ui.textColored(title, GREY) end
  ui.offsetCursorY(6)
  -- essais libres : missions de l'ingenieur
  local st = sessType()
  if st == ac.SessionType.Practice then
    ui.textColored('ESSAIS LIBRES · PROGRAMME DE L\'INGÉNIEUR', RED)
    local s = O.setup and O.setup.status and O.setup.status()
    if not s then ui.textColored('Ingénieur aux essais coupé dans le launcher.', GREY)
    else
      local names = { 'Tours de référence', 'Valider le nouveau réglage', 'Relais au rythme course (6 tours)' }
      for k = 1, 3 do
        local done = s.done or s.mission > k
        local cur = s.mission == k and not s.done
        local sub = cur and (k < 3 and ('Tours mesurés : ' .. s.laps .. ' / ' .. s.need) or ('Tours du relais : ' .. s.runLaps .. ' / 6')) or nil
        if cur and s.pending then sub = 'Rentre au stand : réglage prêt' end
        line(done and '✓' or (cur and '▸' or '○'), done and GREEN or (cur and WHITE or GREY), names[k], sub)
      end
    end
    ui.offsetCursorY(6)
  end
  -- objectifs du launcher
  local cat = nil
  for _, o in ipairs(list) do
    local c = (o.kind == 'season' or o.kind == 'trust' or o.kind == 'contract' or o.kind == 'parts') and 'SAISON' or 'CE WEEK-END'
    if c ~= cat then cat = c; ui.offsetCursorY(4); ui.textColored(c, RED) end
    local v = live(o)
    local icon, col = '•', WHITE
    if v == true then icon, col = '✓', GREEN elseif v == false then icon, col = '✗', YEL end
    if o.kind == 'grid' then icon, col = '!', YEL end
    line(icon, col, o.text, o.b)
  end
  if #list == 0 and st ~= ac.SessionType.Practice then ui.textColored('Pas d\'objectif particulier pour cette course.', GREY) end
  ui.endGroup()
end

return O
