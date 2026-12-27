# -*- coding: utf-8 -*-
"""Fabrique les modeles 3D du podium (lua/Gaby_Strategie_IA/podium/*.kn5) : podium, trophee, panneaux de stationnement.
python3 tests/outils/podium.py (pip install pillow). Avant du modele : +z, sa gauche : +x, metres, sol a y = 0."""
import io, math, os, struct
from PIL import Image, ImageDraw, ImageFont
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'lua', 'Gaby_Strategie_IA')
RED, INK, WHITE = (225, 6, 0), (16, 17, 22), (244, 245, 248)
METAL = {1: (232, 184, 76), 2: (196, 202, 212), 3: (190, 124, 74)} # or, argent, bronze
def font(px): return ImageFont.truetype(os.path.join(APP, 'fonts', 'Archivo-SemiExpanded-Bold.ttf'), px)
def png(im):
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()
def label(d, box, t, px, col):
    f = font(px); x0, y0, x1, y1 = d.textbbox((0, 0), t, font=f)
    d.text(((box[0] + box[2] - x1 - x0) / 2, (box[1] + box[3] - y1 - y0) / 2), t, font=f, fill=col)

class Model:
    def __init__(self): self.tex, self.mats, self.nodes = {}, [], []
    def mat(self, name, im, amb=0.42, dif=0.38, spec=0.12, exp=20):
        self.tex[name + '.png'] = png(im); self.mats.append((name, amb, dif, spec, exp)); return len(self.mats) - 1
    def node(self, name): self.nodes.append((name, {})); return self.nodes[-1][1]
    def write(self, path):
        o = bytearray(b'sc6969' + struct.pack('<I', 5))
        s = lambda t: struct.pack('<I', len(t.encode())) + t.encode()
        o += struct.pack('<I', len(self.tex))
        for n, b in self.tex.items(): o += struct.pack('<I', 1) + s(n) + struct.pack('<I', len(b)) + b
        o += struct.pack('<I', len(self.mats))
        for n, amb, dif, spec, exp in self.mats:
            props = {'ksAmbient': amb, 'ksDiffuse': dif, 'ksSpecular': spec, 'ksSpecularEXP': exp, 'ksEmissive': 0, 'ksAlphaRef': 0}
            o += s(n) + s('ksPerPixel') + struct.pack('<BBI', 0, 0, 0) + struct.pack('<I', len(props))
            for k, v in props.items(): o += s(k) + struct.pack('<10f', v, *[0] * 9)
            o += struct.pack('<I', 1) + s('txDiffuse') + struct.pack('<I', 0) + s(n + '.png')
        eye = struct.pack('<16f', 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
        head = lambda t, n, c: struct.pack('<I', t) + s(n) + struct.pack('<IB', c, 1)
        o += head(1, os.path.basename(path), len(self.nodes)) + eye
        for name, parts in self.nodes:
            o += head(1, name, len(parts)) + eye
            for m, (v, idx) in parts.items():
                o += head(2, name + '_SUB%d' % m, 0) + struct.pack('<BBB', 1, 1, 0) + struct.pack('<I', len(v))
                for p, n, uv in v:
                    t = (1, 0, 0) if abs(n[0]) < 0.9 else (0, 0, 1)
                    o += struct.pack('<11f', *p, *n, *uv, *t)
                o += struct.pack('<I', len(idx)) + struct.pack('<%dH' % len(idx), *idx) + struct.pack('<II', m, 0) + struct.pack('<2f', 0, 0)
                lo = [min(p[0][k] for p in v) for k in range(3)]; hi = [max(p[0][k] for p in v) for k in range(3)]
                c = [(a + b) / 2 for a, b in zip(lo, hi)]
                o += struct.pack('<4fB', *c, math.dist(lo, hi) / 2, 1)
        open(path, 'wb').write(o)

def tri(part, m, pts, n, uvs):
    """polygone convexe, sommets donnes dans le sens ou (b-a) x (c-a) suit la normale"""
    v, idx = part.setdefault(m, ([], []))
    a, b, c = pts[0], pts[1], pts[2]
    u, w = [b[k] - a[k] for k in range(3)], [c[k] - a[k] for k in range(3)]
    x = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
    order = 1 if sum(p * q for p, q in zip(x, n if isinstance(n[0], (int, float)) else n[0])) > 0 else -1
    k0 = len(v)
    for i, p in enumerate(pts): v.append((p, n if isinstance(n[0], (int, float)) else n[i], uvs[i]))
    for i in range(1, len(pts) - 1): idx.extend([k0, k0 + i, k0 + i + 1] if order > 0 else [k0, k0 + i + 1, k0 + i])
def box(part, m, x0, x1, y0, y1, z0, z1, front=None):
    """boite ; front : materiau de la face avant (+z), lisible de face"""
    full = [(0, 0), (1, 0), (1, 1), (0, 1)]
    f = lambda mm, pts, n: tri(part, mm, pts, n, full)
    # vu de face, le +x du modele est a droite
    f(m if front is None else front, [(x0, y1, z1), (x1, y1, z1), (x1, y0, z1), (x0, y0, z1)], (0, 0, 1))
    f(m, [(x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)], (0, 0, -1))
    f(m, [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0))
    f(m, [(x1, y1, z1), (x1, y1, z0), (x1, y0, z0), (x1, y0, z1)], (1, 0, 0))
    f(m, [(x0, y1, z0), (x0, y1, z1), (x0, y0, z1), (x0, y0, z0)], (-1, 0, 0))
def lathe(part, m, prof, n=28, cx=0, cz=0):
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
        l = math.hypot(r1 - r0, y1 - y0) or 1; nr, ny = (y1 - y0) / l, (r0 - r1) / l
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            P = lambda r, y, t: (cx + r * math.sin(t), y, cz + r * math.cos(t)); N = lambda t: (nr * math.sin(t), ny, nr * math.cos(t))
            pts, nn = [P(r0, y0, a), P(r0, y0, b), P(r1, y1, b), P(r1, y1, a)], [N(a), N(b), N(b), N(a)]
            if r0 < 1e-5: pts, nn = pts[1:], nn[1:]
            elif r1 < 1e-5: pts, nn = pts[:3], nn[:3]
            tri(part, m, pts, nn, [(0.5, 0.5)] * len(pts))

flat = lambda c: Image.new('RGB', (8, 8), c)
def step(n, w, h):
    im = Image.new('RGB', (w, h), INK); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, w, 11), fill=METAL[n]); label(d, (0, 12, w, h), str(n), int(h * 0.7), WHITE); return im
CELL, COLS, PLACES = (256, 320), 8, 30
def boards():
    """les 30 panneaux dans une seule image"""
    im = Image.new('RGB', (CELL[0] * COLS, CELL[1] * 4), INK); d = ImageDraw.Draw(im)
    for n in range(1, PLACES + 1):
        x, y = (n - 1) % COLS * CELL[0], (n - 1) // COLS * CELL[1]
        top = METAL.get(n)
        if top: d.rectangle((x, y, x + 255, y + 319), fill=top)
        else: d.rectangle((x, y, x + 255, y + 9), fill=RED)
        label(d, (x, y + 10, x + 256, y + 320), str(n), 230 if n < 10 else 150, INK if top else WHITE)
    return im

def podium():
    M = Model(); floor, dark, light = M.mat('PODIUM_Sol', flat((30, 32, 38)), spec=0.3, exp=40), M.mat('PODIUM_Marche', flat(INK), spec=0.3, exp=40), M.mat('PODIUM_Filet', flat(WHITE)); p = M.node('PODIUM')
    box(p, floor, -2.7, 2.7, 0, 0.1, -1.1, 1.5); box(p, light, -2.7, 2.7, 0.07, 0.101, 1.5, 1.515)
    for n, x, h in ((2, -1.55, 0.52), (1, 0, 0.75), (3, 1.55, 0.38)): # le deuxieme a la droite du vainqueur
        box(p, dark, x - 0.75, x + 0.75, 0.1, h, -0.7, 0.55, M.mat('PODIUM_%d' % n, step(n, 512, int(512 * (h - 0.1) / 1.5))))
        box(p, M.mat('PODIUM_Bord%d' % n, flat(METAL[n]), spec=0.5, exp=50), x - 0.75, x + 0.75, h - 0.02, h + 0.002, 0.53, 0.56)
    M.write(os.path.join(APP, 'podium', 'podium.kn5'))
def trophee():
    M = Model(); gold, black = M.mat('TROPHEE_Or', flat((236, 186, 74)), 0.45, 0.5, 0.9, 60), M.mat('TROPHEE_Socle', flat((22, 22, 26)), spec=0.4); p = M.node('TROPHEE')
    lathe(p, black, [(0, 0), (0.075, 0), (0.075, 0.07), (0.05, 0.08)])
    lathe(p, gold, [(0.05, 0.08), (0.022, 0.12), (0.02, 0.17), (0.055, 0.2), (0.095, 0.27), (0.115, 0.38), (0.12, 0.44), (0.108, 0.44), (0.1, 0.38), (0.08, 0.28), (0, 0.23)])
    for s in (-1, 1): # anses
        pts = [(s * (0.1 + 0.07 * math.sin(math.pi * k / 8)), 0.25 + 0.16 * k / 8) for k in range(9)]
        for (xa, ya), (xb, yb) in zip(pts, pts[1:]): box(p, gold, min(xa, xb) - 0.008, max(xa, xb) + 0.008, ya, yb, -0.009, 0.009)
    M.write(os.path.join(APP, 'podium', 'trophee.kn5'))
def panneaux():
    M = Model(); pole, face = M.mat('PANNEAU_Pied', flat((60, 62, 70))), M.mat('PANNEAU_Faces', boards())
    for n in range(1, PLACES + 1):
        u, v = (n - 1) % COLS / COLS, (n - 1) // COLS / 4
        p = M.node('PANNEAU_%d' % n); box(p, pole, -0.3, 0.3, 0, 0.03, -0.2, 0.2); box(p, pole, -0.02, 0.02, 0.03, 0.6, -0.02, 0.02)
        box(p, pole, -0.36, 0.36, 0.55, 1.45, -0.025, 0.025)
        tri(p, face, [(-0.36, 1.45, 0.027), (0.36, 1.45, 0.027), (0.36, 0.55, 0.027), (-0.36, 0.55, 0.027)], (0, 0, 1), [(u, v), (u + 1 / COLS, v), (u + 1 / COLS, v + 0.25), (u, v + 0.25)])
    M.write(os.path.join(APP, 'podium', 'panneaux.kn5'))
if __name__ == '__main__':
    podium(); trophee(); panneaux()
    for f in sorted(os.listdir(os.path.join(APP, 'podium'))): print(f, os.path.getsize(os.path.join(APP, 'podium', f)))
