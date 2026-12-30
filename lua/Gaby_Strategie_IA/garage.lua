-- Menu d'avant la piste : tu es assis dans ta voiture et notre menu remplace celui d'Assetto Corsa (partir, reglages, pneus et essence,
-- classement, recommencer, seance suivante, quitter). Echap rend le menu d'origine, et il revient seul si quelque chose se bloque.
-- Gabyscote & Claude, 2026
local M = { on = false }
local okS, Style = pcall(require, 'cmrtstyle')
local okH, Hud = pcall(require, 'hud')
local okP, Parc = pcall(require, 'parcferme')
local okB, Brain = pcall(require, 'brain')
local okE, Setup = pcall(require, 'setup')

local C = {
  fade = 0.45,        -- s de noir a l'ouverture : cache le saut de camera
  list = 0.25,        -- s entre deux lectures des reglages de la voiture
  start = 3,          -- s laissees au jeu pour quitter son menu avant de le rendre
  delay = 0.4,        -- s d'appui avant qu'une fleche se repete
  rate = 0.07,        -- s entre deux repetitions
  paddle = 0.06,      -- s d'attente avant qu'un bouton valide : une palette est aussi un bouton
  call = 15,          -- s laissees au launcher pour commencer la presentation, puis pour redonner signe de vie
  show = 420,         -- s au plus pour toute la presentation
  settle = 1.5,       -- s sans changement avant d'envoyer la grille : le jeu remanie l'ordre pendant 1 a 2 s quand la course arrive
  camera = 12,        -- essais de vue cockpit du jeu avant de placer la camera nous-memes
}
M.config = C
local cfg, V, freed, seat, plan = nil, nil, false, nil, nil
local presented = false             -- presentation de la course deja jouee dans cette partie
local side, first = 'both', {}   -- roues changees : les deux cotes, gauche, droite ; first[nom] : valeur trouvee en arrivant

local function say(t) ac.log('[F1E garage] ' .. t) end
local function try(f, ...) if not f then return nil end local ok, r = pcall(f, ...); if ok then return r end end
local function num(v) return (string.format('%.2f', v):gsub('%.?0+$', ''):gsub('%.', ',')) end

-- ---------- vue ----------
-- la vue avec laquelle tu roules (cockpit, capot...) t'est rendue au depart ; la camera F6 n'est pas notee, l'appli Cameras s'en sert
local function driving(sim)
  if not sim.isSessionStarted or sim.isPaused or sim.focusedCar ~= 0 then return end
  if sim.cameraMode == ac.CameraMode.Cockpit then seat = { mode = sim.cameraMode }
  elseif sim.cameraMode == ac.CameraMode.Drivable then seat = { mode = sim.cameraMode, sub = sim.driveableCameraMode } end
end
local function cockpit(sim, dt)
  if V.cam then
    local c = ac.getCar(0)
    V.cam.transform.position = c.bodyTransform:transformPoint(c.driverEyesPosition)
    V.cam.transform.look, V.cam.transform.up = c.look, c.up
    V.cam.fov, V.cam.ownShare = sim.firstPersonCameraFOV or 56, 1
    return
  end
  if sim.focusedCar ~= 0 then try(ac.focusCar, 0) end
  V.camT = V.camT - dt
  if sim.cameraMode == ac.CameraMode.Cockpit or V.camT > 0 or V.noCam then return end
  V.camT, V.camN = 0.1, V.camN + 1
  if V.camN <= C.camera then try(ac.setCurrentCamera, ac.CameraMode.Cockpit) return end
  V.cam = try(ac.grabCamera, 'AC Paddock : garage')
  V.noCam = not V.cam
  say(V.cam and 'le jeu refuse la vue cockpit : camera placee a la main' or 'vue cockpit impossible')
end

-- ---------- ouvrir / fermer ----------
local function close()
  if not V then return end
  if V.cam then pcall(function() V.cam:dispose() end) end
  V, M.on = nil, false
end
function M.stop() close(); freed = false end
-- rend le menu du jeu jusqu'au prochain passage au stand
function M.release(why)
  if V then say('menu du jeu rendu : ' .. why) end
  close(); freed = true
end
function M.configure(c)
  M.stop(); M.err, plan, side, first, presented = nil, nil, 'both', {}, false
  cfg = okS and c and tonumber(c.GARAGE or 0) == 1 and c or nil
end

-- ---------- reglages de la voiture ----------
-- { debut du nom de section d'Assetto Corsa, nom affiche, groupe, a quoi ca sert, unite si le jeu n'en donne pas } ; le premier qui correspond gagne
local DAMP = { 'Plus haut : la voiture bouge moins quand elle %s. Trop haut : elle rebondit sur les bosses.', 'Agit sur les bosses et les vibreurs. Plus bas : la roue suit mieux la route.' }
local SLOW_B, SLOW_R = DAMP[1]:format('s\'écrase, au freinage et en virage'), DAMP[1]:format('se relève, après le freinage ou le virage')
local STOP = 'Dernier appui avant que la suspension soit en bout de course. Plus dur : la voiture touche moins le sol, mais devient plus nerveuse.'
local PRE = 'Plus haut : plus stable, mais la voiture tourne moins dans les virages lents.'
local PWR = 'Plus haut : les deux roues poussent ensemble à la sortie du virage. Trop haut : la voiture élargit ou part de l\'arrière.'
local CST = 'Plus haut : plus stable à l\'entrée du virage, mais la voiture tourne moins.'
local ARM = 'Longueur ou position d\'un bras de suspension. Change l\'inclinaison et la direction de la roue.'
local NAMES = {
  { 'PRESSURE', 'Pression', 'pneus', 'Pression à froid, elle monte en roulant. Trop haute : le pneu glisse. Trop basse : il chauffe et s\'use sur les bords.', 'psi' },
  { 'CAMBER', 'Carrossage', 'geo', 'Plus négatif : plus d\'adhérence en virage, mais moins au freinage, et le pneu s\'use à l\'intérieur.', '°' },
  { 'TOE_OUT', 'Pincement', 'geo', 'Roues avant ouvertes : la voiture tourne plus vite. Roues arrière pincées : plus stable. Trop des deux use les pneus.' },
  { 'ROD_LENGTH', 'Hauteur', 'geo', 'Plus bas : plus d\'appui, mais le fond peut toucher le sol. Arrière plus haut que l\'avant : la voiture tourne mieux.' },
  { 'STEER_JOINT', 'Bras de direction', 'geo', ARM }, { 'DJ%d', 'Bras de suspension', 'geo', ARM }, { 'REAR_GEOMETRY', 'Géométrie arrière', 'geo', ARM },
  { 'SPRING_PRELOAD', 'Précontrainte du ressort', 'ressort', 'Force déjà mise dans le ressort à l\'arrêt.' },
  { 'SPRING', 'Ressort', 'ressort', 'Plus dur : la voiture réagit plus vite et reste plate. Plus souple : plus d\'adhérence sur les bosses.' },
  { 'TORSION_RATE', 'Barre de torsion', 'ressort', 'Fait office de ressort. Plus dur : la voiture réagit plus vite. Plus souple : plus d\'adhérence sur les bosses.' },
  { 'PACKER_RANGE', 'Débattement', 'ressort', 'Course de la suspension avant la butée. Plus court : la voiture touche moins le sol à haute vitesse.' },
  { 'BUMPSTOP_GAP', 'Distance avant la butée', 'ressort', STOP }, { 'BUMPSTOP_NUM', 'Nombre de butées', 'ressort', STOP }, { 'BUMP_?STOP', 'Dureté de la butée', 'ressort', STOP },
  { 'ARB_F', 'Barre antiroulis avant', 'ressort', 'Plus dure : la voiture est plus stable, mais tourne moins.' },
  { 'ARB_R', 'Barre antiroulis arrière', 'ressort', 'Plus dure : la voiture tourne mieux, mais l\'arrière décroche plus facilement.' },
  { 'DAMP[ER]*_FAST_BUMP', 'Compression rapide', 'amort', DAMP[2] }, { 'DAMP[ER]*_FAST_REBOUND', 'Détente rapide', 'amort', DAMP[2] },
  { 'DAMP[ER]*_BUMP', 'Compression lente', 'amort', SLOW_B }, { 'DAMP[ER]*_REBOUND', 'Détente lente', 'amort', SLOW_R },
  { 'FRONT_BIAS', 'Répartition du freinage', 'frein', 'Plus haut : freinage vers l\'avant, plus stable. Plus bas : la voiture tourne mieux au freinage, mais l\'arrière peut bloquer.', '%' },
  { 'BRAKE_POWER_MULT', 'Puissance de freinage', 'frein', 'Plus haut : freinage plus fort, mais les roues bloquent plus vite.', '%' },
  { 'BRAKE_DUCT_F', 'Aération des freins avant', 'frein', 'Plus ouvert : freins plus froids.' }, { 'BRAKE_DUCT_R', 'Aération des freins arrière', 'frein', 'Plus ouvert : freins plus froids.' },
  { 'BRAKE_ENGINE', 'Frein moteur', 'frein', 'Change la force avec laquelle le moteur ralentit la voiture quand tu lèves le pied.' },
  { 'FRONT_DIFF_POWER', 'Différentiel avant, accélération', 'frein', PWR, '%' }, { 'FRONT_DIFF_COAST', 'Différentiel avant, lever de pied', 'frein', CST, '%' }, { 'FRONT_DIFF_PRELOAD', 'Précharge du différentiel avant', 'frein', PRE },
  { 'REAR_DIFF_POWER', 'Différentiel arrière, accélération', 'frein', PWR, '%' }, { 'REAR_DIFF_COAST', 'Différentiel arrière, lever de pied', 'frein', CST, '%' }, { 'REAR_DIFF_PRELOAD', 'Précharge du différentiel arrière', 'frein', PRE },
  { 'CENTER_DIFF_POWER', 'Différentiel central, accélération', 'frein', PWR, '%' }, { 'CENTER_DIFF_PRELOAD', 'Précharge du différentiel central', 'frein', PRE },
  { 'DIFF_RAMP_POWER', 'Rampe du différentiel, accélération', 'frein', 'Règle combien le différentiel se bloque quand tu accélères.' }, { 'DIFF_RAMP_COAST', 'Rampe du différentiel, lever de pied', 'frein', 'Règle combien le différentiel se bloque quand tu lèves le pied.' },
  { 'DIFF_POWER', 'Différentiel à l\'accélération', 'frein', PWR, '%' }, { 'DIFF_COAST', 'Différentiel au lever de pied', 'frein', CST, '%' }, { 'DIFF_PRELOAD', 'Précharge du différentiel', 'frein', PRE },
  { 'ENGINE_LIMITER', 'Limiteur du moteur', 'elec', 'Plus bas : le moteur tourne moins vite et s\'use moins, mais pousse moins longtemps.', '%' },
  { 'ENGINE_MAPS', 'Cartographie du moteur', 'elec', 'Change la puissance et la consommation du moteur.' }, { 'TURBO', 'Pression du turbo', 'elec', 'Plus haut : plus de puissance, mais le moteur souffre et consomme plus.' },
  { 'TRACTION_CONTROL', 'Antipatinage', 'elec', 'Empêche les roues de patiner quand tu accélères.' }, { 'ABS', 'ABS', 'elec', 'Empêche les roues de bloquer au freinage.' },
  { 'MGUK_DELIVERY', 'Hybride : puissance donnée', 'elec', 'Façon dont le moteur électrique rend l\'énergie de la batterie sur un tour.' }, { 'MGUK_RECOVERY', 'Hybride : recharge au freinage', 'elec', 'Plus haut : la batterie se recharge plus vite et la voiture ralentit plus quand tu lèves le pied.', nil },
  { 'MGUH_MODE', 'Hybride : énergie du turbo', 'elec', 'L\'énergie prise sur le turbo va dans la batterie ou directement au moteur électrique.' },
  { 'STEER_ASSIST', 'Direction assistée', 'elec', 'Change l\'effort dans le volant.' }, { 'POWER_STEERING', 'Direction assistée', 'elec', 'Change l\'effort dans le volant.' },
  { 'AEROMAP', 'Carte aérodynamique', 'aero', 'Change l\'appui et la vitesse de pointe de la voiture.' },
  { 'GEARSET', 'Jeu de rapports', 'boite', 'Rapports courts : meilleures accélérations. Rapports longs : plus de vitesse de pointe.' },
  { 'FINAL', 'Rapport final', 'boite', 'Court : meilleures accélérations. Long : plus de vitesse de pointe.' }, { 'INTERNAL_GEAR', nil, 'boite', 'Court : meilleures accélérations. Long : plus de vitesse dans ce rapport.' }, { 'GEAR', nil, 'boite', 'Court : meilleures accélérations. Long : plus de vitesse dans ce rapport.' },
  { 'WING', nil, 'aero', 'Plus haut : plus d\'appui dans les virages, mais moins de vitesse en ligne droite.' },
}
local GROUPS = { { 'aero', 'Ailerons et appui' }, { 'ressort', 'Ressorts et barres antiroulis' }, { 'amort', 'Amortisseurs' }, { 'centre', 'Suspension centrale' }, { 'geo', 'Hauteur et géométrie' }, { 'frein', 'Freins et différentiel' }, { 'elec', 'Moteur et électronique' }, { 'boite', 'Boîte de vitesses' }, { 'autre', 'Autres réglages' } }
local ORDER = { first = 1, second = 2, third = 3, fourth = 4, fifth = 5, sixth = 6, seventh = 7, eighth = 8, ninth = 9 }
local COSMETIC = { 'halo', 'sensor', 'fin', 'tape', 'opt', 'style', 'camera' } -- faux ailerons qui changent une piece ou l'apparence
-- groupe, nom sans le cote, cote (L ou R), famille
local function identify(s)
  local n, label = string.upper(s.name), s.label and s.label ~= '' and s.label or s.name
  local low = string.lower(label)
  if n == 'FUEL' then return 'fuel', 'Essence', nil, { nil, nil, nil, 'Plus d\'essence : plus de tours, mais une voiture plus lourde et plus lente.', 'L' } end
  if n == 'TYRES' or n:find('COMPOUND', 1, true) then return 'tyres', 'Gomme', nil, { nil, nil, nil, 'Plus tendre : plus rapide, mais s\'use plus vite. Intermédiaires et pluie : seulement sur piste mouillée.' } end
  for _, d in ipairs(NAMES) do
    if n:find('^' .. d[1]) then
      if d[3] == 'boite' and not d[2] then
        local k = ORDER[low:match('^%a+') or ''] or s.label and tonumber(s.label:match('%d+')) or tonumber(n:match('%d+')) and tonumber(n:match('%d+')) - (d[1] == 'GEAR' and 0 or 1)
        return 'boite', k and (k == 1 and '1re vitesse' or k .. 'e vitesse') or label, nil, d
      elseif d[1] == 'WING' then
        for _, w in ipairs(COSMETIC) do if low:find(w, 1, true) then return 'autre', label, nil, {} end end
        local f, r = low:find('front', 1, true), low:find('rear', 1, true)
        return 'aero', f and 'Aileron avant' or r and 'Aileron arrière' or label, low:find('left', 1, true) and 'L' or low:find('right', 1, true) and 'R' or nil, d
      end
      local lr, axle = n:match('_([LRH])([FR])%f[_%z]')
      if not lr then return d[3], d[2], nil, d end
      local at = axle == 'F' and ' avant' or ' arrière'
      if lr == 'H' or n:find('_C[1-9]$') then return 'centre', d[2] .. at .. ', au centre', nil, d end -- troisieme element, commun aux deux roues
      local arm = n:match('^DJ(%d)') or n:match('^STEER_JOINT_(%d)')
      return d[3], d[2] .. (arm and ' ' .. arm .. (n:find('POS_B', 1, true) and ' (position)' or '') or '') .. at, lr, d
    end
  end
  return 'autre', label, nil, {}
end
M.identify, M.groups = identify, GROUPS
local function spinners()
  if V.sp and V.t - V.spT < C.list then return V.sp end
  local out = {}
  for _, s in ipairs(try(ac.getSetupSpinners) or {}) do
    if s and s.name and s.visible ~= false and s.min and s.max and s.max > s.min and s.value then
      local g, label, lr, fam = identify(s)
      if first[s.name] == nil then first[s.name] = s.value end
      s.step = s.step and s.step > 0 and s.step <= s.max - s.min and s.step or 1
      out[#out + 1] = { s = s, group = g, label = label, lr = lr, fam = fam, locked = s.readOnly or okP and Parc.locked and Parc.locked(s.name) or false }
    end
  end
  if #out > 0 and not M.listed then -- une fois par partie : de quoi verifier les valeurs affichees
    M.listed = true
    for _, x in ipairs(out) do local s = x.s; ac.log(string.format('[F1E garage] %s "%s" %s..%s pas %s valeur %s x%s %s clics %s origine %s', s.name, tostring(s.label), s.min, s.max, s.step, s.value, tostring(s.displayMultiplier), tostring(s.units), tostring(s.showClicksMode), tostring(s.defaultValue))) end
  end
  V.sp, V.spT = out, V.t
  return out
end
local function editable() return try(ac.isSetupAvailableToEdit) == true end
local function shown(x, v)
  local s = x.s
  v = v or s.value
  if x.group == 'tyres' then return try(ac.getTyresLongName, 0, v - s.min, false) or try(ac.getTyresName, 0, v - s.min) or tostring(v) end
  if s.items and s.items[v - s.min + 1] then return tostring(s.items[v - s.min + 1]) end
  -- reglage compte en crans : on dit lequel, la valeur brute ne veut rien dire
  if (s.showClicksMode or 0) ~= 0 then return 'Cran ' .. math.floor((v - s.min) / s.step + 0.5) .. ' sur ' .. math.floor((s.max - s.min) / s.step + 0.5) end
  local unit, mult = s.units and s.units ~= '' and s.units or x.fam[5], s.displayMultiplier or 1
  if x.fam[1] == 'CAMBER' and mult == 1 and math.max(math.abs(s.min), math.abs(s.max)) > 15 then mult = 0.1 end -- carrossage garde en dixiemes de degre
  if unit == 'deg' then unit = '°' end
  return num(v * mult) .. (unit and ' ' .. unit or '')
end
local function put(x, v)
  if v ~= x.s.value and try(ac.setSetupSpinnerValue, x.s.name, v) ~= false then x.s.value = v; V.spT = V.t end
end
local function origin(x) return x.s.defaultValue or first[x.s.name] or x.s.value end
-- une ligne pour un reglage, ou pour les deux roues d'un meme essieu
local function row(list, label)
  local x = list[1]
  local s, other = x.s, list[2]
  local locked = not editable()
  for _, e in ipairs(list) do locked = locked or e.locked end
  local r = { label = label or x.label, locked = locked, at = (s.value - s.min) / (s.max - s.min), why = x.fam[4], xs = list, dot = nil }
  r.value = shown(x)
  if other and shown(other) ~= r.value then r.value = r.value .. '  |  ' .. shown(other) end
  for _, e in ipairs(list) do if e.s.value ~= origin(e) then r.changed = shown(e, origin(e)) end end
  r.move = function(d, fast)
    local go = {}
    for k, e in ipairs(list) do
      local v = e.s.value + d * e.s.step * (fast and x.group == 'fuel' and 5 or 1)
      if other and (v > e.s.max or v < e.s.min) then return end -- garde l'ecart entre la gauche et la droite
      v = math.max(e.s.min, math.min(e.s.max, v))
      if x.group == 'tyres' and Gommes and Gommes.step then v = e.s.min + (try(Gommes.step, 0, e.s.value - e.s.min, v - e.s.min) or v - e.s.min) end -- saute les gommes interdites
      go[k] = v
    end
    for k, e in ipairs(list) do put(e, go[k]) end
  end
  if x.group ~= 'tyres' then r.set = function(k)
    for _, e in ipairs(list) do local q = e.s; put(e, math.max(q.min, math.min(q.max, q.min + math.floor((q.max - q.min) * k / q.step + 0.5) * q.step))) end
  end end
  return r
end
-- lignes d'un groupe : gauche et droite reunies, avec le choix du cote en tete s'il sert
local SIDES = { { 'both', 'Les deux' }, { 'L', 'Gauche' }, { 'R', 'Droite' } }
local function rows(group)
  local L, by, pairs_ = {}, {}, false
  for _, x in ipairs(spinners()) do if x.group == group then
    local e = x.lr and by[x.label]
    if e and not e[x.lr] then e[x.lr] = x; pairs_ = true
    else e = { any = x }; if x.lr then e[x.lr] = x; by[x.label] = e end; L[#L + 1] = e end
  end end
  for k, e in ipairs(L) do
    if e.L and e.R then
      if side == 'both' then L[k] = row({ e.L, e.R }) else L[k] = row({ e[side] }, e.any.label .. (side == 'L' and ' gauche' or ' droit')) end
    else L[k] = row({ e.any }, e.any.label .. (e.L and ' gauche' or e.R and ' droit' or '')) end
  end
  if pairs_ then
    local k = side == 'both' and 1 or side == 'L' and 2 or 3
    table.insert(L, 1, { label = 'Côté à changer', value = SIDES[k][2], why = 'Les deux roues d\'un essieu changent ensemble, ou une seule à la fois.', move = function(d) side = SIDES[(k - 1 + d) % 3 + 1][1] end })
  end
  return L
end

-- ---------- essence, pneus, meteo ----------
local function lapsOf(sim, s)
  if (s.laps or 0) > 0 and not s.isTimedRace then return s.laps end
  local best = ac.getCar(0).bestLapTimeMs or 0
  if (s.durationMinutes or 0) > 0 and best > 0 then return math.ceil(s.durationMinutes * 60000 / best) + 1, true end
end
-- litres pour finir : ce que le launcher a prevu, ou la consommation mesuree par le jeu avec un tour de marge
local function need(sim, s)
  local L = tonumber(cfg.FUEL_RACE or 0) or 0
  if L > 0 then return math.ceil(L) end
  local n, per = lapsOf(sim, s), ac.getCar(0).fuelPerLap or 0
  return n and per > 0 and math.ceil((n + 1) * per) or nil
end
local function raceSession(sim)
  for k = sim.currentSessionIndex or 0, (sim.sessionsCount or 1) - 1 do local s = ac.getSession(k); if s and s.type == ac.SessionType.Race then return s end end
end
local INK = { S = rgbm(0.93, 0.13, 0.13, 1), M = rgbm(1, 0.82, 0.1, 1), H = rgbm(0.95, 0.95, 0.95, 1), I = rgbm(0.15, 0.72, 0.3, 1), W = rgbm(0.15, 0.45, 0.95, 1) }
-- couleur d'une gomme, seulement quand son role est sur
local function dotOf(index)
  local short, long = try(ac.getTyresName, 0, index) or '', try(ac.getTyresLongName, 0, index, false) or ''
  local low = string.lower(long)
  if okB and try(Brain.isWet, short, long) then return low:find('inter', 1, true) and INK.I or INK.W end
  local g = Gommes and Gommes.of and try(Gommes.of, 0)
  if g and #g.names == 3 and Gommes.official then
    local n = try(Gommes.official, short, long)
    for k = 1, 3 do if g.names[k] == n then return INK[({ 'H', 'M', 'S' })[k]] end end
    return nil
  end
  return low:find('soft', 1, true) and INK.S or low:find('medium', 1, true) and INK.M or low:find('hard', 1, true) and INK.H or nil
end
local function short(t) return (tostring(t):gsub('%s*%(.-%)%s*$', '')) end
-- changements de meteo ecrits par le launcher pour cette course (f1e_meteo.ini)
local function forecast()
  if plan then return plan end
  plan = {}
  pcall(function()
    local ini = ac.INIConfig.load(ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA/f1e_meteo.ini', ac.INIFormat.Default)
    if ini:get('PLAN', 'ACTIVE', 0) ~= 1 or ini:get('PLAN', 'KEY', '') ~= string.gsub(tostring(cfg.TRACKKEY or ''), '[^%w_%.%-]', '_') then return end
    local laps, was = ini:get('PLAN', 'LAPS', 0), nil
    for k = 0, ini:get('PLAN', 'PHASES', 0) - 1 do
      local at, wet = ini:get('PHASE_' .. k, 'AT', 0), ini:get('PHASE_' .. k, 'WET', 0) > 0
      if at > 0 and laps > 0 and wet ~= (was or false) then plan[#plan + 1] = (wet and 'Pluie' or 'Sec') .. ' vers le tour ' .. math.max(1, math.floor(at * laps + 0.5)) end
      was = wet
    end
  end)
  return plan
end

-- ---------- pages ----------
local PAGES = {}
local function key() return tostring(V.page) .. (V.page == 'groupe' and V.arg[1] or '') end
local function open(page, arg)
  if (page == 'reglages' or page == 'pneus') and not V.setup then V.setup = true; try(ac.tryToOpenRaceMenu, 'setup') end -- charger un reglage exige cet ecran, cache derriere
  V.mem[key()] = V.sel
  V.page, V.arg, V.sel, V.leaf, V.note = page, arg, page == 'sur' and 1 or 2, 1, nil
end
local function back()
  if V.page == 'groupe' or V.page == 'fichiers' then V.page = 'reglages' else V.page = nil end
  V.sel, V.leaf, V.note = V.mem[key()] or V.home or 1, 1, nil
end
local BACK = { label = '‹  Retour', go = back }
local function note(t) V.note, V.noteT = t, 4 end
local function advanced() try(ac.tryToOpenRaceMenu, 'setup'); M.release('reglages complets') end
-- jamais d'ecran qui defile : au-dela d'une page, une ligne pour passer a la suivante
local PER = 13
local function leaf(L, all)
  local n = math.max(1, math.ceil(#all / PER))
  V.leaf = math.max(1, math.min(n, V.leaf or 1))
  for k = (V.leaf - 1) * PER + 1, math.min(#all, V.leaf * PER) do L[#L + 1] = all[k] end
  if n > 1 then
    local turn = function(d) V.leaf = (V.leaf - 1 + d) % n + 1 end
    L[#L + 1] = { label = 'Page', value = V.leaf .. ' sur ' .. n, move = turn, go = function() turn(1) end }
  end
end
-- annule d'un coup ce qui a change dans la page
local function undo(L)
  local all = {}
  for _, r in ipairs(L) do if r.changed and not r.locked then for _, x in ipairs(r.xs) do all[#all + 1] = x end end end
  if #all > 0 then L[#L + 1] = { label = 'Annuler les changements de cette page', go = function() for _, x in ipairs(all) do put(x, origin(x)) end; note('Valeurs de départ remises.') end } end
end

local function lastRace(sim) return (sim.currentSessionIndex or 0) >= (sim.sessionsCount or 1) - 1 end
local function kind(sim) local s = ac.getSession(sim.currentSessionIndex); return s and s.type, s end
local function go() V.start, V.page = 0, nil end
local function home(sim)
  local T, ty = ac.SessionType, kind(sim)
  local L = { { label = ty == T.Race and 'Rejoindre la grille' or 'Prendre la piste', main = true, go = go } }
  L[#L + 1] = { label = 'Réglages de la voiture', page = 'reglages' }
  L[#L + 1] = { label = 'Pneus et essence', page = 'pneus' }
  L[#L + 1] = { label = ty == T.Race and 'Grille de départ' or 'Classement', page = 'temps' }
  L[#L + 1] = { label = 'Recommencer la séance', page = 'sur', arg = { 'Recommencer la séance ?', 'Les temps de cette séance seront perdus.', 'Oui, recommencer', function() if try(ac.tryToRestartSession) ~= true then note('Le jeu refuse de recommencer cette séance.') end end } }
  if not lastRace(sim) then L[#L + 1] = { label = 'Séance suivante', page = 'sur', arg = { 'Passer à la séance suivante ?', 'Cette séance s\'arrête ici, avec tes temps actuels.', 'Oui, passer', function() if try(ac.tryToSkipSession) ~= true then note('Le jeu refuse de passer cette séance.') end end } } end
  L[#L + 1] = { label = 'Quitter', page = 'sur', arg = { 'Quitter et revenir au launcher ?', 'La séance en cours ne sera pas terminée.', 'Oui, quitter', function() say('quitter'); try(ac.shutdownAssettoCorsa) end } }
  for k, r in ipairs(L) do if r.page then r.go = function() V.home = k; open(r.page, r.arg) end end end
  return L
end
function PAGES.reglages()
  local L, n, mod = { BACK }, {}, {}
  for _, x in ipairs(spinners()) do n[x.group] = (n[x.group] or 0) + 1; mod[x.group] = mod[x.group] or x.s.value ~= origin(x) end
  for _, g in ipairs(GROUPS) do if n[g[1]] then L[#L + 1] = { label = g[2], value = (mod[g[1]] and 'Modifié  ' or '') .. '›', enter = true, go = function() open('groupe', g) end } end end
  if editable() then
    L[#L + 1] = { label = 'Charger un réglage enregistré', value = '›', enter = true, go = function() V.files = nil; open('fichiers') end }
    L[#L + 1] = { label = 'Enregistrer ce réglage', go = function()
      local name = 'Reglage ' .. os.date('%d-%m-%Y %Hh%M')
      note(try(ac.saveCurrentSetup, ac.getTrackID() .. '/' .. name .. '.ini') and 'Enregistré : ' .. name or 'Le jeu a refusé d\'enregistrer.')
    end }
    L[#L + 1] = { label = 'Remettre les réglages d\'origine', go = function() V.sp = nil; note(try(ac.resetSetupToDefault) and 'Réglages d\'origine remis.' or 'Le jeu a refusé.') end }
  end
  L[#L + 1] = { label = 'Ouvrir l\'écran complet du jeu', go = advanced }
  return 'RÉGLAGES DE LA VOITURE', L, not editable() and 'Les réglages sont bloqués dans cette séance.' or next(n) == nil and 'Cette voiture n\'a aucun réglage.' or nil
end
function PAGES.groupe()
  local L, all, locked = { BACK }, rows(V.arg[1]), false
  leaf(L, all); undo(L)
  for _, r in ipairs(L) do locked = locked or r.locked end
  return string.upper(V.arg[2]:gsub('é', 'É'):gsub('î', 'Î')), L, locked and 'Certains réglages sont bloqués (parc fermé ou voiture).' or nil
end
function PAGES.pneus(sim)
  local L, car, warn = { BACK }, ac.getCar(0), nil
  local race, per, hint = raceSession(sim), car.fuelPerLap or 0, nil
  for _, g in ipairs({ 'tyres', 'fuel', 'pneus' }) do
    for _, r in ipairs(rows(g)) do
      local x = r.xs and r.xs[1]
      if g == 'tyres' then r.dot = dotOf(x.s.value - x.s.min) end
      L[#L + 1] = r
      if g == 'fuel' then
        if per > 0 then hint = 'Avec ' .. shown(x) .. ' : environ ' .. math.floor(x.s.value / per) .. ' tours.' end
        local want = race and need(sim, race)
        if want then
          local now = kind(sim) == ac.SessionType.Race
          local v = math.min(x.s.max, want)
          if now and x.s.value < want and tonumber(cfg.REFUEL or 0) ~= 1 then warn = 'Il manque ' .. num(want - x.s.value) .. ' L pour finir la course sans ravitailler.' end
          if not r.locked and v ~= x.s.value then L[#L + 1] = { label = 'Mettre l\'essence de la course', value = num(v) .. ' L', why = 'Ce qu\'il faut pour aller au bout, avec une petite marge.', go = function() put(x, v) end } end
        end
      end
    end
  end
  undo(L)
  local ok = Gommes and Gommes.list and try(Gommes.text, 0)
  if ok then hint = (hint and hint .. '  ' or '') .. 'Autorisés ici : ' .. ok .. '.' end
  if #L == 1 then hint = 'Cette voiture ne laisse rien changer ici.' end
  return 'PNEUS ET ESSENCE', L, warn or hint, nil, warn ~= nil
end
local FILES = { last = 'Dernier réglage utilisé', ['f1e ingenieur'] = 'Réglage de l\'ingénieur' }
function PAGES.fichiers()
  if not V.files then
    V.files = {}
    local dir = ac.getFolder(ac.FolderID.UserSetups) .. '/' .. ac.getCarID(0) .. '/'
    for _, d in ipairs({ ac.getTrackID(), 'generic' }) do
      for _, f in ipairs(try(io.scanDir, dir .. d, '*.ini') or {}) do
        local n = f:gsub('%.ini$', '')
        V.files[#V.files + 1] = { FILES[string.lower(n)] or n, d == 'generic' and 'Tous circuits' or 'Ce circuit', dir .. d .. '/' .. f }
      end
    end
  end
  local L, all = { BACK }, {}
  for k, f in ipairs(V.files) do all[k] = { label = f[1], value = f[2], go = function() V.sp = nil; note(try(ac.loadSetup, f[3]) and 'Chargé : ' .. f[1] or 'Le jeu a refusé ce réglage.') end } end
  leaf(L, all)
  return 'CHARGER UN RÉGLAGE', L, #V.files == 0 and 'Aucun réglage enregistré pour cette voiture.' or nil
end
local function classOf(i) return tostring(cfg.CLS or ''):sub(i + 1, i + 1) end
local function ranking(sim)
  local cars = {}
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c and c.isConnected ~= false then cars[#cars + 1] = { i = i, pos = c.racePosition or 99, best = c.bestLapTimeMs or 0 } end end
  table.sort(cars, function(a, b) if a.pos ~= b.pos then return a.pos < b.pos end return a.i < b.i end)
  return cars
end
function PAGES.temps(sim)
  local cars, race = ranking(sim), kind(sim) == ac.SessionType.Race
  local top = cars[1] and cars[1].best or 0
  local list, Q = {}, Qualifs and Qualifs.state or {}
  for k, c in ipairs(cars) do
    local t = race and '' or c.best <= 0 and 'Pas de temps' or k == 1 and Style.chrono(c.best) or top > 0 and (string.format('+%.3f', (c.best - top) / 1000):gsub('%.', ',')) or Style.chrono(c.best)
    local out = Q.on and Q.out and Q.out[c.i]
    list[k] = { n = k, name = tostring(ac.getDriverName(c.i) or ''), value = out and 'Éliminé en Q' .. out or t, me = c.i == 0, color = okH and Hud and Hud.colorOf and try(Hud.colorOf, c.i), cut = Q.on and Q.stage < 3 and k == Q.keep }
  end
  return race and 'GRILLE DE DÉPART' or 'CLASSEMENT', { BACK }, nil, list
end
function PAGES.sur()
  local a = V.arg
  return a[1], { { label = 'Non, revenir', go = back }, { label = a[3], go = function() back(); a[4]() end } }, a[2]
end

-- ---------- informations de la seance : { nom, valeur, ton (vrai : bon, faux : attention) } ----------
local function gap(ms) return (string.format('%+.3f s', ms / 1000):gsub('%.', ',')) end
local function facts(sim)
  local T, ty, s = ac.SessionType, kind(sim)
  local car, L = ac.getCar(0), {}
  local function add(a, b, tone) if b and b ~= '' then L[#L + 1] = { a, tostring(b), tone } end end
  local function n(k) return tonumber(cfg[k] or 0) or 0 end
  local cars = ranking(sim)
  local pos, mates, mine, total = 1, 0, 1, 0
  for k, c in ipairs(cars) do if c.i == 0 then pos = k end end
  for k, c in ipairs(cars) do if classOf(c.i) == classOf(0) then total = total + 1; if k < pos then mine = mine + 1 end end end
  local multi = classOf(0) ~= '' and total < #cars
  local race = raceSession(sim)
  local function weather(name) for _, t in ipairs(forecast()) do add(name, t, false) end end
  if ty == T.Race then
    add('Départ', 'P' .. pos .. ' sur ' .. #cars)
    if multi then add('Dans ta catégorie', 'P' .. mine .. ' sur ' .. total) end
    local laps, about = lapsOf(sim, s)
    add('Distance', laps and not about and laps .. ' tours, ' .. math.floor(laps * (sim.trackLengthM or 0) / 1000 + 0.5) .. ' km' or (s.durationMinutes or 0) > 0 and num(s.durationMinutes) .. ' min' .. (laps and ', environ ' .. laps .. ' tours' or ''))
    local want, refuel = need(sim, s), n('REFUEL') == 1
    if want then add('Essence pour finir', want .. ' L', refuel or (car.fuel or 0) >= want - 0.5) end
    add('Ravitaillement', refuel and 'Autorisé' or cfg.CAT == 'f1' and cfg.MODE ~= 'perso' and 'Interdit' or nil)
    if n('PENALTIES') == 1 and n('SPRINT') ~= 1 and n('TYRERULE') == 1 and n('LAPS') >= 10 then add('Pneus', 'Deux types à utiliser si sec') end
    if (sim.pitWindowEndTime or 0) > 0 then add('Arrêt au stand', 'Obligatoire') end
    weather('Météo prévue')
  elseif ty == T.Practice or ty == T.Qualify then
    local Q = Qualifs and Qualifs.state or {}
    local me, top = cars[pos] and cars[pos].best or 0, cars[1] and cars[1].best or 0
    if Q.on then
      add('Phase', 'Q' .. Q.stage .. ' sur 3')
      if Q.out and Q.out[0] then add('Ta situation', 'Éliminé en Q' .. Q.out[0], false)
      elseif Q.stage < 3 then
        add('Qualifiés', 'Les ' .. Q.keep .. ' premiers')
        local bar = cars[pos <= Q.keep and Q.keep + 1 or Q.keep]
        if me <= 0 then add('Ta situation', 'Il te faut un temps', false)
        elseif pos <= Q.keep then add('Ta situation', bar and bar.best > 0 and 'Qualifié, ' .. gap(me - bar.best) or 'Qualifié', true)
        elseif bar then add('Ta situation', 'Éliminé, ' .. gap(me - bar.best), false) end
      end
    end
    add('Position', me > 0 and 'P' .. pos .. ' sur ' .. #cars or 'Pas encore de temps')
    if multi and me > 0 then add('Dans ta catégorie', 'P' .. mine .. ' sur ' .. total) end
    if me > 0 then add('Ton meilleur tour', Style.chrono(me)) end
    if (car.previousLapTimeMs or 0) > 0 then add('Ton dernier tour', Style.chrono(car.previousLapTimeMs) .. (car.isLastLapValid == false and ' (annulé)' or ''), car.isLastLapValid ~= false and nil) end
    if me > 0 and pos > 1 and top > 0 then add('Écart au premier', gap(me - top)) end
    if top > 0 and pos > 1 then add('Meilleur temps', Style.chrono(top)) end
    add('Tours faits', car.sessionLapCount or car.lapCount or 0)
    local st = ty == T.Practice and okE and Setup.status and try(Setup.status)
    if st then add('Programme', st.done and 'Terminé' or st.pending and 'Nouveau réglage prêt' or ({ 'Tours de référence', 'Tester le réglage', 'Relais de course' })[st.mission] or nil, st.done or nil) end
    if race then
      add('Course ensuite', (race.laps or 0) > 0 and race.laps .. ' tours' or (race.durationMinutes or 0) > 0 and num(race.durationMinutes) .. ' min')
      weather('En course')
    end
  else
    if (car.bestLapTimeMs or 0) > 0 then add('Ton meilleur tour', Style.chrono(car.bestLapTimeMs)) else add('Ton meilleur tour', 'Pas encore de temps') end
    if (car.previousLapTimeMs or 0) > 0 then add('Ton dernier tour', Style.chrono(car.previousLapTimeMs) .. (car.isLastLapValid == false and ' (annulé)' or '')) end
    add('Tours faits', car.sessionLapCount or car.lapCount or 0)
  end
  if race then
    local wear = sim.tyreConsumptionRate
    if wear and wear ~= 1 then add('Usure des pneus', wear <= 0 and 'Coupée' or '×' .. num(wear)) end
    if sim.mechanicalDamageRate then add('Dégâts', sim.mechanicalDamageRate <= 0 and 'Coupés' or num(math.floor(sim.mechanicalDamageRate * 100 + 0.5)) .. ' %') end
    local back_ = n('RETOURS')
    if back_ ~= 0 then add('Retours en arrière', back_ < 0 and 'Sans limite' or back_) end
    if n('FORMATION') == 1 and ty == T.Race then add('Tour de formation', 'Oui') end
    if n('RELAY') > 0 then add('Équipier', cfg.COPILOT) end
  end
  return L
end
-- etat de la voiture, puis ce qui demande ton attention
local function state()
  local car, L = ac.getCar(0), {}
  local index = car.compoundIndex or -1
  local tyre = try(ac.getTyresLongName, 0, -1, false) or try(ac.getTyresName, 0, -1)
  L[1] = { 'Pneus montés', tyre and short(tyre) or '?', nil, dotOf(index) }
  local worst = 0
  for k = 0, 3 do local w = car.wheels and car.wheels[k]; worst = math.max(worst, w and w.tyreWear or 0) end
  L[2] = { 'État des pneus', worst < 0.005 and 'Neufs' or math.floor((1 - worst) * 100 + 0.5) .. ' %', worst > 0.6 and false or nil }
  local per = car.fuelPerLap or 0
  L[3] = { 'Essence', num(math.floor((car.fuel or 0) + 0.5)) .. ' L' .. (per > 0 and ' (' .. math.floor(car.fuel / per) .. ' tours)' or '') }
  local hurt = {}
  local body = 0
  for k = 0, 3 do body = math.max(body, car.damage and car.damage[k] or 0) end
  if body > 1 then hurt[#hurt + 1] = 'carrosserie' end
  if car.engineLifeLeft and car.engineLifeLeft < 700 then hurt[#hurt + 1] = 'moteur' end
  if (car.gearboxDamage or 0) > 0.05 then hurt[#hurt + 1] = 'boîte' end
  for k = 0, 3 do if (car.suspensionDamage and car.suspensionDamage[k] or 0) > 0.02 then hurt[#hurt + 1] = 'suspension' break end end
  if #hurt > 0 then L[#L + 1] = { 'Abîmé', table.concat(hurt, ', '), false } end
  local ok, legal, why = pcall(ac.getCarSetupState)
  if ok and legal == 'illegal' then L[#L + 1] = { 'Réglage refusé', why and tostring(why) or 'À corriger avant de partir', false } end
  if ac.PenaltyType and car.currentPenaltyType == ac.PenaltyType.MandatoryPits then L[#L + 1] = { 'Pénalité', 'Passage au stand', false } end
  return L
end

-- ---------- commandes : croix du volant ou de la manette, stick, palettes, fleches ; tout autre bouton du volant valide ----------
local function held()
  local K, G, A = ui.KeyIndex, ac.GamepadButton, ac.GamepadAxis
  local h = { up = ac.isKeyDown(K.Up), down = ac.isKeyDown(K.Down), left = ac.isKeyDown(K.Left), right = ac.isKeyDown(K.Right), ok = ac.isKeyDown(K.Return) or ac.isKeyDown(32), back = ac.isKeyDown(8), esc = ac.isKeyDown(27) }
  local dev
  for _, v in pairs(h) do if v then dev = 'clavier' end end
  for g = 0, 7 do
    local b = function(x) return ac.isGamepadButtonPressed(g, x) end
    local x, y = A and try(ac.getGamepadAxisValue, g, A.LeftThumbX) or 0, A and try(ac.getGamepadAxisValue, g, A.LeftThumbY) or 0
    local p = { up = b(G.DPadUp), down = b(G.DPadDown), left = b(G.DPadLeft), right = b(G.DPadRight), ok = b(G.A), back = b(G.B), start = G.Start and b(G.Start) }
    if math.abs(y) > 0.6 and math.abs(y) >= math.abs(x) then p[y > 0 and 'up' or 'down'] = true elseif math.abs(x) > 0.6 then p[x > 0 and 'right' or 'left'] = true end
    for k, v in pairs(p) do if v then h[k], dev = true, 'manette' end end
  end
  h.paddle = false
  if try(ac.isControllerGearUpPressed) then h.right, h.paddle, dev = true, true, dev or 'volant' end
  if try(ac.isControllerGearDownPressed) then h.left, h.paddle, dev = true, true, dev or 'volant' end
  for j = 0, ac.getJoystickCount() - 1 do
    for d = 0, (try(ac.getJoystickDpadsCount, j) or 0) - 1 do
      local a = try(ac.getJoystickDpadValue, j, d) or -1
      if a >= 0 and a <= 36000 then
        dev = dev or 'volant'
        if a >= 31500 or a <= 4500 then h.up = true elseif a < 13500 then h.right = true elseif a <= 22500 then h.down = true else h.left = true end
      end
    end
    for b = 0, ac.getJoystickButtonsCount(j) - 1 do
      local id = j * 1000 + b
      if not ac.isJoystickButtonPressed(j, b) then V.stuck[id] = nil
      elseif not V.armed or h.paddle then V.stuck[id] = true -- deja enfonce a l'ouverture (levier en H), ou palette
      elseif not V.stuck[id] and dev ~= 'manette' then h.wheel, dev = true, dev or 'volant' end -- une manette peut aussi etre vue comme un volant : ses boutons sont deja lus
    end
  end
  if dev and V.armed then M.dev = dev end
  return h
end
local function inputs(dt)
  local h, p, out = held(), V.prev, {}
  V.prev = h
  if not V.armed then
    for _, v in pairs(h) do if v then return out end end
    V.armed = true
    return out
  end
  for _, k in ipairs({ 'up', 'down', 'left', 'right' }) do
    if h[k] then
      V.hold[k] = (p[k] and V.hold[k] or 0) + dt
      if not p[k] then out[k] = true
      elseif V.hold[k] > C.delay then V.hold[k] = V.hold[k] - C.rate; V.rep = (V.rep or 0) + 1; out[k], out.fast, out.again = true, V.rep > 12, true end
    end
  end
  if not (h.up or h.down or h.left or h.right) then V.rep = 0 end
  if h.wheel and not p.wheel then V.wait = 0 end
  if V.wait then
    V.wait = V.wait + dt
    if h.paddle then V.wait = nil elseif V.wait >= C.paddle then V.wait, out.ok = nil, true end
  end
  out.ok = out.ok or h.ok and not p.ok
  out.back, out.esc, out.start = h.back and not p.back, h.esc and not p.esc, h.start and not p.start
  if h.up or h.down or h.left or h.right or h.ok or h.wheel or h.start or V.wait then V.padT = V.t end
  return out
end

-- ce que montre le menu a cet instant : lignes du menu principal, puis celles de la page ouverte
local function build(sim)
  V.menu = home(sim)
  if V.page then
    local title, list, hint, extra, warn = PAGES[V.page](sim)
    V.panel = { title = title, rows = list, hint = hint, extra = extra, warn = warn }
  else V.panel = nil end
  V.facts, V.state = facts(sim), state()
  V.rows = V.panel and V.panel.rows or V.menu
  V.sel = math.max(1, math.min(#V.rows, V.sel))
end
local function act(r, dir, fast)
  if not r then return end
  if r.locked then return note('Ce réglage est bloqué (parc fermé ou voiture).') end
  if dir and r.move then r.move(dir, fast) elseif not dir and r.go then r.go() end
end

-- Course precedee d'essais ou de qualifs : la presentation est jouee par le launcher maintenant, avec la vraie grille (app/lib/grilleenjeu.js).
-- Ecran noir pendant ce temps ; si le launcher ne repond pas, ou sur Echap ou Entree, le menu s'ouvre comme d'habitude.
local function ask(body)
  local P = V.pres
  P.busy = true
  local ok = pcall(web.post, 'http://127.0.0.1:' .. math.floor(tonumber(cfg.ENG_PORT) or 8726) .. '/api/presentation/jeu', { ['Content-Type'] = 'application/json' }, JSON.stringify(body), function(err, r)
    P.busy = false
    local okJ, j = pcall(JSON.parse, r and r.body or '')
    if not err and okJ and type(j) == 'table' and j.phase then P.phase, P.seen = j.phase, P.t end
  end)
  if not ok then P.phase = 'fini' end
end
local function presentation(sim, dt)
  if not V.pres then
    if presented or tonumber(cfg.PRESENTATION or 0) ~= 1 or not (web and web.post and JSON) or kind(sim) ~= ac.SessionType.Race then return false end
    if (sim.currentSessionIndex or 0) == 0 then presented = true return false end -- course seule : le launcher l'a jouee avant d'ouvrir le jeu
    V.pres = { t = 0, seen = 0, next = 1, moved = 0 }
  end
  local P = V.pres
  P.t = P.t + dt
  local i = inputs(dt)
  local quit = (i.esc or i.ok or i.start) and 'passee' or P.t > C.show and 'trop longue' or P.t - P.seen > C.call and 'le launcher ne repond pas' or P.phase == 'appel' and P.t > C.call and 'le launcher ne la montre pas'
  if quit then say('presentation : ' .. quit); ask({ abandon = 1 }) end
  if quit or P.phase == 'fini' then presented, V.pres, V.t = true, nil, 0 return true end
  if P.t >= P.next and not P.busy then
    P.next = P.t + 1
    if P.phase then ask({ etat = 1 })
    else
      local order = {}
      for k, c in ipairs((ranking(sim))) do order[k] = c.i end
      local key = table.concat(order, ',')
      if key ~= P.key then P.key, P.moved = key, P.t end
      if P.t - P.moved >= C.settle or P.t > 6 then ask({ ordre = order }) else P.next = P.t end
    end
  end
  return true
end

function M.update(dt, sim)
  if not cfg then return end
  if sim.isVRMode or sim.isOnlineRace then return M.stop() end
  if not sim.isInMainMenu or sim.isLookingAtSessionResults or sim.isReplayActive then
    if V then
      close()
      -- la vue de conduite, rendue une fois le menu parti ; sinon le jeu garde la vue cockpit
      if seat and sim.cameraMode == ac.CameraMode.Cockpit and seat.mode ~= sim.cameraMode then
        if seat.sub then try(ac.setCurrentDrivableCamera, seat.sub) end
        try(ac.setCurrentCamera, seat.mode)
      end
    end
    freed = false
    return driving(sim)
  end
  if freed then return end
  local ok, err = pcall(function()
    if not V then
      V = { t = 0, sel = 1, leaf = 1, mem = {}, camT = 0, camN = 0, stuck = {}, hold = {}, prev = {}, padT = -9, spT = -9, idle = 0 }
      M.on = true
    end
    V.t, V.idle = V.t + dt, 0
    -- la fenetre « Assists » du jeu, posee sur l'onglet Info, passait par-dessus nos premieres lignes : on change d'onglet derriere
    if not V.setup and (V.tab or 0) < 2 and V.t > 0.1 + 0.5 * (V.tab or 0) then V.tab = (V.tab or 0) + 1; try(ac.tryToOpenRaceMenu, 'time') end
    cockpit(sim, dt)
    if V.note then V.noteT = V.noteT - dt; if V.noteT <= 0 then V.note = nil end end
    if presentation(sim, dt) then return end
    if V.start then
      if V.start == 0 or not V.sent then V.sent = try(ac.tryToStart) == true end
      V.start = V.start + dt
      if V.start > C.start then M.release('le jeu ne part pas') end
      return
    end
    build(sim)
    local i = inputs(dt)
    if i.esc or i.back then
      if V.page then back() elseif i.esc then try(ac.tryToOpenRaceMenu, 'info'); return M.release('Echap') end
    elseif i.up or i.down then V.sel = (V.sel - 1 + (i.down and 1 or -1)) % #V.rows + 1
    elseif i.start then go()
    elseif i.left or i.right then
      local r = V.rows[V.sel]
      if r.move or r.locked then act(r, i.right and 1 or -1, i.fast)
      elseif i.again then -- maintenu : ne traverse pas les pages
      elseif i.left and V.page then back()
      elseif i.right and (r.enter or not V.page and r.page and r.page ~= 'sur') then act(r) end
    elseif i.ok then act(V.rows[V.sel]) end
    if V and not V.start then build(sim) end
  end)
  if not ok and not M.err then M.err = true; say('erreur : ' .. tostring(err)) end
  if not ok then M.release('erreur') end
end

-- ---------- affichage ----------
local BRAND = { f1 = 'F1 GRAND PRIX', classic = 'F1 CLASSIQUE', f2 = 'FORMULE 2', f3 = 'FORMULE 3', f4 = 'FORMULE 4', indy = 'INDYCAR', sf = 'SUPER FORMULA', fe = 'FORMULE E', endurance = 'ENDURANCE', gt = 'GRAND TOURISME' }
local TV, a = okS and Style.TV or {}, okS and Style.fade
local function clock(ms) local s = math.max(0, math.floor(ms / 1000)); return s >= 3600 and string.format('%d:%02d:%02d', math.floor(s / 3600), math.floor(s / 60) % 60, s % 60) or string.format('%d:%02d', math.floor(s / 60), s % 60) end
local function heading(sim)
  local T, ty, s = ac.SessionType, kind(sim)
  local name = ty == T.Practice and 'ESSAIS LIBRES' or ty == T.Qualify and 'QUALIFICATIONS' or ty == T.Race and (tonumber(cfg.SPRINT or 0) == 1 and 'COURSE SPRINT' or 'COURSE')
    or (ty == T.Hotlap or ty == T.TimeAttack) and 'CONTRE-LA-MONTRE' or string.upper(tostring(try(ac.getSessionName, sim.currentSessionIndex) or 'SÉANCE'))
  local sub
  if ty == T.Race then
    sub = 'Départ P' .. (ac.getCar(0).racePosition or 1) .. ((s.laps or 0) > 0 and '   ·   ' .. s.laps .. ' tours' or (s.durationMinutes or 0) > 0 and '   ·   ' .. num(s.durationMinutes) .. ' min' or '')
  elseif ty == T.Qualify and Qualifs and Qualifs.state and Qualifs.state.on and Qualifs.state.left then sub = 'Q' .. Qualifs.state.stage .. '   ·   ' .. (Qualifs.state.flag and 'Terminée' or 'Temps restant   ' .. clock(Qualifs.state.left * 1000))
  elseif (sim.sessionTimeLeft or 0) > 0 and (ty == T.Practice or ty == T.Qualify) then sub = 'Temps restant   ' .. clock(sim.sessionTimeLeft) end
  return name, sub
end
-- texte raccourci s'il depasse, sans couper une lettre accentuee
local function fit(t, size, w, kind)
  if Style.measure(t, size, kind) <= w then return t end
  while #t > 1 and Style.measure(t .. '…', size, kind) > w do t = t:gsub('[%z\1-\127\194-\244][\128-\191]*$', '') end
  return t .. '…'
end
-- texte coupe en lignes, entre les mots ; la derniere est raccourcie s'il en faudrait plus de max
local function wrap(t, size, w, kind, max)
  local out, line = {}, ''
  for word in tostring(t):gmatch('%S+') do
    local try_ = line == '' and word or line .. ' ' .. word
    if line == '' or #out + 1 >= max or Style.measure(try_, size, kind) <= w then line = try_ else out[#out + 1], line = line, word end
  end
  out[#out + 1] = fit(line, size, w, kind)
  return out
end
local HELP = {
  volant = { 'Croix : choisir     Bouton : valider     Échap : menu du jeu', 'Croix ou palettes : changer     Bouton : valider     Gauche sur « Retour » : revenir' },
  manette = { 'Croix ou stick : choisir     A : valider     Start : partir', 'Croix ou stick : choisir et changer     A : valider     B : retour' },
  clavier = { 'Flèches : choisir     Entrée : valider     Échap : menu du jeu', 'Flèches : choisir et changer     Entrée : valider     Échap : retour' },
  souris = { 'Clic : valider     Échap : menu du jeu', 'Flèches, barre ou molette : changer     Clic droit : retour' },
}

local TONE = { [true] = rgbm(0.36, 0.86, 0.5, 1), [false] = rgbm(1, 0.8, 0.2, 1) }
local function draw()
  local sim, e = ac.getSim(), ui.windowSize()
  local u, W, C_ = math.min(e.y / 1080, e.x / 1600), e.x, Style.C
  local Z = {}
  local function text(t, s, x, y, c, k) Style.text(t, s * u, vec2(x, y), c, k) end
  local function right(t, s, x, y, c, k) text(t, s, x - Style.measure(t, s * u, k), y, c, k) end
  local function box(x, y, w, h, c, r) ui.drawRectFilled(vec2(x, y), vec2(x + w, y + h), c, r) end
  local function dot(x, y, d, c) box(x, y, d, d, c, d / 2) end
  local night = function(k) return a(TV.NIGHT, k) end
  if V.pres then
    box(0, 0, W, e.y, rgbm(0, 0, 0, 1))
    local t = V.pres.phase == 'joue' and 'La présentation de la course est à l\'écran' or 'La présentation commence…'
    text(t, 26, (W - Style.measure(t, 26 * u, 'med')) / 2, e.y / 2 - 16 * u, TV.DIM, 'med')
    return
  end
  if V.start then box(0, 0, W, e.y, rgbm(0, 0, 0, math.min(1, V.start / 0.4))) return end
  -- lignes « nom ..... valeur » ; renvoie le bas
  local function lines(list, x, y, w, step)
    for _, l in ipairs(list) do
      local c = l[3] ~= nil and TONE[l[3]] or C_.WHITE
      local lw = Style.measure(l[1], 18 * u, 'med')
      local v = fit(l[2], 19 * u, w - lw - 40 * u, 'bold')
      text(l[1], 18, x, y + 1 * u, TV.DIM, 'med'); right(v, 19, x + w, y, c, 'bold')
      if l[4] then dot(x + w - Style.measure(v, 19 * u, 'bold') - 22 * u, y + 5 * u, 13 * u, l[4]) end
      y = y + step
    end
    return y
  end

  local x, w, top = 72 * u, 470 * u, 70 * u
  ui.drawRectFilledMultiColor(vec2(0, 0), vec2(x + w + 260 * u, e.y), night(0.94), night(0), night(0), night(0.94))
  -- bandeau du bas : commandes a gauche, conditions a droite
  local by = e.y - 62 * u
  box(0, by, W, 62 * u, night(0.9))

  -- titre
  local name, sub = heading(sim)
  box(x, top, 8 * u, 92 * u, TV.RED)
  text(BRAND[string.lower(tostring(cfg.CAT or ''))] or 'COURSE PERSO', 20, x + 26 * u, top - 4 * u, TV.DIM, 'bold')
  local big = math.min(44, 44 * (w - 26 * u) / Style.measure(name, 44 * u, 'bold'))
  text(name, big, x + 26 * u, top + 16 * u + (44 - big) * 0.6 * u, C_.WHITE, 'bold')
  text(fit(tostring(try(ac.getTrackName) or ''), 22 * u, w - 26 * u, 'med'), 22, x + 26 * u, top + 70 * u, C_.WHITE, 'med')
  if sub then text(sub, 22, x, top + 122 * u, C_.WHITE, 'bold') end

  -- menu principal
  local y = top + 172 * u
  for k, r in ipairs(V.menu or {}) do
    local h = (r.main and 80 or 56) * u
    local on = not V.page and V.sel == k
    local opened = V.page and V.home == k
    if r.main then box(x, y, w, h, on and TV.ME or a(TV.RED, V.page and 0.55 or 1), 4 * u)
    else box(x, y, w, h, on and TV.ME or opened and a(TV.CARD, 1) or a(TV.CARD, V.page and 0.5 or 0.8), 4 * u) end
    if on or opened then box(x, y, 7 * u, h, TV.RED) end
    local s = r.main and 32 or 25
    text(r.label, s, x + 28 * u, y + h / 2 - s * 0.62 * u, on and TV.INK or a(C_.WHITE, V.page and not opened and 0.6 or 1), (r.main or on) and 'bold' or 'med')
    if not r.main and r.page ~= 'sur' then right('›', 28, x + w - 20 * u, y + h / 2 - 19 * u, on and TV.INK or a(TV.DIM, 0.8), 'med') end
    Z[#Z + 1] = { x, y, x + w, y + h, menu = k }
    y = y + h + 8 * u
  end
  -- etat de la voiture, sous le menu
  local st = V.state or {}
  local fitN = math.max(1, math.min(#st, math.floor((by - y - 34 * u) / (30 * u))))
  box(x, y + 4 * u, w, fitN * 30 * u + 18 * u, a(TV.CARD, 0.85), 4 * u)
  local shownState = {}
  for k = 1, fitN do shownState[k] = st[k] end
  if #st > fitN then for k = fitN + 1, #st do shownState[k - (#st - fitN)] = st[k] end end -- ce qui demande ton attention passe avant
  lines(shownState, x + 28 * u, y + 14 * u, w - 48 * u, 30 * u)

  -- page ouverte
  local P = V.panel
  local px, py, pw = x + w + 28 * u, top, math.min(720 * u, W - x - w - 28 * u - 60 * u)
  -- la seance, a droite, tant qu'une page ne prend pas la place
  local fw, F = 440 * u, V.facts or {}
  local fx = W - 72 * u - fw
  if #F > 0 and (not P or fx >= px + pw + 28 * u) then
    box(fx, top, fw, 70 * u + #F * 34 * u, night(0.86), 6 * u)
    box(fx, top, fw, 5 * u, TV.RED)
    text(kind(sim) == ac.SessionType.Race and 'LA COURSE' or 'TA SÉANCE', 20, fx + 22 * u, top + 20 * u, TV.DIM, 'bold')
    lines(F, fx + 22 * u, top + 56 * u, fw - 44 * u, 34 * u)
  end
  if P then
    local sel = P.rows[V.sel] or {}
    local tall = false
    for _, r in ipairs(P.rows) do tall = tall or r.why ~= nil end
    local foot = tall and 112 * u or (P.hint or V.note) and 60 * u or 0
    local free = by - 20 * u - py - 74 * u - foot - 16 * u
    local rh, sp = 50 * u, 4 * u
    if not P.extra and #P.rows * (rh + sp) > free then rh = free / #P.rows - sp end -- plus serre plutot que de defiler
    local cols = P.extra and #P.extra > 24 and 2 or 1
    local per = P.extra and math.ceil(#P.extra / cols) or 0
    local eh = P.extra and math.min(34 * u, (free - rh - sp - 8 * u) / math.max(1, per)) or 0
    local ph = 74 * u + #P.rows * (rh + sp) + (P.extra and per * eh + 8 * u or 0) + foot + 16 * u
    box(px, py, pw, ph, night(0.93), 6 * u)
    box(px, py, pw, 5 * u, TV.RED)
    text(fit(P.title, 28 * u, pw - 48 * u, 'bold'), 28, px + 24 * u, py + 22 * u, C_.WHITE, 'bold')
    local ry, x1, x2 = py + 74 * u, px + 14 * u, px + pw - 14 * u
    local s = math.min(22, rh / u * 0.5)
    for k, r in ipairs(P.rows) do
      local on = V.sel == k
      local ink, faint, vw = on and TV.INK or C_.WHITE, r.locked and 0.45 or 1, 0
      box(x1, ry, x2 - x1, rh, on and TV.ME or a(TV.CARD, 0.95), 4 * u)
      if on then box(x1, ry, 6 * u, rh, TV.RED) end
      Z[#Z + 1] = { x1, ry, x2, ry + rh, row = k }
      local ty = ry + rh / 2 - s * 0.62 * u
      if r.move then
        vw = 300 * u
        local cx = x2 - vw / 2 - 10 * u
        local bar = r.at and r.set
        local v = fit(r.value, s * u, vw - 96 * u - (r.dot and 22 * u or 0), 'bold')
        local tw = Style.measure(v, s * u, 'bold')
        text(v, s, cx - tw / 2, ty - (bar and 3 * u or 0), a(ink, faint), 'bold')
        if r.dot then dot(cx - tw / 2 - 24 * u, ry + rh / 2 - 7 * u, 14 * u, r.dot); if on then dot(cx - tw / 2 - 22 * u, ry + rh / 2 - 5 * u, 10 * u, r.dot) end end
        if bar then
          box(cx - 90 * u, ry + rh - 8 * u, 180 * u, 3 * u, a(ink, 0.2))
          box(cx - 90 * u, ry + rh - 8 * u, 180 * u * math.max(0, math.min(1, r.at)), 3 * u, a(TV.RED, faint))
          if not r.locked then Z[#Z + 1] = { cx - 96 * u, ry + rh - 15 * u, cx + 96 * u, ry + rh, row = k, bar = { cx - 90 * u, 180 * u } } end
        end
        if not r.locked then
          text('‹', 32, x2 - vw + 6 * u, ry + rh / 2 - 22 * u, ink, 'bold'); right('›', 32, x2 - 26 * u, ry + rh / 2 - 22 * u, ink, 'bold')
          Z[#Z + 1] = { x2 - vw - 10 * u, ry, x2 - vw + 50 * u, ry + rh, row = k, dir = -1 }
          Z[#Z + 1] = { x2 - 70 * u, ry, x2, ry + rh, row = k, dir = 1 }
        end
      elseif r.value then
        local v = fit(r.value, 20 * u, 260 * u, 'med')
        right(v, 20, x2 - 20 * u, ry + rh / 2 - 12.4 * u, on and TV.INK or TV.DIM, 'med'); vw = Style.measure(v, 20 * u, 'med') + 20 * u
      end
      if r.changed then dot(x1 + 14 * u, ry + rh / 2 - 4 * u, 8 * u, TV.RED) end -- change depuis ton arrivee
      text(fit(r.label, s * u, x2 - x1 - vw - 54 * u, on and 'bold' or 'med'), s, x1 + 30 * u, ty, a(ink, faint), on and 'bold' or 'med')
      ry = ry + rh + sp
    end
    if P.extra then
      ry = ry + 6 * u
      local cw = (x2 - x1 - (cols - 1) * 10 * u) / cols
      local z = math.min(20, eh / u * 0.6)
      for k, r in ipairs(P.extra) do
        local c = math.floor((k - 1) / per)
        local lx, ly = x1 + c * (cw + 10 * u), ry + (k - 1 - c * per) * eh
        box(lx, ly, cw, eh - 3 * u, r.me and TV.ME or a(TV.CARD, 0.95), 3 * u)
        box(lx, ly, 5 * u, eh - 3 * u, r.color or TV.DIM)
        local ink, ty = r.me and TV.INK or C_.WHITE, ly + (eh - 3 * u) / 2 - z * 0.62 * u
        local vw = Style.measure(r.value, z * u, 'bold')
        right(tostring(r.n), z, lx + 46 * u, ty, ink, 'bold')
        text(fit(r.name, z * u, cw - vw - 100 * u, r.me and 'bold' or 'med'), z, lx + 62 * u, ty, ink, r.me and 'bold' or 'med')
        right(r.value, z, lx + cw - 16 * u, ty, ink, 'bold')
        if r.cut then box(lx, ly + eh - 3 * u, cw, 3 * u, TV.RED) end -- au-dessous : elimine a la fin de la phase
      end
      ry = ry + per * eh
    end
    -- bas de page : a quoi sert la ligne choisie, sa valeur de depart, puis la consigne de la page
    local fy, tx, tw = ry + 12 * u, px + 24 * u, pw - 48 * u
    if tall and sel.why then
      local why = wrap(sel.why, 18 * u, tw, 'med', 2)
      for _, l in ipairs(why) do text(l, 18, tx, fy, C_.WHITE, 'med'); fy = fy + 26 * u end
    end
    local h = V.note or P.warn and P.hint or sel.changed and 'Au départ : ' .. sel.changed .. (P.hint and '.  ' .. P.hint or '') or P.hint
    if h then
      for _, l in ipairs(wrap(h, 18 * u, tw, 'med', tall and not sel.why and 3 or tall and 1 or 2)) do text(l, 18, tx, fy, (V.note or P.warn and h == P.hint) and C_.YELLOW or TV.DIM, 'med'); fy = fy + 24 * u end
    end
  elseif V.note then
    local t = fit(V.note, 20 * u, 640 * u, 'med')
    box(px, by - 62 * u, Style.measure(t, 20 * u, 'med') + 48 * u, 46 * u, night(0.93), 4 * u)
    text(t, 20, px + 24 * u, by - 51 * u, C_.YELLOW, 'med')
  end

  -- bandeau du bas : l'aide suit ce que tu as en main
  text(HELP[M.dev or 'volant'][V.page and 2 or 1], 18, x, by + 20 * u, TV.DIM, 'med')
  local cx = W - 72 * u
  local limit = x + Style.measure(HELP[M.dev or 'volant'][V.page and 2 or 1], 18 * u, 'med') + 30 * u
  local wet = (sim.rainIntensity or 0) > 0.01 and 'Pluie' or (sim.rainWetness or 0) > 0.05 and 'Mouillée' or 'Sèche'
  local B = { { 'Piste', wet }, { 'Adhérence', math.floor((sim.roadGrip or 1) * 100 + 0.5) .. ' %' }, { 'Sol', math.floor((sim.roadTemperature or 0) + 0.5) .. ' °C' }, { 'Air', math.floor((sim.ambientTemperature or 0) + 0.5) .. ' °C' } }
  if sim.windSpeedKmh then B[#B + 1] = { 'Vent', math.floor(sim.windSpeedKmh + 0.5) .. ' km/h' } end
  if sim.timeHours then B[#B + 1] = { 'Heure', string.format('%d h %02d', sim.timeHours, sim.timeMinutes or 0) } end
  for _, c in ipairs(B) do
    local cw = Style.measure(c[2], 20 * u, 'bold') + 8 * u + Style.measure(c[1], 18 * u, 'med')
    if cx - cw < limit then break end
    right(c[2], 20, cx, by + 18 * u, C_.WHITE, 'bold'); text(c[1], 18, cx - cw, by + 20 * u, TV.DIM, 'med'); cx = cx - cw - 30 * u
  end
  if V.t < C.fade * 2 then box(0, 0, W, e.y, rgbm(0, 0, 0, V.t < C.fade and 1 or 2 - V.t / C.fade)) end
  return Z
end

-- souris. CSP deplace aussi le curseur et clique avec la croix et les boutons du volant : on l'ignore juste apres un appui, deja compte
local function mouse(Z)
  try(ui.captureMouse, true)
  if V.t - V.padT < 0.35 or not V.armed then V.drag = nil return end
  local m, d = ui.mouseLocalPos(), ui.mouseDelta()
  local click, down, wheel, moved = ui.mouseClicked(), try(ui.mouseDown), ui.mouseWheel(), d.x ~= 0 or d.y ~= 0
  if moved or click then M.dev = 'souris' end
  if V.page and ui.MouseButton and ui.mouseClicked(ui.MouseButton.Right) then return back() end
  if not down then V.drag = nil end
  if V.drag then -- la barre suit la souris tant que le bouton est tenu
    local r = V.rows[V.drag.row]
    if r and r.set and not r.locked then r.set(math.max(0, math.min(1, (m.x - V.drag.bar[1]) / V.drag.bar[2]))) end
    return
  end
  local z
  for _, r in ipairs(Z) do if m.x >= r[1] and m.x < r[3] and m.y >= r[2] and m.y < r[4] then z = r end end -- les zones les plus precises viennent en dernier
  if not z then return end
  if z.row and (click or moved) then V.sel = z.row end
  if z.menu and not V.page and (click or moved) then V.sel = z.menu end
  local r = z.row and V.rows[z.row]
  if wheel ~= 0 and r and r.move then V.sel = z.row; return act(r, wheel > 0 and 1 or -1) end
  -- fleche tenue : la valeur defile
  if z.dir and down and not click and V.press then
    V.press = V.press + (V.t - V.pressT); V.pressT = V.t
    if V.press > C.delay then V.press = V.press - C.rate; V.presses = V.presses + 1; act(r, z.dir, V.presses > 12) end
    return
  end
  V.press = nil
  if not click then return end
  if z.menu then
    if V.page then V.page = nil; V.sel = z.menu end
    act(V.menu[z.menu])
  elseif z.bar then
    V.drag = z
    if r.set then r.set(math.max(0, math.min(1, (m.x - z.bar[1]) / z.bar[2]))) end
  elseif z.dir then V.press, V.pressT, V.presses = 0, V.t, 0; act(r, z.dir)
  else act(r) end
end

pcall(function()
  ui.onExclusiveHUD(function(mode)
    if mode ~= 'menu' or not V or not (V.menu or V.start or V.pres) then return end
    V.idle = V.idle + 1
    if V.idle > 120 then return M.release('l\'appli ne repond plus') end
    local ok, err = pcall(function() local Z = draw(); if Z then mouse(Z) end end)
    if ok then return true end
    if not M.err then M.err = true; say('affichage : ' .. tostring(err)) end
    M.release('erreur d\'affichage')
  end, true)
end)
pcall(ac.onRelease, close)
return M
