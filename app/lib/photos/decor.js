'use strict';
// Fond des photos : dessine par le launcher derriere la voiture detouree, donc modifiable sans refaire une seule photo.
// Un fond est une liste de formes pleines, chacune avec un degrade : la meme liste sert a l'ecran (canvas) et aux vignettes (Atelier.cs).
// Coordonnees : fractions de l'image (0 a 1) ; forme = { p: [[x, y]...], g: [x0, y0, x1, y1], a: '#rrggbb', b: '#rrggbb' }.
const STYLE = 1;       // a augmenter quand le dessin change : les vignettes se refont toutes seules
const SOL = 0.47;      // ligne ou le mur rencontre le sol
const RATIO = 16 / 9;

const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const fois = (h, k) => hex(rgb(h).map(v => v * k));

// garde la partie d'un polygone d'un cote d'une horizontale (dessus : y <= lim)
function couper(p, lim, dessus) {
  const dedans = q => dessus ? q[1] <= lim : q[1] >= lim, out = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    if (dedans(a)) out.push(a);
    if (dedans(a) !== dedans(b)) { const t = (lim - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, lim]); }
  });
  return out;
}

// bandes diagonales : position a gauche et a droite, demi-epaisseur, couleur (indice). Un ton sous la couleur vraie : la voiture reste la plus vive.
const TON = 0.86;
const BANDES = [
  { g: 0.62, d: 0.02, e: 0.150, c: 0 },
  { g: 0.34, d: -0.26, e: 0.036, c: 1 },
  { g: 0.835, d: 0.235, e: 0.014, c: 2 },
];

function dessin(bandes) {
  const c = [bandes[0], bandes[1] || fois(bandes[0], 0.55), bandes[2] || '#ebebeb'];
  const halo = fois(c[0], 0.13), f = [];
  const plein = (y0, y1, a, b) => f.push({ p: [[0, y0], [1, y0], [1, y1], [0, y1]], g: [0, y0, 0, y1], a, b });
  plein(0, SOL + 0.004, '#050507', halo);   // mur, un peu sous le sol : pas de filet clair a la jointure
  plein(SOL, 1, fois(c[0], 0.085), '#020203'); // sol
  for (const b of BANDES) {
    const p = [[0, b.g - b.e], [1, b.d - b.e], [1, b.d + b.e], [0, b.g + b.e]];
    const mur = couper(p, SOL, true);
    if (mur.length > 2) f.push({ p: mur, g: [0, 0, 1, 0], a: fois(c[b.c], TON), b: fois(c[b.c], TON) });
    // la meme bande dans le sol, sombre, qui s'efface vite
    const fin = SOL + 0.2, bas = couper(p.map(([x, y]) => [x, 2 * SOL - y]), SOL, false);
    const vu = bas.length > 2 ? couper(bas, fin, true) : [];
    if (vu.length > 2) f.push({ p: vu, g: [0, SOL, 0, fin], a: fois(c[b.c], 0.2), b: fois(c[0], 0.05) });
  }
  return f;
}

// signature du fond d'une livree : change si une couleur ou le style change
const cle = bandes => STYLE + ':' + bandes.join(',').toLowerCase();
// forme texte lue par Atelier.cs : « x,y x,y…/x0,y0,x1,y1/#a/#b » separees par « ; »
const n = v => String(Math.round(v * 1e5) / 1e5);
const texte = bandes => dessin(bandes).map(f => f.p.map(q => q.map(n).join(',')).join(' ') + '/' + f.g.map(n).join(',') + '/' + f.a + '/' + f.b).join(';');

module.exports = { dessin, texte, cle, SOL, RATIO, STYLE };
