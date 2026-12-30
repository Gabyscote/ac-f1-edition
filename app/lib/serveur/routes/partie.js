'use strict';
// Parties : creation et tout ce qui se passe dans une partie ouverte.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const path = require('path');
const U = require('../../util');
const Modes = require('../../modes');
const TR = require('../../tracks');
const Game = require('../../game');
const Steam = require('../../steam');
const Volant = require('../../volant');
const Graphismes = require('../../graphismes');
const Carrosserie = require('../../carrosserie');
const Ia = require('../../ia');
const Affichage = require('../../affichage');
const Replays = require('../../replays');
const Store = require('../../store');
const VIE = require('../../vivant');
const CATS = require('../../categories');
const CRULES = require('../../categories/rules');
const { send, readBody, fail } = require('../../core/http');
const { ctx, store, S, CFG, DATA } = require('../etat');
const { saveView, avantCourse, gridSizeOf } = require('../vues');
const { createSave, penaltyOpts, summaryOf, startTeamSeason } = require('../parties');
const { launchNext } = require('../lancement');
const { archiveDir, eventStatus, afterApply, careerStats, raceSnapshot, archiveSeason } = require('../suivi');
const { MP } = require('../duo');

// la meme saison, a courir : memes voitures, ecurie, baquet, circuits et traces choisis, sans aucun resultat (recommencer, ou saison suivante d'un championnat)
const TRACE = ['track', 'layout', 'trackName', 'pitboxes', 'lenKm', 'len', 'weather', 'hour', 'sprint', 'circuit'];
function memeSaison(old) {
  const cfg = JSON.parse(JSON.stringify(old.cfg || {})), player = cfg.player; delete cfg.player;
  const ns = Modes.newSeason(ctx(), { level: old.level, packId: old.packId, year: old.year, car: old.car, team: player && player.team, seat: player && player.seat, cfg, rounds: old.calendar.map(r => r.event) });
  ns.cfg.player = player;
  ns.calendar.forEach(r => { const o = old.calendar.find(x => x.event === r.event); if (o) for (const k of TRACE) if (o[k] !== undefined) r[k] = o[k]; });
  return ns;
}

module.exports = async function (req, res, url) {
  const p = url.pathname;
  const m = re => p.match(re);
  let mm;
  if (p === '/api/career/templates') return send(res, 200, Modes.careerTemplates(ctx(), url.searchParams.get('cat') || 'f1'));
  if (p === '/api/ecurie/proposition') return send(res, 200, Modes.ECURIE.proposal(ctx()));
  if (p === '/api/ecurie/livrees') return send(res, 200, Modes.ECURIE.liveries(S.content.cars[url.searchParams.get('car')], url.searchParams.get('nom'), S.playerSkins.filter(x => x.car === url.searchParams.get('car')).map(x => x.skin)));
  if ((mm = m(/^\/api\/new\/(quick|championship|career|myteam)$/)) && req.method === 'POST') {
    const b = await readBody(req);
    const save = createSave(mm[1], b);
    return send(res, 200, saveView(save));
  }
  if ((mm = m(/^\/api\/save\/([^/]+)(\/.*)?$/))) {
    const save = store.load(mm[1]);
    if (!save) return fail(res, 'Partie introuvable', 404);
    // parties creees avant une mise a jour : on complete les nouveaux reglages avec les valeurs par defaut
    save.settings = Object.assign({}, store.settings(), Store.migrate(save.settings || {}));
    const sub = mm[2] || '';
    if (!sub && req.method === 'GET') return send(res, 200, saveView(save));
    if (sub === '/presentation') return send(res, 200, { p: require('../../presentation').donnees(ctx(), CFG.acRoot, save, require('../../tours')(() => CFG.acRoot, DATA).list(), { ordre: url.searchParams.has('ordre') ? url.searchParams.get('ordre').split(',').map(Number) : null, data: DATA }), musique: require('../../musiques').avant(DATA) });
    const b = req.method === 'POST' ? await readBody(req) : {};
    if ((mm = sub.match(/^\/archive\/(\d+)$/))) {
      const a = U.readJson(path.join(archiveDir(save.id), (+mm[1]) + '.json'), null);
      if (!a) return fail(res, 'Saison non archivée', 404);
      return send(res, 200, a);
    }
    if (sub === '/free-drivers') return send(res, 200, Modes.freeDrivers(ctx(), save.season.cfg, Modes.getPack(ctx(), save.season)).slice(0, 60));
    if (sub === '/delete') { store.remove(save.id); return send(res, 200, { ok: true }); }
    if (sub === '/pack') {
      // change les voitures de la saison (toute la grille) ou d'une saison future de la carriere
      const pk = S.packs.find(x => x.id === b.packId);
      if (!pk) return fail(res, 'Pack introuvable');
      if (b.stage != null && save.career) {
        const st = save.career.path[+b.stage];
        if (!st || +b.stage <= save.career.stageIdx || st.level !== 'F1') return fail(res, 'Saison non modifiable');
        st.packId = pk.id; st.year = pk.year;
      } else {
        if (save.season.level !== 'F1' || pk.year !== save.season.year) return fail(res, 'Même année uniquement');
        const pl = save.season.cfg.player;
        if (!pk.teams.some(t => t.id === pl.team) && !(save.season.cfg.extraTeams || []).some(t => t.id === pl.team)) return fail(res, 'Ton écurie n\'existe pas dans ce pack');
        save.season.packId = pk.id;
        save.season.label = 'F1 ' + pk.year + ' — ' + (pk.label || pk.title);
        if (save.myteam) { // l'ecurie du joueur change aussi de voiture, avec sa livree sur celle-ci
          const it = Modes.ECURIE.packsFor(ctx(), save.myteam.name).find(x => x.id === pk.id);
          Modes.ECURIE.changeCar(save, pk, it && it.livery ? it.livery : { car: pk.teams[pk.teams.length - 1].car });
        }
        // baquets : on garde les pilotes, les ecuries absentes du nouveau pack sont retirees
        for (const tid of Object.keys(save.season.cfg.seats)) if (!pk.teams.some(t => t.id === tid) && !(save.season.cfg.extraTeams || []).some(t => t.id === tid)) delete save.season.cfg.seats[tid];
        for (const t of pk.teams) if (t.official && !save.season.cfg.seats[t.id]) save.season.cfg.seats[t.id] = t.drivers.map(d => d.id);
      }
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/settings') { Object.assign(save.settings, b); store.save(save); return send(res, 200, saveView(save)); }
    if (sub === '/grid') {
      const cfg = save.season.cfg;
      if (b.assign) {
        // place un pilote dans un baquet ; s'il roulait ailleurs, on echange les deux pilotes
        const { team, seat, driver } = b.assign;
        const seats = cfg.seats;
        seats[team] = seats[team] || [null, null];
        const prev = seats[team][seat] || null;
        let from = null;
        for (const [tid, arr] of Object.entries(seats)) { const i = (arr || []).indexOf(driver); if (i >= 0) from = [tid, i]; }
        if (from) seats[from[0]][from[1]] = prev;
        seats[team][seat] = driver || null;
        if (b.assign.junior) {
          const f2 = Modes.freeDrivers(ctx(), cfg, Modes.getPack(ctx(), save.season)).find(d => d.id === driver);
          if (f2 && f2.junior) cfg.extraDrivers = (cfg.extraDrivers || []).filter(x => x.id !== f2.id).concat([{ id: f2.id, name: f2.name, nat: f2.nat, number: f2.number, rating: f2.rating, car: null, skin: null, variants: {} }]);
        }
      }
      if (b.seats) {
        const seen = new Set();
        for (const [tid, arr] of Object.entries(Object.assign({}, cfg.seats, b.seats))) {
          cfg.seats[tid] = (arr || []).map(id => (id && !seen.has(id)) ? (seen.add(id), id) : null);
        }
      }
      if (b.ratings) Object.assign(cfg.ratings, b.ratings);
      if (b.teams) for (const [tid, o] of Object.entries(b.teams)) cfg.teams[tid] = Object.assign(cfg.teams[tid] || {}, o);
      if (b.player) cfg.player = Object.assign(cfg.player, b.player);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if ((mm = sub.match(/^\/round\/(\d+)\/tracks$/))) {
      // versions installees du circuit de cette manche (autres annees, ancien trace...)
      const r = save.season.calendar[+mm[1]];
      if (!r) return fail(res, 'Manche introuvable');
      const grid = gridSizeOf(save);
      const v = TR.variants(S.content, r.circuit || r.event, save.season.year, { gridSize: grid });
      const pref = store.get('track_prefs.json', {})[r.circuit || r.event] || null;
      return send(res, 200, { current: { track: r.track, layout: r.layout || '' }, gridSize: grid, pref, variants: v.map(x => Object.assign(x, { small: !!(x.pitboxes && x.pitboxes < grid) })) });
    }
    if ((mm = sub.match(/^\/round\/(\d+)$/))) {
      const r = save.season.calendar[+mm[1]];
      if (!r) return fail(res, 'Manche introuvable');
      const played = r.status === 'done' || Object.keys(r.results || {}).length > 0 || !!r.qualif;
      if (b.track && played) return fail(res, 'Cette manche est déjà courue : tracé non modifiable');
      // lancement prepare mais rien couru : on l'abandonne pour pouvoir changer le trace
      if (b.track && save.pending && save.pending.roundIdx === +mm[1]) { if (Game.isAcRunning()) return fail(res, 'Assetto Corsa est encore ouvert : ferme-le avant de changer le tracé.'); save.pending = null; }
      if (b.track) {
        const L0 = S.content.tracks[b.track] && S.content.tracks[b.track].layouts[b.layout || ''];
        if (!L0) return fail(res, 'Tracé introuvable');
        if (L0.pitboxes && L0.pitboxes < gridSizeOf(save)) return fail(res, 'Pas assez de stands sur ce tracé (' + L0.pitboxes + ' pour ' + gridSizeOf(save) + ' voitures)');
        // « garder ce choix » : meme trace pour ce Grand Prix dans les prochaines saisons
        if (b.remember != null) {
          const P = store.get('track_prefs.json', {});
          const k = r.circuit || r.event;
          if (b.remember) P[k] = { track: b.track, layout: b.layout || '' }; else delete P[k];
          store.set('track_prefs.json', P);
        }
      }
      if (b.skip != null) { r.status = b.skip ? 'skipped' : (Object.keys(r.results).length ? 'done' : 'pending'); if (b.skip && save.pending && save.pending.roundIdx === +mm[1] && !Game.isAcRunning()) save.pending = null; }
      if (b.weather) r.weather = b.weather === 'reset' ? undefined : b.weather;
      if (b.hour !== undefined) r.hour = b.hour === '' || b.hour == null ? undefined : +b.hour;
      if (b.track) { const L = S.content.tracks[b.track] && S.content.tracks[b.track].layouts[b.layout || '']; if (L) Object.assign(r, { track: b.track, layout: b.layout || '', trackName: L.name, pitboxes: L.pitboxes, userTrack: true, layoutFixed: undefined }); }
      if (b.sprint != null) r.sprint = !!b.sprint;
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/parts') {
      const full = Modes.puFull(save);
      if (req.method === 'POST') {
        if (b.auto != null) save.settings.partsAuto = !!b.auto;
        if (b.kind) { try { Modes.PU.fit(save, b.kind, b.which, full); if (save.pending && save.pending.status !== 'done' && !Game.isAcRunning()) save.pending = null; } catch (e) { return fail(res, e.message); } }
        store.save(save);
      }
      return send(res, 200, Modes.PU.view(save, full));
    }
    if (sub === '/avant') return send(res, 200, avantCourse(save));
    if (sub === '/interview' && req.method === 'POST') {
      try { VIE.answer(save, +b.n); } catch (e) { return fail(res, e.message); }
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/launch') { const ev = launchNext(save, {}); return send(res, 200, { event: ev, save: saveView(save) }); }
    if (sub === '/simulate') {
      if (save.pending) save.pending = null;
      launchNext(save, { simulate: true });
      return send(res, 200, saveView(store.load(save.id) || save));
    }
    if (sub === '/simulate-all') {
      let n = 0;
      while (Modes.nextStep(save) && n < 60) {
        const ns = Modes.nextStep(save);
        if (b.untilRound != null && ns.roundIdx >= b.untilRound) break;
        launchNext(save, { simulate: true }); n++;
      }
      return send(res, 200, saveView(save));
    }
    if (sub === '/event') return send(res, 200, Object.assign(eventStatus(save), { appel: require('../../grilleenjeu').appel() }));
    if (sub === '/event/apply') {
      const ev = save.pending;
      if (!ev) return fail(res, 'Aucune course en attente');
      if (b.mode === 'simulate') Modes.simulateEvent(save, ev);
      else {
        const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
        if (!out) return fail(res, 'Pas de résultats trouvés (race_out.json). Termine la course dans le jeu ou choisis « Simuler ».');
        const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
        Modes.applyParsed(save, ev, parsed, b.mode || 'normal');
      }
      afterApply(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/stats') return send(res, 200, careerStats(save));
    if (sub === '/event/resume') {
      const ev = save.pending;
      if (!ev) return fail(res, 'Aucune course en attente');
      const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
      if (!out) {
        // course quittee en route : on la relance dans l'ordre ou elle etait
        const sn = raceSnapshot(ev);
        if (!sn) return fail(res, 'Pas de résultats trouvés');
        save.season.calendar[ev.roundIdx].resume = { step: ev.step, at: 'race', grid: sn.grid, quali: sn.grid, when: Date.now(), fromLap: sn.lap };
        save.pending = null; store.save(save);
        return send(res, 200, saveView(save));
      }
      const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
      const opt = Modes.resumeOptions(ev, parsed);
      if (!opt) return fail(res, 'Rien à reprendre : la course a déjà commencé');
      Modes.setResume(save, ev, parsed, b.at === 'quali' ? 'quali' : opt.at);
      save.pending = null;
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/event/cancel') { Steam.cancel(); Volant.annuler(); Graphismes.annuler(); Carrosserie.annuler(); Ia.annuler(); Affichage.annuler(); Replays.annuler(); try { MP.ghostStop(); } catch (e) { /* */ } save.pending = null; store.save(save); return send(res, 200, saveView(save)); }
    if (sub === '/dev') { Modes.ensureCareerDev(save); const r = Modes.DEV.buy(save, b.area); store.save(save); return send(res, 200, Object.assign(saveView(save), { bought: r })); }
    if ((mm = sub.match(/^\/ecurie\/(piece|installation|sponsor|livree)$/)) && req.method === 'POST') {
      if (!save.myteam) return fail(res, 'Réservé à Mon Écurie');
      const E = Modes.ECURIE;
      E.ensure(save);
      let r = null;
      if (mm[1] === 'piece') r = E.buy(save, b.id);
      if (mm[1] === 'installation') r = E.build(save, b.id);
      if (mm[1] === 'sponsor') E.sign(save, b.id);
      if (mm[1] === 'livree') E.setLivery(ctx(), save, b.circuit, b.skin);
      store.save(save);
      return send(res, 200, Object.assign(saveView(save), { bought: r }));
    }
    if (sub === '/apply') { const r = Modes.applyTo(ctx(), save, b.team); store.save(save); return send(res, 200, Object.assign(saveView(save), { application: r })); }
    if (sub === '/next-target') {
      Modes.setNextStage(ctx(), save, b);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/reconfigure') {
      // saison pas encore commencee : on rechoisit le format (%) et les circuits
      const se = save.season;
      if (!se) return fail(res, 'Pas de saison');
      if (se.calendar.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint)))) return fail(res, 'La saison a déjà commencé');
      if (save.pending) { try { MP.ghostStop(); } catch (e) { /* */ } save.pending = null; } // week-end prepare mais rien couru : on l'abandonne
      const pk = Modes.getPack(ctx(), se);
      const full = Modes.buildCalendar(ctx(), se.year, se.level, pk).rounds;
      let evs = Array.isArray(b.rounds) && b.rounds.length ? b.rounds : (b.format && b.format < 100 ? Modes.pickRounds(full, +b.format) : full.map(r => r.event));
      const set = new Set(evs);
      const cal = full.filter(r => set.has(r.event)).map(r => se.calendar.find(x => x.event === r.event) || r); // une course gardee garde aussi son trace et sa meteo
      if (!cal.length) return fail(res, 'Aucun circuit choisi');
      cal.forEach((r, i) => { r.round = i + 1; });
      se.calendar = cal;
      if (b.format && save.career) save.career.format = +b.format;
      if (save.myteam && [25, 50, 75, 100].includes(+b.format)) save.myteam.format = +b.format;
      if (save.summary !== undefined) save.summary = summaryOf(save);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/year') {
      // saison pas encore commencee : on change l'annee des voitures en gardant ecurie, baquet et circuits choisis
      const old = save.season;
      if (!old || (old.level && old.level !== 'F1')) return fail(res, 'Disponible pour les saisons de F1');
      if (old.calendar.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint || r.results.sprintQ))) || old.calendar.some(r => r.qualif)) return fail(res, 'La saison a déjà commencé');
      const pack = S.packs.find(p => p.id === b.packId);
      if (!pack) return fail(res, 'Saison introuvable');
      const tm = old.cfg && old.cfg.player && old.cfg.player.team;
      if (!pack.teams.find(t => t.id === tm)) return fail(res, 'Ton écurie n\'existe pas dans cette saison');
      // le format (part de la saison courue) suit l'annee : meme proportion du calendrier de la nouvelle annee, circuits deja choisis gardes
      const oldPack = S.packs.find(p => p.id === old.packId);
      const oldFull = oldPack ? Modes.buildCalendar(ctx(), oldPack.year, 'F1', oldPack).rounds.length : old.calendar.length;
      const newFull = Modes.buildCalendar(ctx(), pack.year, 'F1', pack).rounds;
      const events = old.calendar.map(r => r.event);
      const ratio = Math.min(1, old.calendar.length / Math.max(1, oldFull));
      const wantAll = ratio >= 0.97;
      const target = wantAll ? newFull.length : Math.max(1, Math.min(newFull.length, Math.round(newFull.length * ratio)));
      const inNew = new Set(newFull.map(r => r.event));
      let keep = events.filter(e => inNew.has(e));
      const dropped = events.length - keep.length;
      if (wantAll) keep = newFull.map(r => r.event);
      else if (keep.length > target) keep = Modes.pickRounds(newFull.filter(r => keep.includes(r.event)), Math.round(100 * target / keep.length));
      else if (keep.length < target) {
        const cand = newFull.map(r => r.event).filter(e => !keep.includes(e));
        const need = target - keep.length, add = [];
        for (let i = 0; i < need; i++) add.push(cand[Math.min(cand.length - 1, Math.floor((i + 0.5) * cand.length / need))]);
        keep = keep.concat(Array.from(new Set(add)));
      }
      const keepSet = new Set(keep);
      const ordered = newFull.map(r => r.event).filter(e => keepSet.has(e));
      const added = ordered.filter(e => !events.includes(e)).length;
      let ns = Modes.newSeason(ctx(), { level: 'F1', packId: pack.id, team: tm, seat: old.cfg.player.seat, rounds: ordered });
      if (!ns.calendar.length) ns = Modes.newSeason(ctx(), { level: 'F1', packId: pack.id, team: tm, seat: old.cfg.player.seat });
      for (const t of pack.teams) ns.cfg.teams[t.id] = Object.assign({ rank: t.rank }, ns.cfg.teams[t.id] || {});
      ns.trust = old.trust != null ? old.trust : 60;
      save.pending = null; save.season = ns; delete ns.dev;
      Modes.ensureCareerDev(save);
      const c = save.career;
      if (c) {
        const st = c.path[c.stageIdx];
        if (st) { st.packId = pack.id; st.year = pack.year; }
        c.path = c.path.slice(0, c.stageIdx + 1).concat(c.path.slice(c.stageIdx + 1).filter(x => x.level !== 'F1' || x.year > pack.year));
        if (c.contract) c.contract.since = pack.year;
        c.format = wantAll ? 100 : [25, 50, 75, 100].reduce((a, b) => Math.abs(b - 100 * target / newFull.length) < Math.abs(a - 100 * target / newFull.length) ? b : a);
      }
      save.summary = summaryOf(save);
      store.save(save);
      return send(res, 200, Object.assign(saveView(save), { droppedRounds: dropped, addedRounds: added, newFull: newFull.length }));
    }
    if (sub === '/restart') {
      // repartir de zero sur la saison en cours : memes voitures, ecurie, baquet, circuits et traces choisis, resultats effaces
      const old = save.season;
      if (!old) return fail(res, 'Pas de saison');
      if (save.pending && Game.isAcRunning()) return fail(res, 'Assetto Corsa est encore ouvert : ferme-le avant de recommencer.');
      const ns = memeSaison(old);
      ns.label = old.label; ns.trust = 60;
      save.pending = null; save.season = ns; save.seasonOver = false; delete ns.dev;
      try { Modes.ensureCareerDev(save); } catch (e) { /* hors carriere */ }
      if (save.myteam) Modes.ECURIE.restart(save);
      save.summary = summaryOf(save);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/next-stage') {
      const c = save.career;
      if (b.format && c) c.format = +b.format;
      if (!c || !save.seasonOver) return fail(res, 'La saison n\'est pas terminée');
      if (c.stageIdx + 1 >= c.path.length) return fail(res, 'Carrière terminée — bravo !');
      archiveSeason(save);
      c.stageIdx++;
      save.seasonOver = false;
      Modes.startCareerStage(ctx(), save, { team: b.team, seat: b.seat, rounds: b.rounds });
      // nouvelle categorie (F3 -> F2…) : ses regles de course remplacent celles de la saison precedente
      try { save.settings = CRULES.applyTo(save.settings, CATS.ofLevel(save.season.level), store.settings()); } catch (e) { console.error('Règles', e.message); }
      save.summary = summaryOf(save);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    if (sub === '/next-season' && save.type !== 'career') {
      // championnat / mon ecurie : rejouer une saison suivante avec le meme plateau
      if (!save.seasonOver) return fail(res, 'La saison n\'est pas terminée');
      archiveSeason(save);
      if (save.myteam) {
        // Mon Ecurie : l'annee choisie (ou la meme), avec la livree de l'ecurie sur la nouvelle voiture
        const E = Modes.ECURIE, pk = S.packs.find(x => x.id === (b.packId || save.season.packId));
        if (!pk) return fail(res, 'Saison introuvable');
        E.ensure(save);
        const same = pk.id === save.season.packId;
        const it = E.packsFor(ctx(), save.myteam.name).find(x => x.id === pk.id);
        const last = pk.teams[pk.teams.length - 1].car;
        if ([25, 50, 75, 100].includes(+b.format)) save.myteam.format = +b.format;
        const lost = E.nextSeason(save, same);
        startTeamSeason(ctx(), save, pk, Object.assign({ rounds: b.rounds }, same ? { car: save.myteam.chassis, skin: save.myteam.baseSkin } : it && it.livery ? { car: it.livery.car, skin: it.livery.skin } : { car: last }));
        save.seasonOver = false;
        save.summary = summaryOf(save);
        store.save(save);
        return send(res, 200, Object.assign(saveView(save), { lost }));
      }
      const ns = memeSaison(save.season);
      ns.label = save.season.label;
      save.season = ns;
      save.seasonOver = false;
      save.summary = summaryOf(save);
      store.save(save);
      return send(res, 200, saveView(save));
    }
    return fail(res, 'Action inconnue', 404);
  }
  return false;
};
