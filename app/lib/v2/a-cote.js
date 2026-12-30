'use strict';
// Courses a cote : d'autres championnats (Formula E, Super Formula, F2, F3, GT, Hypercar) glisses dans la saison d'une partie.
// La partie principale garde son classement ; chaque course a cote rapporte un bonus (argent, reputation).
// Chaque championnat a cote est une partie normale, reliee par « parent » (monoplaces) ou « career » (endurance et GT).
const U = require('../util');
const SER = require('../donnees/series');
const CATS = require('../categories');
const ENDU = require('../categories/endurance');
const RULES = require('../categories/rules');
const Modes = require('../modes');
const GRID = require('../grid');
const TR = require('../tracks');
const ECURIE = Modes.ECURIE;

const SIDE = [{ cat: 'gt', cls: 'GT3' }, { cat: 'endurance', cls: 'HYPERCAR' }, { cat: 'sf', level: 'SF' }, { cat: 'fe', level: 'FE' }, { cat: 'f2', level: 'F2' }, { cat: 'f3', level: 'F3' }];
const COUNTS = { gt: { GT3: 14 }, endurance: { HYPERCAR: 8, LMP2: 6, LMP3: 4, GT3: 8 } };
const NEED = { gt: 0, endurance: 60 }; // carriere pilote : reputation demandee, comme les offres des ecuries
// bonus d'une course a cote jouee, selon l'arrivee
const BONUS = [{ top: 1, money: 1.5, rep: 2 }, { top: 3, money: 1, rep: 1 }, { top: 10, money: 0.5, rep: 0 }, { top: 99, money: 0.2, rep: 0 }];
const LABEL = { fe: 'Formula E', sf: 'Supreme' };
const WEEKEND = 3; // jours : en dessous, deux courses tombent le meme week-end

const day = d => Date.parse(d) / 864e5;
const free = (date, taken) => taken.every(t => Math.abs(day(t) - day(date)) > WEEKEND);
const isOpen = r => r.status !== 'done' && r.status !== 'skipped' && r.status !== 'missing';
const preview = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';

// Manches retenues : rounds = [{event, date}], ratio = part de la saison jouee, taken = dates deja prises, max = plafond
function choose(rounds, ratio, taken, max) {
  const ok = rounds.filter(r => free(r.date, taken));
  const n = Math.min(ok.length, max, Math.max(1, Math.round(rounds.length * ratio)));
  if (n <= 0) return [];
  if (n === 1) return [ok[Math.floor(ok.length / 2)]];
  return Array.from({ length: n }, (_, i) => ok[Math.round(i * (ok.length - 1) / (n - 1))]);
}

module.exports = function aCote(o) {
  // o = { S, store, EM, ctx, summaryOf, cardOf }
  const { S, store, EM, ctx } = o;

  // partie ouverte, quel que soit son moteur
  function open(id) {
    const sv = store.load(id);
    if (sv && sv.season) {
      const cat = CATS.ofLevel(sv.season.level), done = r => r.results && r.results.gp;
      return { id: sv.id, engine: 'mono', save: sv, type: sv.type, parent: sv.parent || null, cat, year: sv.season.year, name: sv.name, calendar: sv.season.calendar, pending: !!sv.pending,
        rounds: sv.season.calendar.map(r => { const g = done(r), i = g ? g.order.findIndex(x => x.id === 'player') : -1;
          return { name: sv.parent ? r.name : r.gp, flag: r.flag, date: r.date, round: r.round, status: r.status, pos: i >= 0 ? i + 1 : null, dnf: i >= 0 && !!g.order[i].dnf, sim: !!(g && g.simulated) }; }),
        href: '#/partie/' + encodeURIComponent(sv.id) };
    }
    const s = EM.load(id);
    if (!s) return null;
    return { id: s.id, engine: 'endu', save: s, type: s.type, parent: s.career || null, cat: s.category === 'gt' ? 'gt' : 'endurance', year: s.year, name: s.name, calendar: s.calendar, pending: !!s.pending,
      rounds: s.calendar.map(r => { const x = ((r.results || {}).race || []).find(e => e.isPlayer);
        return { name: r.name, flag: r.flag, date: r.date, round: r.round, status: r.status, pos: x ? x.posClass : null, dnf: !!(x && x.dnf), sim: !!(r.results || {}).simulated }; }),
      href: '#/endurance/' + encodeURIComponent(s.id) };
  }
  function childrenOf(id) {
    return store.listSaves().filter(x => x.parent === id).map(x => x.id).concat(EM.list().filter(x => x.career === id).map(x => x.id)).map(open).filter(Boolean);
  }
  // ton ecurie dans les autres championnats : celle de Mon Ecurie, sinon celle de tes livrees installees
  function teamOf(m) {
    const mt = m.save.myteam;
    if (mt) return { name: mt.name, color: mt.color, mate: mt.mate ? { name: mt.mate.name, number: mt.mate.number, nat: mt.mate.nat } : null };
    const p = ECURIE.proposal(ctx());
    return p ? { name: p.name, color: p.color, mate: p.mate } : { name: '', color: CATS.get(m.cat).color, mate: null };
  }

  // ---------------------------------------------------------------- voitures et calendriers
  // livree de depart : la tienne, sinon une livree de ta marque qui n'est pas celle du coequipier, sinon la premiere
  function skinFor(carId, team) {
    const car = S.content.cars[carId], c = ctx();
    const own = (c.playerSkins || []).filter(x => x.car === carId).map(x => x.skin);
    const liv = ECURIE.liveries(car, team.name, own);
    if (liv.player) return { skin: liv.player.base, own: true };
    const mates = new Set(liv.mates.flatMap(g => g.all.map(x => x.skin)));
    const all = ECURIE.standIns(car);
    if (own[0]) return { skin: own[0], own: true };
    return { skin: all.find(s => !mates.has(s)) || all[0], own: false };
  }
  function carsOf(sd, team) {
    let list;
    if (sd.level) {
      const j = (S.juniors || []).find(x => x.level === sd.level);
      list = j ? (j.variants || []).map(v => ({ car: v.car, name: v.carName, skins: (v.liveries || []).length })) : [];
    } else list = (ENDU.detect(S.content)[sd.cls] || []).map(x => ({ car: x.car, name: x.name, skins: x.skins.length }));
    const mark = team.name.toLowerCase();
    const tag = id => { const c = S.content.cars[id]; return [c.id, c.name, c.brand, (c.tags || []).join(' ')].join(' ').toLowerCase(); };
    const score = c => (c.own ? 4 : 0) + (mark && tag(c.car).includes(mark) ? 2 : 0) + (mark === 'porsche' && /protech_p9/.test(c.car) ? 2 : 0); // RSS ne nomme pas Porsche
    return list.filter(c => c.skins).map(c => Object.assign(c, skinFor(c.car, team))).map((c, i) => Object.assign(c, { preview: preview(c.car, c.skin), i }))
      .sort((a, b) => score(b) - score(a) || a.i - b.i).map(({ i, ...c }) => c);
  }
  // manches installees d'un championnat, l'annee de la partie principale
  function roundsOf(sd, year, car) {
    if (sd.level) return Modes.buildCalendar(ctx(), year, sd.level, Modes.juniorPack(ctx(), sd.level, year, car)).rounds;
    const cal = sd.cat === 'gt' ? ENDU.GT_CALENDAR : ENDU.CALENDAR, size = Object.values(COUNTS[sd.cat]).reduce((a, b) => a + b, 1);
    return cal.filter(x => TR.resolve(S.content, x.event, year, { gridSize: size })).map(x => ({ event: x.event, date: year + '-' + x.md }));
  }
  // part de la saison jouee (25, 50, 75, 100 %) : lue sur le calendrier, quel que soit l'ecran qui l'a raccourci
  function ratioOf(m) {
    let full;
    if (m.engine === 'mono') full = Modes.buildCalendar(ctx(), m.year, m.save.season.level, Modes.getPack(ctx(), m.save.season)).rounds.length;
    else full = roundsOf({ cat: m.cat }, m.year).length;
    const r = full ? Math.min(1, m.calendar.length / full) : 1, q = Math.max(0.25, Math.round(r * 4) / 4);
    return Math.abs(r - q) <= 0.08 ? q : r; // 5 courses sur 9 : la saison a ete choisie a 50 %
  }
  // wanted = [{cat, car}] -> manches de chacun : jamais deux courses le meme week-end, jamais plus de courses a cote que dans la saison
  function plan(m, wanted, kept) {
    const ratio = ratioOf(m), done = m.rounds.filter(r => !isOpen(r)).map(r => r.date).sort().pop();
    const taken = m.rounds.map(r => r.date).concat(kept.flatMap(k => k.rounds.map(r => r.date)));
    let left = m.rounds.length - kept.reduce((a, k) => a + k.rounds.length, 0);
    return wanted.map((w, i) => {
      const sd = SIDE.find(x => x.cat === w.cat);
      const rounds = roundsOf(sd, m.year, w.car).filter(r => !done || r.date > done);
      const got = choose(rounds, ratio, taken, Math.ceil(Math.max(0, left) / (wanted.length - i)));
      left -= got.length; taken.push(...got.map(r => r.date));
      return Object.assign({}, w, { sd, events: got.map(r => r.event) });
    });
  }

  // ---------------------------------------------------------------- creation
  function create(m, p, team) {
    const skin = skinFor(p.car, team).skin, st = m.engine === 'mono' ? m.save.settings : store.settings(), C = CATS.get(p.cat);
    const name = C.name + ' ' + m.year + (team.name ? ' · ' + team.name : '');
    if (!p.sd.level) {
      return EM.create({ type: 'championship', series: p.cat, career: m.id, counts: Object.assign({}, COUNTS[p.cat]), year: m.year, player: { cls: p.sd.cls, car: p.car, skin }, name, team: team.name ? team : null,
        realMinutes: 45, difficulty: st.difficulty || 92, aggression: st.aggression || 30, quali: true, practice: false, events: p.events }).id;
    }
    const c = ctx(), pack = Modes.juniorPack(c, p.sd.level, m.year, p.car);
    const rs = pack.teams.map(t => t.rating).sort((a, b) => a - b), label = team.name || 'Mon écurie';
    const mate = team.mate && { id: 'ami_' + U.slug(team.mate.name), name: team.mate.name, nat: team.mate.nat || 'FRA', number: team.mate.number || '', rating: 80, car: null, skin: null, variants: {} };
    const save = { id: U.uid('championship'), type: 'championship', parent: m.id, mate: team.mate || null, name, created: Date.now(), history: [],
      settings: RULES.applyTo(JSON.parse(JSON.stringify(st)), p.cat, store.settings()) };
    save.season = Modes.newSeason(c, { level: p.sd.level, car: p.car, year: m.year, team: 'own', seat: 0, rounds: p.events,
      cfg: { seats: Object.assign(GRID.defaultSeats(pack), { own: [null, mate ? mate.id : null] }), extraDrivers: mate ? [mate] : [] },
      extraTeam: { id: 'own', lineage: null, name: label, fullName: label, color: team.color, car: p.car, baseSkin: skin, rating: rs[Math.floor(rs.length / 2)] || 92, official: true, extra: true } });
    save.summary = o.summaryOf(save); save.card = o.cardOf(save);
    return store.save(save).id;
  }
  const sign = m => m.rounds.map(r => r.date).join();
  function add(id, list) {
    const m = main(id);
    const kept = childrenOf(id).filter(k => k.year === m.year);
    const team = teamOf(m), wanted = [];
    for (const w of Array.isArray(list) ? list : []) {
      const sd = SIDE.find(x => x.cat === w.cat);
      if (!sd || sd.cat === m.cat || kept.some(k => k.cat === sd.cat) || wanted.some(x => x.cat === sd.cat)) continue;
      const lock = locked(m, sd.cat); if (lock) throw new Error(lock);
      const cars = carsOf(sd, team), c = cars.find(x => x.car === w.car) || cars[0];
      if (c) wanted.push({ cat: sd.cat, car: c.car });
    }
    if (!wanted.length) throw new Error('Choisis au moins un championnat');
    const all = plan(m, wanted, kept), made = all.filter(p => p.events.length);
    if (!made.length) throw new Error('Plus aucun week-end libre pour ces championnats');
    for (const p of made) create(m, p, team);
    note(m);
    return all.filter(p => !p.events.length).map(p => nameOf(p.sd)); // choisis mais sans week-end libre
  }
  const nameOf = sd => (sd.cls === 'HYPERCAR' ? 'Hypercar' : sd.cat === 'sf' ? 'Formula Supreme' : CATS.get(sd.cat).name);
  function note(m) { m.save.sideSign = sign(m); if (m.engine === 'mono') store.save(m.save, true); else EM.save(m.save); }
  // saison raccourcie ou rallongee apres coup : les championnats a cote pas encore commences suivent
  function resync(m) {
    if (!m.save.sideSign || m.save.sideSign === sign(m)) return;
    const kids = childrenOf(m.id).filter(k => k.year === m.year), idle = kids.filter(k => !k.pending && k.rounds.every(r => r.status === 'pending'));
    const team = teamOf(m), carId = k => k.engine === 'mono' ? k.save.season.car : k.save.roster[0].car;
    const swap = idle.filter(k => k.engine === 'mono' || k.save.roster[0].cls === SIDE.find(x => x.cat === k.cat).cls);
    const next = plan(m, swap.map(k => ({ cat: k.cat, car: carId(k) })), kids.filter(k => !swap.includes(k)));
    next.forEach((p, i) => { if (!p.events.length) return; create(m, p, team); remove(swap[i]); });
    note(m);
  }
  const remove = k => (k.engine === 'mono' ? store.remove(k.id) : EM.remove(k.id));

  // ---------------------------------------------------------------- bonus
  function bonusOf(pos, dnf) { return dnf || !pos ? { money: 0, rep: 0 } : BONUS.find(b => pos <= b.top); }
  function settle(k, m) {
    const got = [];
    k.save.bonus = k.save.bonus || {};
    k.rounds.forEach((r, i) => {
      if (r.status !== 'done' || k.save.bonus[i]) return;
      const b = r.sim ? { money: 0, rep: 0 } : bonusOf(r.pos, r.dnf); // une course simulee ne rapporte rien
      const paid = { money: 0, rep: 0 }, label = (LABEL[k.cat] || CATS.get(k.cat).short) + ' · ' + r.name + (r.pos && !r.dnf ? ' : P' + r.pos : '');
      if (m.save.myteam) Object.assign(paid, ECURIE.sideIncome(m.save, b, label));
      else if (m.save.career && m.engine === 'mono') { const c = m.save.career; paid.rep = b.rep; c.rep = Math.min(100, (c.rep || 0) + b.rep); if (c.money != null) { paid.money = b.money; c.money = Math.round((c.money + b.money) * 100) / 100; } }
      else if (m.save.pro) { paid.rep = b.rep; m.save.pro.rep = Math.min(100, (m.save.pro.rep || 0) + b.rep); }
      k.save.bonus[i] = Object.assign(paid, { pos: r.pos });
      got.push(Object.assign({ name: r.name, sim: r.sim, dnf: r.dnf }, k.save.bonus[i]));
    });
    if (got.length) {
      if (k.engine === 'mono') store.save(k.save, true); else EM.save(k.save);
      if (m.engine === 'mono') store.save(m.save, true); else EM.save(m.save);
    }
    return got;
  }

  // ---------------------------------------------------------------- affichage
  function main(id) {
    const m = open(id);
    if (!m) throw new Error('Partie introuvable');
    if (m.parent || m.type === 'quick') throw new Error('Cette partie ne peut pas recevoir d\'autres championnats');
    return m;
  }
  const locked = (m, cat) => (m.engine === 'mono' && m.save.career && (m.save.career.rep || 0) < (NEED[cat] || 0) ? 'Il faut ' + NEED[cat] + ' de réputation (tu as ' + (m.save.career.rep || 0) + ')' : '');
  function sideView(k) {
    const C = CATS.get(k.cat), cls = k.engine === 'endu' ? ENDU.BY_ID[k.save.roster[0].cls] : null;
    let pos = null, points = 0, team = '', car = '';
    if (k.engine === 'endu') {
      const st = ENDU.standings(k.calendar)[cls.id] || [], i = st.findIndex(r => r.isPlayer), me = k.save.roster[0];
      if (i >= 0) { pos = i + 1; points = st[i].points; } team = me.team; car = me.carName || me.car;
    } else {
      const st = Modes.standings(k.save.season), i = st.drivers.findIndex(d => d.id === 'player');
      if (i >= 0 && st.done) { pos = i + 1; points = st.drivers[i].points; } team = ((k.save.season.cfg.extraTeams || [])[0] || {}).name || ''; car = ((S.content.cars[k.save.season.car]) || {}).name || '';
    }
    const n = k.rounds.find(isOpen), b = Object.values(k.save.bonus || {});
    return { id: k.id, engine: k.engine, category: k.cat, name: k.name, cls: cls && cls.id, clsLabel: cls ? cls.label : LABEL[k.cat] || C.short, color: cls ? cls.color : C.color, team, car, year: k.year, summary: (pos ? 'P' + pos + ' · ' + points + ' pts · ' : '') + k.rounds.filter(r => !isOpen(r)).length + '/' + k.rounds.length + ' courses',
      pos, points, done: k.rounds.filter(r => r.status === 'done').length, total: k.rounds.length, pending: k.pending, bonus: { money: Math.round(b.reduce((a, x) => a + x.money, 0) * 10) / 10, rep: b.reduce((a, x) => a + x.rep, 0) },
      next: n ? { name: n.name, date: n.date, flag: n.flag, round: n.round } : null, href: k.href };
  }
  const sidesOf = id => childrenOf(id).map(sideView);
  function info(id) {
    const cur = open(id);
    if (!cur) throw new Error('Partie introuvable');
    let m = cur, bonus = [];
    if (cur.parent) { m = open(cur.parent); if (!m) return { id, alone: true, sides: [], options: [], agenda: [] }; }
    if (m.type === 'quick') return { id, alone: true, sides: [], options: [], agenda: [] };
    if (m === cur) resync(m);
    const all = childrenOf(m.id);
    for (const k of all) bonus = bonus.concat(settle(k, m));
    const kids = all.filter(k => k.year === m.year), C = CATS.get(m.cat);
    const sides = kids.map(sideView);
    const line = (k, v) => k.rounds.map((r, i) => Object.assign({ id: k.id, main: k === m, cat: k.cat, label: v ? v.clsLabel : C.short, color: v ? v.color : C.color, href: k.href, bonus: (k !== m && (k.save.bonus || {})[i]) || null, first: r === k.rounds.find(isOpen) }, r));
    const agenda = line(m, null).concat(...kids.map((k, i) => line(k, sides[i]))).sort((a, b) => a.date.localeCompare(b.date));
    const next = agenda.find(a => a.first);
    if (next) next.next = true;
    const out = { id, main: { id: m.id, name: m.name, cat: m.cat, short: C.short, color: C.color, year: m.year, href: m.href, races: m.rounds.length, percent: Math.round(ratioOf(m) * 100) },
      child: m !== cur, sides, agenda, next: next || null, bonus, pays: { money: !!(m.save.myteam || (m.save.career && m.engine === 'mono' && m.save.career.money != null)), rep: !!(m.save.myteam || (m.engine === 'mono' && m.save.career) || m.save.pro) }, options: [] };
    if (m === cur && m.rounds.some(isOpen)) {
      const team = teamOf(m);
      // championnats de l'annee d'avant : proposes d'office
      const old = all.filter(k => k.year < m.year), last = Math.max(0, ...old.map(k => k.year)), again = new Set(old.filter(k => k.year === last).map(k => k.cat));
      out.team = team.name;
      out.options = SIDE.filter(sd => sd.cat !== m.cat && !kids.some(k => k.cat === sd.cat)).map(sd => {
        const cars = carsOf(sd, team), X = CATS.get(sd.cat);
        const n = cars.length ? plan(m, [{ cat: sd.cat, car: cars[0].car }], kids)[0].events.length : 0;
        return { cat: sd.cat, name: nameOf(sd), color: X.color, cars, races: n, again: again.has(sd.cat) && n > 0,
          why: !cars.length ? 'Aucune voiture installée' : locked(m, sd.cat) || (n ? '' : 'Tombe les mêmes week-ends que ta saison, ou aucun circuit libre') };
      }).sort((a, b) => !!a.why - !!b.why);
    }
    return out;
  }
  function preview2(id, list) {
    const m = main(id), kept = childrenOf(id).filter(k => k.year === m.year), team = teamOf(m);
    const w = (list || []).filter(x => SIDE.some(s => s.cat === x.cat && s.cat !== m.cat) && !kept.some(k => k.cat === x.cat)).map(x => ({ cat: x.cat, car: x.car || (carsOf(SIDE.find(s => s.cat === x.cat), team)[0] || {}).car })).filter(x => x.car);
    const p = plan(m, w, kept);
    return { races: Object.fromEntries(p.map(x => [x.cat, x.events.length])), side: p.reduce((a, x) => a + x.events.length, 0) + kept.reduce((a, k) => a + k.rounds.length, 0), main: m.rounds.length };
  }
  function drop(id, kid) {
    const k = childrenOf(id).find(x => x.id === kid);
    if (!k) throw new Error('Championnat introuvable');
    if (k.pending) throw new Error('Une course est en attente dans ce championnat');
    remove(k);
  }
  // contrat signe avec une ecurie d'endurance (carriere pilote) : memes regles de calendrier
  const eventsFor = (id, cat) => { const m = main(id); return plan(m, [{ cat }], childrenOf(id).filter(k => k.year === m.year))[0].events; };

  return { info, add, plan: preview2, drop, sidesOf, eventsFor };
};
module.exports.choose = choose;
module.exports.WEEKEND = WEEKEND;
