# -*- coding: utf-8 -*-
"""Musique du joueur en jeu (lecteur.lua) avec un faux Assetto Corsa. python3 tests/lua/lecteur_test.py (pip install lupa)
Avec un chemin .png en plus (pip install pillow) : dessine le panneau, pour le regarder."""
import os, sys, traceback
import lupa.luajit21 as lj
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA').replace('\\', '/')
MOCK = r'''
package.path = APP .. '/?.lua;' .. package.path
OUT, HUDS, MEM, WEB, MEDIA, LOG, BTN = {}, {}, {}, {}, {}, {}, {}
function vec2(x, y) assert(type(x) == 'number' and x == x and type(y) == 'number' and y == y) return { x = x, y = y } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
MOUSE, CLICK, DOWN = { x = -1, y = -1 }, nil, false
local function rec(kind) return function(...) local a = { ... } OUT[#OUT + 1] = { kind, unpack(a, 1, 7) } end end
ui = { windowSize = function() return vec2(1920, 1080) end, CornerFlags = { Left = 1 }, MouseButton = { Left = 0, Right = 1 }, onExclusiveHUD = function(f) HUDS[#HUDS + 1] = f end, DWriteFont = function(n) return n end, pushDWriteFont = function(n) FONT = n end, popDWriteFont = function() FONT = nil end,
  measureDWriteText = function(t, s) return vec2(MEASURE(t, s, FONT), s) end, dwriteDrawText = function(t, s, p, c) OUT[#OUT + 1] = { 'text', t, s, p, c, FONT } end,
  mouseLocalPos = function() return MOUSE end, mouseDown = function() return DOWN end, mouseClicked = function(b) return CLICK == (b or 0) end }
for _, k in ipairs({ 'drawRect', 'drawRectFilled', 'drawTriangleFilled', 'drawQuadFilled', 'drawCircleFilled', 'drawImageRounded', 'pushClipRect', 'popClipRect' }) do ui[k] = rec(k) end
PARTIE = { TRACK = 'spa', CAR = 'rss', ONLINE = '0', STAMP = tostring(os.time()), LECTEUR = '1', PORT = '8999' }
io.open = function() if not PARTIE then return nil end local t = {} for k, v in pairs(PARTIE) do t[#t + 1] = k .. '=' .. v .. '\r' end return { lines = function() local i = 0 return function() i = i + 1 return t[i] end end, close = function() end } end
SIM = { isOnlineRace = false, isPaused = false }
P = { title = '', artist = '', isPlaying = false, trackPosition = -1, trackDuration = -1, sourceID = 'Spotify.exe', hasCover = false }
ac = { FolderID = {}, getFolder = function() return '' end, getSim = function() return SIM end, getTrackID = function() return 'spa' end, getCarID = function() return 'RSS' end, log = function(t) LOG[#LOG + 1] = t end,
  storage = function(k, d) return { get = function() return MEM[k] or d end, set = function(_, v) MEM[k] = v end } end, load = function() end,
  currentlyPlaying = function() CSP = (CSP or 0) + 1 return P end, mediaNextTrack = function() MEDIA[#MEDIA + 1] = 'next' end, mediaPreviousTrack = function() MEDIA[#MEDIA + 1] = 'prev' end, mediaPlayPause = function() MEDIA[#MEDIA + 1] = 'play' end,
  ControlButton = function(id) BTN[id] = false return { pressed = function() local v = BTN[id] BTN[id] = false return v end, configured = function() return CONFIGURE == true end } end }
JOY, INI = {}, {}
ac.isJoystickButtonPressed = function(j, b) return JOY[j * 1000 + b] == true end
ac.INIConfig = { controlsConfig = function() return { sections = INI, get = function(_, s, k, d) return INI[s] and INI[s][k] or d end } end }
JSON = { stringify = function(t) return t end, parse = function(b) return b end }
web = { post = function(url, _, data, f)
  if url:find('titre', 1, true) then TITRES = (TITRES or 0) + 1 if MUET then return end
    return f(nil, { body = ABSENT and { ok = false, absent = true } or { ok = true, titre = P.title, artiste = P.artist, joue = P.isPlaying, pos = P.trackPosition, duree = P.trackDuration, source = P.sourceID, image = P.hasCover and 'C:/p.png' or '' } }) end
  WEB[#WEB + 1] = { url = url, source = data.source, pas = data.pas, f = f } end }
Place, M = require('place'), require('lecteur')
function image(dt) dt = dt or 0.05 Place.update(dt) M.update(dt, SIM) OUT = {} for _, h in ipairs(HUDS) do h(MODE or 'game') end CLICK = nil end
function run(s) for _ = 1, math.floor(s * 20 + 0.5) do image() end end
function vu(t) for _, o in ipairs(OUT) do if o[1] == 'text' and o[2]:find(t, 1, true) then return true end end return false end
function joue(t, a, o) P.title, P.artist, P.isPlaying = t, a or '', true for k, v in pairs(o or {}) do P[k] = v end end
function appuie(n) BTN['gaby.f1e/Musique ' .. n] = true image() end
'''
def mesure(t, s, f): return len(t) * s * 0.5
def monde(avant=''):
    L = lj.LuaRuntime(unpack_returned_tuples=True); L.globals().APP = SRC; L.globals().MEASURE = lambda t, s, f: mesure(str(t), s, f)
    L.execute(MOCK + avant); return L
TESTS = []
def test(f): TESTS.append(f); return f

@test
def cinq_secondes_par_morceau():
    L = monde(); L.execute("run(3)"); assert L.eval('#OUT') == 0, 'rien ne joue : rien a l\'ecran'
    L.execute("joue('Titre A', 'Groupe') run(1)"); assert L.eval("vu('Titre A') and vu('Groupe')")
    L.execute('T = 0 while #OUT > 0 and T < 20 do image() T = T + 0.05 end'); t = 1 + L.eval('T'); assert 4.8 < t < 6, t
    L.execute('run(30)'); assert L.eval('#OUT') == 0, 'le meme morceau ne revient pas'
    L.execute("P.isPlaying = false run(2) P.isPlaying = true run(2)"); assert L.eval('#OUT') == 0
    L.execute("joue('Titre B') run(0.3)"); assert L.eval('#OUT') == 0, 'attend l\'artiste'
    L.execute("P.artist = 'Duo' run(1)"); assert L.eval("vu('Titre B') and vu('Duo')")
    assert L.eval('CSP') is None and L.eval('#LOG') == 5, 'jamais ac.currentlyPlaying : il fige le jeu'

@test
def attend_d_etre_visible():
    L = monde("MODE = 'pause'"); L.execute("joue('Titre A') run(30) MODE = 'game' run(1)"); assert L.eval("vu('Titre A')")

@test
def seulement_nos_parties():
    for a in ("PARTIE = nil", "PARTIE.LECTEUR = nil", "PARTIE.CAR = 'autre'", "PARTIE.STAMP = '1000'", "SIM.isOnlineRace = true"):
        L = monde(a); L.execute("joue('Titre A') run(2)"); assert L.eval('#OUT') == 0 and L.eval('next(BTN)') is None, a
    L = monde("SIM.isOnlineRace = true PARTIE.ONLINE = '1'"); L.execute("joue('Titre A') run(2)"); assert L.eval("vu('Titre A')"), 'en ligne aussi'

@test
def touches():
    L = monde(); L.execute("joue('Titre A') run(10) appuie('suivante') appuie('precedente') appuie('pause')")
    assert list(L.eval('MEDIA').values()) == ['next', 'prev', 'play']; L.execute('run(3.5)'); assert L.eval("vu('Titre A')"), 'rien n\'a change : le morceau en cours'
    L.execute("Retour = { on = true } appuie('suivante')"); assert L.eval('#MEDIA') == 3, 'retour en arriere : le volant sert a autre chose'

@test
def nouveau_titre_d_un_coup():
    L = monde(); L.execute("joue('Titre A', 'X') run(10) appuie('suivante') VU = false for _ = 1, 20 do image() VU = VU or #OUT > 0 end"); assert not L.eval('VU'), 'pas l\'ancien titre'
    L.execute("joue('Titre B', 'Y') run(0.3)"); assert L.eval("vu('Titre B') and vu('Y')")
    L.execute("appuie('suivante') image()"); assert L.eval("#OUT > 0") and L.eval("(function() for _, o in ipairs(OUT) do if o[1] == 'text' and o[5].mult > 0 then return true end end return false end)()") is False, 'panneau ouvert : l\'ancien titre disparait'
    L.execute("run(0.6) joue('Titre C', 'Z') run(0.5)"); assert L.eval("vu('Titre C')") and not L.eval("vu('Titre B')")
    L.execute("P.trackPosition, P.trackDuration = 90, 200 run(12) appuie('precedente') P.trackPosition = 0 run(0.3)"); assert L.eval("vu('Titre C')"), 'le morceau repart du debut'

@test
def launcher_absent():
    L = monde('ABSENT = true'); L.execute("joue('Titre A') run(1)"); assert L.eval("vu('Titre A')") and L.eval('CSP') > 0
    L = monde('MUET = true'); L.execute("joue('Titre A') run(20)"); assert L.eval('TITRES') < 5 and L.eval('CSP') is None
    L.execute("MUET = false run(9)"); assert L.eval('TITRES') > 5

@test
def son():
    L = monde(); L.execute("joue('Titre A') run(10)"); assert L.eval('#WEB') == 0
    L.execute("appuie('plus fort') appuie('plus fort') appuie('plus fort')"); assert L.eval('#WEB') == 1 and L.eval('WEB[1].pas') == 5 and L.eval('WEB[1].source') == 'Spotify.exe' and '8999' in L.eval('WEB[1].url')
    L.execute('WEB[1].f(nil, { body = { ok = true, volume = 45 } })'); assert L.eval('#WEB') == 2 and L.eval('WEB[2].pas') == 10, 'appuis regroupes'
    L.execute('WEB[2].f(nil, { body = { ok = true, volume = 55 } }) run(0.5)'); assert L.eval("vu('55 %')")
    L.execute("appuie('moins fort')"); assert L.eval("vu('50 %')"), 'affiche tout de suite'
    L.execute('WEB[3].f(nil, { body = { ok = false } }) run(0.5)'); assert L.eval("vu('introuvable')")
    L.execute("appuie('moins fort') WEB[4].f('refuse', nil) run(0.5)"); assert L.eval("vu('ne répond pas')")
    L = monde('CONFIGURE = true'); L.execute("joue('Titre A') run(1)"); assert L.eval('#WEB') == 1 and L.eval('WEB[1].pas') == 0, 'reglage prepare des la premiere musique'

@test
def bouton_maintenu():
    ini = "INI['gaby.f1e/Musique plus fort'] = { JOY = '0', BUTTON = '20', BUTTON_MODIFICATOR = '5', JOY_MODIFICATOR = '0' } "
    L = monde(ini); L.execute("joue('Titre A') run(10) JOY[20] = true run(0.5) JOY[20] = nil run(0.5)"); assert L.eval('#WEB') == 0, 'molette seule'
    L.execute("JOY[5] = true run(0.5) JOY[20] = true image() JOY[20] = nil run(1)"); assert L.eval('#WEB') == 1 and L.eval('WEB[1].pas') == 5, 'CSP muet : lu par nous'
    L.execute("WEB[1].f(nil, { body = { ok = true, volume = 55 } }) JOY[20] = true appuie('plus fort') JOY[20] = nil run(1)"); assert L.eval('#WEB') == 2 and L.eval('WEB[2].pas') == 5, 'vu deux fois, compte une fois'
    L.execute("WEB[2].f(nil, { body = { ok = true, volume = 60 } }) JOY[20] = true image() JOY[20] = nil image() appuie('plus fort') run(1)"); assert L.eval('#WEB') == 3, 'CSP une image apres'
    assert any('réglée' in t or 'bouton 21 avec 6' in t for t in L.eval('LOG').values())

@test
def launcher_muet():
    L = monde(); L.execute("run(1) appuie('plus fort')"); assert L.eval('#WEB') == 1 and L.eval('WEB[1].source') == '', 'aucun titre lu : le son se regle quand meme'
    L.execute("run(7)")
    L.execute("appuie('plus fort')"); assert L.eval('#WEB') == 2, 'pas bloque pour le reste de la partie'
    L.execute("WEB[1].f(nil, { body = { ok = true, volume = 10 } }) run(0.2)"); assert not L.eval("vu('10 %')"), 'vieille reponse ignoree'

@test
def souris():
    L = monde(); L.execute("joue('Titre A') run(10) MOUSE = { x = 200, y = 850 } run(3)")
    L.execute("run(10)"); assert L.eval('#OUT') == 0, 'souris posee la sans bouger : pas de panneau'
    L.execute('for i = 1, 20 do MOUSE = { x = 200 + i, y = 850 } image() end'); assert L.eval("vu('Titre A')")
    L.execute('for x = 153, 380, 55 do MOUSE = { x = x, y = 857 } CLICK = 0 image() end')
    assert list(L.eval('MEDIA').values()) == ['prev', 'play', 'next'] and [L.eval('WEB[1].pas'), L.eval('#WEB')] == [-5, 1], list(L.eval('MEDIA').values())
    L.execute('MOUSE = { x = 900, y = 300 } run(6)'); assert L.eval('#OUT') == 0
    assert not [t for t in L.eval('LOG').values() if 'affichage' in t], list(L.eval('LOG').values())

def image(png):
    from PIL import Image, ImageDraw, ImageFont
    global mesure
    Z, fonts = 3, {}
    def police(f, s):
        k = ('Bold' if 'Bold' in str(f) else 'Medium', round(s * Z))
        if k not in fonts: fonts[k] = ImageFont.truetype(SRC + '/fonts/Archivo-SemiExpanded-' + k[0] + '.ttf', k[1])
        return fonts[k]
    mesure = lambda t, s, f: police(f, s).getlength(t) / Z
    A = "joue('Blinding Lights', 'The Weeknd', { trackPosition = 70, trackDuration = 200, hasCover = true }) "
    cas = [A + 'run(2)', A + "run(9) appuie('suivante') run(0.4)", A + "run(9) appuie('plus fort') WEB[1].f(nil, { body = { ok = true, volume = 65 } }) run(0.4)", A + 'run(1) for i = 1, 20 do MOUSE = { x = 205 + i, y = 857 } image() end',
      "joue('Un titre vraiment beaucoup trop long pour tenir dans le panneau (Remastered 2026)', 'Un groupe') run(2.5)", A + 'run(0.65)']
    im = Image.new('RGB', (440 * Z * 2, 110 * Z * 3), (70, 84, 92))
    for i, c in enumerate(cas):
        L = monde(); L.execute(c); lay = Image.new('RGBA', (440 * Z, 110 * Z), (0, 0, 0, 0)); clip = None
        Q = lambda p: ((p.x - 10) * Z, (p.y - 788) * Z); K = lambda c: tuple(int(v * 255) for v in (c.r, c.g, c.b, c.mult))
        for o in L.eval('OUT').values():
            o = [o[j] for j in range(1, 9)]; t = Image.new('RGBA', lay.size, (0, 0, 0, 0)); d = ImageDraw.Draw(t); k = o[0]
            if k == 'text': d.text(Q(o[3]), o[1], font=police(o[5], o[2]), fill=K(o[4]))
            elif k == 'drawRectFilled': d.rounded_rectangle([Q(o[1]), Q(o[2])], (o[4] or 0) * Z, fill=K(o[3]))
            elif k == 'drawImageRounded': d.rounded_rectangle([Q(o[2]), Q(o[3])], 5 * Z, fill=(150, 30, 60, K(o[4])[3]))
            elif k == 'drawTriangleFilled': d.polygon([Q(p) for p in o[1:4]], fill=K(o[4]))
            elif k == 'drawQuadFilled': d.polygon([Q(p) for p in o[1:5]], fill=K(o[5]))
            elif k == 'drawCircleFilled': (x, y), r = Q(o[1]), o[2] * Z; d.ellipse([x - r, y - r, x + r, y + r], fill=K(o[3]))
            elif k == 'pushClipRect': clip = [int(v) for v in Q(o[1]) + Q(o[2])]
            elif k == 'popClipRect': clip = None
            if clip and k == 'text': m = Image.new('RGBA', lay.size, (0, 0, 0, 0)); m.paste(t.crop(clip), clip[:2]); t = m
            lay = Image.alpha_composite(lay, t)
        im.paste(lay, (440 * Z * (i % 2), 110 * Z * (i // 2)), lay)
    im.save(png)

if __name__ == '__main__':
    if len(sys.argv) > 1: image(sys.argv[1]); sys.exit()
    bad = 0
    for f in TESTS:
        try: f(); print('ok  ', f.__name__)
        except Exception: bad += 1; print('KO  ', f.__name__); traceback.print_exc()
    sys.exit(1 if bad else 0)
