# -*- coding: utf-8 -*-
"""Micro de l'ingenieur (reconnaissance Whisper, sur le PC, sans Internet une fois le modele telecharge).
Commandes sur l'entree standard : start | stop <mots utiles> | ping. Reponses JSON, une par ligne."""
import sys, json, time
import numpy as np

# priorite basse : la reconnaissance vocale ne doit jamais voler du processeur au jeu
try:
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x00004000)  # BELOW_NORMAL
except Exception:
    pass

def out(o):
    sys.stdout.write(json.dumps(o, ensure_ascii=False) + '\n'); sys.stdout.flush()

MODEL = sys.argv[1] if len(sys.argv) > 1 else 'small'
ROOT = sys.argv[2] if len(sys.argv) > 2 else None
buf = []
rec = None

def cb(indata, frames, t, status):
    buf.append(indata[:, 0].copy())

# chargement (environ 500 Mo) : lectures disque en priorite basse, pour ne pas ralentir le launcher qui s'ouvre au meme moment
def fond(on):
    try:
        k = ctypes.windll.kernel32
        k.GetCurrentThread.restype = ctypes.c_void_p
        k.SetThreadPriority(ctypes.c_void_p(k.GetCurrentThread()), 0x00010000 if on else 0x00020000)  # THREAD_MODE_BACKGROUND_BEGIN / END
    except Exception:
        pass

fond(True)
try:
    import sounddevice as sd
    from faster_whisper import WhisperModel
    model = WhisperModel(MODEL, device='cpu', compute_type='int8', cpu_threads=2, download_root=ROOT)
    fond(False)
    # chauffe (le premier passage est plus lent)
    list(model.transcribe(np.zeros(16000, dtype='float32'), language='fr')[0])
    out({'ready': True, 'mic': str(sd.query_devices(kind='input').get('name', ''))})
except Exception as e:
    out({'ready': False, 'error': repr(e)}); sys.exit(1)

for line in sys.stdin:
    cmd = line.strip()
    try:
        if cmd == 'start':
            buf = []
            if rec is not None:
                try: rec.stop(); rec.close()
                except Exception: pass
            rec = sd.InputStream(samplerate=16000, channels=1, dtype='float32', callback=cb)
            rec.start()
            out({'started': True})
        elif cmd.startswith('stop'):
            prompt = cmd[4:].strip()
            time.sleep(0.5)   # fin de la phrase
            if rec is not None:
                try: rec.stop(); rec.close()
                except Exception: pass
                rec = None
            a = np.concatenate(buf) if buf else np.zeros(0, dtype='float32')
            buf = []
            if len(a) < 16000 * 0.4:
                out({'text': '', 'dur': len(a) / 16000.0}); continue
            pk = float(np.max(np.abs(a))) or 1.0
            if pk < 0.5: a = a * (0.5 / pk)   # micro faible : on remonte le niveau
            segs, _ = model.transcribe(a, language='fr', beam_size=3, vad_filter=True,
                                       initial_prompt=prompt or None, condition_on_previous_text=False)
            out({'text': ' '.join(s.text.strip() for s in segs).strip(), 'dur': len(a) / 16000.0, 'peak': pk})
        elif cmd == 'ping':
            out({'ok': True})
    except Exception as e:
        out({'error': repr(e)})
