# Musique originale de la presentation d'avant-course (ui/presentation/musique.mp3), entierement synthetisee : aucun son repris ailleurs.
# 120 a la minute, une mesure = 2 s ; les parties tombent sur celles de ui/js/composants/presentation.js (PARTIES).
# python3 tests/outils/musique_presentation.py app/ui/presentation/musique.mp3   (numpy, ffmpeg)
import subprocess, sys
import numpy as np
SR, FIN = 44100, 86.0
R = np.random.default_rng(7)
N = int(SR * FIN)
bus = {k: np.zeros((N, 2), np.float32) for k in ('sec', 'salle')}
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def pose(x, t, vol=1.0, pan=0.0, salle=0.3):
    i = int(t * SR)
    x = x[:max(0, N - i)].astype(np.float32) * vol
    g, d = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    for k, a in (('sec', 1.0), ('salle', salle)):
        bus[k][i:i + len(x), 0] += x * g * a
        bus[k][i:i + len(x), 1] += x * d * a

def env(n, a, r, tenue=1.0):
    e = np.full(n, tenue, np.float32)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    na = min(na, n); nr = min(nr, n)
    e[:na] *= np.linspace(0, 1, na) ** 1.2
    e[-nr:] *= np.linspace(1, 0, nr) ** 1.6
    return e

# son tenu : harmoniques d'une dent de scie, la brillance s'ouvre puis se referme ; trois voix legerement desaccordees
def scie(m, dur, brillant=9, att=0.02, rel=0.15, desac=0.10, ouvre=0.0):
    n = int(dur * SR); t = np.arange(n) / SR; out = np.zeros(n)
    b = brillant * (1 - ouvre + ouvre * np.linspace(0.2, 1, n))
    for c in (-desac, 0, desac):
        w = 2 * np.pi * f(m + c) * t + R.uniform(0, 6)
        for h in range(1, 26):
            if f(m) * h > 15000: break
            out += np.sin(w * h) / h * np.exp(-h / b)
    return out * env(n, att, rel) / 3

def pince(m, dur=0.35, dur_=0.0):
    n = int(dur * SR); t = np.arange(n) / SR; w = 2 * np.pi * f(m) * t
    return sum(np.sin(w * h) / h * np.exp(-t * (7 + 5 * h)) for h in range(1, 9)) * env(n, 0.002, 0.05)

def piano(m, dur=2.6):
    n = int(dur * SR); t = np.arange(n) / SR
    return sum(np.sin(2 * np.pi * f(m) * h * (1 + 0.0004 * h * h) * t) / h ** 1.4 * np.exp(-t * (1.1 + 0.7 * h)) for h in range(1, 10)) * env(n, 0.004, 0.3)

def grosse(dur=0.5, haut=150, bas=46):
    n = int(dur * SR); t = np.arange(n) / SR
    fr = bas + (haut - bas) * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 7) + R.normal(0, 1, n) * np.exp(-t * 300) * 0.25

def tambour(haut=95, dur=0.9):
    n = int(dur * SR); t = np.arange(n) / SR
    corps = np.sin(2 * np.pi * np.cumsum(haut * (0.62 + 0.38 * np.exp(-t * 16))) / SR) * np.exp(-t * 5)
    return corps + souffle(dur, 1400) * np.exp(-t * 22) * 0.5

def souffle(dur, coupe, passe_haut=False):
    n = int(dur * SR); s = np.fft.rfft(R.normal(0, 1, n)); fr = np.fft.rfftfreq(n, 1 / SR)
    s *= (1 / (1 + (coupe / np.maximum(fr, 1)) ** 4) if passe_haut else 1 / (1 + (fr / coupe) ** 4)) ** 0.5
    x = np.fft.irfft(s, n); return x / (np.abs(x).max() + 1e-9)

def claque(dur=0.35):
    n = int(dur * SR); t = np.arange(n) / SR
    return souffle(dur, 900, True) * np.exp(-t * 15) * 0.8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26) * 0.6

def charley(dur=0.06): n = int(dur * SR); return souffle(dur, 7000, True) * np.exp(-np.arange(n) / SR * 60)

def montee(dur):
    n = int(dur * SR); k = np.linspace(0, 1, n)
    x = souffle(dur, 2500) * (1 - k) + souffle(dur, 3000, True) * k
    ton = np.sin(2 * np.pi * np.cumsum(110 * 2 ** (k * 2.5)) / SR) * 0.25
    return (x + ton) * k ** 2.4

def impact(dur=3.5):
    n = int(dur * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(34 + 70 * np.exp(-t * 9)) / SR) * np.exp(-t * 1.5) + souffle(dur, 700) * np.exp(-t * 3.2) * 0.7 + souffle(dur, 5000, True) * np.exp(-t * 5) * 0.25

# accords d'une mesure et demie a deux mesures : re mineur, si bemol, fa, do ; puis une fin en majeur
DM, BB, FA, DO, SOL, LA, RE = [50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [41, 53, 57, 60, 65], [48, 55, 60, 64, 67], [43, 55, 58, 62, 67], [45, 52, 57, 61, 64], [50, 57, 62, 66, 69]
def nappe(ac, t, dur, vol=0.05, br=5, ouvre=0.0):
    for k, m in enumerate(ac): pose(scie(m, dur + 0.5, br, 0.5, 0.7, 0.12, ouvre), t, vol, (k - 2) * 0.35, 0.8)
def basse(m, t, temps, vol=0.2):
    for k in range(int(temps * 2)): pose(scie(m - 12 if m > 47 else m, 0.23, 6, 0.004, 0.06, 0.05), t + k * 0.25, vol * (1 if k % 4 == 0 else 0.72), 0, 0.05)
def arpege(ac, t, temps, vol=0.09, oct=12):
    motif = [0, 2, 3, 4, 3, 2, 4, 3]
    for k in range(int(temps * 4)): pose(pince(ac[motif[k % 8]] + oct), t + k * 0.125, vol * (1 if k % 4 == 0 else 0.65), 0.5 * np.sin(k * 0.7), 0.5)
def cordes(ac, t, temps, vol=0.075): # ostinato serre
    for k in range(int(temps * 4)): pose(scie(ac[[2, 2, 3, 2, 4, 2, 3, 2][k % 8]] + 12, 0.12, 8, 0.006, 0.04), t + k * 0.125, vol * (1 if k % 2 == 0 else 0.7), -0.3, 0.4)
def cuivres(ac, t, dur, vol=0.085):
    for k, m in enumerate([ac[0], ac[1], ac[2], ac[3]]): pose(scie(m, dur, 11, 0.03, 0.12, 0.07, 0.5), t, vol, (k - 1.5) * 0.3, 0.6)
def chant(notes, t, vol=0.12, br=9):
    for d, dur, m in notes: pose(scie(m, dur * 0.5 + 0.12, br, 0.03, 0.14, 0.09, 0.4), t + d * 0.5, vol, 0.1, 0.7)
def batterie(t, temps, plein=True):
    for k in range(int(temps * 2)):
        x = t + k * 0.25
        if k % 2 == 0: pose(grosse(), x, 0.55, 0, 0.08)
        if k % 4 == 2: pose(claque(), x, 0.27, 0, 0.45)
        if plein:
            pose(charley(), x, 0.10, 0.3, 0.1); pose(charley(), x + 0.125, 0.06, -0.3, 0.1)
def tambours(t, motif, vol=0.42):
    for d, h in motif: pose(tambour(h), t + d * 0.5, vol, (h - 90) / 80, 0.7)
MARCHE = [(0, 78), (0.75, 78), (1.5, 98), (2, 78), (2.75, 78), (3, 98), (3.5, 118)]

# 0-6 titre : un choc, un grondement, l'air qui monte
pose(impact(), 0.1, 0.8, 0, 0.6); nappe([38, 45, 50, 57, 62], 0.1, 5.8, 0.05, 4, 1.0)
for k in range(8): pose(tambour(70), 2 + k * 0.5, 0.18 + 0.02 * k, 0, 0.7)
pose(montee(3), 3, 0.3, 0, 0.4)
# 6-18 globe : arpege qui voyage, la basse arrive a la moitie
pose(impact(), 6, 0.6, 0, 0.6)
for k, ac in enumerate([DM, BB, FA]):
    t = 6 + k * 4; nappe(ac, t, 4, 0.045, 5); arpege(ac, t, 8, 0.10); 
    if k: basse(ac[0] - 12, t, 8, 0.15)
    for b in range(8 if k else 0): pose(grosse(), t + b * 0.5, 0.36, 0, 0.1)
pose(montee(2), 16, 0.3, 0, 0.4)
# 18-40 circuit : tambours et cuivres, le theme apparait
THEME = [(0, 1.5, 62), (1.5, 0.5, 65), (2, 2, 69), (4, 1.5, 67), (5.5, 0.5, 65), (6, 2, 62)]
REPONSE = [(0, 1.5, 65), (1.5, 0.5, 67), (2, 2, 72), (4, 1, 70), (5, 1, 69), (6, 2, 67)]
pose(impact(), 18, 0.7, 0, 0.6)
for k, ac in enumerate([DM, BB, FA, DO, DM]):
    t = 18 + k * 4; nappe(ac, t, 4, 0.04, 6); basse(ac[0] - 12 if ac[0] > 44 else ac[0], t, 8, 0.17); arpege(ac, t, 8, 0.055)
    tambours(t, MARCHE); tambours(t + 2, MARCHE)
    if k >= 1: batterie(t, 8, k >= 2)
    if k in (1, 3): chant(THEME if k == 1 else REPONSE, t, 0.10)
    else: cuivres(ac, t, 0.7); cuivres(ac, t + 1.5, 0.4, 0.06)
nappe(LA, 38, 2, 0.05, 7); cuivres(LA, 38, 1.7); tambours(38, [(k * 0.25, 78 + 5 * k) for k in range(15)], 0.3); pose(montee(4), 36, 0.42, 0, 0.4)
# 40-52 pneus : tout le monde
pose(impact(), 40, 0.8, 0, 0.6)
for k, (ac, ch) in enumerate([(DM, THEME), (BB, REPONSE), (DO, [(0, 1.5, 64), (1.5, 0.5, 67), (2, 2, 72), (4, 1, 74), (5, 1, 72), (6, 2, 67)])]):
    t = 40 + k * 4; batterie(t, 8); basse(ac[0] - 12 if ac[0] > 44 else ac[0], t, 8, 0.2); cordes(ac, t, 8); nappe(ac, t, 4, 0.035, 7)
    tambours(t, MARCHE, 0.3); cuivres(ac, t, 0.6); cuivres(ac, t + 2, 0.6, 0.07); chant(ch, t, 0.13, 10); chant([(d, u, m + 12) for d, u, m in ch], t, 0.045, 7)
# 52-60 ciel : tout s'ouvre, piano et nappes
pose(impact(), 52, 0.45, 0, 0.8)
for k, (ac, ch) in enumerate([(BB, [(0, 74), (1, 77), (2, 81), (3, 79), (4, 77), (6, 74)]), (FA, [(0, 72), (1, 77), (2, 81), (3, 84), (4, 81), (6, 79)])]):
    t = 52 + k * 4; nappe(ac, t, 4, 0.065, 5, 0.5); pose(scie(ac[0] - 12 if ac[0] > 44 else ac[0], 4.2, 3, 0.3, 0.6), t, 0.12, 0, 0.3)
    for d, m in ch: pose(piano(m), t + d * 0.5, 0.17, 0.15, 0.9)
    for d in range(8): pose(piano(ac[[1, 2, 3, 4, 3, 2, 3, 4][d]]), t + d * 0.5 + 0.25, 0.08, -0.3, 0.8)
# 60-64 carton : roulement
pose(impact(), 60, 0.8, 0, 0.7); cuivres(SOL, 60, 1.7, 0.09); cuivres(LA, 62, 1.8, 0.1)
for k in range(32): pose(tambour(72 + k * 0.8, 0.5), 60 + k * 0.125, 0.08 + 0.008 * k, 0.2 * (-1) ** k, 0.6)
pose(montee(4), 60, 0.45, 0, 0.4)
# 64-80 grille : le theme en entier, puis la fin en majeur
pose(impact(), 64, 0.85, 0, 0.6)
FINAL = [(0, 1.5, 69), (1.5, 0.5, 72), (2, 2, 77), (4, 1.5, 76), (5.5, 0.5, 74), (6, 2, 72)]
for k, (ac, ch) in enumerate([(DM, THEME), (BB, REPONSE), (FA, FINAL), (DO, [(0, 1.5, 67), (1.5, 0.5, 72), (2, 2, 76), (4, 2, 74), (6, 1.5, 73)])]):
    t = 64 + k * 4; batterie(t, 8 if k < 3 else 7); basse(ac[0] - 12 if ac[0] > 44 else ac[0], t, 8, 0.2); cordes(ac, t, 8, 0.08); arpege(ac, t, 8, 0.04, 24); nappe(ac, t, 4, 0.04, 7)
    tambours(t, MARCHE, 0.32); tambours(t + 2, MARCHE, 0.32); cuivres(ac, t, 1.4); cuivres(ac, t + 2, 1.4, 0.075); chant(ch, t, 0.13, 11); chant([(d, u, m - 12) for d, u, m in ch], t, 0.08, 9)
pose(impact(5), 80, 0.9, 0, 0.7); cuivres(RE, 80, 3.2, 0.12); nappe(RE, 80, 4, 0.06, 6); chant([(0, 6, 74)], 80, 0.12)

# salle : echo diffus de 2,2 s
n = int(2.2 * SR); t = np.arange(n) / SR; out = bus['sec'].copy(); L = 2 ** int(np.ceil(np.log2(N + n)))
for c in (0, 1):
    ir = souffle(2.2, 4200) * np.exp(-t * 3.0); ir[:int(0.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum())
    out[:, c] += 0.55 * np.fft.irfft(np.fft.rfft(bus['salle'][:, c], L) * np.fft.rfft(ir, L), L)[:N].astype(np.float32)
out = np.tanh(out / np.percentile(np.abs(out), 99.7) * 0.95)
out[-int(2.5 * SR):] *= np.linspace(1, 0, int(2.5 * SR))[:, None] ** 1.5
out = (out / np.abs(out).max() * 0.92 * 32767).astype('<i2')
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', sys.argv[1]], input=out.tobytes(), check=True)
