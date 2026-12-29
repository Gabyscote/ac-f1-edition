-- Strategie IA : les IA choisissent leurs pneus et le meilleur moment pour s'arreter
-- Gabyscote & Claude, 2026
-- Fonctionne avec Nuzzis Pit App (qui fait rouler les IA jusqu'a leur stand).

local Brain = require('brain')
local Stab = require('stability')
local Radio = require('radio')
local Team = require('team')
local Hud = require('hud')
local okSetup, Setup = pcall(require, 'setup')
SetupOn = okSetup and type(Setup) == 'table'
local setupErrLogged = false
local okOb, Objs = pcall(require, 'objectifs')
ObjOn = okOb and type(Objs) == 'table'
local okPf, ParcF = pcall(require, 'parcferme')
ParcOn = okPf and type(ParcF) == 'table'
local okPc, PitClock = pcall(require, 'pitclock')
PitOn = okPc and type(PitClock) == 'table'
local okMic, Mic = pcall(require, 'mic')
MicOn = okMic and type(Mic) == 'table'
local okRem, Remote = pcall(require, 'remote')
RemoteOn = okRem and type(Remote) == 'table'
local okErs, Ers = pcall(require, 'ers')
ErsOn = okErs and type(Ers) == 'table'
local ersErrLogged = false
-- drapeaux jaunes et VSC (globale : script.update est pres de la limite de 60 variables externes de LuaJIT)
Direction = require('direction')
Combat = require('combat')   -- pilotage des IA : place laissee, depassements, defense (globale : meme raison)
Trace = require('trace') -- trace des tours, pour « Où je perds du temps » dans le launcher (globale : meme raison)
Depart = require('depart')   -- depart lance (globale : meme raison)
Relais = require('relais')   -- changement de pilote a l'arret
Qualifs = require('qualifs') -- Q1, Q2, Q3 dans une seule seance (globale : meme raison)
Gommes = require('gommes')   -- pneus autorises au Grand Prix (globale : meme raison)
Moments = require('moments') -- depassements et accrochages a revoir dans le replay (globale : meme raison)
Moments.place = Direction.placeOf
Resume = require('resume')   -- resume TV dans le replay (globale : meme raison)
Arrivee = require('arrivee') -- cinematique de fin de course (globale : meme raison)
Pepins = require('pepins')   -- probleme a gerer pendant la course (globale : meme raison)
Purge = require('purge')     -- penalites de temps faites a l'arret (globale : meme raison)
Passage = require('passage') -- drive-through (globale : meme raison)
Stands = require('stands')   -- ecrou coince ou arret parfait (globale : meme raison)
Tour = require('tour')       -- retire le tour de formation des compteurs du jeu (globale : meme raison)
Formation = require('formation') -- tour de formation (globale : meme raison)
Bilan = require('bilan')     -- temps, vitesses, arrets et ordre d'arrivee (globale : meme raison)
Terminer = require('terminer') -- bouton pour finir la course, cinematique, voiture garee (globale : meme raison)
Tableau = require('tableau') -- panneau du tour de cooldown (globale : meme raison)
Retour = require('retour')   -- retour en arriere en course (globale : meme raison)
Degats = require('degats')   -- crevaisons et roues arrachees (globale : meme raison)
Fin = require('fin')         -- nos scenes a la place du menu de fin du jeu (globale : meme raison)
Final = require('final')     -- classement final puis retour au launcher (globale : meme raison)
Place = require('place')     -- panneaux a deplacer et a verrouiller (globale : meme raison)
Garage = require('garage')   -- menu d'avant la piste, assis dans la voiture (globale : meme raison)

local VERSION = '1.7'
local APP_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Gaby_Strategie_IA'
local DATA_DIR = APP_DIR .. '/data'
Combat.dossier = DATA_DIR .. '/ia' -- contacts de chaque course, lus par la page « Pilotage des IA » du launcher
local NUZZI_FIA_DIR = ac.getFolder(ac.FolderID.ACAppsLua) .. '/Nuzzis_FIA_App'

local settings = ac.storage({
  auto = true,              -- mode auto (sinon : strategie manuelle de Nuzzis Pit App)
  stability = true,         -- IA plus stables (anti tete-a-queue)
  assist = 1,               -- anti-glisse : 0 coupe, 1 normal, 2 fort
  pitLoss = 22,             -- temps perdu pour un arret (s), si rien n'a ete appris
  learnPitLoss = true,      -- apprendre la perte au stand en course
  wearLimit = 0.70,         -- usure max avant arret (echelle 0-1)
  variety = 8,              -- ecart max (s) avec la meilleure strategie
  twoCompoundRule = true,   -- regle F1 : 2 gommes seches differentes
  scStops = true,           -- s'arreter sous safety car / VSC
  scWindow = 8,             -- ... si l'arret prevu est dans moins de X tours
  maxStops = 3,
  fuelSecPerLiter = 0.025,  -- effet du poids de l'essence sur le temps au tour
}, 'gabyStratCfg.')

-- signale a Nuzzis Pit App que c'est cette appli qui choisit pneus et arrets des IA
ac.store('gabyStrat.present', settings.auto and 1 or 0)

-- Reglages envoyes par le launcher AC F1 Edition (fichier f1e_ia.ini dans le dossier de l'app)
local launcherCfg = nil
-- reglages lus par l'enregistreur de course et les penalites : comme launcherCfg, mais remplis aussi en course perso (DC_ONLY)
local raceCfg = nil
-- le fichier reste sur le disque apres une partie du launcher : on ne l'applique que si la session en jeu est bien celle
-- qu'il decrit (meme circuit, meme voiture, ecrit il y a moins de 12 h, pas une course en ligne). Sinon (partie entre potes,
-- course lancee depuis Content Manager...), aucune regle ni fenetre de carriere.
local function cfgMatchesSession(cfg)
  if not cfg.TRACK or tostring(cfg.TRACK) == '' then return false end
  local sim = ac.getSim()
  if sim.isOnlineRace and tonumber(cfg.ONLINE or 0) ~= 1 then return false end
  local okT, tid = pcall(ac.getTrackID)
  if okT and tid and tostring(cfg.TRACK):lower() ~= tostring(tid):lower() then return false end
  local okC, cid = pcall(ac.getCarID, 0)
  if okC and cid and cfg.CAR and tostring(cfg.CAR) ~= '' and tostring(cfg.CAR):lower() ~= tostring(cid):lower() then return false end
  local stamp = tonumber(cfg.STAMP)
  local okN, now = pcall(os.time)
  if stamp and okN and type(now) == 'number' and math.abs(now - stamp) > 12 * 3600 then return false end
  return true
end
-- Mode photo : dans le menu du jeu, CSP n'appelle pas encore le script du mode (IMMEDIATE_START n'a pas suffi en vrai).
-- L'appli prend donc la piste a sa place, une seule fois.
local photo = nil
local function modePhoto(dt, sim)
  if photo == nil then
    photo = false
    local f = io.open(APP_DIR .. '/f1e_partie.ini', 'r')
    if not f then return end
    local c = {}
    for line in f:lines() do
      local k, v = line:match('^%s*([%w_]+)%s*=%s*(.-)%s*$')
      if k then c[k] = v end
    end
    f:close()
    if c.MODE == 'photo' and cfgMatchesSession(c) then photo = 0 end
  end
  if not photo then return end
  if not sim.isInMainMenu then photo = false; return end
  photo = photo + dt
  if photo >= 1 then photo = 0; pcall(ac.tryToStart, true) end
end
local function noLauncherSession()
  Team.setMate(-1); Team.status = 0
  if ParcOn then ParcF.enabled = false end
  if ObjOn then Objs.launcher = false; Objs.career = false end
end
local function readLauncherConfig()
  launcherCfg = nil
  raceCfg = nil
  Trace.configure(nil)
  Combat.configure(nil)
  Moments.configure(nil)
  Qualifs.configure(nil)
  Depart.configure(nil)
  Relais.configure(nil)
  Gommes.configure(nil)
  Arrivee.configure(nil)
  Pepins.configure(nil)
  Stands.configure(nil)
  Formation.configure(nil)
  Terminer.configure(nil); Bilan.configure(nil); Tableau.configure(nil); Retour.configure(nil); Degats.configure(nil); Fin.configure(nil); Final.configure(nil); Garage.configure(nil)
  local f = io.open(APP_DIR .. '/f1e_ia.ini', 'r')
  if not f then noLauncherSession(); Direction.configure(nil); return end
  local cfg = {}
  for line in f:lines() do
    local k, v = line:match('^%s*([%w_]+)%s*=%s*([^;]-)%s*$')
    if k then cfg[k:upper()] = tonumber(v) or v end
  end
  f:close()
  if not cfgMatchesSession(cfg) then ac.log('[Strategie IA] f1e_ia.ini ignoré : pas la partie lancée par le launcher'); noLauncherSession(); Direction.configure(nil); return end
  Trace.configure(cfg)
  Garage.configure(cfg)
  if tonumber(cfg.TRACE_ONLY or 0) == 1 then noLauncherSession(); Direction.configure(nil); return end -- contre-la-montre : l'appli note les tours et rien d'autre
  Direction.configure(cfg)
  Combat.configure(cfg)
  Moments.configure(cfg)
  Qualifs.configure(cfg)
  Depart.configure(cfg)
  Relais.configure(cfg)
  Gommes.configure(cfg)
  Arrivee.configure(cfg)
  Pepins.configure(cfg)
  Stands.configure(cfg)
  Formation.configure(cfg)
  Terminer.configure(cfg); Bilan.configure(cfg); Tableau.configure(cfg); Retour.configure(cfg); Degats.configure(cfg); Fin.configure(cfg); Final.configure(cfg)
  -- course perso : seulement la direction de course (drapeaux, VSC), les penalites et la radio de l'ingenieur, le reste de l'appli reste en veille
  Radio.cfg = cfg   -- categorie, classes, ravitaillement, regles : l'ingenieur adapte ses phrases
  if cfg.RADIO then Radio.level = math.max(0, math.min(2, math.floor(cfg.RADIO))) end
  if cfg.VOICE then Radio.voice = cfg.VOICE ~= 0 end
  if cfg.VOICE_VOL then Radio.volume = math.max(0, math.min(1, cfg.VOICE_VOL / 100)) end
  if cfg.CALM_AGGRESSION then Stab.config.calmAggression = math.max(0.05, math.min(1, cfg.CALM_AGGRESSION)) end
  raceCfg = cfg
  if tonumber(cfg.DC_ONLY or 0) == 1 then noLauncherSession(); pcall(ac.store, 'gabyStrat.drsLap', cfg.DRSLAP or 0); return end
  launcherCfg = cfg
  -- fenetre Objectifs : programme des essais pour toute partie du launcher, objectifs du week-end seulement en carriere
  if ObjOn then Objs.launcher = true; Objs.career = tonumber(cfg.CAREER or 0) == 1; Objs.cat = tostring(cfg.CAT or '') end
  if MicOn then Mic.cfg = cfg end
  -- lance par AC F1 Edition : tout est automatique, reglages par defaut, rien a toucher
  settings.auto = true
  settings.pitLoss = 22; settings.learnPitLoss = true; settings.wearLimit = 0.70; settings.variety = 8
  -- sprint : pas d'obligation d'utiliser deux gommes (regle F1) ; Grand Prix : deux gommes seches differentes
  settings.twoCompoundRule = not (cfg.SPRINT and tonumber(cfg.SPRINT) == 1) and tonumber(cfg.TYRERULE or 1) ~= 0 and (tonumber(cfg.LAPS) or 99) >= 10; settings.scStops = true; settings.scWindow = 8; settings.maxStops = 3
  ac.store('gabyStrat.present', 1)
  if cfg.ASSIST then settings.assist = math.max(0, math.min(2, math.floor(cfg.ASSIST))) end
  if cfg.STABILITY then settings.stability = cfg.STABILITY ~= 0 end
  -- coequipier (lance par le launcher)
  if RemoteOn then pcall(Remote.configure, cfg) end
  Team.radio = Radio
  Team.setMate(cfg.MATE and math.floor(cfg.MATE) or -1)
  Team.status = cfg.STATUS and math.floor(cfg.STATUS) or 0
  pcall(ac.store, 'gabyStrat.drsLap', cfg.DRSLAP or 0)
  -- programme d'essais libres de l'ingenieur (reglages automatiques)
  if SetupOn then
    Setup.enabled = cfg.SETUP == nil or cfg.SETUP ~= 0
    Setup.downforce = (cfg.DOWNFORCE == 'low' or cfg.DOWNFORCE == 'high') and cfg.DOWNFORCE or 'med'
    -- le Grand Prix de ce week-end (meme quand les essais sont lances sans la course)
    Setup.raceLaps = (tonumber(cfg.GPLAPS) or 0) > 0 and tonumber(cfg.GPLAPS) or (tonumber(cfg.LAPS) or 0)
    Setup.noMandatory = Setup.raceLaps > 0 and Setup.raceLaps < 10
    Setup.radio = Radio
  end
  if ParcOn then
    ParcF.enabled = cfg.PARCFERME ~= nil and cfg.PARCFERME ~= 0
    ParcF.key = type(cfg.TRACKKEY) == 'string' and cfg.TRACKKEY or tostring(cfg.TRACKKEY or '')
    ParcF.radio = Radio
  end
  pcall(ac.store, 'gabyStrat.pen', '')
  pcall(ac.store, 'gabyStrat.fin', '')
end

local MIN_STINT = 4
local ORANGE = rgbm(1, 0.6, 0.1, 1)
local CYAN = rgbm(0.3, 0.85, 1, 1)

-- Etat
local data = nil              -- ce qui a ete appris sur ce circuit
local dataPath = nil
local dirty = false
local saveTimer = 0
local carState = {}           -- suivi tour par tour de chaque voiture
local plans = {}              -- strategie de chaque IA (index voiture -> plan)
local planInfo = { computed = false }
local startTyresApplied = false
local sessionIdx = -1
local scActive = false
local scCarCached = -1
local scTimer = 0
local events = {}             -- derniers changements de strategie (affiches dans la fenetre)

local function log(msg) ac.log('[Strategie IA] ' .. msg) end

local function pushEvent(msg)
  table.insert(events, 1, msg)
  if #events > 8 then events[#events] = nil end
  log(msg)
end

-- ---------- Donnees apprises ----------

local function trackKey()
  local layout = ac.getTrackLayout() or ''
  local key = ac.getTrackID() .. ((layout ~= '') and ('__' .. layout) or '')
  return (string.gsub(key, '[^%w_%-]', '_'))
end

local function loadData()
  io.createDir(DATA_DIR)
  dataPath = DATA_DIR .. '/' .. trackKey() .. '.json'
  local raw = io.load(dataPath, nil)
  local t = nil
  if raw and raw ~= '' then
    local ok, parsed = pcall(JSON.parse, raw)
    if ok and type(parsed) == 'table' then t = parsed end
  end
  data = t or {}
  data.cars = data.cars or {}
  data.pitLoss = data.pitLoss or { n = 0, sum = 0 }
end

local function saveData()
  if data and dataPath then
    io.save(dataPath, JSON.stringify(data))
    dirty = false
  end
end

local function compStats(carID, compound)
  local c = data.cars[carID]
  if not c then c = { compounds = {} }; data.cars[carID] = c end
  c.compounds = c.compounds or {}
  local key = tostring(compound)
  local s = c.compounds[key]
  if not s then
    s = { n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, wn = 0, wsum = 0 }
    c.compounds[key] = s
  end
  return s
end

local function currentPitLoss()
  if settings.learnPitLoss and data and data.pitLoss.n >= 2 then
    return data.pitLoss.sum / data.pitLoss.n
  end
  return settings.pitLoss
end

local function brainSettings()
  return {
    pitLoss = currentPitLoss(),
    wearLimit = settings.wearLimit,
    variety = settings.variety,
    twoCompoundRule = settings.twoCompoundRule,
    minStint = MIN_STINT,
    maxStops = math.floor(settings.maxStops + 0.5),
    scStops = settings.scStops,
    scWindow = math.floor(settings.scWindow + 0.5),
    -- distance d'un vrai GP (305 km) et usure des pneus choisie dans le launcher
    fullLaps = (function() local L = ac.getSim().trackLengthM or 0; return L > 500 and math.ceil(305000 / L) or nil end)(),
    wearRate = launcherCfg and tonumber(launcherCfg.WEAR) or 1,
    learnedWearRate = launcherCfg and tonumber(launcherCfg.WEAR) or 1,
  }
end

-- ---------- Infos de session ----------

local function currentSession()
  local sim = ac.getSim()
  return ac.getSession(sim.currentSessionIndex)
end

local function isRaceSession()
  local s = currentSession()
  return s ~= nil and s.type == ac.SessionType.Race
end

-- panne mecanique du joueur (moteur ou boite) decidee par le launcher : PUFAIL = fraction de course, PUKIND = eng|gb
local puFailDone, puWarned, puLast = false, false, 0
local function puNom()
  local NOMS = { gb = 'boîte de vitesses', eng = 'moteur', tc = 'turbo', mh = 'MGU-H', mk = 'MGU-K', es = 'batterie', ce = 'électronique de contrôle' }
  return NOMS[tostring(launcherCfg and launcherCfg.PUKIND or 'eng')] or 'moteur'
end
-- la panne elle-meme (globale : pepins.lua l'appelle quand une piece usee n'a pas ete menagee)
function PuPanne()
  local nom = puNom()
  puFailDone = true
  pcall(physics.setCarEngineLife, 0, 0)
  pcall(physics.setEngineStallEnabled, 0, true)
  pcall(physics.setEngineRPM, 0, 0)
  pcall(ac.setMessage, 'PANNE', 'Panne de ' .. nom .. ' : abandon.')
  Radio.tell(4, 'Panne : ' .. nom .. '. C\'est fini pour nous, gare-toi à l\'abri.', 'pu_fail', 999)
end
local function puFailUpdate(dt, sim)
  local c = launcherCfg
  if not c or puFailDone or tonumber(c.PEPIN_FATAL or 0) == 1 or Formation.pending() then return end   -- piece a menager : pepins.lua s'en occupe
  local frac = tonumber(c.PUFAIL) or -1
  if frac <= 0 or not isRaceSession() then return end
  local car = ac.getCar(0)
  local laps = tonumber(c.LAPS) or 0
  if not car or laps <= 0 or car.isInPit and car.lapCount == 0 then return end
  local prog = (Retour.laps(0, car) + (car.splinePosition or 0)) / laps
  if not puWarned and prog >= frac - 0.06 then
    puWarned = true
    Radio.tell(3, 'Attention, signes de fatigue : ' .. puNom() .. '. Ménage la voiture.', 'pu_warn', 999)
  end
  if prog >= frac then PuPanne(); ac.log('[F1E] panne ' .. puNom() .. ' a ' .. string.format('%.2f', prog)) end
end

-- temps accelere pendant la course : course courte (ex. 25 % de distance) -> soleil et meteo avancent plus vite
local mulLast = nil
local function raceMultUpdate()
  local c = launcherCfg
  if not c then return end
  local rm, base = tonumber(c.RACEMULT) or 1, tonumber(c.BASEMULT) or 1
  if rm <= base + 0.01 then return end
  local want = isRaceSession() and rm or base
  if want ~= mulLast then mulLast = want; pcall(ac.setWeatherTimeMultiplier, want); ac.log('[F1E] temps x' .. want) end
end

local function readFile(path)
  local t = io.load(path, '')
  return string.upper(t or '')
end

-- Safety car ou VSC en cours (Nuzzis FIA App)
local scKind = 0           -- 0 : rien, 1 : safety car, 2 : VSC (publie pour le HUD CMRT)
local scBaseline = nil     -- contenu du fichier au debut de la session
local scArmed = false      -- vrai seulement quand Nuzzi a ecrit quelque chose pendant CETTE session
local function readSafetyCar()
  scKind = 0
  if Direction.track.mode == 'vsc' then scKind = 2; return true end
  if not ac.isLuaAppRunning('Nuzzis_FIA_App') then return false end
  local t = readFile(NUZZI_FIA_DIR .. '/ExternalCommunications.txt')
  if scBaseline == nil then
    -- Nuzzi laisse « SC ACTIVE » dans le fichier quand une course s'arrete sous safety car :
    -- on remet le fichier a zero au debut de la session pour ne pas croire a une safety car fantome
    if string.find(t, 'ACTIVE', 1, true) or string.find(t, 'ENDING', 1, true) then
      pcall(io.save, NUZZI_FIA_DIR .. '/ExternalCommunications.txt', 'No Incidents')
      t = 'NO INCIDENTS'
    end
    scBaseline = t
  end
  if t ~= scBaseline then scArmed = true end
  if not scArmed then return false end
  local on = string.find(t, 'SC ACTIVE', 1, true) ~= nil or string.find(t, 'SC ENDING', 1, true) ~= nil
  if on then scKind = string.find(t, 'VSC', 1, true) and 2 or 1 end
  return on
end

-- La derniere voiture est-elle la safety car de Nuzzi ?
local function safetyCarIndex()
  if not ac.isLuaAppRunning('Nuzzis_FIA_App') then return -1 end
  local t = readFile(NUZZI_FIA_DIR .. '/ExternalCommunications2.txt')
  if string.find(t, 'SC ENABLED', 1, true) then return ac.getSim().carsCount - 1 end
  return -1
end

-- ---------- Apprentissage (toutes les sessions, toutes les voitures, toi compris) ----------

local function rawWear(car)
  local s = 0
  for w = 0, 3 do s = s + car.wheels[w].tyreWear end
  return s / 4
end

local function wearOf(st, car)
  local w = rawWear(car)
  if st.inverted then return 1 - w end
  return w
end

local function newState(car)
  local st = {
    lap = car.lapCount, compound = car.compoundIndex, inverted = rawWear(car) > 0.5,
    age = 0, pitLap = false, scLap = false, best = nil, skipNext = true,
    cleanSum = 0, cleanN = 0, pitAcc = 0, pitLaps = 0,
  }
  st.wearPrev = wearOf(st, car)
  return st
end

local function collect()
  local sim = ac.getSim()
  local race = isRaceSession()
  for i = 0, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car then
      local st = carState[i]
      if not st then st = newState(car); carState[i] = st end
      if car.isInPitlane then st.pitLap = true end
      if scActive then st.scLap = true end

      -- Nouveaux pneus ?
      local w = wearOf(st, car)
      if car.compoundIndex ~= st.compound or w < st.wearPrev - 0.03 then
        st.compound = car.compoundIndex
        st.inverted = rawWear(car) > 0.5
        w = wearOf(st, car)
        st.age = 0
        st.wearPrev = w
      end

      -- Un tour vient d'etre boucle
      if car.lapCount > st.lap then
        -- consommation reelle d'essence (par voiture, par circuit) : sert a remplir les IA juste ce qu'il faut
        local fNow = car.fuel or 0
        if st.fuelPrev and not st.pitLap and not st.scLap and not st.skipNext then
          local d = st.fuelPrev - fNow
          if d > 0.2 and d < 12 then
            data.fuel = data.fuel or {}
            local id = ac.getCarID(i)
            local f = data.fuel[id] or { n = 0, sum = 0 }
            if f.n >= 40 then f.sum = f.sum * 39 / 40; f.n = 39 end
            f.n = f.n + 1; f.sum = f.sum + d
            data.fuel[id] = f
            dirty = true
          end
        end
        st.fuelPrev = fNow
        local lt = (car.previousLapTimeMs or 0) / 1000
        local s = compStats(ac.getCarID(i), st.compound)
        -- Le premier tour vu peut etre incomplet (appli lancee en pleine session) : on l'ignore
        local clean = not st.skipNext and not st.pitLap and not st.scLap and lt > 20 and car.isLastLapValid ~= false
          and not (race and car.lapCount <= 1)
        st.skipNext = false
        if clean then
          if not st.best or lt < st.best then st.best = lt end
          local dw = w - st.wearPrev
          if dw > 0 and dw < 0.2 then
            s.wn = s.wn + 1; s.wsum = s.wsum + dw; dirty = true
          end
          if lt <= st.best * 1.07 then
            local y = lt - settings.fuelSecPerLiter * car.fuel
            local x = st.age
            s.n = s.n + 1; s.sx = s.sx + x; s.sy = s.sy + y; s.sxx = s.sxx + x * x; s.sxy = s.sxy + x * y
            dirty = true
            st.cleanSum = st.cleanSum + lt; st.cleanN = st.cleanN + 1
          end
          -- Fin d'un passage au stand : on en deduit le temps perdu
          if st.pitLaps > 0 and race and settings.learnPitLoss and st.cleanN >= 3 then
            local loss = st.pitAcc - st.pitLaps * (st.cleanSum / st.cleanN)
            if loss > 8 and loss < 45 then
              data.pitLoss.n = data.pitLoss.n + 1
              data.pitLoss.sum = data.pitLoss.sum + loss
              dirty = true
            end
          end
          st.pitAcc, st.pitLaps = 0, 0
        elseif st.pitLap and race and lt > 20 then
          st.pitAcc = st.pitAcc + lt
          st.pitLaps = st.pitLaps + 1
        end
        st.lap = car.lapCount
        st.age = st.age + 1
        st.wearPrev = w
        st.pitLap = car.isInPitlane
        st.scLap = false
      elseif car.lapCount < st.lap then
        carState[i] = newState(car)
      end
    end
  end
end

-- ---------- Strategies ----------

local function compoundsOf(carIndex)
  local count = 0
  for k = 0, 10 do
    local n = ac.getTyresName(carIndex, k)
    if not n or n == '' then break end
    count = count + 1
  end
  local list = {}
  for k = 0, count - 1 do
    local short = ac.getTyresName(carIndex, k) or ''
    local long = ac.getTyresLongName(carIndex, k) or ''
    -- pneus non autorises a ce Grand Prix : aucune IA ne peut les choisir
    if Gommes.allows(carIndex, k) then
      list[#list + 1] = {
        index = k, short = short, long = long,
        rank = Brain.softRank(short, long, k, count),
        dry = not Brain.isWet(short, long),
      }
    end
  end
  return list
end

-- ---------- Pneus selon la seance et la meteo (essais, qualifs, course mouillee) ----------
-- 0 = sec, 1 = intermediaires, 2 = pluie
local function wetClass() return Brain.wetClass(ac.getSim()) end

-- mode : 'quali' (gomme la plus tendre), 'practice' (variete), 'race' (seulement sous la pluie)
local function sessionTyre(carIndex, mode, wc)
  local list = compoundsOf(carIndex)
  if #list == 0 then return nil end
  local dry, inter, wet = {}, {}, {}
  for _, c in ipairs(list) do
    if c.dry then dry[#dry + 1] = c
    else
      local s = string.lower(c.short .. ' ' .. c.long)
      if string.find(s, 'inter', 1, true) or string.find(' ' .. string.gsub(s, '[%(%)%[%]_%-/]', ' ') .. ' ', ' i ', 1, true) then inter[#inter + 1] = c else wet[#wet + 1] = c end
    end
  end
  if wc == 2 then return (wet[1] or inter[1] or dry[1]).index end
  if wc == 1 then return (inter[1] or wet[1] or dry[1]).index end
  if #dry == 0 then return list[1].index end
  table.sort(dry, function(a, b) return a.rank > b.rank end) -- plus tendre d'abord
  if mode == 'quali' then return dry[1].index end
  -- essais : chaque pilote sa gomme (tendre ou medium surtout), stable pendant la seance
  local pick = ((carIndex * 7) % 10)
  local k = pick < 4 and 1 or (pick < 8 and math.min(2, #dry) or #dry)
  return dry[k].index
end

local sessTyres = { applied = {}, fueled = {}, wc = -1, timer = 0 }
local rainProbeT = 0
local function manageSessionTyres(dt)
  local sim = ac.getSim()
  rainProbeT = rainProbeT + dt
  if rainProbeT > 120 then
    rainProbeT = 0
    local me = ac.getCar(0)
    ac.log(string.format('[F1E] pluie wetness=%.3f intensity=%.3f water=%.3f | pneu joueur=%s | degats=%s', sim.rainWetness or -1, sim.rainIntensity or -1, sim.rainWater or -1, tostring(ac.getTyresName(0, me and me.compoundIndex or 0)), tostring(me and me.damage and me.damage[0])))
  end
  sessTyres.timer = sessTyres.timer + dt
  if sessTyres.timer < 1 then return end
  sessTyres.timer = 0
  if not physics.allowed() then return end
  local s = currentSession()
  if not s then return end
  local race = s.type == ac.SessionType.Race
  local mode = race and 'race' or (s.type == ac.SessionType.Qualify and 'quali' or 'practice')
  -- essence F1 : pas de ravitaillement, memes litres pour tout le monde (valeur calculee par le launcher), plein pour la safety car
  if physics.setCarFuel then
    local scIdx = safetyCarIndex()
    local L = launcherCfg and tonumber(launcherCfg.FUEL_RACE) or nil
    local me = ac.getCar(0)
    if (not L or L <= 0) and me and me.fuel and me.fuel > 1 then L = me.fuel end
    -- garde-fou : jamais moins que la distance de course (0,6 L/km + marge), meme si la config est ancienne
    if race and L then
      local lapsN = (s and s.laps) or 0
      if s and (s.isTimedRace or lapsN <= 0) then lapsN = math.max(5, math.floor((s.durationMinutes or 30) * 60 / 95) + 1) end
      local km = (sim.trackLengthM or 0) / 1000
      local need = (lapsN + 1) * km * 0.5 * 1.08 + 1
      if lapsN > 0 and km > 0 and L < need then L = need end
    end
    for i = 0, sim.carsCount - 1 do
      local car = ac.getCar(i)
      if car then
        if i == scIdx then
          -- la voiture de securite ne doit jamais tomber en panne seche
          if (car.fuel or 0) < (car.maxFuel or 0) * 0.6 then pcall(physics.setCarFuel, i, car.maxFuel) end
          -- elle ne doit pas partir avec la grille : on la range aux stands avant le depart (comme Nuzzi le fait en essais/qualifs)
          if race and not sim.isSessionStarted and not car.isInPit and not sessTyres.scParked then
            pcall(physics.teleportCarTo, i, ac.SpawnSet.Pits)
            pcall(physics.setGentleStop, i, true)
            sessTyres.scParked = true
          end
        elseif race and L and not sessTyres.fueled[i] and (not sim.isSessionStarted or car.lapCount == 0) then
          -- conso apprise sur ce circuit (essais, qualifs, courses precedentes) : course + 1 tour + 5 %
          local Li = L
          local f = data and data.fuel and data.fuel[ac.getCarID(i)]
          if f and f.n >= 3 then
            local lapsN = (s and s.laps) or 0
            if s and (s.isTimedRace or lapsN <= 0) then lapsN = math.max(5, math.floor((s.durationMinutes or 30) * 60 / 95) + 1) end
            if lapsN > 0 then Li = math.min(L, (lapsN + 1) * (f.sum / f.n) * 1.05 + 1) end
          end
          pcall(physics.setCarFuel, i, math.min(Li, car.maxFuel or Li))
          sessTyres.fueled[i] = true
        elseif not race and car.isAIControlled and not sessTyres.fueled[i] and (not sim.isSessionStarted or car.lapCount == 0) then
          -- essais / qualifs : les IA ne partent pas avec le plein du serveur (150 L = voiture bien trop lourde et lente) :
          -- charge realiste pour la duree de la seance, comme un vrai week-end
          local km = (sim.trackLengthM or 0) / 1000
          if km > 0 then
            local dur = (s and s.durationMinutes) or 20
            local nl = math.floor(dur * 60 / (km * 19))
            nl = math.max(4, math.min(mode == 'quali' and 10 or 14, nl))
            local Lq = nl * km * 0.6 * 1.1 + 2
            pcall(physics.setCarFuel, i, math.min(Lq, car.maxFuel or Lq))
            sessTyres.fueled[i] = true
          end
        end
      end
    end
  end
  local wc = wetClass()
  if wc ~= sessTyres.wc then sessTyres.applied = {}; sessTyres.wc = wc end
  -- en course sur le sec, ce sont les strategies (plans) qui posent les pneus
  if race and wc == 0 then return end
  local scCar = safetyCarIndex()
  for i = 1, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car and car.isAIControlled and i ~= scCar and not sessTyres.applied[i] then
      -- au stand ou avant le depart seulement : setAITyres change les pneus sur-le-champ, meme en roulant. Pluie au premier tour : les IA
      -- rentrent comme toi (weatherStops)
      if car.isInPitlane or car.isInPit or not sim.isSessionStarted then
        local idx = sessionTyre(i, mode, wc)
        if idx then physics.setAITyres(i, idx); Gommes.want[i] = idx; sessTyres.applied[i] = true end
      end
    end
  end
end

local function raceLaps(refLapTime)
  local s = currentSession()
  if not s then return 0 end
  if s.isTimedRace or (s.laps or 0) <= 0 then
    return math.max(5, math.floor((s.durationMinutes or 30) * 60 / (refLapTime or 90)) + 1)
  end
  return s.laps
end

local function publish()
  local on = settings.auto and planInfo.computed and planInfo.active
  ac.store('gabyStrat.on', on and 1 or 0)
  for i, p in pairs(plans) do
    ac.store('gabyStrat.car.' .. i, Brain.serialize(p, Tour.on and 1 or 0))
  end
end

local function computePlans()
  plans = {}
  events = {}
  local sim = ac.getSim()
  planInfo = { computed = true, active = false, laps = 0, models = {}, best = {}, msg = '' }

  if (sim.rainWetness or 0) > 0.1 or (sim.rainIntensity or 0) > 0.05 then
    planInfo.msg = 'Piste mouillée : aucun arrêt programmé (les gommes pluie ne s\'usent pas).'
    -- plan « zéro arrêt » pour chaque IA : sans lui, Nuzzi Pit applique sa stratégie par défaut et les fait toutes rentrer
    planInfo.active = true
    local scIdxW = safetyCarIndex()
    for i = 1, sim.carsCount - 1 do
      local c = ac.getCar(i)
      if c and c.isAIControlled and i ~= scIdxW then ac.store('gabyStrat.car.' .. i, Brain.serialize({ start = c.compoundIndex or 0, laps = {}, tyres = {} })) end
    end
    ac.store('gabyStrat.on', 1)
    log('Piste mouillée : plans sans arrêt')
    return
  end

  local scCar = safetyCarIndex()
  local cache = {}
  local bs = brainSettings()
  for i = 1, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car and car.isAIControlled and i ~= scCar then
      local id = ac.getCarID(i)
      local c = cache[id]
      if not c then
        local cd = data.cars[id]
        local stats = cd and cd.compounds
        -- Pour une course chronometree, on estime le nombre de tours
        local ref = nil
        if stats then
          for _, st in pairs(stats) do
            if (st.n or 0) > 0 then ref = st.sy / st.n; break end
          end
        end
        local N = raceLaps(ref)
        local model = Brain.buildModel(compoundsOf(i), stats, N, bs)
        local cands = Brain.candidates(model, N, bs)
        c = { model = model, cands = cands, N = N }
        cache[id] = c
        planInfo.models[id] = model
        planInfo.best[id] = cands[1]
        planInfo.laps = N
      end
      if #c.cands > 0 then
        local cand = Brain.pickForDriver(c.cands, bs, math.random)
        local plan = Brain.makePlan(cand, c.N, bs, math.random)
        plan.name = ac.getDriverName(i) or ('Voiture ' .. i)
        plan.carIndex = i
        plan.N = c.N
        plans[i] = plan
      end
    end
  end
  planInfo.active = next(plans) ~= nil
  if not planInfo.active then planInfo.msg = 'Aucune IA à gérer.' end
  publish()
  log('Stratégies calculées pour ' .. planInfo.laps .. ' tours')
end

local function applyStartTyres()
  if not physics.allowed() then
    planInfo.msg = 'Physique du circuit non autorisée : active-la dans Nuzzis Pit App, puis relance.'
    return
  end
  for i, p in pairs(plans) do
    physics.setAITyres(i, p.start); Gommes.want[i] = p.start
  end
  log('Pneus de départ posés')
end

local function tyreShort(carIndex, idx)
  return ac.getTyresName(carIndex, idx) or tostring(idx)
end

local function liveAdjust()
  local bs = brainSettings()
  local changed = false
  for i, p in pairs(plans) do
    local car = ac.getCar(i)
    if car and not car.isRetired and not car.isRaceFinished and not car.isInPitlane then
      local st = carState[i]
      local ctx = {
        lapCount = car.lapCount, N = p.N, scActive = scActive,
        spline = car.splinePosition, wearNow = st and st.wearPrev or nil,
      }
      local newLap, why = Brain.adjust(p, ctx, bs)
      if newLap then
        local j = Brain.nextStopIndex(p, car.lapCount)
        local old = p.laps[j]
        p.laps[j] = newLap
        changed = true
        local reason = (why == 'sc') and 'safety car' or 'usure'
        pushEvent(string.format('%s : arrêt avancé du tour %d au tour %d (%s)', p.name, old, newLap, reason))
      end
    end
  end
  if changed then publish() end
end

-- ---------- Boucle principale ----------

ac.onSessionStart(function()
  sessionIdx = -1
end)

ac.onRelease(function()
  pcall(Trace.save)
  Moments.save()
  pcall(Radio.release)
  Combat.reset()
  Stab.reset()
  if dirty then saveData() end
end)

-- ---------- Enregistreur de course (pour le launcher AC F1 Edition) ----------
-- AC n'ecrit pas les tours de la course dans son fichier de resultats : on les note ici, voiture par voiture.
local contactSeen = {}
local rec = { laps = {}, last = {}, dirty = false, timer = 0, sess = -1, done = {} }
local function recReset(idx)
  rec = { laps = {}, last = {}, dirty = true, timer = 0, sess = idx, inf = 0, exits = 0, contacts = {}, tyres = {}, tyreList = {}, clock = 0, outNow = false, lastExit = -99, wasPit = false, pitFix = false, msgId = 0, cSec = 0, yel = 0, served = 0, aiServed = {}, pens = {}, aiExits = {}, aiOut = {}, done = {}, nDone = 0, finT = 0 }
  contactSeen = {}
  pcall(ac.store, 'gabyStrat.pen', '0|0')
  pcall(ac.store, 'gabyStrat.msg', '0|') -- point de depart du HUD : sans lui, il ignorait le premier message de la course
  pcall(ac.store, 'gabyStrat.penAll', '')
  Passage.set(nil)
  pcall(ac.store, 'gabyStrat.fin', '')
end
-- ecrit le fichier lu par le launcher
local function recSave()
  local parts = {}
  for k, l in ipairs(rec.laps) do parts[k] = string.format('{"car":%d,"time":%d,"cuts":%d%s%s}', l.car, l.time, l.cuts, l.tyre and (',"tyre":"' .. l.tyre .. '"') or '', l.ns and ',"ns":1' or '') end
  local cp = {}
  for k, c in ipairs(rec.contacts) do cp[k] = string.format('{"t":%d,"other":%d,"sev":%d,"fault":%s,"bf":%s,"rel":%s}', c.t, c.other, c.sev, c.fault and 'true' or 'false', c.bf and 'true' or 'false', tostring(c.rel)) end
  local tp = {}
  for k, t in ipairs(rec.tyreList) do tp[k] = '"' .. tostring(t):gsub('[^%w%- ]', '') .. '"' end
  local pp = {}
  for i, v in pairs(rec.pens or {}) do if v > 0 then pp[#pp + 1] = '"' .. i .. '":' .. v end end
  local key = string.gsub(tostring(raceCfg and raceCfg.TRACKKEY or ''), '[^%w_%.%-]', '_')
  pcall(io.save, APP_DIR .. '/f1e_race.json', '{"key":"' .. key .. '","session":' .. rec.sess .. (Tour.on and ',"formation":1' or '') .. (rec.grid and ',"grid":' .. rec.grid or '') .. (Passage.owed() and ',"dt":' .. Passage.owed() or '') .. ',"yellow":' .. (rec.yel or 0) .. ',"served":' .. (rec.served or 0) .. ',"clock":' .. math.floor(rec.clock or 0) .. ',"stops":' .. (rec.stops0 or 0) .. ',"aiExits":{' .. (function() local t = {}; for i, v in pairs(rec.aiExits or {}) do t[#t + 1] = '"' .. i .. '":' .. v end; return table.concat(t, ',') end)() .. '},"pens":{' .. table.concat(pp, ',') .. '},"exits":' .. rec.exits .. ',"ncomp":' .. (rec.ncomp or 0) .. ',"contacts":[' .. table.concat(cp, ',') .. '],"tyres":[' .. table.concat(tp, ',') .. '],"laps":[' .. table.concat(parts, ',') .. ']}')
end
-- session relancee (« Recommencer la session » dans le jeu) : on repart de zero, penalites comprises
pcall(function() ac.onSessionStart(function() rec.sess = -2; rec.started = false end) end)
local TYRE_WET = function(n) n = string.lower(n or ''); return n:find('wet') or n:find('inter') or n:find('rain') or n:find('pluie') or n == 'i' or n == 'w' or n == 'in' end
-- message a l'ecran (widget CMRT Penalty) : « id|texte »
local function f1eMsg(text)
  rec.msgId = (rec.msgId or 0) + 1
  pcall(ac.store, 'gabyStrat.msg', rec.msgId .. '|' .. text)
end
-- penalite totale affichee : sorties de piste (3 tolerees puis +10 s) + contacts
local function f1eOwed() return math.max(0, math.floor((rec.exits or 0) / 4) * 10 + (rec.cSec or 0) - (rec.served or 0)) end   -- ce qui reste a faire
local function f1ePenStore()
  local sec, n = f1eOwed(), rec.exits
  if sec == 0 and n % 4 == 0 then n = 0 end   -- tout est purge : le compteur s'efface
  pcall(ac.store, 'gabyStrat.pen', (n > 0 and n or (sec > 0 and 4 or 0)) .. '|' .. sec)
end
-- penalites des IA (memes regles que toi) : affichees au classement, ajoutees a leur temps final par le launcher
local function aiPenStore()
  local parts = {}
  for i, v in pairs(rec.pens or {}) do if v > 0 then parts[#parts + 1] = i .. ':' .. v end end
  pcall(ac.store, 'gabyStrat.penAll', table.concat(parts, ';'))
end
local function aiPenalize(i, sec, why)
  if not i or i <= 0 then return end
  rec.pens = rec.pens or {}
  rec.pens[i] = (rec.pens[i] or 0) + sec
  rec.dirty = true
  aiPenStore()
  -- pas de message a l'ecran : le carre rouge ne concerne que toi, la penalite de l'IA apparait au classement
end
-- Arrivee : des qu'une voiture passe le drapeau a damier, sa course est figee. Pendant le tour de cooldown, plus rien n'est note pour elle :
-- ni tour, ni sortie de piste, ni contact, ni arret, ni penalite. rec.done[i] = { laps, n = rang d'arrivee, t }
-- gabyStrat.fin (lu par hud.lua et le HUD CMRT) : ordre de la course « voiture:place;... », vide tant que personne n'a fini.
local function finUpdate(dt, sim)
  local ses, news = currentSession(), false
  local total = ses and ses.isTimedRace ~= true and tonumber(ses.laps) or 0
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and not rec.done[i] and rec.clock > 12 and c.lapCount >= 1 and (c.isRaceFinished == true or (total > 0 and c.lapCount >= total)) then
      rec.nDone = rec.nDone + 1
      rec.done[i] = { laps = c.lapCount, n = rec.nDone, t = rec.clock }
      news = true
    end
  end
  if rec.nDone == 0 then return end
  rec.finT = rec.finT - dt
  if not news and rec.finT > 0 then return end
  rec.finT = 0.5
  local list = {}
  for i = 0, sim.carsCount - 1 do
    local c, d = ac.getCar(i), rec.done[i]
    if c then list[#list + 1] = { i = i, d = d and d.laps or c.lapCount + c.splinePosition, n = d and d.n or 999 } end
  end
  table.sort(list, function(a, b)
    if a.d ~= b.d then return a.d > b.d end
    if a.n ~= b.n then return a.n < b.n end
    return a.i < b.i
  end)
  for k, e in ipairs(list) do list[k] = e.i .. ':' .. k end
  pcall(ac.store, 'gabyStrat.fin', table.concat(list, ';'))
end
-- qui est fautif entre deux voitures ? (a tape b par l'arriere, ou a se rabat sur b)
local function judge(a, b)
  local pl = a.worldToLocal:transformPoint(b.position)
  local ol = b.worldToLocal:transformPoint(a.position)
  if math.abs(pl.x) < 1.7 and pl.z > 1.0 then return a.speedKmh > b.speedKmh + 3, false end
  if math.abs(pl.x) < 1.7 and pl.z < -1.0 then return false, b.speedKmh > a.speedKmh + 3 end
  local ma = (a.localVelocity.x or 0) * (pl.x >= 0 and 1 or -1)
  local mb = (b.localVelocity.x or 0) * (ol.x >= 0 and 1 or -1)
  local fa = ma > 0.7 and ma > mb + 0.3
  return fa, (not fa) and mb > 0.7 and mb > ma + 0.3
end
-- contact entre deux IA
local function onAiContact(ci, other)
  local a, o = ac.getCar(ci), ac.getCar(other)
  if not a or not o then return end
  local key = math.min(ci, other) * 1000 + math.max(ci, other)
  if contactSeen[key] and rec.clock - contactSeen[key] < 3 then return end
  contactSeen[key] = rec.clock
  rec.aiCT = rec.aiCT or {}; rec.aiCT[ci] = rec.clock; rec.aiCT[other] = rec.clock
  if rec.done[ci] or rec.done[other] then return end   -- l'une des deux a fini sa course
  local rel = (a.velocity - o.velocity):length()
  if rel < 5 then return end
  local fa, fo = judge(a, o)
  local sec = rel >= 10 and 10 or 5
  if fa then aiPenalize(ci, sec, 'CONTACT') elseif fo then aiPenalize(other, sec, 'CONTACT') end
end
-- contacts : qui est responsable ? (toi seul : tu tapes par l'arriere, ou tu te rabats sur une voiture a ton cote)
local function onContact(ci)
  if Retour.on then return end -- retour en arriere en cours : les voitures sont posees a la main
  if not (raceCfg and raceCfg.PENALTIES == 1 and isRaceSession()) then return end
  local sim = ac.getSim()
  if not sim.isSessionStarted or rec.clock < 12 then return end
  local me = ac.getCar(0)
  if not me then return end
  local a = ac.getCar(ci)
  if not a then return end
  local other
  if ci == 0 then other = (a.collidedWith or 0) - 1
  elseif (a.collidedWith or 0) - 1 == 0 then other = ci
  else
    local o2 = (a.collidedWith or 0) - 1
    if o2 > 0 and o2 ~= ci and ac.getCar(o2) then onAiContact(ci, o2) end
    return
  end
  if not other or other <= 0 then return end
  local o = ac.getCar(other)
  if not o then return end
  local key = other
  if contactSeen[key] and rec.clock - contactSeen[key] < 2 then return end
  contactSeen[key] = rec.clock
  local rel = (me.velocity - o.velocity):length()
  rec.lastContactT = rec.clock
  rec.aiCT = rec.aiCT or {}; rec.aiCT[other] = rec.clock
  if rec.done[0] or rec.done[other] then return end -- l'une des deux a fini sa course : on s'en fiche
  if rel < 5 then return end                       -- simple touchette (moins de ~18 km/h d'ecart) : jamais de penalite
  local pl = me.worldToLocal:transformPoint(o.position)
  local ol = o.worldToLocal:transformPoint(me.position)
  local fault, botFault = false, false
  if math.abs(pl.x) < 1.7 and pl.z > 1.0 then
    fault = me.speedKmh > o.speedKmh + 3        -- tu tapes la voiture de devant
  elseif math.abs(pl.x) < 1.7 and pl.z < -1.0 then
    fault = false                                -- on t'a tape par l'arriere
    botFault = o.speedKmh > me.speedKmh + 3      -- ... donc c'est le bot qui est fautif
  else
    local mine = (me.localVelocity.x or 0) * (pl.x >= 0 and 1 or -1)
    local his = (o.localVelocity.x or 0) * (ol.x >= 0 and 1 or -1)
    fault = mine > 0.7 and mine > his + 0.3     -- tu te rabats sur lui
    botFault = (not fault) and his > 0.7 and his > mine + 0.3  -- il se rabat sur toi
  end
  local sev = rel >= 10 and 2 or 1                -- gros contact : ~36 km/h d'ecart ou plus
  rec.contacts[#rec.contacts + 1] = { t = math.floor(rec.clock), other = other, sev = sev, fault = fault, bf = botFault, rel = math.floor(rel * 10) / 10 }
  rec.dirty = true
  if fault then
    local sec = sev == 2 and 10 or 5
    rec.cSec = (rec.cSec or 0) + sec
    f1ePenStore()
    f1eMsg('CONTACT · +' .. sec .. ' s')
  elseif botFault then
    aiPenalize(other, sev == 2 and 10 or 5, 'CONTACT')
  end
end
pcall(function() ac.onCarCollision(-1, function(ci) pcall(onContact, ci) end) end)
-- l'appli a ete rechargee en pleine course (CSP recharge les applis Lua quand leurs fichiers changent) :
-- on reprend les tours, sorties et penalites deja notes dans le fichier, au lieu de repartir de zero
local recRestored = false
local function recRestore(sim)
  if recRestored then return end
  recRestored = true
  if not sim.isSessionStarted then return end
  local raw = io.load(APP_DIR .. '/f1e_race.json', nil)
  if not raw or raw == '' then return end
  local ok, d = pcall(JSON.parse, raw)
  if not ok or type(d) ~= 'table' then return end
  local key = string.gsub(tostring(raceCfg and raceCfg.TRACKKEY or ''), '[^%w_%.%-]', '_')
  if d.key ~= key or tonumber(d.session) ~= sim.currentSessionIndex or type(d.laps) ~= 'table' or #d.laps == 0 then return end
  for _, l in ipairs(d.laps) do if type(l) == 'table' and l.car and l.time then rec.laps[#rec.laps + 1] = { car = math.floor(l.car), time = math.floor(l.time), cuts = l.cuts or 0, tyre = type(l.tyre) == 'string' and l.tyre or nil, ns = l.ns and 1 or nil } end end
  rec.stops0 = tonumber(d.stops) or 0
  rec.exits = tonumber(d.exits) or 0
  rec.grid = tonumber(d.grid) or nil; rec.cSec = (rec.cSec or 0) + (rec.grid or 0)
  rec.yel = tonumber(d.yellow) or 0; rec.cSec = rec.cSec + rec.yel; rec.served = tonumber(d.served) or 0
  Passage.set(tonumber(d.dt))
  rec.ncomp = tonumber(d.ncomp) or nil
  rec.clock = tonumber(d.clock) or 30
  if type(d.contacts) == 'table' then for _, c in ipairs(d.contacts) do if type(c) == 'table' then
    rec.contacts[#rec.contacts + 1] = { t = c.t or 0, other = c.other or 0, sev = c.sev or 1, fault = c.fault == true, bf = c.bf == true, rel = c.rel or 0 }
    if c.fault == true then rec.cSec = (rec.cSec or 0) + ((c.sev == 2) and 10 or 5) end
  end end end
  if type(d.tyres) == 'table' then for _, t in ipairs(d.tyres) do if type(t) == 'string' and not rec.tyres[t] then rec.tyres[t] = true; rec.tyreList[#rec.tyreList + 1] = t end end end
  if type(d.pens) == 'table' then for k, v in pairs(d.pens) do local i = tonumber(k); if i and tonumber(v) then rec.pens[i] = tonumber(v) end end end
  if type(d.aiExits) == 'table' then for k, v in pairs(d.aiExits) do local i = tonumber(k); if i and tonumber(v) then rec.aiExits[i] = tonumber(v) end end end
  -- tours deja comptes : on repart du compteur actuel de chaque voiture
  for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c then rec.last[i] = c.lapCount end end
  rec.started = true
  rec.dirty = true
  f1ePenStore(); aiPenStore()
  ac.log('[F1E] course reprise apres rechargement : ' .. #rec.laps .. ' tours retrouves')
end
local function recUpdate(dt, sim)
  if not (raceCfg and isRaceSession()) then return end
  if rec.sess ~= sim.currentSessionIndex then recReset(sim.currentSessionIndex); pcall(recRestore, sim) end
  if not sim.isSessionStarted then
    -- la session etait lancee et ne l'est plus (course finie, ou quittee) : on GARDE les donnees de la course (le launcher les lit apres coup).
    -- La remise a zero se fait au demarrage de la session suivante (ac.onSessionStart), jamais ici : avant, quitter apres l'arrivee effacait la course.
    if rec.started and rec.dirty then recSave() end
    return
  end
  rec.started = true
  rec.clock = Formation.on and 0 or (rec.clock or 0) + dt   -- tour de formation : ni contact ni sortie de piste
  finUpdate(dt, sim)
  if Passage.owed() then passageUpdate() end
  do
    local me = ac.getCar(0)
    if me and not rec.done[0] then
      -- sorties de piste : 4 roues dehors (hors stands), une par sortie
      local out = not Formation.on and (me.wheelsOutside or 0) >= 4 and not me.isInPitlane and me.speedKmh > 40
      if out and not rec.outNow then rec.outV0 = me.speedKmh; rec.outMin = me.speedKmh; rec.outT = 0 end
      if out then rec.outMin = math.min(rec.outMin or 999, me.speedKmh); rec.outT = (rec.outT or 0) + dt end
      -- on juge la sortie quand la voiture revient : un raccourci pris a vitesse (court, sans ralentir) compte ;
      -- partir au large (longue, grosse perte de vitesse, voiture arretee dehors) n'est pas une triche : pas de pénalité
      if rec.outNow and not out then
        local stillOut = (me.wheelsOutside or 0) >= 4 and not me.isInPitlane
        local pushed = rec.lastContactT and (rec.clock - rec.lastContactT) < 4   -- pousse dehors par une autre voiture
        local big = stillOut or pushed or (rec.outT or 0) > 4 or (rec.outMin or 999) < (rec.outV0 or 0) * 0.72
        if not big and rec.clock - rec.lastExit > 3 and raceCfg.PENALTIES == 1 then
          rec.exits = rec.exits + 1; rec.lastExit = rec.clock; rec.dirty = true
          local k = rec.exits % 4
          f1ePenStore()
          if k == 0 then f1eMsg('PÉNALITÉ · +10 s') else f1eMsg('LIMITES DE PISTE ' .. k .. '/3') end
        end
      end
      rec.outNow = out
      -- nombre de types de gommes seches proposes par la voiture (la regle ne s'applique qu'a partir de 2)
      if not rec.ncomp then
        local n, k = 0, 0
        while k < 20 do
          local okc, cn = pcall(ac.getTyresName, 0, k)
          if not okc or type(cn) ~= 'string' or cn == '' then break end
          if not TYRE_WET(cn) then n = n + 1 end
          k = k + 1
        end
        rec.ncomp = n
      end
      -- gommes utilisees (nom du jeu) ; arret au stand avec le meme type : avertissement
      local okn, nm = pcall(ac.getTyresName, 0, me.compoundIndex)
      if okn and type(nm) == 'string' and nm ~= '' then
        if not rec.tyres[nm] then rec.tyres[nm] = true; rec.tyreList[#rec.tyreList + 1] = nm; rec.dirty = true end
      end
      if me.isInPitlane then rec.wasPit = true; if me.speedKmh < 3 and me.lapCount >= 1 then rec.stopped0 = true end
      elseif rec.wasPit then
        rec.wasPit = false
        local stop = rec.stopped0   -- un passage sans arret (drive-through) ne change pas de pneus
        if stop then rec.stops0 = (rec.stops0 or 0) + 1; rec.ns0 = true; rec.dirty = true end
        rec.stopped0 = false
        local dry, n = true, 0
        for _, t in ipairs(rec.tyreList) do n = n + 1; if TYRE_WET(t) then dry = false end end
        if stop and dry and n == 1 and (rec.ncomp or 0) >= 2 and me.lapCount >= 1 and raceCfg.PENALTIES == 1 and tonumber(raceCfg.SPRINT or 0) ~= 1 and tonumber(raceCfg.TYRERULE or 1) ~= 0 and (tonumber(raceCfg.LAPS) or 99) >= 10 then f1eMsg('MÊME TYPE DE PNEU : +30 s À L\'ARRIVÉE') end
      end
    end
  end
  for i = 0, sim.carsCount - 1 do
    local car = ac.getCar(i)
    -- limites de piste des IA : meme regle que toi (3 avertissements, puis +10 s)
    if car and i > 0 and not rec.done[i] and raceCfg.PENALTIES == 1 and rec.clock > 12 then
      local out = (car.wheelsOutside or 0) >= 4 and not car.isInPitlane and car.speedKmh > 40
      local st2 = rec.aiOut[i]
      if out and not st2 then st2 = { v0 = car.speedKmh, vmin = car.speedKmh, t = 0 }; rec.aiOut[i] = st2 end
      if out and st2 then st2.vmin = math.min(st2.vmin, car.speedKmh); st2.t = st2.t + dt end
      if st2 and not out then
        rec.aiOut[i] = nil
        local ct = rec.aiCT and rec.aiCT[i]
        local pushed = ct and rec.clock - ct < 4
        local big = (car.wheelsOutside or 0) >= 4 or st2.t > 4 or st2.vmin < st2.v0 * 0.72
        if not big and not pushed and st2.t > 0.15 then
          rec.aiExits[i] = (rec.aiExits[i] or 0) + 1
          if rec.aiExits[i] % 4 == 0 then aiPenalize(i, 10, 'LIMITES DE PISTE') end
        end
      end
    end
    if car then
      local lc = car.lapCount
      local prev = rec.last[i]
      if prev == nil then rec.last[i] = lc
      elseif lc > prev then
        rec.last[i] = lc
        local t = Retour.lapTime(i, car)
        local d = rec.done[i]
        if d and rec.clock - d.t < 2 then d.laps = lc end   -- l'arrivee peut etre signalee juste avant le compteur de tours
        if t and t > 0 and (not d or d.laps == lc) then
          local ok = true
          pcall(function() ok = car.isLastLapValid ~= false end)
          local lap = { car = i, time = math.floor(t), cuts = ok and 0 or 1 }
          if i == 0 then
            local okt, tn = pcall(ac.getTyresName, 0, car.compoundIndex)
            if okt and type(tn) == 'string' then lap.tyre = string.gsub(tn, '[^%w%- ]', '') end
            if rec.ns0 then lap.ns = 1; rec.ns0 = false end
          end
          rec.laps[#rec.laps + 1] = lap
          rec.dirty = true
        end
      end
    end
  end
  rec.timer = rec.timer + dt
  if rec.dirty and rec.timer >= 3 then
    rec.timer = 0; rec.dirty = false
    recSave()
  end
end

-- depart donne devant sa case, apres le tour de formation
Formation.penalty = function(sec, why)
  if not raceCfg or raceCfg.PENALTIES ~= 1 then return end
  rec.grid, rec.cSec, rec.dirty = (rec.grid or 0) + sec, (rec.cSec or 0) + sec, true
  f1ePenStore(); f1eMsg(why .. ' · +' .. sec .. ' s')
end
-- drapeau jaune pas respecte (direction.lua) : toi ou une IA
Direction.penalty = function(i, sec, why)
  if not raceCfg or raceCfg.PENALTIES ~= 1 or not isRaceSession() or rec.done[i] then return end
  if i > 0 then aiPenalize(i, sec, 'DRAPEAU JAUNE') return end
  rec.yel, rec.cSec, rec.dirty = (rec.yel or 0) + sec, (rec.cSec or 0) + sec, true
  f1ePenStore(); f1eMsg('DRAPEAU JAUNE · +' .. sec .. ' s')
  Radio.tell(3, why == 'double' and 'Tu as doublé sous drapeau jaune. Cinq secondes de pénalité.' or 'Tu n\'as pas levé le pied sous drapeau jaune. Cinq secondes de pénalité.', 'jaune_pen', 5)
end
Direction.tell = function(text) if raceCfg and raceCfg.PENALTIES == 1 and not rec.done[0] then f1eMsg(text) end end
-- penalites de temps faites a l'arret (purge.lua)
function purgeUpdate(dt, sim, sc)
  if not raceCfg then return end
  Purge.update(dt, sim, raceCfg.PENALTIES == 1 and isRaceSession(), {
    sc = sc,
    owes = function(i) if rec.done[i] then return 0 end return i == 0 and f1eOwed() or rec.pens and rec.pens[i] or 0 end,
    start = function(i, s) if i == 0 then f1eMsg('PÉNALITÉ EN COURS · ' .. s .. ' s') end end,
    paid = function(i, s)
      rec.dirty = true
      if i == 0 then rec.served = (rec.served or 0) + s; f1ePenStore(); f1eMsg('PÉNALITÉ FAITE')
      else rec.pens[i] = math.max(0, (rec.pens[i] or 0) - s); rec.aiServed[i] = (rec.aiServed[i] or 0) + s; aiPenStore() end
      ac.log(string.format('[F1E] penalite de %d s faite au stand, voiture %d', s, i))
    end,
  })
end
-- parti avant l'extinction des feux : drive-through, comme en F1 (sauf si « Faux départ » est regle sur « Pas de pénalité »)
Formation.jump = function()
  if not raceCfg or raceCfg.PENALTIES ~= 1 or tonumber(raceCfg.JUMP or 2) == 0 then return end
  Passage.set(0); rec.dirty = true
  f1eMsg('DÉPART ANTICIPÉ · DRIVE-THROUGH')
  Radio.tell(4, 'Départ anticipé. On a un drive-through : passe par les stands sans t\'arrêter, dans les trois tours.', 'dt_donne', 999)
end
function passageUpdate()
  local c = ac.getCar(0)
  if not c then return end
  Passage.update(c, Retour.laps(0, c), {
    done = rec.done[0] ~= nil,
    stopped = function() f1eMsg('ARRÊT : LE DRIVE-THROUGH NE COMPTE PAS') end,
    served = function()
      rec.dirty = true; f1eMsg('DRIVE-THROUGH FAIT')
      Radio.tell(3, 'Drive-through fait. C\'est réglé, on repart à fond.', 'dt_fait', 999)
    end,
    late = function(sec, fini)
      rec.grid, rec.cSec, rec.dirty = (rec.grid or 0) + sec, (rec.cSec or 0) + sec, true
      f1ePenStore()
      if not fini then
        f1eMsg('DRIVE-THROUGH PAS FAIT · +' .. sec .. ' s')
        Radio.tell(3, 'On n\'a pas fait le drive-through à temps. Trente secondes de pénalité.', 'dt_rate', 999)
      end
    end,
  })
end
-- Retour en arriere : les penalites, sorties de piste et contacts d'apres l'instant choisi n'ont pas eu lieu
Retour.hooks = {
  save = function()
    local s = { exits = rec.exits, cSec = rec.cSec, grid = rec.grid, dt = Passage.owed(), yel = rec.yel, served = rec.served, aiServed = {}, lastExit = rec.lastExit, contacts = #(rec.contacts or {}), pens = {}, aiExits = {}, degats = Degats.save() }
    for i, v in pairs(rec.pens or {}) do s.pens[i] = v end
    for i, v in pairs(rec.aiExits or {}) do s.aiExits[i] = v end
    for i, v in pairs(rec.aiServed or {}) do s.aiServed[i] = v end
    return s
  end,
  show = function(s) Degats.show(s.degats) end,
  load = function(s)
    Degats.load(s.degats)
    if s.exits and rec.sess ~= -1 then
      rec.yel, rec.served = s.yel, s.served
      rec.grid = s.grid; Passage.set(s.dt)
      rec.exits, rec.cSec, rec.lastExit, rec.pens, rec.aiExits = s.exits, s.cSec, s.lastExit, {}, {}
      -- une IA passee au stand entre-temps y reste : ce qu'elle y a fait est fait
      for i, v in pairs(s.pens) do rec.pens[i] = math.max(0, v - ((rec.aiServed[i] or 0) - (s.aiServed[i] or 0))) end
      for i, v in pairs(s.aiExits) do rec.aiExits[i] = v end
      while #rec.contacts > s.contacts do table.remove(rec.contacts) end
      rec.outNow, rec.aiOut, rec.lastContactT, rec.aiCT, rec.dirty = false, {}, nil, nil, true
      f1ePenStore(); aiPenStore()
    end
    Trace.jump(); Moments.jump(); Combat.jump(); Direction.jump(); Purge.reset()
    for _, st in pairs(carState) do st.skipNext = true end -- ce tour n'apprend rien sur l'essence ni les pneus
    if puFailDone then pcall(physics.setEngineStallEnabled, 0, false) end
  end,
}

-- Essais / qualifs : tour supprime (limites de piste) -> widget CMRT Penalty + message radio
local delInfo = { last = nil, sess = -1, count = 0 }
local function delUpdate(sim)
  if not raceCfg or isRaceSession() or not sim.isSessionStarted then return end
  if delInfo.sess ~= sim.currentSessionIndex then delInfo = { last = nil, sess = sim.currentSessionIndex, count = delInfo.count } end
  local car = ac.getCar(0)
  if not car then return end
  local lc = car.lapCount
  if delInfo.last == nil then delInfo.last = lc return end
  if lc > delInfo.last then
    delInfo.last = lc
    local ok = true
    pcall(function() ok = car.isLastLapValid ~= false end)
    if not ok and not car.isInPitlane then
      delInfo.count = delInfo.count + 1
      pcall(ac.store, 'gabyStrat.del', delInfo.count)
      pcall(function() Radio.push(3, { { f = 'deleted' } }, nil) end)
    end
  end
end

-- ---------- Menu au volant (fenetre « CMRT Menu F1 » du HUD CMRT) : commandes recues, etat publie ----------
local radioCtx = nil
local menuSeq = nil
local menuPubT = 0
local function menuState()
  local mate = Team.mate >= 0 and (ac.getDriverName(Team.mate) or '') or ''
  return table.concat({ Team.order or 'free', mate, tostring(Radio.level), tostring(math.floor((Radio.volume or 0) * 100 + 0.5)), Radio.voice and '1' or '0' }, '|')
end
function menuUpdate(dt)
  local c = ac.load and ac.load('gabyStrat.cmd')
  if menuSeq == nil then menuSeq = (type(c) == 'string' and c:match('^(%d+)|')) or '' end -- au chargement : on ignore l'ancienne commande
  if type(c) == 'string' and c ~= '' then
    local seq, cat, arg = c:match('^(%d+)|([%w_]+)|([%w_%-%.]*)$')
    if seq and seq ~= menuSeq then
      menuSeq = seq
      do
        if cat == 'team' then Team.give(arg, Stab)
        elseif cat == 'ask' then Radio.request(arg, radioCtx)
        elseif cat == 'radio' then
          if arg == 'level' then Radio.level = (Radio.level + 2) % 3
          elseif arg == 'vol_up' then Radio.volume = math.min(1, (Radio.volume or 0.8) + 0.1)
          elseif arg == 'vol_dn' then Radio.volume = math.max(0, (Radio.volume or 0.8) - 0.1)
          elseif arg == 'voice' then Radio.voice = not Radio.voice end
          if Radio.level > 0 then Radio.request('check', radioCtx) end
        end
        menuPubT = 0
      end
    end
  end
  menuPubT = menuPubT - dt
  if menuPubT <= 0 then menuPubT = 0.5; pcall(ac.store, 'gabyStrat.menu', menuState()) end
end

-- ---------- IA : suspension abimee seulement par un gros choc (murs de Bakou...) ----------
-- Une IA qui tape un mur et casse sa suspension roule ensuite au ralenti pour toute la seance. Les ailerons et la
-- carrosserie restent fragiles (comme en vrai), mais la suspension est remise en etat apres une touchette. Un gros choc (degats.lua) l'abime
-- pour de bon : l'IA doit rentrer au stand.
local suspT = 0
local function aiSuspensionUpdate(dt, sim)
  if sim.isPaused or sim.isReplayActive or not physics.setSuspensionDamage then return end
  suspT = suspT + dt
  if suspT < 0.4 then return end
  suspT = 0
  local scIdx = safetyCarIndex and safetyCarIndex() or -1
  for i = 1, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.isAIControlled and i ~= scIdx and c.suspensionDamage and not Degats.out(i) and not Degats.bent(i) then
      local d = 0
      for w = 0, 3 do local v = c.suspensionDamage[w] or 0; if v > d then d = v end end
      if d > 0.01 then pcall(physics.setSuspensionDamage, i, ac.Wheel.All, 0) end
    end
  end
end

-- ---------- Voitures bloquees en piste : abandon ; safety car coincee aux stands : remise en piste ----------
local slow = { t = {}, retired = {}, sess = -1, raceT = 0, scStuck = 0 }
-- seance recommencee : les voitures qui avaient abandonne repartent avec les autres
local function slowReset()
  for i in pairs(slow.retired) do pcall(physics.setGentleStop, i, false); pcall(physics.setAIThrottleLimit, i, 1) end
  slow = { t = {}, retired = {}, sess = -1, raceT = 0, scStuck = 0 }
end
-- au ralenti les pneus refroidissent pour tout le monde : on aide ceux des IA (elles ne savent pas les chauffer), jamais au-dela des tiens.
-- degres sous la temperature ideale laisses aux IA
local function coldGap()
  local me = ac.getCar(0)
  local w = me and me.wheels and me.wheels[0]
  if not w or me.isInPitlane or me.isInPit or (w.tyreOptimumTemperature or 0) <= 0 then return 12 end
  return math.max(4, math.min(30, w.tyreOptimumTemperature - (w.tyreCoreTemperature or 0)))
end
function slowCarsUpdate(dt, sim)
  if not isRaceSession() or not sim.isSessionStarted or sim.isPaused or sim.isReplayActive then return end
  if slow.sess ~= sim.currentSessionIndex then slow = { t = {}, retired = {}, sess = sim.currentSessionIndex, raceT = 0, scStuck = 0 } end
  slow.raceT = slow.raceT + dt
  if slow.raceT < 25 then return end -- pas pendant le depart
  -- safety car et VSC : les IA ne chauffent pas leurs pneus a basse vitesse, on les tient au meme niveau que les tiens
  if scActive then
    slow.tyreT = (slow.tyreT or 0) + dt
    if slow.tyreT >= 2 then
      slow.tyreT = 0
      local gap = coldGap()
      for i = 1, sim.carsCount - 1 do
        if i ~= scCarCached then
          local c = ac.getCar(i)
          local w = c and c.wheels and c.wheels[0]
          if c and w and not c.isInPit and w.tyreOptimumTemperature and w.tyreOptimumTemperature > 0 and w.tyreCoreTemperature < w.tyreOptimumTemperature - gap - 2 then
            pcall(physics.setTyresTemperature, i, ac.Wheel.All, w.tyreOptimumTemperature - gap, 15)
          end
        end
      end
    end
  else
    slow.tyreT = 0
  end
  for i = 1, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCarCached then
      if slow.retired[i] then
        -- reste au stand
        pcall(physics.setAIThrottleLimit, i, 0)
        pcall(physics.setGentleStop, i, true)
      elseif (not scActive or scKind == 2) and not c.isInPitlane and not c.isInPit and not c.isRaceFinished and c.speedKmh < 8 then -- (sous VSC aussi : c'est ce qui libere la piste)
        -- vraiment bloquee (tete-a-queue, contre un mur...) : l'IA d'AC repart seule en general, on lui laisse 20 s. Ensuite c'est l'abandon,
        -- comme en vrai : avant, elle etait posee au stand, reparee, et repartait
        slow.t[i] = (slow.t[i] or 0) + dt
        if slow.t[i] > 20 then
          slow.t[i] = 0
          local dmg = 0
          for z = 0, 3 do local d = c.damage and c.damage[z] or 0; if d > dmg then dmg = d end end
          slow.retired[i] = true
          pcall(physics.teleportCarTo, i, ac.SpawnSet.Pits, true)   -- true : elle garde ses degats
          ac.log('[F1E] ' .. tostring(ac.getDriverName(i)) .. ' bloquee en piste (degats ' .. math.floor(dmg) .. ') : abandon')
        end
      else
        slow.t[i] = 0
      end
    end
  end
  -- safety car deployee mais coincee a la sortie des stands (contre le muret) : on la pose en piste,
  -- loin devant le peloton, dans un endroit libre, et on verifie qu'elle est dans le bon sens
  -- trajectoire reellement roulee par les voitures (pour poser la safety car sur le bitume, pas dans un bac)
  slow.line = slow.line or {}
  for i = 0, math.min(sim.carsCount, 24) - 1 do
    local c = ac.getCar(i)
    if c and i ~= scCarCached and not c.isInPitlane and c.speedKmh > 90 and c.wheelsOutside == 0 then
      local b = math.floor(c.splinePosition * 400) % 400
      if not slow.line[b] then slow.line[b] = { pos = c.position:clone(), dir = c.look:clone() } end
    end
  end
  -- rythme de la safety car : bien plus lente que les F1 ; tres lente tant que le peloton ne l'a pas rattrapee
  if scCarCached and scCarCached >= 0 then
    local sc = ac.getCar(scCarCached)
    if scActive and sc and not sc.isInPitlane then
      local lead = nil
      for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c and i ~= scCarCached and c.racePosition == 1 then lead = c end end
      local target = 140
      if lead then
        local g = (sc.splinePosition - lead.splinePosition) % 1
        if g > 0.5 then g = 0 end            -- le leader est devant la safety car : elle doit rouler pour le reprendre
        if g > 0.03 then target = 80 elseif g > 0.012 then target = 110 end
      end
      pcall(physics.setAITopSpeed, scCarCached, target)
      pcall(physics.setAIThrottleLimit, scCarCached, sc.speedKmh > target + 3 and 0 or 1)
      slow.scLimited = true
    elseif slow.scLimited and sc then
      slow.scLimited = false
      pcall(physics.setAITopSpeed, scCarCached, 1000)
      pcall(physics.setAIThrottleLimit, scCarCached, 1)
    end
  end
  -- personne ne double la safety car : les voitures derriere elle la suivent, celles qui l'ont doublee ralentissent pour la laisser repasser
  slow.fT = (slow.fT or 0) + dt
  if slow.fT > 0.25 then
    slow.fT = 0
    slow.fl = slow.fl or {}
    local scc = (scActive and slow.scPlaced and scCarCached and scCarCached >= 0) and ac.getCar(scCarCached) or nil
    if scc and not scc.isInPitlane then
      for i = 1, sim.carsCount - 1 do
        if i ~= scCarCached then
          local c = ac.getCar(i)
          if c and not c.isInPitlane and c.racePosition and c.racePosition > 0 then
            local L = (sim.trackLengthM and sim.trackLengthM > 500) and sim.trackLengthM or 5000
            local ahead = (c.splinePosition - scc.splinePosition) % 1   -- >0 : devant la safety car
            local cap = nil
            if ahead > 0.0005 and ahead < 0.05 then cap = math.max(40, scc.speedKmh * 0.55)    -- a double : lever le pied
            elseif ahead > 0.65 then
              -- derriere : freinage progressif, la vitesse autorisee baisse a mesure qu'on approche (l'IA double sinon)
              local gapm = (1 - ahead) * L
              cap = scc.speedKmh + 12 + math.max(0, gapm - 60) * 0.14
              if cap > 320 then cap = nil end
            end
            if cap then pcall(physics.setAIThrottleLimit, i, (c.speedKmh > cap + 4) and 0 or 1) end
            if cap then pcall(physics.setAITopSpeed, i, cap); slow.fl[i] = true
            elseif slow.fl[i] then pcall(physics.setAITopSpeed, i, 1000); pcall(physics.setAIThrottleLimit, i, 1); slow.fl[i] = nil end
          end
        end
      end
    elseif next(slow.fl) then
      for i in pairs(slow.fl) do pcall(physics.setAITopSpeed, i, 1000); pcall(physics.setAIThrottleLimit, i, 1) end
      slow.fl = {}
    end
  end
  if not scActive then slow.scPlaced = false end
  if scActive and scCarCached and scCarCached >= 0 then
    local sc = ac.getCar(scCarCached)
    if slow.scFix then
      slow.scFix.t = slow.scFix.t + dt
      if slow.scFix.t > 0.4 and sc then
        local d = slow.scFix.dir
        if sc.look and (sc.look.x * d.x + sc.look.z * d.z) < 0 and slow.scFix.n < 2 then
          slow.scFix.n = slow.scFix.n + 1; slow.scFix.t = 0; slow.scFix.cmd = -slow.scFix.cmd
          pcall(physics.setCarPosition, scCarCached, slow.scFix.pos, slow.scFix.cmd)
          ac.log('[F1E] safety car : sens corrige')
        elseif slow.scFix.t > 1.5 then slow.scFix = nil end
      end
      return
    end
    -- a l'arret dans la voie des stands mais hors de son garage (le garage = attente normale avant la sortie)
    -- elle ne passe plus par la sortie des stands (elle tapait le muret) : des qu'elle est deployee, posee directement en piste devant le leader
    if sc and sc.isInPitlane and not slow.scPlaced then slow.scStuck = slow.scStuck + dt else slow.scStuck = 0 end
    if slow.scStuck > 2 then
      slow.scPlaced = true   -- une seule fois par deploiement (elle rentre ensuite aux stands normalement)
      slow.scStuck = 0
      local lead = nil
      for i = 0, sim.carsCount - 1 do local c = ac.getCar(i); if c and i ~= scCarCached and c.racePosition == 1 then lead = c end end
      if lead then
        -- premier endroit libre (aucune voiture a ±250 m environ) entre 5 % et 35 % de tour devant le leader
        local p = nil
        for k = 25, 40 do
          local q = (lead.splinePosition + k / 100) % 1
          local free = true
          for i = 0, sim.carsCount - 1 do
            local c = ac.getCar(i)
            if c and i ~= scCarCached and not c.isInPitlane then
              local dd = math.abs(c.splinePosition - q); dd = math.min(dd, 1 - dd)
              if dd < 0.03 then free = false; break end
            end
          end
          if free then p = q; break end
        end
        p = p or (lead.splinePosition + 0.25) % 1
        -- point reellement roule par une voiture, le plus proche de p
        local pt = nil
        for k = 0, 12 do
          local b1 = (math.floor(p * 400) + k) % 400
          if slow.line and slow.line[b1] then pt = slow.line[b1]; break end
        end
        local pos, pos2, ok1, ok2
        if pt then ok1, ok2, pos, pos2 = true, true, pt.pos, pt.pos + pt.dir
        else
          ok1, pos = pcall(ac.trackProgressToWorldCoordinate, p)
          ok2, pos2 = pcall(ac.trackProgressToWorldCoordinate, (p + 0.003) % 1)
        end
        if ok1 and ok2 and pos and pos2 then
          local dir = (pos2 - pos); dir.y = 0; dir = dir:normalize()
          local at = pos + vec3(0, 0.3, 0)
          -- constate dans les journaux : la voiture finit orientee a l'oppose de la direction donnee -> on donne l'oppose du sens de la piste
          pcall(physics.setCarPosition, scCarCached, at, -dir)
          slow.scFix = { t = 0, n = 0, pos = at, dir = dir, cmd = -dir }
          ac.log('[F1E] safety car posee en piste devant le leader (sans passer par la voie des stands)')
        end
      end
    end
  end
end

-- Journal : noms des gommes de ta voiture (une fois par seance), pour l'affichage des pneus du classement CMRT
local tyreLogSess = -1
local function tyreLog(sim)
  if tyreLogSess == sim.currentSessionIndex then return end
  tyreLogSess = sim.currentSessionIndex
  local parts = {}
  for k = 0, 9 do
    local ok, sh = pcall(ac.getTyresName, 0, k)
    if not ok or not sh or sh == '' then break end
    local ok2, lg = pcall(ac.getTyresLongName, 0, k)
    parts[#parts + 1] = k .. '=' .. tostring(sh) .. '/' .. tostring(ok2 and lg or '')
  end
  ac.log('[F1E] gommes ' .. tostring(ac.getCarID(0)) .. ' : ' .. table.concat(parts, ' ; '))
end

-- ---------- Meteo changeante (plan ecrit par le launcher, joue par le controleur meteo « f1e_meteo ») ----------
-- L'appli donne au controleur l'avancement de la course, fait rentrer les IA pour changer de pneus
-- quand la piste se mouille ou seche, et l'ingenieur annonce ce que dit le radar.
local meteo = { loaded = false, active = false, phases = {}, laps = 0, said = {}, wc = nil, wcT = 0, changes = 0 }
local meteoLink = nil
pcall(function() meteoLink = ac.connect([[ int f1eMeteoTick; float f1eMeteoProgress; ]], true, ac.SharedNamespace.Shared) end)
local function meteoLoad()
  meteo.loaded = true
  local ok, ini = pcall(ac.INIConfig.load, APP_DIR .. '/f1e_meteo.ini', ac.INIFormat.Default)
  if not ok or not ini then return end
  local key = string.gsub(tostring(launcherCfg and launcherCfg.TRACKKEY or ''), '[^%w_%.%-]', '_')
  if ini:get('PLAN', 'ACTIVE', 0) ~= 1 or ini:get('PLAN', 'KEY', '') ~= key then return end
  meteo.laps = ini:get('PLAN', 'LAPS', 0)
  for k = 0, ini:get('PLAN', 'PHASES', 0) - 1 do
    meteo.phases[#meteo.phases + 1] = { at = ini:get('PHASE_' .. k, 'AT', 0), wet = ini:get('PHASE_' .. k, 'WET', 0) }
  end
  meteo.active = #meteo.phases > 0
  if meteo.active then log('Météo changeante : ' .. #meteo.phases .. ' phases') end
end
local function raceProgress(sim, laps)
  if laps <= 0 then return 0 end
  local me = ac.getCar(0)
  local cap = me and (me.lapCount + 2) or 1e9
  local best = 0
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and c.lapCount <= cap then
      local sp = c.splinePosition or 0
      if c.lapCount == 0 and sp > 0.5 then sp = 0 end
      best = math.max(best, (c.lapCount + sp) / laps)
    end
  end
  return best
end
-- gomme seche pour la fin de course : tendre si la fin est proche, sinon medium
local function dryTyreFor(i, remFrac)
  local dry = {}
  for _, c in ipairs(compoundsOf(i)) do if c.dry then dry[#dry + 1] = c end end
  if #dry == 0 then return nil end
  table.sort(dry, function(a, b) return a.rank > b.rank end)
  if remFrac <= 0.45 or #dry == 1 then return dry[1].index end
  return dry[2].index
end
-- la piste change de categorie (sec / intermediaires / pluie) : chaque IA rentre a son tour, plus ou moins vite
local function weatherStops(sim, wc, prevWc)
  meteo.changes = meteo.changes + 1
  local scCar = safetyCarIndex()
  local N = raceLaps()
  local n = 0
  for i = 1, sim.carsCount - 1 do
    local car = ac.getCar(i)
    if car and car.isAIControlled and i ~= scCar and not car.isInPitlane then
      local h = (i * 7 + meteo.changes * 3) % 10
      local d
      if wc > prevWc then d = h <= 5 and 0 or (h <= 8 and 1 or 2) else d = h <= 3 and 0 or (h <= 7 and 1 or 2) end
      local lap = car.lapCount + 1 + d
      local tyre = wc > 0 and sessionTyre(i, 'race', wc) or dryTyreFor(i, (N - lap) / math.max(1, N))
      if tyre and (N <= 0 or lap < N) and tyre ~= car.compoundIndex then
        local old = plans[i] or { name = ac.getDriverName(i) or ('Voiture ' .. i), start = car.compoundIndex, laps = {}, tyres = {}, carIndex = i, N = N }
        local p = { name = old.name, start = old.start, laps = {}, tyres = {}, carIndex = i, N = old.N or N }
        for j = 1, #old.laps do if old.laps[j] <= car.lapCount then p.laps[#p.laps + 1] = old.laps[j]; p.tyres[#p.tyres + 1] = old.tyres[j] end end
        -- arret meteo (en double : si l'appli des stands a compte un arret imprevu, la bonne gomme reste montee)
        p.laps[#p.laps + 1] = lap; p.tyres[#p.tyres + 1] = tyre
        p.laps[#p.laps + 1] = lap; p.tyres[#p.tyres + 1] = tyre
        plans[i] = p
        n = n + 1
      end
    end
  end
  if n > 0 then
    planInfo.active = true
    publish()
    pushEvent(string.format('Météo : %d IA rentrent pour %s', n, wc == 2 and 'des pneus pluie' or wc == 1 and 'des intermédiaires' or 'des pneus secs'))
  end
end
local function meteoUpdate(dt, sim)
  if not launcherCfg or not isRaceSession() then return end
  if not meteo.loaded then meteoLoad() end
  local laps = tonumber(launcherCfg.LAPS) or meteo.laps or 0
  local prog = sim.isSessionStarted and raceProgress(sim, laps) or 0
  if meteoLink then meteoLink.f1eMeteoProgress = prog; meteoLink.f1eMeteoTick = (meteoLink.f1eMeteoTick + 1) % 1000000 end
  -- arrets des IA quand la piste change (meme sans plan : pluie de la meteo fixe qui s'installe)
  if sim.isSessionStarted and settings.auto then
    local wc = wetClass()
    if meteo.wc == nil then meteo.wc = wc; meteo.pend = wc end
    if wc ~= meteo.pend then meteo.pend = wc; meteo.wcT = 0 else meteo.wcT = meteo.wcT + dt end
    if meteo.pend ~= meteo.wc and meteo.wcT > 5 then
      local prev = meteo.wc
      meteo.wc = meteo.pend
      pcall(weatherStops, sim, meteo.wc, prev)
    end
  end
  -- radar : l'ingenieur previent avant que ca change
  if not meteo.active or laps <= 0 then return end
  if not sim.isSessionStarted and not meteo.said.start then
    meteo.said.start = true
    local rainLater = false
    for _, ph in ipairs(meteo.phases) do if ph.at > 0 and ph.wet > 0 then rainLater = true end end
    Radio.push(3, { { f = rainLater and 'radar_rain' or 'radar_dry' } }, 'radar', 60)
    return
  end
  local prevWet = meteo.phases[1].wet
  for k, ph in ipairs(meteo.phases) do
    if k > 1 and not meteo.said[k] then
      local lapsTo = (ph.at - prog) * laps
      if ph.wet > prevWet and lapsTo <= 2.2 and lapsTo > 0 then
        meteo.said[k] = true
        Radio.push(3, { { f = lapsTo < 1.2 and 'radar_1lap' or 'radar_2laps' } }, 'radar_pluie', 60)
      elseif ph.wet < prevWet and lapsTo <= 1.5 and lapsTo > 0 then
        meteo.said[k] = true
        Radio.push(3, { { f = 'radar_stop' } }, 'radar_sec', 60)
      end
    end
    prevWet = ph.wet
  end
end

-- ---------- Drapeau rouge (rare) : seulement sur un gros carambolage ----------
-- 4 voitures arretees en piste en 20 s, ou 3 en 10 s (une fois sur deux) ; au plus un par course, jamais dans le dernier tour.
-- Course suspendue : drapeau rouge dans le HUD, voiture de securite (ou VSC) de Nuzzi, reparations et pneus neufs pour
-- chaque voiture encore en course, puis relance derriere la voiture de securite.
local red = { t = 0, stopT = {}, counted = {}, events = {}, done = false, active = false, rolled = false, repaired = {} }
local function redReset()
  red = { t = 0, stopT = {}, counted = {}, events = {}, done = false, active = false, rolled = false, repaired = {} }
  pcall(ac.store, 'gabyStrat.red', 0)
  -- appelee a chaque debut de seance, meme recommencee : ni abandon ni panne de la course d'avant
  slowReset()
  if puFailDone then pcall(physics.setEngineStallEnabled, 0, false) end
  puFailDone, puWarned = false, false
end
local function redUpdate(dt, sim)
  if not launcherCfg or tonumber(launcherCfg.REDFLAG or 0) ~= 1 or not isRaceSession() or not sim.isSessionStarted or sim.isSessionFinished then return end
  red.t = red.t + dt
  local scIdx = safetyCarIndex()
  if red.active then
    if scActive then red.sawSc = true end
    -- reparations et pneus neufs, voiture par voiture, une fois qu'elle a ralenti
    for i = 0, sim.carsCount - 1 do
      local c = ac.getCar(i)
      if c and i ~= scIdx and not red.repaired[i] and not red.counted[i] and c.speedKmh < 160 then
        red.repaired[i] = true
        local fuel = c.fuel
        pcall(physics.resetCarState, i)
        if fuel and fuel > 0 then pcall(physics.setCarFuel, i, fuel) end
      end
    end
    local over = (red.sawSc and not scActive and red.t - red.since > 15) or (not red.sawSc and red.t - red.since > 60) or red.t - red.since > 240
    if over then
      red.active = false
      pcall(ac.store, 'gabyStrat.red', 0)
      Radio.post('DIRECTION DE COURSE', 'Fin de l\'interruption. Relance de la course.')
    end
    return
  end
  if red.done then return end
  local laps = tonumber(launcherCfg.LAPS) or 0
  local leaderLap = 0
  for i = 0, sim.carsCount - 1 do
    local c = ac.getCar(i)
    if c and i ~= scIdx then
      leaderLap = math.max(leaderLap, c.lapCount)
      if not c.isInPitlane and not c.isInPit and c.speedKmh < 5 then
        red.stopT[i] = (red.stopT[i] or 0) + dt
        if red.stopT[i] > 2.5 and not red.counted[i] then red.counted[i] = true; red.events[#red.events + 1] = red.t end
      else
        red.stopT[i] = 0
      end
    end
  end
  if laps > 0 and leaderLap >= laps - 1 then return end
  local n20, n10 = 0, 0
  for _, t in ipairs(red.events) do
    if red.t - t <= 20 then n20 = n20 + 1 end
    if red.t - t <= 10 then n10 = n10 + 1 end
  end
  local go = n20 >= 4
  if not go and n10 >= 3 and not red.rolled then red.rolled = true; go = math.random() < 0.5 end
  if n10 < 3 then red.rolled = false end
  if not go then return end
  red.active, red.done, red.since, red.sawSc = true, true, red.t, false
  pcall(ac.store, 'gabyStrat.red', 1)      -- drapeau rouge dans le HUD CMRT
  pcall(ac.store, 'gabyStrat.redReq', 1)   -- Nuzzi FIA : voiture de securite (ou VSC)
  Radio.post('DIRECTION DE COURSE', 'DRAPEAU ROUGE. Course suspendue après un gros accident. Réparations et pneus neufs pour tous, relance derrière la voiture de sécurité.')
  pushEvent('Drapeau rouge (' .. n20 .. ' voitures arrêtées)')
end

local errLogged = {}
local function safeRun(name, fn, ...)
  local t0 = os.clock()
  local ok, err = pcall(fn, ...)
  local d = os.clock() - t0
  errLogged.__lua = (errLogged.__lua or 0) + d
  if d > (errLogged.__top or 0) then errLogged.__top = d; errLogged.__topName = name end
  if d > 0.02 and (errLogged.__slowN or 0) < 40 then errLogged.__slowN = (errLogged.__slowN or 0) + 1; ac.log(string.format('[F1E] lent : %s %.0f ms', name, d * 1000)) end
  if not ok and not errLogged[name] then errLogged[name] = true; ac.log('[F1E] erreur ' .. name .. ' : ' .. tostring(err)) end
  return ok
end
function script.update(dt)
  local sim = ac.getSim()
  -- diagnostic freeze : trace les saccades (image longue) avec le temps passe dans l'app et le module le plus lent
  if dt > 0.09 and (errLogged.__hitN or 0) < 60 then
    errLogged.__hitN = (errLogged.__hitN or 0) + 1
    ac.log(string.format('[F1E] saccade : image %.0f ms | app (image precedente) %.0f ms | plus lent : %s %.0f ms | depart=%s', dt * 1000, (errLogged.__lua or 0) * 1000, tostring(errLogged.__topName), (errLogged.__top or 0) * 1000, tostring(sim.isSessionStarted)))
  end
  errLogged.__lua, errLogged.__top, errLogged.__topName = 0, 0, nil
  safeRun('resume', Resume.update, dt, sim)
  if sim.isReplayActive or sim.isReplayOnlyMode then Arrivee.stop(); Terminer.stop(); Tableau.stop(); Retour.stop(); Degats.replay(); Final.stop(); Garage.stop(); safeRun('moments', Moments.update, dt, sim); return end
  if sim.isOnlineRace then return end
  safeRun('mode photo', modePhoto, dt, sim)
  if not data then loadData() end

  if sim.currentSessionIndex ~= sessionIdx then
    if dirty then saveData() end
    sessionIdx = sim.currentSessionIndex
    Stab.reset()
    Combat.reset()
    if ErsOn then pcall(Ers.reset) end
    if SetupOn then pcall(Setup.reset) end
    if ParcOn then pcall(ParcF.reset) end
    Stab.override = {}
    Stab.ageData(data)
    readLauncherConfig()
    Radio.reset()
    Team.order = 'free'
    Hud.reset()
    carState = {}
    plans = {}
    planInfo = { computed = false }
    startTyresApplied = false
    sessTyres = { applied = {}, fueled = {}, scParked = false, wc = -1, timer = 1 }
    ac.store('gabyStrat.on', 0)
    scBaseline = nil
    scArmed = false
    meteo = { loaded = false, active = false, phases = {}, laps = 0, said = {}, wc = nil, wcT = 0, changes = 0 }
    redReset()
  end

  Tour.poll()
  safeRun('place', Place.update, dt)
  safeRun('garage', Garage.update, dt, sim)
  safeRun('retour', Retour.update, dt, sim)
  if Retour.on then return end -- la course est figee : aucun autre module ne doit y toucher
  safeRun('degats', Degats.update, dt, sim, Radio)
  safeRun('trace', Trace.update, dt, sim, Direction.track.mode ~= 'green')
  safeRun('moments', Moments.update, dt, sim)
  safeRun('qualifs', Qualifs.update, dt, sim, Radio, scCarCached)
  safeRun('fin', Fin.update, dt, sim)
  safeRun('bilan', Bilan.update, dt, sim, scCarCached)
  safeRun('terminer', Terminer.update, dt, sim)
  safeRun('tableau', Tableau.update, dt, sim)
  safeRun('final', Final.update, dt, sim)

  -- course qui ne vient pas d'AC Paddock (Content Manager, partie entre potes...) : l'appli ne fait rien du tout.
  -- Nuzzis Pit App reprend la main sur les arrets des IA, pas de stabilite, bagarres, ERS, meteo ni radio du launcher.
  if not launcherCfg then
    if not errLogged.__idle then errLogged.__idle = true; ac.store('gabyStrat.present', 0); ac.store('gabyStrat.on', 0); if not Direction.cfg then pcall(ac.store, 'gabyStrat.drsLap', 0) end end
    -- course perso : l'ERS des IA est gere ici (celui de Nuzzis AI Battery Control n'est coupe que dans une partie du launcher)
    if ErsOn and Direction.cfg and isRaceSession() then pcall(Ers.update, dt, sim, { laps = (currentSession() or {}).laps or 0, sc = -1, caution = false }) end
    if Direction.cfg then
      safeRun('direction', Direction.update, dt, sim, { race = isRaceSession(), clear = true })
      pcall(ac.store, 'gabyStrat.sc', Direction.track.mode == 'vsc' and 2 or 0)
      radioCtx = { track = Direction.track, isRace = isRaceSession(), scActive = Direction.track.mode == 'vsc', scCar = -1, mate = -1, laps = (currentSession() or {}).laps or 0 }
      pcall(Radio.update, dt, sim, radioCtx)
    end
    if raceCfg then
      safeRun('enregistreur', recUpdate, dt, sim)
      if raceCfg.PENALTIES == 1 then pcall(delUpdate, sim) end
      safeRun('suspension IA', aiSuspensionUpdate, dt, sim)
      safeRun('penalites au stand', purgeUpdate, dt, sim, -1)
      safeRun('gommes', Gommes.update, dt, sim, Radio, -1)
      -- IA : anti-glisse et bagarres, comme dans les autres modes
      Stab.config.assist = raceCfg.ASSIST or 0
      safeRun('stabilite', Stab.update, dt, Stab.config.assist > 0, data, function() dirty = true end, Direction.track.mode == 'vsc', -1, isRaceSession())
      safeRun('combat', Combat.update, dt, sim, { course = isRaceSession(), neutre = Direction.track.mode == 'vsc', tenue = Direction.tient, jaune = Direction.jaune })
    end
    return
  end
  errLogged.__idle = false -- (dans errLogged : script.update est pres de la limite de 60 variables externes de LuaJIT)

  if RemoteOn then pcall(Remote.update, dt) end
  pcall(puFailUpdate, dt, sim)
  pcall(raceMultUpdate)

  -- pendant le tour de lancement, pas de drapeaux ni de VSC : tout le monde roule lentement expres
  if not Depart.on then safeRun('direction', Direction.update, dt, sim, { race = isRaceSession(), scCar = scCarCached }) end

  scTimer = scTimer + dt
  if scTimer >= 0.5 then
    scTimer = 0
    ac.store('gabyStrat.present', settings.auto and 1 or 0)
    scActive = readSafetyCar()
    pcall(ac.store, 'gabyStrat.sc', scKind)
    scCarCached = safetyCarIndex()
    if settings.auto and planInfo.active and sim.isSessionStarted and isRaceSession() then
      safeRun('ajustement', liveAdjust)
    end
  end

  -- chaque module est protege : une erreur dans l'un ne bloque plus les autres (enregistreur, strategies, radio...)
  safeRun('enregistreur', recUpdate, dt, sim)
  safeRun('meteo', meteoUpdate, dt, sim)
  safeRun('drapeau rouge', redUpdate, dt, sim)
  safeRun('suspension IA', aiSuspensionUpdate, dt, sim)
  pcall(delUpdate, sim)
  pcall(tyreLog, sim)
  safeRun('apprentissage', collect)
  Stab.config.assist = settings.assist or 1
  safeRun('stabilite', Stab.update, dt, settings.stability, data, function() dirty = true end, scActive, scCarCached, isRaceSession())
  -- bagarres des IA ; sous safety car, VSC et pendant le tour de lancement, elles restent en file
  safeRun('combat', Combat.update, dt, sim, { course = isRaceSession(), neutre = scActive or Depart.on, tenue = Direction.tient, jaune = Direction.jaune, ignore = { [scCarCached or -1] = true, [tonumber(launcherCfg.MPGHOST) or -1] = true } })
  -- ERS des IA (course seulement ; l'ancienne gestion de Nuzzi est coupee par le launcher)
  if isRaceSession() and ErsOn then
    local okE, errE = pcall(Ers.update, dt, sim, { laps = (currentSession() or {}).laps or 0, sc = scCarCached, caution = scActive })
    if not okE and not ersErrLogged then ersErrLogged = true; ac.log('[F1E] ERS : ' .. tostring(errE)) end
  end
  pcall(Hud.update, dt, sim, scCarCached)
  -- ordres au coequipier, puis radio de l'ingenieur
  if launcherCfg then
    safeRun('coequipier', Team.pollButtons, Stab)
    safeRun('coequipier', Team.update, dt, sim, Stab, scActive)
    local ss = currentSession()
    if scKind == 1 then Direction.track.mode = 'sc'; Direction.track.phase = 'on' end -- safety car physique de Nuzzi (en veille aujourd'hui)
    radioCtx = { track = Direction.track, isRace = isRaceSession(), scActive = scActive, scCar = scCarCached, mate = Team.mate, laps = (launcherCfg.LAPS and launcherCfg.LAPS > 0) and launcherCfg.LAPS or (ss and ss.laps) or 0 }
    pcall(Radio.update, dt, sim, radioCtx)
    if MicOn then pcall(Mic.update, dt) end
    if PitOn then pcall(PitClock.update, dt) end
    if ParcOn then pcall(ParcF.update, dt) end
    pcall(menuUpdate, dt)
  end
  if not Depart.on then pcall(slowCarsUpdate, dt, sim) end
  safeRun('depart lance', Depart.update, dt, sim, Radio, scCarCached) -- en dernier : ses vitesses passent avant les autres
  safeRun('tour de formation', Formation.update, dt, sim, Radio, scCarCached)
  safeRun('probleme a gerer', Pepins.update, dt, sim, Radio)
  safeRun('stands', Stands.update, dt, sim, Radio)
  safeRun('penalites au stand', purgeUpdate, dt, sim, scCarCached)
  safeRun('changement de pilote', Relais.update, dt, sim, Radio)
  -- essais libres : missions de l'ingenieur et reglages automatiques (seulement lance par le launcher)
  if SetupOn and launcherCfg then
    local ss = currentSession()
    local okS, errS = pcall(Setup.update, dt, sim, { practice = ss ~= nil and ss.type == ac.SessionType.Practice, quali = ss ~= nil and ss.type == ac.SessionType.Qualify })
    if not okS and not setupErrLogged then setupErrLogged = true; ac.log('[F1E reglages] erreur : ' .. tostring(errS)) end
  end

  if settings.auto then safeRun('pneus', manageSessionTyres, dt) end
  safeRun('gommes', Gommes.update, dt, sim, Radio, scCarCached)

  if isRaceSession() and settings.auto and not sim.isSessionStarted then
    if not planInfo.computed then safeRun('strategies', computePlans) end
    if planInfo.active and not startTyresApplied then
      safeRun('pneus de depart', applyStartTyres)
      startTyresApplied = true
    end
  end

  saveTimer = saveTimer + dt
  if dirty and saveTimer >= 30 then
    saveTimer = 0
    saveData()
  end
end

-- ---------- Fenetre ----------

local function sliderInt(label, value, min, max, fmt)
  local v, changed = ui.slider(label, value, min, max, fmt)
  if changed then return math.floor(v + 0.5), true end
  return value, false
end

local function drawStrategies()
  ui.header('Stratégies de la course')
  if not isRaceSession() then
    ui.textWrapped("Elles sont calculées au début de la course, avant le départ. En essais et en qualifs, l'appli apprend.")
    return
  end
  if planInfo.msg and planInfo.msg ~= '' then ui.textColored(planInfo.msg, ORANGE) end
  if not planInfo.computed then ui.text('Pas encore calculées.'); return end
  ui.text(string.format('%d tours  ·  perte au stand : %.0f s', planInfo.laps or 0, currentPitLoss()))
  local order = {}
  for i, _ in pairs(plans) do order[#order + 1] = i end
  table.sort(order)
  for _, i in ipairs(order) do
    local p = plans[i]
    local parts = { tyreShort(i, p.start) }
    for j = 1, #p.laps do
      parts[#parts + 1] = string.format('t.%d → %s', p.laps[j], tyreShort(i, p.tyres[j]))
    end
    ui.text(p.name .. ' : ' .. table.concat(parts, '  '))
  end
  if #events > 0 then
    ui.offsetCursorY(6)
    ui.textColored('Changements en course :', CYAN)
    for _, e in ipairs(events) do ui.text(e) end
  end
end

local function drawLearning()
  ui.header('Ce que les IA ont appris ici')
  if not data then return end
  local id = ac.getCarID(0)
  local cd = data.cars[id]
  local model = planInfo.models and planInfo.models[id]
  if not model then
    model = Brain.buildModel(compoundsOf(0), cd and cd.compounds, 50, brainSettings())
  end
  ui.text(ac.getCarName(0) or id)
  for _, m in ipairs(model) do
    local src = m.learnedPace and 'appris' or 'par défaut'
    local wear = m.learnedWear and string.format('dure %d tours', m.life) or 'durée estimée'
    ui.text(string.format('%s : %+.2f s/tour, perd %.2f s par tour d’usure, %s  (%s, %d tours vus)',
      m.name, m.offset, m.deg, wear, src, m.laps or 0))
  end
  local pl = data.pitLoss
  if pl.n >= 2 then
    ui.text(string.format('Perte au stand apprise : %.1f s (%d arrêts vus)', pl.sum / pl.n, pl.n))
  else
    ui.text(string.format('Perte au stand : %.0f s (réglage, pas encore apprise)', settings.pitLoss))
  end
  ui.offsetCursorY(4)
  if ui.button('Effacer ce qui a été appris sur ce circuit') then
    data.cars = {}
    data.pitLoss = { n = 0, sum = 0 }
    saveData()
    planInfo.computed = false
  end
end

local function drawStability(readOnly)
  ui.header('IA plus stables')
  if readOnly then
    local labels = { [0] = 'coupé', [1] = 'normal', [2] = 'fort' }
    ui.text('Anti-glisse : ' .. (settings.stability and (labels[settings.assist or 1] or 'normal') or 'coupé') .. '  (réglé dans AC F1 Edition)')
  elseif ui.checkbox('Anti-glisse : les IA rattrapent leurs glissades, prudence au 1er tour', settings.stability) then
    settings.stability = not settings.stability
  end
  if settings.stability and not readOnly then
    local labels = { [0] = 'coupée', [1] = 'normale', [2] = 'forte' }
    local v, ch = sliderInt('##assist', settings.assist or 1, 0, 2, 'Aide anti-glisse : %.0f')
    if ch then settings.assist = v end
    ui.sameLine()
    ui.text('(' .. (labels[settings.assist or 1] or '') .. ')')
  end
  if not Stab.features.grip then ui.textColored('CSP trop ancien : mode simple (les IA lèvent le pied).', ORANGE) end
  local cb = Combat.stats
  ui.text(string.format('Bagarres : %d attaques, %d réussies, %d défenses, %d contacts entre IA, %d avec toi', cb.attaques, cb.reussies, cb.defenses, cb.contacts, cb.contactsMoi))
  local st = Stab.stats
  if st.disabled then ui.textColored(st.reason, ORANGE) end
  ui.text(string.format('Cette session : %d glissades rattrapées, %d tête-à-queue', st.saves, st.spins))
  if not data then return end
  local zones, laps = Stab.topZones(data, ac.getCarID(0), 5)
  if #zones == 0 then
    ui.text(string.format('Virages pièges : pas encore assez de tours (%d sur 5).', math.floor(laps or 0)))
  else
    ui.text('Virages pièges appris sur ce circuit :')
    for _, z in ipairs(zones) do
      ui.text(string.format('  à %d %% du tour  (indice de risque : %.0f)', math.floor(z.pos + 0.5), z.risk * 100))
    end
  end
end

local function drawSettings()
  ui.header('Réglages')
  local v, ch
  v, ch = sliderInt('##pit', settings.pitLoss, 10, 40, 'Perte au stand par défaut : %.0f s')
  if ch then settings.pitLoss = v end
  if ui.checkbox('Apprendre la perte au stand pendant les courses', settings.learnPitLoss) then
    settings.learnPitLoss = not settings.learnPitLoss
  end
  v, ch = ui.slider('##wear', settings.wearLimit * 100, 30, 95, 'Usure max avant arrêt : %.0f %%')
  if ch then settings.wearLimit = v / 100 end
  v, ch = sliderInt('##var', settings.variety, 0, 20, 'Variété des stratégies : %.0f s')
  if ch then settings.variety = v end
  v, ch = sliderInt('##stops', settings.maxStops, 1, 3, 'Arrêts maximum : %.0f')
  if ch then settings.maxStops = v end
  if ui.checkbox('Règle F1 : 2 gommes sèches différentes', settings.twoCompoundRule) then
    settings.twoCompoundRule = not settings.twoCompoundRule
  end
  if ui.checkbox('Profiter des safety cars et VSC pour s’arrêter', settings.scStops) then
    settings.scStops = not settings.scStops
  end
  if settings.scStops then
    v, ch = sliderInt('##scw', settings.scWindow, 2, 15, '... si l’arrêt prévu est dans %.0f tours ou moins')
    if ch then settings.scWindow = v end
  end
  if isRaceSession() and not ac.getSim().isSessionStarted then
    ui.offsetCursorY(4)
    if ui.button('Recalculer les stratégies') then
      planInfo.computed = false
      startTyresApplied = false
    end
  end
end

-- widgets AC F1 Edition (fenetres sans cadre, a placer dans l'ecran)
function script.windowBoard(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  local pen = 0
  local p = ac.load and ac.load('gabyStrat.pen')
  if type(p) == 'string' then pen = tonumber(p:match('|(%d+)') or '0') or 0 end
  local all = {}
  local pa = ac.load and ac.load('gabyStrat.penAll')
  if type(pa) == 'string' then for i, v in pa:gmatch('(%d+):(%d+)') do all[tonumber(i)] = tonumber(v) end end
  Hud.leaderboard(ac.getSim(), scCarCached, scActive and scKind or 0, pen, all)
end
function script.windowRadio(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  Radio.seen()
  Hud.radio(Radio.current, Radio.clock(), Radio.speaking(), MicOn and Mic.state or nil)
  pcall(Place.window, 'radiotv', 'RADIO')
end
function script.windowStrat(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  local ss = currentSession()
  Hud.strategy(ac.getSim(), (launcherCfg and launcherCfg.LAPS and launcherCfg.LAPS > 0) and launcherCfg.LAPS or (ss and ss.laps) or 0)
end

function script.windowObjectifs(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  if ObjOn then
    if SetupOn then Objs.setup = Setup end
    local ok, e = pcall(Objs.draw)
    if not ok then ui.text('Erreur : ' .. tostring(e)) end
    pcall(Place.window, 'objectifs', 'OBJECTIFS')
  end
end

-- aussi dans un replay ouvert sans course : pas de condition sur launcherCfg
function script.windowMoments(dt)
  local ok, e = pcall(Moments.draw)
  if not ok then ui.text('Erreur : ' .. tostring(e)) end
end

function script.windowPit(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  if PitOn then pcall(PitClock.draw) end
  pcall(Place.window, 'pit', 'CHRONO STANDS')
end

function script.windowMic(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  if MicOn then
    local ok, e = pcall(Mic.draw)
    if not ok then ui.textColored('Erreur : ' .. tostring(e), rgbm(1, 0.4, 0.4, 1)) end
  else ui.text('Module vocal absent : ' .. tostring(Mic)) end
end

function script.windowSetup(dt)
  if not launcherCfg then return end -- rien hors d'une partie AC Paddock
  if SetupOn then pcall(Setup.draw) else ui.text('Module de réglages absent') end
end

function script.windowTeam(dt)
  -- pas de coequipier (partie sans carriere, endurance...) : la fenetre ne s'affiche pas du tout
  if not launcherCfg or Team.mate == nil or Team.mate < 0 then return end
  Team.window(Stab)
  pcall(Place.window, 'team', 'COÉQUIPIER')
end

Team.initButtons()
if MicOn then pcall(Mic.init, Radio) end
if MicOn then Mic.team = Team; Mic.stab = Stab end
if MicOn then Team.aiReply = Mic.mateReply end

function script.windowMain(dt)
  ui.textColored('Stratégie IA ' .. VERSION, CYAN)
  Retour.settings()
  if not launcherCfg then
    ui.textWrapped('Cette course n\'a pas été lancée par AC Paddock : l\'appli reste en veille (aucune règle, aucun widget, Nuzzis Pit App gère les arrêts des IA).')
    return
  end
  if launcherCfg then
    -- partie lancee par AC F1 Edition : affichage seul, aucune decision a prendre
    ui.textWrapped('Tout est automatique (AC F1 Edition) : chaque IA choisit ses pneus et ses arrêts, et les adapte en course (usure, voiture de sécurité). Rien à régler ici.')
    if not ac.isLuaAppRunning('Nuzzis_Pit_App') then
      ui.textColored('Nuzzis Pit App ne tourne pas : les IA ne pourront pas s’arrêter.', ORANGE)
    end
    ui.separator()
    drawStrategies()
    ui.separator()
    drawStability(true)
    return
  end
  if ui.checkbox('Mode auto : les IA choisissent leurs pneus et leurs arrêts', settings.auto) then
    settings.auto = not settings.auto
    if settings.auto then
      planInfo.computed = false
      startTyresApplied = false
    else
      ac.store('gabyStrat.on', 0)
    end
    ac.store('gabyStrat.present', settings.auto and 1 or 0)
  end
  if not settings.auto then
    ui.textWrapped('Mode manuel : c’est la stratégie réglée dans Nuzzis Pit App qui s’applique.')
  end
  if not ac.isLuaAppRunning('Nuzzis_Pit_App') then
    ui.textColored('Nuzzis Pit App ne tourne pas : les IA ne pourront pas s’arrêter.', ORANGE)
  end
  ui.separator()
  drawStrategies()
  ui.separator()
  drawLearning()
  ui.separator()
  drawStability()
  ui.separator()
  drawSettings()
end
