'use strict';
// Volant : un profil de retour de force par categorie, applique au lancement d'une course et retire a la fermeture du jeu.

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

async function renderVolant() {
  crumbs('Accueil', 'Volant');
  const D = await API.get('/volant');
  const H = D.habituel;
  if (!H.ok || !D.categories.length) {
    return fullPage({ title: 'Volant' }, !H.ok
      ? emptyBox('Commandes du jeu introuvables', 'Règle d\'abord ton volant une fois dans Content Manager. Le launcher partira de ce réglage.', 'Vérifier les dossiers', '#/reglages')
      : emptyBox('Aucune voiture trouvée', 'Les profils apparaissent dès que des voitures sont installées.', 'Trouver des voitures', '#/trouver'));
  }
  if (!D.categories.some(c => c.id === VOL.cat)) VOL.cat = (D.categories.find(c => c.ffb) || D.categories[0]).id;
  const cur = () => D.categories.find(c => c.id === VOL.cat);
  // chaque geste est enregistre tout seul, une fois le curseur pose
  const save = (cat, ffb) => { clearTimeout(VOL.timers[cat]); VOL.timers[cat] = setTimeout(() => safe(() => API.post('/volant', { cat, ffb })), 300); };
  const chips = h('div', { class: 'cp-chips' }), pane = h('div', { class: 'ppane' });

  function drawChips() {
    chips.replaceChildren(...D.categories.map(c => h('button', { class: 'cp-chip' + (c.id === VOL.cat ? ' on' : ''), style: { '--c': c.color }, onclick: () => { VOL.cat = c.id; FX.play('tab'); draw(); } },
      c.label, c.ffb ? h('small', null, 'réglé') : null)));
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
  function draw() { drawChips(); drawPane(); }
  draw();
  const last = D.dernier, lastCat = last && (D.categories.find(c => c.id === last.cat) || {}).label;
  fullPage({ title: 'Volant', sub: 'Un retour de force par catégorie, mis en place quand tu lances une course d\'ici. Content Manager garde ton réglage habituel.' },
    [chips, pane, h('div', { class: 'muted small' }, H.nom ? 'Volant : ' + H.nom + '. ' : '', !H.volant ? 'Le jeu est réglé pour la manette ou le clavier : les profils ne s\'appliquent pas. ' : '',
      last && VOL_ETAT[last.etat] ? 'Dernière course, ' + VOL_ETAT[last.etat](lastCat || 'catégorie inconnue') : '')]);
}
