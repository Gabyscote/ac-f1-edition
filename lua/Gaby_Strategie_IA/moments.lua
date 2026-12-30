-- Moments forts : tes depassements et tes accrochages notes pendant la course, a revoir dans le replay.
-- Gabyscote & Claude, 2026
--
-- Le replay d'AC compte en images et peut perdre son debut (taille limitee) : un moment ne peut pas etre range par numero d'image.
-- On enregistre donc dans le replay lui-meme (ac.ReplayStream) le numero de la course et une horloge. Pour revoir un moment, on saute
-- a l'image estimee, on relit l'horloge et on corrige. Ca marche juste apres la course comme dans un replay rouvert plus tard.
-- Un fichier par course dans data/moments, lu par le launcher (app/lib/moments.js), qui peut demander un moment precis (ouvrir.json).
local M = {}

local C = {
  start = 25,          -- s apres le depart : avant, une seule ligne « Depart » avec les places gagnees ou perdues
  hold = 3,            -- s devant l'autre voiture pour que le depassement compte
  gap = 6,             -- m d'avance minimum a ce moment-la
  slow = 60,           -- km/h : plus lente que ca, et bien plus lente que l'autre : en difficulte, ce n'est pas un depassement
  merge = 4,           -- s : contacts plus proches que ca = un seul accrochage
  after = 20,          -- s : places perdues comptees avec l'accrochage
  touch = 1.5,         -- m/s d'ecart : en dessous, simple frottement, rien n'est note
  contact = 5, big = 10, -- m/s d'ecart : contact, gros choc (memes seuils que les penalites)
  wall = 65,           -- km/h perdus en un quart de seconde contre un mur (une F1 qui freine a fond en perd une cinquantaine)
  lead = { start = 4, pass = 7, lost = 7, hit = 6, wall = 6, spin = 6, finish = 8 }, -- s montrees avant le moment
}
M.config = C
local DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/data/moments'

M.cfg = nil
M.place = nil -- function(sim, s) -> secteur, virage, nom, texte (direction.lua)
local S = nil     -- course suivie, ou relue depuis son fichier
local seek = nil  -- moment demande, en cours de recherche dans le replay
local lastId = 0

-- repere enregistre a chaque image du replay
local mark = nil
pcall(function()
  mark = ac.ReplayStream({ key = ac.StructItem.key('acPaddockMoments'), id = ac.StructItem.int32(), t = ac.StructItem.float() })
end)

local function stuck(v, other) return v < C.slow and v < other * 0.6 end
local function floor(x) return math.floor(x + 0.5) end
local function str(s) return '"' .. tostring(s or ''):gsub('[%c"\\]', ' ') .. '"' end
local function clsOf(i) local s = tostring(M.cfg and M.cfg.CLS or ''); return s:sub(i + 1, i + 1) end
local function nameOf(i) return tostring(ac.getDriverName(i) or ('Voiture ' .. i)) end

-- ---------- fichier ----------
local function save()
  if not S or S.read or not S.dirty or #S.list == 0 then return end
  S.dirty = false
  local l = {}
  for k, m in ipairs(S.list) do
    local w = {}
    for j, n in ipairs(m.with or {}) do w[j] = str(n) end
    l[k] = '{"k":' .. str(m.k) .. ',"t":' .. string.format('%.2f', m.t) .. ',"lap":' .. m.lap .. ',"where":' .. str(m.where) .. ',"with":[' .. table.concat(w, ',') .. ']'
      .. (m.pos and ',"pos":' .. m.pos or '') .. (m.from and ',"from":' .. m.from or '') .. (m.sev and ',"sev":' .. m.sev or '') .. (m.lost and ',"lost":' .. m.lost or '') .. '}'
  end
  io.createDir(DIR)
  io.save(DIR .. '/' .. S.id .. '.json', '{"v":1,"id":' .. S.id .. ',"track":' .. str(ac.getTrackID()) .. ',"layout":' .. str(ac.getTrackLayout()) .. ',"car":' .. str(ac.getCarID(0))
    .. ',"cat":' .. str(M.cfg and M.cfg.CAT) .. ',"marks":' .. (mark and 1 or 0) .. ',"clock":' .. floor(S.t) .. ',"list":[' .. table.concat(l, ',\n') .. ']}')
end
M.save = function() pcall(save) end

-- cfg : reglages du launcher ; nil = partie qui ne vient pas d'AC Paddock. Appele au debut de chaque seance.
function M.configure(cfg)
  M.save()
  S, seek = nil, nil
  M.cfg = cfg
end

local function begin(sim)
  lastId = math.max(os.time(), lastId + 1)
  S = { id = lastId, idx = sim.currentSessionIndex, t = 0, list = {}, cars = {}, pairs = {}, v = {}, dirty = false }
end

-- ---------- pendant la course ----------
local function add(sim, me, k, t, o)
  o = o or {}
  local ok, _, _, _, where = pcall(M.place or error, sim, (o.s or me.splinePosition or 0) % 1)
  local m = { k = k, t = math.max(0, t), lap = (me.lapCount or 0) + 1, where = o.where or ok and where or '', with = o.with, pos = o.pos, from = o.from, sev = o.sev, lost = o.lost }
  S.list[#S.list + 1] = m
  table.sort(S.list, function(a, b) return a.t < b.t end)
  S.dirty = true
  return m
end

-- avancement en tours depuis le depart, deroule : le compteur de tours et la position ne changent pas toujours sur la meme image
local function follow(i, c)
  local s = (c.splinePosition or 0) % 1
  local st = S.cars[i]
  local n = Retour and Retour.laps(i, c) or c.lapCount or 0
  if not st then st = { p = n + (n <= 0 and s > 0.5 and s - 1 or s), s = s }; S.cars[i] = st; return st end
  local d = s - st.s
  if d > 0.5 then d = d - 1 elseif d < -0.5 then d = d + 1 end
  st.jump = math.abs(d) > 0.03 -- remise en piste ou retour aux stands
  st.p = st.jump and n + s or st.p + d
  st.s = s
  return st
end

-- dernier accrochage ou tete-a-queue recent : les places perdues juste apres vont avec
local function lastTrouble()
  for k = #S.list, 1, -1 do
    local m = S.list[k]
    if S.t - m.t > C.after then return nil end
    if m.k == 'hit' or m.k == 'wall' or m.k == 'spin' then return m end
  end
end

local function watch(sim, me, L)
  local mine, my = clsOf(0), follow(0, me)
  local ghost = tonumber(M.cfg.MPGHOST or -1) or -1
  local out = me.isInPitlane or me.isInPit
  local place, swaps = 1, {}
  for i = 1, sim.carsCount - 1 do
    local c = i ~= ghost and clsOf(i) == mine and ac.getCar(i)
    if c and c.isActive ~= false then
      local st = follow(i, c)
      local gap = (my.p - st.p) * L -- + : je suis devant
      if gap < 0 then place = place + 1 end
      local p = S.pairs[i]
      if not p or out or my.jump or st.jump or c.isInPitlane or c.isInPit or c.isRaceFinished then
        S.pairs[i] = { front = gap > 0 }
      elseif (gap > 0) == p.front then p.at = nil
      else
        if not p.at then p.at, p.s, p.lap, p.v, p.mv = S.t, my.s, me.lapCount, c.speedKmh, me.speedKmh end
        if S.t - p.at >= C.hold and math.abs(gap) >= C.gap then
          swaps[#swaps + 1] = { i = i, at = p.at, s = p.s, won = gap > 0, v = p.v, mv = p.mv }
          S.pairs[i] = { front = gap > 0 }
        end
      end
    end
  end
  S.place = place
  if not S.green or S.t - S.green < C.start then return end
  if not S.started then
    S.started = true
    add(sim, me, 'start', S.green, { from = S.grid, pos = place, where = '' })
    return
  end
  for _, w in ipairs(swaps) do
    if w.at >= S.green + C.start - C.hold then
      if w.won then
        if not stuck(w.v, w.mv) then add(sim, me, 'pass', w.at, { with = { nameOf(w.i) }, s = w.s, pos = place }) end
      else
        local m = lastTrouble()
        if m then m.lost = (m.lost or 0) + 1; S.dirty = true
        elseif stuck(w.mv, w.v) then add(sim, me, 'spin', w.at, { s = w.s, lost = 1 })
        else add(sim, me, 'lost', w.at, { with = { nameOf(w.i) }, s = w.s, pos = place }) end
      end
    end
  end
end

-- choc contre un mur : la voiture touche quelque chose qui n'est pas une voiture et perd d'un coup beaucoup de vitesse
local function watchWall(sim, me)
  S.v[#S.v + 1] = { S.t, me.speedKmh }
  while #S.v > 1 and S.t - S.v[1][1] > 0.25 do table.remove(S.v, 1) end
  if S.wallT and S.t - S.wallT > 0.4 then S.wallT = nil end
  if S.wallT and S.v[1][2] - me.speedKmh > C.wall then
    S.wallT = nil
    local m = lastTrouble()
    if m and S.t - m.t < C.merge then if (m.sev or 0) < 3 then m.sev = 3; S.dirty = true end
    else add(sim, me, 'wall', S.t, { sev = 3 }) end
  end
end

-- contact signale par le jeu, pour n'importe quelle voiture (meme convention que onContact : collidedWith = numero + 1)
-- retour en arriere : on oublie les ecarts d'avant, sinon les places reprises compteraient comme des depassements
function M.jump() if S and not S.read then S.cars, S.pairs, S.v, S.wallT = {}, {}, {}, nil end end
function M.contact(ci)
  if Retour and Retour.on or not S or S.read or not S.green or S.done then return end
  local sim = ac.getSim()
  if sim.isReplayActive then return end
  local me, a = ac.getCar(0), ac.getCar(ci)
  if not me or not a then return end
  local other = (a.collidedWith or 0) - 1
  if ci ~= 0 then if other ~= 0 then return end; other = ci end
  if other <= 0 then S.wallT = S.t; return end
  local o = ac.getCar(other)
  if not o then return end
  local rel = (me.velocity - o.velocity):length()
  if rel < C.touch then return end
  local sev, name, m = rel >= C.big and 3 or rel >= C.contact and 2 or 1, nameOf(other), lastTrouble()
  if m and m.k == 'hit' and S.t - (m.last or m.t) < C.merge then
    m.last = S.t
    if sev > m.sev then m.sev = sev; S.dirty = true end
    for _, n in ipairs(m.with) do if n == name then return end end
    m.with[#m.with + 1] = name; S.dirty = true
    return
  end
  m = add(sim, me, 'hit', S.t, { with = { name }, sev = sev })
  m.last = S.t
end
pcall(function() ac.onCarCollision(-1, function(ci) pcall(M.contact, ci) end) end)

local function live(dt, sim)
  if not M.cfg or sim.isPaused then return end
  if S and (S.read or S.idx ~= sim.currentSessionIndex) then M.save(); S = nil end
  local ses = ac.getSession(sim.currentSessionIndex)
  if not ses or ses.type ~= ac.SessionType.Race then
    if mark then mark.id = 0 end
    return
  end
  if not S then begin(sim) end
  S.t = S.t + dt
  if mark then mark.id, mark.t = S.id, S.t end
  local me = ac.getCar(0)
  if not me or S.done then return end
  if not S.green then
    if sim.isSessionStarted and not (Formation and Formation.pending()) then S.green, S.grid = S.t, S.place
    else S.cars, S.pairs = {}, {} end -- le jeu pose encore les voitures sur la grille : l'avancement se compte depuis le depart
  end
  local lap = me.lapCount
  watch(sim, me, (sim.trackLengthM or 0) > 500 and sim.trackLengthM or 5000)
  if S.green then watchWall(sim, me) end
  if me.isRaceFinished and S.green then
    S.done = true
    add(sim, me, 'finish', S.t, { pos = S.place, where = '' }).lap = lap
    M.save()
  elseif lap ~= S.lap then S.lap = lap; M.save() end -- une fois par tour : rien n'est ecrit au milieu d'une bagarre
end

-- ---------- dans le replay ----------
local function read(id)
  local raw = io.load(DIR .. '/' .. id .. '.json', nil)
  local ok, d = pcall(JSON.parse, raw or '')
  return ok and type(d) == 'table' and type(d.list) == 'table' and { id = id, read = true, t = d.clock or 0, list = d.list, done = true } or nil
end

-- demande : S.list[k]. Le replay s'ouvre si besoin, puis on cherche l'image.
function M.show(k)
  local m = S and S.list[k]
  if not m then return end
  M.current, M.note = k, ''
  seek = { id = S.id, t = math.max(0, m.t - (C.lead[m.k] or 6)), n = 0, wait = 3 }
  if not mark then seek = nil; M.note = 'Cette version de CSP n\'enregistre pas les repères : avance dans le replay à la main.'; return end
  if not ac.getSim().isReplayActive then
    -- si le jeu refuse, la recherche reste en attente et part des que le replay est ouvert
    pcall(function() ac.tryToToggleReplay(true) end)
    M.note = 'Ouvre le replay de la course : il se placera tout seul au bon moment.'
  end
end

-- pour le resume TV (resume.lua) : se placer a un instant de la course, savoir ou en est le replay
function M.moments() return S and mark and S.list end
function M.goTo(t) M.arrived = false; seek = { id = S.id, t = t, n = 0, wait = 3 } end
function M.seeking() return seek ~= nil end
function M.clock() return S and mark and mark.id == S.id and mark.t or nil end

-- une etape de recherche ; true = termine. lo et hi : images connues trop tot et trop tard
local function step(sim)
  local n, cur, ms = sim.replayFrames or 0, sim.replayCurrentFrame or 0, sim.replayFrameMs or 0
  if n < 2 then return false end
  if ms <= 0 then ms = 30 end
  seek.lo, seek.hi = seek.lo or -1, seek.hi or n
  local id, d = mark.id or 0, seek.t - (mark.t or 0)
  if id == seek.id and math.abs(d) < 0.2 then return true end
  seek.n = seek.n + 1
  if id == seek.id and d > 0 or id < seek.id then seek.lo = math.max(seek.lo, cur) else seek.hi = math.min(seek.hi, cur) end
  if seek.hi - seek.lo <= 1 or seek.n > 40 then
    -- plus d'image entre les deux : le debut du replay a ete efface, ou la course n'est pas dans ce replay
    if id == seek.id then M.note = math.abs(d) > 3 and 'Ce moment n\'est plus dans le replay : son début a été effacé.' or ''
    else M.note = 'Ce replay ne contient pas cette course.' end
    return true
  end
  local f = id == seek.id and floor(cur + d * 1000 / ms) or floor((seek.lo + seek.hi) / 2)
  f = math.max(seek.lo + 1, math.min(seek.hi - 1, f))
  -- l'estimation retombe sur l'image affichee : on y est, a une image pres
  if f == cur then return true end
  ac.setReplayPosition(f, 0)
  return false
end

local function replay(sim)
  M.save()
  if not mark then return end
  -- replay ouvert depuis le launcher ou Content Manager : on retrouve la course par le numero enregistre dedans
  if not S and (mark.id or 0) > 0 and M.tried ~= mark.id then M.tried = mark.id; S = read(mark.id) end
  if not M.asked and sim.isReplayOnlyMode then
    M.asked = true
    local ok, d = pcall(JSON.parse, io.load(DIR .. '/ouvrir.json', nil) or '')
    -- demande recente seulement : un replay ouvert plus tard depuis Content Manager commence normalement
    if ok and type(d) == 'table' and math.abs(os.time() - (tonumber(d.at) or 0)) < 900 then
      S = read(d.id) or S
      if S and S.id == d.id and tonumber(d.tv) == 1 then M.tvAsked = true
      elseif S and S.id == d.id and (tonumber(d.k) or 0) > 0 then M.show(d.k) end
    end
  end
  if S and not M.opened then M.opened = true; pcall(function() ac.setWindowOpen('moments', true) end) end
  if not seek then return end
  -- le repere relu est celui de l'image affichee : on laisse passer quelques images entre deux sauts
  seek.wait = seek.wait - 1
  if seek.wait > 0 then return end
  seek.wait = 3
  if seek.n == 0 then M.note = '' end
  if step(sim) then M.arrived = mark.id == seek.id and math.abs((mark.t or 0) - seek.t) < 3; seek = nil; pcall(ac.focusCar, 0) end
end

function M.update(dt, sim)
  if sim.isReplayActive then return replay(sim) end
  -- ouverte pour le replay, la fenetre restait ouverte a la course suivante, par-dessus le classement
  if M.opened ~= false then M.opened = false; pcall(function() ac.setWindowOpen('moments', false) end) end
  if sim.isReplayOnlyMode then return end
  live(dt, sim)
end

-- ---------- fenetre ----------
local SEV = { 'Touchette', 'Contact', 'Gros choc' }
local function places(n) return n .. (n > 1 and ' places' or ' place') end
-- memes phrases que le launcher (app/ui/js/ecrans/moments.js)
function M.text(m)
  local with = table.concat(m.with or {}, ', ')
  local lost = (m.lost or 0) > 0 and ', ' .. places(m.lost) .. ' perdue' .. (m.lost > 1 and 's' or '') or ''
  if m.k == 'start' then
    local d = (m.from or m.pos) - m.pos
    return 'Départ : P' .. (m.from or m.pos) .. ' → P' .. m.pos .. (d ~= 0 and ', ' .. places(math.abs(d)) .. (d > 0 and ' gagnée' or ' perdue') .. (math.abs(d) > 1 and 's' or '') or '')
  elseif m.k == 'pass' then return 'Tu dépasses ' .. with .. ' : P' .. m.pos
  elseif m.k == 'lost' then return with .. ' te dépasse : P' .. m.pos
  elseif m.k == 'hit' then return (SEV[m.sev] or SEV[1]) .. ' avec ' .. with .. lost
  elseif m.k == 'wall' then return 'Choc contre le mur' .. lost
  elseif m.k == 'spin' then return 'Tu es à l\'arrêt ou au ralenti' .. lost
  elseif m.k == 'finish' then return 'Arrivée : P' .. m.pos end
  return ''
end
local COL = { pass = rgbm(0.35, 0.85, 0.45, 1), lost = rgbm(1, 0.7, 0.25, 1), hit = rgbm(1, 0.35, 0.3, 1), wall = rgbm(1, 0.35, 0.3, 1), spin = rgbm(1, 0.35, 0.3, 1) }

function M.draw()
  local sim = ac.getSim()
  if not S or #S.list == 0 then ui.textWrapped('Tes dépassements et tes accrochages apparaîtront ici pendant la course.'); return end
  local me = ac.getCar(0)
  local can = sim.isReplayActive or S.done or me and me.isInPit
  if not can then ui.textWrapped('À revoir après l\'arrivée.')
  elseif (M.note or '') ~= '' then ui.textWrapped(M.note)
  else ui.textWrapped('Clique sur un moment pour le revoir.') end
  if can and mark and M.tv and ui.button('Résumé TV') then M.tv() end
  ui.separator()
  for k, m in ipairs(S.list) do
    local txt = 'Tour ' .. m.lap .. '  ·  ' .. M.text(m) .. (m.where ~= '' and '  ·  ' .. m.where or '')
    if COL[m.k] then ui.pushStyleColor(ui.StyleColor.Text, COL[m.k]) end
    if ui.selectable(txt .. '##m' .. k, M.current == k) and can then M.show(k) end
    if COL[m.k] then ui.popStyleColor() end
  end
end

return M
