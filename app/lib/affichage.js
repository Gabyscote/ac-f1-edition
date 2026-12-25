'use strict';
// Un seul affichage en course. Une vingtaine d'applis peuvent ouvrir des fenetres : au lancement, seules celles utiles a la categorie
// restent ouvertes, sur le bureau du HUD CMRT, et les fenetres qui montrent deux fois la meme chose sont fermees.
// Les places choisies par le joueur ne changent jamais, et son fichier (Documents\Assetto Corsa\cfg\acos.ini) revient a la fermeture du jeu
// (va-et-vient.js). Une fenetre qu'il ouvre ou ferme pendant une course est retenue pour cette categorie.
// data/affichage.json : { actif, choix: { categorie: { element: true/false } } } ; seuls les ecarts au choix conseille sont gardes
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur } = require('./volant');

const SOLO = 'solo'; // seul en piste : contre-la-montre, course libre
// hud : fenetre du HUD CMRT ; ia : fenetre de Gaby_Strategie_IA ; solo : utile seul en piste ; course : utile avec des adversaires
const ELEMENTS = [
  { id: 'classement', label: 'Classement', hud: 'Leaderboard', course: true },
  { id: 'secteurs', label: 'Tours et secteurs', hud: 'Sectors', course: true, solo: true },
  { id: 'compteur', label: 'Vitesse et rapport', hud: 'Gearbox', course: true, solo: true },
  { id: 'pneus', label: 'Pneus', hud: 'Tyres', course: true, solo: true },
  { id: 'carte', label: 'Carte du circuit', hud: 'Map', course: true, solo: true },
  { id: 'radar', label: 'Radar des voitures proches', hud: 'Radar', course: true },
  { id: 'degats', label: 'Dégâts', hud: 'Damage', course: true },
  { id: 'drapeaux', label: 'Drapeaux et direction de course', hud: 'Flags', course: true },
  { id: 'limites', label: 'Limites de piste', hud: 'Limits', course: true, solo: true },
  { id: 'penalites', label: 'Pénalités', hud: 'Penalty', course: true },
  { id: 'strategie', label: 'Fenêtre d\'arrêt', hud: 'Pit Strategy', course: true, sauf: ['fe', 'f3', 'f4'] }, // pas d'arret dans ces courses
  { id: 'stands', label: 'Chrono des stands', ia: 'pit', course: true, sauf: ['fe', 'f3', 'f4'] },
  { id: 'radio', label: 'Radio de l\'ingénieur', ia: 'radiotv', course: true },
  { id: 'ecart', label: 'Écart au meilleur tour', hud: 'Deltabar', solo: true },
  { id: 'pedales', label: 'Pédales', hud: 'Pedals' },
  { id: 'objectifs', label: 'Objectifs de la course', ia: 'objectifs' },
];
// toujours la : le menu au volant ne se dessine que quand on l'appelle
const MENU = 'Menu F1';
// fenetres d'autres applis qui montrent la meme chose que le HUD ; ces applis continuent de travailler, seule la fenetre est fermee
const DOUBLONS = [/^RSS Race Lab_(formula_|telemetry_)/, /^Formula E_(hud|broadcast|tower)$/, /^Nuzzis (FIA|FIA DRS|Pit|Quali|AI Battery Control|Rolling Start) App_(main|debug)$/,
  /^APEX_apex_hud$/, /^LapAlly_/, /^VIVID F1 /, /^F1 2025 Lap Timing HUD_lapTimer$/, /^CMRT Broadcast HUD_/];
const PRE = 'IMGUI_LUA_', HUD = 'CMRT Complete HUD_WINDOW_', IA = 'Strategie IA_';

// ---- etat du moteur
let O = null; // { data, docsAc: () => dossier, acRoot: () => dossier, S }
const fichier = () => path.join(O.data, 'affichage.json');
const lire = () => { const d = U.readJson(fichier(), {}) || {}; return { actif: d.actif !== false, choix: d.choix || {} }; };
const acos = () => path.join(O.docsAc() || '', 'cfg', 'acos.ini');
const CP = () => require('./v2/course-perso');
const cats = () => [{ id: SOLO, label: 'Seul en piste', color: '#9aa0aa' }].concat(CP().GROUPS.map(x => ({ id: x.id, label: x.label, color: x.color })));

const conseille = (cat, e) => (cat === SOLO ? !!e.solo : !!e.course && !(e.sauf || []).includes(cat));
function profil(cat) {
  const c = lire().choix[cat] || {};
  return Object.fromEntries(ELEMENTS.map(e => [e.id, e.id in c ? !!c[e.id] : conseille(cat, e)]));
}
function retenir(cat, id, on) {
  const e = ELEMENTS.find(x => x.id === id);
  if (!e) throw new Error('Élément d\'affichage inconnu');
  const d = lire(), c = Object.assign({}, d.choix[cat]);
  if (!!on === conseille(cat, e)) delete c[id]; else c[id] = !!on;
  if (Object.keys(c).length) d.choix[cat] = c; else delete d.choix[cat];
  U.writeJson(fichier(), d);
}

// Le jeu numerote les fenetres du HUD dans l'ordre de son manifeste. Dragy en est retire pendant une partie AC Paddock (apps.js).
function fenetres() {
  const f = path.join(O.acRoot() || '', 'apps', 'lua', 'CMRT-Complete-HUD', 'manifest.ini');
  if (!U.exists(f)) return null;
  const noms = fs.readFileSync(f, 'utf8').split(/^\[WINDOW_\.\.\.\]/m).slice(1).map(b => (/^\s*NAME\s*=\s*CMRT ([^\r\n]*?)\s*$/m.exec(b) || [])[1]).filter(n => n !== 'Dragy');
  return e => { if (e.ia) return IA + e.ia; const i = noms.indexOf(e.hud); return i < 0 ? null : HUD + i; };
}
// bureau du jeu (il y en a quatre) ou le joueur a range le HUD : celui ou le plus de fenetres du HUD sont ouvertes
function bureau(txt) {
  const n = [0, 1, 2, 3].map(d => (txt.match(new RegExp('^\\[DESK_' + d + '_FORM_' + PRE + HUD + '\\d+\\]\\r?\\nVISIBLE=1', 'gm')) || []).length);
  return n.indexOf(Math.max(...n));
}
// changements a faire dans acos.ini ; une fenetre que le jeu n'a jamais creee n'est pas ajoutee
function changements(txt, p, nomDe) {
  const d = bureau(txt), out = [], pose = {};
  const mettre = (nom, on) => {
    const sect = 'DESK_' + d + '_FORM_' + PRE + nom, base = valeur(txt, sect, 'VISIBLE'), partie = on ? '1' : '0';
    if (base != null && base !== partie) out.push({ sect, key: 'VISIBLE', base, partie });
    return sect;
  };
  for (const e of ELEMENTS) { const nom = nomDe(e); if (nom) pose[e.id] = { sect: mettre(nom, p[e.id]), on: p[e.id] }; }
  const menu = nomDe({ hud: MENU });
  if (menu) mettre(menu, true);
  const re = new RegExp('^\\[DESK_' + d + '_FORM_' + PRE + '([^\\]]+)\\]', 'gm');
  for (let m; (m = re.exec(txt));) if (DOUBLONS.some(x => x.test(m[1]))) mettre(m[1], false);
  const sel = valeur(txt, 'HEADER', 'DESKTOP_SELECTED');
  if (sel != null && sel !== String(d)) out.push({ sect: 'HEADER', key: 'DESKTOP_SELECTED', base: sel, partie: String(d) });
  return { ch: out, pose };
}

const trace = () => path.join(O.data, 'affichage_partie.json');
const VV = require('./va-et-vient').creer({ nom: 'Affichage', trace, remplace: () => {}, avantRangement: () => apprendre() });
// fenetre ouverte ou fermee par le joueur pendant la partie : c'est son choix pour cette categorie
function apprendre() {
  const t = U.readJson(trace(), null);
  if (!t || !t.pose || t.appris || !U.exists(t.file)) return;
  const txt = fs.readFileSync(t.file, 'latin1');
  for (const id of Object.keys(t.pose)) {
    const v = valeur(txt, t.pose[id].sect, 'VISIBLE');
    if (v != null && (v === '1') !== t.pose[id].on) retenir(t.cat, id, v === '1');
  }
  U.writeJson(trace(), Object.assign(t, { appris: true }));
}

function categorieDe(id) {
  const car = ((O.S.content || {}).cars || {})[id];
  return car ? CP().groupOf(car, CP().groupIndex(O.S)) : 'f1';
}
// Debut d'une partie AC Paddock ; o : { car, cat, voitures }. Ne bloque jamais un lancement.
function debut(o) {
  if (!O) return;
  VV.essai(() => {
    if (Game.isAcRunning()) return;
    VV.nettoyer();
    if (!lire().actif) return;
    const file = acos(), nomDe = fenetres();
    if (!nomDe || !U.exists(file)) return;
    const cat = o.voitures === 1 ? SOLO : o.cat || categorieDe(o.car);
    const r = changements(VV.habituel(file), profil(cat), nomDe);
    VV.poser(file, r.ch, { cat, pose: r.pose });
  });
}
function init(o) { O = o; }

// ---- page « Affichage en course »
function vue() {
  const file = acos(), nomDe = fenetres(), d = lire(), ok = !!nomDe && U.exists(file), L = cats();
  const out = { ok, hud: !!nomDe, actif: d.actif, categories: L.map(c => Object.assign({ regle: !!d.choix[c.id] }, c)), profils: Object.fromEntries(L.map(c => [c.id, profil(c.id)])),
    elements: ELEMENTS.map(e => ({ id: e.id, label: e.label })) };
  if (!ok) return out;
  // place de chaque fenetre sur l'ecran, en pourcentage, pour l'apercu
  const lis = f => (U.exists(f) ? fs.readFileSync(f, 'latin1') : ''), cfg = path.dirname(file);
  const video = lis(path.join(cfg, 'video.ini')), pos = lis(path.join(cfg, 'extension', 'state', 'imgui_settings.ini')), b = bureau(lis(file));
  const W = +valeur(video, 'VIDEO', 'WIDTH') || 1920, H = +valeur(video, 'VIDEO', 'HEIGHT') || 1080;
  out.ecran = [W, H];
  out.elements.forEach((e, i) => {
    const nom = nomDe(ELEMENTS[i]), p = nom && String(valeur(pos, 'IMGUI_APP_POS_SIZE_' + b, PRE + nom) || '').split(',').map(Number);
    if (p && p.length >= 4 && p.slice(0, 4).every(isFinite)) e.place = [p[0] / W, p[1] / H, p[2] / W, p[3] / H].map(x => Math.round(x * 1000) / 10);
  });
  return out;
}
// b : { actif } ou { cat, id, on } ou { cat, defaut: true }
function enregistrer(b) {
  if (typeof b.actif === 'boolean') U.writeJson(fichier(), Object.assign(lire(), { actif: b.actif }));
  if (b.cat) {
    if (!cats().some(c => c.id === b.cat)) throw new Error('Catégorie inconnue');
    if (b.defaut) { const d = lire(); delete d.choix[b.cat]; U.writeJson(fichier(), d); } else retenir(b.cat, b.id, b.on);
  }
  return vue();
}

module.exports = { init, debut, apprendre, annuler: () => { if (O) VV.annuler(); }, demarrage: () => { if (O) VV.demarrage(); }, vue, enregistrer, changements, ELEMENTS };
