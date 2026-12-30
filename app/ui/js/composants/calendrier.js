'use strict';
// Format de saison et choix des circuits.

// une etape de carriere : annee + voitures (pack) modifiables
function packName(p) { return (p.title || p.label) + (p.kind === 'single' ? ' · mono-modèle' : ''); }

function stageEditor(s, redraw) {
  const years = Array.from(new Set(STATE.packs.map(p => p.year))).sort((a, b) => a - b);
  const yearSel = selectEl(years.map(y => [y, String(y)]), s.year, v => {
    s.year = +v;
    if (s.level === 'F1') {
      const cur = STATE.packs.find(p => p.id === s.packId);
      const same = STATE.packs.filter(p => p.year === s.year);
      const pick = same.find(p => cur && p.kind === cur.kind) || same[0];
      if (pick) s.packId = pick.id;
    }
    redraw();
  });
  yearSel.style.minWidth = '90px'; yearSel.style.width = '90px';
  if (s.level !== 'F1') return h('div', { class: 'row grow' }, h('b', null, seriesTitle(s.level)), yearSel);
  const opts = STATE.packs.filter(p => p.year === s.year);
  const packSel = selectEl(opts.map(p => [p.id, packName(p)]), s.packId, v => { s.packId = v; redraw(); });
  packSel.title = 'Voitures utilisées pour cette saison';
  return h('div', { class: 'row grow' }, h('b', null, 'F1'), yearSel, packSel, opts.length > 1 ? h('span', { class: 'muted small' }, opts.length + ' choix') : null);
}

// Format de saison : nombre de courses pour un calendrier de n manches
function formatTarget(n, pct) { return !pct || pct >= 100 ? n : Math.max(1, Math.min(n, Math.round(n * pct / 100))); }

// Choix des circuits : W.rounds (evenements choisis), limite a "target", ordre du vrai calendrier garde
function circuitGrid(cal, target, W, redraw) {
  const spread = () => { const n = cal.length, k = target; if (k >= n) return cal.map(r => r.event); const idx = new Set(); for (let i = 0; i < k; i++) idx.add(k === 1 ? 0 : Math.round(i * (n - 1) / (k - 1))); return cal.filter((r, i) => idx.has(i)).map(r => r.event); };
  const grid = h('div', { class: 'cards cgrid mt' }, cal.map(r => { const on = W.rounds.includes(r.event); return h('div', { class: 'card tight' + (on ? ' sel' : ''), onclick: () => {
      if (on) W.rounds = W.rounds.filter(x => x !== r.event);
      else if (W.rounds.length < target) W.rounds = cal.filter(x => x.event === r.event || W.rounds.includes(x.event)).map(x => x.event);
      else return toast('Déjà ' + target + ' courses : retire un Grand Prix d\'abord');
      redraw(); } }, h('div', { class: 'ti' }, (r.flag || '') + ' ' + r.gp.replace('Grand Prix', 'GP')), h('div', { class: 'muted small' }, r.trackName || r.name)); }));
  if (W.grid) { grid.fitPg = W.grid.fitPg; grid.fitN = W.grid.fitN; } // la page ouverte reste la meme apres un clic
  W.grid = grid;
  return h('div', null,
    h('div', { class: 'row' }, h('span', { class: 'badge' + (W.rounds.length === target ? ' ok' : ' red') }, W.rounds.length + ' / ' + target + ' courses choisies'), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm', onclick: () => { W.rounds = []; redraw(); } }, 'Tout retirer'),
      h('button', { class: 'btn sm', onclick: () => { W.rounds = spread(); redraw(); } }, 'Choisir pour moi')),
    h('div', { class: 'muted small mt' }, 'Clique sur les Grands Prix que tu veux courir. Ils seront courus dans l\'ordre du vrai calendrier.'),
    grid);
}

// Format de saison + circuits : { format, rounds } ou null si annule ; rounds0 : courses deja choisies
function seasonSetupModal(title, cal, pct0, rounds0) {
  return new Promise(resolve => {
    const kept = (rounds0 || []).filter(e => cal.some(r => r.event === e));
    const W = { rounds: kept, format: pct0 || 100, init: kept.length > 0 && kept.length === formatTarget(cal.length, pct0) };
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal', style: { maxWidth: '1100px', width: '92vw', maxHeight: '88vh', overflow: 'auto' } });
    ov.append(box); document.body.append(ov);
    const done = v => { ov.remove(); resolve(v); };
    function draw() {
      const target = formatTarget(cal.length, W.format);
      if (!W.init || W.rounds.length > target) { W.rounds = target >= cal.length ? cal.map(r => r.event) : []; W.init = true; }
      box.innerHTML = '';
      box.append(h('h2', null, title),
        h('div', { class: 'muted small' }, 'Pourcentage de la saison à courir (' + cal.length + ' Grands Prix au calendrier réel).'),
        seg([[25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], W.format, v => { W.format = +v; W.init = false; draw(); }),
        target < cal.length ? circuitGrid(cal, target, W, draw) : h('div', { class: 'muted small mt' }, 'Les ' + cal.length + ' Grands Prix de la saison seront courus.'),
        h('div', { class: 'footer-actions' },
          h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'),
          h('button', { class: 'btn pri', disabled: W.rounds.length !== target, onclick: () => done({ format: W.format, rounds: W.rounds.slice() }) }, 'Valider ces ' + target + ' courses ▸')));
    }
    draw();
  });
}
