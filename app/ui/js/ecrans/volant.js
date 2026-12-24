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

// ce que le launcher change dans le jeu : [nom, valeur lue dans un reglage]
const VOL_JEU = [
  ['Force du volant', r => r.force + ' %'], ['Force minimum', r => r.min + ' %'], ['Filtre', r => r.filtre + ' %'], ['Vibreurs', r => r.effets.curbs + ' %'], ['Relief de la piste', r => r.effets.road + ' %'],
  ['Glisse', r => r.effets.slips + ' %'], ['ABS', r => r.effets.abs + ' %'], ['Sous-virage renforcé', r => r.sousVirage ? 'Oui' : 'Non'],
];

const CAM_OPTIONS = [
  ['tv', 'TV Pod', 'Remplace la vue capot, touche F1 en course'],
  ['poursuite', 'Vue de poursuite', 'Distance selon la taille de la voiture'],
  ['casque', 'Contour de visière', 'En vue intérieure, pour toutes les voitures'],
  ['gouttes', 'Gouttes sur l\'écran', 'Plus visibles sous la pluie'],
];
const CAM_TYPE = { formule: 'monoplace', proto: 'prototype', gt: 'GT', route: 'voiture de route' };
const CAM_ETAT = {
  habituel: c => c + ' : tes vues habituelles.',
  applique: c => c + ' : caméras mises en place.',
  remplace: c => c + ' : mises en place en partie, un autre programme a changé les réglages de CSP.',
  csp: c => c + ' : pas de caméras, Custom Shaders Patch est introuvable.',
  appli: c => c + ' : pas de TV Pod ni de visière, l\'appli du launcher manque dans le jeu.',
};

async function renderVolant() {
  crumbs('Accueil', 'Volant et caméras');
  const D = await API.get('/volant');
  const H = D.habituel;
  const actif = () => D.volants.find(v => v.id === D.materiel) || null;
  const base = () => (actif() || { jeu: H }).jeu; // point de depart des curseurs
  if (!H.ok || !D.categories.length) {
    return fullPage({ title: 'Volant et caméras' }, !H.ok
      ? emptyBox('Commandes du jeu introuvables', 'Règle d\'abord ton volant une fois dans Content Manager. Le launcher partira de ce réglage.', 'Vérifier les dossiers', '#/reglages')
      : emptyBox('Aucune voiture trouvée', 'Les profils apparaissent dès que des voitures sont installées.', 'Trouver des voitures', '#/trouver'));
  }
  if (!D.categories.some(c => c.id === VOL.cat)) VOL.cat = (D.categories.find(c => c.ffb || D.cameras.profils[c.id]) || D.categories[0]).id;
  const cur = () => D.categories.find(c => c.id === VOL.cat);
  // chaque geste est enregistre tout seul, une fois le curseur pose
  const save = (cat, ffb) => { const materiel = D.materiel; clearTimeout(VOL.timers[cat]); VOL.timers[cat] = setTimeout(() => safe(() => API.post('/volant', { cat, ffb, materiel })), 300); };
  const chips = h('div', { class: 'cp-chips' }), pane = h('div'), wheel = h('div'), cams = h('div');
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
    const B = base(), mot = actif() ? ['conseillée', 'conseillé'] : ['habituelle', 'habituel'];
    const L = D.limites, force = f.force || 100;
    const reset = h('button', { class: 'btn', disabled: !c.ffb, onclick: () => { c.ffb = null; save(c.id, null); draw(); toast(c.label + ' : réglage ' + mot[1], true); } }, 'Revenir au réglage ' + mot[1]);
    pane.replaceChildren(h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Force du volant', slider(L.force.min, L.force.max, force, v => set('force', v === 100 ? null : v),
        v => v === 100 ? mot[0] + ' (' + B.force + ' %)' : Math.min(Math.max(L.gain, B.force), Math.round(B.force * v / 100)) + ' % au lieu de ' + B.force + ' %')),
      VOL_EFFETS.map(([k, t, d]) => h('label', { class: 'f', title: d }, t, slider(0, Math.max(L.effet, B.effets[k]), f[k] != null ? f[k] : B.effets[k], v => set(k, v === B.effets[k] ? null : v),
        v => v === B.effets[k] ? mot[1] + ' (' + v + ' %)' : v + ' % au lieu de ' + B.effets[k] + ' %'))),
      h('div', { class: 'row' }, reset)),
    h('div', { class: 'muted small mt' }, 'Si le volant devient dur partout sans détails dans les virages rapides, baisse la force : il est au maximum. Pour une seule voiture, les touches + et - du pavé numérique changent la force en course, et le jeu s\'en souvient.'));
  }
  // reglages conseilles : on regarde un volant dans la liste, puis on choisit de partir de ses reglages
  let vu = D.materiel || D.reconnu || '';
  const choisir = (id, dit) => safe(async () => { Object.assign(D, await API.post('/volant/materiel', { id })); toast(dit, true); draw(); });
  function drawWheel() {
    const v = D.volants.find(x => x.id === vu), on = v && v.id === D.materiel;
    const marques = Array.from(new Set(D.volants.map(x => x.marque)));
    const liste = h('select', { onchange: e => { vu = e.target.value; drawWheel(); } }, h('option', { value: '', selected: !v }, 'Choisis ton volant'),
      marques.map(m => h('optgroup', { label: m }, D.volants.filter(x => x.marque === m).map(x => h('option', { value: x.id, selected: x.id === vu }, m + ' ' + x.nom + (x.id === D.reconnu ? ' (reconnu)' : ''))))));
    wheel.replaceChildren(h('div', { class: 'row volsel' }, liste,
      v && !on ? h('button', { class: 'btn pri', onclick: () => choisir(v.id, 'Réglages conseillés pour ' + v.nom) }, 'Utiliser ces réglages') : null,
      D.materiel ? h('button', { class: 'btn', onclick: () => choisir(null, 'Tes réglages sont de retour') }, 'Revenir à mes réglages') : null,
      h('span', { class: 'muted small' }, actif() ? 'En service : ' + actif().marque + ' ' + actif().nom + '.' : 'En service : tes réglages actuels.')),
    v ? h('div', { class: 'fp-two mt' },
      h('div', { class: 'panel' }, h('h3', null, 'Réglé par le launcher'), h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Dans le jeu'), h('th', null, 'Conseillé'), h('th', null, 'Le tien')),
        VOL_JEU.map(([t, lu]) => h('tr', null, h('td', null, t), h('td', null, h('b', null, lu(v.jeu))), h('td', { class: 'muted' }, lu(H)))))),
      h('div', { class: 'panel' }, h('h3', null, 'À régler toi-même, une seule fois'), h('div', { class: 'muted small mt' }, 'Dans ' + v.pilote.nom + ' : le launcher ne peut ni lire ni changer ces valeurs. Note les tiennes avant.'),
        h('table', { class: 'tb mt' }, v.pilote.lignes.map(([t, x]) => h('tr', null, h('td', null, t), h('td', null, h('b', null, x)))))))
      : h('div', { class: 'muted mt' }, 'Ton volant n\'est pas dans la liste ? Garde tes réglages et ajuste-les dans « Par catégorie ».'),
    v ? h('div', { class: 'muted small mt' }, 'Source : ', h('a', { href: '#', onclick: e => { e.preventDefault(); safe(() => API.post('/open-url', { url: v.source[1] })); } }, v.source[0]), '. Un bon point de départ pour toutes les voitures, à ajuster ensuite dans « Par catégorie ».') : null);
  }
  // cameras : un essai, tout est coupe tant que rien n'est choisi
  const saveCam = (cats, camera, dit) => safe(async () => { D.cameras = await API.post('/cameras', { cats, camera }); if (dit) toast(dit, true); drawChips(); drawCams(); });
  function drawCams() {
    const c = cur(), K = D.cameras, v = camOf(c.id) || {}, type = CAM_TYPE[K.types[c.id]];
    const aide = [v.tv ? 'TV Pod : ' + (type ? 'cadrage ' + type : 'cadrage choisi selon la voiture') + ', à ajuster en jeu dans l\'appli « Cameras AC Paddock ».' : '',
      v.casque ? 'Visière : ouverture et force à ajuster en jeu dans l\'appli « Cameras AC Paddock ».' : '',
      v.gouttes && (K.gouttes == null || +K.gouttes >= 0.6) ? 'Tes gouttes sont déjà réglées aussi fort : rien ne changera.' : ''].filter(Boolean).join(' ');
    cams.replaceChildren(h('div', { class: 'form' },
      CAM_OPTIONS.map(([k, t, d]) => h('label', { class: 'f' }, h('span', { class: 'camn' }, t, h('small', { class: 'camd' }, d)), seg([[false, 'Non'], [true, 'Oui']], !!v[k], on => saveCam([c.id], Object.assign({}, v, { [k]: on }))))),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => saveCam(D.categories.map(x => x.id), v, 'Mêmes caméras dans toutes les catégories') }, 'Copier dans toutes les catégories'),
        h('button', { class: 'btn', disabled: !K.installe && !Object.keys(K.profils).length, onclick: () => { if (confirm('Arrêter l\'essai des caméras ?\n\nTous les choix de caméras sont effacés et leurs fichiers sont retirés du jeu. Ton volant n\'est pas touché.')) safe(async () => { D.cameras = await API.post('/cameras/retirer'); toast('Caméras retirées, tout est comme avant', true); drawChips(); drawCams(); }); } }, 'Arrêter l\'essai'))),
    h('div', { class: 'muted small mt' }, !K.csp ? 'Custom Shaders Patch est introuvable : les caméras ne peuvent pas marcher.' : aide || 'À l\'essai : jamais encore vues en course. Tout est coupé au départ.'));
  }
  function draw() { drawChips(); drawWheel(); drawPane(); drawCams(); }
  draw();
  const last = D.dernier, lastCat = last && (D.categories.find(c => c.id === last.cat) || {}).label;
  const cam = D.cameras.dernier, camCat = cam && (D.categories.find(c => c.id === cam.cat) || {}).label;
  fullPage({ title: 'Volant et caméras', sub: 'Un profil par catégorie, mis en place quand tu lances une course d\'ici. Content Manager garde tes réglages habituels.' },
    [sections('volant', [['Mon volant', wheel], ['Par catégorie', chips, pane, h('div', { class: 'muted small mt' }, H.nom ? 'Volant : ' + H.nom + '. ' : '', !H.volant ? 'Le jeu est réglé pour la manette ou le clavier : les profils ne s\'appliquent pas. ' : '',
      last && VOL_ETAT[last.etat] ? 'Dernière course, ' + VOL_ETAT[last.etat](lastCat || 'catégorie inconnue') : '')],
    ['Caméras (essai)', chips, cams, cam && CAM_ETAT[cam.etat] ? h('div', { class: 'muted small mt' }, 'Dernière course, ' + CAM_ETAT[cam.etat](camCat || 'catégorie inconnue')) : null]])]);
}
