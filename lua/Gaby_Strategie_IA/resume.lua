-- Resume TV : tes moments forts s'enchainent tout seuls dans le replay, vus par les cameras du circuit.
-- Gabriel Roger & Claude, 2026
--
-- moments.lua connait les moments et sait placer le replay ; ici on choisit les extraits, on les enchaine et on les habille.
-- Demande par le launcher (ouvrir.json, tv = 1) ou par le bouton de la fenetre « Moments forts ».
local M = {}
local Moments = require('moments')
local Passer = require('passer')
local okS, Style = pcall(require, 'cmrtstyle')

local C = {
  max = 8,        -- moments au plus, en plus du depart et de l'arrivee
  total = 150,    -- s au plus
  join = 3,       -- s : deux extraits plus proches que ca n'en font qu'un
  fade = 0.3,     -- s de fondu
  hold = 0.6,     -- s d'appui pour arreter
  -- s montrees avant et apres le moment
  span = { start = { 3, 12 }, pass = { 6, 3 }, lost = { 6, 3 }, hit = { 5, 5 }, wall = { 5, 5 }, spin = { 5, 4 }, finish = { 8, 6 } },
}
M.config = C
local R = nil -- resume en cours

-- ---------- choix des extraits ----------
local function score(m, last)
  local s = (m.k == 'start' or m.k == 'finish') and 100 or m.k == 'pass' and 3 or m.k == 'lost' and 2 or m.k == 'spin' and 3 or ({ 1.5, 3, 5 })[m.sev or 1] or 1.5
  if m.k == 'pass' and (m.pos or 99) <= 3 then s = s + (m.pos == 1 and 3 or 2) end
  if (m.lost or 0) > 0 then s = s + 0.5 end
  return m.lap == last and s + 1 or s
end
local function cut(list) -- list triee par instant -> extraits { from, to, list }
  local out = {}
  for _, m in ipairs(list) do
    local sp = C.span[m.k]
    local from, to, p = math.max(0, m.t - sp[1]), m.t + sp[2], out[#out]
    if p and from - p.to < C.join then p.to = math.max(p.to, to); p.list[#p.list + 1] = m
    else out[#out + 1] = { from = from, to = to, list = { m } } end
  end
  return out
end
function M.pick(list)
  local last, keep = 0, {}
  for _, m in ipairs(list) do last = math.max(last, m.lap or 0) end
  for _, m in ipairs(list) do if C.span[m.k] then keep[#keep + 1] = { m = m, s = score(m, last) } end end
  table.sort(keep, function(a, b) if a.s ~= b.s then return a.s > b.s end return a.m.t < b.m.t end)
  local ends = 0
  for _, x in ipairs(keep) do if x.s >= 100 then ends = ends + 1 end end
  while #keep > C.max + ends do table.remove(keep) end
  while true do
    local l = {}
    for i, x in ipairs(keep) do l[i] = x.m end
    table.sort(l, function(a, b) return a.t < b.t end)
    local clips, sum = cut(l), 0
    for _, c in ipairs(clips) do sum = sum + c.to - c.from end
    if sum <= C.total or #keep <= 1 then return clips end
    table.remove(keep) -- le moins marquant s'en va
  end
end

-- ---------- deroulement ----------
function M.stop(note)
  if not R then return end
  if R.mode and ac.getSim().isReplayActive then pcall(ac.setCurrentCamera, R.mode) end
  R = nil
  Moments.note = note or ''
end
function M.start()
  local list = Moments.moments()
  if not list or #list == 0 then return end
  R = { clips = M.pick(list), i = 0, phase = 'suite', t = 0, wait = 0, seen = 0, skip = Passer(C.hold) }
  if not ac.getSim().isReplayActive then
    pcall(function() ac.tryToToggleReplay(true) end)
    Moments.note = 'Ouvre le replay de la course : le résumé partira tout seul.'
  end
end
Moments.tv = M.start -- bouton de la fenetre « Moments forts »

local function camera(sim)
  R.mode = R.mode or sim.cameraMode
  ac.focusCar(0)
  if (sim.trackCamerasSetsCount or 0) > 0 then
    ac.setCurrentCamera(ac.CameraMode.Track)
    ac.setCurrentTrackCamera(0)
  else ac.setCurrentCamera(ac.CameraMode.Helicopter) end -- circuit sans cameras TV
end

function M.update(dt, sim)
  if Moments.tvAsked and sim.isReplayActive then Moments.tvAsked = nil; M.start() end
  if not R then return end
  if not sim.isReplayActive then
    -- replay pas encore ouvert : on attend un peu ; replay quitte : fini
    R.wait = R.wait + dt
    if R.open or R.wait > 60 then M.stop() end
    return
  end
  R.open = true
  if R.skip(dt) then return M.stop() end
  R.t = R.t + dt
  if R.phase == 'suite' then
    R.i = R.i + 1
    local c = R.clips[R.i]
    if not c then
      if R.seen == 0 then return M.stop('Les moments de cette course ne sont plus dans ce replay.') end
      R.phase, R.t = 'fin', 0
      return
    end
    R.phase, R.t, R.clip, R.last, R.still = 'place', 0, c, nil, 0
    Moments.goTo(c.from)
  elseif R.phase == 'place' then
    if Moments.seeking() then return end
    if not Moments.arrived then R.phase = 'suite' return end -- debut du replay efface : extrait saute
    R.seen = R.seen + 1
    camera(sim)
    R.phase, R.t = 'joue', 0
  elseif R.phase == 'joue' then
    local now = Moments.clock()
    if not now or now >= R.clip.to or (sim.replayCurrentFrame or 0) >= (sim.replayFrames or 0) - 2 then R.phase = 'suite' return end
    if now == R.last then R.still = R.still + dt else R.still, R.last = 0, now end
  elseif R.t > 2.5 then M.stop() end
end

-- ---------- habillage ----------
local RED = rgbm(1, 0.12, 0.12, 1)
local function a(col, k) return rgbm(col.r, col.g, col.b, k) end
local function text(t, size, x, y, k, kind, col) Style.text(t, size, vec2(x, y), a(col or Style.C.WHITE, k), kind) end
local function center(t, size, e, y, kind, col) text(t, size, e.x / 2 - Style.measure(t, size, kind) / 2, y, 1, kind, col) end

local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local left = math.max(90 * u, (e.x - e.y * 2.4) / 2 + 90 * u)
  if R.phase ~= 'joue' then
    ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, 1))
    if R.phase == 'fin' or R.seen == 0 then
      center('RÉSUMÉ DE LA COURSE', 64 * u, e, e.y / 2 - 60 * u, 'bold')
      center(R.phase == 'fin' and 'C\'est fini, le replay est à toi' or 'Le replay se prépare', 28 * u, e, e.y / 2 + 24 * u, 'med', Style.C.GRAY)
    end
    return
  end
  local now, m = R.last or R.clip.from, R.clip.list[1]
  for _, x in ipairs(R.clip.list) do if x.t <= now + 0.2 then m = x end end
  local shown = m.k == 'start' or m.t <= now + 0.2 -- la phrase arrive avec l'action, pas avant
  ui.drawRectFilledMultiColor(vec2(0, e.y * 0.7), e, rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0.85), rgbm(0, 0, 0, 0.85))
  local y = e.y - 200 * u
  ui.drawRectFilled(vec2(left, y), vec2(left + 8 * u, y + 100 * u), RED)
  text('TOUR ' .. m.lap .. ((m.where or '') ~= '' and '   ·   ' .. m.where or ''), 26 * u, left + 34 * u, y, 1, 'med', Style.C.GRAY)
  if shown then
    local t, size = Moments.text(m), 48 * u
    local room = e.x - 2 * left - 34 * u
    text(t, math.min(size, size * room / math.max(1, Style.measure(t, size, 'bold'))), left + 34 * u, y + 40 * u, 1, 'bold')
  end
  local n = R.i .. ' / ' .. #R.clips
  text(n, 26 * u, e.x - left - Style.measure(n, 26 * u, 'bold'), 60 * u, 1, 'bold')
  text('RÉSUMÉ', 26 * u, left, 60 * u, 1, 'bold')
  local tip = 'Maintiens un bouton du volant ou Espace pour arrêter'
  text(tip, 18 * u, e.x - left - Style.measure(tip, 18 * u, 'med'), e.y - 62 * u, 0.7, 'med')
  local dark = math.max(1 - R.t / C.fade, 1 - (R.clip.to - now) / C.fade)
  if dark > 0 then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, math.min(1, dark))) end
end

pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'replay' or not R or not R.open or not okS then return end
    if R.phase == 'joue' and R.still > 3 then return end -- lecture en pause : les commandes du replay reviennent
    local ok, err = pcall(draw)
    if not ok then if not M.err then M.err = true; ac.log('[F1E resume] affichage : ' .. tostring(err)) end return end
    return true
  end, true)
end)
return M
