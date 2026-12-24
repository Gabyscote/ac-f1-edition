# -*- coding: utf-8 -*-
"""Voix francaise naturelle de l'ingenieur (AC F1 Edition) : voix neuronale Microsoft (edge-tts), sans accent etranger.
Genere toutes les phrases de voice/ ; reprise possible ; installe seulement si presque tout est fait."""
import os, re, sys, asyncio, shutil, wave, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = os.path.join(os.path.dirname(HERE), 'voice')
TMP = os.path.join(HERE, '_fr_tmp')
SAUVE = os.path.join(HERE, 'voix_avant_fr')
SR = 22050
def lire_voix():
    p = os.path.join(HERE, 'voix_fr.txt')
    try:
        v = open(p, encoding='utf-8').read().strip()
        if v: return v
    except Exception: pass
    return 'fr-FR-RemyMultilingualNeural'
RATE = '+6%'

def log(*a): print(*a, flush=True)

def lire_index():
    items, order = {}, []
    with open(os.path.join(VOICE, 'index.ini'), encoding='utf-8') as f:
        for ln in f:
            m = re.match(r'^([A-Za-z0-9_]+)=([\d.]+)\|(.*)$', ln.rstrip('\n'))
            if m and m.group(1) != 'VERSION':
                items[m.group(1)] = (float(m.group(2)), m.group(3)); order.append(m.group(1))
    return items, order

def lire_wav(p):
    with wave.open(p, 'rb') as w:
        raw = w.readframes(w.getnframes()); ch = w.getnchannels()
    a = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return a.reshape(-1, ch).mean(axis=1) if ch > 1 else a

def ecrire_wav(p, a):
    a = np.clip(a, -1, 1)
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())

def rms(a): return float(np.sqrt(np.mean(a * a))) if len(a) else 0.0
def rogner(a, seuil=0.01, marge=0.04):
    idx = np.where(np.abs(a) > seuil)[0]
    if not len(idx): return a
    return a[max(0, idx[0] - int(marge * SR)):min(len(a), idx[-1] + int(marge * SR))]

def texte(cle, txt):
    m = re.match(r'^p(\d+)$', cle)
    return ('P ' + m.group(1)) if m else txt

def mp3_vers_pcm(data):
    import miniaudio
    d = miniaudio.decode(data, output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=SR)
    return np.frombuffer(d.samples, dtype=np.int16).astype(np.float32) / 32768.0

async def une(sem, voix, cle, txt, dur0):
    import edge_tts
    out = os.path.join(TMP, cle + '.wav')
    if os.path.exists(out): return True
    async with sem:
        for essai in range(4):
            try:
                buf = b''
                async for ch in edge_tts.Communicate(texte(cle, txt), voix, rate=RATE).stream():
                    if ch['type'] == 'audio': buf += ch['data']
                if not buf: raise RuntimeError('vide')
                w = rogner(mp3_vers_pcm(buf))
                if len(w) < SR * 0.1: raise RuntimeError('trop court')
                ancien = os.path.join(VOICE, cle + '.wav'); cible = 0.08
                src = os.path.join(SAUVE, cle + '.wav')
                for p in (src, ancien):
                    if os.path.exists(p):
                        try: cible = max(0.02, rms(rogner(lire_wav(p)))); break
                        except Exception: pass
                r = rms(w)
                if r > 0: w = w * (cible / r)
                pic = float(np.max(np.abs(w)))
                if pic > 0.97: w = w * (0.97 / pic)
                ecrire_wav(out, w); return True
            except Exception as e:
                log('  essai rate', cle, repr(e)[:120])
                await asyncio.sleep(1.5 * (essai + 1))
    return False

async def main():
    voix = lire_voix()
    items, order = lire_index()
    extra = []
    pf = os.path.join(HERE, 'noms_pilotes.txt')
    if os.path.exists(pf):
        for ln in open(pf, encoding='utf-8'):
            ln = ln.strip()
            if '|' in ln:
                s, n = ln.split('|', 1)
                if 'n_' + s not in items: extra.append(('n_' + s, n))
    todo = [(k, items[k][1], items[k][0]) for k in order] + [(k, n, 0.8) for k, n in extra]
    os.makedirs(TMP, exist_ok=True)
    mk = os.path.join(TMP, 'voix.txt')
    try: ancienne = open(mk, encoding='utf-8').read().strip()
    except Exception: ancienne = ''
    if ancienne != voix:   # autre voix : on regenere tout
        for f in os.listdir(TMP):
            if f.endswith('.wav'): os.remove(os.path.join(TMP, f))
        open(mk, 'w', encoding='utf-8').write(voix)
    if not os.path.exists(SAUVE):   # on garde l'ancienne voix (Bono) avant tout remplacement
        os.makedirs(SAUVE)
        for f in os.listdir(VOICE):
            if f.endswith('.wav') or f == 'index.ini': shutil.copy2(os.path.join(VOICE, f), os.path.join(SAUVE, f))
    log(len(todo), 'phrases, voix', voix)
    sem = asyncio.Semaphore(6)
    res = await asyncio.gather(*[une(sem, voix, k, t, d) for k, t, d in todo])
    ok = sum(1 for r in res if r)
    log('Generation :', ok, '/', len(todo))
    if ok < len(todo) * 0.97: log('Trop de phrases manquantes, on reessaiera.'); return 3
    nouvelles = {}
    for f in os.listdir(TMP):
        if f.endswith('.wav'):
            shutil.copy2(os.path.join(TMP, f), os.path.join(VOICE, f))
            nouvelles[f[:-4]] = len(lire_wav(os.path.join(TMP, f))) / SR
    lignes = ["; Voix de l'ingenieur (AC F1 Edition), voix francaise Microsoft : cle=duree|texte", 'VERSION=6|' + voix]
    for k in order: lignes.append('%s=%.2f|%s' % (k, nouvelles.get(k, items[k][0]), items[k][1]))
    for k, n in extra:
        if k in nouvelles: lignes.append('%s=%.2f|%s' % (k, nouvelles[k], n))
    tmpi = os.path.join(VOICE, 'index.ini.tmp')
    open(tmpi, 'w', encoding='utf-8').write('\n'.join(lignes) + '\n')
    os.replace(tmpi, os.path.join(VOICE, 'index.ini'))
    log('TERMINE : voix francaise installee.')
    return 0

if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
