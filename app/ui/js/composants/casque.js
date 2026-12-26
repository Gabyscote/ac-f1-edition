'use strict';
// Casque du moment : la ligne « Casque » avant une course, sa fenetre de choix et le volet des reglages. Un seul choix pour toutes les courses.

const CQ = { page: 0 };
// ligne d'une fiche : le casque porte, et « Changer »
function casqueLigne(car) {
  const nom = h('span'), el = h('span', { class: 'cq-l' }, nom, h('button', { class: 'btn sm', onclick: e => { e.stopPropagation(); casqueChoix(car, show); } }, 'Changer'));
  const show = i => {
    nom.replaceChildren(i.choix && i.ok ? i.choix.nom : 'Celui de la livrée');
    if (i.choix && !i.ok) nom.append(h('small', { class: 'muted' }, ' · ' + i.choix.nom + ' ne va pas sur cette voiture'));
  };
  const c = STATE.profile && STATE.profile.casque;
  show({ choix: c, ok: true });
  if (c) API.get('/casques/etat?car=' + encodeURIComponent(car || '')).then(show).catch(() => {});
  return el;
}

// grille des casques ; done(etat) apres un choix
function casqueGrille(car, done) {
  const box = h('div', { class: 'cq-g' }, h('div', { class: 'muted' }, 'Je cherche tes casques…'));
  const q = '/casques?car=' + encodeURIComponent(car || '');
  const pick = x => safe(async () => {
    const i = await API.post('/casques', { src: x ? x.src : null, car });
    if (STATE.profile) { if (i.choix) STATE.profile.casque = i.choix; else delete STATE.profile.casque; }
    FX.play('ok'); toast(i.choix ? 'Casque : ' + i.choix.nom : 'Casque de la livrée', true);
    done(i);
  });
  const draw = d => {
    const ok = d.liste.filter(x => x.ok), non = d.liste.length - ok.length, cur = d.choix && d.choix.src;
    const items = [null].concat(ok);
    box.classList.toggle('peu', items.length <= 5);
    box.replaceChildren(...[
      cpPaged(items, x => helmetTile(x && x.famille, x && x.src, x ? x.nom : 'Celui de la livrée', x ? x.src === cur : !cur || !d.ok, () => pick(x)), { state: CQ, key: 'page', w: 170, h: 200 }),
      d.pending ? h('div', { class: 'muted small' }, 'Je lis encore les casques de tes livrées, d\'autres peuvent arriver…')
        : !d.liste.length ? h('div', { class: 'muted small' }, 'Aucun casque à toi pour l\'instant : range-les dans un dossier « casques\\nom du casque » d\'une de tes livrées.')
          : non ? h('div', { class: 'muted small' }, non === 1 ? 'Un autre de tes casques ne va pas sur cette voiture.' : non + ' autres casques ne vont pas sur cette voiture.') : null].filter(Boolean));
  };
  safe(async () => {
    const d = await API.get(q); draw(d);
    if (d.pending) { const e = await API.get(q + '&attendre=1'); if (box.isConnected) draw(e); }
  });
  return box;
}

function casqueChoix(car, done) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  ov.append(h('div', { class: 'modal cq-m' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Ton casque'), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
    h('div', { class: 'muted small' }, 'Il reste sur ta tête à chaque course, jusqu\'à ce que tu en changes. Tes livrées ne sont pas modifiées.'),
    casqueGrille(car, i => { ov.remove(); done(i); })));
  document.body.append(ov);
}

// volet « Casque » des reglages
function casquePanel() {
  const el = h('div', { class: 'cq-p' });
  const draw = () => el.replaceChildren(h('div', { class: 'muted small' }, 'Le casque de toutes tes courses. Tu peux aussi en changer juste avant de partir, sur la page de la course. Une voiture qui ne peut pas le porter garde celui de sa livrée.'), casqueGrille(null, draw));
  // les volets sont prepares caches : la grille se remplit quand on ouvre celui-ci (elle a besoin de sa taille, et des casques seulement la)
  el.append(h('div', { class: 'muted' }, 'Je cherche tes casques…'));
  new IntersectionObserver(es => { if (!es.some(e => e.isIntersecting)) return; const l = el.querySelector('.cp-list'); if (l) l.cpFill(); else draw(); }).observe(el);
  return el;
}
