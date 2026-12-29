-- Fin de course quand tu le decides : apres la ligne tu roules ou tu veux, tu rentres et te gares comme tu veux. Un rappel en haut de l'ecran
-- montre le bouton a garder enfonce ; il lance la courte cinematique (arrivee.lua), gare la voiture a son stand, puis le classement final (final.lua).
-- Gabriel Roger & Claude, 2026
local M = { on = false } -- on : la cinematique ou l'ecran noir est a l'ecran
local okS, Style = pcall(require, 'cmrtstyle')
local Passer, Sym = require('passer'), require('symboles')
local Arrivee, Fin = require('arrivee'), require('fin')
local C = {
  wait = 1.5,      -- s apres la ligne avant de proposer le bouton
  hold = 0.8,      -- s d'appui sur le bouton
  still = 1.2,     -- s d'appui sur n'importe quel bouton du volant, voiture a l'arret
  dark = 0.5,      -- s de fondu au noir
  setup = 0.6,     -- s d'ecran noir pour garer la voiture
}
M.config = C
local OWN, BACK = 'gaby.f1e/Terminer la course', 'gaby.f1e/Retour en arriere' -- le retour en arriere ne sert plus apres la ligne : son bouton marche aussi
local cfg, S, V = nil, nil, nil -- reglages ; course suivie ; { phase = 'scene' | 'noir', t }
local btns

local function say(t) ac.log('[F1E terminer] ' .. t) end
local function dot(a, b) return a.x * b.x + a.y * b.y + a.z * b.z end

local function abort(why)
  if not V then return end
  Arrivee.stop()
  pcall(physics.lockUserControlsFor, 0)
  if why then say(why) end
  V, M.on = nil, false
  pcall(ac.store, 'gabyStrat.scene', 0)
end
M.stop = abort
function M.configure(c)
  abort()
  S = nil
  cfg = okS and c and tonumber(c.FINAL or 0) == 1 and c or nil
  if cfg and not btns and ac.ControlButton then
    btns = {}
    for k, key in pairs({ [OWN] = ui.KeyIndex.Return, [BACK] = ui.KeyIndex.J }) do
      local ok, b = pcall(ac.ControlButton, k, { keyboard = { key = key } })
      if ok and b then btns[#btns + 1] = b end
    end
  end
end
function M.wanted() return S ~= nil and S.t ~= nil and not S.done end -- le bouton est propose, rien n'est encore termine
function M.ready() return S ~= nil and S.ready == true end            -- place au classement final

function M.go() if M.wanted() then S.go = true end end                -- comme un appui (essais en jeu)

-- ---------- garer la voiture ----------
-- ou elle est si tu t'es deja arrete dans les stands, sinon a son emplacement
local function park()
  local me = ac.getCar(0)
  if (me.isInPitlane or me.isInPit) and (me.speedKmh or 0) < 5 then return end
  local t = me.pitTransform
  local p = t and t.position
  if not p or p.x == 0 and p.z == 0 then return say('emplacement de stand inconnu') end
  V.box = { pos = vec3(p.x, p.y, p.z), dir = vec3(t.look.x, 0, t.look.z):normalize() }
  physics.setCarPosition(0, V.box.pos, V.box.dir * -1) -- la direction a donner est l'oppose du nez
end
-- si une version de CSP attend l'inverse, la voiture posee a l'envers est retournee
local function turn()
  if V.box and dot(ac.getCar(0).look, V.box.dir) < 0 then physics.setCarPosition(0, V.box.pos, V.box.dir) end
end

-- ---------- deroulement ----------
local function begin(sim)
  S.done, M.on = true, true
  V = { phase = 'noir', t = 0 }
  ac.store('gabyStrat.scene', 1)
  local ok, yes = pcall(Arrivee.start, sim)
  if ok and yes then V.phase = 'scene' elseif not ok then say('scene : ' .. tostring(yes)) end
end
local function play(dt, sim)
  if Fin.menu(sim) then return abort('menu du jeu') end
  V.t = V.t + dt
  if not Arrivee.driving() then
    pcall(physics.lockUserControlsFor, 0.5)
    pcall(physics.forceUserBrakesFor, 0.5, 1)
  end
  if V.phase == 'scene' then
    local ok, more = pcall(Arrivee.play, dt)
    if not ok then say('scene : ' .. tostring(more)); Arrivee.stop() end
    if not ok or not more then V.phase, V.t = 'noir', 0 end
    return
  end
  if V.t < C.dark then
    if Arrivee.on then pcall(Arrivee.play, dt) end -- le dernier plan continue sous le fondu
    return
  end
  if not V.set then
    V.set = true
    Arrivee.stop()
    if physics.allowed() then
      local ok, err = pcall(park)
      if not ok then say('ta voiture : ' .. tostring(err)) end
    end
  elseif not V.turned and V.t >= C.dark + 0.3 then V.turned = true; pcall(turn)
  elseif V.t >= C.dark + C.setup then S.ready, V, M.on = true, nil, false end -- final.lua prend la suite, sur un ecran deja noir
end

-- part de l'appui, 0 a 1
local function press(dt, me)
  local down = false
  for _, b in ipairs(btns or {}) do down = down or b:down() == true end
  if not down then S.armed = true end -- encore enfonce en passant la ligne : il faut relacher
  S.held = down and S.armed and S.held + dt or 0
  local k = S.held / C.hold
  S.still = (me.speedKmh or 0) < 2 and S.still + dt or 0
  if S.still < 1 then S.any = nil
  else
    S.any = S.any or Passer(C.still)
    local _, p = S.any(dt)
    k = math.max(k, p)
  end
  return math.min(1, k)
end

function M.update(dt, sim)
  if not cfg then return end
  local ses, me = ac.getSession(sim.currentSessionIndex), ac.getCar(0)
  if not me or not ses or ses.type ~= ac.SessionType.Race or not Fin.last(sim) or sim.isVRMode or sim.isOnlineRace then abort() S = nil return end
  if sim.isPaused and not Fin.own then return end
  if not S or not sim.isSessionStarted and not Fin.own and S.seen > 0 then abort(); S = { seen = 0, held = 0, still = 0 } end -- aussi quand la course est recommencee
  if not sim.isSessionStarted and not Fin.own then return end
  if V then
    local ok, err = pcall(play, dt, sim)
    if not ok then abort('erreur : ' .. tostring(err)); S.ready = true end
    if V then Fin.hold() end
    return
  end
  if S.done then return end
  if not me.isRaceFinished then S.seen = S.seen + dt return end
  if S.seen < 5 then S.done = true return end -- appli relancee apres l'arrivee
  if Fin.menu(sim) then S.done = true return end -- menu du jeu demande avec Echap
  S.t = (S.t or 0) + dt
  if S.t < C.wait then return end
  Fin.hold() -- on t'attend aussi longtemps qu'il faut
  S.k = press(dt, me)
  if S.k >= 1 or S.go then begin(sim) end
end

-- ---------- affichage ----------
-- le bouton a montrer : le sien s'il est sur le volant, sinon celui du retour en arriere, sinon la touche du clavier
local function symbol()
  local own, back = Sym.of(OWN, 13), Sym.of(BACK)
  if own and own.t ~= 'key' then return own end
  return back and back.t ~= 'key' and back or own or Sym.key(13)
end
local function draw()
  local e = ui.windowSize()
  local u = e.y / 1080
  if V then
    if V.phase == 'noir' then ui.drawRectFilled(vec2(0, 0), e, rgbm(0, 0, 0, math.min(1, V.t / C.dark))) end
    return
  end
  local s, size = S.sym, 34 * u
  local parts = { 'Garde', s, 'enfoncé pour terminer la course' }
  local w = Sym.rowWidth(parts, size) + 56 * u
  local tip = S.still >= 1 and Sym.method() == 'WHEEL' and 'ou n\'importe quel bouton du volant' or nil
  local h = (tip and 88 or 58) * u
  local x, y = Place.at('centre', w, h)
  x = x + w / 2
  ui.drawRectFilled(vec2(x - w / 2, y), vec2(x + w / 2, y + h), rgbm(0, 0, 0, 0.78), 6 * u)
  if (S.k or 0) > 0 then ui.drawRectFilled(vec2(x - w / 2, y + h - 5 * u), vec2(x - w / 2 + w * S.k, y + h), Style.TV.RED) end
  Sym.row(parts, size, x, y + 12 * u, Style.C.WHITE, Style.C.WHITE)
  if tip then Style.text(tip, 18 * u, vec2(x - Style.measure(tip, 18 * u, 'med') / 2, y + 54 * u), Style.C.GRAY, 'med') end
end
-- vrai : plein ecran, ni compteurs ni applis
function M.hud()
  if not cfg or not S then return end
  local full = V and (Arrivee.hud() or V.phase == 'noir' and V.t >= C.dark)
  if V or M.wanted() and S.t >= C.wait then
    if not V and (not S.sym or S.t >= (S.symT or 0)) then S.sym, S.symT = symbol(), S.t + 5 end
    local ok, err = pcall(draw)
    if not ok and not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
  end
  return full and true or nil
end
pcall(function() ui.onExclusiveHUD(function(mode) if mode == 'game' then return M.hud() end end, true) end) -- « results » : final.lua
pcall(ac.onRelease, abort)
return M
