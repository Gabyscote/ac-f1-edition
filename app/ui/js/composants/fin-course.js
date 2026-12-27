'use strict';
// Fin de course, une fois le resultat valide : podium, interview, une du journal, classement, moments forts, virage a travailler, puis la suite.
// Le bouton principal avance d'une etape ; « Passer » ferme tout de suite.

// etapes a montrer, dans l'ordre : seulement celles qui ont quelque chose a dire
function finEtapes(o) {
  return [o.podium && o.podium.length && ['podium', 'Podium'], o.itw && ['interview', 'Interview'], o.une && ['journal', 'La une'], o.after && o.after.length && ['classement', 'Classement'], o.moments && ['moments', 'Moments forts'], o.virages && ['virages', 'À travailler'],
    o.next ? ['suite', 'Prochaine course'] : o.over ? ['saison', 'Saison terminée'] : null].filter(Boolean);
}
// points gagnes et places bougees entre deux classements (fleche absente a la premiere course ou pour un nouveau venu)
function finEcarts(before, after) {
  const was = {}; before.forEach((d, i) => { was[d.id] = { i, points: d.points }; });
  return after.map((d, i) => Object.assign({}, d, { gain: d.points - (was[d.id] ? was[d.id].points : 0), move: was[d.id] ? was[d.id].i - i : null }));
}

// musique de fin de course du joueur (lib/musiques.js), s'il en a pose une ; rend la fonction qui l'arrete en fondu
function finMusique() {
  const vol = FX.musicWanted ? Math.min(1, (STATE.settings.musicVol == null ? 35 : STATE.settings.musicVol) / 100 * 1.6) : 0;
  if (!vol) return () => {};
  const a = new Audio('/musique-perso/fin-de-course'); a.loop = true; a.volume = vol; let joue = false, fini = false;
  a.play().then(() => { if (fini) a.pause(); else { joue = true; FX.setRace(true); } }).catch(() => { /* pas de musique posee */ });
  return () => {
    if (fini) return; fini = true; if (!joue) return;
    FX.setRace(false);
    const k = setInterval(() => { a.volume = Math.max(0, a.volume - 0.03); if (!a.volume) { clearInterval(k); a.pause(); } }, 40);
  };
}

// o : { title, podium: [{ name, team, color, me }], me: { pos, dnf, of, grid, cls }, before, after, stdTitle, since, next: { gp, name, flag, date, track, layout, label }, over, go }
async function finDeCourse(o) {
  document.querySelectorAll('.fin').forEach(x => x.remove());
  // le replay et les tours arrivent un peu apres la course : on regarde ce qui est pret, sans bloquer si rien ne vient
  const get = p => API.get(p + '?since=' + (o.since || 0)).catch(() => null);
  if (o.since) {
    const [mo, tr] = await Promise.all([get('/moments/derniere'), get('/tours/derniere')]);
    o.moments = !!(mo && mo.race && (mo.race.list || []).length); o.virages = !!(tr && tr.session && tr.ref && (tr.top || []).length);
  }
  const steps = finEtapes(o);
  if (!steps.length) return;
  let i = 0;
  const box = h('div', { class: 'fin-box' }), ov = h('div', { class: 'overlay fin' }, box);
  const son = finMusique();
  const quit = () => { son(); ov.remove(); document.removeEventListener('keydown', onKey, true); sceneForRoute(); };
  const next = () => { if (i >= steps.length - 1) { quit(); return; } i++; FX.play('select'); draw(); };
  const onKey = e => {
    if (!ov.isConnected) { son(); document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); quit(); } else if (e.key === 'Enter' && document.activeElement && !document.activeElement.closest('.fin')) { e.preventDefault(); e.stopPropagation(); next(); }
  };
  const ord = n => n === 1 ? '1er' : n + 'e';
  const views = {
    podium: () => [h('div', { class: 'fin-pod' }, [1, 0, 2].map(k => o.podium[k] && h('div', { class: 'fin-p p' + (k + 1) + (o.podium[k].me ? ' me' : '') }, h('span', { class: 'fin-n' }, o.podium[k].name),
      h('span', { class: 'muted' }, o.podium[k].team || ''), h('div', { class: 'fin-m', style: { '--tc': o.podium[k].color || 'var(--red)' } }, h('b', null, String(k + 1)))))),
    o.me ? h('div', { class: 'fin-me' }, h('b', null, o.me.dnf ? 'Abandon' : o.me.pos === 1 ? 'Victoire !' : 'Tu finis ' + ord(o.me.pos) + (o.me.of ? ' sur ' + o.me.of : '')),
      h('span', { class: 'muted' }, [o.me.cls, o.me.grid && !o.me.dnf ? 'parti ' + ord(o.me.grid) + (o.me.grid > o.me.pos ? ', ' + (o.me.grid - o.me.pos) + ' place' + (o.me.grid - o.me.pos > 1 ? 's' : '') + ' gagnée' + (o.me.grid - o.me.pos > 1 ? 's' : '') : '') : ''].filter(Boolean).join(' · '))) : null],
    classement: () => {
      const all = finEcarts(o.before || [], o.after).map((d, k) => Object.assign(d, { pos: k + 1 })), rows = all.slice(0, 10), me = all.find(d => d.me || d.id === 'player');
      if (me && me.pos > 10) rows[9] = me;
      return [h('table', { class: 'tb fin-tb' }, rows.map(d => h('tr', { class: d === me ? 'me' : '' }, h('td', { class: 'pos' }, d.pos),
        h('td', { class: 'fin-mv ' + (d.move > 0 ? 'up' : d.move < 0 ? 'down' : '') }, d.move > 0 ? '▲ ' + d.move : d.move < 0 ? '▼ ' + (-d.move) : ''),
        h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color || 'var(--red)' } }), h('b', null, d.name))), h('td', { class: 'muted' }, d.teamName || d.team || ''),
        h('td', { class: 'fin-g' }, d.gain ? '+' + d.gain : ''), h('td', { class: 'pts' }, d.points))))];
    },
    interview: () => [interviewCard(o.id, o.itw, () => renderHub(o.id))],
    journal: () => [uneCard(o.une)],
    moments: () => [momentsCard(o.since)],
    virages: () => [lostTimeCard(o.since)],
    suite: () => { const n = o.next; return [h('div', { class: 'fin-next' }, n.track ? h('img', { src: '/img/track/' + encodeURIComponent(n.track) + '/' + encodeURIComponent(n.layout || '-') + '/outline.png', onerror: 'this.remove()' }) : null,
      h('div', null, h('div', { class: 'gm-k' }, n.label || ''), h('div', { class: 'fin-gp' }, n.gp), h('div', { class: 'row muted' }, n.flag ? flag(n.flag) : null, [n.name, n.date ? fmtDate(n.date) : ''].filter(Boolean).join(' · '))))]; },
    saison: () => { const c = o.after && o.after[0], me = (o.after || []).findIndex(d => d.me || d.id === 'player'); return [h('div', { class: 'fin-me big' }, h('b', null, me === 0 ? 'Tu es champion !' : c ? c.name + ', champion' : 'Saison terminée'),
      me > 0 ? h('span', { class: 'muted' }, 'Tu finis la saison ' + ord(me + 1) + ' avec ' + o.after[me].points + ' points.') : null), o.poster ? h('div', { class: 'row fin-c' }, h('button', { class: 'btn', onclick: () => { quit(); o.poster(); } }, 'Affiche de la saison')) : null]; },
  };
  function draw() {
    const [k, t] = steps[i];
    box.replaceChildren(...[h('div', { class: 'fin-h' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, o.title || ''), h('h2', null, k === 'classement' && o.stdTitle ? o.stdTitle : t)),
      h('div', { class: 'fin-dots' }, steps.map((s, n) => h('i', { class: n === i ? 'on' : n < i ? 'ok' : '', title: s[1] })))),
    h('div', { class: 'fin-b e-' + k }, views[k]()),
    h('div', { class: 'fin-f' }, i < steps.length - 1 ? h('button', { class: 'btn ghost', onclick: quit }, 'Passer') : h('span'),
      h('button', { class: 'btn pri big', onclick: next }, i < steps.length - 1 ? steps[i + 1][1] + ' ▸' : 'Continuer ▸'))]);
    box.querySelector('.btn.pri').focus();
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(ov); draw();
}
