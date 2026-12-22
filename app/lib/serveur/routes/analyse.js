'use strict';
// Analyse des IA.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const { send, readBody, fail } = require('../../core/http');
const { store } = require('../etat');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  // Analyse des IA : historique des courses (toutes les parties) + reglages conseilles
  if (p === '/api/aianalysis') {
    const AIA = require('../../aianalysis');
    const hist = [];
    for (const sv of store.listSaves()) {
      const save = store.load(sv.id);
      if (!save || !save.season) continue;
      for (const rd of save.season.calendar || []) for (const k of Object.keys(rd.results || {})) { const m = rd.results[k] && rd.results[k].aiStats; if (m) hist.push(Object.assign({ save: save.id, saveName: save.name || save.id, round: rd.gp || rd.event }, m)); }
    }
    hist.sort((a, b) => a.when - b.when);
    const cur = Object.assign({}, store.settings());
    const adv = AIA.advise(hist, cur);
    const latest = store.listSaves().find(x => x.type !== 'quick'), ls = latest && store.load(latest.id);
    return send(res, 200, { auto: ls ? { saveId: ls.id, saveName: ls.name || ls.id, on: !(ls.settings && ls.settings.aiAuto === false), log: (ls.aiTune || []).slice(-5).reverse() } : null, history: hist.slice(-30), advice: adv, current: { difficulty: cur.difficulty, spread: cur.spread, aggression: cur.aggression, aiAssist: cur.aiAssist != null ? cur.aiAssist : 1 }, target: AIA.TARGET });
  }
  if (p === '/api/aianalysis/auto' && req.method === 'POST') {
    const body = await readBody(req);
    const sv = body && body.saveId && store.load(body.saveId);
    if (!sv) return fail(res, 'Partie introuvable', 404);
    sv.settings = Object.assign(sv.settings || {}, { aiAuto: !!body.on }); store.save(sv);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/aianalysis/apply' && req.method === 'POST') {
    const body = await readBody(req);
    const st = Object.assign({}, store.settings());
    for (const k of ['difficulty', 'spread', 'aggression', 'aiAssist']) if (body && body[k] != null && isFinite(+body[k])) st[k] = +body[k];
    store.saveSettings(st);
    // une partie garde ses propres reglages : on applique aussi a la partie la plus recente (celle que tu viens de jouer)
    let saveName = null;
    try {
      const sv = store.listSaves().find(x => x.type !== 'quick') || store.listSaves()[0];
      const save = sv && store.load(sv.id);
      if (save) { save.settings = Object.assign(save.settings || {}, { difficulty: st.difficulty, spread: st.spread, aggression: st.aggression, aiAssist: st.aiAssist }); store.save(save); saveName = save.name || save.id; }
    } catch (e) { /* */ }
    return send(res, 200, { ok: true, settings: st, save: saveName });
  }
  return false;
};
