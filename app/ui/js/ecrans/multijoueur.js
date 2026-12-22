'use strict';
// Multijoueur : course en direct et carriere a deux.

// ------------------------------------------------------------------ multijoueur
let MPTAB = 'join', MPPOLL = null;
function mpCopy(txt) { try { navigator.clipboard.writeText(txt); toast('Copié', true); } catch (e) { window.prompt('Copie ce code :', txt); } }
async function renderMulti() {
  crumbs('Accueil', 'Multijoueur');
  if (MPPOLL) { clearInterval(MPPOLL); MPPOLL = null; }
  const pg = h('div', { class: 'page' });
  view(pg);
  const draw = async () => {
    pg.innerHTML = '';
    pg.append(h('h1', null, 'Multijoueur'),
      h('div', { class: 'sub' }, 'En direct sur la même piste, ou chacun sa carrière avec un classement commun. À distance, il vous faut Tailscale à tous les deux (même réseau privé).'),
      h('div', { class: 'tabs mt' }, [['join', 'Rejoindre un ami'], ['live', 'Créer une course en direct'], ['duo', 'Carrière à deux']].map(([k, l]) => h('div', { class: 'tab' + (MPTAB === k ? ' on' : ''), onclick: () => { MPTAB = k; draw(); } }, l))));
    const body = h('div', { class: 'mt2' }); pg.append(body);
    if (MPTAB === 'duo') await mpDuo(body); else if (MPTAB === 'join') mpJoin(body); else await mpLive(body);
  };
  await draw();
}

function mpJoin(body) {
  const code = h('input', { type: 'text', placeholder: 'Colle ici le code de ton ami (F1E-…)', style: { width: '100%', maxWidth: '520px' } });
  body.append(h('div', { class: 'panel' }, h('h2', null, 'Rejoindre la course de mon ami'),
    h('div', { class: 'muted small' }, 'Content Manager s\'ouvre sur sa partie. S\'il te manque une voiture ou un circuit, clique sur « Install missing content » : tout est téléchargé directement depuis son PC.'),
    h('div', { class: 'row mt' }, code, h('button', { class: 'btn pri', onclick: () => safe(async () => { const r = await API.post('/mp/live/join', { code: code.value }); toast('Content Manager s\'ouvre…', true); }) }, 'Rejoindre ▸'))));
}

async function mpLive(body) {
  let st = await API.get('/mp/live');
  const again = () => { if (MPPOLL) clearInterval(MPPOLL); MPPOLL = setInterval(async () => { if (!location.hash.startsWith('#/multi')) { clearInterval(MPPOLL); return; } if (MPTAB !== 'live') return; const n = await API.get('/mp/live').catch(() => null); if (n && (n.state !== st.state || n.msg !== st.msg)) { st = n; body.innerHTML = ''; await mpLive(body); } else if (n) { const pb = $('#mpprog'); if (pb) pb.style.width = Math.round((n.progress || 0) * 100) + '%'; } }, 2500); };
  if (st.state === 'running' && st.info) {
    const i = st.info;
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Ta partie est en ligne'),
      h('div', { class: 'muted' }, 'Donne ce code à ton ami (par message). Il le colle dans « Rejoindre un ami » sur son launcher.'),
      h('div', { class: 'row mt' }, h('code', { style: { fontSize: '15px', padding: '8px 12px', background: 'rgba(255,255,255,.08)', borderRadius: '8px', wordBreak: 'break-all' } }, i.code), h('button', { class: 'btn', onclick: () => mpCopy(i.code) }, 'Copier')),
      h('div', { class: 'muted small mt' }, 'Adresse : ' + i.ip + (i.password ? ' · mot de passe : ' + i.password : '') + ' · ' + i.ips.map(a => a.ip + (a.kind === 'tailscale' ? ' (Tailscale)' : '')).join(', ')),
      st.probe ? h('div', { class: 'muted small mt' }, 'Test du serveur → partage (port 8050) : ' + st.probe.wrapper + ' · serveur AC (port 8081) : ' + st.probe.ac) : null,
      h('table', { class: 'tb mt' }, i.entries.map(e => h('tr', null, h('td', null, '#' + (e.number || '')), h('td', null, h('b', null, e.name || '—')), h('td', { class: 'muted' }, e.team), h('td', { class: 'muted small' }, e.car + ' / ' + e.skin)))),
      h('div', { class: 'row mt2' },
        h('button', { class: 'btn pri big', onclick: () => safe(async () => { await API.post('/mp/live/join', { code: i.code }); toast('Content Manager s\'ouvre sur ta partie', true); }) }, 'Jouer moi aussi ▸'),
        h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/mp/live/stop'); body.innerHTML = ''; await mpLive(body); }) }, 'Arrêter le serveur')),
      st.log && st.log.length ? h('pre', { class: 'muted small mt', style: { maxHeight: '120px', overflow: 'auto' } }, st.log.join('\n')) : null));
    again(); return;
  }
  if (st.state === 'preparing' || st.state === 'installing') {
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Préparation…'), h('div', { class: 'muted' }, st.msg || ''),
      h('div', { style: { height: '8px', background: 'rgba(255,255,255,.1)', borderRadius: '4px', marginTop: '12px' } }, h('div', { id: 'mpprog', style: { height: '8px', width: Math.round((st.progress || 0) * 100) + '%', background: 'var(--red)', borderRadius: '4px', transition: 'width .4s' } })),
      h('div', { class: 'muted small mt' }, 'Les voitures et le circuit sont mis en archive pour que ton ami puisse les télécharger. La première fois, ça peut prendre quelques minutes.')));
    again(); return;
  }
  if (st.state === 'error') body.append(h('div', { class: 'panel mt', style: { borderColor: 'var(--red)' } }, h('b', null, 'Problème : '), st.msg));
  // creer
  const packs = STATE.packs.slice().sort((a, b) => b.year - a.year);
  const tracks = (await API.get('/tracks')).circuits.filter(c => c.installed);
  const F = { packId: (packs[0] || {}).id, track: '', layout: '', laps: 5, me: null, friend: null, password: '', hour: 14, preset: 'full', practiceMin: 15, qualiMin: 10, weather: '3_clear', tempAir: 22, damage: 50, abs: 1, tc: 1, fuelRate: 100, tyreWear: 100, startRule: 1, tyresOut: 2, sameCar: false };
  const prof = (STATE.profile || {}).name || 'Moi';
  let detail = null;
  const form = h('div', { class: 'panel' }), foot = h('div', { class: 'footer-actions' }); body.append(form, foot);
  const drawForm = async () => {
    detail = detail && detail.id === F.packId ? detail : await API.get('/pack/' + encodeURIComponent(F.packId));
    const seats = [];
    for (const t of detail.teams) t.drivers.slice(0, 2).forEach((d, k) => seats.push([t.id + '|' + k, t.name + ' — #' + d.number + ' ' + d.name]));
    if (!F.me) F.me = seats[0][0];
    if (!F.friend) F.friend = (seats[1] || seats[0])[0];
    form.innerHTML = '';
    const friendName = h('input', { type: 'text', value: F.friendName || 'Mon ami', oninput: e => { F.friendName = e.target.value; } });
    form.append(h('div', { class: 'muted small' }, 'Toi et ton ami roulez ensemble sur la même piste. Pas d\'IA sur un serveur en ligne : pour courir contre les IA chacun de votre côté, utilise « Carrière à deux ».'),
      h('div', { class: 'grid2 g4 mt' },
        h('label', null, 'Saison', selectEl(packs.map(p => [p.id, p.label || (p.year + '')]), F.packId, v => { F.packId = v; F.me = F.friend = null; drawForm(); })),
        h('label', null, 'Circuit', selectEl([['', 'Choisir…']].concat(tracks.map(t => [t.id, t.gp ? t.gp + ' — ' + t.name : t.name])), F.circuit || '', v => { F.circuit = v; const t = tracks.find(x => x.id === v); F.track = t ? t.track : ''; F.layout = t ? t.layout : ''; })),
        h('label', null, 'Ma voiture', selectEl(seats, F.me, v => { F.me = v; })),
        h('label', null, 'Voiture de mon ami', selectEl(seats, F.friend, v => { F.friend = v; })),
        h('label', null, 'Son prénom', friendName),
        h('label', null, 'Tours de course', h('input', { type: 'number', min: 1, max: 60, value: F.laps, oninput: e => { F.laps = +e.target.value; } })),
        h('label', null, 'Mot de passe (facultatif)', h('input', { type: 'text', value: F.password, oninput: e => { F.password = e.target.value; } }))),
      h('div', { class: 'row mt' }, h('h3', { style: { margin: 0 } }, 'Ton week-end'), [['full', 'Week-end complet'], ['race', 'Course seule'], ['duel', 'Duel (même voiture)'], ['custom', 'Personnalisé']].map(([k, l]) => h('button', { class: 'btn' + (F.preset === k ? ' pri' : ''), onclick: () => {
        F.preset = k;
        if (k === 'full') Object.assign(F, { practiceMin: 15, qualiMin: 10, laps: 5, sameCar: false });
        if (k === 'race') Object.assign(F, { practiceMin: 0, qualiMin: 0, laps: 5, sameCar: false });
        if (k === 'duel') Object.assign(F, { practiceMin: 0, qualiMin: 3, laps: 3, sameCar: true });
        drawForm();
      } }, l))),
      h('div', { class: 'grid2 g4 mt' },
        h('label', null, 'Essais libres (min, 0 = sans)', h('input', { type: 'number', min: 0, max: 120, value: F.practiceMin, oninput: e => { F.practiceMin = +e.target.value; F.preset = 'custom'; } })),
        h('label', null, 'Qualifications (min, 0 = sans)', h('input', { type: 'number', min: 0, max: 120, value: F.qualiMin, oninput: e => { F.qualiMin = +e.target.value; F.preset = 'custom'; } })),
        h('label', null, 'Météo', selectEl([['3_clear', 'Ensoleillé'], ['4_mid_clear', 'Peu nuageux'], ['5_light_clouds', 'Nuages épars'], ['6_mid_clouds', 'Nuageux'], ['7_heavy_clouds', 'Couvert'], ['2_light_fog', 'Brume'], ['1_heavy_fog', 'Brouillard']], F.weather, v => { F.weather = v; })),
        h('label', null, 'Heure de la journée', h('input', { type: 'number', min: 6, max: 21, value: F.hour, oninput: e => { F.hour = +e.target.value; } })),
        h('label', null, 'Température de l\'air (°C)', h('input', { type: 'number', min: 0, max: 45, value: F.tempAir, oninput: e => { F.tempAir = +e.target.value; } })),
        h('label', null, 'Dégâts', selectEl([[0, 'Aucun'], [50, 'Réduits'], [100, 'Réalistes']], F.damage, v => { F.damage = +v; })),
        h('label', null, 'Usure des pneus', selectEl([[0, 'Aucune'], [100, 'Normale'], [200, 'x2'], [300, 'x3']], F.tyreWear, v => { F.tyreWear = +v; })),
        h('label', null, 'Consommation d\'essence', selectEl([[0, 'Aucune'], [100, 'Normale'], [200, 'x2']], F.fuelRate, v => { F.fuelRate = +v; })),
        h('label', null, 'ABS', selectEl([[1, 'Autorisé'], [0, 'Interdit']], F.abs, v => { F.abs = +v; })),
        h('label', null, 'Antipatinage', selectEl([[1, 'Autorisé'], [0, 'Interdit']], F.tc, v => { F.tc = +v; })),
        h('label', null, 'Départ', selectEl([[1, 'Faux départ : retour aux stands'], [2, 'Faux départ : drive-through'], [0, 'Voitures bloquées jusqu\'au départ']], F.startRule, v => { F.startRule = +v; })),
        h('label', null, 'Roues hors piste tolérées', selectEl([[-1, 'Aucune limite'], [2, 'Deux roues max'], [0, 'Aucune roue']], F.tyresOut, v => { F.tyresOut = +v; }))));
    foot.replaceChildren(h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), h('button', { class: 'btn pri', onclick: () => safe(async () => {
        if (!F.track) return toast('Choisis un circuit');
        const sp = v => { const [t, k] = v.split('|'); return { team: t, seat: +k }; };
        await API.post('/mp/live/start', { packId: F.packId, track: F.track, layout: F.layout, laps: F.laps, password: F.password, hour: F.hour, practiceMin: F.practiceMin, qualiMin: F.qualiMin, weather: F.weather, tempAir: F.tempAir, damage: F.damage, abs: F.abs, tc: F.tc, fuelRate: F.fuelRate, tyreWear: F.tyreWear, startRule: F.startRule, tyresOut: F.tyresOut,
          entries: [Object.assign(sp(F.me), { name: prof }), Object.assign(sp(F.sameCar ? F.me : F.friend), { name: F.friendName || 'Mon ami' })] });
        body.innerHTML = ''; await mpLive(body);
      }) }, 'Lancer le serveur ▸'));
  };
  await drawForm();
}

async function mpDuo(body) {
  const d = (await API.get('/mp/duo')).duo;
  const poll = () => { if (MPPOLL) clearInterval(MPPOLL); MPPOLL = setInterval(async () => { if (!location.hash.startsWith('#/multi')) { clearInterval(MPPOLL); return; } if (MPTAB !== 'duo') return; const n = await API.post('/mp/duo/sync').catch(() => null); if (n && n.duo) { body.innerHTML = ''; await mpDuoDraw(body, n.duo); } }, 25000); };
  body.innerHTML = '';
  await mpDuoDraw(body, d);
  if (d) poll();
}

async function mpDuoDraw(body, d) {
  if (!d) {
    const code = h('input', { type: 'text', placeholder: 'Code de la carrière (F1E-D-…)', style: { width: '100%', maxWidth: '520px' } });
    const mine = (STATE.saves || []).filter(s => s.type === 'championship' || s.type === 'career');
    const F = { save: mine[0] && mine[0].id, mode: 'mates' };
    body.append(
      h('div', { class: 'panel' }, h('h2', null, 'Rejoindre la carrière de mon ami'),
        h('div', { class: 'row mt' }, code, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/mp/duo/join', { code: code.value }); body.innerHTML = ''; await mpDuo(body); }) }, 'Rejoindre ▸'))),
      h('div', { class: 'panel mt' }, h('h2', null, 'Créer une carrière à deux'),
        h('div', { class: 'muted small' }, 'Chacun joue sa carrière chez soi, avec exactement les mêmes réglages, la même saison et les mêmes évolutions que d\'habitude. Un classement commun compare vos résultats après chaque course.'),
        mine.length ? h('div', { class: 'grid2 mt' },
          h('label', null, 'Ma partie à partager', selectEl(mine.map(s => [s.id, s.name]), F.save, v => { F.save = v; })),
          h('label', null, 'Mode', selectEl([['mates', 'Équipiers : même écurie, on s\'additionne'], ['rivals', 'Rivaux : chacun son écurie, on s\'affronte']], F.mode, v => { F.mode = v; }))) : h('div', { class: 'muted mt' }, 'Crée d\'abord un championnat ou une carrière, puis reviens ici pour la partager.'),
        mine.length ? h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => safe(async () => { await API.post('/mp/duo/host', { saveId: F.save, mode: F.mode, name: (mine.find(s => s.id === F.save) || {}).name }); body.innerHTML = ''; await mpDuo(body); }) }, 'Créer et obtenir le code ▸')) : null));
    return;
  }
  const bp = d.blueprint || {};
  const me = d.me, pl = d.players || {};
  const mine = pl[d.mePid] || me;
  const others = Object.values(pl).filter(x => x.pid !== d.mePid);
  const rows = [mine].concat(others).filter(Boolean);
  const head = h('div', { class: 'panel' }, h('h2', null, d.name), h('div', { class: 'muted' }, (d.mode === 'mates' ? 'Équipiers' : 'Rivaux') + ' · ' + (bp.label || '')),
    d.role === 'host' && d.code ? h('div', { class: 'mt' }, h('div', { class: 'muted small' }, 'Code à donner à ton ami (il doit avoir Tailscale et ton PC doit être allumé) :'),
      h('div', { class: 'row mt' }, h('code', { style: { fontSize: '14px', padding: '8px 12px', background: 'rgba(255,255,255,.08)', borderRadius: '8px', wordBreak: 'break-all' } }, d.code), h('button', { class: 'btn', onclick: () => mpCopy(d.code) }, 'Copier'))) : null,
    d.pending ? h('div', { class: 'muted small mt' }, 'Ton dernier résultat sera envoyé dès que l\'hôte est joignable.') : null,
    h('div', { class: 'mt2', style: { borderTop: '1px solid rgba(255,255,255,.1)', paddingTop: '14px' } },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.ghost, onchange: e => safe(async () => { const n = await API.post('/mp/duo/ghost', { on: e.target.checked }); body.innerHTML = ''; await mpDuoDraw(body, n.duo); toast(e.target.checked ? 'Mode « ami en direct » activé pour les prochaines courses' : 'Mode « ami en direct » désactivé', true); }) }), h('b', null, ' Ami en direct dans ma course (expérimental)')),
      h('div', { class: 'muted small mt' }, 'Pendant tes courses contre les IA, la voiture de ton ami apparaît en piste, recopiée en direct depuis son jeu (et la tienne dans le sien). Lancez la course en même temps, tous les deux. Les contacts entre vous sont simulés de chaque côté, donc approximatifs. Les deux PC doivent être connectés (Tailscale).'),
      d.ghost ? h('div', { class: 'muted small mt' }, d.ghostStatus && d.ghostStatus.running ? (d.ghostStatus.live ? '● Ton ami est vu en direct (' + d.ghostStatus.recv + ' positions reçues)' : '○ Connexion à ton ami en cours… (' + (d.ghostStatus.recv || 0) + ' reçues)') : 'S\'active tout seul au lancement de ta prochaine course.') : null),
    h('div', { class: 'row mt2' }, d.saveId ? h('button', { class: 'btn pri', onclick: () => go('#/partie/' + d.saveId) }, 'Ouvrir ma carrière ▸') : null,
      h('button', { class: 'btn', onclick: () => safe(async () => { const n = await API.post('/mp/duo/sync'); body.innerHTML = ''; await mpDuoDraw(body, n.duo); toast('Mis à jour', true); }) }, 'Actualiser'),
      h('button', { class: 'btn ghost', onclick: () => safe(async () => { if (!confirm('Quitter la carrière à deux ? Ta partie reste intacte.')) return; await API.post('/mp/duo/leave'); body.innerHTML = ''; await mpDuo(body); }) }, 'Quitter')));
  body.append(head);
  if (!d.saveId) {
    const sel = { team: (bp.teams[0] || {}).id };
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Ma carrière'),
      d.mode === 'mates' ? h('div', { class: 'muted' }, 'Tu prends le deuxième baquet de ton ami, dans la même écurie : ' + ((bp.teams || []).find(t => t.id === bp.hostTeam) || {}).name + '.')
        : h('label', { class: 'mt' }, 'Mon écurie', selectEl((bp.teams || []).map(t => [t.id, t.name]), sel.team, v => { sel.team = v; })),
      h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => safe(async () => { const r = await API.post('/mp/duo/create', { team: sel.team }); toast('Carrière créée avec les mêmes réglages', true); go('#/partie/' + r.saveId); }) }, 'Créer ma carrière ▸'),
        (STATE.saves || []).some(s => s.type === bp.type) ? h('button', { class: 'btn', onclick: () => safe(async () => { const sv = STATE.saves.filter(s => s.type === bp.type); const id = prompt('Utiliser une partie existante ? Tape le numéro :\n' + sv.map((s, i) => (i + 1) + ' — ' + s.name).join('\n')); const s = sv[(+id || 0) - 1]; if (!s) return; await API.post('/mp/duo/attach', { saveId: s.id }); body.innerHTML = ''; await mpDuo(body); }) }, 'Utiliser une partie existante') : null)));
  }
  if (rows.length) {
    const total = bp.total || 0;
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Classement entre vous'),
      h('table', { class: 'tb mt' }, h('tr', null, ['#', 'Pilote', 'Écurie', 'Points', 'Rang champ.', 'Victoires', 'Podiums', 'Abandons', 'Manches'].map(x => h('th', null, x))),
        rows.slice().sort((a, b) => (b.points || 0) - (a.points || 0)).map((r, i) => h('tr', { style: r.pid === d.mePid ? { background: 'rgba(225,6,0,.12)' } : {} }, h('td', null, i + 1), h('td', null, h('b', null, r.name || '?'), r.pid === d.mePid ? ' (toi)' : ''), h('td', { style: { color: r.color || '' } }, r.team || ''),
          h('td', null, h('b', null, r.points != null ? r.points : '—')), h('td', null, r.rank || '—'), h('td', null, r.wins != null ? r.wins : ''), h('td', null, r.podiums != null ? r.podiums : ''), h('td', null, r.dnfs != null ? r.dnfs : ''), h('td', { class: 'muted' }, (r.done || 0) + ' / ' + (r.total || total))))),
      d.mode === 'mates' && rows.length > 1 ? h('div', { class: 'mt' }, 'Total de l\'équipe (vous deux) : ', h('b', null, rows.reduce((a, r) => a + (r.points || 0), 0) + ' pts')) : null));
    const gps = (mine && mine.gps) || (others[0] && others[0].gps) || [];
    if (gps.length) {
      const hdr = h('tr', null, [h('th', null, 'Pilote')].concat(gps.map((g, i) => h('th', { title: g, class: 'small' }, i + 1))));
      const lines = rows.map(r => h('tr', null, [h('td', null, h('b', null, r.name || '?'))].concat(gps.map((g, i) => { const v = (r.results || {})[i]; return h('td', { class: v === 'Ab' ? 'muted' : '' }, v == null ? '·' : (v === 'Ab' ? 'Ab' : 'P' + v)); }))));
      body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Manche par manche'), h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb mt' }, hdr, lines)),
        h('div', { class: 'muted small mt' }, 'Chacun roule contre les IA sur sa propre course ; on compare vos places et vos points après chaque Grand Prix.')));
    }
  }
}
