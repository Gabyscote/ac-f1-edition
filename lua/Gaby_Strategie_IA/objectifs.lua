-- Fenetre « Objectifs » (facon menu des stands) : missions des essais libres + objectifs du week-end et de la saison,
-- avec leur etat en direct. Les objectifs viennent du launcher (f1e_objectifs.ini).
-- Gabriel Roger & Claude, 2026
-- O.launcher : la session vient d'une partie du launcher ; O.career : c'est une carriere (sinon pas d'objectifs du week-end)
local O = { setup = nil, launcher = false, career = false }
local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local list, title, loadedT = {}, '', -99
local Sty = require('cmrtstyle')
local lastH = 0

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
  -- place dans sa classe (endurance) : a = « cible:index des autres voitures de la classe »
  if o.kind == 'cls' then
    local t, ids = tostring(o.a or ''):match('^(%d+):?(.*)$')
    t = tonumber(t); if not t or myPos() <= 0 then return nil end
    local p = 1
    for s in tostring(ids or ''):gmatch('%d+') do local c = ac.getCar(tonumber(s)); if c and (c.racePosition or 99) > 0 and (c.racePosition or 99) < myPos() then p = p + 1 end end
    return p <= t
  end
  if o.kind == 'mate' then local i = tonumber(o.a); local c = i and i >= 0 and ac.getCar(i); return c and myPos() > 0 and myPos() < (c.racePosition or 99) or false end
  return nil
end

-- une ligne a afficher : { k = 'sec' | 'item', text, sub, state }
local function build(rows)
  local pit = false
  do local me = ac.getCar(0); pit = me and me.isInPitlane or false end
  local st = sessType()
  -- la fenetre n'existe que dans la voie des stands : en piste, elle disparait completement
  if not pit then return end
  -- session qui ne vient pas du launcher (partie entre potes, course libre) : rien du tout
  if not O.launcher then return end
  -- programme de l'ingenieur : essais libres
  if st == ac.SessionType.Practice then
    rows[#rows + 1] = { k = 'sec', text = 'PROGRAMME DE L\'INGÉNIEUR' }
    local s = O.setup and O.setup.status and O.setup.status()
    if not s then rows[#rows + 1] = { k = 'item', text = 'Ingénieur aux essais coupé dans le launcher', state = 'info' }
    else
      local names = { 'Tours de référence', 'Valider le nouveau réglage', 'Relais au rythme course (6 tours)' }
      for k = 1, 3 do
        local done = s.done or s.mission > k
        local cur = s.mission == k and not s.done
        local sub = cur and (k < 3 and ('Tours mesurés : ' .. s.laps .. ' / ' .. s.need) or ('Tours du relais : ' .. s.runLaps .. ' / 6')) or nil
        local nm = names[k]
        if k == 2 and (s.iter or 0) >= 1 then nm = 'Valider le réglage ' .. math.min(s.iter, s.maxIter or 2) .. '/' .. (s.maxIter or 2) end
        if cur and s.pending then sub = 'Rentre au stand : réglage prêt' end
        rows[#rows + 1] = { k = 'item', text = nm, sub = sub, state = done and 'done' or (cur and 'cur' or 'todo') }
      end
    end
  end
  -- objectifs du launcher : seulement en carriere
  local cat = nil
  if not O.career then list = {} end
  for _, o in ipairs(list) do
   -- objectifs de saison (classement, confiance, contrat, pieces) : plus affiches, seul le week-end compte
   if not (o.kind == 'season' or o.kind == 'trust' or o.kind == 'contract' or o.kind == 'parts') then
    local c = 'CE WEEK-END'
    if c ~= cat then cat = c; rows[#rows + 1] = { k = 'sec', text = c } end
    local v = live(o)
    local state = v == true and 'ok' or (v == false and 'ko' or 'info')
    if o.kind == 'grid' then state = 'warn' end
    rows[#rows + 1] = { k = 'item', text = o.text, sub = o.b, state = state }
   end
  end
end

function O.draw()
  if os.clock() - loadedT > 5 then loadedT = os.clock(); load() end
  local rows = {}
  build(rows)
  if #rows == 0 then return end
  local FS, PAD, LH = 13, 12, 19
  -- largeur selon le texte le plus long, hauteur selon les lignes
  local w = Sty.measure('OBJECTIFS', 11, 'bold') + 30
  local h = 26
  for _, r in ipairs(rows) do
    local tw = Sty.measure(r.text or '', FS, r.k == 'sec' and 'bold' or 'med') + (r.k == 'item' and 22 or 0)
    if r.sub and r.sub ~= '' then tw = math.max(tw, Sty.measure(r.sub, 11, 'med') + 22) end
    w = math.max(w, tw + 2 * PAD)
    h = h + (r.k == 'sec' and 18 or LH) + ((r.sub and r.sub ~= '') and 14 or 0)
  end
  w = math.min(math.max(w, 230), 520); h = h + 8
  local p0 = ui.getCursor()
  local x0, y0 = p0.x, p0.y
  Sty.panel(x0, y0, w, h, Sty.C.CYAN)
  Sty.text('OBJECTIFS', 11, vec2(x0 + PAD, y0 + 6), Sty.C.GRAY, 'bold')
  if title ~= '' then Sty.text(title, 10, vec2(x0 + PAD + Sty.measure('OBJECTIFS', 11, 'bold') + 10, y0 + 7), Sty.C.LIGHT, 'med') end
  local y = y0 + 26
  for _, r in ipairs(rows) do
    if r.k == 'sec' then
      Sty.text(r.text, 10, vec2(x0 + PAD, y + 2), Sty.C.LIGHT, 'bold'); y = y + 18
    else
      Sty.mark(x0 + PAD + 5, y + 9, r.state)
      local col = (r.state == 'todo' or r.state == 'info') and Sty.C.GRAY or Sty.C.WHITE
      Sty.text(r.text, FS, vec2(x0 + PAD + 18, y), col, 'bold')
      y = y + LH
      if r.sub and r.sub ~= '' then Sty.text(r.sub, 11, vec2(x0 + PAD + 18, y - 3), Sty.C.LIGHT, 'med'); y = y + 14 end
    end
  end
  ui.dummy(vec2(w, h))
end

return O
