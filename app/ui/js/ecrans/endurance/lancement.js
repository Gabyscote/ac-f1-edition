'use strict';
// Endurance et GT : lancement et suivi de la course.

// ------------------------------------------------------------------ Endurance : lancement et suivi de la course
async function enduLaunch(id) {
  if ((await presentation('/v2/endurance/save/' + encodeURIComponent(id))) === false) return;
  document.querySelectorAll('.overlay:not(.pres)').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, 'Plateau multi-classes, livrées, heure et météo, temps accéléré. ' + quiLance() + ' va s\'ouvrir.')));
  if (!RIDEAU) { document.body.append(wait); FX.play('launch'); FX.setScene('loading'); }
  let parti = false;
  try {
    await safe(async () => { await API.post('/v2/endurance/save/' + encodeURIComponent(id) + '/launch'); wait.remove(); enduOverlay(id); parti = true; });
  } finally { wait.remove(); if (!parti) fermeRideau(); }
}
function enduOverlay(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay:not(.pres)').forEach(o => o.remove());
  const m = h('div', { class: 'modal' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { close(); toast('Course gardée en attente : tu peux la reprendre depuis la partie', true); }), m));
  document.body.append(ov);
  let last = null;
  const sid = encodeURIComponent(id);
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); route(); }
  async function act(path) {
    await safe(async () => {
      const avant = path === '/apply' ? await API.get('/v2/endurance/save/' + sid).catch(() => null) : null;
      const r = await API.post('/v2/endurance/save/' + sid + path, {}); close();
      if (path !== '/apply') return;
      checkTrophies();
      if (avant) finEndurance(id, avant, r.save || r);
    });
  }
  async function tick() {
    let st; try { st = await API.get('/v2/endurance/save/' + sid + '/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    rideau(st); presentationEnJeu('/v2/endurance/save/' + sid, st.appel);
    FX.setRace(st.status === 'running' || !!RIDEAU);
    if (st.status === 'finished' && last !== 'finished') {
      FX.play('result');
      const me = (st.preview || []).find(r => r.isPlayer);
      FX.setScene(me && !me.dnf && me.posClass <= 3 ? 'podium_premium' : 'podium');
    } else if (st.status !== 'finished' && st.status !== 'running' && !RIDEAU) FX.setScene('loading');
    const seen = st.status + (st.note || '');
    if (seen === last) return;
    last = seen;
    const ev = st.event;
    m.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title || ev.name || 'Endurance'), h('h2', null, (st.status !== 'running' && st.note) || ENDU_STATUS[st.status] || st.status)),
        h('span', { class: 'muted small' }, [ev.weatherLabel, ev.realMinutes + ' min réelles', ev.hours + ' h simulées (temps x' + ev.timeMult + ')'].filter(Boolean).join(' · '))),
      st.status === 'waiting' || st.status === 'running' ? h('div', { class: 'lights' + (st.status === 'running' ? ' go' : ' on') }, h('i'), h('i'), h('i'), h('i'), h('i')) : null,
      st.preview ? h('div', { class: 'mt' }, enduTable(st.preview, true)) : null,
      st.status === 'finished' ? momentsCard(ev.launchedAt) : null,
      st.status === 'finished' ? lostTimeCard(ev.launchedAt) : null,
      h('div', { class: 'row mt sticky-act' },
        st.status === 'finished' ? h('button', { class: 'btn pri big', onclick: () => act('/apply') }, 'Valider les résultats ▸') : null,
        st.status !== 'running' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) { FX.playSting('time_skip'); act('/simulate'); } } }, 'Simuler la manche') : null,
        st.status !== 'running' ? h('button', { class: 'btn ghost', onclick: () => act('/cancel') }, 'Annuler la course') : null)].filter(Boolean));
  }
  tick(); POLL = setInterval(tick, 2500); RELIRE = tick; POLL_HASH = location.hash;
}

// fin d'une course d'endurance ou de GT : le podium et le classement de ta classe
function finEndurance(id, avant, s) {
  const p = avant.pending, rd = p && s.calendar && s.calendar[p.roundIdx], rows = rd && rd.results.race;
  const me = rows && rows.find(x => x.isPlayer);
  if (!me) return;
  const cls = me.cls, of = rows.filter(x => x.cls === cls), quick = s.type === 'quick', n = s.next, label = ECLS[cls].label;
  const std = v => ((v.standings || {})[cls] || []).map(x => Object.assign({}, x, { me: x.isPlayer }));
  finDeCourse({ title: rd.name, since: p.launchedAt, podium: of.filter(x => !x.dnf).sort((a, b) => a.posClass - b.posClass).slice(0, 3).map(x => ({ name: x.name, team: x.car, color: ECLS[cls].color, me: x.isPlayer })),
    me: { pos: me.posClass, dnf: me.dnf, of: of.length, cls: label }, before: quick ? null : std(avant), after: quick ? null : std(s), stdTitle: 'Championnat ' + label,
    next: n ? { gp: n.name, name: n.trackName, flag: n.flag, date: n.date, track: n.track, layout: n.layout, label: 'Manche ' + n.round + ' / ' + s.calendar.length } : null, over: !quick && !n, poster: () => openPoster(id) });
}

function enduTable(rows, live) {
  return h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Classe'), h('th', null, 'Pos. cl.'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Tours'), h('th', null, 'Meilleur tour'), live ? null : h('th', { style: { textAlign: 'right' } }, 'Pts')),
    rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, r.dnf ? 'AB' : String(r.pos)), h('td', null, clsBadge(r.cls)), h('td', { class: 'pos' }, 'P' + r.posClass),
      h('td', null, h('b', null, r.name), r.penalty ? h('span', { class: 'badge red', style: { marginLeft: '6px' }, title: 'Pénalité ajoutée au temps final' }, '+' + r.penalty + ' s') : null), h('td', { class: 'muted' }, r.car || ''), h('td', null, String(r.laps || 0)), h('td', null, r.best || ''), live ? null : h('td', { class: 'pts' }, String(r.points || 0)))));
}
