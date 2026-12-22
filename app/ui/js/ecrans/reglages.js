'use strict';
// Reglages du launcher.

// ------------------------------------------------------------------ reglages globaux
function renderSettings() {
  crumbs('Accueil', 'Réglages');
  const st = Object.assign({}, STATE.settings);
  const cfg = Object.assign({}, STATE.config);
  view(h('h1', null, 'Réglages'), h('div', { class: 'sub' }, 'Valeurs par défaut des nouvelles parties.'),
    h('h2', { class: 'mt2 mb' }, 'Course & IA'), h('div', { class: 'muted small mb' }, 'Réglages de base. Chaque catégorie a en plus ses propres règles de course (format, DRS, pneus, pénalités…) : ', h('a', { href: '#/categories' }, 'Menu › Catégories'), '.'), raceSettingsForm(st),
    h('h2', { class: 'mt2 mb' }, 'Voix de l\'ingénieur'),
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Voix', selectEl([['fr-FR-HenriNeural', 'Henri · homme, posé (recommandé)'], ['fr-FR-RemyMultilingualNeural', 'Rémy · homme, très naturel'], ['fr-FR-DeniseNeural', 'Denise · femme'], ['fr-FR-VivienneMultilingualNeural', 'Vivienne · femme, très naturelle']], st.engineerVoiceName || 'fr-FR-HenriNeural', v => { st.engineerVoiceName = v; })),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => safe(async () => { const v = st.engineerVoiceName || 'fr-FR-HenriNeural'; toast('Un instant…', true); const a = new Audio('/api/voice-sample?voice=' + encodeURIComponent(v) + '&t=' + Date.now()); a.onerror = () => toast('Voix indisponible (Internet ?)'); a.play(); }) }, 'Écouter cette voix'),
        h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/settings', { engineerVoiceName: st.engineerVoiceName || 'fr-FR-HenriNeural' }); await loadState(); toast('Voix enregistrée : les phrases se régénèrent en arrière-plan (3 min), jeu fermé', true); }) }, 'Utiliser cette voix')),
      h('div', { class: 'muted small' }, 'Les phrases de l\'ingénieur sont refaites automatiquement avec la voix choisie quand Assetto Corsa est fermé.')),
    h('h2', { class: 'mt2 mb' }, 'Réalisme & aides au pilotage'), assistsPanel(st),
    h('div', { class: 'form mt' },
      h('label', { class: 'f' }, 'Lancement', selectEl([['cm', 'Via Content Manager (recommandé : Pure, CSP, assistances)'], ['direct', 'Direct acs.exe (secours)']], st.launchMethod, v => { st.launchMethod = v; })),
      h('label', { class: 'f' }, 'Accélération du temps', selectEl([[1, 'x1 (réel)'], [2, 'x2'], [4, 'x4'], [8, 'x8']], st.timeMult, v => { st.timeMult = +v; })),
      h('label', { class: 'f' }, 'Piste', selectEl([['auto', 'Auto (verte le vendredi, gommée en course)'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']], st.trackState, v => { st.trackState = v; })),
      h('label', { class: 'f' }, 'Distance des courses de formation (%)', h('input', { type: 'number', min: 10, max: 100, value: st.juniorDistancePct || 50, onchange: e => { st.juniorDistancePct = +e.target.value; } }))),
    h('button', { class: 'btn pri mt', onclick: () => safe(async () => { await API.post('/settings', st); await loadState(); toast('Réglages enregistrés', true); }) }, 'Enregistrer'),
    h('h2', { class: 'mt2 mb' }, 'Son & volant'),
    h('div', { class: 'form' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.fullscreen !== false, onchange: e => { st.fullscreen = e.target.checked; API.post('/settings', { fullscreen: st.fullscreen }); } }), 'Ouvrir le launcher en plein écran (F11 pour en sortir)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.lite, onchange: e => { st.lite = e.target.checked; applyLite(st.lite); API.post('/settings', { lite: st.lite }); } }), 'Interface légère : sans flou ni animations de fond (plus fluide sur un PC modeste)'),
      h('label', { class: 'f' }, 'Musique du menu', slider(0, 100, st.musicVol != null ? st.musicVol : 35, v => { st.musicVol = v; FX.setVolumes(v / 100, (st.sfxVol != null ? st.sfxVol : 60) / 100); }, v => v ? v + ' %' : 'coupée')),
      h('label', { class: 'f' }, 'Sons de l\'interface', slider(0, 100, st.sfxVol != null ? st.sfxVol : 60, v => { st.sfxVol = v; FX.setVolumes((st.musicVol != null ? st.musicVol : 35) / 100, v / 100); FX.play('move'); }, v => v ? v + ' %' : 'coupés'))),
    h('div', { class: 'muted small mt' }, 'Bande originale de F1 2021 (un morceau par écran) ; elle se coupe toute seule dès que le jeu passe devant.'),
    padPanel(st),
    h('h2', { class: 'mt2 mb' }, 'Dossiers'),
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Dossier Assetto Corsa', h('input', { type: 'text', value: cfg.acRoot, oninput: e => { cfg.acRoot = e.target.value; } })),
      h('label', { class: 'f' }, 'Documents\\Assetto Corsa', h('input', { type: 'text', value: cfg.docsAc, oninput: e => { cfg.docsAc = e.target.value; } })),
      h('label', { class: 'f' }, 'Content Manager.exe (vide = auto)', h('input', { type: 'text', value: cfg.cmExe || '', oninput: e => { cfg.cmExe = e.target.value; } }))),
    h('div', { class: 'row mt' }, h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/config', cfg); await loadState(); toast('Dossiers enregistrés, contenu ré-analysé', true); }) }, 'Enregistrer les dossiers'),
      h('button', { class: 'btn', onclick: () => safe(async () => { $('#stLeft').textContent = 'Analyse…'; await API.post('/rescan'); await loadState(); toast('Contenu ré-analysé', true); }) }, 'Ré-analyser les voitures et circuits'),
      h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer toutes les livrées générées (zz_f1e_…) ? Elles seront recréées au besoin.')) safe(async () => { const r = await API.post('/liveries/clean'); toast(r.removed + ' livrées supprimées', true); }); } }, 'Nettoyer les livrées générées')),
    ...fondsSettings());
  tabify($('#view'), { key: 'reglages', keep: ['Enregistrer'] });
}
