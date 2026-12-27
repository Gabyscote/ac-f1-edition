-- Resume TV sans Assetto Corsa : luajit tests/lua/resume_test.lua (lance par tests/moments.test.js)
package.path = 'lua/Gaby_Strategie_IA/?.lua;' .. package.path
local ID = 1798063047
-- vraie course de gaby a Abu Dhabi (23/12/2026), arrivee ajoutee
local LISTE = { { k = 'start', t = 11.7, lap = 1, pos = 11, from = 20 }, { k = 'hit', t = 21.6, lap = 1, with = { 'Louis Martin', 'George Russell' }, sev = 2 }, { k = 'pass', t = 35.4, lap = 1, with = { 'Antonelli' }, pos = 11 },
  { k = 'pass', t = 38.9, lap = 1, with = { 'Leclerc' }, pos = 9 }, { k = 'pass', t = 57.4, lap = 1, with = { 'Verstappen' }, pos = 8 }, { k = 'lost', t = 200, lap = 3, with = { 'Verstappen' }, pos = 9 }, { k = 'finish', t = 300, lap = 4, pos = 9 } }
local rec, stream, sim = {}, { id = 0, t = 0 }, nil
local pause, bouton, vues, dessins, HUD = false, false, {}, {}, nil
for f = 1, 320 * 33 do rec[f] = { ID, f / 33 } end
local function shown() local f = rec[(sim.replayCurrentFrame or 0) + 1]; stream.id, stream.t = f[1], f[2] end
local function nouveau() sim = { isReplayActive = true, isReplayOnlyMode = true, replayFrames = #rec, replayCurrentFrame = 0, replayFrameMs = 1000 / 33, cameraMode = 0, trackCamerasSetsCount = 1 }; shown() end
nouveau()
ac = { getFolder = function() return '' end, FolderID = {}, SessionType = { Race = 3 }, CameraMode = { Cockpit = 0, Track = 3, Helicopter = 4 }, GamepadButton = { A = 1 }, getSim = function() return sim end, getCar = function() return {} end,
  onCarCollision = function() end, StructItem = { key = function() end, int32 = function() end, float = function() end }, ReplayStream = function() return stream end, log = error,
  setReplayPosition = function(f) sim.replayCurrentFrame = f; shown() end, tryToToggleReplay = function() end, setWindowOpen = function() end, focusCar = function() end, setCurrentTrackCamera = function() end,
  setCurrentCamera = function(m) sim.cameraMode = m; vues[#vues + 1] = m end, isKeyDown = function() return bouton end, isGamepadButtonPressed = function() return false end, getJoystickCount = function() return 0 end }
rgbm = function(r, g, b, m) return { r = r, g = g, b = b, m = m } end
vec2 = function(x, y) return { x = x, y = y } end
local rien = function() end
ui = { CornerFlags = {}, DWriteFont = rien, windowSize = function() return vec2(1920, 1080) end, measureDWriteText = function(t, s) return vec2(#t * s * 0.5, s) end, drawRectFilled = rien, drawRectFilledMultiColor = rien,
  pushDWriteFont = rien, popDWriteFont = rien, dwriteDrawText = function(t, _, p) assert(p.x >= 0 and p.x < 1920); dessins[#dessins + 1] = t end, onExclusiveHUD = function(f) HUD = f end }
io.load = function(f) return f:find('ouvrir') and 'ouvrir' or f:find(tostring(ID)) and 'course' or nil end
io.save = rien
JSON = { parse = function(t) return t == 'course' and { list = LISTE, clock = 306 } or t == 'ouvrir' and { id = ID, k = 0, tv = 1, at = os.time() } or nil end }

local M, R
local function charge() package.loaded.moments, package.loaded.resume = nil, nil; R = require('resume'); M = require('moments') end
local vu, textes = {}, {}
local function run(s)
  for _ = 1, s * 33 do
    R.update(1 / 33, sim); M.update(1 / 33, sim)
    dessins = {}
    local plein = HUD('replay')
    for _, t in ipairs(dessins) do textes[t] = true end
    if plein and not M.seeking() then vu[math.floor(stream.t)] = true end
    if not pause and not M.seeking() and sim.replayCurrentFrame < #rec - 1 then sim.replayCurrentFrame = sim.replayCurrentFrame + 1; shown() end
  end
end
-- extraits : dans l'ordre, sans se chevaucher, courts
charge()
local clips, total = R.pick(LISTE), 0
for i, c in ipairs(clips) do total = total + c.to - c.from; assert(c.to > c.from and (i == 1 or c.from >= clips[i - 1].to)) end
assert(#clips == 4 and total < 90, #clips .. ' extraits, ' .. total .. ' s')
local longue = { { k = 'start', t = 10, lap = 1, pos = 3 }, { k = 'finish', t = 5000, lap = 50, pos = 1 } }
for i = 1, 60 do table.insert(longue, #longue, { k = i % 3 == 0 and 'hit' or 'pass', t = i * 60, lap = i, pos = i == 31 and 1 or 9, sev = i == 33 and 3 or 1, with = {} }) end
clips, total = R.pick(longue), 0
local a = {}
for _, c in ipairs(clips) do total = total + c.to - c.from; for _, m in ipairs(c.list) do a[m.t] = true end end
assert(total <= 150 and a[10] and a[5000] and a[1860] and a[1980], 'depart, arrivee, prise de la tete et gros choc gardes')

-- demande du launcher : tout s'enchaine, les temps morts sont sautes, puis le replay est rendu
charge(); run(130)
assert(vu[12] and vu[36] and vu[199] and vu[303] and not vu[100] and not vu[250], 'temps morts sautes')
assert(textes['Tu dépasses Leclerc : P9'] and textes['Arrivée : P9'] and textes['1 / 4'] and textes['4 / 4'] and textes['TOUR 1'])
assert(vues[1] == 3 and sim.cameraMode == 0 and HUD('replay') == nil, 'cameras TV, puis vue d\'avant')
-- arret par le joueur ; pause : les commandes du replay reviennent
nouveau(); charge(); run(5); assert(HUD('replay') == true)
pause = true; run(4); assert(HUD('replay') == nil); pause = false; run(1); assert(HUD('replay') == true)
bouton = true; run(1); bouton = false; assert(HUD('replay') == nil and sim.cameraMode == 0)
-- replay quitte
nouveau(); charge(); run(5); sim.isReplayActive = false; R.update(0.03, sim); sim.isReplayActive = true; assert(HUD('replay') == nil)
-- debut du replay efface : seulement la suite ; tout efface : message, pas d'ecran noir
for _ = 1, 100 * 33 do table.remove(rec, 1) end
nouveau(); charge(); vu = {}; run(60); assert(vu[199] and vu[303] and HUD('replay') == nil)
for f in ipairs(rec) do rec[f] = { ID + 5, f / 33 } end
nouveau(); charge(); run(8); assert(HUD('replay') == nil and M.note:find('ne sont plus'), 'autre course')
-- circuit sans cameras TV
for f in ipairs(rec) do rec[f] = { ID, 100 + f / 33 } end
nouveau(); sim.trackCamerasSetsCount = 0; vues = {}; charge(); run(6); assert(vues[1] == 4)
print('ok')
