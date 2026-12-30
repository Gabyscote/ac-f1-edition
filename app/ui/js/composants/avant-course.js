'use strict';
// Ecran d'avant-course, comme a la television : ta voiture, le circuit, la grille (ou les favoris) et ce qui se joue. Rend true pour lancer.
async function avantCourse(id) {
  let a;
  try { a = await API.get('/save/' + id + '/avant'); } catch (e) { return true; } // jamais un obstacle au lancement
  const seance = x => x.type === 'P' ? 'Essais ' + x.minutes + ' min' : x.type === 'Q' ? 'Qualifs ' + (x.stages ? phasesLabel(x.stages) : x.minutes + ' min') : (x.name === 'Sprint' ? 'Sprint ' : 'Course ') + x.laps + ' tours';
  const wx = WEATHER.find(w => w[0] === a.meteo), g = a.grille;
  // dix lignes au plus : les premiers, et toi avec ton voisin si tu pars plus loin
  const lignes = (g || a.favoris).map((x, i) => Object.assign({ pos: i + 1 }, x)), moi = lignes.findIndex(x => x.me);
  const liste = !g ? lignes : moi < 10 ? lignes.slice(0, 10) : lignes.slice(0, 8).concat(lignes.slice(moi - 1, moi + 1));
  return new Promise(ok => {
    const fin = v => { ov.remove(); document.removeEventListener('keydown', touche, true); ok(v); };
    const touche = e => { if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); fin(false); } };
    const go = h('button', { class: 'btn pri big', onclick: () => fin(true) }, 'En piste ▸');
    const ov = h('div', { class: 'overlay avc', style: { '--tc': a.moi.color || 'var(--red)' } },
      h('div', { class: 'avc-in' },
        h('div', { class: 'avc-h' }, h('div', null, h('span', null, [a.manche ? 'Manche ' + a.manche[0] + ' sur ' + a.manche[1] : '', a.date ? fmtDate(a.date) : ''].filter(Boolean).join(' · ')), h('h1', null, a.titre),
          h('div', { class: 'row' }, a.flag ? flag(a.flag) : null, a.track.name, a.track.length ? ' · ' + (Math.round(a.track.length) / 1000).toFixed(3).replace('.', ',') + ' km' : '')),
          h('img', { src: '/img/track/' + encodeURIComponent(a.track.id) + '/' + encodeURIComponent(a.track.layout || '-') + '/outline.png', alt: '', onerror: 'this.remove()' })),
        h('div', { class: 'avc-b' },
          h('div', { class: 'avc-l' }, h('div', { class: 'avc-car' }, a.moi.image ? h('img', { src: a.moi.image, alt: '', onerror: 'this.remove()' }) : null,
            h('div', null, h('b', null, a.moi.name), h('span', null, [a.moi.team, a.moi.number ? 'n° ' + a.moi.number : ''].filter(Boolean).join(' · ')), a.moi.place ? h('i', null, 'P' + a.moi.place) : null)),
            h('div', { class: 'avc-e' }, a.enjeux.map(x => h('div', null, h('span', null, x.k), h('b', null, x.t))))),
          h('div', { class: 'avc-g' }, h('h3', null, g ? 'Grille de départ' : 'Les favoris'),
            h('div', { class: g ? 'avc-gr' : 'avc-fa' }, liste.map(x => h('div', { class: 'avc-p' + (x.me ? ' me' : ''), style: { '--c': x.color || '#888' } }, h('b', null, x.pos), h('div', null, h('span', null, x.name), h('small', null, x.mood === 'rancune' ? 'T\'en veut encore' : x.mood === 'respect' ? 'Te respecte' : x.team || ''))))))),
        h('div', { class: 'avc-f' }, h('button', { class: 'btn ghost', onclick: () => fin(false) }, '◂ Retour'), h('span', null, [a.sessions.map(seance).join(', '), a.formation ? 'après un tour de formation' : '', a.voitures + ' voitures', wx && a.meteo !== 'auto' ? wx[1] : ''].filter(Boolean).join(' · ')), go)));
    document.addEventListener('keydown', touche, true);
    document.body.append(ov); go.focus(); FX.play('select');
  });
}
