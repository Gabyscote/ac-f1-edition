'use strict';
// Symboles des touches : une palette ressemble a une palette, une molette a une molette, la croix montre sa direction, le clavier une touche.
// Memes dessins que dans le jeu (lua/Gaby_Strategie_IA/symboles.lua). Une touche : voir lib/touches.js.

const VK = { 8: 'Retour arr.', 9: 'Tab', 13: 'Entrée', 16: 'Maj', 17: 'Ctrl', 18: 'Alt', 19: 'Pause', 20: 'Verr. maj', 27: 'Échap', 32: 'Espace', 33: 'Page ↑', 34: 'Page ↓', 35: 'Fin', 36: 'Début', 37: '←', 38: '↑', 39: '→', 40: '↓', 44: 'Impr.', 45: 'Inser', 46: 'Suppr',
  91: 'Win', 106: 'Num *', 107: 'Num +', 109: 'Num −', 110: 'Num .', 111: 'Num /', 144: 'Verr. num', 160: 'Maj G', 161: 'Maj D', 162: 'Ctrl G', 163: 'Ctrl D' };
const toucheClavier = k => VK[k] || (k >= 48 && k <= 57 || k >= 65 && k <= 90 ? String.fromCharCode(k) : k >= 96 && k <= 105 ? 'Num ' + (k - 96) : k >= 112 && k <= 135 ? 'F' + (k - 111) : 'Touche ' + k);
const PADNOM = { LSHOULDER: 'LB', RSHOULDER: 'RB', BACK: 'Back', START: 'Start', LTHUMB_PRESS: 'L3', RTHUMB_PRESS: 'R3' };
const DPAD = { DPAD_LEFT: 0, DPAD_UP: 1, DPAD_RIGHT: 2, DPAD_DOWN: 3 };
const PADCOL = { A: '#5bbf4a', B: '#e2483d', X: '#3f8be0', Y: '#f0b928' };
const SENS = ['gauche', 'haut', 'droite', 'bas'];
const FORME_NOM = { rond: 'bouton', 'palette-g': 'palette gauche', 'palette-d': 'palette droite', 'molette-moins': 'molette vers la gauche', 'molette-plus': 'molette vers la droite' };
const formeDe = t => ((STATE && STATE.boutons && STATE.boutons[t.dev]) || {})[t.b] || 'rond';
// le nom en clair : pour l'infobulle, et la ou le dessin seul ne suffit pas
function nomTouche(t) {
  if (t.avec != null) return nomTouche({ dev: t.dev, b: t.avec }) + ' maintenu, puis ' + nomTouche(Object.assign({}, t, { avec: null }));
  if (t.k) return 'touche ' + toucheClavier(t.k);
  if (t.x) return t.x in DPAD ? 'croix, ' + SENS[DPAD[t.x]] : 'bouton ' + (PADNOM[t.x] || t.x);
  if (t.pov != null) return 'croix du volant, ' + SENS[t.pov];
  const f = formeDe(t);
  return FORME_NOM[f] + (/^palette/.test(f) ? '' : ' ' + (t.b + 1));
}
// dessin dans un carre de 32
function dessinForme(f, n) {
  const num = (y, s) => '<text x="16" y="' + y + '" font-size="' + s + '" text-anchor="middle" fill="currentColor">' + n + '</text>';
  if (/^palette/.test(f)) {
    // l'arc du volant, et la palette qui depasse derriere
    return '<g' + (f === 'palette-d' ? ' transform="matrix(-1 0 0 1 32 0)"' : '') + '><path d="M29 2C21.5 8.5 21.5 23.5 29 30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".5"/>'
      + '<path d="M20.5 3.5C11 2.5 3.5 8 3.5 16C3.5 24 11 29.5 20.5 28.5C17.8 21 17.8 11 20.5 3.5Z" fill="currentColor"/></g>';
  }
  if (/^molette/.test(f)) {
    const g = f === 'molette-moins';
    return '<circle cx="16" cy="17.5" r="9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2.1 1.215"/>' + num(21.5, 11)
      + '<g' + (g ? '' : ' transform="matrix(-1 0 0 1 32 0)"') + '><path d="M25.8 8.300A13.5 13.5 0 0 0 7.5 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M3.6 9.900L10.9 9.600L6.7 3.400Z" fill="currentColor"/></g>';
  }
  return '<circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-width="2"/>' + num(21, 14);
}
function dessinCroix(sens) {
  return '<path d="M12 3.500H20V12H28.500V20H20V28.500H12V20H3.500V12H12Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" opacity=".6"/>'
    + '<path d="M12.9 13.400V4.400H19.100V13.400L16 16.500Z" fill="currentColor" transform="rotate(' + [270, 0, 90, 180][sens] + ' 16 16)"/>';
}
function symbole(t, taille) {
  const s = taille || 34, svg = d => h('span', { class: 'sym', title: nomTouche(t), role: 'img', 'aria-label': nomTouche(t), html: '<svg viewBox="0 0 32 32" width="' + s + '" height="' + s + '">' + d + '</svg>' });
  if (t.k) return h('span', { class: 'sym cap', title: nomTouche(t), style: { height: Math.round(s * 0.84) + 'px', minWidth: Math.round(s * 0.84) + 'px', fontSize: Math.round(s * 0.44) + 'px' } }, toucheClavier(t.k));
  if (t.x) return t.x in DPAD ? svg(dessinCroix(DPAD[t.x])) : PADCOL[t.x] ? svg('<circle cx="16" cy="16" r="13" fill="' + PADCOL[t.x] + '"/><text x="16" y="21.5" font-size="15" text-anchor="middle" fill="#0b0c10">' + t.x + '</text>')
    : h('span', { class: 'sym cap pad', style: { height: Math.round(s * 0.74) + 'px', fontSize: Math.round(s * 0.42) + 'px' } }, PADNOM[t.x] || t.x);
  const seul = t.pov != null ? svg(dessinCroix(t.pov)) : svg(dessinForme(formeDe(t), t.b + 1));
  return t.avec != null ? h('span', { class: 'sym2' }, symbole({ dev: t.dev, b: t.avec }, s), '+', seul) : seul;
}
// toutes les touches d'une action : volant ou manette, puis clavier
const symboles = (touches, taille) => ['volant', 'manette', 'clavier'].filter(s => touches[s]).map(s => symbole(touches[s], taille));
