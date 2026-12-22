-- Roule des tours simules a travers trace.lua, sans Assetto Corsa. Lance par tests/tours.test.js :
-- luajit tests/lua/trace_test.lua <scenario.lua> <dossier du jeu>
package.path = 'lua/Gaby_Strategie_IA/?.lua;' .. package.path
local W, OUT = dofile(arg[1]), arg[2]
local cars, saved, clock = {}, 0, 0
ac = {
  getFolder = function() return OUT end, FolderID = { ACAppsLua = 1 }, SessionType = { Practice = 1, Qualify = 2, Race = 3 },
  getCar = function(i) return cars[i] end, getSession = function() return { type = W.type } end, getTrackID = function() return 'essai' end, getTrackLayout = function() return '' end,
  getCarID = function(i) return 'voiture' end, getDriverName = function(i) return W.cars[i + 1].name end, getTyresName = function() return 'S' end,
}
os.time = function() return W.time end
io.createDir = function() end
io.save = function(f, t) saved = saved + 1; local h = assert(io.open(f, 'wb')); h:write(t); h:close() end
local T = require('trace')
local sim = { carsCount = #W.cars, currentSessionIndex = 0, trackLengthM = W.len, rainWetness = 0 }
T.configure(W.cfg)
-- chaque voiture enchaine ses tours ; ligne de chrono decalee de W.line metres par rapport au debut du trace
for i, c in ipairs(W.cars) do cars[i - 1] = { n = 1, m = 0, lapCount = 0, isActive = true, compoundIndex = 0, position = { x = 0, z = 0 }, splinePosition = 0, lapTimeMs = 0, previousLapTimeMs = 0, speedKmh = 0 } end
local dt, running = 1 / 57, true
while running do
  running = false
  clock = clock + dt * 1000
  for i, c in ipairs(W.cars) do
    local s, lap = cars[i - 1], W.laps[c.laps[cars[i - 1].n]]
    if lap then
      running = true
      s.time = (s.time or 0) + dt * 1000
      if s.time >= lap.ms then
        s.time = s.time - lap.ms; s.n = s.n + 1; s.m = 0; s.lapCount = s.lapCount + 1; s.previousLapTimeMs = lap.ms; s.isLastLapValid = not lap.cut
        lap = W.laps[c.laps[s.n]] or lap
      end
      while s.m < W.len - 1 and lap.at[s.m + 2] <= s.time do s.m = s.m + 1 end
      local f = (s.time - lap.at[s.m + 1]) / (lap.at[s.m + 2] - lap.at[s.m + 1])
      local k = (s.m + W.line) % W.len
      s.splinePosition = ((s.m + f + W.line) / W.len) % 1
      -- le chrono du jeu se remet a zero une image apres le compteur de tours
      s.lapTimeMs = s.late and s.time or (s.n > 1 and s.time < dt * 1000 and lap.ms or s.time)
      s.speedKmh, s.brake, s.gas, s.position = lap.v[k + 1] * 3.6, lap.brake[k + 1], lap.gas[k + 1], { x = W.xy[2 * k + 1], z = W.xy[2 * k + 2] }
      s.isInPitlane = lap.pit and s.m < 200 or false
    end
  end
  T.update(dt, sim, false)
end
T.save()
print('fichiers ecrits : ' .. saved)
