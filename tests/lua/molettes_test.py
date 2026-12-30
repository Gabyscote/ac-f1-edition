# -*- coding: utf-8 -*-
"""Bouton maintenu + molette (molettes.lua) avec un faux Assetto Corsa, qui ignore le bouton maintenu comme le vrai. python3 tests/lua/molettes_test.py (pip install lupa)"""
import os, sys, traceback
import lupa.luajit21 as lj
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
INI = { HEADER = { INPUT_METHOD = 'WHEEL' },
  ABSUP = { JOY = 0, BUTTON = 15 }, ABSDN = { JOY = 0, BUTTON = 16 }, TCUP = { JOY = 0, BUTTON = 14 }, TCDN = { JOY = 0, BUTTON = 13 },
  ENGINE_BRAKE_UP = { JOY = 0, BUTTON = 15, BUTTON_MODIFICATOR = 2 }, ENGINE_BRAKE_DN = { JOY = 0, BUTTON = 16, BUTTON_MODIFICATOR = 2 }, ['gaby.f1e/Musique plus fort'] = { JOY = 0, BUTTON = 14, BUTTON_MODIFICATOR = 5 } }
CAR = { absMode = 3, tractionControlMode = 4, currentEngineBrakeSetting = 5, mgukDelivery = 1, mgukRecovery = 2, brakeBias = 0.56, headlightsActive = false, mguhChargingBatteries = true }
P, LOG, TARGET, BASE = {}, {}, 7, 0
local function later(k, d) return function(v) assert(TARGET == 0, 'mauvaise voiture') NEXT = NEXT or {} NEXT[k] = v + (d or 0) end end
ac = { INIConfig = { controlsConfig = function() return { sections = INI, get = function(_, s, k, d) local v = (INI[s] or {})[k] return v ~= nil and tostring(v) or d end } end },
  isJoystickButtonPressed = function(j, b) return P[b] == true end, getCar = function() return CAR end, setTargetCar = function(i) TARGET = i end, log = function(t) LOG[#LOG + 1] = t end,
  setABS = later('absMode'), setTC = later('tractionControlMode'), setEngineBrakeSetting = function(v) later('currentEngineBrakeSetting', BASE)(v) end,
  ControlButton = function(n) return { pressed = function() local s = INI[n] return HIT == s.BUTTON and P[s.BUTTON_MODIFICATOR] == true end } end }
M = require('molettes')
local K = { [13] = { 'tractionControlMode', -1 }, [14] = { 'tractionControlMode', 1 }, [15] = { 'absMode', 1, 'currentEngineBrakeSetting' }, [16] = { 'absMode', -1, 'currentEngineBrakeSetting' } }
function image(n) for _ = 1, n or 1 do TARGET = 7 M.update(0.016, SIM or {}) HIT = nil if NEXT then for k, v in pairs(NEXT) do CAR[k] = v end NEXT = nil end end end
function cran(b, tard) P[b], HIT = true, b local k = K[b]
  if tard then image() end CAR[k[1]] = CAR[k[1]] + k[2] if k[3] then CAR[k[3]] = CAR[k[3]] + k[2] end
  image(3) P[b] = nil image(tard and 2 or 1) end
function etat() return CAR.absMode, CAR.currentEngineBrakeSetting, CAR.tractionControlMode end
image(20)
'''
def monde(avant='', apres=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True); L.globals().APP = SRC; L.execute(MOCK.replace("M = require('molettes')", avant + "\nM = require('molettes')") + apres); return L
def etat(L): return tuple(L.eval('{ etat() }').values())
TESTS = []
def test(f): TESTS.append(f); return f

@test
def molette_seule_puis_avec_le_bouton():
    for tard in ('false', 'true'):
        L = monde(); L.execute(f'cran(15, {tard}) image(30)'); assert etat(L) == (4, 5, 4), etat(L)
        L.execute(f'P[2] = true image(5) cran(15, {tard}) cran(15, {tard}) image(30)'); assert etat(L) == (4, 7, 4), etat(L)
        L.execute(f'cran(16, {tard}) image(30) P[2] = nil image(5) cran(16, {tard}) image(30)'); assert etat(L) == (3, 6, 4), etat(L)

@test
def demi_tour_rapide_sans_perdre_de_cran():
    L = monde(); L.execute('cran(16) P[2] = true cran(15) cran(15) image(30)'); assert etat(L) == (2, 7, 4), etat(L)

@test
def reglage_compte_a_partir_de_un():
    for base in (1, -1):
        L = monde(f'BASE = {base}'); L.execute('cran(15) image(30)'); assert etat(L) == (4, 5, 4), etat(L)
        L.execute('cran(16) image(30)'); assert etat(L) == (3, 5, 4), etat(L)

@test
def fonction_d_une_appli():
    L = monde(); L.execute('P[5] = true image(3) cran(14) image(30)'); assert etat(L) == (3, 5, 4)
    assert 'parti gaby.f1e/Musique plus fort+6' in L.eval('LOG[1]') and 'retenu TC=4' in L.eval('LOG[1]'), L.eval('LOG[1]')
    L.execute('P[5] = nil image(3) cran(14) image(30)'); assert etat(L) == (3, 5, 5)

@test
def rien_a_faire():
    L = monde("INI.ENGINE_BRAKE_UP, INI.ENGINE_BRAKE_DN, INI['gaby.f1e/Musique plus fort'] = nil, nil, nil"); L.execute('cran(15) image(30)'); assert etat(L) == (4, 6, 4) and L.eval('#LOG') == 0
    L = monde("INI.HEADER.INPUT_METHOD = 'X360'"); L.execute('cran(15) image(30)'); assert L.eval('#LOG') == 0
    L = monde(); L.execute('CAR.currentEngineBrakeSetting = 9 CAR.absMode = 1 image(30)'); assert etat(L) == (1, 9, 4), 'un reglage change autrement reste'

ko = 0
for t in TESTS:
    try: t(); print('ok', t.__name__)
    except Exception: ko += 1; print('RATE', t.__name__); traceback.print_exc()
sys.exit(1 if ko else 0)
