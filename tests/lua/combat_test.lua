-- Course simulee pour lua/Gaby_Strategie_IA/combat.lua, sans Assetto Corsa. Depuis la racine du depot : luajit tests/lua/combat_test.lua
-- Les voitures du simulateur suivent la trajectoire sans jamais regarder a cote : c'est au module d'eviter les contacts.
-- Ca verifie les regles, pas la physique du jeu : seul un essai en piste dit comment les vraies IA repondent.
package.path = 'lua/Gaby_Strategie_IA/?.lua;' .. package.path
local W -- monde
local function noop() end
local V = {}
V.__index = V
local function vec(x, y, z) return setmetatable({ x = x, y = y, z = z }, V) end
local A, B, R = 1100, 500, 50 -- rectangle aux coins arrondis, 4 virages a droite (ou a gauche en miroir)
local LONG = 2 * (A + B) + 2 * math.pi * R
local function point(s) -- position et direction
  local d = (s % 1) * LONG
  local x, z, h = 0, 0, 0
  for k = 1, 4 do
    local l = k % 2 == 1 and A or B
    if d <= l then return x + d * math.cos(h), z + d * math.sin(h), h end
    x, z, d = x + l * math.cos(h), z + l * math.sin(h), d - l
    local arc = math.pi / 2 * R
    local t = math.min(d, arc) / R
    x, z = x + R * (math.sin(h + t) - math.sin(h)), z - R * (math.cos(h + t) - math.cos(h))
    h = h + t
    if d <= arc then return x, z, h end
    d = d - arc
  end
  return x, z, h
end
local contact, memo
ac = {
  log = function(m) W.log[#W.log + 1] = m end, storage = function(t) memo = t; return t end,
  getCar = function(i) return W.cars[i] end, hasTrackSpline = function() return true end,
  trackProgressToWorldCoordinate = function(s) local x, z = point(s); return vec(x, 0, z * W.miroir) end,
  getTrackAISplineSides = function() return { x = W.g, y = W.d } end,
  onCarCollision = function(_, f) contact = f end, onSessionStart = noop, onRelease = noop,
}
io.createDir = noop
io.save = function(f, t) W.fichier = t end
physics = {
  setAISplineOffset = function(i, v) W.cars[i].cmd = v; W.ecritures = W.ecritures + 1 end,
  setAICaution = function(i, v) W.cars[i].prud = v end,
  setAIThrottleLimit = function(i, v) W.cars[i].gaz = v end,
  setAIBrakeMistake = function() W.fautes = W.fautes + 1 end, setAITractionMistake = function() W.fautes = W.fautes + 1 end,
}
local M = require('combat')

local function placer(c)
  local x, z, h = point(c.splinePosition)
  -- droite de la piste ; z inverse en miroir
  local tx, tz = math.cos(h), math.sin(h) * W.miroir
  c.position = vec(x - tz * c.lat, 0, z * W.miroir + tx * c.lat)
  c.speedKmh, c.velocity = c.v * 3.6, vec(tx * c.v, 0, tz * c.v)
end
local function monde(o)
  W = { cars = {}, log = {}, ecritures = 0, fautes = 0, miroir = o.miroir or 1, g = o.g or 6, d = o.d or 6, signe = o.signe or -1, n = o.n, touches = {}, contacts = 0, places = 0, retournements = 0 }
  math.randomseed(o.graine or 7)
  for i = 0, o.n - 1 do
    local c = { i = i, splinePosition = (0.05 - i * 9 / LONG) % 1, tours = 0, lapCount = i * 9 / LONG > 0.05 and -1 or 0, v = 0, lat = i % 2 == 0 and -2.5 or 2.5, vlat = 0, cmd = 0, prud = 1, gaz = 1, brake = 0, isAIControlled = i > 0, isActive = true,
      aabbSize = { x = 2, y = 1, z = 5.4 }, rythme = 1 + (math.random() - 0.5) * 0.05 + (o.inverse and i * 0.002 or 0), manie = (math.random() - 0.5) * 0.4, collidedWith = -1 }
    W.cars[i] = c; placer(c)
  end
  W.sim = { carsCount = o.n, trackLengthM = LONG, isSessionStarted = true, isPaused = false, isReplayActive = false }
end
local function versVirage(s) -- m avant le prochain coin, 0 = dedans
  local d = (s % 1) * LONG
  for k = 1, 4 do
    local l = k % 2 == 1 and A or B
    if d < l then return l - d end
    d = d - l
    if d < math.pi / 2 * R then return 0 end
    d = d - math.pi / 2 * R
  end
  return A
end
local function avancer(dt, o)
  for i, c in pairs(W.cars) do
    local vv = 27 * c.rythme
    local but = 78 * c.rythme
    local loin = versVirage(c.splinePosition)
    -- aspiration : jusqu'a 4 m/s de mieux derriere une autre voiture
    for j, b in pairs(W.cars) do
      local dd = ((b.splinePosition - c.splinePosition + 0.5) % 1 - 0.5) * LONG
      if j ~= i and dd > 0 and dd < 45 and math.abs(b.lat - c.lat) < 2.5 then c.asp = math.min(4, (c.asp or 0) + 1.5 * dt) end
    end
    c.asp = math.max(0, (c.asp or 0) - 0.7 * dt)
    if i > 0 then but = but + c.asp end
    if (c.v * c.v - vv * vv) / (2 * 30) > loin - 5 then but = vv end
    if loin == 0 then but = vv end
    if o.arret and o.arret[i] then but = 0 end
    -- distance avec la voiture de devant, comme le ferait le jeu : seulement si elle est dans la meme file
    for j, b in pairs(W.cars) do
      local dd = ((b.splinePosition - c.splinePosition + 0.5) % 1 - 0.5) * LONG
      if j ~= i and dd > 0 and dd < 90 and math.abs(b.lat - c.lat) < 1.9 then
        -- vitesse sure derriere une voiture qui peut freiner a fond (modele de Krauss), plus un ecart en temps multiplie par la prudence
        local trou = math.max(0, dd - 5.4 - 1 - 0.12 * c.v * c.prud)
        local dur = math.max(0, dd - 5.4 - 0.5)
        but = math.min(but, b.v + trou * 1.2, -28 * 0.2 + math.sqrt((28 * 0.2) ^ 2 + b.v * b.v + 2 * 28 * dur))
      end
    end
    local acc = math.max(-32, math.min(c.gaz * (c.v < 40 and 12 or 7), (but - c.v) / 0.15))
    c.brake = acc < -4 and math.min(1, -acc / 32) or 0
    c.v = math.max(0, c.v + acc * dt)
    -- decalage demande -> metres, avec le vrai sens du « jeu »
    local cm = c.cmd * W.signe
    local vise = (cm > 0 and cm * W.d or cm * W.g) + c.manie
    if c.v > 3 and i > 0 then
      local vl = math.max(-3.5, math.min(3.5, (vise - c.lat) * 1.6))
      c.vlat = c.vlat + math.max(-6 * dt, math.min(6 * dt, vl - c.vlat)); c.lat = c.lat + c.vlat * dt
    end
    local s = c.splinePosition + c.v * dt / LONG
    if s >= 1 then s = s - 1; c.lapCount = c.lapCount + 1 end
    c.splinePosition = s
  end
  for _, c in pairs(W.cars) do placer(c) end
  -- contacts
  for i = 0, W.n - 1 do for j = i + 1, W.n - 1 do
    local a, b = W.cars[i], W.cars[j]
    local dd = ((b.splinePosition - a.splinePosition + 0.5) % 1 - 0.5) * LONG
    local k = i * 100 + j
    if math.abs(dd) < 5.3 and math.abs(a.lat - b.lat) < 1.95 then
      if not W.touches[k] or W.t - W.touches[k] > 4 then W.contacts = W.contacts + 1; if DETAIL then local function f(q, k) local e = M.etat(k) or {}; return string.format('%d[%s c=%s off=%.1f want=%.1f lat=%.1f v=%.0f lo=%s hi=%s prud=%s gaz=%s]', k, tostring(e.mode), tostring(e.cible), e.off or 0, e.want or 0, q.lat, q.v, tostring(e.lo), tostring(e.hi), q.prud, q.gaz) end print(string.format('t=%.1f virage a %.0f dd=%.1f', W.t, versVirage(a.splinePosition), dd), f(a, i), f(b, j)) end; a.collidedWith = j + 1; contact(i); b.collidedWith = i + 1; contact(j) end
      W.touches[k] = W.t
    end
  end end
end
local BASE = { IA_STYLE = 'propre', IA_COMBAT = 1, STAMP = 1700000000 }
local function rouler(sec, o)
  o = o or {}
  M.dossier = 'x'
  local cfg = {}
  for k, v in pairs(BASE) do cfg[k] = v end
  for k, v in pairs(o.cfg or {}) do cfg[k] = v end
  M.configure(cfg)
  W.t = 0
  local ordre = {}
  local dt = 1 / 60
  for k = 1, math.floor(sec * 60) do
    W.t = k * dt
    avancer(dt, o)
    if o.crochet then o.crochet(W.t) end
    M.update(dt, W.sim, { course = true, neutre = o.neutre and o.neutre(W.t), ignore = o.ignore, tenue = o.tenue, jaune = o.jaune })
    -- zigzag : le decalage change de sens de deplacement
    for i, c in pairs(W.cars) do
      local e = M.etat(i)
      if e then
        if math.abs(e.vit) > 0.5 then
          local sg = e.vit > 0 and 1 or -1
          if c.sg and c.sg ~= sg then W.retournements = W.retournements + 1 end
          c.sg = sg
        end
      end
    end
  end
end
local nb = 0
local function test(nom, f) f(); nb = nb + 1; print('ok ' .. nb .. ' - ' .. nom) end
local function resume(t) return string.format('%s : contacts=%d attaques=%d reussies=%d renonce=%d defenses=%d cote=%d retournements/voiture/min=%.2f', t, W.contacts, M.stats.attaques, M.stats.reussies, M.stats.renonce, M.stats.defenses, M.stats.cote, W.retournements / W.n / (W.t / 60)) end
if arg and arg[1] == 'v' then VERBEUX = true end
if arg and arg[2] then DETAIL = true end
local function dire(t) if VERBEUX then print('   ' .. resume(t)) end end

test('circuit : quatre virages, le bon sens, la bonne distance', function()
  for _, mi in ipairs({ 1, -1 }) do
    monde({ n = 2, miroir = mi })
    local P = M.lirePiste(LONG)
    local v, avant = 0, P.loin[P.n - 1] == 0
    for i = 0, P.n - 1 do local d = P.loin[i] == 0; if d and not avant then v = v + 1 end; avant = d; if d then assert(P.sens[i] == mi) end end
    assert(v == 4, v); assert(math.abs(P.loin[3] - (A - 30)) < 40, P.loin[3])
  end
end)

for _, cas in ipairs({ { 'virages a droite', {} }, { 'virages a gauche', { miroir = -1 } }, { 'trajectoire pres du bord', { g = 3.2, d = 9 } } }) do
  test('peloton de 20, 8 minutes, ' .. cas[1] .. ' : bagarres sans contact ni zigzag', function()
    local total, att, reu = 0, 0, 0
    for graine = 1, 3 do
      monde({ n = 20, graine = graine, inverse = true, miroir = cas[2].miroir, g = cas[2].g, d = cas[2].d })
      W.cars[0].lat = 0
      rouler(480, {})
      dire('avec ' .. graine)
      total, att, reu = total + W.contacts, att + M.stats.attaques, reu + M.stats.reussies
      assert(W.retournements / W.n / 8 < 6, resume('zigzag'))
    end
    assert(reu >= 15, 'depassements ' .. reu)
    assert(total <= 3, 'contacts ' .. total)
  end)
end
if VERBEUX and arg[2] then
  for graine = 1, 3 do monde({ n = 20, graine = graine, inverse = true }); W.cars[0].lat = 0; rouler(480, { cfg = { IA_COMBAT = 0 } }); dire('SANS ' .. graine) end
  monde({ n = 20, graine = 2, inverse = true }); W.cars[0].lat = 0
  rouler(480, { cfg = { IA_PLACE = 0.5, IA_TEMPS = 2, IA_PAUSE = 8, IA_DEFENSE = 2, IA_PRUDENCE = 0.9, IA_DEPART = 12 } }); dire('bagarre')
end

test('depart : personne ne tente rien pendant la duree reglee', function()
  monde({ n = 20, inverse = true })
  rouler(34, {})
  assert(M.stats.attaques == 0 and M.stats.defenses == 0 and W.contacts == 0, resume('depart'))
end)
test('le joueur se deplace a sa guise : les IA ne le touchent pas', function()
  monde({ n = 12, inverse = true })
  for _, c in pairs(W.cars) do c.splinePosition = (c.splinePosition + (c.i == 0 and -112 or 0) / LONG) % 1 end
  W.cars[0].rythme = 0.99
  rouler(300, { crochet = function(t) W.cars[0].lat = 2.2 * math.sin(t / 9) end })
  dire('joueur')
  assert(W.contacts <= 1, resume('joueur')) -- le joueur du simulateur se rabat sans regarder
end)
test('au freinage, une IA ne demande pas un autre cote', function()
  monde({ n = 20, inverse = true })
  local avant, mal = {}, 0
  rouler(240, { crochet = function()
    for i, c in pairs(W.cars) do
      local e = M.etat(i)
      if e and c.brake > 0.5 and not e.lo and not e.hi and e.mode ~= 'evite' then
        avant[i] = avant[i] or { t = W.t, off = e.off }
        if W.t - avant[i].t > 0.3 and math.abs(e.off - avant[i].off) > 1 then mal = mal + 1 end
      else avant[i] = nil end
    end
  end })
  assert(mal == 0, mal)
end)
test('sens du decalage inverse dans le jeu : corrige tout seul, puis plus aucun contact', function()
  monde({ n = 20, inverse = true, signe = 1 })
  local vus
  rouler(480, { crochet = function(t) if not vus and M.memo.signe == 1 then vus = t; W.contacts = 0 end end })
  dire('signe corrige a ' .. tostring(vus))
  assert(vus and W.contacts <= 1, resume('signe ' .. tostring(vus)))
  M.memo.signe = -1
end)
test('voiture arretee sur la trajectoire : contournee', function()
  monde({ n = 10 })
  W.cars[0].splinePosition = 0.45; W.cars[0].lat = 0.5
  rouler(120, { arret = { [0] = true } })
  dire('arret')
  assert(M.stats.evite > 5 and W.contacts == 0, resume('arret'))
end)
test('safety car ou VSC : trajectoires rendues, distances et accelerateur laisses a la direction de course', function()
  monde({ n = 20, inverse = true })
  local e
  rouler(90, { neutre = function(t) return t > 80 end, crochet = function(t) if t > 80.2 then e = e or W.ecritures end end })
  assert(e == W.ecritures and not M.etat(5))
  for _, c in pairs(W.cars) do assert(c.cmd == 0 and c.gaz == 1 and c.prud >= 1) end
end)
test('drapeau jaune : aucun depassement tente', function()
  monde({ n = 20, inverse = true }); rouler(120, { jaune = function() return true end })
  assert(M.stats.attaques == 0 and M.stats.defenses == 0 and W.contacts == 0, resume('jaune'))
end)
test('pilote rancunier : plus dur avec le joueur, pareil avec les autres', function()
  monde({ n = 12, inverse = true })
  local function essai(liste)
    monde({ n = 12, inverse = true }); W.cars[0].rythme = 0.97
    for _, c in pairs(W.cars) do if c.i > 0 then c.rythme = 1.01 end end
    local n, vu = 0, {}
    rouler(300, { cfg = { IA_RANCUNE = liste }, crochet = function() for i = 1, 11 do local e = M.etat(i); local x = e and e.mode == 'attaque' and e.cible == 0; if x and not vu[i] then n = n + 1 end; vu[i] = x end end })
    return n, W.contacts
  end
  local a, ca = essai(''); local b, cb = essai('1,2,3,4,5,6,7,8,9,10,11')
  assert(b >= a and b > 0 and cb <= 1, a .. ' ' .. b .. ' contacts ' .. ca .. ' ' .. cb)
  assert(M.dur.place >= 0.5)
end)
test('presque arretee : ni accelerateur coupe ni decalage qui restent', function()
  monde({ n = 6 })
  local mal = 0
  rouler(120, { arret = { [3] = true }, crochet = function(t) for i, c in pairs(W.cars) do if t > 6 and c.v < 7 and (c.gaz < 1 or c.cmd ~= 0) then c.lent = (c.lent or 0) + 1; if c.lent > 10 then mal = mal + 1 end else c.lent = 0 end end end })
  assert(mal == 0, mal)
end)
test('contacts comptes une seule fois, ecrits pour le launcher', function()
  monde({ n = 3 })
  rouler(5, {})
  local a, b = W.cars[1], W.cars[2]
  a.collidedWith, b.collidedWith = 3, 2
  contact(1); contact(2); contact(1)
  a.collidedWith = 1; contact(1)
  assert(M.stats.contacts == 1 and M.stats.contactsMoi == 1)
  a.collidedWith = 0; contact(1) -- mur
  assert(M.stats.contacts == 1)
  for _ = 1, 30 * 60 do M.update(1 / 60, W.sim, { course = true }) end
  assert(W.fichier:find('"contacts":1,"moi":1', 1, true) and W.fichier:find('"at":1700000000,"style":"propre"', 1, true), W.fichier)
end)
test('style Origine ou partie hors AC Paddock : rien n\'est touche', function()
  monde({ n = 10 }); rouler(60, { cfg = { IA_COMBAT = 0 } }); assert(W.ecritures == 0)
  M.configure(nil); M.update(1, W.sim, { course = true }); assert(W.ecritures == 0)
end)
test('course calme, sans contact ni attaque : le bilan est ecrit quand meme', function()
  monde({ n = 2 }); W.cars[1].splinePosition = 0.6
  rouler(25, {}); assert(W.fichier and W.fichier:find('"contacts":0,"moi":0', 1, true))
end)
print(nb .. ' tests passes')
