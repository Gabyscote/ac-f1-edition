# -*- coding: utf-8 -*-
"""Enregistre une liste de phrases avec la voix francaise de l'ingenieur, en un seul lancement.
Entree standard (JSON) : { "voice": "...", "items": [["sortie.wav", "texte"], ...], "rate": "+4%", "sr": 24000 }. Une phrase ratee est simplement absente."""
import sys, os, json, asyncio, wave
import numpy as np
SR = 22050 # le jeu ; le commentateur de la presentation demande 24000, la qualite d'origine de la voix

def ecrire(buf, out, sr=SR):
    import miniaudio
    d = miniaudio.decode(buf, output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=sr)
    w = np.frombuffer(d.samples, dtype=np.int16).astype(np.float32) / 32768.0
    idx = np.where(np.abs(w) > 0.01)[0]
    if not len(idx): return
    w = w[max(0, idx[0] - 600):min(len(w), idx[-1] + 600)]
    r = float(np.sqrt(np.mean(w * w)))
    if r > 0: w = w * (0.08 / r)
    pic = float(np.max(np.abs(w)))
    if pic > 0.97: w = w * (0.97 / pic)
    tmp = out + '.tmp'
    with wave.open(tmp, 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr)
        f.writeframes((np.clip(w, -1, 1) * 32767).astype(np.int16).tobytes())
    os.replace(tmp, out)   # le jeu ne voit jamais un fichier a moitie ecrit

async def une(sem, voix, out, txt, debit, sr):
    import edge_tts
    async with sem:
        for essai in range(2):
            try:
                buf = b''
                async for ch in edge_tts.Communicate(txt, voix, rate=debit).stream():
                    if ch['type'] == 'audio': buf += ch['data']
                if buf: ecrire(buf, out, sr); return
            except Exception as e:
                sys.stderr.write(repr(e)[:120] + '\n')
                await asyncio.sleep(1 + essai)

async def main():
    d = json.loads(sys.stdin.buffer.read().decode('utf-8'))
    sem = asyncio.Semaphore(4)
    await asyncio.gather(*[une(sem, d['voice'], o, t, d.get('rate') or '+6%', int(d.get('sr') or SR)) for o, t in d['items']])

if __name__ == '__main__':
    asyncio.run(main())
