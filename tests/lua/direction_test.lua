-- Simulation de la direction de course (drapeaux jaunes, VSC) sans Assetto Corsa.
-- Lancer depuis la racine du depot : luajit tests/lua/direction_test.lua
package.path = 'lua/Gaby_Strategie_IA/?.lua;' .. package.path

local store, calls, cars, sim, session, names
local function noop() end
ac = {
  log = noop, store = function(k, v) store[k] = v end, load = function(k) return store[k] end,
  getCar = function(i) return cars[i] end, getSession = function() return session end, getDriverName = function(i) return 'P' .. i end,
  getTrackSectorName = function(s) for _, n in ipairs(names) do if s >= n[1] and s <= n[2] then return n[3] end end return '' end,
  isLuaAppRunning = function() return true end, setMessage = noop, onSessionStart = noop,
  FlagType = { None = 0, Start = 1, Caution = 2, FasterCar = 12 }, SpawnSet = { Pits = 'PIT' },
}
physics = {
  -- comme le vrai jeu : « aucun » rend la main mais laisse le dernier drapeau affiche
  overrideRacingFlag = function(f) calls.flag = f; if f ~= 0 then calls.vu = f end end,
  setAITopSpeed = function(i, v) calls.top[i] = v end, setAIThrottleLimit = function(i, v) calls.gas[i] = v end, setAICaution = noop,
  forceUserThrottleFor = function() calls.cut = true end, setGentleStop = function(i, v) calls.stop = calls.stop or {}; calls.stop[i] = v end,
  teleportCarTo = function(i, _, garde) calls.garde = garde; calls.tp[#calls.tp + 1] = i; cars[i].isInPit = true; cars[i].speedKmh = 0 end,
}
store, calls = {}, { top = {}, tp = {}, gas = {} }
local D = require('direction')

local function world(n, laps)
  store, calls = {}, { top = {}, tp = {}, gas = {} }
  cars = {}
  for i = 0, n - 1 do cars[i] = { speedKmh = 250, splinePosition = (0.5 - i * 0.01) % 1, wheelsOutside = 0, isInPit = false, isInPitlane = false, isRaceFinished = false, isAIControlled = i > 0, isActive = true, lapCount = 5, bestLapTimeMs = 0 } end
  session = { laps = laps or 50, isTimedRace = false, durationMinutes = 0 }
  names = { { 0.68, 0.72, 'Turn 10 - Epingle' } }
  sim = { carsCount = n, trackLengthM = 4361, isSessionStarted = true, leaderLapCount = 5, sessionTimeLeft = 1e7, currentSessionIndex = 0 }
  -- # d'une table Lua ne compte pas l'indice 0 : meme convention que CSP (elements a partir de 0)
  sim.lapSplits = setmetatable({}, { __index = function(_, k) return ({ [0] = 0.3, [1] = 0.62 })[k] end, __len = function() return 2 end })
end
-- fait tourner t secondes ; hook(t) peut modifier les voitures
local log
local function run(t, race, hook, clear)
  local n = math.floor(t * 20)
  for k = 1, n do
    if hook then hook(k / 20) end
    D.update(0.05, sim, { race = race, scCar = -1, clear = clear })
    if D.track.mode == 'vsc' then log.vsc = log.vsc + 0.05; log.phases[D.track.phase] = true end
    if #D.track.yellows > 0 then log.yellow = log.yellow + 0.05 end
  end
end
local function start(cfg) log = { vsc = 0, yellow = 0, phases = {} }; D.configure(cfg) end
local function crash(i, s, outside) cars[i].speedKmh = 0; cars[i].splinePosition = s; cars[i].wheelsOutside = outside end
local n = 0
local function test(name, fn) fn(); n = n + 1; print('ok ' .. n .. ' - ' .. name) end
local F1 = { VSC = 1, CAT = 'f1' }

test('sortie de piste vite rattrapee : jaune local, pas de VSC', function()
  world(10); start(F1); run(60, true)
  crash(3, 0.7, 4); run(5, true); assert(log.yellow == 0); run(5, true); assert(#D.track.yellows == 1)
  cars[3].speedKmh = 120; run(5, true)
  assert(log.vsc == 0 and #D.track.yellows == 0 and log.yellow > 4 and log.yellow < 9)
end)
test('tete-a-queue de 2 s : rien', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 0); run(2, true); cars[3].speedKmh = 90; run(3, true)
  assert(log.vsc == 0 and log.yellow == 0)
end)
test('voiture arretee hors de la piste : jamais de VSC', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 4); run(19, true); assert(log.vsc == 0 and #D.track.yellows == 1)
end)
test('voiture arretee sur la piste : VSC apres 12 s, puis fin annoncee', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 0)
  run(11, true); assert(D.track.mode == 'green'); run(2, true)
  assert(D.track.mode == 'vsc' and D.track.phase == 'on' and D.track.limit >= 100 and D.track.limit <= 160 and D.track.label == 'VSC')
  assert(store['gabyStrat.dcVsc'] == 1)
  run(7, true); cars[3].isInPit = true; run(12, true); assert(D.track.phase == 'on'); run(5, true)
  assert(D.track.phase == 'ending' and D.track.left > 0 and store['gabyStrat.dcVsc'] == 2)
  run(15, true); assert(D.track.mode == 'green' and D.track.phase == nil and store['gabyStrat.dcVsc'] == 0 and log.vsc > 25 and log.vsc < 45)
  assert(calls.top[5] == 1e9, 'IA liberees')
end)
test('trois voitures au meme endroit : VSC rapide, meme hors piste', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 4); crash(4, 0.71, 4); crash(5, 0.72, 4); run(7, true)
  assert(D.track.mode == 'vsc' and #D.track.yellows == 1 and #D.track.yellows[1].cars == 3 and D.track.yellows[1].double)
end)
test('au plus une VSC pour 25 tours, et jamais au dernier tour', function()
  world(10, 18); start(F1); run(60, true)
  crash(3, 0.7, 0); run(14, true); assert(D.track.mode == 'vsc'); cars[3].speedKmh = 200; run(60, true); assert(D.track.mode == 'green'); run(200, true)
  crash(4, 0.7, 0); run(30, true); assert(D.track.mode == 'green')
  world(10, 18); start(F1); run(60, true); sim.leaderLapCount = 17; crash(3, 0.7, 0); run(30, true); assert(log.vsc == 0)
end)
test('depart arrete et premiere minute : pas de jaune sur la grille', function()
  world(10); for i = 0, 9 do cars[i].speedKmh = 0 end; start(F1); run(20, true); assert(log.yellow == 0)
end)
test('le joueur arrete ne sort pas de VSC et n\'est pas renvoye aux stands', function()
  world(10); start(F1); run(60, true); crash(0, 0.7, 0); run(60, true, nil, true); assert(log.vsc == 0 and #calls.tp == 0 and #D.track.yellows == 1)
end)
test('IA coincee en course : abandon, degats gardes, elle ne repart pas ; en essais elle peut repartir', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 4); run(30, true, nil, true)
  assert(#calls.tp == 1 and calls.garde == true and calls.stop[3] == true and calls.gas[3] == 0)
  D.reset(); assert(calls.stop[3] == false and calls.gas[3] == 1, 'seance recommencee : elle repart avec les autres')
  world(10); start(F1); run(60, false); crash(3, 0.7, 4); run(30, false)
  assert(#calls.tp == 1 and calls.garde == false and not calls.stop)
end)
test('regle VSC sur non : seulement des jaunes', function()
  world(10); start({ VSC = 0, CAT = 'f3' }); run(60, true); crash(3, 0.7, 0); run(30, true); assert(log.vsc == 0 and log.yellow > 20)
end)
test('essais libres : jaune avec secteur et virage, voitures degagees, jamais de VSC', function()
  world(10); start(F1); run(30, false)
  local id
  crash(3, 0.7, 0); crash(4, 0.702, 4); crash(5, 0.698, 4); run(5, false)
  local y = D.track.yellows[1]; id = y.id
  assert(#D.track.yellows == 1 and y.sector == 3 and y.turn == 10 and y.name == 'Epingle' and y.where == 'secteur 3, virage 10 (Epingle)')
  assert(y.ahead > 800 and y.ahead < 900, y.ahead); assert(calls.flag == ac.FlagType.Caution)
  assert(store['gabyStrat.dcText'] == 'DOUBLE JAUNE · SECTEUR 3 · VIRAGE 10', store['gabyStrat.dcText'])
  run(15, false); assert(D.track.yellows[1].id == id, 'identifiant stable'); run(12, false)
  assert(#calls.tp == 3 and #D.track.yellows == 0 and log.vsc == 0 and calls.vu == ac.FlagType.Start and calls.flag == ac.FlagType.None and store['gabyStrat.dcText'] == '')
end)
test('deux endroits differents : deux jaunes, le plus proche devant en premier', function()
  world(10); start(F1); run(60, true); crash(3, 0.2, 4); crash(4, 0.7, 4); run(7, true)
  assert(#D.track.yellows == 2 and D.track.yellows[1].s == 0.7 and D.track.yellows[2].sector == 1)
end)
test('endurance : full course yellow a 80 km/h, descente progressive', function()
  world(10); session = { laps = 0, isTimedRace = true, durationMinutes = 60 }; start({ VSC = 1, CAT = 'endurance' }); run(60, true); crash(3, 0.7, 0)
  run(12.5, true); assert(D.track.label == 'FCY' and D.track.limit == 80); assert(calls.top[6] > 200)
  run(8, true); assert(calls.top[6] == 80 and calls.cut)
end)
test('partie hors AC Paddock : rien', function()
  world(10); start(nil); run(60, true); crash(3, 0.7, 0); run(30, true); assert(store['gabyStrat.dc'] == 0 and log.yellow == 0)
end)
-- place la voiture i a s, au tour lap
local function put(i, lap, s) cars[i].lapCount, cars[i].splinePosition = lap, s end
test('drapeau bleu : un tour de retard, toi et les IA, puis fin', function()
  world(4); start(F1); run(60, true); assert(not D.track.blue and next(calls.gas) == nil, 'peloton groupe dans le meme tour')
  put(0, 5, 0.5); put(1, 6, 0.49); put(2, 5, 0.2); put(3, 6, 0.19); run(1, true)
  assert(D.track.blue.car == 1 and D.track.blue.name == 'P1' and calls.flag == ac.FlagType.FasterCar)
  assert(calls.gas[2] == 0.75 and not calls.gas[1] and not calls.gas[3])
  put(1, 6, 0.51); put(3, 6, 0.21); run(1, true)
  assert(not D.track.blue and calls.vu == ac.FlagType.Start and calls.flag == ac.FlagType.None and calls.gas[2] == 1)
end)
test('jaune en course : le drapeau du jeu redevient vert a la fin de l\'incident', function()
  world(10); start(F1); run(60, true); crash(3, 0.6, 4); run(7, true); assert(calls.vu == ac.FlagType.Caution)
  cars[3].speedKmh = 120; run(6, true); assert(#D.track.yellows == 0 and calls.vu == ac.FlagType.Start and calls.flag == ac.FlagType.None)
end)
test('passage de la ligne : la position repart a zero avant que le tour soit compte, pas de drapeau bleu', function()
  world(3); start(F1); run(60, true); put(2, 5, 0.3); put(0, 5, 0.004); put(1, 5, 0.999); run(0.2, true); assert(calls.vu ~= ac.FlagType.FasterCar)
  put(0, 6, 0.006); put(1, 6, 0.001); run(1, true); assert(calls.vu ~= ac.FlagType.FasterCar and not D.track.blue)
end)
test('drapeau bleu autour de la ligne, pas au premier tour', function()
  world(4); start(F1); run(60, true); put(0, 5, 0.005); put(1, 5, 0.995); put(2, 5, 0.3); put(3, 4, 0.4); run(1, true); assert(D.track.blue.car == 1)
  put(0, 0, 0.005); put(1, 0, 0.995); run(1, true); assert(not D.track.blue)
end)
test('drapeau bleu : le jaune passe avant, et rien sous VSC ni quand Nuzzi tourne', function()
  world(5); start(F1); run(60, true); put(0, 5, 0.5); put(1, 6, 0.49); put(2, 5, 0.1); put(4, 5, 0.3); crash(3, 0.7, 0); run(5, true)
  assert(D.track.blue and calls.flag == ac.FlagType.Caution); run(9, true); assert(D.track.mode == 'vsc' and not D.track.blue)
  world(4); start(F1); local k = 0
  run(60, true, function() k = k + 1; store['gabyStrat.dcAck'] = k; put(0, 5, 0.5); put(1, 6, 0.49) end); assert(not D.track.blue)
end)
test('endurance : bleu pour la classe plus rapide seulement', function()
  world(4); start({ VSC = 1, CAT = 'endurance', CLS = 'BAAB' })
  put(0, 5, 0.5); put(1, 5, 0.49); put(2, 5, 0.2); put(3, 6, 0.19); run(60, true); assert(not D.track.blue, 'rythme inconnu')
  for i, t in pairs({ [0] = 115000, 100000, 101000, 116000 }) do cars[i].bestLapTimeMs = t end
  run(1, true); assert(D.track.blue.car == 1 and not calls.gas[2], 'une GT ne fait pas lever une Hypercar')
  put(3, 5, 0.21); put(2, 5, 0.2); run(1, true); assert(calls.gas[3] == 0.9)
end)
test('noms de virages', function()
  local function t(x) local a, b = D.parseTurn(x); return tostring(a) .. '|' .. tostring(b) end
  assert(t('T7') == '7|nil'); assert(t('Turn 3 / 4') == '3|nil'); assert(t('Virage 12') == '12|nil'); assert(t('Tarzan') == 'nil|Tarzan')
  assert(t('Sector 2') == 'nil|nil'); assert(t('S1') == 'nil|nil'); assert(t('') == 'nil|nil'); assert(t('Senna S') == 'nil|Senna S'); assert(t('10') == '10|nil')
end)
-- ---------- jaunes : lever le pied, ne pas doubler ----------
local fautes, dits
local function jaune(n, dehors)
  world(n); start(F1); fautes, dits = {}, {}
  D.penalty = function(i, s, why) fautes[#fautes + 1] = i .. ':' .. s .. ':' .. why end
  D.tell = function(t) dits[#dits + 1] = t end
  for i = 0, n - 1 do cars[i].gas = 1; put(i, 5, (0.1 - i * 0.1) % 1) end
  run(60, true); crash(n - 1, 0.6, dehors and 4 or 0); run(dehors and 10 or 5, true); assert(#D.track.yellows == 1)
end
local M = 1 / 4361
-- fait rouler les voitures donnees a leur vitesse pendant t secondes
local function roule(t, qui) run(t, true, function() for _, i in ipairs(qui) do cars[i].splinePosition = (cars[i].splinePosition + cars[i].speedKmh / 3.6 * 0.05 * M) % 1 end end) end
test('jaune : une IA leve le pied dans la zone, puis repart', function()
  jaune(4); put(1, 5, 0.6 - 290 * M); run(0.3, true); assert(D.jaune(1) and D.tient(1) and calls.top[1] < 250)
  run(3, true); assert(calls.top[1] >= 187 and calls.top[1] < 188.5, calls.top[1]); assert(not D.jaune(2))
  put(1, 5, 0.6 + 50 * M); run(0.2, true); assert(not D.jaune(1) and calls.top[1] == 1e9 and calls.gas[1] == 1)
end)
test('jaune : tu ne leves pas le pied, penalite ; tu leves le pied, rien', function()
  jaune(4, true); put(0, 5, 0.6 - 320 * M); roule(6, { 0 }); assert(#fautes == 1 and fautes[1] == '0:5:vite', fautes[1]); assert(#dits == 1)
  jaune(4, true); put(0, 5, 0.6 - 320 * M); roule(2, { 0 }); cars[0].gas = 0.2; roule(0.5, { 0 }); cars[0].gas = 1; roule(4, { 0 }); assert(#fautes == 0, fautes[1])
  -- jaune sorti alors que tu y es deja : pas juge
  world(4); start(F1); fautes = {}; for i = 0, 3 do cars[i].gas = 1; put(i, 5, i * 0.2) end; run(60, true)
  crash(3, 0.6, 4); run(7, true); put(0, 5, 0.6 - 260 * M); roule(6, { 0 }); assert(#fautes == 0, fautes[1])
end)
test('jaune : doubler se paie, sauf si la place est rendue ; une voiture lente se passe', function()
  local function double() jaune(4, true); cars[0].gas = 0.3; put(1, 5, 0.6 - 230 * M); put(0, 5, 0.6 - 260 * M); cars[0].speedKmh, cars[1].speedKmh = 180, 150; run(0.3, true); put(0, 5, 0.6 - 215 * M); run(0.3, true) end
  double(); assert(dits[#dits]:find('REDONNE')); run(9, true); assert(#fautes == 1 and fautes[1] == '0:5:double', fautes[1])
  double(); run(3, true); put(0, 5, 0.6 - 250 * M); run(9, true); assert(#fautes == 0)
  jaune(4, true); cars[0].gas = 0.3; put(1, 5, 0.6 - 230 * M); put(0, 5, 0.6 - 260 * M); cars[1].speedKmh = 90; run(0.3, true); put(0, 5, 0.6 - 215 * M); run(9, true); assert(#fautes == 0)
  -- une IA : elle ralentit d'abord pour rendre la place
  jaune(4, true); put(1, 5, 0.6 - 230 * M); put(2, 5, 0.6 - 260 * M); run(0.3, true); put(2, 5, 0.6 - 215 * M); run(0.5, true); assert(calls.gas[2] == 0.35 and #fautes == 0)
  put(2, 5, 0.6 - 240 * M); run(0.3, true); assert(calls.gas[2] ~= 0.35); run(9, true); assert(#fautes == 0)
end)
test('jaune : le meme endroit ne ressort pas un drapeau tout de suite', function()
  world(10); start(F1); run(60, true); crash(3, 0.7, 4); run(7, true); assert(#D.track.yellows == 1); cars[3].speedKmh = 120; run(5, true); assert(#D.track.yellows == 0)
  crash(4, 0.7, 4); run(10, true); assert(#D.track.yellows == 0); run(3, true); assert(#D.track.yellows == 1)
end)
test('VSC pendant un jaune : la zone est rendue, la VSC prend la main', function()
  jaune(4); put(1, 5, 0.6 - 200 * M); run(1, true); assert(D.jaune(1)); run(10, true); assert(D.track.mode == 'vsc' and not D.jaune(1))
end)
print(n .. ' tests ok')
