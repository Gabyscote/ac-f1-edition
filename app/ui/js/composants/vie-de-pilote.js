'use strict';
// Vie de pilote : interview d'apres-course, une du journal, points de permis et relations avec les autres pilotes (calculs : app/lib/vivant.js).

// question d'un journaliste et trois reponses ; answered(partie) est appele une fois la reponse enregistree
function interviewCard(id, it, answered) {
  const box = h('div', { class: 'itw' });
  const draw = d => box.replaceChildren(h('div', { class: 'itw-q' }, h('span', null, it.media), h('b', null, '« ' + it.q + ' »')),
    d ? h('div', { class: 'itw-r' }, h('b', null, '« ' + d.text + ' »'), h('span', null, d.react),
      h('div', { class: 'row' }, d.effects.length ? d.effects.map(e => h('span', { class: 'badge ' + (e.d > 0 ? 'ok' : 'red') }, e.t + ' ' + (e.d > 0 ? '+' : '−') + String(Math.abs(e.d)).replace('.', ','))) : h('span', { class: 'muted small' }, 'Aucun effet.')))
      : h('div', { class: 'itw-a' }, it.answers.map((a, n) => h('button', { class: 'btn', onclick: () => safe(async () => {
        const sv = await API.post('/save/' + id + '/interview', { n });
        it.done = sv.vie.itw.done; FX.play('ok'); draw(it.done); if (answered) answered(sv);
      }) }, a))));
  draw(it.done);
  return box;
}

// une du journal, avec la photo de la voiture de cette course
function uneCard(u, small) {
  const img = u.car && u.car.car ? '/img/car/' + encodeURIComponent(u.car.car) + '/' + encodeURIComponent(u.car.skin) + '/preview.jpg' : null;
  return h('div', { class: 'une' + (small ? ' small' : '') },
    h('div', { class: 'une-t' }, h('b', null, 'Le Paddock'), h('span', null, 'Manche ' + u.round + (u.total ? ' sur ' + u.total : '') + (u.date ? ' · ' + fmtDate(u.date) : ''))),
    h('div', { class: 'une-h' }, u.head),
    h('div', { class: 'une-c' }, img ? h('img', { src: img, alt: '', onerror: 'this.remove()' }) : null,
      h('div', null, h('p', { class: 'une-s' }, u.sub), small ? null : u.cols.map(c => h('p', null, h('b', null, c.t), c.p)))));
}

function permisCard(p) {
  return h('div', { class: 'panel' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Points de permis'), h('b', null, p.total + ' / ' + p.max)),
    h('div', { class: 'permis' + (p.total >= p.max - 4 ? ' hot' : ''), title: 'À ' + p.max + ' points, tu manques la course suivante' }, Array.from({ length: p.max }, (_, i) => h('i', { class: i < p.total ? 'on' : '' }))),
    h('div', { class: 'small muted mt' }, p.ban ? 'Permis suspendu : tu manques la prochaine course.' : p.list.length ? p.list.slice(0, 2).map(x => x.why + ' (' + x.gp + ') +' + x.n).join(' · ') : 'Aucun point. À ' + p.max + ', tu manques une course. Un point reste un an.'));
}
function relationsCard(l) {
  const names = { rancune: 'T\'en veut', respect: 'Te respecte' };
  const show = l.filter(x => x.mood).concat(l.filter(x => !x.mood)).slice(0, 3);
  return h('div', { class: 'panel' }, h('h3', null, 'Relations'), show.length ? h('table', { class: 'tb mt' }, show.map(r => h('tr', { title: r.why ? r.why + (r.gp ? ' (' + r.gp + ')' : '') : '' },
    h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: r.color || 'var(--red)' } }), r.name)),
    h('td', { class: 'muted small' }, r.why || ''), h('td', null, h('span', { class: 'badge ' + (r.v < 0 ? 'red' : 'ok') }, names[r.mood] || (r.v < 0 ? 'Froid' : 'Cordial')))))) : h('div', { class: 'small muted mt' }, 'Personne ne t\'en veut. Un pilote touché s\'en souvient, une bagarre propre crée du respect.'));
}
// contenu de la section « Vie de pilote » de la prochaine course ; null quand tout est coupe
function viePanel(s) {
  const v = s.vie;
  if (!v) return null;
  const une = (v.unes || [])[0], itw = v.itw && !v.itw.done ? v.itw : null;
  const cards = [itw ? h('div', { class: 'panel' }, interviewCard(s.id, itw, () => renderHub(s.id))) : une ? h('div', { class: 'une-w', onclick: () => uneModal(v.unes) }, uneCard(une, true)) : null,
    v.permis ? permisCard(v.permis) : null, v.relations ? relationsCard(v.relations) : null].filter(Boolean);
  return cards.length ? h('div', { class: 'vie' }, cards) : null;
}
// toutes les unes de la partie, de la plus recente a la plus ancienne
function uneModal(unes) {
  let i = 0;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } }), m = h('div', { class: 'modal une-m' });
  const draw = () => m.replaceChildren(uneCard(unes[i]), h('div', { class: 'row mt' }, h('button', { class: 'btn', disabled: i >= unes.length - 1, onclick: () => { i++; draw(); } }, '◂ Avant'),
    h('button', { class: 'btn', disabled: i === 0, onclick: () => { i--; draw(); } }, 'Après ▸'), h('span', { class: 'grow' }), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')));
  draw(); ov.append(m); document.body.append(ov);
}
