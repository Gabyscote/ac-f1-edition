'use strict';
// Accueil : l'ecran principal de chaque categorie.

function renderHome() {
  crumbs('Menu principal');
  renderCatHome(homeCat());
  setTimeout(() => { if ((location.hash || '#/') === '#/') firstRunCheck(); }, 900);
}

// ------------------------------------------------------------------ ecran principal d'une categorie
async function renderCatHome(id) {
  drawCats(id);
  const list = await catList();
  if ((location.hash || '#/') !== '#/') return;
  if (!tabCats().some(c => c.id === id)) id = tabCats()[0].id;
  const c = catById(id);
  // nouvelles voitures reconnues pour une categorie jamais choisie : on demande s'il faut l'afficher (une fois par lancement)
  if (list.some(x => x.ask) && !ASKED_CATS) { ASKED_CATS = true; setTimeout(() => safe(askCatsModal), 400); }
  drawCats(id);
  catTheme(c.color);
  const off = c.available === false, own = (c.modes || []).filter(k => !HOME_COMMON.includes(k));
  const bg = h('div', { class: 'hbg' + (off ? ' empty' : '') }, h('div', { class: 'slides' }), h('div', { class: 'mark' }, c.short === 'Classiques' ? 'F1' : c.short), h('div', { class: 'shade' }));
  const cont = h('div', { class: 'contslot' }, h('div', { class: 'contcard ghost' }, h('div', null, h('div', { class: 'k' }, 'CHARGEMENT…'), h('div', { class: 't' }, ' '))));
  const pad = h('aside', { class: 'paddock' });
  bgStage(bg);
  view(h('div', { class: 'chome' + (off ? ' off' : '') },
    h('section', { class: 'cleft' },
      h('div', { class: 'eyebrow' }, eyebrow(c)),
      h('h1', { class: 'ctitle' }, c.name),
      h('p', { class: 'lead' }, c.tagline || ''),
      cont),
    pad,
    h('section', { class: 'hbot' },
      h('div', { class: 'modes', style: { '--n': own.length - (own.includes('career') ? 1 : 0), '--first': own.includes('career') ? '1.5fr' : '' } }, own.map((k, i) => modeTile(c, k, i)), persoTile(own.length)),
      h('nav', { class: 'hlinks' }, HOME_LINKS.map(([ic, t, href]) => h('button', { onclick: () => { FX.play('select'); go(href); } }, icon(ic, 19), h('span', null, t))),
        h('button', { class: 'all', onclick: openMenu }, icon('menu', 19), h('span', null, 'Tout le menu'))))));
  setCatBg(c.id);
  hintsUi();
  if (off) { cont.replaceChildren(missingCard(c)); pad.replaceChildren(libraryCard(c)); return; }
  safe(async () => {
    const p = await API.get('/v2/paddock?cat=' + id);
    if ((location.hash || '#/') !== '#/' || homeCat() !== id) return;
    cont.replaceChildren(continueCard(c, p));
    pad.replaceChildren(...paddockCards(c, p));
    fitPaddock();
    // fond : le trace de la prochaine course
    const n = p && p.save && p.next;
    {
      BG_HOME[id] = n && n.track ? { mode: 'circuit', outline: outlineUrl(n.track, n.layout), label: 'Prochaine course · ' + (n.trackName || n.name || '') } : { mode: 'studio' };
      setCatBg(id, BG_HOME[id]);
    }
  });
}
function eyebrow(c) {
  const st = c.stats || {};
  if (c.available === false) return 'CONTENU À INSTALLER';
  if (c.id === 'f1') return (st.years && st.years.length ? 'SAISONS ' + Math.min(...st.years) + (st.years.length > 1 ? '–' + Math.max(...st.years) : '') : 'FORMULE 1') + ' · ' + (st.seasons || 0) + ' SAISON' + (st.seasons > 1 ? 'S' : '') + ' INSTALLÉE' + (st.seasons > 1 ? 'S' : '');
  if (c.engine === 'legacy') { const cars = st.cars || []; const d = cars.reduce((a, x) => a + (x.drivers || 0), 0); return cars.length + ' VOITURE' + (cars.length > 1 ? 'S' : '') + ' · ' + d + ' PILOTES'; }
  if (c.engine === 'endurance') return (st.classes || []).filter(k => k.cars).map(k => k.label.toUpperCase() + ' ' + k.cars).join(' · ');
  if (c.engine === 'gt') return (st.cars || 0) + ' GT3 INSTALLÉE' + (st.cars > 1 ? 'S' : '') + ' · SPRINTS ET 24 H DE SPA';
  return '';
}

// fond plein ecran de l'ecran principal (derriere la barre du haut aussi)
function bgStage(el) {
  let st = $('#bgstage');
  if (!st) { st = h('div', { id: 'bgstage' }); $('#app').prepend(st); }
  st.replaceChildren(...(el ? [el] : []));
}

// carte blanche « Continuer » (ou « Commencer » quand il n'y a pas encore de partie)
function continueCard(c, p) {
  const s = p && p.save;
  if (!s) {
    const first = (c.modes || [])[0] || 'quick';
    const M = MODES[first];
    return h('div', { class: 'contcard', onclick: () => { FX.play('select'); go(M.href(c)); } },
      h('div', null, h('div', { class: 'k' }, 'NOUVELLE PARTIE'), h('div', { class: 't' }, M.t(c)), h('div', { class: 's' }, M.d(c))),
      h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'COMMENCER'));
  }
  const n = p.next;
  const kind = s.engine === 'legacy' ? ({ career: 'CARRIÈRE', championship: 'CHAMPIONNAT', myteam: 'MON ÉCURIE', quick: 'COURSE RAPIDE' }[s.type] || 'PARTIE') : ({ quick: 'COURSE', career: 'CARRIÈRE' }[s.type] || 'CHAMPIONNAT');
  const line = [s.team ? (s.engine === 'legacy' ? c.short + ' avec ' + s.team : s.team) + (p.me && s.type !== 'quick' ? ' (P' + p.me.pos + ')' : '') : s.summary]
    .concat((s.programmes || []).map(x => x.label + (x.team ? ' avec ' + x.team : '') + (x.pos ? ' (P' + x.pos + ')' : ''))).filter(Boolean).join(' · ');
  return h('div', { class: 'contcard', onclick: () => { FX.play('select'); go(s.href); } },
    h('div', null,
      h('div', { class: 'k' }, 'REPRENDRE · ' + kind + (s.year ? ' ' + s.year : '')),
      h('div', { class: 't' }, p.pending ? 'Course en attente' : n ? n.name : s.name),
      h('div', { class: 's' }, line || s.name)),
    h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'CONTINUER'));
}
function missingCard(c) {
  const w = (c.wanted || []).slice(0, 4).map(x => x.replace(/_/g, ' ').replace(/\b(rss|vrc)\b/g, m => m.toUpperCase()));
  return h('div', { class: 'contcard dark', onclick: () => go('#/contenu') },
    h('div', null, h('div', { class: 'k' }, 'AUCUNE VOITURE INSTALLÉE'),
      h('div', { class: 't' }, 'Contenu à installer'),
      h('div', { class: 's' }, c.engine === 'legacy' ? (w.length ? 'Voitures reconnues : ' + w.join(', ') + ((c.wanted || []).length > 4 ? '…' : '') : 'Installe une voiture de ce championnat dans content\\cars.')
        : 'Ajoute des ' + (c.id === 'gt' ? 'GT3' : 'Hypercar, LMP2, LMP3 ou GT3') + ' dans content\\cars : elles sont rangées toutes seules par classe.')),
    h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'VOIR'));
}

// classement de l'accueil : seulement les lignes qui tiennent, la tienne toujours visible
function fitPaddock() {
  const pad = document.querySelector('.paddock'); if (!pad) return;
  const rows = Array.from(pad.querySelectorAll('.st tr')); rows.forEach(r => { r.hidden = false; });
  const free = rows.filter(r => !r.classList.contains('mine'));
  while (free.length && pad.scrollHeight > pad.clientHeight + 1) free.pop().hidden = true;
}
window.addEventListener('resize', () => setTimeout(fitPaddock, 60));

function libraryCard(c) {
  const st = c.stats || {};
  let body;
  if (c.id === 'f1') body = (st.years || []).length ? h('div', { class: 'chips' }, st.years.slice(0, 14).map(y => h('span', { class: 'chip2' }, String(y)))) : h('p', null, 'Aucune saison de F1 détectée pour l\'instant.');
  else if (c.engine === 'legacy') body = (st.cars || []).length ? h('table', { class: 'st' }, st.cars.map(v => h('tr', null, h('td', null, h('b', null, v.name), h('small', null, 'voitures ' + v.year)), h('td', { class: 'pt' }, v.drivers + ' pilotes'))))
    : h('p', null, 'Rien d\'installé pour l\'instant.');
  else if (c.engine === 'endurance') body = h('div', { class: 'chips' }, (st.classes || []).map(k => h('span', { class: 'chip2' + (k.cars ? '' : ' dim'), style: { '--lc': k.color } }, k.label + ' · ' + k.cars)));
  else body = h('div', { class: 'chips' }, h('span', { class: 'chip2', style: { '--lc': ECLS.GT3.color } }, 'GT3 · ' + (st.cars || 0)));
  return h('div', { class: 'pcard' }, h('h3', null, 'DANS TA BIBLIOTHÈQUE', h('em', null, c.available === false ? 'À INSTALLER' : '')), body);
}

const trackOutline = (track, layout) => track ? h('img', { class: 'outline', src: '/img/track/' + encodeURIComponent(track) + '/' + encodeURIComponent(layout || '-') + '/outline.png', onerror: 'this.remove()' }) : null;
function paddockCards(c, p) {
  if (!p || !p.save) return [libraryCard(c), h('div', { class: 'pcard tip' }, h('h3', null, 'PADDOCK'), h('p', null, 'Lance une carrière ou un championnat : la prochaine course et le classement s\'afficheront ici.'))];
  const out = [];
  const n = p.next;
  if (n) out.push(h('div', { class: 'pcard' },
    h('h3', null, 'PROCHAINE COURSE', h('em', null, n.round && p.save.type !== 'quick' ? 'MANCHE ' + n.round + (n.total ? ' / ' + n.total : '') : '')),
    h('div', { class: 'gp' }, h('div', null, h('div', { class: 'n' }, flag(n.flag), n.name), h('div', { class: 'm' }, [n.trackName, n.date ? fmtDate(n.date) : ''].filter(Boolean).join(' · '))), trackOutline(n.track, n.layout)),
    h('div', { class: 'chips' }, n.sprint ? h('span', { class: 'chip2' }, 'Week-end sprint') : null, n.hours ? h('span', { class: 'chip2' }, n.hours + ' h') : null,
      p.save.cls ? h('span', { class: 'chip2', style: { '--lc': (ECLS[p.save.cls] || {}).color } }, (ECLS[p.save.cls] || {}).label) : null,
      p.pending ? h('span', { class: 'chip2 warn' }, 'En attente de résultats') : null)));
  else out.push(h('div', { class: 'pcard' }, h('h3', null, 'SAISON TERMINÉE'), h('div', { class: 'gp' }, h('div', null, h('div', { class: 'n' }, p.save.name), h('div', { class: 'm' }, p.save.summary || '')))));
  if (p.save.type === 'quick') out.push(libraryCard(c)); // course unique : pas de championnat a montrer
  else if (p.standings && p.standings.length) {
    const rows = p.standings.slice();
    if (p.me && p.me.pos > rows.length) rows.push({ pos: p.me.pos, name: STATE.profile.name, points: p.me.points, isPlayer: true, color: c.color });
    out.push(h('div', { class: 'pcard' },
      h('h3', null, p.save.engine === 'legacy' ? 'CHAMPIONNAT PILOTES' : 'CLASSEMENT ' + ((ECLS[p.save.cls] || {}).label || '').toUpperCase(), h('em', null, p.done != null ? p.done + ' MANCHE' + (p.done > 1 ? 'S' : '') : '')),
      h('table', { class: 'st' }, rows.map(r => h('tr', { class: r.isPlayer ? 'mine' : '' },
        h('td', { class: 'p' }, String(r.pos)), h('td', { class: 'c' }, h('i', { style: { background: r.color || '#666' } })),
        h('td', null, r.isPlayer ? h('b', null, r.name) : r.name, r.team ? h('small', null, r.team) : null), h('td', { class: 'pt' }, String(r.points)))))));
  }
  return out;
}
