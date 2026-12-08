-- Chrono des stands : temps passe dans la voie des stands et temps a l'arret (toi)
-- Gabriel Roger & Claude, 2026
local P = { inPit = false, t0 = 0, stopT = 0, stopping = false, lastLane = nil, lastStop = nil, shownUntil = -1, clock = 0, sess = -1 }

local function fmt(s) return (string.format('%.1f', s):gsub('%.', ',')) .. ' s' end

function P.update(dt)
  P.clock = P.clock + dt
  local sim = ac.getSim()
  if sim.currentSessionIndex ~= P.sess then P.sess = sim.currentSessionIndex; P.inPit = false; P.shownUntil = -1 end
  local me = ac.getCar(0)
  if not me then return end
  local lane = me.isInPitlane
  if lane and not P.inPit then P.inPit = true; P.t0 = P.clock; P.stopT = 0; P.stopping = false end
  if lane then
    local stopped = me.speedKmh < 1
    if stopped then P.stopT = P.stopT + dt end
    P.stopping = stopped
  end
  if not lane and P.inPit then
    P.inPit = false
    P.lastLane = P.clock - P.t0; P.lastStop = P.stopT
    P.shownUntil = P.clock + 8
  end
end

local function box(x, y, w, h, title, value, col)
  ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), rgbm(0.05, 0.05, 0.07, 0.9))
  ui.drawRectFilled(vec2(x, y), vec2(x + 4, y + h), col)
  ui.dwriteDrawText(title, 11, vec2(x + 12, y + 6), rgbm(0.7, 0.7, 0.75, 1))
  ui.dwriteDrawText(value, 22, vec2(x + 12, y + 20), rgbm(1, 1, 1, 1))
end

function P.draw()
  local lane, stop
  if P.inPit then lane = P.clock - P.t0; stop = P.stopT
  elseif P.clock < P.shownUntil then lane = P.lastLane; stop = P.lastStop
  else return end
  local red = rgbm(0.88, 0.02, 0.02, 1)
  local yel = rgbm(1, 0.8, 0.1, 1)
  box(0, 0, 150, 52, P.inPit and 'VOIE DES STANDS' or 'TEMPS DANS LES STANDS', fmt(lane), red)
  box(156, 0, 120, 52, P.stopping and 'ARRÊT EN COURS' or 'ARRÊT', fmt(stop or 0), P.stopping and yel or red)
end

return P
