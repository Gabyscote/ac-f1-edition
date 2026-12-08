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

local Sty = require('cmrtstyle')

local function cell(x, title, value, col)
  Sty.text(title, 9, vec2(x, 5), Sty.C.GRAY, 'bold')
  Sty.text(value, 21, vec2(x, 19), col or Sty.C.WHITE, 'bold')
end

function P.draw()
  local lane, stop
  if P.inPit then lane = P.clock - P.t0; stop = P.stopT
  elseif P.clock < P.shownUntil then lane = P.lastLane; stop = P.lastStop
  else return end
  Sty.panel(0, 0, 276, 50, P.stopping and Sty.C.YELLOW or Sty.C.RED)
  cell(14, P.inPit and 'VOIE DES STANDS' or 'TEMPS DANS LES STANDS', fmt(lane), Sty.C.WHITE)
  cell(158, P.stopping and 'ARRÊT EN COURS' or 'ARRÊT', fmt(stop or 0), P.stopping and Sty.C.YELLOW or Sty.C.WHITE)
end

return P
