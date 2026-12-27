-- Apres la course : tout le monde se gare dans le parc, chacun a cote de son panneau (1er au milieu, 2e et 3e de chaque cote), puis le podium.
-- Gabriel Roger & Claude, 2026
--
-- Le parc est la rangee des emplacements de stand. Ta place est ton propre emplacement : toujours libre, plat et accessible, sur tous les
-- circuits. Les trois premiers ont trois emplacements cote a cote, autour du tien si tu en fais partie. Les voitures des IA arrivees y
-- sont posees pendant un ecran noir ; celles qui roulent encore finissent leur course. Le podium est monte dans la voie des stands, la
-- ou le sol est plat et degage ; s'il n'y a pas la place, la scene montre les voitures et le resultat.
-- gabyStrat.scene (voir arrivee.lua) : 1 pendant la scene.
local M = {}
local okS, Style = pcall(require, 'cmrtstyle')
local Passer = require('passer')
local Arrivee = require('arrivee')
local Bonhomme = require('bonhomme')
local Bilan = require('bilan')
local Fin = require('fin')
local okH, Hud = pcall(require, 'hud')

local C = {
  near = 3,        -- m : gare a sa place
  still = 1,       -- s a l'arret
  dark = 0.7,      -- s de fondu au noir avant la scene
  setup = 0.8,     -- s d'ecran noir pour poser les voitures et le podium
  hold = 0.6,      -- s d'appui pour passer
  hint = 10,       -- s du rappel « rentre au stand » apres la ligne
  cars = 4.5,      -- s du plan sur les trois premieres voitures
  parc = 6.5,      -- s du passage le long du parc
  sweep = 60,      -- m parcourus au plus pendant ce passage
  boards = 30,     -- panneaux numerotes dans panneaux.kn5
  shots = { 5.5, 4.5, 5 }, -- s : face au podium, le vainqueur, les trois de pres
}
M.config = C
M.on = false
local cfg, S, V = nil, nil, nil -- reglages ; course suivie ; scene en cours

local UP = vec3(0, 1, 0)
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end
local function say(t) ac.log('[F1E podium] ' .. t) end
local function dot(a, b) return a.x * b.x + a.y * b.y + a.z * b.z end
local function flat(v) return vec3(v.x, 0, v.z):normalize() end
local function left(d) return vec3(d.z, 0, -d.x) end -- la gauche de quelqu'un qui regarde vers d

-- ---------- modeles 3D ----------
local function root(name, radius)
  local ok, n = pcall(function() return ac.findNodes('carsRoot:yes'):createBoundingSphereNode(name, radius or 12) end)
  return ok and n or nil
end
local function drop(n) if n then pcall(function() n:dispose() end) end end
-- hauteur du sol sous un point, nil s'il n'y a rien
local function ground(p)
  local ok, h = pcall(physics.raycastTrack, p + UP * 2.5, vec3(0, -1, 0), 6)
  return ok and h and h > 0 and p.y + 2.5 - h or nil
end
local function clear(from, to)
  local d = to - from
  local l = d:length()
  local ok, h = pcall(physics.raycastTrack, from, d / l, l)
  return not (ok and h and h > 0 and h < l - 0.2), h
end

-- ---------- classement ----------
-- voitures arrivees de ta categorie, dans l'ordre, penalites comprises
local function ranking()
  local l = {}
  for _, r in ipairs(Bilan.ranking()) do if r.fin then l[#l + 1] = r; r.n = #l end end
  return l
end
local function done(i) local d = Bilan.data(); return d and d.cars[i] and d.cars[i].fin end
local function mine(list) for _, r in ipairs(list) do if r.i == 0 then return r.n end end end

-- ---------- emplacements ----------
local function box(i)
  local c = ac.getCar(i)
  local t = c and c.pitTransform
  if not t then return nil end
  local p = t.position
  if p.x == 0 and p.z == 0 then return nil end
  return { pos = vec3(p.x, p.y, p.z), dir = flat(t.look), own = i }
end
-- 1 si la voie des stands est a gauche de l'emplacement, -1 a droite : elle est du cote de la piste
local function laneSide(b)
  local z = ac.worldCoordinateToTrack(b.pos).z
  return dot(ac.trackCoordinateToWorld(vec3(0, 0, z)) - b.pos, left(b.dir)) < 0 and -1 or 1
end
-- emplacements des trois premiers, cote a cote : autour du tien si tu en es, sinon les plus proches de toi ; { [place] = box }
local function trio(place, me, all)
  local row = {}
  for _, b in ipairs(all) do
    local d = b.pos - me.pos
    b.at = dot(d, me.dir)
    if math.abs(dot(d, left(me.dir))) < 4 and math.abs(d.y) < 1.5 and math.abs(b.at) > 3 and math.abs(b.at) < 60 then row[#row + 1] = b end
  end
  local function side(s) -- voisins d'un cote, du plus proche au plus loin
    local l = {}
    for _, b in ipairs(row) do if b.at * s > 0 then l[#l + 1] = b end end
    table.sort(l, function(a, b) return a.at * s < b.at * s end)
    return l
  end
  local front, back = side(1), side(-1)
  if place == 1 then return { me, front[1], back[1] } end
  if place <= 3 then
    local l = (place == 2 and #back >= 2 or #front < 2) and back or front
    return { [place] = me, [1] = l[1], [5 - place] = l[2] }
  end
  local l = #front >= 3 and front or back
  return #l >= 3 and { l[2], l[1], l[3] } or {}
end
-- tout le parc : slots { [place] = box } pour ta categorie, goes { [voiture] = box } pour toutes les IA a garer
local function parc(list, place, sim, sc)
  local me, all, slots, goes = box(0), {}, {}, {}
  if not me then return slots, goes end
  for i = 1, sim.carsCount - 1 do
    local b = i ~= sc and box(i)
    if b then all[#all + 1] = b end
  end
  local top, used, rank = trio(place, me, all), { me }, {}
  local function free(b)
    for _, o in ipairs(used) do if (o.pos - b.pos):length() < 2 then return false end end
    return true
  end
  local function give(i, b)
    used[#used + 1] = b
    if rank[i] then slots[rank[i]] = b end
    goes[i] = b
  end
  for _, r in ipairs(list) do rank[r.i] = r.n end
  slots[place] = me
  for n = 1, 3 do if list[n] and top[n] and list[n].i ~= 0 then give(list[n].i, top[n]) end end
  -- les autres sur leur propre emplacement ; delogees par les trois premiers, elles prennent celui que ceux-ci laissent
  local lost = {}
  for _, b in ipairs(all) do
    local i = b.own
    if not goes[i] then
      local c = ac.getCar(i)
      local there = (c.position - b.pos):length() < 6
      if free(b) then
        if done(i) then give(i, b) elseif there then used[#used + 1] = b end
      elseif done(i) or there then lost[#lost + 1] = i end
    end
  end
  for _, i in ipairs(lost) do
    for _, b in ipairs(all) do
      if (done(b.own) or b.own == i) and free(b) then give(i, b) break end
    end
  end
  return slots, goes
end

-- un panneau numerote par place, a cote du nez de la voiture, du cote des garages
local function boards(slots)
  local me = box(0)
  if not S.boards then
    local n = root('F1E_PARC', 400)
    if not n or not n:loadKN5('podium/panneaux.kn5') then S.boards = false return say('panneaux introuvables') end
    n:setPosition(me.pos)
    S.boards = n
  end
  local out = left(me.dir) * -laneSide(me)
  for k = 1, C.boards do
    local b, node = slots[k], S.boards:findNodes('PANNEAU_' .. k)
    local p, y
    if b then
      local eye = b.pos + UP * 0.7
      local free, hit = clear(eye, eye + out * 2.6)
      local side = free and 2 or hit - 0.55
      if side >= 1.45 then p = b.pos + out * side + b.dir * 2.4
      else -- mur trop pres : devant la voiture
        free, hit = clear(eye, eye + b.dir * 5.2)
        local at = free and 4.8 or hit - 0.4
        p = at > 3.2 and b.pos + b.dir * at or nil
      end
      y = p and ground(p)
    end
    node:setVisible(y and true or false)
    if y then node:setPosition(vec3(p.x, y, p.z) - me.pos):setOrientation(b.dir * -1, UP) end
  end
end

-- une place plate et degagee pour le podium, dans la voie des stands ; il regarde vers les voitures
local function spot(sim, b)
  local lane = left(b.dir) * laneSide(b)
  for _, a in ipairs({ 15, -15, 19, -19, 24, -24, 30, -30, 38, -38 }) do
    for _, l in ipairs({ 4.2, 5, 3.6, 6, 7.5 }) do
      local p, f = b.pos + b.dir * a + lane * l, b.dir * (a > 0 and -1 or 1)
      local s, ok, lo, hi = left(f), true, 1e9, -1e9
      for _, q in ipairs({ { 0, 0 }, { 2.7, 1.5 }, { -2.7, 1.5 }, { 2.7, -1.3 }, { -2.7, -1.3 }, { 0, 3.5 }, { 0, 7 } }) do
        local y = ground(p + s * q[1] + f * q[2])
        if not y then ok = false break end
        if q[2] < 3 then lo, hi = math.min(lo, y), math.max(hi, y) elseif math.abs(y - lo) > 0.7 then ok = false break end
      end
      local c = p + UP * 1.3
      ok = ok and hi - lo < 0.3 and clear(c, c + s * 2.8) and clear(c, c - s * 2.8) and clear(c, c + f * 8) and clear(c, c - f * 1.5) and clear(c, c + UP * 3)
      for i = 0, ok and sim.carsCount - 1 or -1 do
        local d = ac.getCar(i).position - p
        if math.abs(d.y) < 3 and math.abs(dot(d, s)) < 3.8 and dot(d, f) > -4.5 and dot(d, f) < 7.5 then ok = false break end
      end
      if ok then return { pos = vec3(p.x, hi - 0.06, p.z), f = f, s = s } end
    end
  end
end

-- ---------- montage pendant l'ecran noir ----------
local function place()
  for i, b in pairs(V.goes) do
    local c = ac.getCar(i)
    if (c.position - b.pos):length() > 1.5 or dot(c.look, b.dir) < 0.9 then
      physics.setAICarPosition(i, b.pos, b.dir * -1) -- la direction a donner est l'oppose du nez
      V.moved[i] = b
    end
    physics.setAINoInput(i, true, true)
  end
  local me = ac.getCar(0)
  if (me.position - V.box.pos):length() > C.near * 2 then
    local ok, err = pcall(physics.setCarPosition, 0, V.box.pos, V.box.dir * -1)
    if not ok then say('ta voiture : ' .. tostring(err)) end
  end
  V.parked = true
end
-- si une version de CSP attend l'inverse, la voiture posee a l'envers est retournee
local function check()
  for i, b in pairs(V.moved) do
    if dot(ac.getCar(i).look, b.dir) < 0 then physics.setAICarPosition(i, b.pos, b.dir) end
  end
end
local STEPS = { { 0, 0.75, 'trophee' }, { -1.55, 0.52, 'poing' }, { 1.55, 0.38, 'salut' } } -- x, hauteur, geste (meme modele que podium.kn5)
local function build(sim)
  local p = spot(sim, V.slots[1] or V.box)
  if not p then return say('pas de place pour le podium, voitures et resultat seulement') end
  local n = root('F1E_PODIUM')
  if not n then return end
  V.nodes[#V.nodes + 1] = n
  if not n:loadKN5('podium/podium.kn5') then return say('modele du podium introuvable') end
  n:setPosition(p.pos):setOrientation(p.f, UP)
  V.men = {}
  for k = 1, 3 do
    local r = V.list[k]
    if r then
      local ok, man = pcall(Bonhomme.new, n, r.i, 'F1E_PILOTE_' .. k)
      if ok and man then
        man.geste, man.x, man.h = STEPS[k][3], STEPS[k][1], STEPS[k][2]
        man.holder:setPosition(vec3(man.x, man.h - man.feet, 0))
        V.men[#V.men + 1] = man
        if k == 1 then
          V.cup = n:createNode('F1E_TROPHEE', false)
          if not V.cup:loadKN5('podium/trophee.kn5') then V.cup = nil end
        end
      else say('pilote non affiche : ' .. tostring(man)) end
    end
  end
  if #V.men == 0 then return say('aucun pilote affichable') end
  if (sim.timeHours or 12) < 8 or (sim.timeHours or 12) >= 18 then
    pcall(function()
      V.light = ac.LightSource(ac.LightType.Regular)
      V.light.position, V.light.range, V.light.color, V.light.shadows = p.pos + p.f * 6 + UP * 4.5, 22, rgb(9, 9, 8.4), false
    end)
  end
  V.at = p
end
local function hold(sim, on)
  local me = ac.getCar(0)
  for i = 1, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if on and not V.goes[i] and not V.held[i] and c.isInPitlane and (c.position - me.position):length() < 90 then V.held[i] = true; pcall(physics.setGentleStop, i, true) end
  end
  if not on then for i in pairs(V.held) do pcall(physics.setGentleStop, i, false) end end
end

-- ---------- fin de la scene, dans tous les cas ----------
local function finish(why)
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  pcall(hold, ac.getSim(), false)
  for _, n in ipairs(V.nodes) do drop(n) end
  if V.light then pcall(function() V.light:dispose() end) end
  pcall(physics.lockUserControlsFor, 0)
  local sim = ac.getSim()
  if V.cam then S.back = { t = 0, mode = V.mode } end
  if why then say(why) end
  V, M.on = nil, false
  pcall(ac.store, 'gabyStrat.scene', 0)
end
local function clean()
  finish()
  if S and S.boards then drop(S.boards) end
  S = nil
end
M.stop = finish
function M.seen() return S ~= nil and S.shown == true end -- le podium a ete montre
function M.wanted() return cfg ~= nil and S ~= nil and not S.done and ac.getCar(0).isRaceFinished == true end -- il reste a montrer
function M.configure(c)
  clean()
  cfg = c and tonumber(c.PODIUM or 0) == 1 and c or nil
end

-- ---------- cadrage ----------
local function aim(pos, target, fov)
  V.cam.transform.position = pos
  V.cam.transform.look = target - pos
  V.cam.transform.up = vec3(0, 1, 0)
  V.cam.fov = fov
  V.cam.ownShare = 1
end
local function at(x, y, z) return V.at.pos + V.at.s * x + UP * y + V.at.f * z end
-- le podium est cadre a droite : le classement tient a gauche
local SHOTS = {
  face = function(k) aim(at(-1.8 + 2.6 * k, 1.7, 8 - 1.6 * smooth(k)), at(-0.9, 1.75, 0), 41) end,
  gagnant = function(k) aim(at(1.3 - 0.5 * k, 1.3, 4), at(0, 1.95, 0), 40) end,
  trois = function(k) aim(at(-2.6 + 5.2 * smooth(k), 1.9, 5.4), at(-1 + 0.6 * k, 1.7, 0), 46) end,
  -- les voitures garees devant leur panneau ; un mur trop pres rapproche la camera
  voitures = function(k)
    local c = ac.getCar(0).position + UP * 0.6
    if V.parked and V.slots[1] then c = V.slots[1].pos + UP * 0.6 end
    local d = V.box.dir
    local to = c + d * (9 - 4 * k) + left(d) * V.lane * (5.5 + k) + UP * (1.6 + 0.8 * k)
    local free, hit = clear(c, to)
    if not free then to = c + (to - c) * (math.max(3, hit - 0.4) / (to - c):length()) end
    aim(to, c, 48)
  end,
  -- on longe le parc, au-dessus de la voie des stands, en finissant vers toi
  parc = function(k)
    local w, d = V.walk, V.box.dir
    local p = V.box.pos + d * (w.from + (w.to - w.from) * smooth(k)) + left(d) * V.lane * w.side + UP * 2.7
    aim(p, p + d * (w.to > w.from and 9 or -9) - left(d) * V.lane * (w.side + 0.5) - UP * 2.4, 52)
  end,
}

-- trajet du passage le long du parc ; nil s'il y a trop peu de voitures
local function walk()
  local d, lo, hi, n, side = V.box.dir, 0, 0, 0, 6
  local out = left(d) * V.lane
  for _, b in pairs(V.slots) do
    local e = b.pos - V.box.pos
    local at = dot(e, d)
    if math.abs(dot(e, out)) < 4 and math.abs(e.y) < 1.5 and math.abs(at) < 90 then
      lo, hi, n = math.min(lo, at), math.max(hi, at), n + 1
      local c = b.pos + UP * 2.7
      local free, hit = clear(c, c + out * 6.5)
      if not free then side = math.min(side, hit - 0.5) end
    end
  end
  if n < 4 or side < 3 then return end
  local from, to = hi, lo
  if V.place > 3 and hi > -lo or V.place <= 3 then from, to = to, from end
  if V.place > 3 then to, from = 0, math.abs(from) > math.abs(to) and from or to end
  local s = to > from and 1 or -1
  to = to - s * 5 -- la camera regarde devant elle : elle s'arrete avant la derniere voiture
  from = to - s * math.max(8, math.min(C.sweep, math.abs(to - from) + 4))
  return { from = from, to = to, side = side }
end

-- ---------- deroulement ----------
local function start(sim, list, place, sl, goes)
  local mode = sim.cameraMode
  local cam, why = ac.grabCamera('AC Paddock : podium')
  if not cam then S.done = true; return say('camera indisponible : ' .. tostring(why)) end
  cam.ownShare = 0
  V = { cam = cam, phase = 'noir', t = 0, list = list, place = place, slots = sl, goes = goes, box = box(0), moved = {}, held = {}, nodes = {}, skip = Passer(C.hold), mode = mode, plan = {} }
  V.lane = laneSide(V.box)
  S.done, S.shown, M.on = true, true, true
  ac.store('gabyStrat.scene', 1)
end
local function play(dt, sim)
  V.t = V.t + dt
  if Fin.menu(sim) then return finish('scene arretee') end
  pcall(physics.lockUserControlsFor, 0.5)
  pcall(physics.forceUserBrakesFor, 0.5, 1)
  if V.phase == 'noir' then
    if V.t < C.dark then return end
    if not V.set then
      V.set = true
      if physics.allowed() then
        local ok, err = pcall(place)
        if not ok then say('voitures : ' .. tostring(err)) end
        pcall(hold, sim, true)
      end
      return
    end
    -- le temps que le jeu ait bouge les voitures
    if not V.checked and V.t >= C.dark + 0.3 then V.checked = true; pcall(check) end
    if not V.built and V.t >= C.dark + 0.4 then
      V.built = true
      local ok, err = pcall(build, sim)
      if not ok then say('podium : ' .. tostring(err)); V.at = nil end
      if not V.at then for _, n in ipairs(V.nodes) do drop(n) end V.nodes, V.men, V.cup = {}, nil, nil end
      V.plan[1] = { 'voitures', C.cars }
      if V.parked then V.walk = walk() end
      if V.walk then V.plan[2] = { 'parc', C.parc } elseif not V.at then V.plan[1][2] = C.cars * 2 end
      V.podium = #V.plan + 1 -- premier plan sur le podium
      if V.at then for k, n in ipairs({ 'face', 'gagnant', 'trois' }) do V.plan[#V.plan + 1] = { n, C.shots[k] } end end
    end
    if V.t >= C.dark + C.setup then V.phase, V.shot, V.t = 'plans', 1, 0 end
    V.men = V.men or {}
  end
  pcall(hold, sim, true)
  if V.phase ~= 'plans' then return end
  if V.skip(dt) then return finish() end
  while V.t >= V.plan[V.shot][2] do
    V.t, V.shot = V.t - V.plan[V.shot][2], V.shot + 1
    if not V.plan[V.shot] then return finish() end
  end
  local p = V.plan[V.shot]
  if V.shot >= V.podium then
    V.show = (V.show or 0) + dt
    for _, m in ipairs(V.men) do m:pose(m.geste, V.show) end
    if V.cup and V.men[1] and V.men[1].geste == 'trophee' then
      local m = V.men[1]
      local x, y, z = m:grip()
      V.cup:setPosition(vec3(m.x + x, m.h - m.feet + y - 0.1, z + 0.03))
    end
  end
  SHOTS[p[1]](V.t / p[2])
end

function M.update(dt, sim, sc)
  if not cfg then return end
  local ses, me = ac.getSession(sim.currentSessionIndex), ac.getCar(0)
  if not me or not ses or ses.type ~= ac.SessionType.Race then if S then clean() end return end
  if sim.isPaused and not Fin.own then return end
  if not S or not sim.isSessionStarted and not Fin.own and S.seen > 0 then clean(); S = { seen = 0, hint = 0, still = 0, look = 0 } end
  if S.back then -- le jeu remet la vue d'avant ; s'il est reste en camera libre, on le fait
    S.back.t = S.back.t + dt
    if S.back.t > 0.3 then
      if sim.cameraMode == ac.CameraMode.Free and S.back.mode ~= ac.CameraMode.Free then ac.setCurrentCamera(S.back.mode) end
      S.back = nil
    end
  end
  if not sim.isSessionStarted and not Fin.own then return end
  if not me.isRaceFinished then S.seen = S.seen + dt end
  if V then
    local ok, err = pcall(play, dt, sim)
    if not ok then finish('erreur : ' .. tostring(err)) end
    return
  end
  if S.done or not me.isRaceFinished then return end
  if S.seen < 5 then S.done = true return end -- appli relancee apres l'arrivee
  if Arrivee.busy() or Fin.menu(sim) then return end
  S.box = S.box or box(0)
  if not S.box then S.done = true return say('emplacement de stand inconnu') end
  S.hint = S.hint + dt
  S.dist = (me.position - S.box.pos):length()
  S.ahead = dot(S.box.pos - me.position, S.box.dir)
  S.look = S.look - dt
  S.pit = me.isInPitlane or me.isInPit or S.dist < 20
  if S.look <= 0 then
    S.look = 1
    S.list = ranking()
    local n = mine(S.list) or 99
    -- les panneaux sortent quand tu arrives, et suivent le classement s'il change encore
    if S.pit then
      S.place, S.slots, S.goes = n, parc(S.list, n, sim, sc)
      local who = {}
      for k, b in pairs(S.slots) do who[k] = k .. ':' .. b.own end
      local key = ''
      for k = 1, C.boards do key = key .. (who[k] or '-') .. ';' end
      if key ~= S.key and S.boards ~= false then
        S.key = key
        local ok, err = pcall(boards, S.slots)
        if not ok then say('panneaux : ' .. tostring(err)) end
      end
    end
  end
  S.still = S.place and (S.dist < C.near or me.isInPit) and (me.speedKmh or 0) < 2 and S.still + dt or 0
  if S.still < C.still then
    if not Fin.over() then return end
    -- le jeu a ouvert ses resultats avant ton retour au stand : la scene part d'ici, ta voiture est posee a sa place pendant l'ecran noir
    S.list = ranking()
    S.place = mine(S.list) or 99
    S.slots, S.goes = parc(S.list, S.place, sim, sc)
    if S.boards ~= false then pcall(boards, S.slots) end
  end
  if sim.isVRMode then S.done = true return end -- casque : une camera qui bouge seule donne la nausee
  local ok, err = pcall(start, sim, S.list, S.place, S.slots, S.goes)
  if not ok then finish('erreur : ' .. tostring(err)); S.done = true end
end

-- ---------- habillage ----------
local RED = rgbm(1, 0.12, 0.12, 1)
local function a(col, k) return rgbm(col.r, col.g, col.b, k) end
local function text(t, size, x, y, k, kind, col) Style.text(t, size, vec2(x, y), a(col or Style.C.WHITE, k), kind) end
local function colorOf(i) return okH and Hud and Hud.colorOf and Hud.colorOf(i) end
local function rang(n) return n == 1 and '1re' or n .. 'e' end

local function hint(e, u)
  local t
  if S.pit and S.place then
    t = S.dist < C.near and 'Arrête-toi ici' or rang(S.place) .. ' place : gare-toi à côté du panneau ' .. S.place
    if S.dist >= C.near and S.dist < 400 then t = t .. '   ·   ' .. math.floor(S.dist / 5) * 5 .. ' m' end
  elseif S.hint < C.hint then t = 'Boucle ton tour et rentre au stand pour le podium' end
  if not t then return end
  local w = Style.measure(t, 30 * u, 'bold')
  ui.drawRectFilled(vec2(e.x / 2 - w / 2 - 28 * u, 150 * u), vec2(e.x / 2 + w / 2 + 28 * u, 212 * u), rgbm(0, 0, 0, 0.78), 6 * u)
  text(t, 30 * u, e.x / 2 - w / 2, 162 * u, 1, 'bold')
end
local CONFETTI = { rgbm(0.93, 0.73, 0.29, 1), rgbm(1, 1, 1, 1), rgbm(1, 0.12, 0.12, 1) }
local function confetti(e, u, t)
  for n = 1, 90 do
    local r1, r2, r3 = (n * 0.6180) % 1, (n * 0.7549) % 1, (n * 0.5698) % 1
    local y = (t * (0.10 + 0.08 * r2) + r3) - 0.45 -- les premiers tombent du haut, puis en continu
    if y > 0 then
      y = y % 1
      local x, s = (r1 + 0.02 * math.sin(t * 2 + n)) * e.x, (5 + 6 * r2) * u
      ui.drawRectFilled(vec2(x, y * e.y), vec2(x + s, y * e.y + s * (0.3 + 0.7 * math.abs(math.sin(t * 4 + n)))), a(CONFETTI[n % 3 + 1], 0.9 * math.min(1, (1 - y) * 4)))
    end
  end
end
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  if not V then return hint(e, u) end
  if V.phase == 'noir' then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, math.min(1, V.t / C.dark))) return end
  local x = math.max(90 * u, (e.x - e.y * 2.4) / 2 + 90 * u) -- ecran tres large : on reste vers le centre
  if V.podium and V.shot >= V.podium then confetti(e, u, V.show or 0) end
  ui.drawRectFilledMultiColor(vec2(0, e.y * 0.62), e, rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0), rgbm(0, 0, 0, 0.85), rgbm(0, 0, 0, 0.85))
  local rows = {}
  for n = 1, 3 do rows[#rows + 1] = V.list[n] end
  if V.place > 3 and V.list[V.place] then rows[#rows + 1] = V.list[V.place] end
  local TV, fade = Style.TV, Style.fade
  local h, w = 58 * u, 760 * u
  local y0 = e.y - 100 * u - #rows * h
  local since = V.shot > 1 and 9 or V.t
  local k0 = smooth(since / 0.5)
  ui.drawRectFilled(vec2(x, y0 - 74 * u), vec2(x + 8 * u, y0 - 74 * u + 54 * u * k0), TV.RED)
  Style.text('PODIUM', 44 * u, vec2(x + 26 * u, y0 - 76 * u), fade(Style.C.WHITE, k0), 'bold')
  for k, r in ipairs(rows) do
    local s, y, me = smooth((since - 0.2 - k * 0.12) / 0.35), y0 + (k - 1) * h, r.i == 0
    local col, gap = me and TV.INK or Style.C.WHITE, Style.gap(r)
    ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h - 6 * u), fade(me and TV.ME or TV.CARD, s))
    ui.drawRectFilled(vec2(x, y), vec2(x + 8 * u, y + h - 6 * u), a(colorOf(r.i) or TV.DIM, s))
    text(tostring(r.n), 30 * u, x + 28 * u, y + 7 * u, s, 'bold', col)
    text(r.name, 30 * u, x + 92 * u, y + 7 * u, s, 'bold', col)
    text(gap, 26 * u, x + w - 22 * u - Style.measure(gap, 26 * u, 'med'), y + 10 * u, s, 'med', col)
  end
  local t = 'Maintiens un bouton du volant ou Espace pour passer'
  text(t, 18 * u, e.x - x - Style.measure(t, 18 * u, 'med'), e.y - 62 * u, 0.7, 'med')
  local dip = math.max(0, 1 - V.t / 0.3)
  if dip > 0 then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, dip)) end
end
function M.hud()
  if not cfg or not S or not okS or not V and (S.done or S.hint == 0 or Arrivee.busy()) then return end
  local ok, err = pcall(draw)
  if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
  return V and (V.phase == 'plans' or V.t >= C.dark) and true or nil
end
pcall(function() ui.onExclusiveHUD(function(mode) if mode == 'game' then return M.hud() end end, true) end) -- « results » : final.lua
pcall(ac.onRelease, clean)

return M
