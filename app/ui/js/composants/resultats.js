'use strict';
// Resultats : tableau d'une course, fiche de fin de course, commentaire.

function lastResults(s) {
  for (let i = s.season.calendar.length - 1; i >= 0; i--) {
    const r = s.season.calendar[i];
    const keys = Object.keys(r.results || {});
    if (keys.length) { const k = keys.includes('gp') && !(keys.includes('sprint') && s.season.level !== 'F1') ? 'gp' : keys[0] === 'gp' && keys.length > 1 ? 'sprint' : keys[0]; return { round: r, res: r.results[k], step: k }; }
  }
  return null;
}

function resultTable(res, opts) {
  opts = opts || {};
  return h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), h('th', null, 'Écart'), opts.grid ? h('th', null, 'Grille') : null),
    res.order.map((o, i) => {
      const d = res.drivers[o.id] || { name: o.id };
      const g = res.quali ? res.quali.indexOf(o.id) + 1 : null;
      return h('tr', { class: o.id === 'player' ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, o.dnf ? 'AB' : i + 1),
        h('td', null, flag(d.nat), d.name, res.fastest === o.id ? h('span', { class: 'badge', style: { marginLeft: '6px', background: '#5b21b6' } }, 'MT') : null),
        h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)), h('td', { class: 'muted' }, o.dnf ? 'Abandon' : (o.gap || (i === 0 ? 'Vainqueur' : ''))),
        opts.grid ? h('td', { class: 'muted' }, g ? 'P' + g + (res.cuts && res.order.length >= 6 ? ' · Q' + (g > res.cuts[0] ? 1 : g > res.cuts[1] ? 2 : 3) : '') : '') : null);
    }));
}

// Debrief : l'ingenieur commente la course a partir de la fiche
function debrief(rep) {
  const me = rep.me, mate = rep.mate, out = [];
  if (!me) return out;
  const g = me.grid && me.finish ? me.grid - me.finish : 0;
  if (me.dnf) out.push('Abandon : on va analyser ce qui s\'est passé. Le plus important, c\'est de rebondir à la prochaine.');
  else if (me.finish === 1) out.push('Victoire ! ' + (g > 0 ? 'Parti P' + me.grid + ', remontée parfaite.' : 'Contrôle total depuis le départ.'));
  else if (g >= 3) out.push('Belle remontée : ' + g + ' places gagnées depuis la P' + me.grid + '.');
  else if (g <= -3) out.push('Course difficile : ' + (-g) + ' places perdues depuis la P' + me.grid + '. On doit comprendre où.');
  else out.push('P' + me.finish + ' à l\'arrivée, ' + (g > 0 ? '+' + g : g === 0 ? 'même place qu\'au départ' : g) + (g ? ' par rapport à la grille.' : '.'));
  if (me.pace && mate && mate.pace) {
    const d = (me.pace - mate.pace) / 1000;
    out.push(Math.abs(d) < 0.1 ? 'Même rythme que ' + mate.name + ' : rien à se reprocher dans le garage.' : d < 0 ? 'Tu as été ' + Math.abs(d).toFixed(2).replace('.', ',') + ' s au tour plus rapide que ' + mate.name + ' en rythme de course.' : mate.name + ' a été ' + d.toFixed(2).replace('.', ',') + ' s au tour plus rapide : on va comparer les télémétries.');
  }
  if (rep.fastest && me.best) {
    const d = (me.best - rep.fastest.time) / 1000;
    out.push(d <= 0 ? 'Meilleur tour de la course pour toi !' : 'Ton meilleur tour est à ' + d.toFixed(3).replace('.', ',') + ' s du meilleur tour (' + rep.fastest.name + ').');
  }
  if (me.laps && me.laps.length > 6) {
    const L = me.laps.slice(1).filter(t => t > 0), half = Math.floor(L.length / 2);
    const a = L.slice(0, half).sort((x, y) => x - y)[Math.floor(half / 2)], b = L.slice(half).sort((x, y) => x - y)[Math.floor((L.length - half) / 2)];
    if (a && b) { const dd = (b - a) / 1000; if (dd > 0.8) out.push('Tu as perdu ' + dd.toFixed(1).replace('.', ',') + ' s au tour en fin de course : les pneus étaient en fin de vie, il fallait peut-être s\'arrêter plus tôt.'); else if (dd < -0.3) out.push('Rythme en progression sur la fin : bonne gestion des pneus.'); }
  }
  if (rep.penalty && rep.penalty.infractions) out.push(rep.penalty.exitSeconds ? 'Les limites de piste nous ont coûté ' + rep.penalty.exitSeconds + ' s. À corriger.' : rep.penalty.infractions + ' avertissement(s) pour les limites de piste, attention.');
  if (rep.penalty && rep.penalty.contactSeconds) out.push('Contacts dont tu es responsable : +' + rep.penalty.contactSeconds + ' s.');
  if (rep.penalty && rep.penalty.gridSeconds) out.push('Départ (devant ta case, ou drive-through pas fait) : +' + rep.penalty.gridSeconds + ' s.');
  if (rep.penalty && rep.penalty.yellowSeconds) out.push('Drapeau jaune pas respecté : +' + rep.penalty.yellowSeconds + ' s.');
  if (rep.penalty && rep.penalty.servedSeconds) out.push('Pénalités faites pendant l\'arrêt au stand : ' + rep.penalty.servedSeconds + ' s, pas ajoutées à l\'arrivée.');
  if (rep.penalty && rep.penalty.tyreSeconds) out.push('Un seul type de pneus utilisé : +' + rep.penalty.tyreSeconds + ' s (il faut deux types différents).');
  else if (me.cuts > 2) out.push(me.cuts + ' tours invalidés pour les limites de piste.');
  if (me.pits === 0 && me.laps && me.laps.length > 20) out.push('Aucun arrêt sur une course longue : risqué, surveille l\'usure.');
  return out;
}

// ------------------------------------------------------------------ fiche de fin de course
function fmtT(ms) { if (ms == null || ms <= 0) return '—'; const m = Math.floor(ms / 60000), x = (ms % 60000) / 1000; return m + ':' + (x < 10 ? '0' : '') + x.toFixed(3); }
function showReport(title, rep) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const shut = () => { ov.remove(); sceneForRoute(); };
  ov.addEventListener('click', e => { if (e.target === ov) sceneForRoute(); });
  ov.append(h('div', { class: 'modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Fiche de course — ' + title), h('button', { class: 'btn sm', onclick: shut }, 'Fermer')), reportView(rep)));
  document.body.append(ov);
  FX.setScene('photo_mode');
}
function reportView(rep, compact) {
  const me = rep.me, mate = rep.mate;
  const gained = me.grid && me.finish ? me.grid - me.finish : 0;
  const TY = { S: 'Tendres', M: 'Médiums', H: 'Durs', I: 'Inters', W: 'Pluie', ST: 'Tendres', MT: 'Médiums', HT: 'Durs' };
  const tile = (k, v, sub, cls) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v ' + (cls || '') }, v), sub ? h('div', { class: 'sub2' }, sub) : null);
  const paceGap = me.pace && mate && mate.pace ? (me.pace - mate.pace) / 1000 : null;
  const wrap = h('div', { class: 'report' });
  wrap.append(h('div', { class: 'tiles' },
    rep.challenge ? tile('Défi : ' + rep.challenge.label, rep.challenge.ok ? 'Réussi ✔' : 'Raté', rep.challenge.goal, rep.challenge.ok ? 'okc' : 'red') : null,
    tile('Départ → arrivée', 'P' + (me.grid || '?') + ' → ' + (me.dnf ? 'AB' : 'P' + me.finish), me.dnf ? 'Abandon' : gained > 0 ? '+' + gained + ' place' + (gained > 1 ? 's' : '') : gained < 0 ? gained + ' place' + (gained < -1 ? 's' : '') : 'Position tenue', gained > 0 ? 'okc' : gained < 0 ? 'red' : ''),
    tile('Meilleur tour', fmtT(me.best), rep.fastest ? (rep.fastest.name === me.name ? 'Meilleur tour de la course !' : 'MT : ' + rep.fastest.name + ' ' + fmtT(rep.fastest.time)) : '', rep.fastest && rep.fastest.name === me.name ? 'purple' : ''),
    tile('Rythme (médiane)', fmtT(me.pace), mate && mate.pace ? mate.name.split(' ').pop() + ' : ' + fmtT(mate.pace) : ''),
    mate ? tile('Vs coéquipier (rythme)', paceGap == null ? '—' : (paceGap <= 0 ? '−' : '+') + Math.abs(paceGap).toFixed(3).replace('.', ',') + ' s', mate.name + (mate.dnf ? ' (abandon)' : ' · P' + mate.finish), paceGap == null ? '' : paceGap <= 0 ? 'okc' : 'red') : null,
    tile('Stratégie', me.pits + ' arrêt' + (me.pits > 1 ? 's' : ''), me.stints.map(x => ((TY[x.tyre] || x.tyre) ? (TY[x.tyre] || x.tyre) + ' ' : '') + x.laps + ' tours').join(' → ')),
    rep.penalty ? tile('Sorties (' + rep.penalty.tolerance + ' tolérées)', rep.penalty.infractions + ' / ' + rep.penalty.tolerance, rep.penalty.seconds ? 'Pénalité : +' + rep.penalty.seconds + ' s au temps final' + ' (' + [['limites de piste', 'exitSeconds'], ['contacts', 'contactSeconds'], ['pneus', 'tyreSeconds'], ['départ', 'gridSeconds'], ['drapeau jaune', 'yellowSeconds'], ['déjà faites au stand', 'servedSeconds']].filter(x => rep.penalty[x[1]]).map(x => x[0] + ' ' + rep.penalty[x[1]] + ' s').join(', ') + ')' : 'Aucune pénalité', rep.penalty.seconds ? 'red' : 'okc')
      : me.cuts ? tile('Limites de piste', me.cuts + ' tour' + (me.cuts > 1 ? 's' : ''), 'non valide' + (me.cuts > 1 ? 's' : '') + ' (piste coupée)', 'red') : null));
  const db = debrief(rep);

  // courbe des positions
  const L = Math.max(me.positions.length, mate ? mate.positions.length : 0);
  if (L >= 2) {
    const nCars = Math.max(...me.positions, ...(mate ? mate.positions : [1]), me.grid || 1, (mate && mate.grid) || 1, 5);
    const W = 900, H = 200, px = i => 30 + i * (W - 50) / L, py = p => 14 + (p - 1) * (H - 30) / Math.max(1, nCars - 1);
    const line = (d, col, dash) => { const pts = [d.grid].concat(d.positions).map((p, i) => px(i) + ',' + py(p)).join(' '); return '<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="3" ' + (dash ? 'stroke-dasharray="6 5"' : '') + ' stroke-linejoin="round"/>'; };
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart">';
    for (let p = 1; p <= nCars; p += Math.max(1, Math.round(nCars / 6))) svg += '<line x1="30" x2="' + (W - 20) + '" y1="' + py(p) + '" y2="' + py(p) + '" class="gl"/><text x="4" y="' + (py(p) + 4) + '" class="tx">P' + p + '</text>';
    if (mate && mate.positions.length) svg += line(mate, 'rgba(255,255,255,.45)', true);
    svg += line(me, '#ff2a1f', false);
    svg += '<text x="30" y="' + (H - 2) + '" class="tx">Départ</text><text x="' + (W - 60) + '" y="' + (H - 2) + '" class="tx">Tour ' + L + '</text></svg>';
    wrap.append(h('h3', { class: 'mt' }, 'Positions tour par tour ', h('span', { class: 'muted small' }, '— toi en rouge' + (mate ? ', ' + mate.name + ' en pointillés' : ''))), h('div', { html: svg }));
  }
  // temps au tour
  if (!compact || me.laps.length) {
    const laps = me.laps.slice(1), ml = mate ? mate.laps.slice(1) : [];
    const all = laps.concat(ml).filter(Boolean).sort((a, b) => a - b);
    if (all.length >= 3) {
      const lo = all[0], hi = Math.min(all[all.length - 1], all[Math.floor(all.length * 0.5)] * 1.05);
      const W = 900, H = 170, n = Math.max(laps.length, ml.length);
      const px = i => 60 + i * (W - 80) / Math.max(1, n - 1), py = t => H - 20 - (Math.min(t, hi) - lo) / Math.max(1, hi - lo) * (H - 34);
      const pl = (arr, col, dash) => '<polyline points="' + arr.map((t, i) => px(i) + ',' + py(t)).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.5" ' + (dash ? 'stroke-dasharray="6 5"' : '') + '/>' + arr.map((t, i) => t > hi ? '<circle cx="' + px(i) + '" cy="' + py(t) + '" r="4" fill="' + col + '"><title>Tour ' + (i + 2) + ' : ' + fmtT(t) + ' (stand / SC)</title></circle>' : '').join('');
      let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart"><line x1="60" x2="' + (W - 20) + '" y1="' + py(lo) + '" y2="' + py(lo) + '" class="gl"/><line x1="60" x2="' + (W - 20) + '" y1="' + py(hi) + '" y2="' + py(hi) + '" class="gl"/><text x="2" y="' + (py(lo) + 4) + '" class="tx">' + fmtT(lo) + '</text><text x="2" y="' + (py(hi) + 4) + '" class="tx">' + fmtT(hi) + '</text>';
      if (ml.length) svg += pl(ml, 'rgba(255,255,255,.45)', true);
      svg += pl(laps, '#ff2a1f') + '<text x="60" y="' + (H - 2) + '" class="tx">Tour 2</text><text x="' + (W - 70) + '" y="' + (H - 2) + '" class="tx">Tour ' + (n + 1) + '</text></svg>';
      wrap.append(h('h3', { class: 'mt' }, 'Temps au tour ', h('span', { class: 'muted small' }, '— en bas = rapide ; les points en haut = arrêt au stand ou voiture de sécurité')), h('div', { html: svg }));
    }
  }
  return wrap;
}
