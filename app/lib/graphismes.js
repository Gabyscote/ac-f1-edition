'use strict';
// Graphismes automatiques : plus legers quand la grille est pleine ou qu'il pleut, plus beaux seul en piste.
// Tout part du reglage habituel du joueur (Documents\Assetto Corsa\cfg\video.ini, commun avec Content Manager) : on monte ou on descend
// de quelques crans pendant la partie, puis ses valeurs reviennent (va-et-vient.js). Une option coupee par le joueur reste coupee, et
// l'ecran, la definition, la synchro verticale, le filtre, CSP et Pure ne sont jamais touches.
// data/graphismes.json : { choix: { solo, plein, pluie, seuil }, dernier }
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur } = require('./volant');

// crans : [-2, -1, +1, +2] = nombre de marches dans l'echelle ; plancher : jamais plus bas que ca
const REGLAGES = [
  { id: 'reflets', label: 'Reflets : faces par image', sect: 'CUBEMAP', key: 'FACES_PER_FRAME', echelle: [1, 2, 3, 6], crans: [-2, -1, 1, 2] },
  { id: 'refletsTaille', label: 'Reflets : finesse', sect: 'CUBEMAP', key: 'SIZE', echelle: [512, 1024, 2048], crans: [-1, 0, 1, 2] },
  { id: 'ombres', label: 'Ombres', sect: 'VIDEO', key: 'SHADOW_MAP_SIZE', echelle: [1024, 2048, 4096], crans: [-2, -1, 1, 2] },
  { id: 'fumee', label: 'Fumée', sect: 'EFFECTS', key: 'SMOKE', echelle: [1, 2, 3, 4, 5], crans: [-2, -1, 0, 1] },
  { id: 'retros', label: 'Rétroviseurs', sect: 'MIRROR', key: 'SIZE', echelle: [256, 512, 1024], crans: [-1, 0, 0, 0] },
  { id: 'decor', label: 'Détail du décor', sect: 'ASSETTOCORSA', key: 'WORLD_DETAIL', echelle: [1, 2, 3, 4, 5], plancher: 3, crans: [-1, 0, 1, 2] },
  { id: 'textures', label: 'Netteté des textures', sect: 'VIDEO', key: 'ANISOTROPIC', echelle: [2, 4, 8, 16], crans: [0, 0, 1, 2] },
  { id: 'bords', label: 'Lissage des bords', sect: 'VIDEO', key: 'AASAMPLES', echelle: [2, 4, 8], crans: [-1, 0, 0, 1] },
];
const DEFAUT = { solo: 1, plein: -1, pluie: -1, seuil: 16 };
const SEUIL = { min: 8, max: 40 };

const entier = (v, lo, hi, def) => (v != null && v !== '' && isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : def);
function nettoyer(c) {
  c = c || {};
  return { solo: entier(c.solo, 0, 2, DEFAUT.solo), plein: entier(c.plein, -2, 0, DEFAUT.plein), pluie: entier(c.pluie, -2, 0, DEFAUT.pluie), seuil: entier(c.seuil, SEUIL.min, SEUIL.max, DEFAUT.seuil) };
}
// course : { voitures, pluie } -> cran de -2 (tres leger) a +2 (au plus beau)
function niveau(course, choix) {
  const n = (course.voitures === 1 ? choix.solo : course.voitures >= choix.seuil ? choix.plein : 0) + (course.pluie ? choix.pluie : 0);
  return Math.max(-2, Math.min(2, n));
}
function marche(r, v, n) { // valeur n marches plus loin ; v hors echelle (option coupee, valeur inconnue) : inchangee
  if (!(v >= r.echelle[0])) return v;
  for (let i = 0; i < Math.abs(n); i++) {
    const suite = n < 0 ? r.echelle.filter(x => x < v && x >= (r.plancher || 0)).pop() : r.echelle.find(x => x > v);
    if (suite == null) break;
    v = suite;
  }
  return v;
}
// trois ecrans et casque VR demandent deja beaucoup : on n'y ajoute rien
const lourd = txt => /TRIPLE|OCULUS|OPENVR|OPENXR/i.test(valeur(txt, 'CAMERA', 'MODE') || '');
// changements a faire dans video.ini : [{ sect, key, base, partie }] ; une valeur absente du fichier n'est jamais ajoutee
function changements(txt, n) {
  if (n > 0 && lourd(txt)) n = 0;
  if (!n) return [];
  const k = { '-2': 0, '-1': 1, 1: 2, 2: 3 }[n], out = [];
  for (const r of REGLAGES) {
    const base = valeur(txt, r.sect, r.key);
    if (base == null || base === '' || !isFinite(+base)) continue;
    const v = marche(r, +base, r.crans[k]);
    if (v !== +base) out.push({ sect: r.sect, key: r.key, base, partie: String(v) });
  }
  return out;
}

// ---- etat du moteur
let O = null; // { data, docsAc: () => dossier }
const fichier = () => path.join(O.data, 'graphismes.json');
const lire = () => { const d = U.readJson(fichier(), {}) || {}; return { choix: nettoyer(d.choix), dernier: d.dernier || null }; };
const video = () => path.join(O.docsAc() || '', 'cfg', 'video.ini');
const noter = dernier => U.writeJson(fichier(), Object.assign(lire(), { dernier: Object.assign({ at: Date.now() }, dernier) }));
const VV = require('./va-et-vient').creer({ nom: 'Graphismes', trace: () => path.join(O.data, 'graphismes_partie.json'),
  remplace: t => noter({ voitures: t.voitures, pluie: t.pluie, niveau: t.niveau, etat: 'remplace' }) });

// Debut d'une partie AC Paddock ; o : { voitures, pluie } ou { enLigne: true } (rien ne change). Ne bloque jamais un lancement.
function debut(o) {
  if (!O) return;
  VV.essai(() => {
    if (Game.isAcRunning()) return;
    VV.nettoyer();
    if (o.enLigne) return noter({ etat: 'enligne' });
    const file = video(), course = { voitures: o.voitures, pluie: !!o.pluie };
    if (!U.exists(file)) return noter(Object.assign(course, { etat: 'absent' }));
    const n = niveau(course, lire().choix), txt = VV.habituel(file), ch = changements(txt, n);
    VV.poser(file, ch, Object.assign({ niveau: n }, course));
    noter(Object.assign({ niveau: n }, course, { etat: ch.length ? 'applique' : n > 0 && lourd(txt) ? 'lourd' : n ? 'limite' : 'habituel' }));
  });
}
function init(o) { O = o; }

// ---- page « Graphismes »
function vue() {
  const d = lire(), file = video(), S = SEUIL, base = { choix: d.choix, dernier: d.dernier, seuil: S, ok: U.exists(file) };
  if (!base.ok) return base;
  const txt = VV.habituel(file), c = d.choix;
  const cas = [['solo', { voitures: 1 }], ['plein', { voitures: c.seuil }], ['pluie', { voitures: 2, pluie: true }], ['pleinPluie', { voitures: c.seuil, pluie: true }]]
    .map(([id, course]) => { const n = niveau(course, c); return { id, niveau: n, ch: changements(txt, n) }; });
  return Object.assign(base, { lourd: lourd(txt), lignes: REGLAGES.filter(r => valeur(txt, r.sect, r.key)).map(r => {
    const h = valeur(txt, r.sect, r.key), o = { id: r.id, label: r.label, habituel: +h, cas: {} };
    for (const x of cas) { const m = x.ch.find(y => y.sect === r.sect && y.key === r.key); o.cas[x.id] = m ? +m.partie : +h; }
    return o;
  }) });
}
function enregistrer(choix) { U.writeJson(fichier(), Object.assign(lire(), { choix: nettoyer(choix) })); return vue(); }

module.exports = { init, debut, annuler: () => { if (O) VV.annuler(); }, demarrage: () => { if (O) VV.demarrage(); }, vue, enregistrer, niveau, changements, nettoyer, REGLAGES };
