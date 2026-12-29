-- Essai automatique du mode photo dans le vrai jeu. Temporaire : essai.js le met autour de mode.lua, jamais livre.
-- Les touches, la souris et la molette sont simulees ; tout le reste est le vrai mode et le vrai jeu.
Essai = {}
local DIR = ac.getFolder(ac.FolderID.ScriptOrigin) .. '/essai_'
local out, keys, mouse, wheel, clic, cam, nCam = {}, {}, { 0, 0 }, 0, nil, nil, 0
local sim = ac.getSim()
local function say(...) out[#out + 1] = string.format('%8.2f ', os.preciseClock()) .. string.format(...) io.save(DIR .. 'journal.log', table.concat(out, '\n')) end
local uiVraie, cap, log, shot = ac.getUI, ac.grabCamera, ac.log, ac.makeScreenshot
ac.isKeyDown = function(k) return keys[k] == true end
ac.accessMouseDelta = function() local m = mouse mouse = { 0, 0 } return vec2(m[1], m[2]) end
ac.getUI = function() local w, c = wheel, clic wheel, clic = 0, nil return { mouseWheel = w, isMouseLeftKeyClicked = c == 'g', isMouseRightKeyClicked = c == 'd', dt = uiVraie().dt } end
ac.grabCamera = function(...) local why cam, why = cap(...) nCam = nCam + 1 if not cam then say('CAMERA REFUSEE %s', tostring(why)) end return cam, why end
ac.log = function(t) say('mode : %s', tostring(t)) return log(t) end
ac.makeScreenshot = function(f, o, cb) say('photo demandee') return shot(f, o, function(err) say('photo : %s', tostring(err or 'ok')) cb(err) end) end

local t = 0
local function attend(s) local f = t + s while t < f do coroutine.yield() end end
local function jusque(f, max) local m = t + max while not f() do if t > m then return false end coroutine.yield() end return true end
local function tap(k) keys[k] = true attend(0.12) keys[k] = nil attend(0.12) end
local function hold(k, s) keys[k] = true attend(s) keys[k] = nil attend(0.1) end
local function click(c) clic = c or 'g' attend(0.12) end
local function image(n) ac.makeSimpleScreenshot(ac.ScreenshotFormat.JPG, function(err, d) if d then io.save(DIR .. n .. '.jpg', d) else say('image refusee : %s', tostring(err)) end end) attend(0.5) end
local function v(p) return string.format('%.2f %.2f %.2f', p.x, p.y, p.z) end
local function autos(tag)
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i)
    say('%s : voiture %d pos=%s cap=%s haut=%.2f vit=%.1f stand=%s joueur=%s ia=%s gaz=%.2f', tag, i, v(c.position), v(c.look), c.up.y, c.speedKmh, tostring(c.isInPitlane), tostring(c.isUserControlled), tostring(c.isAIControlled), c.gas) end
end
local function ou(tag) say('%s : camera=%s regard=%s fov=%.1f mode=%s', tag, v(sim.cameraPosition), v(sim.cameraLook), sim.cameraFOV, tostring(sim.cameraMode)) end
local function vise(p)
  for _ = 1, 3 do
    local d, l = p - sim.cameraPosition, sim.cameraLook
    local dy = math.atan2(d.x, d.z) - math.atan2(l.x, l.z)
    dy = (dy + math.pi) % (2 * math.pi) - math.pi
    local dp, k = math.atan2(d.y, math.sqrt(d.x ^ 2 + d.z ^ 2)) - math.asin(math.clamp(l.y, -1, 1)), 0.0022 * sim.cameraFOV / 50
    mouse = { -dy / k, -dp / k } attend(0.15)
  end
end
local function va(i, dist) local c = ac.getCar(i)
  return jusque(function() vise(c.position + vec3(0, 0.6, 0)) keys[90] = (sim.cameraPosition - c.position):length() > dist return not keys[90] end, 25) end

local function deroule()
  attend(1.5) say('physique=%s voitures=%d heure=%s:%s x%s', tostring(physics.allowed()), sim.carsCount, tostring(sim.timeHours), tostring(sim.timeMinutes), tostring(sim.timeMultiplier))
  autos('au depart') ou('au depart') image('1_depart')
  say('=== a pied') local a = sim.cameraPosition:clone() hold(83, 2) ou('recule 2 s') say('%.2f m', (sim.cameraPosition - a):length())
  a = sim.cameraPosition:clone() local l = sim.cameraLook:clone() hold(68, 1) local d = sim.cameraPosition - a say('D vers la droite de l image : %.2f', d.x * -l.z + d.z * l.x)
  l = sim.cameraLook:clone() mouse = { 150, 0 } attend(0.3) say('souris a droite, regard : %.2f', (sim.cameraLook - l).x * -l.z + (sim.cameraLook - l).z * l.x)
  vise(ac.getCar(0).position) hold(90, 8) say('bute contre la voiture : %.2f m du centre', (sim.cameraPosition - ac.getCar(0).position):length()) image('2_contre_la_voiture')
  say('=== attraper') hold(83, 3) vise(ac.getCar(0).position + vec3(0, 0.5, 0)) click() attend(0.2)
  local p = ac.getCar(0).position:clone() mouse = { 500, 0 } attend(1) wheel = 5 attend(0.5) image('3_tenue') local q = ac.getCar(0).position:clone() say('suivie sur %.2f m', (q - p):length()) click() attend(3)
  autos('posee 3 s') say('a bouge depuis la pose : %.2f m', (ac.getCar(0).position - q):length()) image('4_posee')
  local ok = jusque(function() return (ac.getCar(0).position - q):length() > 1 end, 12) say('apres 12 s de plus : %s', ok and 'ELLE EST PARTIE' or 'toujours en place')
  say('=== ciel') tap(70) hold(82, 3) ou('monte 3 s') vise(ac.getCar(1).position) image('5_ciel') hold(67, 5) ou('redescend') tap(70) attend(2) ou('a pied')
  say('=== photo') vise(ac.getCar(0).position + vec3(0, 0.5, 0)) tap(66) attend(0.5) image('6_flou') tap(32) attend(10) tap(66)
  say('=== lumiere, phares, pilote') local h = sim.timeTotalSeconds tap(84) attend(1) say('heure decalee de %.0f s', sim.timeTotalSeconds - h) h = sim.timeTotalSeconds attend(5) say('en 5 s l heure avance de %.1f s', sim.timeTotalSeconds - h)
  local c0 = ac.getCar(0) say('avant : phares=%s pilote=%s', tostring(c0.headlightsActive), tostring(c0.isDriverVisible)) tap(76) tap(80) attend(0.5) say('apres : phares=%s pilote=%s', tostring(c0.headlightsActive), tostring(c0.isDriverVisible)) image('7_phares') tap(80)
  for _, i in ipairs({ sim.carsCount - 1, 0 }) do
    say('=== conduire la voiture %d', i) say('rejointe : %s', tostring(va(i, 4))) keys[90] = nil tap(69) attend(2) autos('au volant') ou('au volant') say('voiture suivie=%d', sim.focusedCar) image('8_volant_' .. i)
    local g, dep = ac.overrideCarControls(i), ac.getCar(i).position:clone()
    if g then g.gearUp = true attend(0.3) g.gearUp = false for _ = 1, 40 do g.gas = 0.6 attend(0.1) end say('commandes lues par la physique : %s', tostring(g:active())) autos('4 s de gaz') g.gas = 0 image('9_roule_' .. i) for _ = 1, 60 do g.brake = 1 attend(0.1) end g.brake = 0 else say('commandes simulees refusees') end
    say('parcouru %.1f m', (ac.getCar(i).position - dep):length()) tap(69) attend(1.5) ou('descendu') autos('descendu') image('10_descendu_' .. i) if g and g.dispose then pcall(g.dispose, g) end
  end
  attend(1) say('cameras prises : %d', nCam) say('FIN') attend(1) ac.shutdownAssettoCorsa()
end
function Essai.fin()
  local maj, co, vu = script.update, coroutine.create(deroule), false
  script.update = function(dt)
    if not vu then vu = true say('mode charge') end
    if sim.isInMainMenu and t == 0 then pcall(ac.tryToStart, true) end
    maj(dt)
    if sim.isPaused then return end
    if cam or t > 0 then t = t + dt else Essai.w = (Essai.w or 0) + dt if Essai.w > 30 then say('AUCUNE CAMERA EN 30 s') autos('bloque') Essai.w = -1e9 ac.shutdownAssettoCorsa() end end
    if t > 0 and coroutine.status(co) ~= 'dead' then local ok, err = coroutine.resume(co) if not ok then say('ERREUR ESSAI %s', tostring(err)) ac.shutdownAssettoCorsa() end end
  end
end
