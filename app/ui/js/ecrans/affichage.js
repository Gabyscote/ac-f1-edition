'use strict';
// Affichage en course : ce qui reste a l'ecran pour chaque categorie. Le launcher ferme les fenetres en double au lancement
// et remet l'affichage habituel a la fermeture du jeu.
const AFF = { cat: 'f1' };
async function renderAffichage() {
  crumbs('Accueil', 'Affichage en course');
  let D = await API.get('/affichage');
  const head = { title: 'Affichage en course', sub: 'Un seul affichage, adapté à chaque catégorie. Les fenêtres qui montrent deux fois la même chose sont fermées au lancement. Une fenêtre que tu ouvres ou fermes en course est retenue pour sa catégorie.' };
  if (!D.ok) return fullPage(head, D.hud ? emptyBox('Affichage du jeu introuvable', 'Lance une course une première fois. Le launcher partira de l\'affichage que tu as.', 'Vérifier les dossiers', '#/reglages')
    : emptyBox('HUD CMRT pas installé', 'C\'est lui qui dessine le classement, les pneus et les drapeaux. Installe-le dans Content Manager, puis reviens ici.', 'Voir le diagnostic', '#/diag'));
  const chips = h('div', { class: 'cp-chips' }), list = h('div', { class: 'aff-l' }), ecran = h('div', { class: 'aff-e' }), raz = h('button', { class: 'btn', onclick: () => post({ cat: AFF.cat, defaut: true }) }, 'Revenir au choix conseillé');
  const post = b => safe(async () => { D = await API.post('/affichage', b); draw(); });
  function draw() {
    if (!D.profils[AFF.cat]) AFF.cat = 'f1';
    const p = D.profils[AFF.cat], c = D.categories.find(x => x.id === AFF.cat);
    chips.replaceChildren(...D.categories.map(x => h('button', { class: 'cp-chip' + (x.id === AFF.cat ? ' on' : ''), style: { '--c': x.color }, onclick: () => { AFF.cat = x.id; FX.play('tab'); draw(); } }, x.label, x.regle ? h('small', null, 'réglé') : null)));
    list.replaceChildren(...D.elements.map(e => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p[e.id], disabled: !D.actif, onchange: ev => post({ cat: AFF.cat, id: e.id, on: ev.target.checked }) }), e.label)));
    const pct = (a, b) => a + b > 100 ? Math.max(0, 100 - a) : b;
    ecran.replaceChildren(...D.elements.filter(e => p[e.id] && e.place).map(e => { const [x, y, w, t] = e.place, x0 = Math.max(0, x), y0 = Math.max(0, y); return h('i', { style: { left: x0 + '%', top: y0 + '%', width: pct(x0, w + Math.min(0, x)) + '%', height: pct(y0, t + Math.min(0, y)) + '%' } }, h('span', null, e.label)); }));
    ecran.style.aspectRatio = D.ecran.join(' / ');
    raz.disabled = !c.regle || !D.actif;
  }
  draw();
  fullPage(Object.assign(head, { actions: () => [raz] }), [
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: D.actif, onchange: e => post({ actif: e.target.checked }) }), 'Adapter l\'affichage à chaque course (sinon, tout reste comme tu l\'as laissé dans le jeu)'),
    chips, h('div', { class: 'aff' }, list, ecran)]);
}
