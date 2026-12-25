'use strict';
// Defis : des situations courtes avec une medaille. Liste a gauche, defi choisi et bouton de lancement a droite.
const DEF = { id: null, page: 0 };
const MEDAILLES = [['or', 'Or'], ['argent', 'Argent'], ['bronze', 'Bronze']];
const medaille = (m, big) => h('i', { class: 'medal ' + (m || 'none') + (big ? ' big' : '') });
const rang = n => n === 1 ? '1er' : n + 'e';
const cible = (d, k) => d.kind === 'quali' ? (d.pos[k] === 1 ? 'Pole' : 'Dans les ' + d.pos[k]) : d.pos[k] === 1 ? 'Victoire' : d.pos[k] + 'e ou mieux';

async function renderDefis() {
  crumbs('Accueil', 'Défis');
  FX.setScene('grand_prix');
  const [D, P] = await Promise.all([API.get('/v2/defis'), API.get('/v2/perso')]);
  const cur = D.defis.find(d => d.id === DEF.id) || D.defis.find(d => d.ok && d.medaille !== 'or') || D.defis[0];
  DEF.id = cur.id;
  const T = D.total, side = h('aside', { class: 'cp-recap' });
  const cards = cpPaged(D.defis, d => h('div', { class: 'cp-card def' + (d.id === DEF.id ? ' sel' : '') + (d.ok ? '' : ' off'), tabindex: 0, style: { '--c': d.color }, onclick: e => {
    DEF.id = d.id; FX.play('select'); cards.querySelectorAll('.def.sel').forEach(x => x.classList.remove('sel')); e.currentTarget.classList.add('sel'); detail(); } },
  h('div', { class: 'cp-img', style: d.car ? { backgroundImage: 'url("' + cpCarImg(d.car, d.skin) + '")' } : null }), h('span', { class: 'def-c' }, d.catLabel), medaille(d.medaille),
  h('div', { class: 'cp-ti' }, d.nom), h('div', { class: 'muted small' }, d.ok ? d.trackName : d.why)), { state: DEF, key: 'page', w: 270, h: 170, count: n => n + ' défis' });
  function detail() {
    const d = D.defis.find(x => x.id === DEF.id);
    side.replaceChildren(...[
      d.track ? h('img', { class: 'def-out', src: cpOutline(d), onerror: 'this.style.visibility="hidden"' }) : null,
      h('div', { class: 'cp-rc-k' }, d.catLabel), h('h2', { style: { margin: 0 } }, d.nom), h('p', null, d.texte),
      h('div', { class: 'def-m' }, MEDAILLES.map(([m, t], i) => h('div', { class: d.medaille === m ? 'on' : '' }, medaille(m), h('b', null, t), h('span', null, cible(d, 2 - i))))),
      h('div', { class: 'muted' }, d.ok ? d.carName + ' à ' + d.trackName : d.why),
      d.essais ? h('div', { class: 'muted' }, d.essais + ' essai' + (d.essais > 1 ? 's' : '') + (d.meilleur ? ', ta meilleure place : ' + rang(d.meilleur) : '')) : null,
      h('button', { class: 'btn pri big cp-go', disabled: !d.ok, onclick: () => safe(() => defiLance(d.id)) }, d.ok ? (d.essais ? 'Réessayer ▸' : 'Lancer le défi ▸') : 'Voiture ou circuit à installer')].filter(Boolean));
  }
  detail();
  view(h('div', { class: 'cp' }, h('div', { class: 'cp-head' }, h('h1', null, 'Défis'),
    h('div', { class: 'def-t grow' }, MEDAILLES.map(([m, t]) => h('span', { title: t }, medaille(m), h('b', null, String(T[m])))), h('span', { class: 'muted' }, 'Tes adversaires ont le niveau choisi dans Réglages.'))),
  h('div', { class: 'cp-body' }, h('section', { class: 'cp-main' }, cards), side),
  h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'))));
  hintsUi();
  if (P.pending) cpOverlay();
}
async function defiLance(id) { await cpAttente(() => API.post('/v2/defis', { id })); }
// resultat d'un defi : la medaille, ou la place qui manquait
function finDefi(b) {
  if (!b) return;
  FX.play(b.medaille ? 'ok' : 'select');
  const bronze = b.cible[0], ov = h('div', { class: 'overlay' }), fermer = () => ov.remove();
  ov.append(h('div', { class: 'fin-box def-fin' }, h('div', { class: 'rnd red h' }, 'Défi · ' + b.nom), medaille(b.medaille, true),
    h('h2', null, b.medaille ? 'Médaille ' + { or: 'd\'or', argent: 'd\'argent', bronze: 'de bronze' }[b.medaille] : 'Pas de médaille'),
    h('p', { class: 'muted' }, b.pos ? 'Tu finis ' + rang(b.pos) + '.' + (b.medaille === 'or' ? '' : ' Il fallait ' + (b.medaille ? (b.medaille === 'argent' ? 'être ' + rang(b.cible[2]) + ' pour l\'or.' : 'être ' + rang(b.cible[1]) + ' pour l\'argent.') : 'être ' + rang(bronze) + ' pour le bronze.')) : 'Il faut aller au bout pour être classé.'),
    h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => { fermer(); safe(() => defiLance(b.defi)); } }, 'Réessayer'), h('button', { class: 'btn pri', onclick: fermer }, 'Continuer ▸'))));
  document.body.append(ov);
}
