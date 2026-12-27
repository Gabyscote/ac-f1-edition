'use strict';
// Pilotage des IA : un style, ou chaque reglage a la main, et les contacts des dernieres courses pour comparer.
async function renderIa() {
  crumbs('Accueil', 'Pilotage des IA');
  let D = await API.get('/ia'), envoi = 0;
  const head = { title: 'Pilotage des IA', sub: 'Leur façon de se battre en piste, dans toutes les courses lancées d\'ici. Leur vitesse se règle avec le niveau des IA, comme avant.',
    actions: () => [h('button', { class: 'btn', onclick: () => { location.hash = '#/analyse-ia'; } }, 'Analyse des IA')] };
  const styles = h('div', { class: 'ia-s' }), regl = h('div', { class: 'form' }), bilan = h('div');
  const post = b => { const n = ++envoi; safe(async () => { const r = await API.post('/ia', b); if (n === envoi) { D = r; draw(); } }); };
  const perso = (k, v) => post({ style: 'perso', choix: Object.assign({}, D.choix, { [k]: v }) });
  function draw() {
    const off = D.style === 'origine';
    styles.replaceChildren(...D.styles.map(s => h('button', { class: 'ia-c' + (s.id === D.style ? ' on' : ''), 'aria-pressed': String(s.id === D.style), onclick: () => { FX.play('tab'); post({ style: s.id }); } }, h('b', null, s.label), h('span', null, s.desc))));
    regl.replaceChildren(...(off ? [h('div', { class: 'muted' }, 'Rien à régler ici avec ce style.')] : [
      ...D.reglages.map(r => h('label', { class: 'f' }, r.label, seg(r.niveaux.map((l, i) => [i, l]), D.choix[r.id], v => perso(r.id, +v)))),
      D.vives ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: D.choix.stable, onchange: e => perso('stable', e.target.checked) }), 'IA plus stables : coupe pendant la course l\'option de CSP qui les fait glisser') : null]).filter(Boolean));
    bilan.replaceChildren(D.courses.length ? h('table', { class: 'tb gfx' },
      h('tr', null, ['Dernières courses', 'Style', 'Durée', 'Contacts entre IA', 'Contacts avec toi', 'Dépassements'].map((t, i) => h('th', { class: i > 1 ? 'pts' : '' }, t))),
      D.courses.map(c => h('tr', null, h('td', null, new Date(c.at * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ', ' + c.voitures + ' voitures'), h('td', null, c.styleNom),
        h('td', { class: 'pts' }, Math.round(c.minutes) + ' min'), h('td', { class: 'pts' }, String(c.contacts)), h('td', { class: 'pts' }, String(c.moi)), h('td', { class: 'pts' }, c.style === 'origine' ? '—' : c.reussies + ' sur ' + c.attaques))))
      : h('div', { class: 'muted small' }, 'Après ta prochaine course, tu verras ici le nombre de contacts, pour comparer les styles.'));
  }
  draw();
  fullPage(head, [styles, h('div', { class: 'ppane' }, regl), bilan]);
}
