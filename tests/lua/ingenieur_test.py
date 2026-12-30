# -*- coding: utf-8 -*-
"""Fait tourner le vrai code de l'ingenieur (radio.lua + ingenieur.lua) dans LuaJIT, avec une course simulee."""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')

MOCK = r'''
math.randomseed(7)
package.path = APP .. '/?.lua;' .. package.path
STORE, CARS, POSTS, HTTP = {}, {}, {}, {}
-- les voix sont enregistrees chez chaque joueur : ici, une liste d'essai
do local ouvrir = io.open; io.open = function(p, m) return ouvrir(p:find('/voice/index.ini', 1, true) and APP .. '/../../tests/lua/voix_index.ini' or p, m) end end
SIM = { carsCount = 0, currentSessionIndex = 0, isSessionStarted = true, trackLengthM = 5000, rainWetness = 0, sessionTimeLeft = 0 }
SESSION = { type = 3, laps = 0 }
TYRES = { [0] = 'S', 'M', 'H', 'I', 'W' }
NAMES = {}
CORNERS = {}
-- comme les objets de CSP : lire un champ inconnu est une erreur
local function strict(t, what) return setmetatable(t, { __index = function(_, k) error('champ inconnu ' .. what .. '.' .. tostring(k)) end }) end
ac = { FolderID = { ACAppsLua = 1 }, SessionType = { Practice = 1, Qualify = 2, Race = 3 }, AudioEvent = {} }
function ac.getFolder() return APP .. '/..' end
function ac.getSim() return SIM end
function ac.getCar(i) return CARS[i] end
function ac.getSession() return SESSION end
function ac.getDriverName(i) return NAMES[i] end
function ac.getTyresName(_, k) return TYRES[k] end
function ac.getTrackSectorName(p) return CORNERS[math.floor(p * 10)] or '' end
function ac.store(k, v) STORE[k] = v end
function ac.load(k) return STORE[k] end
function ac.log(m) LOGS = (LOGS or '') .. m .. '\n' end
function ac.getAudioVolume() return 1 end
function ac.setAudioVolume() end
PLAYED = {}
function ac.AudioEvent.fromFile(o) PLAYED[#PLAYED + 1] = o.filename; return { start = function() end, stop = function() end, dispose = function() end } end
JSON = { stringify = function(t) return t end, parse = function(t) return t end }
web = { post = function(url, h, body, cb) HTTP[#HTTP + 1] = { url = url, body = body, cb = cb } end }
function car(i, name, pos)
  NAMES[i] = name
  CARS[i] = strict({ racePosition = pos, lapCount = 0, splinePosition = 0.5, speedKmh = 200, isInPitlane = false, isInPit = false, isRetired = false, isConnected = true, isRaceFinished = false,
    bestLapTimeMs = 0, previousLapTimeMs = 0, isLastLapValid = true, compoundIndex = 1, fuel = 60, fuelPerLap = 2, brake = 0, acceleration = { x = 0 }, position = { x = 0, y = 0, z = i * 100 }, look = { x = 0, y = 0, z = 1 }, drsPresent = true,
    damage = { [0] = 0, 0, 0, 0 }, wheels = { [0] = { tyreWear = 0, isBlown = false }, { tyreWear = 0, isBlown = false }, { tyreWear = 0, isBlown = false }, { tyreWear = 0, isBlown = false } } }, 'car')
  SIM.carsCount = math.max(SIM.carsCount, i + 1)
end
R = require('radio')
ING = require('ingenieur')
R.journal = false
local post = R.post
function R.post(who, text) POSTS[#POSTS + 1] = text; post(who, text) end
CTX = { isRace = true, scActive = false, scCar = -1, mate = -1, laps = 20, track = { mode = 'green', yellows = {} } }
function run(s) for _ = 1, math.floor(s * 20 + 0.5) do R.update(0.05, SIM, CTX) end end
function lap(ms) for i = 0, SIM.carsCount - 1 do CARS[i].lapCount = CARS[i].lapCount + 1; CARS[i].previousLapTimeMs = ms or 90000 end end
function wear(i, w) for k = 0, 3 do CARS[i].wheels[k].tyreWear = w end end
function said() local t = table.concat(POSTS, '\n'); POSTS = {}; return t end
function grid() car(0, 'Alex Test', 3); car(1, 'Lewis Hamilton', 2); car(2, 'Jenson Button', 4); car(3, 'Fernando Alonso', 1); R.level = 2 end
'''

def monde(code=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True)
    L.execute('APP = [[' + APP + ']]')
    L.execute(MOCK); L.execute('grid()'); L.execute(code)
    return L

def dit(L, code):
    L.execute(code)
    t = L.eval('said()')
    err = L.eval('R.ingErr')
    assert not err, L.eval('LOGS')
    return t

TESTS = []
def test(f): TESTS.append(f); return f

@test
def vsc_jamais_appelee_safety_car():
    L = monde('run(1); said()')
    t = dit(L, "CTX.track = { mode = 'vsc', phase = 'on', label = 'VSC', limit = 140, yellows = {} }; run(4)")
    assert 'VSC' in t or 'Virtual' in t, t
    assert '140' in t, t
    t += dit(L, "run(20)")
    assert 'fin de ce tour' not in t and 'Safety car déployée' not in t and 'rentre' not in t, t
    t = dit(L, "CTX.track.phase = 'ending'; run(3)")
    assert 'VSC' in t and 'tour' not in t, t
    t = dit(L, "CTX.track = { mode = 'green', yellows = {} }; run(12)")
    assert 'vert' in t or 'Fin' in t, t
    assert 'safety car' not in t.lower(), t

@test
def ancien_etat_sans_direction_de_course():
    L = monde("CTX.track = nil; run(1); said()")
    t = dit(L, "CTX.scActive = true; STORE['gabyStrat.sc'] = 2; run(4)")
    assert 'VSC' in t or 'Virtual' in t, t
    t = dit(L, "CTX.scActive = false; STORE['gabyStrat.sc'] = 0; run(10)")
    assert 'VSC' in t and 'rentre' not in t, t

@test
def vraie_safety_car():
    L = monde('run(1); said()')
    assert 'afety car' in dit(L, "CTX.track = { mode = 'sc', phase = 'on', yellows = {} }; run(3)")
    assert 'fin d' in dit(L, "CTX.track.phase = 'ending'; run(12)")
    assert 'vert' in dit(L, "CTX.track = { mode = 'green' }; run(12)")

@test
def fcy_en_endurance():
    L = monde('run(1); said()')
    t = dit(L, "CTX.track = { mode = 'vsc', phase = 'on', label = 'FCY', limit = 80, yellows = {} }; run(4)")
    assert 'Full course yellow' in t and '80' in t and 'VSC' not in t, t
    assert 'Full course yellow terminée' in dit(L, "CTX.track = { mode = 'green', yellows = {} }; run(12)")

@test
def jaune_en_essais_avec_endroit():
    L = monde("CTX.isRace = false; SESSION.type = 1; run(12); said()")
    t = dit(L, "CTX.track.yellows = { { id = 1, s = 0.3, sector = 1, turn = 10, cars = { 2 } } }; run(3)")
    assert 'jaune' in t.lower() and 'secteur 1, virage 10.' in t and 'Button est arrêté' in t, t
    t = dit(L, "run(20)")
    assert t == '', t
    t = dit(L, "CTX.track.yellows = {}; run(12)")
    assert 'secteur 1' in t and ('dégagé' in t or 'vert' in t), t

@test
def jaune_nomme_juste_devant():
    L = monde("CTX.isRace = false; SESSION.type = 2; run(12); said()")
    t = dit(L, "CTX.track.yellows = { { id = 4, s = 0.6, sector = 3, name = \"L'Épingle\", cars = { 1, 2 } } }; run(3)")
    assert "secteur 3, L'Épingle." in t and ('devant toi' in t or 'lève le pied' in t), t
    # deuxieme passage : rappel
    t = dit(L, "CARS[0].splinePosition = 0.0; run(26); CARS[0].splinePosition = 0.52; run(3)")
    assert 'tu arrives sur le drapeau jaune' in t, t

@test
def jaune_lointain_en_course_se_tait_puis_previent():
    L = monde("run(1); said()")
    t = dit(L, "CTX.track.yellows = { { id = 9, s = 0.3, sector = 1, cars = { 2 } } }; run(5)")
    assert 'jaune' not in t.lower(), t
    t = dit(L, "CARS[0].splinePosition = 0.1; run(4)")
    assert 'jaune' in t.lower(), t

@test
def jaune_avale_par_une_vsc():
    L = monde("CTX.isRace = false; run(12); said(); CTX.isRace = true; run(5); said()")
    t = dit(L, "CTX.track.yellows = { { id = 1, s = 0.55, sector = 2, cars = { 2 } } }; CTX.track.mode = 'vsc'; run(5); CTX.track.yellows = {}; run(10)")
    assert 'jaune' not in t.lower() and 'secteur' not in t and 'dégagé' not in t, t

@test
def pas_de_duel_sous_neutralisation():
    L = monde("run(1); lap(); run(30); said(); CTX.track = { mode = 'vsc', phase = 'on', yellows = {} }; run(5); said()")
    t = dit(L, "CARS[0].racePosition = 2; CARS[1].racePosition = 3; for _ = 1, 4 do lap(); run(30) end")
    assert t == '', t

@test
def pas_de_drs_si_la_categorie_n_en_a_pas():
    L = monde("STORE['gabyStrat.drsLap'] = 999; run(1)")
    # Hamilton 0,5 s devant : les deux voitures parcourent la piste
    t = dit(L, """for n = 1, 5 do for k = 0, 199 do
      CARS[1].splinePosition = ((k + 1) % 200) / 200; CARS[0].splinePosition = k / 200; run(0.5)
      if k == 198 then lap() end end end""")
    assert 'Hamilton' in t, t
    assert 'DRS' not in t, t

@test
def place_gagnee_grace_a_un_arret():
    L = monde("run(1); lap(); run(40); said()")
    t = dit(L, "CARS[1].isInPitlane = true; run(2); CARS[1].racePosition = 3; CARS[0].racePosition = 2; run(25)")
    assert 'manœuvre' not in t and 'dépassement' not in t and 'Hamilton' in t, t
    assert 'P2' in t, t

@test
def vrai_depassement():
    L = monde("run(1); lap(); run(40); said()")
    t = dit(L, "CARS[1].racePosition = 3; CARS[0].racePosition = 2; run(25)")
    assert 'P2' in t and 'stand' not in t, t

@test
def bon_arret_seulement_si_arret():
    L = monde("run(1); lap(); run(40); said()")
    t = dit(L, "CARS[0].isInPitlane = true; run(8); CARS[0].isInPitlane = false; run(12)")
    assert 'arrêt.' not in t.lower() and 'Arrêt propre' not in t, t
    t = dit(L, "run(30); CARS[0].isInPitlane = true; CARS[0].speedKmh = 0; run(8); CARS[0].isInPitlane = false; CARS[0].speedKmh = 200; run(12)")
    assert 'rrêt' in t and 'P3' in t, t

@test
def penalites_dites():
    L = monde("STORE['gabyStrat.msg'] = '4|LIMITES DE PISTE 1/3'; run(3)")
    assert 'avertissement' not in L.eval('said()')
    assert 'Deuxième avertissement' in dit(L, "STORE['gabyStrat.msg'] = '5|LIMITES DE PISTE 2/3'; run(5)")
    assert 'Dix secondes' in dit(L, "STORE['gabyStrat.msg'] = '6|CONTACT · +10 s'; run(12)")
    assert 'dix secondes' in dit(L, "STORE['gabyStrat.msg'] = '7|PÉNALITÉ · +10 s'; run(12)")
    assert 'même type' in dit(L, "STORE['gabyStrat.msg'] = \"8|MÊME TYPE DE PNEU : +30 s À L'ARRIVÉE\"; run(12)")

@test
def essence_selon_ravitaillement():
    L = monde("run(1); lap(); lap(); lap(); run(40); said(); CARS[0].fuel = 10")
    assert 'conomise' in dit(L, "run(15)") 
    L = monde("R.cfg = { REFUEL = 1 }; CTX.laps = 0; SIM.sessionTimeLeft = 3000000; run(1); lap(); lap(); lap(); run(40); said(); CARS[0].fuel = 6")
    t = dit(L, "run(15)")
    assert "3 tours d'essence" in t and 'ravitailler' in t and 'conomise' not in t, t

@test
def pneus_qui_tiendront():
    L = monde("CTX.laps = 10; run(1); lap(); run(10); for n = 1, 6 do lap(); wear(0, n * 0.095); run(15) end")
    t = L.eval('said()')
    assert 'iront au bout' in t and 'box' not in t.lower(), t

@test
def multi_classes():
    L = monde("""car(4, 'Pilote Hyper', 5); R.cfg = { CLS = 'BAABA' }; CTX.laps = 0; SIM.sessionTimeLeft = 3000000
      run(1); lap(); run(20)""")
    t = L.eval('said()')
    # Alonso (P1) est la seule autre voiture de la classe B devant : on est P2 de la classe
    assert 'P2 dans ta classe' in t, t

@test
def qualif_position_et_ecart():
    L = monde("CTX.isRace = false; SESSION.type = 2; CARS[3].bestLapTimeMs = 89700; run(12); lap(); run(3); said()")
    t = dit(L, "lap(90000); CARS[0].bestLapTimeMs = 90000; run(6)")
    assert 'P2' in t and 'Alonso devant à 0,3 s' in t, t
    t = dit(L, "run(10); lap(90400); run(15)")
    assert "0,4 s" in t and 'amélioration' in t, t

@test
def annonce_perimee_jamais_dite():
    # une VSC qui finit avant que le message parte : rien sur la VSC en cours
    L = monde("run(1); R.push(4, 'Occupe.', nil); run(0.1); said()")
    t = dit(L, "CTX.track = { mode = 'vsc', phase = 'on', yellows = {} }; run(0.4); CTX.track = { mode = 'green', yellows = {} }; run(8)")
    assert 'Respecte' not in t and 'garde sa position' not in t, t

@test
def drapeaux_du_hud_pas_en_double():
    L = monde("STORE['gabyStrat.cmrt'] = '1:CMRT_EXT_race_start'; run(2); said()")
    assert dit(L, "STORE['gabyStrat.cmrt'] = '2:CMRT_EXT_yellow_flag;3:CMRT_EXT_green_flag'; run(8)") == ''

@test
def voix_preparee_par_le_launcher():
    L = monde("CORNERS[3] = \"L'Épingle\"; CORNERS[5] = 'T5'; car(1, 'Inconnu Zzyzx', 2); CTX.isRace = false; run(6)")
    assert L.eval("HTTP[1].url").endswith('/api/voix/preparer'), L.eval('HTTP[1].url .. tostring(HTTP[1].body.text)')
    textes = list(L.eval("HTTP[1].body.texts").values())
    assert "L'Épingle" in textes and 'Zzyzx' in textes and '12' in textes and 'virage' in textes and 'T5' not in textes
    assert 'Drapeau jaune, prudence.' not in textes      # deja enregistree avec l'appli
    # tout est pret : la phrase complete sort des fichiers, sans appel en direct
    L.execute("""local r = {}; for _, t in ipairs(HTTP[1].body.texts) do r[#r + 1] = { text = t, wav = 'C:/mots/' .. #r .. '.wav', dur = 0.5 } end
      HTTP[1].cb(nil, { body = { ready = r, left = 0 } }); run(12); HTTP = {}; PLAYED = {}
      CTX.track.yellows = { { id = 1, s = 0.6, sector = 3, turn = 10, name = "L'Épingle", cars = { 1 } } }; run(9)""")
    assert L.eval('#HTTP') == 0, L.eval('HTTP[1] and HTTP[1].url')
    assert L.eval('#PLAYED') >= 8, L.eval('#PLAYED')

@test
def drapeau_bleu_seulement_si_quelqu_un_arrive():
    B = "STORE['gabyStrat.cmrt'] = '%d:CMRT_EXT_blue_flag'; run(8)"
    L = monde("STORE['gabyStrat.cmrt'] = '1:CMRT_EXT_race_start'; run(2); said(); CARS[0].lapCount = 5; for i = 1, 3 do CARS[i].lapCount = 5 end")
    assert dit(L, B % 2) == ''                                              # drapeau affiche par AC, personne a un tour d'avance
    assert dit(L, "CARS[3].lapCount = 6; CARS[3].splinePosition = 0.52; " + B % 3) == ''   # le leader vient de passer
    assert dit(L, "CARS[3].splinePosition = 0.3; " + B % 4) == ''          # il est a un kilometre
    assert 'bleu' in dit(L, "CARS[3].splinePosition = 0.48; " + B % 5)      # il est la
    assert dit(L, "CTX.isRace = false; run(30); said(); " + B % 6) == ''

@test
def spotter_verifie_les_positions():
    S = "PLAYED = {}; STORE['gabyStrat.cmrt'] = '%d:CMRT_EXT_%s'; run(3)"
    n = lambda L, k, nom, avant='': (L.execute(avant + ';' + S % (k, nom)), L.eval('#PLAYED'))[1]
    L = monde("STORE['gabyStrat.cmrt'] = '1:CMRT_EXT_left_1;2:CMRT_EXT_left_2'; PLAYED = {}; run(3)")
    assert L.eval('#PLAYED') == 0                      # deja passe quand la seance commence
    assert n(L, 3, 'left_1') == 0                      # personne a cote
    assert n(L, 4, 'left_clear') == 0                  # rien annonce, donc rien a degager
    assert n(L, 5, 'left_1', "CARS[1].position.x = 3; CARS[1].position.z = 2") == 1
    assert n(L, 6, 'still_there') == 0 and n(L, 7, 'hold') == 0
    assert n(L, 8, 'left_clear') == 0                  # il est encore la
    assert n(L, 9, 'left_clear', "CARS[1].position.z = 40") == 1
    assert n(L, 10, 'left_1', "CARS[1].position.z = 2; CARS[1].isInPitlane = true") == 0
    assert n(L, 11, 'left_1', "CARS[1].isInPitlane = false; R.level = 0") == 0

# deux voitures qui roulent : v(s) = vitesse en m/s selon l'endroit, retard en secondes de la voiture 1
ROULE = '''
  SIM.carsCount = 2; CTX.isRace = false; SESSION.type = 1; CARS[0].splinePosition = 0; CARS[1].splinePosition = 0
  function roule(s, v0, v1) for _ = 1, s * 20 do for i, v in pairs({ [0] = v0, v1 }) do
    local c = CARS[i]; local x = v(c.splinePosition); c.speedKmh = x * 3.6; c.splinePosition = (c.splinePosition + x * 0.05 / SIM.trackLengthM) % 1 end; run(0.05) end end
  function virages(s) return (s * 5) % 1 < 0.75 and 85 or 18 end   -- lignes droites a 306 km/h, epingles a 65 km/h
  function lent(s) return 30 end
  function arret() return 0.001 end
'''

@test
def voiture_rapide_pas_annoncee_dans_les_epingles():
    # meme rythme, 3 secondes derriere : elle va plus vite que toi a chaque epingle mais ne te rattrape jamais
    L = monde(ROULE + "roule(3, virages, arret); said()")
    t = dit(L, "roule(120, virages, virages)")
    assert 'derrière' not in t, t

@test
def voiture_rapide_annoncee_si_elle_te_rattrape():
    L = monde(ROULE + "roule(20, lent, arret); said()")
    t = dit(L, "roule(12, lent, function() return 80 end)")
    assert t.count('plus rapide derrière') == 1, t
    t = dit(L, "roule(40, lent, function() return 80 end)")     # elle est passee
    assert 'plus rapide derrière' not in t, t

@test
def personne_derriere_plus_annonce_quand_il_n_y_est_plus():
    L = monde("run(1); said(); R.push(3, 'Occupe.', nil); run(0.1); said()")
    # collee au passage de la ligne, puis elle sort de la piste avant que la phrase parte
    t = dit(L, """for n = 1, 3 do for k = 0, 199 do CARS[0].splinePosition = ((k + 1) % 200) / 200; CARS[2].splinePosition = k / 200; run(0.5)
      if n < 3 and k == 199 then lap() end end end; said(); lap(); run(0.05); CARS[2].isInPitlane = true; run(15)""")
    assert 'Button' not in t or 'arrête' in t, t

@test
def important_seulement_ne_bavarde_pas():
    L = monde("R.level = 1; run(1); lap(); run(40); CARS[1].racePosition = 3; CARS[0].racePosition = 2; run(30); for n = 1, 4 do lap(89000 - n * 100); run(60) end")
    assert L.eval('said()') == ''
    assert 'VSC' in dit(L, "CTX.track = { mode = 'vsc', phase = 'on', label = 'VSC', yellows = {} }; run(4)").replace('Virtual safety car', 'VSC')

@test
def phrase_entiere_d_un_seul_souffle():
    prep = "R.level = 2; run(1); HTTP = {}; PLAYED = {}; R.push(3, { { f = 'half' }, { f = 'you_are' }, { p = 3 }, { x = '.' } }, nil); run(1)"
    L = monde(prep)
    assert L.eval('#PLAYED') == 0 and L.eval('HTTP[1].body.sansSecours') is True
    L.execute("HTTP[1].cb(nil, { body = { wav = 'C:/reply_0.wav', dur = 2 } }); run(4)")
    assert L.eval('PLAYED[2]') == 'C:/reply_0.wav' and L.eval('#PLAYED') == 3, L.eval('#PLAYED')
    L = monde(prep + "; HTTP[1].cb(nil, { body = { error = 'x' } }); run(8)")     # pas d'Internet : morceaux enregistres
    assert L.eval('#PLAYED') == 5, L.eval('#PLAYED')
    L = monde(prep + "; run(10)")                                                  # pas de reponse
    assert L.eval('#PLAYED') == 5, L.eval('#PLAYED')

@test
def voix_en_direct_si_pas_prete():
    L = monde("run(1); HTTP = {}; R.tell(3, 'Tour en 1:23,456. Encore 2 tours.'); run(1)")
    assert L.eval('HTTP[1].body.text') == 'Tour en 1 minute 23 et 4 dixièmes. Encore 2 tours.', L.eval('HTTP[1].body.text')

@test
def questions():
    L = monde("run(1); said()")
    for q in ('gaps', 'tyres', 'fuel', 'mate', 'box', 'weather', 'check', 'flags'):
        t = dit(L, "R.request('%s', CTX); run(8)" % q)
        assert t, q
    assert L.eval('ING.trackText()') == 'piste verte, aucun drapeau'
    L.execute("CTX.track = { mode = 'vsc', phase = 'on', yellows = {} }; run(1)")
    assert 'aucune voiture de sécurité' in L.eval('ING.trackText()')

@test
def micro_reponses_simples_et_donnees_ia():
    L = monde("""rgbm = function() end; vec2 = rgbm; setTimeout = function() end; SIM.rainIntensity = 0; SIM.ambientTemperature = 20; SIM.roadTemperature = 30
      M = require('mic'); M.radio = R; M.cfg = { ENG_AI = 0, CAT = 'endurance', CLS = 'BAAB' }; R.cfg = M.cfg; run(1); said()""")
    assert 'secteur 2' in dit(L, "CTX.track.yellows = { { id = 1, s = 0.45, sector = 2, cars = { 2 } } }; M.ask('il y a un drapeau ?'); run(8)")
    assert 'P2' in dit(L, "run(10); M.ask('ma position'); run(8)")      # deuxieme de sa classe
    assert '20 tours' in dit(L, "SESSION.laps = 20; M.ask('combien de tours ?'); run(8)")
    assert 'Hamilton' in dit(L, "M.ask('où est Hamilton'); run(8)")
    L.execute("HTTP = {}; CTX.track = { mode = 'vsc', phase = 'on', yellows = {} }; run(1); HTTP = {}; M.cfg.ENG_AI = 1; M.ask('je fais quoi ?')")
    f = L.eval("HTTP[1].body.facts")
    assert 'virtual safety car (aucune voiture de sécurité en piste)' in f and "pas disponible, n'en parle pas" in f and 'interdit' in f, f

GRILLE = "for i = 0, 3 do CARS[i].speedKmh = 0 end; SIM.isSessionStarted = false; "
@test
def briefing_sur_la_grille_sans_internet():
    t = dit(monde("R.level = 1"), GRILLE + "run(15)")
    assert 'Tu pars P3' in t and 'Piste sèche' in t, t
    assert t.count('Tu pars') == 1, t
    t = dit(monde("SIM.rainWetness = 0.3"), GRILLE + "run(15)")
    assert 'mouillée' in t and 'sèche' not in t, t
    assert 'Tu pars' not in dit(monde(), "run(15)")                        # deja lance : trop tard pour un briefing
    assert 'Tu pars' not in dit(monde("CTX.isRace = false; SESSION.type = 2"), GRILLE + "run(15)")

@test
def bilan_apres_l_arrivee_sans_internet():
    dep = GRILLE + "run(15); SIM.isSessionStarted = true; for i = 0, 3 do CARS[i].speedKmh = 200 end; run(2); lap(); run(3); said(); "
    fin = "CARS[0].racePosition = %d; CARS[%d].racePosition = 3; CARS[0].isRaceFinished = true; run(30)"
    t = dit(monde(), dep + fin % (1, 3))
    assert '2 places gagnées' in t, t
    t = dit(monde(), dep + fin % (2, 1))
    assert 'Une place gagnée' in t, t
    t = dit(monde("R.level = 1"), dep + fin % (1, 3))
    assert 'gagnées' not in t, t                                            # radio « important » : le resultat suffit

@test
def arrivee_avec_des_tours_de_retard():
    # vu en jeu : a deux tours du vainqueur, le jeu donne P3 en passant la ligne alors que le classement final dit P8
    L = monde('run(1); said()')
    t = dit(L, """Bilan = { ranking = function() return { { i = 3, n = 1 }, { i = 1, n = 2 }, { i = 0, n = 8 } } end }
        CARS[0].racePosition = 3; CARS[0].isRaceFinished = true; run(30)""")
    assert 'podium' not in t.lower() and 'P8' in t, t

@test
def pas_de_dernier_tour_quand_la_course_est_finie():
    # vu en jeu : avec un tour de retard, « Dernier tour » etait dit en passant l'arrivee (le jeu compte le tour une image avant de finir la course)
    for tete, annonce in ((20, False), (19, True)):
        L = monde('CTX.laps = 20; CARS[0].lapCount = 18; for i = 1, 3 do CARS[i].lapCount = 19 end; run(1); said()')
        t = dit(L, "for i = 1, 3 do CARS[i].lapCount = %d end; CARS[0].lapCount = 19; run(15)" % tete)
        assert ('ernier tour' in t) == annonce, (tete, t)

@test
def question_connue_sans_attendre_l_ia():
    L = monde("""rgbm = function() end; vec2 = rgbm; setTimeout = function() end; SIM.rainIntensity = 0; SIM.ambientTemperature = 20; SIM.roadTemperature = 30
      M = require('mic'); M.radio = R; M.cfg = { ENG_AI = 1, CAT = 'f1', CLS = '' }; R.cfg = M.cfg; run(1); said(); HTTP = {}""")
    n = "(function() local n = 0; for _, h in ipairs(HTTP) do if h.url:find('/api/engineer') then n = n + 1 end end; return n end)()"
    assert dit(L, "M.ask('mes pneus ?'); run(8)") and L.eval(n) == 0
    L.execute("M.ask('je fais quoi maintenant ?')")
    assert L.eval(n) == 1
    # le service ne repond pas deux fois : on n'attend plus dessus
    L.execute("for _ = 1, 3 do for _, h in ipairs(HTTP) do if h.cb and h.url:find('/api/engineer') then h.cb('panne'); h.cb = nil end end; M.ask('raconte moi un truc') end")
    assert L.eval(n) == 2, L.eval(n)

@test
def avec_la_vraie_direction_de_course():
    # direction.lua decide, l'ingenieur raconte : une IA arretee en essais, puis un gros blocage en course
    prep = """
      local rien = function() end
      physics = setmetatable({}, { __index = function() return rien end })
      ac.FlagType = { None = 0, Start = 1, Caution = 2 }; ac.SpawnSet = { Pits = 1 }; ac.isLuaAppRunning = function() return false end; ac.setMessage = rien; ac.onSessionStart = rien
      for i = 0, 3 do CARS[i].isActive = true; CARS[i].wheelsOutside = 0; CARS[i].isAIControlled = i > 0; CARS[i].splinePosition = 0.1 + i * 0.01 end
      SIM.isPaused = false; SIM.isReplayActive = false; SIM.leaderLapCount = 3; SIM.lapSplits = {}; SESSION.isTimedRace = false; SESSION.durationMinutes = 60; SESSION.laps = 20
      D = require('direction'); D.configure({ VSC = 1, CAT = 'f1' }); CTX.track = nil
      function tour(s) for _ = 1, s * 20 do D.update(0.05, SIM, { race = CTX.isRace, scCar = -1, clear = false }); CTX.track = D.track; R.update(0.05, SIM, CTX) end end"""
    L = monde(prep + "; CTX.isRace = false; SESSION.type = 1; CORNERS[7] = 'Turn 10 - Epingle'; tour(12); said()")
    t = dit(L, "CARS[2].splinePosition = 0.75; tour(1); CARS[2].speedKmh = 0; tour(6)")
    assert 'secteur 3, virage 10, Epingle.' in t and 'Button est arrêté' in t and 'VSC' not in t, t
    t = dit(L, "CARS[2].speedKmh = 200; tour(12)")
    assert 'secteur 3' in t and 'arrêté' not in t, t
    L = monde(prep + "; tour(60); said()")
    t = dit(L, "for i = 1, 3 do CARS[i].splinePosition = 0.75; CARS[i].speedKmh = 0 end; tour(15)")
    assert ('VSC' in t or 'Virtual' in t) and 'Limite à' in t, t
    t = dit(L, "for i = 1, 3 do CARS[i].speedKmh = 200 end; tour(50)")
    assert 'VSC' in t and 'rentre' not in t and 'afety car à la fin' not in t, t
    assert t.count('VSC') == 2, t      # « se termine », puis « terminee »

@test
def familles_de_phrases_existantes():
    import re
    ph = set(re.findall(r'^\s*([a-z0-9_]+)\s*=\s*"', open(APP + '/phrases.lua', encoding='utf8').read(), re.M))
    fam = {re.sub(r'_\d+$', '', k) for k in ph}
    src = open(APP + '/ingenieur.lua', encoding='utf8').read()
    for bloc in re.findall(r"\{ f = ([^{}]*?) \}", src):
        for k in re.findall(r"'([a-z][a-z0-9_]*)'", re.sub(r"[=~]= '[^']*'", '', bloc)):
            assert k in fam or k in ('sect', 'pen_warn'), k
    for bloc in re.findall(r"any = \{([^}]*)\}", src):
        for k in re.findall(r"'([a-z0-9_]+)'", bloc): assert k in ph, k

@test
def longue_course_sans_erreur_ni_bavardage():
    L = monde("""R.level = 1; TOTAL = 0
      for n = 1, 20 do
        for k = 0, 89 do
          for i = 0, 3 do CARS[i].splinePosition = (k / 90 + 0.004 * (4 - CARS[i].racePosition)) % 1 end
          if k == 88 then lap() end
          run(1)
        end
        wear(0, n * 0.03); CARS[0].fuel = 60 - 2 * n
        if n == 8 then CTX.track = { mode = 'vsc', phase = 'on', yellows = {} } end
        if n == 9 then CTX.track = { mode = 'green', yellows = {} } end
      end
      CARS[0].isRaceFinished = true; run(5)""")
    assert not L.eval('R.ingErr'), L.eval('LOGS')
    n = L.eval('#POSTS'); t = L.eval('said()')
    assert n < 15, (n, t)
    assert 'podium' in t.lower(), t
    if '-v' in sys.argv: print(t)

ko = 0
for f in TESTS:
    try: f(); print('ok  ', f.__name__)
    except Exception: ko += 1; print('KO  ', f.__name__); traceback.print_exc()
print(len(TESTS) - ko, '/', len(TESTS))
sys.exit(1 if ko else 0)
