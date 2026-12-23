# Dessine app/extras/cameras/AC_Paddock_Cameras/visiere.png : l'interieur d'un casque integral vu par le pilote. python3 <ce fichier> <sortie.png>
# L'image est 6 % plus grande que l'ecran (marge pour le mouvement de la tete) : tout est place par rapport a l'ecran, de -1 a 1.
import sys
import numpy as np
from PIL import Image, ImageFilter

L, H, M = 1920, 1080, 1.06
x, y = np.meshgrid(np.linspace(-M, M, L, dtype='f4'), np.linspace(-M, M, H, dtype='f4'))
lisse = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
flou = lambda a, r: np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(r)), 'f4') / 255

# ouverture : haut un peu bombe, coins ronds, cotes hors de l'ecran, bas releve au milieu (nez)
haut, bas = 0.87 - 0.03 * x ** 2, 0.90 + 0.035 * x ** 2 - 0.03 * np.exp(-(x / 0.22) ** 2)
b = np.where(y < 0, haut, bas)
d = (np.abs(x / 1.03) ** 6.5 + np.abs(y / b) ** 5.5) ** (1 / 6) - 1  # > 0 : dans le casque

# matieres : joint de caoutchouc, puis mousse sombre qui s'eteint vers l'exterieur
bruit = np.random.default_rng(88).random((H // 3, L // 3), dtype='f4')
grain = flou(np.asarray(Image.fromarray(np.uint8(bruit * 255)).resize((L, H), Image.BICUBIC), 'f4') / 255, 1.5) - 0.5
mousse = (0.075 + 0.05 * grain) * (1 - lisse(0.03, 0.16, d))
eclairage = 0.55 + 0.45 * lisse(-0.2, 1, y)  # la lumiere tombe surtout sur le bas du casque
joint = 0.16 * np.exp(-((d - 0.012) / 0.006) ** 2) + 0.07 * np.exp(-((d - 0.034) / 0.004) ** 2)
gris = np.clip(0.018 + (mousse + joint) * eclairage, 0, 1)

# opacite : casque plein, ombre douce au bord, bande teintee en haut de la visiere, tres leger voile
plein = flou(lisse(-0.004, 0.010, d), 3.5)  # pres de l'oeil : bord un peu flou
ombre = 0.42 * np.exp(np.minimum(d, 0) / 0.035)
bande = 0.50 * (1 - lisse(-0.80, -0.70, y - 0.03 * x ** 2))
voile = 1 - (1 - ombre) * (1 - bande) * (1 - 0.03)
alpha = plein + (1 - plein) * voile
c = gris * plein / np.maximum(alpha, 1e-4)
teinte = np.stack([c * 0.98, c, c * 1.06], -1)
img = np.dstack([teinte, alpha])
img += (np.random.default_rng(8).random((H, L, 1), dtype='f4') - 0.5) / 255  # evite les paliers dans les degrades
Image.fromarray(np.uint8(np.clip(img, 0, 1) * 255 + 0.5), 'RGBA').save(sys.argv[1])
