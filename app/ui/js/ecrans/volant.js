'use strict';
// Volant et cameras : un profil par categorie (retour de force, vues), applique au lancement d'une course et retire a la fermeture du jeu.

const VOL = { cat: null, timers: {} }; // une attente par categorie : passer vite a la suivante ne perd rien
const VOL_EFFETS = [
  ['curbs', 'Vibreurs', 'Secousses quand tu montes sur un vibreur'],
  ['road', 'Relief de la piste', 'Bosses et grain de la route'],
  ['slips', 'Glisse', 'Vibration quand les pneus décrochent'],
  ['abs', 'ABS', 'Vibration quand l\'ABS se déclenche'],
];
const VOL_ETAT = {
  habituel: c => c + ' : ton réglage habituel, sans changement.',
  applique: c => c + ' : profil appliqué.',
  remplace: c => c + ' : profil non appliqué, Content Manager a mis son propre préréglage de commandes pour cette voiture.',
  manette: c => c + ' : profil non appliqué, le jeu est réglé pour la manette ou le clavier.',
  absent: c => c + ' : profil non appliqué, les commandes du jeu sont introuvables.',
};

const CAM_OPTIONS = [
  ['tv', 'TV Pod', 'Remplace la vue capot, touche F1 en course'],
  ['poursuite', 'Vue de poursuite', 'Distance selon la taille de la voiture'],
  ['casque', 'Casque visible', 'Vue intérieure, seulement avec certains pilotes 3D'],
  ['gouttes', 'Gouttes sur l\'écran', 'Plus visibles sous la pluie'],
];
const CAM_TYPE = { formule: 'monoplace', proto: 'prototype', gt: 'GT', route: 'voiture de route' };
const CAM_ETAT = {
  habituel: c => c + ' : tes vues habituelles.',
  applique: c => c + ' : caméras mises en place.',
  remplace: c => c + ' : mises en place en partie, un autre programme a changé les réglages de CSP.',
  csp: c => c + ' : pas de caméras, Custom Shaders Patch est introuvable.',
  appli: c => c + ' : pas de TV Pod, l\'appli du launcher manque dans le jeu.',
};

async function renderVolant() {
  crumbs('Accueil', 'Volant et caméras');
  const D = await API.get('/volant');
  const H = D.habituel;
  if (!H.ok || !D.categories.length) {
    return fullPage({ title: 'Volant et caméras' }, !H.ok
      ? emptyBox('Commandes du jeu introuvables', 'Règle d\'abord ton volant une fois dans Content Manager. Le launcher partira de ce réglage.', 'Vérifier les dossiers', '#/reglages')
      : emptyBox('Aucune voiture trouvée', 'Les profils apparaissent dès que des voitures sont installées.', 'Trouver des voitures', '#/trouver'));
  }
  if (!D.categories.some(c => c.id === VOL.cat)) VOL.cat = (D.categories.find(c => c.ffb || D.cameras.profils[c.id]) || D.categories[0]).id;
  const cur = () => D.categories.find(c => c.id === VOL.cat);
  // chaque geste est enregistre tout seul, une fois le curseur pose
  const save = (cat, ffb) => { clearTimeout(VOL.timers[cat]); VOL.timers[cat] = setTimeout(() => safe(() => API.post('/volant', { cat, ffb })), 300); };
  const chips = h('div', { class: 'cp-chips' }), pane = h('div'), cams = h('div');
  const camOf = id => D.cameras.profils[id];

  function drawChips() {
    chips.replaceChildren(...D.categories.map(c => h('button', { class: 'cp-chip' + (c.id === VOL.cat ? ' on' : ''), style: { '--c': c.color }, onclick: () => { VOL.cat = c.id; FX.play('tab'); draw(); } },
      c.label, c.ffb || camOf(c.id) ? h('small', null, 'réglé') : null)));
  }
  function drawPane() {
    const c = cur(), f = c.ffb || {};
    const set = (k, v) => {
      const n = Object.assign({}, c.ffb); if (v == null) delete n[k]; else n[k] = v;
      c.ffb = Object.keys(n).length ? n : null;
      save(c.id, c.ffb); drawChips(); reset.disabled = !c.ffb;
    };
    const L = D.limites, force = f.force || 100;
    const reset = h('button', { class: 'btn', disabled: !c.ffb, onclick: () => { c.ffb = null; save(c.id, null); draw(); toast(c.label + ' : ton réglage habituel', true); } }, 'Revenir à mon réglage habituel');
    pane.replaceChildren(h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Force du volant', slider(L.force.min, L.force.max, force, v => set('force', v === 100 ? null : v),
        v => v === 100 ? 'habituelle (' + H.force + ' %)' : Math.min(Math.max(L.gain, H.force), Math.round(H.force * v / 100)) + ' % au lieu de ' + H.force + ' %')),
      VOL_EFFETS.map(([k, t, d]) => h('label', { class: 'f', title: d }, t, slider(0, Math.max(L.effet, H.effets[k]), f[k] != null ? f[k] : H.effets[k], v => set(k, v === H.effets[k] ? null : v),
        v => v === H.effets[k] ? 'habituel (' + v + ' %)' : v + ' % au lieu de ' + H.effets[k] + ' %'))),
      h('div', { class: 'row' }, reset)),
    h('div', { class: 'muted small mt' }, 'Si le volant devient dur partout sans détails dans les virages rapides, baisse la force : il est au maximum.'));
  }
  // cameras : un essai, tout est coupe tant que rien n'est choisi
  const saveCam = (cats, camera, dit) => safe(async () => { D.cameras = await API.post('/cameras', { cats, camera }); if (dit) toast(dit, true); drawChips(); drawCams(); });
  function drawCams() {
    const c = cur(), K = D.cameras, v = camOf(c.id) || {}, type = CAM_TYPE[K.types[c.id]];
    const aide = [v.tv ? 'TV Pod : ' + (type ? 'cadrage ' + type : 'cadrage choisi selon la voiture') + ', à ajuster en jeu dans l\'appli « Cameras AC Paddock ».' : '',
      v.casque && !K.neck ? 'Neck FX est coupé dans tes réglages CSP : le casque risque de ne pas s\'afficher.' : '',
      v.gouttes && (K.gouttes == null || +K.gouttes >= 0.6) ? 'Tes gouttes sont déjà réglées aussi fort : rien ne changera.' : ''].filter(Boolean).join(' ');
    cams.replaceChildren(h('div', { class: 'form' },
      CAM_OPTIONS.map(([k, t, d]) => h('label', { class: 'f' }, h('span', { class: 'camn' }, t, h('small', { class: 'camd' }, d)), seg([[false, 'Non'], [true, 'Oui']], !!v[k], on => saveCam([c.id], Object.assign({}, v, { [k]: on }))))),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => saveCam(D.categories.map(x => x.id), v, 'Mêmes caméras dans toutes les catégories') }, 'Copier dans toutes les catégories'),
        h('button', { class: 'btn', disabled: !K.installe && !Object.keys(K.profils).length, onclick: () => { if (confirm('Arrêter l\'essai des caméras ?\n\nTous les choix de caméras sont effacés et leurs fichiers sont retirés du jeu. Ton volant n\'est pas touché.')) safe(async () => { D.cameras = await API.post('/cameras/retirer'); toast('Caméras retirées, tout est comme avant', true); drawChips(); drawCams(); }); } }, 'Arrêter l\'essai'))),
    h('div', { class: 'muted small mt' }, !K.csp ? 'Custom Shaders Patch est introuvable : les caméras ne peuvent pas marcher.' : aide || 'À l\'essai : jamais encore vues en course. Tout est coupé au départ.'));
  }
  function draw() { drawChips(); drawPane(); drawCams(); }
  draw();
  const last = D.dernier, lastCat = last && (D.categories.find(c => c.id === last.cat) || {}).label;
  const cam = D.cameras.dernier, camCat = cam && (D.categories.find(c => c.id === cam.cat) || {}).label;
  fullPage({ title: 'Volant et caméras', sub: 'Un profil par catégorie, mis en place quand tu lances une course d\'ici. Content Manager garde tes réglages habituels.' },
    [chips, sections('volant', [['Retour de force', pane, h('div', { class: 'muted small mt' }, H.nom ? 'Volant : ' + H.nom + '. ' : '', !H.volant ? 'Le jeu est réglé pour la manette ou le clavier : les profils ne s\'appliquent pas. ' : '',
      last && VOL_ETAT[last.etat] ? 'Dernière course, ' + VOL_ETAT[last.etat](lastCat || 'catégorie inconnue') : '')],
    ['Caméras (essai)', cams, cam && CAM_ETAT[cam.etat] ? h('div', { class: 'muted small mt' }, 'Dernière course, ' + CAM_ETAT[cam.etat](camCat || 'catégorie inconnue'), cam.casque ? ' Casque impossible avec cette livrée : CSP ne connaît pas son pilote « ' + cam.casque + ' ».' : '') : null]])]);
}
