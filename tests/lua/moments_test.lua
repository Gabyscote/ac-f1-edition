-- Roule une course ecrite a l'avance a travers moments.lua, puis rejoue son replay, sans Assetto Corsa. Lance par tests/moments.test.js :
-- luajit tests/lua/moments_test.lua <dossier du jeu>
package.path = 'lua/Gaby_Strategie_IA/?.lua;' .. package.path
local OUT = arg[1]
local cars, now, onHit = {}, 1700000000, nil
local L, dt = 5000, 1 / 50
local V = {}; V.__index = V; V.__sub = function(a, b) return setmetatable({ v = a.v - b.v }, V) end
function V:length() return math.abs(self.v) end
local rec, stream, sim = {}, { id = 0, t = 0 }, { carsCount = 5, currentSessionIndex = 0, trackLengthM = L, replayFrameMs = 30 }
local jumps, opened, focus, toggled = 0, 0, nil, 0
local function shown() local f = rec[(sim.replayCurrentFrame or 0) + 1]; stream.id, stream.t = f[1], f[2] end
local NAMES = { [0] = 'Gaby', 'Alonso', 'Bottas', 'Colapinto', 'Hamilton' }
ac = {
  getFolder = function() return OUT end, FolderID = { ACAppsLua = 1 }, SessionType = { Practice = 1, Qualify = 2, Race = 3 },
  getCar = function(i) return cars[i] end, getSession = function(i) return { type = i == 0 and 2 or 3 } end, getTrackID = function() return 'essai' end, getTrackLayout = function() return '' end,
  getCarID = function() return 'voiture' end, getDriverName = function(i) return NAMES[i] end, getSim = function() return sim end,
  onCarCollision = function(_, f) onHit = f end, StructItem = { key = function() end, int32 = function() end, float = function() end }, ReplayStream = function() return stream end,
  setReplayPosition = function(f) assert(f >= 0 and f < sim.replayFrames and f == math.floor(f), 'image ' .. f); jumps = jumps + 1; sim.replayCurrentFrame = f; shown() end,
  tryToToggleReplay = function() toggled = toggled + 1; sim.isReplayActive = true; sim.replayCurrentFrame = #rec - 1; sim.replayFrames = #rec; shown() end,
  setWindowOpen = function(_, v) if v then opened = opened + 1 end end, focusCar = function(i) focus = i end,
}
rgbm = function() return {} end
os.time = function() return now end
io.createDir = function() end
io.save = function(f, t) local h = assert(io.open(f, 'wb')); h:write(t); h:close() end
io.load = function(f) local h = io.open(f, 'rb'); if not h then return nil end; local t = h:read('*a'); h:close(); return t end
-- le JSON ecrit par l'appli ne contient ni accolade ni crochet dans ses textes : une conversion simple suffit
JSON = { parse = function(t) return assert(loadstring('return ' .. t:gsub('%[', '{'):gsub('%]', '}'):gsub('"([%w_]+)":', '%1=')))() end }
local M = require('moments')
M.place = function(_, s) return 1, nil, nil, 'secteur ' .. (math.floor(s * 3) + 1) end

local function car(p, v) return { p = p, speedKmh = v, velocity = setmetatable({ v = v / 3.6 }, V), lapCount = 0, splinePosition = p % 1, isActive = true, collidedWith = 0 } end
-- grille : Gaby 4e ; Hamilton loin derriere
for i, p in pairs({ [1] = -0.002, [2] = -0.004, [3] = -0.006, [0] = -0.008, [4] = -0.030 }) do cars[i] = car(p, 0) end
local clock, plan, frameT = 0, {}, 0
local function at(t, f) plan[#plan + 1] = { t = t, f = f } end
local function run(to)
  while clock < to do
    clock = clock + dt
    for k = #plan, 1, -1 do if clock >= plan[k].t then plan[k].f(); table.remove(plan, k) end end
    for _, c in pairs(cars) do
      local old = c.p
      c.p = c.p + c.speedKmh / 3.6 * dt / L
      if math.floor(c.p) > math.floor(old) and c.p > 1 then c.late = true elseif c.late then c.late = nil; c.lapCount = c.lapCount + 1 end -- compteur de tours une image en retard
      c.splinePosition, c.velocity.v = c.p % 1, c.speedKmh / 3.6
    end
    M.update(dt, sim)
    frameT = frameT + dt * 1000
    while frameT >= 30 do frameT = frameT - 30; rec[#rec + 1] = { stream.id, stream.t } end
  end
end
local function speed(i, v) return function() cars[i].speedKmh = v end end

M.configure({ CLS = '', CAT = 'f1', MPGHOST = -1 })
run(20) -- qualifications, dans le meme replay
sim.currentSessionIndex = 1
M.configure({ CLS = '', CAT = 'f1', MPGHOST = -1 })
-- la seance change avant que le jeu pose les voitures sur la grille et remette les tours a zero : rien de ce qui precede ne compte
local grille = {}
for i = 0, 4 do local c = cars[i]; grille[i] = c.p; c.p = c.p + 0.9 * (i % 2); c.lapCount, c.splinePosition = 2 + i % 3, c.p % 1 end
run(20.5)
for i = 0, 4 do local c = cars[i]; c.p, c.lapCount = grille[i], 0 end
at(25, function() sim.isSessionStarted = true; for i = 0, 4 do cars[i].speedKmh = 200 end; cars[0].speedKmh = 215 end) -- passe Colapinto au depart
at(29, speed(0, 200))
at(60, speed(0, 215)) at(62.6, speed(0, 200))            -- depasse Bottas
at(90, function() cars[1].isInPitlane = true; cars[1].speedKmh = 80 end) at(100, function() cars[1].isInPitlane = false; cars[1].speedKmh = 200 end) -- Alonso s'arrete : pas un depassement
at(120, function() -- contact avec Bottas, qui repasse avec Colapinto
  cars[2].speedKmh = 230; cars[0].speedKmh = 200; cars[2].velocity.v = 230 / 3.6; cars[0].collidedWith = 3; onHit(0); cars[2].collidedWith = 1; onHit(2); cars[0].speedKmh = 150 end)
at(124, speed(0, 200)) at(126, speed(2, 200))
at(160, function() cars[0].collidedWith = 0; onHit(0); cars[0].speedKmh = 60 end) at(163, speed(0, 200)) -- mur
at(200, function() cars[0].collidedWith = 0; onHit(0) end) -- vibreur : rien
at(230, function() cars[0].isRaceFinished = true end)
run(235)

local list = {}
for line in io.load(OUT .. '/Gaby_Strategie_IA/data/moments/1700000000.json'):gmatch('{"k".-}') do list[#list + 1] = line end
-- juste apres la course : le replay s'ouvre et se place, meme si son debut a ete efface
local function wait(n) for _ = 1, n do M.update(dt, sim) end end
local function verify(k, what)
  jumps = 0; M.show(k); wait(200)
  print(string.format('%s|%d|%.1f|%d|%s', what, stream.id, stream.t, jumps, M.note))
end
verify(2, 'apres'); verify(3, 'encore')
print('ouvert|' .. toggled .. '|' .. opened .. '|' .. tostring(focus))
for _ = 1, 3000 do table.remove(rec, 1) end
sim.replayFrames, sim.replayCurrentFrame = #rec, 0; shown()
verify(1, 'efface'); verify(3, 'tronque')
-- plus tard : jeu rouvert sur ce replay, le launcher demande un moment
package.loaded.moments = nil
sim = { carsCount = 5, currentSessionIndex = 0, trackLengthM = L, replayFrameMs = 30, isReplayOnlyMode = true, isReplayActive = true, replayFrames = #rec, replayCurrentFrame = 0 }
shown()
io.save(OUT .. '/Gaby_Strategie_IA/data/moments/ouvrir.json', '{"id":1700000000,"k":4,"at":1700000100}')
now = 1700000200
M = require('moments'); wait(200)
print(string.format('launcher|%d|%.1f|%d|%s', stream.id, stream.t, 0, M.note))
