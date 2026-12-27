'use strict';
// Lancement d'une course et suivi pendant le jeu.

// ------------------------------------------------------------------ lancement & suivi de course
// Volant pret ? Juste apres le demarrage du PC, le T300 passe d'abord par un mode de demarrage (« Thrustmaster FFB Wheel ») :
// si AC se lance a ce moment-la, pas de retour de force et la direction part a fond. On attend qu'il soit dans son vrai mode.
// fin de course d'une partie : ce qu'il faut pour les ecrans de fin (podium, classement avant et apres, prochaine manche)
function finPartie(id, avant, sv) {
  const p = avant.pending, last = sv && sv.season && lastResults(sv);
  if (!p || p.step === 'qualif' || !last || last.res.simulated) return;
  const res = last.res, who = o => Object.assign({ name: o.id }, res.drivers[o.id]);
  const i = res.order.findIndex(o => o.id === 'player'), g = (res.grid || res.quali || []).indexOf('player');
  const n = sv.next, r = n && sv.season.calendar[n.roundIdx], quick = sv.type === 'quick';
  const vie = p.step === 'sprint' ? {} : sv.vie || {}, une = (vie.unes || [])[0];
  finDeCourse({ id, title: last.round.gp, since: p.launchedAt, itw: vie.itw && !vie.itw.done ? vie.itw : null, une: une && une.round === last.round.round && une.season === sv.season.label ? une : null,
    podium: res.order.filter(o => !o.dnf).slice(0, 3).map(o => { const d = who(o); return { name: d.name, team: d.teamName, color: d.color, me: o.id === 'player' }; }),
    me: i >= 0 ? { pos: i + 1, dnf: res.order[i].dnf, of: res.order.length, grid: g >= 0 ? g + 1 : (res.report && res.report.me && res.report.me.grid) || null } : null,
    before: quick ? null : avant.standings.drivers, after: quick ? null : sv.standings.drivers, stdTitle: 'Classement du championnat',
    next: r ? { gp: r.gp, name: r.name, flag: r.flag, date: r.date, track: r.track, layout: r.layout, label: (n.roundIdx === avant.next.roundIdx ? 'Même week-end' : 'Manche ' + r.round + ' / ' + sv.season.calendar.length) } : null,
    over: !quick && !r, poster: () => openPoster(id) });
}
async function wheelGate() {
  let st;
  try { st = await API.post('/wheel', {}); } catch (e) { return true; }
  if (!st || st.ok || !st.checked) return true;
  return new Promise(resolve => {
    let done = false, t0 = Date.now();
    const finish = v => { if (done) return; done = true; ov.remove(); resolve(v); };
    const info = h('div', { class: 'muted mt' });
    const tip = h('div', { class: 'small muted mt' });
    const paint = () => {
      info.textContent = !st.connected
        ? 'Aucun volant ' + (st.expected.name || '') + ' détecté. Vérifie qu\'il est allumé et branché.'
        : 'Ton volant est encore dans son mode de démarrage' + (st.names && st.names.length ? ' (« ' + st.names.join(', ') + ' »)' : '') + ' au lieu de « ' + st.expected.name + ' ». Laisse-le finir sa calibration : la course partira toute seule dès qu\'il est prêt.';
      tip.textContent = Date.now() - t0 > 40000 ? 'Toujours pas prêt ? Éteins puis rallume la base du volant (ou débranche/rebranche son USB), sans lancer le jeu.' : '';
    };
    paint();
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
      h('h2', null, 'Volant pas encore prêt…'), info, tip,
      h('div', { class: 'row mt2' }, h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Annuler'), h('button', { class: 'btn', onclick: () => finish(true) }, 'Lancer quand même'))));
    document.body.append(ov);
    const loop = async () => {
      while (!done) {
        await new Promise(r => setTimeout(r, 2000));
        if (done) return;
        try { st = await API.post('/wheel', {}); } catch (e) { continue; }
        if (st.ok) { toast('Volant prêt', true); return finish(true); }
        paint();
      }
    };
    loop();
  });
}

// Presentation facon television avant une course de F1 (composants/presentation.js) : true pour lancer, false pour revenir, null si elle n'a pas lieu
async function presentation(id) {
  if (!window.Presentation || STATE.settings.presentation === false) return null;
  let r; try { r = await API.get('/save/' + id + '/presentation'); } catch (e) { return null; } // jamais un obstacle au lancement
  if (!r.p) return null;
  const vol = FX.musicWanted ? (STATE.settings.musicVol == null ? 35 : STATE.settings.musicVol) / 100 : 0;
  FX.setRace(true); // la musique des menus se tait
  return window.Presentation.jouer(r.p, { son: vol ? 'presentation/musique.mp3' : null, volume: Math.min(1, vol * 1.6), fin: () => FX.setRace(false) });
}
async function launch(id) {
  const partie = window.CUR && window.CUR.id === id ? window.CUR : null;
  if (!(await wheelGate())) return;
  // un seul ecran d'avant-course : la presentation television, sinon le notre
  const vue = await presentation(id);
  if (vue === false) return;
  if (vue === null && (partie ? partie.settings : STATE.settings).avantCourse !== false && !(await avantCourse(id))) return;
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, 'Livrées (ton numéro, ton casque, transferts), règles DRS / voiture de sécurité, réglages des IA. La première fois, repeindre un numéro peut prendre quelques secondes par voiture.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try {
    await safe(async () => {
      const r = await API.post('/save/' + id + '/launch');
      wait.remove();
      if (r.event) raceOverlay(id);
    });
  } finally { wait.remove(); }
}
function rulesLabel(ru) {
  if (!ru) return '';
  return (ru.drsLap >= 999 ? 'Pas de DRS' : 'DRS dès le tour ' + ru.drsLap) + ' · Voiture de sécurité ' + (ru.sc ? (ru.scCar ? ru.scCar.split(' — ')[0] : 'oui') : 'non') + ' · VSC ' + (ru.vsc ? 'oui' : 'non');
}
function skinsLabel(made) {
  return made.map(m => (m.driver || m.skin) + (m.numbers ? ' (numéro repeint ×' + m.numbers + ')' : '')).join(' · ');
}

function perfLine(ev) {
  const w = ev.entries.filter(e => e.ballast || e.restrictor);
  if (!w.length) return '';
  const me = ev.entries.find(e => e.isPlayer);
  return w.length + ' voitures lestées/bridées selon la hiérarchie de l\'année' + (me && (me.ballast || me.restrictor) ? ' · ta voiture : +' + (me.ballast || 0) + ' kg, bride ' + (me.restrictor || 0) + ' %' : ' · ta voiture : aucune pénalité');
}
// fenetres de course fermees avec la croix : la course reste en attente, on la reprend depuis la partie
const OV_DISMISSED = {};
function overlayCloseBtn(onClose) {
  return h('button', { class: 'ov-x', title: 'Fermer — la course reste en attente, tu pourras la reprendre ou la lancer plus tard', onclick: onClose }, '✕');
}
function raceOverlay(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  delete OV_DISMISSED[id];
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const ov = h('div', { class: 'overlay' });
  const m = h('div', { class: 'modal' });
  const wrap = h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { OV_DISMISSED[id] = true; close(); toast('Course gardée en attente : bouton « Reprendre la course » dans la partie', true); }), m);
  ov.append(wrap); document.body.append(ov);
  let lastStatus = null;
  async function tick() {
    let st;
    try { st = await API.get('/save/' + id + '/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    FX.setRace(st.status === 'running');
    if (st.status === 'waiting' || st.status === 'closed' || st.status === 'notStarted') FX.setScene('loading');
    if (st.status === 'finished' && lastStatus !== 'finished') {
      FX.play('result');
      const me = (st.preview || []).find(r => r.isPlayer);
      FX.setScene(me && !me.dnf && me.pos <= 3 ? 'podium_premium' : 'podium');
    }
    const seen = st.status + (st.note || ''); // le message « Steam démarre » change sans changer d'etat
    if (seen === lastStatus && st.status !== 'finished') return;
    lastStatus = seen;
    const ev = st.event;
    m.innerHTML = '';
    m.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title), h('h2', null, (ev.entries.find(e => e.isPlayer) || {}).teamName || '')),
      h('span', { class: 'muted small' }, ev.weatherLabel + ' · ' + ev.ambient + '°C air / ' + ev.road + '°C piste')));
    if (st.status === 'waiting' || st.status === 'running') {
      m.append(h('div', { class: 'lights ' + (st.status === 'running' ? 'go' : 'on') }, h('i'), h('i'), h('i'), h('i'), h('i')),
        h('h2', null, st.status === 'running' ? 'En piste !' : st.note || quiLance() + ' s\'ouvre…'),
        h('div', { class: 'muted mt' }, st.status === 'running' ? 'Termine ta course dans Assetto Corsa. Les résultats arriveront ici automatiquement quand tu quitteras le jeu.' :
          directLaunch() ? 'Si le jeu ne s\'ouvre pas, Content Manager prend le relais tout seul.' : 'Si rien ne se passe, vérifie que Content Manager est ouvert (il reçoit la course via le lien acmanager://).'),
        h('div', { class: 'kv mt' }, h('b', null, 'Séances'), h('span', null, ev.sessions.map(x => x.type === 'P' ? 'Essais ' + x.minutes + ' min' : x.type === 'Q' ? (x.name === 'Sprint Qualifying' ? 'Qualif sprint ' : 'Qualifs ') + (x.stages ? phasesLabel(x.stages) : x.minutes + ' min') : (x.name === 'Sprint' ? 'Sprint ' : 'Course ') + x.laps + ' tours').join(' · ')),
          h('b', null, 'Plateau'), h('span', null, ev.entries.length + ' voitures' + (ev.startingPosition ? ' · tu pars P' + ev.startingPosition : '')),
          ev.skinsMade && ev.skinsMade.length ? h('b', null, 'Livrées générées') : null, ev.skinsMade && ev.skinsMade.length ? h('span', null, skinsLabel(ev.skinsMade)) : null,
          ev.rules ? h('b', null, 'Règles') : null, ev.rules ? h('span', null, rulesLabel(ev.rules)) : null,
          ev.pneusGP ? h('b', null, 'Pneus autorisés') : null, ev.pneusGP ? h('span', null, ev.pneusGP) : null,
          perfLine(ev) ? h('b', null, 'Écarts voitures') : null, perfLine(ev) ? h('span', null, perfLine(ev)) : null,
          ev.physics && !ev.physics.ok ? h('b', null, 'Arrêts des IA') : null, ev.physics && !ev.physics.ok ? h('span', { class: 'warnc' }, 'les apps ne peuvent pas piloter ce circuit (' + ev.physics.reason + ') : les IA ne s\'arrêteront pas') : null),
        h('div', { class: 'row mt2' },
          h('button', { class: 'btn', onclick: () => { if (confirm('Abandonner ce lancement ? (la manche reste à jouer)')) safe(async () => { await API.post('/save/' + id + '/event/cancel'); close(); }); } }, 'Annuler'),
          h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette séance au lieu de la jouer ?')) apply('simulate'); } }, 'Simuler à la place')));
    } else if (st.status === 'finished' && st.resume) {
      // week-end quitte avant la course : on reprend la ou tu t'es arrete
      if (st.qualiPreview) m.append(h('h3', { class: 'mt' }, 'Tes qualifications'), h('div', { class: 'small muted mt' }, st.qualiPreview.slice(0, 12).map(q => 'P' + q.pos + ' ' + q.name + ' ' + q.best).join(' · ')));
      m.append(lostTimeCard(ev.launchedAt), h('h2', { class: 'mt' }, st.resume.at === 'race' ? 'Qualifications terminées' : 'Essais libres terminés'),
        h('div', { class: 'muted mt' }, st.resume.at === 'race' ? 'Tu as quitté avant la course. La grille de tes qualifications est gardée : le prochain lancement sera la course seule.' : 'Tu as quitté après les essais. Le prochain lancement commencera directement aux qualifications.'));
      const resume = at => safe(async () => { await API.post('/save/' + id + '/event/resume', { at }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id); toast(at === 'race' ? 'Prochain lancement : la course' : 'Prochain lancement : les qualifications', true); });
      m.append(h('div', { class: 'row mt2 sticky-act' },
        h('button', { class: 'btn pri big', onclick: () => resume(st.resume.at) }, st.resume.at === 'race' ? 'Garder ma grille, la course plus tard ▸' : 'Garder, les qualifs plus tard ▸'),
        st.resume.at === 'race' ? h('button', { class: 'btn', onclick: () => resume('quali') }, 'Refaire les qualifications') : null,
        h('button', { class: 'btn', onclick: () => launch(id) }, 'Tout relancer'),
        h('button', { class: 'btn ghost', onclick: () => apply('simulate') }, 'Simuler le week-end')));
    } else if (st.status === 'finished') {
      if (st.qualiPreview) m.append(h('h3', { class: 'mt' }, 'Qualifications'), h('div', { class: 'qgrid mt' }, st.qualiPreview.slice(0, 10).map(q => h('div', { class: 'qcell' + (q.isPlayer ? ' me' : '') }, h('b', null, 'P' + q.pos), h('span', null, q.name), h('i', null, q.best || '—')))));
      if (st.report && st.report.me) m.append(reportView(st.report, true));
      m.append(momentsCard(ev.launchedAt), lostTimeCard(ev.launchedAt));
      m.append(h('h3', { class: 'mt' }, ev.step === 'qualif' ? 'Grille de départ de la course (pénalités moteur / boîte appliquées)' : st.completed ? 'Arrivée' : 'Course interrompue (' + (st.parsed.race ? st.parsed.race.leaderLaps + '/' + st.parsed.race.raceLaps + ' tours' : '') + ')'),
        h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), h('th', null, ev.step === 'qualif' ? 'Qualif' : 'Tours'), h('th', null, ev.step === 'qualif' ? 'Pénalité' : 'Écart'), h('th', null, 'Meilleur tour')),
          (st.preview || []).map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, r.dnf ? 'AB' : r.pos), h('td', null, r.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: r.color } }), r.team)), h('td', null, r.laps), h('td', { class: 'muted' }, r.gap), h('td', { class: 'muted' }, r.best)))));
      const btns = h('div', { class: 'row mt2 sticky-act' });
      if (st.completed) btns.append(h('button', { class: 'btn pri big', onclick: () => apply('normal') }, ev.step === 'qualif' ? 'Valider la grille, puis lancer la course ▸' : 'Valider le résultat ▸'));
      else btns.append(h('button', { class: 'btn pri', onclick: () => apply('asis') }, 'Valider tel quel'), h('button', { class: 'btn', onclick: () => apply('simfinish') }, 'Simuler la fin de course'),
        h('button', { class: 'btn', onclick: () => launch(id) }, 'Relancer la course'));
      btns.append(h('button', { class: 'btn ghost', onclick: () => apply('simulate') }, 'Ignorer et simuler'));
      m.append(btns);
    } else if (st.status === 'closed' || st.status === 'notStarted') {
      m.append(h('h2', { class: 'mt' }, st.status === 'closed' ? 'Le jeu est fermé mais aucun résultat n\'a été trouvé' : st.note || 'La course ne semble pas avoir démarré'),
        h('div', { class: 'muted mt' }, 'Assetto Corsa écrit les résultats dans Documents\\Assetto Corsa\\out\\race_out.json à la fin de la séance. Si tu as quitté avant la course, tu peux relancer ou simuler.'),
        ...(st.resumeRace ? [h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + id + '/event/resume', { at: 'race' }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id); toast('Prochain lancement : la course, dans l\'ordre du tour ' + st.resumeRace.lap, true); }) }, 'Reprendre la course dans l\'ordre (tour ' + st.resumeRace.lap + ')'),
          h('span', { class: 'muted small' }, ' ' + (st.resumeRace.names || []).join(', ') + '…'))] : []),
        h('div', { class: 'row mt2' }, h('button', { class: (st.resumeRace ? 'btn' : 'btn pri'), onclick: () => safe(async () => { await API.post('/save/' + id + '/event/cancel'); await API.post('/save/' + id + '/launch'); lastStatus = null; }) }, 'Relancer'),
          h('button', { class: 'btn', onclick: () => apply('simulate') }, 'Simuler'), h('button', { class: 'btn ghost', onclick: () => safe(async () => { await API.post('/save/' + id + '/event/cancel'); close(); }) }, 'Annuler')));
    }
  }
  async function apply(mode) {
    await safe(async () => {
      const avant = mode === 'simulate' ? null : await API.get('/save/' + id).catch(() => null);
      const sv = await API.post('/save/' + id + '/event/apply', { mode }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id);
      const last = sv && sv.season ? lastResults(sv) : null;
      const ad = last && last.res && last.res.adaptive;
      toast('Résultat enregistré' + (ad && ad.after !== ad.before ? ' · niveau IA ' + ad.before + ' → ' + ad.after : ''), true);
      checkTrophies();
      if (avant) finPartie(id, avant, sv);
    });
  }
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; ov.remove(); if (location.hash.startsWith('#/partie/')) route(); else sceneForRoute(); }
  tick();
  POLL = setInterval(tick, 2000); POLL_HASH = '#/partie/' + id;
}
