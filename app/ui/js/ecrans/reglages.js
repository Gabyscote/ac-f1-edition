'use strict';
// Reglages du launcher.

// ------------------------------------------------------------------ reglages globaux
function renderSettings() {
  crumbs('Accueil', 'Réglages');
  const st = Object.assign({}, STATE.settings);
  const cfg = Object.assign({}, STATE.config);
  const [week, ia, regles, inge, ambiance] = raceSections(st, { vie: true });
  view(h('h1', null, 'Réglages'), h('div', { class: 'sub' }, 'Valeurs par défaut des nouvelles parties. Chaque catégorie a en plus ses propres règles, dans ', h('a', { href: '#/categories' }, 'Catégories et règles'), '.'),
    sections('reglages', [week, ia, regles,
    [...inge,
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Voix', selectEl([['fr-FR-RemyMultilingualNeural', 'Rémy · homme, très naturel (recommandé)'], ['fr-FR-HenriNeural', 'Henri · homme, posé'], ['fr-FR-DeniseNeural', 'Denise · femme'], ['fr-FR-VivienneMultilingualNeural', 'Vivienne · femme, très naturelle']], st.engineerVoiceName || 'fr-FR-RemyMultilingualNeural', v => { st.engineerVoiceName = v; st.voixChoisie = true; })),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => safe(async () => { const v = st.engineerVoiceName || 'fr-FR-RemyMultilingualNeural'; toast('Un instant…', true); const a = new Audio('/api/voice-sample?voice=' + encodeURIComponent(v) + '&t=' + Date.now()); a.onerror = () => toast('Voix indisponible (Internet ?)'); a.play(); }) }, 'Écouter cette voix'),
        h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/settings', { engineerVoiceName: st.engineerVoiceName || 'fr-FR-RemyMultilingualNeural', voixChoisie: true }); await loadState(); toast('Voix enregistrée : les phrases se régénèrent en arrière-plan (3 min), jeu fermé', true); }) }, 'Utiliser cette voix')),
      h('div', { class: 'muted small' }, 'Les phrases de l\'ingénieur sont refaites automatiquement avec la voix choisie quand Assetto Corsa est fermé.'))],
    ambiance,
    ['Casque', casquePanel()],
    ['Aides et dégâts', assistsPanel(st)],
    ['Jeu', h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Lancement', selectEl([['cm', 'Par Content Manager'], ['direct', 'Direct, sans Content Manager (à l\'essai)']], st.launchMethod, v => { st.launchMethod = v; })),
      h('div', { class: 'muted small' }, 'En direct, Pure et CSP restent actifs. Les préréglages de Content Manager (par voiture, par mode, angle du volant) ne s\'appliquent pas. Si le jeu ne s\'ouvre pas, Content Manager prend le relais.'),
      h('label', { class: 'f' }, 'Accélération du temps', selectEl([[1, 'x1 (réel)'], [2, 'x2'], [4, 'x4'], [8, 'x8']], st.timeMult, v => { st.timeMult = +v; })),
      h('label', { class: 'f' }, 'Piste', selectEl([['auto', 'Auto (verte le vendredi, gommée en course)'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']], st.trackState, v => { st.trackState = v; })),
      h('label', { class: 'f' }, 'Présentation avant la course', seg([[true, 'Oui'], [false, 'Non']], st.presentation !== false, v => { st.presentation = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Commentateur de la présentation', seg([[true, 'Oui'], [false, 'Non']], st.commentateur !== false, v => { st.commentateur = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Voix du commentateur', selectEl([['fr-FR-RemyMultilingualNeural', 'Rémy · homme, français'], ['fr-FR-VivienneMultilingualNeural', 'Vivienne · femme, française'], ['it-IT-GiuseppeMultilingualNeural', 'Giuseppe · homme, léger accent possible'], ['de-DE-FlorianMultilingualNeural', 'Florian · homme, léger accent possible'], ['en-US-AndrewMultilingualNeural', 'Andrew · homme, léger accent possible'], ['en-US-BrianMultilingualNeural', 'Brian · homme, léger accent possible']], st.voixCommentateur || 'fr-FR-RemyMultilingualNeural', v => { st.voixCommentateur = v; })),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { toast('Un instant…', true); const a = new Audio('/api/voice-sample?commentateur=1&voice=' + encodeURIComponent(st.voixCommentateur || 'fr-FR-RemyMultilingualNeural') + '&t=' + Date.now()); a.onerror = () => toast('Voix indisponible (Internet ?)'); a.play().catch(() => {}); } }, 'Écouter le commentateur')),
      h('label', { class: 'f' }, 'Menu avant de prendre la piste', seg([[true, 'Dans la voiture'], [false, 'Celui du jeu']], st.garage !== false, v => { st.garage = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Cinématique quand tu termines la course', seg([[true, 'Oui'], [false, 'Non']], st.cutscene !== false, v => { st.cutscene = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Ta musique en course : titre affiché 5 s et touches (page Touches)', seg([[true, 'Oui'], [false, 'Non']], st.lecteur !== false, v => { st.lecteur = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Retours en arrière par course (touche J)', seg([[0, 'Aucun'], [1, '1'], [3, '3'], [5, '5'], [-1, 'Infini']], +st.retours || 0, v => { st.retours = +v; })),
      h('label', { class: 'f' }, 'Crevaisons et roues arrachées sur un choc', seg([[0, 'Non'], [1, 'Léger'], [2, 'Réaliste'], [3, 'Sévère']], st.degats != null ? +st.degats : 2, v => { st.degats = +v; })),
      h('label', { class: 'f' }, 'Carrosserie qui se déforme (expérimental)', seg([[true, 'Oui'], [false, 'Non']], st.carrosserie !== false, v => { st.carrosserie = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Bouton pour terminer la course, classement final', seg([[true, 'Oui'], [false, 'Non']], st.finLauncher !== false, v => { st.finLauncher = (v === true || v === 'true'); })),
      h('label', { class: 'f' }, 'Distance des courses de formation (%)', h('input', { type: 'number', min: 10, max: 100, value: st.juniorDistancePct || 50, onchange: e => { st.juniorDistancePct = +e.target.value; } })))],
    ['Son & volant',
    h('div', { class: 'form' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.fullscreen !== false, onchange: e => { st.fullscreen = e.target.checked; API.post('/settings', { fullscreen: st.fullscreen }); } }), 'Ouvrir le launcher en plein écran (F11 pour en sortir)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.lite, onchange: e => { st.lite = e.target.checked; applyLite(st.lite); API.post('/settings', { lite: st.lite }); } }), 'Interface légère : sans flou ni animations de fond (plus fluide sur un PC modeste)'),
      h('label', { class: 'f' }, 'Musique du menu', slider(0, 100, st.musicVol != null ? st.musicVol : 35, v => { st.musicVol = v; FX.setVolumes(v / 100, (st.sfxVol != null ? st.sfxVol : 60) / 100); }, v => v ? v + ' %' : 'coupée')),
      h('label', { class: 'f' }, 'Sons de l\'interface', slider(0, 100, st.sfxVol != null ? st.sfxVol : 60, v => { st.sfxVol = v; FX.setVolumes((st.musicVol != null ? st.musicVol : 35) / 100, v / 100); FX.play('move'); }, v => v ? v + ' %' : 'coupés'))),
    h('div', { class: 'muted small mt' }, 'La musique n\'est pas fournie : mets tes propres MP3 dans app\\ui\\music (main_menu.mp3, career.mp3, grand_prix.mp3…). Elle se coupe toute seule dès que le jeu passe devant.'),
    padPanel(st)],
    ['Dossiers',
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Dossier Assetto Corsa', h('input', { type: 'text', value: cfg.acRoot, oninput: e => { cfg.acRoot = e.target.value; } })),
      h('label', { class: 'f' }, 'Documents\\Assetto Corsa', h('input', { type: 'text', value: cfg.docsAc, oninput: e => { cfg.docsAc = e.target.value; } })),
      h('label', { class: 'f' }, 'Content Manager.exe (vide = auto)', h('input', { type: 'text', value: cfg.cmExe || '', oninput: e => { cfg.cmExe = e.target.value; } }))),
    h('div', { class: 'row mt' }, h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/config', cfg); await loadState(); toast('Dossiers enregistrés, contenu ré-analysé', true); }) }, 'Enregistrer les dossiers'),
      h('button', { class: 'btn', onclick: () => safe(async () => { $('#stLeft').textContent = 'Analyse…'; await API.post('/rescan'); await loadState(); toast('Contenu ré-analysé', true); }) }, 'Ré-analyser les voitures et circuits'),
      h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer toutes les livrées générées (zz_f1e_…) ? Elles seront recréées au besoin.')) safe(async () => { const r = await API.post('/liveries/clean'); toast(r.removed + ' livrées supprimées', true); }); } }, 'Nettoyer les livrées générées'))],
    ['Fonds d\'écran', ...fondsSettings()]], true),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/settings', st); await loadState(); toast('Réglages enregistrés', true); }) }, 'Enregistrer')));
}
