-- Classement final, devant le ciel du circuit, quand tu as choisi de finir la course (terminer.lua) : plusieurs pages (pages.lua), et un bouton
-- pour quitter. Rien ne se ferme tout seul. Puis le jeu se ferme et le launcher reprend la main ; le resultat et le replay sont enregistres
-- par le jeu en quittant, comme depuis son menu. Gabriel Roger & Claude, 2026
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local Passer, Sym, Pages = require('passer'), require('symboles'), require('pages')
local Terminer, Tableau, Bilan, Fin = require('terminer'), require('tableau'), require('bilan'), require('fin')
local Musique = require('musique')
local C = { dark = 0.5, out = 0.8, hold = 0.8 } -- s : fondu, fondu de sortie, appui pour finir
M.config = C
local cfg, V, done = nil, nil, false
local TV = okS and Style.TV or {}
local RED, DIM = TV.RED, TV.DIM
local function say(t) ac.log('[F1E final] ' .. t) end
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end

local function stop()
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  V, M.on = nil, false
  pcall(ac.store, 'gabyStrat.scene', 0)
end
M.stop = stop
function M.configure(c) stop(); done = false; cfg = okS and c and tonumber(c.FINAL or 0) == 1 and c or nil; Musique.configure(cfg) end

local function start(sim)
  local list = Bilan.ranking()
  if #list == 0 then done = true; return Fin.release('aucun classement') end
  V = { t = Terminer.ready() and C.dark or 0, list = list, page = 1, pt = 0, fresh = 0, prev = {}, skip = Passer(C.hold), cam = ac.grabCamera('AC Paddock : classement') or nil }
  local ok, p = pcall(function() return ac.trackCoordinateToWorld(vec3(0, 0, 0)) end)
  V.at = ok and p or ac.getCar(0).position
  if V.cam then V.cam.ownShare = 0 end
  done, M.on = true, true
  ac.store('gabyStrat.scene', 1)
end
-- page suivante ou precedente : palettes, croix, fleches
local function try(f, ...) local ok, v = pcall(f, ...) return ok and v end
local function turn(n) if n ~= 0 then V.page, V.pt = (V.page + n - 1) % #Pages + 1, 0 end end
M.turn = function(n) if V then turn(n) end end -- comme les palettes et le bouton (essais en jeu)
M.go = function() if V then V.click = 'fin' end end
local function sides()
  local K, l, r = ui.KeyIndex, false, false
  local up, down = try(ac.isControllerGearUpPressed) == true, try(ac.isControllerGearDownPressed) == true
  l, r = down or ac.isKeyDown(K.Left), up or ac.isKeyDown(K.Right)
  for g = 0, 3 do l, r = l or ac.isGamepadButtonPressed(g, ac.GamepadButton.DPadLeft), r or ac.isGamepadButtonPressed(g, ac.GamepadButton.DPadRight) end
  for j = 0, ac.getJoystickCount() - 1 do
    for d = 0, (try(ac.getJoystickDpadsCount, j) or 0) - 1 do
      local v = try(ac.getJoystickDpadValue, j, d) or -1
      if v > 4500 and v < 13500 then r = true elseif v > 22500 and v < 31500 then l = true end
    end
  end
  return l == true, r == true, up or down
end
local function inputs(dt)
  local ok, l, r, paddle = pcall(sides)
  if not ok then l, r, paddle = false, false, false end
  if V.prev.on then turn((r and not V.prev.r and 1 or 0) - (l and not V.prev.l and 1 or 0)) end
  if l or r then V.nav = V.t end
  V.prev = { on = true, l = l, r = r }
  local quit
  quit, V.k = V.skip(dt, paddle)
  return quit or V.click == 'fin'
end
local function play(dt)
  V.t, V.pt, V.fresh = V.t + dt, V.pt + dt, V.fresh + dt
  Fin.hold() -- on lit aussi longtemps qu'on veut
  if V.fresh > 1 and not V.quit then -- les derniers finissent encore
    V.fresh = 0
    local list = Bilan.ranking()
    if #list > 0 then V.list = list end
  end
  pcall(physics.lockUserControlsFor, 0.5)
  pcall(physics.forceUserBrakesFor, 0.5, 1)
  if V.cam and V.t >= C.dark then -- au-dessus du circuit, le regard monte vers le ciel
    local k = smooth((V.t - C.dark) / 9)
    local a = 0.6 + V.t * 0.008
    V.cam.transform.position = vec3(V.at.x - math.sin(a) * 260, V.at.y + 95, V.at.z - math.cos(a) * 260)
    V.cam.transform.look = vec3(math.sin(a), -0.3 + 0.62 * k, math.cos(a))
    V.cam.transform.up, V.cam.fov, V.cam.ownShare = vec3(0, 1, 0), 45, 1
  end
  if not V.quit and V.t > C.dark + 0.3 and inputs(dt) then V.quit = 0 end
  if not V.quit then return end
  V.quit = V.quit + dt
  if V.quit >= C.out and not V.asked then
    V.asked = true
    say('retour au launcher')
    ac.shutdownAssettoCorsa()
  elseif V.quit > C.out + 6 then Fin.release('le jeu ne se ferme pas') stop() end -- le menu du jeu reste le dernier recours
end
function M.update(dt, sim)
  if not cfg then return end
  Musique.update(dt, Terminer.on or V ~= nil and not V.quit)
  local ses = ac.getSession(sim.currentSessionIndex)
  if not ses or ses.type ~= ac.SessionType.Race or not Fin.last(sim) then stop() done = false return end
  if not sim.isSessionStarted and not Fin.own then stop() done = false return end
  if V then
    if Fin.menu(sim) then return stop() end
    if ac.isKeyDown(27) and not V.quit then stop() return Fin.release('Echap') end -- le jeu comme avant
    local ok, err = pcall(play, dt)
    if not ok then say('erreur : ' .. tostring(err)); stop(); Fin.release('erreur') end
    return
  end
  if done or sim.isVRMode or sim.isPaused and not Fin.own then return end
  if Terminer.on or Fin.menu(sim) then return end
  -- quand tu l'as choisi ; sinon (abandon) quand le jeu a fini la course et que ta voiture ne roule plus
  if Terminer.ready() or Fin.over() and not Terminer.wanted() then
    local ok, err = pcall(start, sim)
    if not ok then done = true; stop(); say('erreur : ' .. tostring(err)); Fin.release('erreur') end
  end
end

-- ---------- affichage ----------
local a = okS and Style.fade
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local dark = V.t < C.dark and V.t / C.dark or math.max(0, 1 - (V.t - C.dark) / 0.5)
  if V.cam and V.t < C.dark then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, dark)) return end
  ui.drawRectFilled(vec2(0, 0), e, a(TV.NIGHT, V.cam and 0.6 or 1))
  local W = math.min(e.x - 160 * u, 1640 * u)
  local x, k0 = (e.x - W) / 2, smooth((V.t - C.dark) / 0.6)
  local G = { x = x, y = 206 * u, w = W, h = e.y - 330 * u, u = u, t = math.min(V.pt, V.t - C.dark) }
  G.text = function(t, s, tx, ty, col, k, kind) Style.text(t, s, vec2(tx, ty), a(col, k), kind) end
  G.right = function(t, s, tx, ty, col, k, kind) G.text(t, s, tx - Style.measure(t, s, kind), ty, col, k, kind) end
  local zones = {}
  ui.drawRectFilled(vec2(x, 40 * u), vec2(x + 10 * u, 40 * u + 58 * u * k0), RED)
  G.text('CLASSEMENT FINAL', 44 * u, x + 30 * u, 40 * u, Style.C.WHITE, k0, 'bold')
  local ok, track = pcall(ac.getTrackName)
  if ok and track then G.right(Style.fit(tostring(track), 24 * u, W * 0.45), 24 * u, x + W, 60 * u, DIM, k0, 'med') end
  -- onglets, entre les deux symboles qui font tourner les pages
  local m = Sym.method()
  local back, fwd = Sym.key(37), Sym.key(39)
  if m == 'WHEEL' then back, fwd = Sym.of('GEARDN') or back, Sym.of('GEARUP') or fwd elseif m == 'X360' then back, fwd = Sym.pad('DPAD_LEFT'), Sym.pad('DPAD_RIGHT') end
  local ty, sz = 128 * u, 21 * u
  local tx = x + Sym.draw(back, x, ty - 3 * u, 34 * u, a(Style.C.WHITE, k0)) + 22 * u
  zones[1] = { x, ty - 10 * u, tx, ty + 40 * u, -1 }
  for k, p in ipairs(Pages) do
    local w, on = Style.measure(p[1], sz, 'bold') + 36 * u, k == V.page
    ui.drawRectFilled(vec2(tx, ty - 6 * u), vec2(tx + w, ty + 38 * u), a(on and TV.ME or TV.CARD, k0))
    if on then ui.drawRectFilled(vec2(tx, ty + 34 * u), vec2(tx + w, ty + 38 * u), a(RED, k0)) end
    G.text(p[1], sz, tx + 18 * u, ty + 1 * u, on and TV.INK or DIM, k0, 'bold')
    zones[#zones + 1] = { tx, ty - 6 * u, tx + w, ty + 38 * u, 'page', k }
    tx = tx + w + 8 * u
  end
  tx = tx + 14 * u
  zones[#zones + 1] = { tx, ty - 10 * u, tx + Sym.draw(fwd, tx, ty - 3 * u, 34 * u, a(Style.C.WHITE, k0)), ty + 40 * u, 1 }
  Pages[V.page][2](G, V.list)
  -- finir la course
  local label, by, bs = 'FINIR LA COURSE', e.y - 92 * u, 26 * u
  local s = m == 'X360' and Sym.pad('A') or Sym.key(13)
  local bw = Style.measure(label, bs, 'bold') + Sym.width(s, 36 * u) + 74 * u
  local bx = x + W - bw
  ui.drawRectFilled(vec2(bx, by), vec2(x + W, by + 60 * u), a(RED, k0), 5 * u)
  if (V.k or 0) > 0 then ui.drawRectFilled(vec2(bx, by), vec2(bx + bw * V.k, by + 60 * u), rgbm(1, 1, 1, 0.3), 5 * u) end
  Sym.draw(s, bx + 22 * u, by + 12 * u, 36 * u, a(Style.C.WHITE, k0))
  G.text(label, bs, x + W - 26 * u - Style.measure(label, bs, 'bold'), by + 13 * u, Style.C.WHITE, k0, 'bold')
  zones[#zones + 1] = { bx, by, x + W, by + 60 * u, 'fin' }
  local tip = m == 'WHEEL' and 'Garde un bouton du volant enfoncé (pas une palette), ou clique' or 'Garde le bouton enfoncé, ou clique'
  G.right(tip, 18 * u, bx - 20 * u, by + 19 * u, DIM, k0, 'med')
  -- souris ; CSP deplace aussi le curseur avec la croix du volant : on l'ignore juste apres une page tournee
  if V.t > C.dark + 0.5 and V.t - (V.nav or -1) > 0.35 and try(ui.mouseClicked) == true then
    local q = ui.mouseLocalPos()
    for _, z in ipairs(zones) do
      if q.x >= z[1] and q.x < z[3] and q.y >= z[2] and q.y < z[4] then
        if z[5] == 'page' then turn(z[6] - V.page) elseif z[5] == 'fin' then V.click = 'fin' else turn(z[5]) end
        break
      end
    end
  end
  local out = V.quit and math.min(1, V.quit / C.out) or 0
  if dark > 0 or out > 0 then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, math.max(V.cam and dark or 0, out))) end
end
local function shield(f)
  local ok, err = pcall(f)
  if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)); if V then stop() end Fin.release('erreur d\'affichage') end
end
pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'game' and mode ~= 'results' then return end
    if V then shield(draw) return V and true or nil end
    if mode ~= 'results' or not Fin.own then return end
    -- le menu de resultats du jeu est cache : une scene, le tour de cooldown avec les applis, ou l'attente de la suite
    if Terminer.hud() then return true end
    Tableau.hud()
    return 'apps'
  end, true)
end)
pcall(ac.onRelease, function() stop() Musique.stop() end)
return M
