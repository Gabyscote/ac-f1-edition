# -*- coding: utf-8 -*-
"""Dit une phrase avec la voix francaise de l'ingenieur : tts_reply.py <sortie.wav> <voix> (texte sur l'entree standard).
Affiche la duree en secondes. Echec -> code de sortie 1."""
import sys, asyncio, wave
import numpy as np
SR = 22050

async def main(out, voix):
    import edge_tts, miniaudio
    txt = sys.stdin.buffer.read().decode('utf-8').strip()
    if not txt: return 1
    buf = b''
    async for ch in edge_tts.Communicate(txt, voix, rate='+6%').stream():
        if ch['type'] == 'audio': buf += ch['data']
    if not buf: return 1
    d = miniaudio.decode(buf, output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=SR)
    w = np.frombuffer(d.samples, dtype=np.int16).astype(np.float32) / 32768.0
    idx = np.where(np.abs(w) > 0.01)[0]
    if len(idx): w = w[max(0, idx[0] - 900):min(len(w), idx[-1] + 900)]
    r = float(np.sqrt(np.mean(w * w))) if len(w) else 0
    if r > 0: w = w * (0.08 / r)
    pic = float(np.max(np.abs(w))) if len(w) else 0
    if pic > 0.97: w = w * (0.97 / pic)
    with wave.open(out, 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes((np.clip(w, -1, 1) * 32767).astype(np.int16).tobytes())
    print('%.2f' % (len(w) / SR))
    return 0

if __name__ == '__main__':
    try: sys.exit(asyncio.run(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'fr-FR-RemyMultilingualNeural')))
    except Exception as e:
        sys.stderr.write(repr(e)); sys.exit(1)
