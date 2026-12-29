'use strict';
// Formulaires de course : reglages, circuit, trace, aides au pilotage, volant.

// ------------------------------------------------------------------ reglages de course
function seg(options, value, onChange) {
  const w = h('div', { class: 'seg' });
  for (const [v, label] of options) {
    const b = h('button', { class: String(v) === String(value) ? 'on' : '' }, label);
    b.addEventListener('click', () => { onChange(v); [...w.children].forEach(x => x.classList.toggle('on', x === b)); });
    w.append(b);
  }
  return w;
}
function selectEl(options, value, onChange) {
  const s = h('select', { onchange: e => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
  return s;
}
// Choix du trace d'une manche : versions installees du meme circuit (annees, ancien trace) ou n'importe quel autre circuit
async function trackChoice(s, i) {
  const r = s.season.calendar[i];
  const d = await API.get('/save/' + s.id + '/round/' + i + '/tracks');
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const keep = h('input', { type: 'checkbox', checked: !!(d.pref && d.pref.track) });
  const km = m => m ? (Math.round(m / 10) / 100).toFixed(3).replace('.', ',') + ' km' : '';
  const pick = (t) => safe(async () => {
    await API.post('/save/' + s.id + '/round/' + i, { track: t.track, layout: t.layout || '', remember: keep.checked });
    ov.remove(); FX.play('ok'); renderHub(s.id);
  });
  const card = v => {
    const cur = v.track === d.current.track && (v.layout || '') === (d.current.layout || '');
    const dis = v.small;
    return h('div', { class: 'lv trk' + (cur ? ' on' : '') + (dis ? ' dis' : ''), title: dis ? 'Pas assez de stands pour toute la grille' : '', onclick: () => { if (!dis && !cur) pick(v); } },
      h('div', { class: 'lv-img trk-img', style: { backgroundImage: 'url("/img/track/' + encodeURIComponent(v.track) + '/' + encodeURIComponent(v.layout || '-') + '/outline.png")' } }),
      h('div', { class: 'lv-t' }, h('b', null, v.name), cur ? h('span', { class: 'badge ok', style: { marginLeft: '6px' } }, 'actuel') : null),
      h('div', { class: 'muted small' }, [v.year ? 'version ' + v.year : '', km(v.length), v.pitboxes ? v.pitboxes + ' stands' : '', v.drs === false ? 'sans zones DRS' : ''].filter(Boolean).join(' · ')),
      dis ? h('div', { class: 'small red' }, 'Trop peu de stands (' + v.pitboxes + ' pour ' + d.gridSize + ' voitures)') : null,
      v.issue ? h('div', { class: 'small red' }, '⚠ ' + v.issue) : null);
  };
  const main = d.variants.filter(v => v.config === 'main'), other = d.variants.filter(v => v.config !== 'main');
  ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Tracé — ' + r.gp), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
    h('div', { class: 'muted small' }, 'Actuel : ' + (r.trackName || r.track || 'aucun') + '. Choisis une autre version installée de ce circuit, ou un autre circuit.'),
    h('label', { class: 'row small mt' }, keep, ' Garder ce choix pour ce Grand Prix dans les prochaines saisons'),
    main.length ? [h('h3', { class: 'mt' }, 'Versions de ce circuit'), h('div', { class: 'lv-grid trk-grid mt' }, main.map(card))] : h('div', { class: 'muted mt' }, 'Aucune autre version installée de ce circuit.'),
    other.length ? [h('h3', { class: 'mt2' }, 'Autres configurations du site'), h('div', { class: 'lv-grid trk-grid mt' }, other.map(card))] : null,
    h('div', { class: 'row mt2' }, h('button', { class: 'btn', onclick: () => safe(async () => { const all = await API.get('/tracks'); trackModal(all.tracks.filter(t => !t.pitboxes || t.pitboxes >= d.gridSize), t => pick(t), 'Autre circuit pour ' + r.gp); }) }, 'Autre circuit… ▸'))));
  document.body.append(ov);
}
function slider(min, max, value, onChange, fmt) {
  const out = h('b', { style: { minWidth: '44px', display: 'inline-block' } }, fmt ? fmt(value) : value);
  const r = h('input', { type: 'range', min, max, value, oninput: e => { out.textContent = fmt ? fmt(+e.target.value) : e.target.value; onChange(+e.target.value); } });
  return h('div', { class: 'row' }, r, out);
}
function diffLabel(v) { return v + (v >= 105 ? ' · Légende' : v >= 95 ? ' · Expert' : v >= 85 ? ' · Pro' : v >= 70 ? ' · Amateur' : ' · Débutant'); }

// durees de Q1, Q2 et Q3 : trois champs cote a cote, avec le total
function phasesField(o, keys, onchange) {
  const total = h('span', { class: 'muted small' });
  const draw = () => { total.textContent = 'Total ' + keys.reduce((n, k) => n + (+o[k] || 0), 0) + ' min'; };
  keys.forEach((k, i) => { if (!(+o[k] > 0)) o[k] = [5, 4, 3][i]; });
  draw();
  return h('div', { class: 'phases' }, keys.map((k, i) => h('span', { class: 'phase' }, 'Q' + (i + 1), h('input', { type: 'number', min: 2, max: 60, value: o[k], onchange: e => { o[k] = Math.min(60, Math.max(2, +e.target.value || 2)); e.target.value = o[k]; draw(); if (onchange) onchange(); } }))), total);
}
// format des qualifications : une seule seance, Q1 Q2 Q3 officielles, ou durees au choix
function qualiFields(st, f1) {
  const box = h('label', { class: 'f' });
  const min = t => box.replaceChildren(t, h('input', { type: 'number', min: 5, max: 60, value: st.qualiMin, onchange: e => { st.qualiMin = +e.target.value; } }));
  if (!f1) { min('Durée qualifs (min)'); return box; }
  const draw = () => {
    const v = st.qualiFormat || 'single';
    if (v === 'custom') box.replaceChildren('Durée de chaque phase (min)', phasesField(st, ['q1Min', 'q2Min', 'q3Min']));
    else min(v === 'q3' ? 'Durée qualifs hors F1 (min)' : 'Durée qualifs (min)');
  };
  draw();
  return [h('label', { class: 'f' }, 'Format des qualifications (F1 depuis 2006)', selectEl(QUALI_FORMATS, st.qualiFormat || 'single', v => { st.qualiFormat = v; draw(); })), box];
}
// tous les reglages d'une course, ranges par sujet : a donner a sections()
// opts : noWeather (la meteo est choisie ailleurs), redraw (propose un defi, qui change d'autres reglages), vie (carriere et Mon Ecurie : interviews, permis...)
function raceSections(st, opts) {
  opts = opts || {};
  const checks = (...l) => h('div', { class: 'fchecks' }, l);
  const box = (k, label, coupe) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: coupe ? !!st[k] : st[k] !== false, onchange: e => { st[k] = e.target.checked; } }), label); // coupe : arrete par defaut
  return [
    ['Week-end', h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Format du week-end', selectEl(FORMATS.map(f => [f[0], f[1]]), st.format, v => { st.format = v; })),
      h('label', { class: 'f' }, 'Position de départ (sans qualifications)', selectEl([['', 'Selon la qualification simulée']].concat(Array.from({ length: 20 }, (_, i) => [i + 1, 'P' + (i + 1)])).concat([[99, 'Dernier']]), st.startPos || '', v => { st.startPos = v ? +v : null; })),
      opts.redraw ? h('label', { class: 'f' }, 'Défi', selectEl([['', 'Aucun'], ['comeback', 'Remontada : partir dernier, finir dans les 10 premiers'], ['hold', 'Tenir le podium : partir P3, finir sur le podium'], ['rain', 'Sous la pluie : finir la course sous la pluie']], st.challenge || '', v => {
        st.challenge = v || null;
        if (v === 'comeback') { st.format = 'race'; st.startPos = 99; }
        else if (v === 'hold') { st.format = 'race'; st.startPos = 3; }
        else if (v === 'rain') { st.format = 'race'; st.weather = 'rain'; st.startPos = null; }
        opts.redraw();
      })) : null,
      h('label', { class: 'f' }, 'Distance de course (Grand Prix)', seg(DIST, st.distancePct, v => { st.distancePct = +v; })),
      h('label', { class: 'f' }, 'Durée essais (min)', h('input', { type: 'number', min: 5, max: 120, value: st.practiceMin, onchange: e => { st.practiceMin = +e.target.value; } })),
      qualiFields(st, !opts.level || opts.level === 'F1'),
      opts.noWeather ? null : h('label', { class: 'f' }, 'Météo', selectEl(WEATHER, st.weather, v => { st.weather = v; })),
      opts.noWeather ? null : h('label', { class: 'f' }, 'Météo qui change en course', selectEl([['auto', 'Réaliste (selon le circuit)'], ['often', 'Souvent'], ['off', 'Jamais']], st.weatherChange || 'auto', v => { st.weatherChange = v; })),
      checks(
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.sprints !== false, onchange: e => { st.sprints = e.target.checked; } }), 'Week-ends sprint (F1, saisons 2021+)'),
        opts.level && !['F2', 'F3', 'f2', 'f3'].includes(opts.level) ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.deuxCourses, onchange: e => { st.deuxCourses = e.target.checked; } }), 'F2 et F3 : deux courses par week-end (une longue, puis une courte où les premiers partent en ordre inverse)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.specialLiveries !== false, onchange: e => { st.specialLiveries = e.target.checked; } }), 'Livrées spéciales des Grands Prix'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.repaintNumbers !== false, onchange: e => { st.repaintNumbers = e.target.checked; } }), 'Repeindre mon numéro sur la livrée du pilote remplacé')))],
    ['Adversaires', h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Niveau des IA (0-110)', slider(0, 110, st.difficulty, v => { st.difficulty = v; }, diffLabel)),
      h('label', { class: 'f' }, 'Agressivité des IA', slider(0, 100, st.aggression, v => { st.aggression = v; })),
      h('label', { class: 'f' }, 'Écart entre écuries (niveaux IA)', slider(0, 15, st.spread, v => { st.spread = v; }, v => v + (v <= 2 ? ' · serré' : v >= 9 ? ' · réaliste+' : ''))),
      h('label', { class: 'f' }, 'Anti-glisse des IA', seg([[0, 'Désactivé'], [1, 'Normal'], [2, 'Fort']], st.aiAssist != null ? st.aiAssist : 1, v => { st.aiAssist = +v; })),
      h('label', { class: 'f' }, 'Écarts de performance entre écuries', selectEl([['auto', 'Auto (packs mono-voiture)'], ['always', 'Toujours'], ['off', 'Jamais']], st.perfMode || 'auto', v => { st.perfMode = v; })),
      h('label', { class: 'f' }, 'Intensité des écarts', slider(0, 200, Math.round((st.perfScale != null ? st.perfScale : 1) * 100), v => { st.perfScale = v / 100; }, v => v + ' %' + (v === 100 ? ' · réaliste' : ''))),
      checks(
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.adaptive !== false, onchange: e => { st.adaptive = e.target.checked; } }), 'Niveau des IA adaptatif (s\'ajuste à ton rythme après chaque course)')),
      h('div', { class: 'muted small' }, 'Écarts de performance : sur les saisons où toutes les écuries ont la même voiture (RSS, VRC, Formula Ultra…), le launcher ajoute du lest et une bride moteur selon la hiérarchie réelle de l\'année. Anti-glisse : les IA retrouvent du grip quand elles commencent à glisser et restent calmes au premier tour et aux relances.'))],
    ['Règles', h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Faux départ', selectEl([[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']], st.jumpStart != null ? st.jumpStart : 2, v => { st.jumpStart = +v; })),
      h('label', { class: 'f' }, 'DRS autorisé à partir du', selectEl([['auto', 'Auto : selon l\'année'], [2, 'Tour 2'], [3, 'Tour 3'], [1, 'Tour 1'], ['off', 'Pas de DRS']], st.drsLap == null ? 'auto' : st.drsLap, v => { st.drsLap = v === 'auto' || v === 'off' ? v : +v; })),
      h('label', { class: 'f' }, 'Voiture de sécurité virtuelle (VSC)', seg([['auto', 'Auto (2015+)'], ['on', 'Oui'], ['off', 'Jamais']], st.vsc || 'auto', v => { st.vsc = v; })),
      checks(
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.penalties !== false, onchange: e => { st.penalties = e.target.checked; } }), 'Pénalités : sorties de piste (3 tolérées, puis +10 s), contacts (+5 / +10 s, toi et les IA), et la règle des pneus ci-dessous si elle est active'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.tyreRule !== false, onchange: e => { st.tyreRule = e.target.checked; } }), 'Deux types de pneus secs obligatoires en course (sinon +30 s)'),
        opts.level && opts.level.toLowerCase() !== 'f1' ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.gommesGP !== false, onchange: e => { st.gommesGP = e.target.checked; } }), 'F1 : seulement les pneus autorisés au Grand Prix, selon le circuit et l\'année (toi et les IA)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.parcFerme !== false, onchange: e => { st.parcFerme = e.target.checked; } }), 'Parc fermé : réglages bloqués entre les qualifications et la course (sauf si la météo change)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.components !== false, onchange: e => { st.components = e.target.checked; } }), 'Moteurs et boîtes de vitesses limités par saison (règles de l\'époque) : usure, puis pénalité de grille au-delà du quota (toi et les IA)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.applyNuzzi !== false, onchange: e => { st.applyNuzzi = e.target.checked; } }), 'Appliquer le DRS et la VSC dans les apps Nuzzi')))],
    ['Ingénieur', h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Radio de l\'ingénieur', selectEl([['all', 'Tout'], ['important', 'Important seulement (piste, météo, pneus, essence, pénalités)'], ['off', 'Coupée (réponses et essais seulement)']], st.engineerRadio || 'important', v => { st.engineerRadio = v; })),
      h('label', { class: 'f' }, 'Voix de l\'ingénieur (Bono)', seg([[true, 'Activée'], [false, 'Muette']], st.engineerVoice !== false, v => { st.engineerVoice = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Cerveau de l\'ingénieur', selectEl([['auto', 'IA conversationnelle (Internet, sinon Ollama local)'], ['local', 'IA locale seulement (Ollama)'], ['off', 'Réponses simples (sans IA)']], st.engineerAi || 'auto', v => { st.engineerAi = v; })),
      h('label', { class: 'f' }, 'Volume de la voix', slider(0, 100, st.engineerVolume != null ? st.engineerVolume : 80, v => { st.engineerVolume = v; }, v => v + ' %')),
      checks(
        h('label', { class: 'check', title: 'Pendant les essais libres, l\'ingénieur te donne des missions (tours de référence, validation, relais), mesure la voiture et règle ailerons, équilibre, freins, pressions et carrossage. Le meilleur réglage est enregistré sous « F1E Ingenieur » et rechargé la prochaine fois sur ce circuit.' }, h('input', { type: 'checkbox', checked: st.engineerSetup !== false, onchange: e => { st.engineerSetup = e.target.checked; } }), 'Ingénieur aux essais libres : missions et réglages automatiques de la voiture')))],
    ['Ambiance', h('div', { class: 'form' },
      checks(...(opts.vie ? [box('interviews', 'Interviews après la course : tes réponses changent la confiance de l\'écurie, du coéquipier et du rival'),
        box('journal', 'Une du journal après chaque course'),
        box('permis', 'Points de permis : à 12 points sur un an, tu manques la course suivante (il faut les pénalités)'),
        box('rancune', 'Pilotes rancuniers : celui que tu touches s\'en souvient aux courses suivantes (il faut les pénalités)')] : []),
        box('avantCourse', 'Écran d\'avant-course : ta voiture, le circuit, la grille et l\'enjeu'),
        box('pepins', 'Problèmes à gérer en course : DRS bloqué, moteur chaud, boîte fragile'),
        box('standsVivants', 'Arrêts aux stands vivants : écrou coincé ou arrêt parfait, selon tes mécaniciens'),
        box('formation', 'Tour de formation avant le départ : tu pars d\'où tu t\'es garé, avec tes pneus chauds', true)))],
  ];
}

// ------------------------------------------------------------------ realisme & aides (cfg\assists.ini, applique avant chaque course)
function assistsPanel(st) {
  const box = h('div', { class: 'panel' }, h('div', { class: 'muted' }, 'Chargement…'));
  API.get('/assists').then(r => {
    const A = st.assists = Object.assign({ DAMAGE: 0, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 1, TRACTION_CONTROL: 1, STABILITY_CONTROL: 0,
      AUTO_CLUTCH: 0, AUTO_SHIFTER: 0, AUTO_BLIP: 0, AUTO_BRAKE: 0, IDEAL_LINE: 0 }, r.current || {}, r.saved || {}, st.assists || {});
    const PRESETS = {
      'Réaliste F1': { DAMAGE: 100, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 1, TRACTION_CONTROL: 1, STABILITY_CONTROL: 0, AUTO_CLUTCH: 1, AUTO_SHIFTER: 0, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 0 },
      'Intermédiaire': { DAMAGE: 50, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 2, TRACTION_CONTROL: 2, STABILITY_CONTROL: 20, AUTO_CLUTCH: 1, AUTO_SHIFTER: 0, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 0 },
      'Accessible': { DAMAGE: 0, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 2, TRACTION_CONTROL: 2, STABILITY_CONTROL: 50, AUTO_CLUTCH: 1, AUTO_SHIFTER: 1, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 1 },
    };
    const onoff = [[0, 'Off'], [1, 'D\'origine'], [2, 'On']];
    const chk = (k, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!A[k], onchange: e => { A[k] = e.target.checked ? 1 : 0; } }), label);
    function draw() {
      box.innerHTML = '';
      box.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Préréglages :'), Object.keys(PRESETS).map(n => h('button', { class: 'btn sm', onclick: () => { Object.assign(A, PRESETS[n]); draw(); toast('Préréglage « ' + n + ' » : clique sur Enregistrer', true); } }, n))),
        h('div', { class: 'form mt' },
          h('label', { class: 'f' }, 'Dégâts mécaniques', slider(0, 100, A.DAMAGE, v => { A.DAMAGE = v; }, v => v === 0 ? 'désactivés' : v + ' %' + (v === 100 ? ' · réalistes' : ''))),
          h('label', { class: 'f' }, 'Usure des pneus', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.TYRE_WEAR, v => { A.TYRE_WEAR = +v; })),
          h('label', { class: 'f' }, 'Consommation d\'essence', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.FUEL_RATE, v => { A.FUEL_RATE = +v; })),
          h('label', { class: 'f' }, 'Aspiration', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.SLIPSTREAM, v => { A.SLIPSTREAM = +v; })),
          h('label', { class: 'f' }, 'ABS', seg(onoff, A.ABS, v => { A.ABS = +v; })),
          h('label', { class: 'f' }, 'Antipatinage', seg(onoff, A.TRACTION_CONTROL, v => { A.TRACTION_CONTROL = +v; })),
          h('label', { class: 'f' }, 'Contrôle de stabilité', slider(0, 100, A.STABILITY_CONTROL, v => { A.STABILITY_CONTROL = v; }, v => v ? v + ' %' : 'off'))),
        h('div', { class: 'col mt', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '10px 20px' } },
          chk('VISUALDAMAGE', 'Dégâts visuels (carrosserie abîmée)'), chk('TYRE_BLANKETS', 'Couvertures chauffantes (pneus chauds au départ du stand)'),
          chk('AUTO_CLUTCH', 'Embrayage automatique'), chk('AUTO_SHIFTER', 'Boîte de vitesses automatique'), chk('AUTO_BLIP', 'Coup de gaz automatique au rétrogradage'),
          chk('AUTO_BRAKE', 'Freinage automatique'), chk('IDEAL_LINE', 'Trajectoire idéale')),
        h('div', { class: 'muted small mt' }, '« D\'origine » = comme la vraie voiture : pas d\'ABS ni d\'antipatinage sur une F1 moderne. Appliqué à chaque course lancée par le launcher (ton fichier d\'origine est sauvegardé en assists.ini.bak_f1e).'));
    }
    draw();
  }).catch(() => { box.innerHTML = ''; box.append(h('div', { class: 'muted' }, 'Réglages du jeu illisibles.')); });
  return box;
}

// ------------------------------------------------------------------ volant / manette
function padPanel(st) {
  const box = h('div', { class: 'panel mt' });
  function draw() {
    box.innerHTML = '';
    const maps = st.pad || {};
    const pads = PAD.pads();
    box.append(h('h3', null, 'Piloter les menus au volant'),
      h('div', { class: 'muted small mt' }, 'Une manette Xbox fonctionne directement (croix, A = valider, B = retour, LB/RB = onglets). Pour ton volant (T300 + SF1000), appuie sur « Configurer » puis sur les boutons demandés : par exemple la croix pour les directions, un bouton pour valider, un autre pour revenir. Au clavier : flèches, Entrée, Retour arrière.'),
      h('div', { class: 'col mt' }, pads.length ? pads.map(gp => h('div', { class: 'row' }, h('span', { class: 'badge ' + (maps[gp.id] || gp.mapping === 'standard' ? 'ok' : 'warn') }, maps[gp.id] ? 'configuré' : gp.mapping === 'standard' ? 'manette standard' : 'à configurer'), h('span', { class: 'small' }, gp.id.replace(/\s*\(.*$/, '')),
        maps[gp.id] ? h('button', { class: 'btn sm', onclick: () => { delete maps[gp.id]; st.pad = maps; save(); } }, 'Effacer') : null)) : h('div', { class: 'muted small' }, 'Aucun volant ni manette vu pour l\'instant : appuie sur un bouton du volant, il apparaîtra ici.')),
      h('div', { class: 'row mt' }, h('button', { class: 'btn pri', onclick: start }, 'Configurer le volant / la manette'), h('button', { class: 'btn sm', onclick: draw }, 'Actualiser')));
  }
  function save() { safe(async () => { await API.post('/settings', Object.assign({}, STATE.settings, { pad: st.pad })); await loadState(); draw(); }); }
  function start() {
    const ov = h('div', { class: 'overlay' });
    const m = h('div', { class: 'modal', style: { width: 'min(620px, 94vw)', textAlign: 'center' } });
    ov.append(m); document.body.append(ov);
    const close = () => { PAD.cancel(); ov.remove(); };
    PAD.learn(r => {
      m.innerHTML = '';
      if (r.error) { m.append(h('h2', null, 'Volant / manette'), h('div', { class: 'muted mt' }, r.error), h('button', { class: 'btn mt', onclick: close }, 'Fermer')); return; }
      if (r.done) {
        st.pad = Object.assign({}, st.pad || {}, r.pad ? { [r.pad]: r.map } : {});
        ov.remove(); toast('Volant configuré : tu peux naviguer dans les menus avec', true); save(); return;
      }
      m.append(h('div', { class: 'muted' }, 'Étape ' + (r.step + 1) + ' / ' + PAD.ACTIONS.length), h('h2', { class: 'mt' }, 'Appuie sur : ', h('span', { class: 'red' }, r.label)),
        h('div', { class: 'muted small mt' }, 'Ne touche pas au volant ni aux pédales pendant la configuration.'),
        h('div', { class: 'row mt2', style: { justifyContent: 'center' } }, r.step >= 6 ? h('button', { class: 'btn', onclick: () => PAD.skip() }, 'Passer') : null, h('button', { class: 'btn ghost', onclick: close }, 'Annuler')));
    });
  }
  draw();
  return box;
}
