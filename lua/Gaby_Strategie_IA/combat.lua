-- Pilotage des IA en course : place laissee, depassements, defense, distances. Remplace l'ancien « directeur des combats » (duel.lua),
-- coupe parce qu'il faisait zigzaguer le peloton au depart.
-- L'IA d'Assetto Corsa garde le volant et les pedales. CSP permet seulement de decaler sa trajectoire, de changer la distance qu'elle garde
-- et de limiter son accelerateur : tout passe par la. Regles suivies :
--   1) voiture a cote (ou pas encore bien degagee derriere) : chacun garde sa place, on ne se rabat jamais dessus ;
--   2) on ne deboite pour doubler qu'en ligne droite, d'un cote libre, avec le temps d'arriver a hauteur avant le virage ; sinon on renonce ;
--   3) une seule defense par ligne droite, jamais au freinage, jamais quand l'autre est deja a cote ;
--   4) on leve le pied quand on revient trop vite sur la voiture de devant ;
--   5) voiture arretee ou tres lente devant : on la contourne tot ;
--   6) un decalage change en douceur, et rien ne change au freinage.
-- Tout est en metres par rapport a la trajectoire des IA, positif vers la droite. Le circuit est mesure une fois (virages, sens, largeur).
-- Idees verifiees avec les projets libres AdvancedIA (V. Chevalier, licence MIT) et Full Send AI ; code ecrit pour cette appli.
local M = {}

-- reglages de la partie (page « Pilotage des IA » du launcher)
M.config = {
  on = true,
  place = 1.1,    -- m laisses entre deux voitures cote a cote
  temps = 3.2,    -- s de ligne droite qu'il faut pour tenter un depassement
  pause = 30,     -- s avant de retenter sur la meme voiture apres un echec
  defense = 1,    -- m : ecart pour couvrir l'interieur ; 0 = jamais
  prudence = 1.25, -- distance gardee derriere (1 = valeur du jeu)
  depart = 35,    -- s sans manoeuvre apres le depart
  fautes = 0,     -- tours en moyenne entre deux fautes d'une IA ; 0 = jamais
}
local PAS = 1 / 15      -- s entre deux decisions
local VIRAGE = 1 / 220  -- 1/m : plus serre que ca, c'est un virage
local MAILLE = 10       -- m

local st, piste, S = {}, nil, nil
M.rancune = {} -- [voiture] = true : pilote qui en veut au joueur
M.stats = {}
local function neuf()
  S = { t = 0, acc = 0, vote = 0, chocs = {}, ecrit = 0 }
  M.stats = { attaques = 0, reussies = 0, renonce = 0, defenses = 0, cote = 0, evite = 0, fautes = 0, contacts = 0, contactsMoi = 0, chocs = 0 }
end
neuf()

-- sens du decalage de CSP : la doc dit + a droite, les mesures en jeu disent + a gauche. On part des mesures et on verifie en roulant (mesurer).
local memo = { signe = -1 }
pcall(function() memo = ac.storage({ signe = -1 }, 'gabyCombat.') or memo end)
M.memo = memo

local function borne(v, lo, hi) return v < lo and lo or v > hi and hi or v end
local function appel(nom, ...) local f = physics and physics[nom]; if f then pcall(f, ...) end end

-- ---------- circuit ----------
function M.lirePiste(L)
  local n = math.max(50, math.floor(L / MAILLE + 0.5))
  local P = { n = n, L = L, pas = L / n, x = {}, z = {}, tx = {}, tz = {}, k = {}, loin = {}, sens = {}, num = {}, g = {}, d = {} }
  for i = 0, n - 1 do
    local p, c = ac.trackProgressToWorldCoordinate(i / n), ac.getTrackAISplineSides(i / n)
    P.x[i], P.z[i], P.g[i], P.d[i] = p.x, p.z, c.x, c.y
  end
  for i = 0, n - 1 do
    local a, b = (i - 1) % n, (i + 1) % n
    local dx, dz = P.x[b] - P.x[a], P.z[b] - P.z[a]
    local l = math.max(1e-6, math.sqrt(dx * dx + dz * dz))
    P.tx[i], P.tz[i] = dx / l, dz / l
  end
  -- courbure sur 40 m, positive quand ca tourne a droite (la droite de (tx, tz) est (-tz, tx))
  for i = 0, n - 1 do
    local a, b = (i - 2) % n, (i + 2) % n
    P.k[i] = (P.tz[b] * P.tx[a] - P.tx[b] * P.tz[a]) / (4 * P.pas)
  end
  -- distance jusqu'au prochain virage, son sens et son numero (0 m = dedans)
  local loin, sens, num = 1e9, 0, 0
  for j = 2 * n - 1, 0, -1 do
    local i = j % n
    if math.abs(P.k[i]) > VIRAGE then if loin > 0 then num = i end; loin, sens = 0, P.k[i] > 0 and 1 or -1 else loin = loin + P.pas end
    P.loin[i], P.sens[i], P.num[i] = loin, sens, num
  end
  return P
end
local function maille(s) return math.floor((s % 1) * piste.n) % piste.n end
-- ecart lateral d'une voiture avec la trajectoire
local function ecart(c)
  local f = (c.splinePosition % 1) * piste.n
  local i = math.floor(f) % piste.n
  local j, r = (i + 1) % piste.n, f - math.floor(f)
  local px, pz = piste.x[i] + (piste.x[j] - piste.x[i]) * r, piste.z[i] + (piste.z[j] - piste.z[i]) * r
  local tx, tz = piste.tx[i] + (piste.tx[j] - piste.tx[i]) * r, piste.tz[i] + (piste.tz[j] - piste.tz[i]) * r
  return (c.position.x - px) * -tz + (c.position.z - pz) * tx
end
-- place utilisable a gauche et a droite, ici et t secondes plus loin
local function marges(a, t)
  local i, j = maille(a.s), maille(a.s + a.v * t / piste.L)
  local m = a.w / 2 + 0.3
  return math.max(0, math.min(piste.g[i], piste.g[j]) - m), math.max(0, math.min(piste.d[i], piste.d[j]) - m)
end

-- ---------- etat et commandes ----------
local function etat(i)
  local s = st[i]
  if not s then s = { off = 0, vit = 0, mode = 'libre', fin = -99, essais = {}, faute = 30, press = 0 }; st[i] = s end
  return s
end
local function decaler(i, s, a)
  local v = s.off == 0 and 0 or borne(s.off > 0 and s.off / math.max(1, piste.d[maille(a.s)]) or s.off / math.max(1, piste.g[maille(a.s)]), -0.85, 0.85)
  if v ~= s.pose and (v == 0 or math.abs(v - (s.pose or 0)) > 0.01) then appel('setAISplineOffset', i, v * memo.signe, false); s.pose = v end
end
local function prudence(i, s, v)
  v = math.floor(v * 10 + 0.5) / 10
  if s.prud ~= v then appel('setAICaution', i, v); s.prud = v end
end
-- les voitures sous drapeau bleu ou VSC ont deja une limite, posee par la direction de course
local function gaz(i, s, v, tenue)
  if tenue then s.gaz = nil; return end
  if v < 1 then appel('setAIThrottleLimit', i, v); s.gaz = v elseif s.gaz then appel('setAIThrottleLimit', i, 1); s.gaz = nil end
end
-- rend la voiture au jeu ; garde : quelqu'un d'autre s'occupe des distances (safety car, VSC, depart lance)
local function rendre(i, garde)
  local s = st[i]
  if not s then return end
  if s.pose and s.pose ~= 0 then appel('setAISplineOffset', i, 0, false) end
  if s.gaz then appel('setAIThrottleLimit', i, 1) end -- jamais un accelerateur coupe derriere nous
  if s.prud and s.prud ~= 1 and not (garde and s.prud > 1) then appel('setAICaution', i, 1) end
  st[i] = nil
end

-- ---------- contacts (pour comparer les reglages dans le launcher) ----------
local function ecrire()
  if not M.dossier or not M.partie then return end
  local r = M.stats
  pcall(io.createDir, M.dossier)
  pcall(io.save, M.dossier .. '/' .. M.partie.id .. '.json', string.format('{"at":%s,"style":"%s","voitures":%d,"minutes":%.1f,"contacts":%d,"moi":%d,"chocs":%d,"attaques":%d,"reussies":%d,"renonce":%d,"defenses":%d}',
    M.partie.id, M.partie.style, S.voitures or 0, S.t / 60, r.contacts, r.contactsMoi, r.chocs, r.attaques, r.reussies, r.renonce, r.defenses))
end
function M.contact(i)
  if not M.partie or not S.course or Retour and Retour.on then return end
  local a = ac.getCar(i)
  local j = a and (a.collidedWith or 0) - 1 or -1
  local b = j >= 0 and ac.getCar(j)
  if not b or a.isInPitlane or b.isInPitlane then return end
  local k = math.min(i, j) * 1000 + math.max(i, j)
  if S.t - (S.chocs[k] or -99) < 4 then return end -- meme accrochage, vu des deux voitures
  S.chocs[k] = S.t
  local r, dx, dz = M.stats, a.velocity.x - b.velocity.x, a.velocity.z - b.velocity.z
  if i == 0 or j == 0 then r.contactsMoi = r.contactsMoi + 1 else r.contacts = r.contacts + 1 end
  if dx * dx + dz * dz > 36 then r.chocs = r.chocs + 1 end
end
pcall(function() ac.onCarCollision(-1, function(i) pcall(M.contact, i) end) end)

-- ---------- decisions ----------
local function classe(i) local c = tostring(M.classes or ''); return c:sub(i + 1, i + 1) end

-- voitures autour de a, de -90 a +160 m : dd = metres devant (+) ou derriere (-)
local function autour(a, cars)
  local v = {}
  for _, b in ipairs(cars) do
    if b ~= a then
      local dd = ((b.s - a.s + 0.5) % 1 - 0.5) * piste.L
      if dd > -90 and dd < 160 then v[#v + 1] = { b = b, dd = dd, len = (a.l + b.l) / 2, wid = (a.w + b.w) / 2, dx = b.x - a.x } end
    end
  end
  return v
end
-- la place x est-elle libre, de la voiture qui arrive derriere jusqu'a « jusque » metres devant
local function libre(a, vus, x, jusque, sauf)
  for _, o in ipairs(vus) do
    if o.b ~= sauf and math.abs(o.b.x - x) < o.wid + 0.4 and o.dd < jusque and o.dd > -(o.len + 3 + math.max(0, o.b.v - a.v) * 2) then return false end
  end
  return true
end
-- cote ou doubler : -1 gauche, 1 droite, nil si aucun ne passe
local function coteLibre(a, vus, o, d, sens)
  local g, dr = marges(a, 2)
  local best, note
  for c = -1, 1, 2 do
    local x = o.b.x + c * d
    if x <= dr and x >= -g and libre(a, vus, x, o.dd + o.len + 4, o.b) then
      local n = math.abs(x - a.x) - (c == sens and 1.5 or 0) -- l'interieur du prochain virage vaut un petit detour
      if not note or n < note then best, note = c, n end
    end
  end
  return best
end
local function finir(s, t, id, attente)
  s.mode, s.cible, s.fin = 'libre', nil, t
  if id and attente then s.essais[id] = t + attente end
end

-- reglages face a la voiture j : un pilote rancunier est plus dur, mais seulement avec le joueur
local function face(i, j) return j == 0 and M.rancune[i] and M.dur or M.config end

local function decider(a, cars, dt, opts)
  local C, c, s, t = M.config, a.c, etat(a.i), S.t
  local vus = autour(a, cars)
  local m = maille(a.s)
  local loin, sens = piste.loin[m], piste.sens[m]
  local freine = c.brake > 0.15
  local droit = not freine and loin > a.v * 0.6
  local jaune = opts.jaune and opts.jaune(a.i)
  local g, dr = marges(a, 0.8)
  s.fin = s.fin or -99

  local devant, derriere
  for _, o in ipairs(vus) do
    if o.dd > 0 and (not devant or o.dd < devant.dd) then devant = o end
    if o.dd <= 0 and (not derriere or o.dd > derriere.dd) then derriere = o end
  end

  -- 5) voiture arretee ou presque sur la trajectoire
  local obst
  if t > 15 and a.v > 18 then
    for _, o in ipairs(vus) do
      if o.dd > 0 and o.b.v < 14 and o.b.v < a.v * 0.4 and o.dd < math.max(60, a.v * 2.5) and math.abs(o.b.x - s.off) < o.wid + 1.2 and (not obst or o.dd < obst.dd) then obst = o end
    end
  end

  local want, vmax = 0, 1.2
  if obst then
    if s.mode ~= 'evite' or s.cible ~= obst.b.i then
      s.mode, s.cible = 'evite', obst.b.i
      -- du cote ou il reste le plus de place
      s.cote = (dr - obst.b.x) - (obst.b.x + g) >= 0 and 1 or -1
      M.stats.evite = M.stats.evite + 1
    end
    want, vmax = obst.b.x + s.cote * (obst.wid + 1.2), 4
  elseif s.mode == 'evite' then finir(s, t) end

  -- 2) depassement en cours
  if s.mode == 'attaque' then
    local o
    for _, x in ipairs(vus) do if x.b.i == s.cible then o = x end end
    s.duree = s.duree + dt
    local C = face(a.i, s.cible)
    if o and jaune and o.dd > 0 then finir(s, t, s.cible, 8); M.stats.renonce = M.stats.renonce + 1; s.range = t + 2 -- drapeau jaune : on se range
    elseif not o or o.dd > s.ecart0 + 15 then finir(s, t, s.cible, C.pause); M.stats.renonce = M.stats.renonce + 1
    elseif o.dd < -(o.len + 3) then finir(s, t); M.stats.reussies = M.stats.reussies + 1
    elseif o.dd > o.len * 0.7 and (loin < a.v * 1.1 or freine or s.duree > 12) then
      -- pas arrive a hauteur avant le virage : on se range derriere
      finir(s, t, s.cible, C.pause); M.stats.renonce = M.stats.renonce + 1; s.range = t + 2
    else want, vmax = o.b.x + s.cote * (o.wid + C.place + 0.2), 2.4 end
  end

  -- 3) defense en cours : tenue jusqu'au virage, ou jusqu'a ce que l'autre soit a hauteur
  if s.mode == 'defense' then
    if loin < a.v * 0.5 or not derriere or -derriere.dd > 45 then finir(s, t) else want, vmax = s.vise, 1.6 end
  end

  local pret = not jaune and s.mode == 'libre' and droit and t > C.depart and t - s.fin > 4 and a.v > 25 and not opts.neutre
  -- laisser passer celui qui prend un tour
  local tour = derriere and not opts.bleu and (derriere.b.d - a.d) > piste.L * 0.5
  if s.mode == 'cede' then
    if tour and -derriere.dd < 60 and loin > a.v * 0.6 then want = s.vise else finir(s, t) end
  elseif pret and tour and -derriere.dd < math.max(30, derriere.b.v * 1.2) and loin > a.v * 1.5 then
    s.mode = 'cede'
    s.vise = (sens > 0 and -math.min(g, 2.2)) or math.min(dr, 2.2) -- a l'exterieur du prochain virage
    want = s.vise
  elseif pret and devant and devant.b.v > 14 and t > (s.essais[devant.b.i] or -1) then
    -- tenter un depassement : proche, plus rapide (ou bloque depuis un moment), assez de ligne droite
    local o = devant
    local C = face(a.i, o.b.i)
    local trou, plus = o.dd - o.len, a.v - o.b.v
    if trou < 6 + a.v * 0.22 then s.colle = (s.colle or 0) + dt else s.colle = 0 end
    local besoin = plus > 0.5 and math.max(C.temps, math.min(9, (o.dd / plus) * 0.6)) or C.temps * 1.5
    if s.colle > 0 and (plus > 0.8 or s.colle > 3 and plus > -0.3) and loin > a.v * besoin and math.abs(o.dx) < o.wid + C.place then
      local cote = coteLibre(a, vus, o, o.wid + C.place + 0.2, sens)
      if cote then
        s.mode, s.cible, s.cote, s.ecart0, s.duree, s.colle = 'attaque', o.b.i, cote, o.dd, 0, 0
        M.stats.attaques = M.stats.attaques + 1
        want, vmax = o.b.x + cote * (o.wid + C.place + 0.2), 2.4
      end
    end
  end
  if pret and s.mode == 'libre' and C.defense > 0 and derriere and not tour and classe(derriere.b.i) == classe(a.i) and s.defendu ~= piste.num[m] then
    local o = derriere
    local C = face(a.i, o.b.i)
    local trou = -o.dd - o.len
    if trou > 3 and trou < 4 + a.v * 0.3 and o.b.v > a.v + 0.5 and loin > a.v * 1.5 and loin < a.v * 6 then
      s.defendu = piste.num[m] -- une seule fois avant ce virage
      local x = sens * C.defense
      -- l'autre a deja choisi l'interieur : trop tard, on lui laisse
      if x <= dr and x >= -g and o.dx * sens < 0.8 and libre(a, vus, x, 12) then
        s.mode, s.vise = 'defense', x; want, vmax = x, 1.6
        M.stats.defenses = M.stats.defenses + 1
      end
    end
  end

  -- 6) au freinage on garde sa ligne
  if freine and s.mode ~= 'evite' then want = s.off end

  -- 1) la place des voitures a cote, y compris celle qu'on vient de passer
  local lo, hi, serre
  for _, o in ipairs(vus) do
    if o.dd < o.len + 1.5 and o.dd > -(o.len + 3 + math.max(0, o.b.v - a.v)) and math.abs(o.dx) > o.wid * 0.55 and math.abs(o.dx) < 7 then
      local bg, bd = marges(o.b, 0.8)
      local x = borne(o.b.x, -bg, bd) -- la ou elle sera, si la piste se resserre de son cote
      local d = o.wid + face(a.i, o.b.i).place + (o.b.i == 0 and not M.rancune[a.i] and 0.4 or 0)
      if o.dx < 0 then lo = math.max(lo or -99, x + d) else hi = math.min(hi or 99, x - d) end
      if math.abs(o.dd) < o.len and math.abs(o.dx) < o.wid + 0.35 and o.dd > 0.25 * o.len then serre = true end
    end
  end
  if lo or hi then s.lo, s.hi, s.tenir = lo, hi, t + 0.7 elseif t > (s.tenir or 0) then s.lo, s.hi = nil, nil end
  if s.lo or s.hi then
    if s.lo and s.hi and s.lo > s.hi then want = (s.lo + s.hi) / 2 else want = borne(want, s.lo or -99, s.hi or 99) end
    vmax = math.max(vmax, 2.6)
    if not s.acote then s.acote = true; M.stats.cote = M.stats.cote + 1 end
  else s.acote = nil end
  s.want, s.vmax = borne(want, -g, dr), vmax

  -- 4) distances : plus de marge quand on revient vite, pied leve si le contact est proche
  local p, gz = C.prudence, 1
  if t < C.depart then p = math.max(p, 1.4) end
  if jaune then p = math.max(p, 2) end
  if t < (s.range or 0) then p = math.max(p, 1.8) end
  if devant and math.abs(devant.dx) < devant.wid + 0.3 and devant.dd > devant.len * 0.8 then
    local trou, plus = devant.dd - devant.len, a.v - devant.b.v
    -- freinage qu'il faudrait pour ne pas toucher (m/s2) : on juge le vrai danger, sinon chaque virage ferait un accordeon
    local faut = plus > 0.5 and plus * plus / (2 * math.max(0.5, trou - (devant.b.i == 0 and 2 or 1))) or 0
    if trou < 60 then
      if faut > 3 and not freine then p = math.max(p, 2) end
      if faut > 8 then p = math.max(p, 2.5); gz = 0 end
    end
  elseif s.mode == 'attaque' and droit then p = math.min(p, 0.8) end -- deboite : plus personne devant
  if serre then gz = math.min(gz, 0.5); p = math.max(p, 2) end -- plus la place a deux : celui de derriere cede
  if a.v < 17 then gz = 1 end -- a basse vitesse la prudence suffit : une IA ne doit jamais rester plantee a cause de nous
  -- trace pour comprendre un ralentissement anormal : nous, ou une glissade du jeu ?
  if a.v < 12 and loin > 60 and t > 20 and t - (s.lente or -99) > 30 then
    s.lente = t
    ac.log(string.format('[F1E combat] voiture %d a %.0f km/h, ligne droite, t=%.0f s : mode %s, decalage %.1f m, ecart %.1f m, prudence %.1f, accelerateur %s, devant %s', a.i, a.v * 3.6, t, s.mode, s.off, a.x, s.prud or 1, s.gaz and 'limite' or 'libre', devant and string.format('%d a %.0f m', devant.b.i, devant.dd) or 'personne'))
  end
  s.p = p > (s.p or 1) and p or math.max(p, (s.p or 1) - 1.5 * dt)
  prudence(a.i, s, s.p)
  gaz(a.i, s, gz, opts.tenue and opts.tenue(a.i))

  -- fautes rares : jamais avec quelqu'un autour
  s.faute = s.faute - dt
  if derriere and -derriere.dd < a.v * 0.5 then s.press = math.min(1, s.press + dt / 20) else s.press = math.max(0, s.press - dt / 30) end
  if C.fautes > 0 and t > 90 and s.faute <= 0 and a.v > 25 and not (devant and devant.dd < 35) and not (derriere and -derriere.dd < 25) then
    local tr = (c.estimatedLapTimeMs or 0) > 0 and c.estimatedLapTimeMs / 1000 or 90
    if math.random() < dt / (C.fautes * tr) * (1 + 2 * s.press) then
      if c.brake > 0.6 then appel('setAIBrakeMistake', a.i, 0.25 + math.random() * 0.3); s.faute = 60
      elseif c.gas > 0.8 and a.v < 47 then appel('setAITractionMistake', a.i, 0.3 + math.random() * 0.3, 1.25); s.faute = 60 end
      if s.faute == 60 then M.stats.fautes = M.stats.fautes + 1 end
    end
  end

  -- verification du sens du decalage : seule en ligne droite, la voiture part-elle du cote demande ?
  if droit and not (s.lo or s.hi) then
    if not s.mes then if math.abs(s.want - s.off) > 1.2 then s.mes = { x = a.x, off = s.off, t = t } end
    elseif math.abs(s.off - s.mes.off) > 1.2 and t - s.mes.t > 1.2 then
      local fait, veut = a.x - s.mes.x, s.off - s.mes.off
      if math.abs(fait) > 0.6 then S.vote = borne(S.vote + (fait * veut > 0 and 1 or -1), -4, 6) end
      s.mes = nil
      if S.vote <= -4 then
        memo.signe = -memo.signe; S.vote = 0
        for _, x in pairs(st) do x.pose = nil; x.mes = nil end
        ac.log('[F1E combat] sens du decalage corrige : ' .. memo.signe)
      end
    elseif t - s.mes.t > 6 then s.mes = nil end
  else s.mes = nil end
end

-- ---------- boucle ----------
-- opts : { course, neutre = safety car, VSC ou depart lance, ignore = { [index] = true }, tenue = function(i), jaune = function(i) }
function M.update(dt, sim, opts)
  if not M.partie or sim.isPaused or sim.isReplayActive then return end
  S.course = opts.course and sim.isSessionStarted
  if not S.course then return end
  S.t = S.t + dt
  S.voitures = sim.carsCount
  S.ecrit = S.ecrit + dt
  if S.ecrit > 20 then S.ecrit = 0; ecrire() end
  if not M.config.on then return end
  if opts.neutre then
    if next(st) then for i in pairs(st) do rendre(i, true) end end
    return
  end
  S.acc = S.acc + dt
  if S.acc < PAS then return end
  dt = math.min(S.acc, 0.2); S.acc = 0
  if piste == nil then
    local ok, P = pcall(function() return ac.hasTrackSpline() and (sim.trackLengthM or 0) > 500 and M.lirePiste(sim.trackLengthM) end)
    piste = ok and P or false
    if not piste then ac.log('[F1E combat] circuit illisible, IA laissees au jeu' .. (ok and '' or ' : ' .. tostring(P))) end
  end
  if not piste then return end
  local cars, la = {}, {}
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.isActive ~= false and not (opts.ignore and opts.ignore[i]) and not (c.isInPitlane or c.isInPit or c.isRetired) then
      local z = c.aabbSize
      local a = { i = i, c = c, s = c.splinePosition % 1, v = c.speedKmh / 3.6, x = ecart(c), l = borne(z and z.z or 5, 3.5, 6.2), w = borne(z and z.x or 2, 1.5, 2.3) }
      a.d = ((Retour and Retour.laps(i, c) or c.lapCount or 0) + a.s) * piste.L
      -- hors piste (stands, degagement, muret) : pas une voiture a menager
      if math.abs(a.x) < 25 then
        cars[#cars + 1] = a
        if i > 0 and c.isAIControlled and not c.isRaceFinished and not (Degats and Degats.out(i)) then la[i] = a end
      end
    end
  end
  for i in pairs(st) do if not la[i] then rendre(i) end end
  for _, a in ipairs(cars) do
    if la[a.i] then
      if S.t < 4 or a.v < 8 then rendre(a.i) else -- presque a l'arret : surtout pas d'accelerateur coupe qui reste
        decider(a, cars, dt, opts)
        local s = st[a.i]
        -- decalage en douceur : vitesse et acceleration laterales limitees
        local vise = borne((s.want - s.off) * 1.5, -s.vmax, s.vmax)
        s.vit = s.vit + borne(vise - s.vit, -4 * dt, 4 * dt)
        s.off = s.off + s.vit * dt
        if s.want == 0 and math.abs(s.off) < 0.05 and math.abs(s.vit) < 0.1 then s.off, s.vit = 0, 0 end
        decaler(a.i, s, a)
      end
    end
  end
end

-- retour en arriere : les manoeuvres en cours n'existent plus, les voitures sont rendues au jeu
function M.jump() for i in pairs(st) do rendre(i) end end

function M.reset()
  if S and S.t > 60 and M.partie then
    ecrire()
    local r = M.stats
    ac.log(string.format('[F1E combat] bilan %.0f s, style %s : %d attaques, %d reussies, %d defenses, %d fois cote a cote, %d evitements, %d contacts entre IA, %d avec le joueur, sens %d', S.t, M.partie.style, r.attaques, r.reussies, r.defenses, r.cote, r.evite, r.contacts, r.contactsMoi, memo.signe))
  end
  for i in pairs(st) do rendre(i) end
  st, piste = {}, nil
  neuf()
end
-- cfg : f1e_ia.ini de la partie ; nil = partie qui ne vient pas d'AC Paddock, on ne touche a rien
function M.configure(cfg)
  M.reset()
  local style = cfg and tostring(cfg.IA_STYLE or ''):match('^%w+$')
  M.partie = style and tonumber(cfg.STAMP) and { id = string.format('%d', cfg.STAMP), style = style } or nil
  M.classes = cfg and cfg.CLS
  if not M.partie then return end
  local function n(k, def) return tonumber(cfg[k]) or def end
  M.config = { on = n('IA_COMBAT', 0) == 1, place = n('IA_PLACE', 1.1), temps = n('IA_TEMPS', 3.2), pause = n('IA_PAUSE', 30), defense = n('IA_DEFENSE', 1), prudence = n('IA_PRUDENCE', 1.25), depart = n('IA_DEPART', 35), fautes = n('IA_FAUTES', 0) }
  local C = M.config
  M.dur = { place = math.max(0.5, C.place * 0.7), temps = C.temps * 0.75, pause = C.pause / 3, defense = C.defense * 1.5 }
  M.rancune = {}
  for x in tostring(cfg.IA_RANCUNE or ''):gmatch('%d+') do M.rancune[tonumber(x)] = true end
end
-- « Recommencer la session » et fermeture du jeu : les voitures sont rendues au jeu
pcall(function() ac.onSessionStart(function() M.reset() end) end)
pcall(function() ac.onRelease(function() M.reset() end) end)

M.etat = function(i) return st[i] end
return M
