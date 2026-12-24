'use strict';
// Saison complete : ta saison et les championnats a cote (Formula E, Super Formula, GT, Hypercar…), dans un seul calendrier.

const coteUrl = id => '/v2/a-cote/' + encodeURIComponent(id);
const raceHref = x => (x.startsWith('#/partie/') ? x + '/next' : x); // la course, pas le dernier onglet ouvert
const shortDate = d => (d ? fmtDate(d).replace(/ \d{4}$/, '') : '');
const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
const million = x => String(x).replace('.', ',') + ' M€';
function bonusText(b) {
  if (!b) return '';
  return [b.money ? '+' + million(b.money) : null, b.rep ? '+' + b.rep + ' réputation' : null].filter(Boolean).join(' · ');
}
function coteToast(info) {
  const b = (info.bonus || []).filter(x => x.money || x.rep).pop();
  if (b) toast(b.name + ' : ' + bonusText(b) + ' pour ta saison', true);
}

// bandeau en haut de la prochaine course : la course suivante, tous championnats confondus
function coteStrip(id, other) {
  const box = h('div', { class: 'cstrip' });
  API.get(coteUrl(id)).then(info => {
    if (info.alone) return box.remove();
    coteToast(info);
    const n = info.next, here = n && n.id === id;
    const nextText = n && !here ? h('span', { class: 'muted' }, 'avant ça : ' + n.label + ' · ' + n.name + ' (' + shortDate(n.date) + ')') : null;
    const badges = info.sides.map(p => h('span', { class: 'ecls', style: { '--c': p.color } }, p.clsLabel + (p.pos ? ' · P' + p.pos : '')));
    if (info.child) {
      const me = info.sides.find(p => p.id === id), won = me && bonusText(me.bonus);
      box.append(...[h('b', null, 'COURSE À CÔTÉ'), h('span', null, 'Ta saison : ' + info.main.name + (won ? ' · déjà gagné ' + won : '')), nextText, h('span', { class: 'grow' }),
        n && !here && !n.main ? h('button', { class: 'btn sm', onclick: () => go(raceHref(n.href)) }, 'Course suivante ▸') : null, h('button', { class: 'btn sm', onclick: () => go(raceHref(info.main.href)) }, 'Revenir à ma saison ▸')].filter(Boolean));
      return;
    }
    if (!info.sides.length) {
      const free = info.options.filter(x => x.races && !x.why);
      if (other) return box.replaceWith(other());
      if (!free.length) return box.remove();
      box.append(h('b', null, 'EN PLUS'), h('span', null, 'Ajoute ' + free.slice(0, 4).map(x => x.name).join(', ') + ' entre tes courses'), h('span', { class: 'grow' }), h('button', { class: 'btn sm', onclick: () => go(info.main.href + '/saison') }, 'Choisir ▸'));
      return;
    }
    box.append(...[h('b', null, 'AUSSI CETTE SAISON'), ...badges, nextText, h('span', { class: 'grow' }),
      n && !here ? h('button', { class: 'btn sm', onclick: () => go(raceHref(n.href)) }, 'Ouvrir cette course ▸') : h('button', { class: 'btn sm', onclick: () => go(info.main.href + '/saison') }, 'Saison complète ▸')].filter(Boolean));
  }).catch(() => box.remove());
  return box;
}

// onglet « Saison complète » ; again : redessine l'ecran de la partie
async function coteTab(id, body, again) {
  const info = await API.get(coteUrl(id));
  coteToast(info);
  const n = info.next, cal = h('div', { class: 'cal' }, info.agenda.map(a => h('div', { class: 'rc side' + (a.status === 'done' ? ' done' : '') + (a.status === 'skipped' ? ' skipped' : '') + (a.next ? ' cur' : ''), style: { '--lc': a.color }, onclick: () => go(raceHref(a.href)) },
    h('div', { class: 'n' }, a.label + ' · R' + a.round + ' · ' + shortDate(a.date)), h('div', { class: 'g' }, flag(a.flag), a.name.replace('Grand Prix ', 'GP ')),
    h('div', { class: 'small muted' }, a.status === 'done' ? (a.dnf ? 'Abandon' : a.pos ? 'P' + a.pos : '') + (a.sim ? ' (simulé)' : '') + (bonusText(a.bonus) ? ' · ' + bonusText(a.bonus) : '') : a.next ? 'Prochaine course' : a.main ? 'Compte pour ton classement' : 'Course à côté'))));
  const list = [['Calendrier', cal]];
  if (info.sides.length) list.push(['Championnats à côté', h('div', { class: 'cards' }, info.sides.map(p => h('div', { class: 'card', style: { borderLeft: '4px solid ' + p.color }, onclick: () => go(raceHref(p.href)) },
    h('div', { class: 'ti' }, p.clsLabel), h('div', { class: 'small' }, p.car), h('div', { class: 'muted small mt' }, p.summary), h('div', { class: 'small mt' }, bonusText(p.bonus) ? 'Gagné pour ta saison : ' + bonusText(p.bonus) : 'Pas encore de bonus'),
    h('div', { class: 'row mt' }, h('button', { class: 'btn sm' }, 'Ouvrir ▸'), h('button', { class: 'btn sm', disabled: p.pending, onclick: e => { e.stopPropagation(); if (confirm('Retirer ' + p.clsLabel + ' de ta saison ? Ses résultats seront effacés, les bonus déjà gagnés restent.')) safe(async () => { await API.post(coteUrl(id) + '/retirer', { id: p.id }); again(); }); } }, 'Retirer')))))]);
  const add = info.options.length ? coteAdd(id, info, again) : null;
  if (add) list.push(['Ajouter', add]);
  if (!info.sides.length && add) SECTION_ON['saison-complete'] = 'Ajouter';
  body.append(sections('saison-complete', list), h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    info.sides.length && n ? h('button', { class: 'btn pri', onclick: () => go(raceHref(n.href)) }, 'Course suivante : ' + n.label + ' ▸') : null));
}

function coteAdd(id, info, again) {
  const on = new Set(info.options.filter(x => x.again && !x.why).map(x => x.cat)), car = {}, count = {};
  const total = h('div', { class: 'grow' }), ok = h('button', { class: 'btn pri', onclick: () => safe(async () => { ok.disabled = true; try { const r = await API.post(coteUrl(id), { cats: pick() }); if (r.left) toast('Pas ajouté, plus de place dans la saison : ' + r.left.join(', ')); } finally { ok.disabled = false; } SECTION_ON['saison-complete'] = 'Calendrier'; again(); }) }, 'Ajouter à ma saison ▸');
  const pick = () => info.options.filter(x => on.has(x.cat)).map(x => ({ cat: x.cat, car: car[x.cat] || x.cars[0].car }));
  const cards = info.options.map(x => {
    const c0 = x.cars[0], img = c0 ? h('img', { class: 'pv', src: c0.preview, onerror: 'this.style.visibility="hidden"' }) : null, note = h('div', { class: 'muted small' });
    const tell = c => { note.textContent = (c.own ? 'Ta livrée est prête' : 'Pas encore de livrée à toi') + ' · ' + plural(c.skins, 'livrée') + (c.skins < 6 ? ' : peu d\'adversaires différents' : ''); };
    if (c0) tell(c0);
    count[x.cat] = h('span', { class: 'badge' });
    const el = h('div', { class: 'card' + (x.why ? ' off' : ''), onclick: () => { if (x.why) return toast(x.why); FX.play('select'); on.has(x.cat) ? on.delete(x.cat) : on.add(x.cat); paint(); } }, img, h('div', { class: 'grow' },
      h('div', { class: 'row' }, h('div', { class: 'ti grow' }, x.name), x.why ? null : count[x.cat]),
      x.why ? h('div', { class: 'muted small' }, x.why) : x.cars.length > 1 ? h('div', { onclick: e => e.stopPropagation() }, selectEl(x.cars.map(c => [c.car, c.name]), c0.car, v => { car[x.cat] = v; const c = x.cars.find(k => k.car === v); img.src = c.preview; tell(c); paint(); })) : h('div', { class: 'small' }, c0.name), x.why ? null : note));
    return [x, el];
  });
  let turn = 0;
  function paint() {
    for (const [x, el] of cards) { el.classList.toggle('sel', on.has(x.cat)); count[x.cat].textContent = plural(x.races, 'course'); count[x.cat].classList.remove('warn'); }
    ok.disabled = !on.size;
    const mine = ++turn, m = info.main;
    API.post(coteUrl(id) + '/plan', { cats: pick() }).then(p => {
      if (mine !== turn) return;
      const none = Object.keys(p.races).filter(k => !p.races[k]);
      for (const [k, v] of Object.entries(p.races)) { count[k].textContent = v ? plural(v, 'course') : 'Pas de place'; count[k].classList.toggle('warn', !v); }
      ok.disabled = !on.size || none.length === on.size;
      total.replaceChildren(h('b', null, plural(p.main, 'course') + ' de ' + m.short + (p.side ? ' + ' + p.side + ' à côté = ' + (p.main + p.side) : '')),
        none.length ? h('div', { class: 'small' }, 'Pas de place pour ' + none.map(k => info.options.find(x => x.cat === k).name).join(' et ') + ' : week-ends déjà pris, ou autant de courses à côté que dans ta saison. Retire un autre championnat pour en libérer.')
          : h('div', { class: 'muted small' }, 'Tu joues ' + m.percent + ' % de la saison : les autres suivent, sans jamais tomber le même week-end.'));
    }).catch(() => {});
  }
  paint();
  const pays = [info.pays.money ? 'de l\'argent' : null, info.pays.rep ? 'de la réputation' : null].filter(Boolean).join(' et ');
  return h('div', null, h('div', { class: 'muted small mb' }, 'Seul le classement ' + info.main.short + ' compte pour ta saison. ' + (pays ? 'Une course à côté bien finie te rapporte ' + pays + '.' : 'Les courses à côté ont leur propre classement.')),
    h('div', { class: 'coteadd' }, cards.map(c => c[1])), h('div', { class: 'row mt' }, total, ok));
}
