# -*- coding: utf-8 -*-
"""Pneus autorises au Grand Prix (gommes.lua) avec les vraies listes de pneus des voitures, dans LuaJIT."""
import os, sys, traceback
import lupa.luajit21 as lj
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
CARS, TYRES, SAID, AI, FORCED, SETUP, QUICK, EDIT = {}, {}, {}, {}, {}, nil, nil, false
SIM = { carsCount = 0, isSessionStarted = true, currentQuickPitPreset = 0 }
ac = { Wheel = { All = 15 }, log = function() end, setMessage = function() end, getSim = function() return SIM end }
function ac.getCar(i) return CARS[i] end
function ac.getTyresName(i, k) local t = TYRES[i][k + 1]; return t and t[1] end
function ac.getTyresLongName(i, k) local t = TYRES[i][k + 1]; return t and t[2] end
function ac.isSetupAvailableToEdit() return EDIT end
function ac.getSetupSpinners() return SETUP and { { name = 'FUEL', value = 40, min = 0, max = 110 }, SETUP } or {} end
function ac.setSetupSpinnerValue(n, v) assert(n == SETUP.name); SETUP.value = v end
function ac.getPitstopSpinners() return QUICK and { QUICK } or {} end
function ac.setPitstopSpinnerValue(n, v, p) assert(p == 0); QUICK.value = v end
physics = { allowed = function() return true end,
  setAITyres = function(i, k) AI[#AI + 1] = { i, k }; if not SLOW then CARS[i].compoundIndex = k end end,
  setTyresCompound = function(i, w, k) FORCED[#FORCED + 1] = k; CARS[i].compoundIndex = k end }
RADIO = { post = function(_, t) SAID[#SAID + 1] = t end }
G = require('gommes')
function liste(txt) local t = {}; for s, l in txt:gmatch('([^/,]+)/([^,]+)') do t[#t + 1] = { s, l } end; return t end
function voiture(i, txt, idx) TYRES[i] = liste(txt); CARS[i] = { compoundIndex = idx or 0, isAIControlled = i > 0, isInPitlane = true, speedKmh = 0 }; SIM.carsCount = math.max(SIM.carsCount, i + 1) end
function noms(txt, gp)
  G.configure({ GOMMES = gp }); TYRES[9] = liste(txt)
  local r = G.of(9); return r and table.concat(r.names, ' ') or 'libre'
end
function run(s) for _ = 1, math.floor(s * 20 + 0.5) do G.update(0.05, SIM, RADIO, -1) end end
'''
F1_C = 'C5/Soft C5,C4/C4,C3/C3,C2/C2,C1/C1,I/Intermediate,W/Wet'
F1_2014 = 'C5/UltraSoft,C4/SuperSoft,C3/Soft,C2/Medium,C1/Hard,I/Inter,W/Wet'
F1_2017 = 'US/Ultrasoft,SS/Supersoft,S/Soft,M/Medium,H/Hard'
F1_2018 = 'HS/Hypersoft,US/Ultrasoft,SS/Supersoft,S/Soft,M/Medium,H/Hard,SH/Super Hard,I/Intermediate,W/Wet'
F1_2008 = 'SS/Super Soft,S/Soft,M/Medium,H/Hard,FS/Fuji Soft,FH/Fuji Hard,I/Intermediate,W/Wet'
F1_2011 = 'SS/Supersoft,S/Soft,S/Soft Stripes,M/Medium,H/Hard,I/Intermediate,W/Wet'
C6 = 'C6/C6,' + F1_C
TESTS = []
def test(f): TESTS.append(f); return f
def monde():
    L = lj.LuaRuntime(unpack_returned_tuples=True); L.execute('APP = [[' + APP + ']]'); L.execute(MOCK); return L
def eq(a, b): assert a == b, '%r au lieu de %r' % (a, b)

@test
def bonnes_gommes_pour_chaque_voiture():
    n = monde().globals().noms
    eq(n(F1_C, 'C3,C4,C5'), 'C3 C4 C5'); eq(n(F1_C, 'C1,C3,C4'), 'C1 C3 C4')
    eq(n(C6, 'C4,C5,C6'), 'C4 C5 C6'); eq(n(F1_C, 'C4,C5,C6'), 'C3 C4 C5')     # pas de C6 sur la voiture : la plus proche
    eq(n(F1_2018, 'SS,US,HS'), 'SS US HS'); eq(n(F1_2018, 'M,S,US'), 'M S US'); eq(n(F1_2018, 'C3,C4,C5'), 'S US HS')
    eq(n(F1_2017, 'H,M,S'), 'H M S'); eq(n(F1_2008, 'S,M'), 'M S'); eq(n(F1_2011, 'S,H'), 'H S')
    eq(n(F1_2014, 'H,M'), 'C1 C2'); eq(n(F1_2014, 'S,SS'), 'C3 C4'); eq(n(F1_C, 'S,US,HS'), 'C3 C4 C5')
@test
def pas_de_limite_quand_elle_n_a_pas_de_sens():
    n = monde().globals().noms
    eq(n(F1_C, ''), 'libre'); eq(n('S/Soft,M/Medium,H/Hard,I/Inter,W/Wet', 'C1,C2,C3'), 'libre'); eq(n('ST/Street,SM/Semislicks,V/Vintage,X/X', 'C1,C2,C3'), 'libre')
@test
def pluie_et_pneus_speciaux():
    L = monde(); L.execute("G.configure({ GOMMES = 'M,S' }); TYRES[9] = liste('%s')" % F1_2008)
    eq([L.eval('G.allows(9, %d)' % k) for k in range(8)], [False, True, True, False, False, False, True, True])
@test
def ia_remise_sur_un_pneu_autorise():
    L = monde(); L.execute("G.configure({ GOMMES = 'C1,C2,C3' }); voiture(0, '%s', 2); voiture(1, '%s', 0); voiture(2, '%s', 5); voiture(3, '%s', 0); CARS[3].isInPitlane = false; run(1)" % ((F1_C,) * 4))
    eq(L.eval('#AI'), 0)                                  # on laisse d'abord le temps au pneu deja demande
    L.execute('run(3)'); eq(L.eval('CARS[1].compoundIndex'), 2); eq(L.eval('CARS[2].compoundIndex'), 2)   # intermediaires sur le sec : remplaces
    eq(L.eval('CARS[3].compoundIndex'), 0)                # en piste, on ne change rien
    L.execute('CARS[3].isInPitlane = true; run(4)'); eq(L.eval('CARS[3].compoundIndex'), 2); eq(L.eval('#AI'), 3)
@test
def ia_en_intermediaires_par_temps_sec():
    # vu en jeu : l'ordre de monter les slicks s'est perdu, la voiture a fait qualifs et course en intermediaires sur le sec
    L = monde(); L.execute("G.configure({ GOMMES = 'C2,C3,C4' }); voiture(0, '%s', 2); voiture(1, '%s', 5); voiture(2, '%s', 6); G.want[1] = 1; run(4)" % ((F1_2014,) * 3))
    eq(L.eval('CARS[1].compoundIndex'), 1); eq(L.eval('CARS[2].compoundIndex') in (1, 2, 3), True)
    # meme sans liste de gommes pour ce Grand Prix
    L = monde(); L.execute("G.configure(nil); voiture(0, '%s', 5); voiture(1, '%s', 5); voiture(2, 'I/Inter,W/Wet', 0); run(4)" % (F1_C, F1_C))
    eq(L.eval('CARS[1].compoundIndex') < 5, True); eq(L.eval('CARS[2].compoundIndex'), 0); eq(L.eval('CARS[0].compoundIndex'), 5)
@test
def pluie_on_garde_les_pneus_pluie():
    for pluie in ('rainWetness = 0.3', 'rainIntensity = 0.1', 'rainWater = 0.5'):
        L = monde(); L.execute("SIM.%s; G.configure({ GOMMES = 'C1,C2,C3' }); voiture(0, '%s', 2); voiture(1, '%s', 5); voiture(2, '%s', 6); run(6)" % ((pluie,) + (F1_C,) * 3))
        eq(L.eval('#AI'), 0)
@test
def ia_choix_du_launcher_respecte_et_essais_limites():
    L = monde(); L.execute("G.configure({ GOMMES = 'C1,C2,C3' }); voiture(0, '%s', 2); voiture(1, '%s', 0); G.want[1] = 4; SLOW = true; run(60)" % (F1_C, F1_C))
    eq(L.eval('#AI'), 4); eq(L.eval('AI[1][2]'), 4)
@test
def ia_arret_d_urgence():
    # vu en jeu : arret pour degats, Nuzzis Pit App remet la gomme la plus tendre a chaque image jusqu'a la sortie des stands
    L = monde(); L.execute("G.configure({ GOMMES = 'C2,C3,C4' }); voiture(0, '%s', 2); voiture(1, '%s', 0)" % (F1_C, F1_C))
    L.execute('for k = 1, 20 * 20 do CARS[1].speedKmh = k > 300 and 60 or 0; CARS[1].compoundIndex = 0; run(0.05) end; CARS[1].compoundIndex = 0')
    L.execute('CARS[1].isInPitlane = false; run(1.5)'); eq(L.eval('CARS[1].compoundIndex'), 1)
    # si l'ordre n'est pas suivi, on n'insiste pas en piste
    L.execute('CARS[1].isInPitlane = true; SLOW = true; CARS[1].compoundIndex = 0; run(3); AI = {}; CARS[1].isInPitlane = false; run(30)'); eq(L.eval('#AI') <= 3, True)
@test
def joueur_reglages():
    L = monde(); L.execute("G.configure({ GOMMES = 'C1,C3,C4' }); voiture(0, '%s', 1); EDIT = true; SETUP = { name = 'COMPOUND', value = 1, min = 0, max = 6 }; run(0.5)" % F1_C)
    def va(v): L.execute('SETUP.value = %d; run(0.2)' % v); return L.eval('SETUP.value')
    eq(va(0), 1); eq(va(2), 2); eq(va(3), 4); eq(va(3), 2); eq(va(4), 4); eq(va(5), 5); eq(va(6), 6)
    assert any('C4 (tendre), C3 (médium), C1 (dur)' in s for s in L.eval('SAID').values())
@test
def joueur_menu_d_arret():
    L = monde(); L.execute("G.configure({ GOMMES = 'C1,C2,C3' }); voiture(0, '%s', 2); CARS[0].isInPitlane = false; QUICK = { name = 'x', type = 'compound', value = -1, min = -1, max = 6 }; run(0.5)" % F1_C)
    eq(L.eval('QUICK.value'), -1); L.execute('QUICK.value = 0; run(0.2)'); eq(L.eval('QUICK.value'), 2)
    L.execute('QUICK.value = 1; run(0.2)'); eq(L.eval('QUICK.value'), 2)
@test
def joueur_sur_la_grille():
    L = monde(); L.execute("G.configure({ GOMMES = 'C1,C2,C3' }); voiture(0, '%s', 0); CARS[0].isInPitlane = false; SIM.isSessionStarted = false; run(2)" % F1_C)
    eq(L.eval('CARS[0].compoundIndex'), 2)
    L.execute('SIM.isSessionStarted = true; CARS[0].compoundIndex = 0; run(5)'); eq(L.eval('CARS[0].compoundIndex'), 0)
@test
def durete_des_gommes():
    L = monde(); r = L.eval("(function() local B = require('brain'); local f = B.softRank; return { f('SH','Super Hard'), f('H','Hard'), f('M','Medium'), f('S','Soft'), f('SS','Supersoft'), f('US','Ultrasoft'), f('HS','Hypersoft') } end)()")
    v = list(r.values()); eq(v, sorted(v)); eq(len(set(v)), 7)

ko = 0
for f in TESTS:
    try: f(); print('ok  ', f.__name__)
    except Exception: ko += 1; print('KO  ', f.__name__); traceback.print_exc(file=sys.stdout)
sys.exit(1 if ko else 0)
