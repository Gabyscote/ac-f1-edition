'use strict';
// Analyse des IA.

const AI_ST = { tab: 'now', page: 0 };

// Analyse des IA : ce que les IA ont fait pendant tes courses et les reglages conseilles
async function renderAiAnalysis() {
  crumbs('Accueil', 'Analyse des IA');
  const D = await API.get('/aianalysis');
  const H = D.history || [], adv = D.advice || {}, cur = D.current || {};
  const T = D.target || {}, A = D.auto;
  const num = v => String(v).replace('.', ',');
  const fmt = (v, u) => v == null ? '—' : num(v) + (u || '');
  const gap = v => v == null ? '—' : (v > 0 ? '+' : '') + num(v) + ' %';
  const cls = (v, rg) => v == null || !rg ? '' : (v < rg[0] || v > rg[1] ? 'red' : 'okc');
  const names = { difficulty: 'Niveau des IA', spread: 'Écart entre écuries', aggression: 'Agressivité', aiAssist: 'Anti-glisse' };
  const val = (k, v) => k === 'aiAssist' ? ['Désactivé', 'Normal', 'Fort'][v] || v : v;
  const tile = (k, v, c, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v ' + c }, v), h('div', { class: 'sub2' }, sub));
  const last = H[H.length - 1];
  const auto = A ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: A.on, onchange: e => safe(async () => { await API.post('/aianalysis/auto', { saveId: A.saveId, on: e.target.checked }); toast(e.target.checked ? 'Réglage automatique activé' : 'Réglage automatique désactivé', true); renderAiAnalysis(); }) }), 'Réglage automatique pour « ' + A.saveName + ' »') : null;
  const advice = () => {
    const box = h('div', { class: 'panel' }, h('h3', null, 'Réglages conseillés'), (adv.notes || []).map(n => h('p', null, n.replace(/(\d)\.(\d)/g, '$1,$2'))));
    if (adv.propose) box.append(h('div', { class: 'kv mt' }, Object.keys(names).map(k => [h('b', null, names[k]), h('span', null, val(k, cur[k]) + (adv.propose[k] !== cur[k] ? '  →  ' + val(k, adv.propose[k]) : '  (inchangé)'))]).flat()),
      h('button', { class: 'btn pri mt', onclick: () => safe(async () => { await API.post('/aianalysis/apply', adv.propose); toast('Réglages appliqués aux prochaines courses', true); renderAiAnalysis(); }) }, 'Appliquer ces réglages'));
    if (adv.best) box.append(h('div', { class: 'muted small mt' }, 'Course la plus réaliste jusqu\'ici : niveau ' + adv.best.settings.difficulty + ', écart ' + adv.best.settings.spread + ', agressivité ' + adv.best.settings.aggression + ', anti-glisse ' + val('aiAssist', adv.best.settings.aiAssist).toLowerCase() + ' (note ' + num(adv.best.score) + ', 0 = parfait).'));
    return box;
  };
  const log = () => h('div', { class: 'panel' }, h('h3', null, 'Réglage automatique'),
    h('div', { class: 'muted small mt' }, 'Après chaque course, les réglages se corrigent seuls : peu de sorties de piste, de vrais combats, un bon rythme. Ton rythme ne compte que si tu as fini une course propre.'),
    A && A.log && A.log.length ? h('table', { class: 'tb mt ai-log' }, A.log.slice(0, 3).map(l => h('tr', null, h('td', { class: 'muted' }, new Date(l.when).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })), h('td', { class: 'small' }, (l.notes || []).join(' '))))) : h('div', { class: 'muted mt' }, 'Aucune correction pour l\'instant.'));
  const races = () => cpPaged(H.slice().reverse(), m => h('div', { class: 'ai-r' }, h('b', null, m.round || m.track || ''), h('span', { class: 'muted' }, m.saveName || ''), h('span', null, m.laps + ' tours'), h('span', null, gap(m.gapPct)), h('span', null, fmt(m.spreadPct, ' %')),
    h('span', null, fmt(m.overtakes)), h('span', null, fmt(m.incidents)), h('span', null, Math.round((m.dnf || 0) * 100) + ' %'), h('span', { class: 'muted' }, m.settings.difficulty + ' / ' + m.settings.spread + ' / ' + m.settings.aggression), h('b', null, fmt(m.score))),
  { state: AI_ST, key: 'page', w: 1000, h: 42, cls: 'rows', count: n => n + ' course' + (n > 1 ? 's' : '') });
  fullPage({ title: 'Analyse des IA', sub: 'Après chaque course, le launcher mesure le comportement des IA et en tire des réglages conseillés.', tools: auto,
    tabs: H.length ? [['now', 'Bilan'], ['list', 'Dernières courses']] : null, st: AI_ST },
  !H.length ? emptyBox('Aucune course analysée depuis le début de cette saison.', 'Fais une course d\'au moins quelques tours : l\'analyse apparaîtra ici toute seule.', 'Lancer une course', '#/course-perso')
    : tab => tab === 'list' ? [h('div', { class: 'ai-r head' }, ['Course', 'Partie', 'Distance', 'Ton rythme', 'Écart IA', 'Dépass.', 'Incidents', 'Abandons', 'Niv / écart / agr.', 'Note'].map(x => h('span', null, x))), races()]
      : [h('div', { class: 'tiles' },
        tile('Ton rythme', gap(last.gapPct), last.gapPct == null ? '' : Math.abs(last.gapPct) > 0.8 ? 'red' : 'okc', last.gapPct == null ? 'Pas mesuré : course non terminée' : last.gapPct > 0 ? 'Plus lent que les IA' : last.gapPct < 0 ? 'Plus rapide que les IA' : 'Au niveau des IA'),
        tile('Écart entre IA', fmt(last.spreadPct, ' %'), cls(last.spreadPct, T.spreadPct), 'Cible : ' + (T.spreadPct || []).map(num).join(' à ') + ' %'),
        tile('Dépassements', fmt(last.overtakes), cls(last.overtakes, T.overtakes), 'par tour et par voiture'),
        tile('Incidents', fmt(last.incidents), cls(last.incidents, T.incidents), 'pour 100 tours d\'IA'),
        tile('Abandons', Math.round((last.dnf || 0) * 100) + ' %', cls(last.dnf, T.dnf), 'des IA')),
      h('div', { class: 'fp-two mt' }, advice(), log())]);
}
