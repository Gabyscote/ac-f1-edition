-- Tour de formation : le jeu le compte comme un tour de course (il n'y a plus de relance de seance). Ici on le retire partout ou un tour est lu :
-- ac.getCar(i).lapCount, sessionLapCount, previousLapTimeMs, bestLapTimeMs, lastSplits, lapTimeMs et ac.getSession(k).laps.
-- Lu par notre appli ET par le HUD CMRT (le launcher recopie ce fichier au debut du HUD, app/lib/apps.js) : rien d'autre que ac.* ici.
-- gabyStrat.tour : « 0 » rien a retirer ; « 1|voiture:ms;... » un tour a retirer, ms = temps a ajouter au premier tour de course de la voiture
-- (de l'extinction des feux au passage de la ligne ; negatif quand la grille est apres la ligne).
local T = { on = false }
local add, seen, at = {}, nil, nil
local rawCar, rawSes = ac.getCar, ac.getSession

function T.poll()
  local s = ac.load and ac.load('gabyStrat.tour')
  if s == seen then return end
  seen, add = s, {}
  T.on = type(s) == 'string' and s:sub(1, 1) == '1'
  if T.on then for i, ms in s:gmatch('(%d+):(%-?%d+)') do add[tonumber(i)] = tonumber(ms) end end
end
-- le HUD n'appelle pas poll : son horloge (Time) change a chaque image
local function fresh() if Time ~= at then at = Time; T.poll() end end

-- meilleur tour : celui du jeu vaut parfois son premier tour, compte depuis la ligne et non depuis le feu vert ; first = ce tour, tel quel
local first, rest, count = {}, {}, {}
local function best(c)
  local i, n, b, last = c.index, c.lapCount, c.bestLapTimeMs, c.previousLapTimeMs
  if n < 2 then first[i], rest[i], count[i] = nil, nil, nil return 0 end
  if n ~= count[i] then
    count[i] = n
    if c.isLastLapValid ~= false and last > 0 then
      if n == 2 then first[i], rest[i] = last, nil else rest[i] = math.min(rest[i] or last, last) end
    end
  end
  if not first[i] then return b end
  return math.min(first[i] + (add[i] or 0), b ~= first[i] and b > 0 and b or rest[i] or 1e9)
end
local NUL = setmetatable({}, { __index = function() return 0 end })   -- aucun secteur
local READ = {
  lapCount = function(c) return math.max(0, c.lapCount - 1) end,
  sessionLapCount = function(c) return math.max(0, c.sessionLapCount - 1) end,
  previousLapTimeMs = function(c)
    local n = c.lapCount
    if n < 2 or c.previousLapTimeMs <= 0 then return 0 end
    return c.previousLapTimeMs + (n == 2 and add[c.index] or 0)
  end,
  bestLapTimeMs = best,
  lastSplits = function(c) return c.lapCount < 2 and NUL or c.lastSplits end,   -- le HUD CMRT en refait le « dernier tour » quand celui-ci vaut 0
  lapTimeMs = function(c) return c.lapCount == 1 and math.max(0, c.lapTimeMs + (add[c.index] or 0)) or c.lapTimeMs end,
}
local cars, sessions = {}, {}
local function view(cache, key, real, read)
  local v = cache[key]
  if not v then
    local box = {}
    v = { box = box, p = setmetatable({}, { __index = function(_, k) local f = read[k]; if f then return f(box.o) end return box.o[k] end }) }
    cache[key] = v
  end
  v.box.o = real
  return v.p
end
local LAPS = { laps = function(s) return s.type == ac.SessionType.Race and s.laps > 0 and s.laps - 1 or s.laps end }

-- ac.getCar est une table appelable dans CSP (ac.getCar.leaderboard(0)...) : on garde ces autres formes
ac.getCar = setmetatable({}, { __index = type(rawCar) == 'table' and rawCar or nil, __call = function(_, i)
  fresh()
  local c = rawCar(i)
  if not T.on or not c then return c end
  return view(cars, i or -1, c, READ)
end })
ac.getSession = function(k)
  fresh()
  local s = rawSes(k)
  if not T.on or not s then return s end
  return view(sessions, k or -1, s, LAPS)
end
T.car = rawCar

return T
