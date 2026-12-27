-- Classement final, devant le ciel du circuit, apres le podium : places, ecarts, meilleurs tours, arrets, places gagnees. Puis le jeu se ferme
-- et le launcher reprend la main ; le resultat et le replay sont enregistres par le jeu en quittant, comme depuis son menu.
-- Gabriel Roger & Claude, 2026
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')
local Passer = require('passer')
local Arrivee, Podium, Tableau, Bilan, Fin = require('arrivee'), require('podium'), require('tableau'), require('bilan'), require('fin')
local C = { dark = 0.5, show = 22, out = 0.8, hold = 0.6, row = 0.09 } -- s : fondu, duree, fondu de sortie, appui pour passer, entre deux lignes
M.config = C
local cfg, V, done = nil, nil, false
local PURPLE, UP_, DOWN = rgbm(0.72, 0.35, 1, 1), rgbm(0.04, 0.81, 0.25, 1), rgbm(1, 0.3, 0.26, 1)
local RED, INK, DIM = rgbm(0.88, 0.02, 0.02, 1), rgbm(0.05, 0.05, 0.07, 1), rgbm(0.72, 0.72, 0.76, 1)
local function say(t) ac.log('[F1E final] ' .. t) end
local function smooth(x) x = math.max(0, math.min(1, x)); return x * x * (3 - 2 * x) end

local function stop()
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  V, M.on = nil, false
  pcall(ac.store, 'gabyStrat.scene', 0)
end
M.stop = stop
function M.configure(c) stop(); done = false; cfg = okS and c and tonumber(c.FINAL or 0) == 1 and c or nil end

local function start(sim)
  local list = Bilan.ranking()
  if #list == 0 then done = true; return Fin.release('aucun classement') end
  local best
  for _, r in ipairs(list) do if r.d.best and (not best or r.d.best < best.d.best) then best = r end end
  V = { t = 0, list = list, best = best, skip = Passer(C.hold), cam = ac.grabCamera('AC Paddock : classement') or nil }
  local ok, p = pcall(function() return ac.trackCoordinateToWorld(vec3(0, 0, 0)) end)
  V.at = ok and p or ac.getCar(0).position
  if V.cam then V.cam.ownShare = 0 end
  done, M.on = true, true
  ac.store('gabyStrat.scene', 1)
end
local function play(dt)
  V.t = V.t + dt
  pcall(physics.lockUserControlsFor, 0.5)
  pcall(physics.forceUserBrakesFor, 0.5, 1)
  if V.cam and V.t >= C.dark then -- au-dessus du circuit, le regard monte vers le ciel
    local k = smooth((V.t - C.dark) / 9)
    local a = 0.6 + V.t * 0.008
    V.cam.transform.position = vec3(V.at.x - math.sin(a) * 260, V.at.y + 95, V.at.z - math.cos(a) * 260)
    V.cam.transform.look = vec3(math.sin(a), -0.3 + 0.62 * k, math.cos(a))
    V.cam.transform.up, V.cam.fov, V.cam.ownShare = vec3(0, 1, 0), 45, 1
  end
  if not V.quit and V.t > 1.5 and (V.skip(dt) or V.t >= C.show) then V.quit = 0 end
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
  if Arrivee.busy() or Podium.on or Fin.menu(sim) then return end
  -- apres le podium ; sinon quand le jeu a fini la course et que le podium n'a plus rien a montrer
  if Podium.seen() or Fin.over() and not Podium.wanted() then
    local ok, err = pcall(start, sim)
    if not ok then done = true; stop(); say('erreur : ' .. tostring(err)); Fin.release('erreur') end
  end
end

-- ---------- affichage ----------
local function a(col, k) return rgbm(col.r, col.g, col.b, col.mult * k) end
local function chrono(ms) ms = math.floor(ms + 0.5); return string.format('%d:%02d.%03d', math.floor(ms / 60000), math.floor(ms / 1000) % 60, ms % 1000) end
local function gap(r, k)
  if not r.fin then return r.out and 'ABANDON' or 'EN PISTE' end
  if k == 1 then local s = r.t; return s >= 3600 and string.format('%d:%02d:%06.3f', math.floor(s / 3600), math.floor(s / 60) % 60, s % 60) or chrono(s * 1000) end
  if r.gap then return r.gap >= 60 and '+' .. chrono(r.gap * 1000) or string.format('+%.3f', r.gap) end
  return r.down and '+' .. r.down .. (r.down > 1 and ' tours' or ' tour') or ''
end
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  local dark = V.t < C.dark and V.t / C.dark or math.max(0, 1 - (V.t - C.dark) / 0.5)
  if V.cam and V.t < C.dark then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, dark)) return end
  ui.drawRectFilled(vec2(0, 0), e, rgbm(0.024, 0.04, 0.095, V.cam and 0.5 or 1))
  local W = math.min(e.x - 160 * u, 1560 * u)
  local x, t0 = (e.x - W) / 2, V.t - C.dark
  local text = function(t, s, tx, ty, col, k, kind) Style.text(t, s, vec2(tx, ty), a(col, k), kind) end
  local right = function(t, s, tx, ty, col, k, kind) text(t, s, tx - Style.measure(t, s, kind), ty, col, k, kind) end
  local k0 = smooth(t0 / 0.6)
  ui.drawRectFilled(vec2(x, 60 * u), vec2(x + 10 * u, 60 * u + 66 * u * k0), RED)
  text('CLASSEMENT FINAL', 50 * u, x + 30 * u, 58 * u, Style.C.WHITE, k0, 'bold')
  local ok, track = pcall(ac.getTrackName)
  if ok and track then right(tostring(track), 24 * u, x + W, 82 * u, DIM, k0, 'med') end
  local n = #V.list
  local h = math.min(46 * u, (e.y - 300 * u) / n)
  local size, y = math.min(23 * u, h * 0.6), 180 * u
  -- colonnes, du bord droit vers la gauche
  local cE, cT, cA, cG = x + W - 24 * u, x + W * 0.80, x + W * 0.64, x + W * 0.53
  for _, c in ipairs({ { 'ÉCART', cE }, { 'MEILLEUR TOUR', cT }, { 'ARRÊTS', cA }, { 'PLACES', cG } }) do right(c[1], 16 * u, c[2], y - 28 * u, DIM, k0, 'med') end
  for k, r in ipairs(V.list) do
    local s, me = smooth((t0 - 0.5 - k * C.row) / 0.35), r.i == 0
    if s > 0 then
      local ry = y + (k - 1) * h
      local rx, ty, col = x - 50 * u * (1 - s), ry + (h - 4 * u - size * 1.25) / 2, me and INK or Style.C.WHITE
      ui.drawRectFilled(vec2(rx, ry), vec2(rx + W, ry + h - 4 * u), me and rgbm(0.95, 0.95, 0.97, 0.95 * s) or rgbm(0.04, 0.055, 0.115, 0.88 * s))
      ui.drawRectFilled(vec2(rx, ry), vec2(rx + 8 * u, ry + h - 4 * u), a(okH and Hud and Hud.colorOf and Hud.colorOf(r.i) or DIM, s))
      right(tostring(k), size * 1.1, rx + 62 * u, ty - size * 0.06, col, s, 'bold')
      text(r.name, size, rx + 90 * u, ty, col, s, 'bold')
      if r.pen > 0 then
        local t = '+' .. r.pen .. ' s'
        local px = rx + 106 * u + Style.measure(r.name, size, 'bold')
        ui.drawRectFilled(vec2(px, ty), vec2(px + Style.measure(t, size * 0.8, 'bold') + 12 * u, ty + size * 1.2), a(RED, s), 3 * u)
        text(t, size * 0.8, px + 6 * u, ty + size * 0.1, Style.C.WHITE, s, 'bold')
      end
      local g = r.start and r.fin and r.start - r.n
      if g then right(g > 0 and '+' .. g or g < 0 and tostring(g) or '=', size, cG, ty, g > 0 and UP_ or g < 0 and DOWN or me and INK or DIM, s, 'bold') end
      right(tostring(r.d.stops), size, cA, ty, col, s, 'med')
      if r.d.best then right(chrono(r.d.best), size, cT, ty, r == V.best and PURPLE or col, s, r == V.best and 'bold' or 'med') end
      right(gap(r, k), size, cE, ty, col, s, 'bold')
    end
  end
  local t = 'Retour au launcher : maintiens un bouton du volant ou Espace'
  text(t, 18 * u, e.x - x - Style.measure(t, 18 * u, 'med'), e.y - 62 * u, Style.C.WHITE, 0.75 * k0, 'med')
  ui.drawRectFilled(vec2(x, e.y - 30 * u), vec2(x + W * math.min(1, V.t / C.show), e.y - 26 * u), a(RED, k0))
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
    if Podium.on then return Podium.hud() end
    Podium.hud(); Tableau.hud()
    return 'apps'
  end, true)
end)
pcall(ac.onRelease, stop)
return M
