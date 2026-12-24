'use strict';
// Courses a cote : plusieurs championnats dans une saison, sans deux courses le meme week-end, avec bonus pour la partie principale
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const { choose, WEEKEND } = require('../app/lib/v2/a-cote');

test('choix des manches : week-ends libres, part de la saison, plafond', () => {
  const r = ['03-01', '03-08', '04-05', '05-03', '06-07'].map(d => ({ event: d, date: '2025-' + d }));
  assert.deepStrictEqual(choose(r, 1, ['2025-03-09'], 99).map(x => x.event), ['03-01', '04-05', '05-03', '06-07']);
  assert.strictEqual(choose(r, 0.5, [], 99).length, 3);
  assert.strictEqual(choose(r, 1, [], 2).length, 2);
  assert.deepStrictEqual(choose(r, 1, r.map(x => x.date), 9), [], 'aucun week-end libre');
  assert.deepStrictEqual(choose(r, 1, [], 0), []);
});

const PORT = 19400 + Math.floor(Math.random() * 90);
let srv, tmp;
function req(method, p, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* */ } ok({ code: res.statusCode, body: d, json: j }); });
    });
    r.on('error', ko); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const call = async (m, p, b) => { const r = await req(m, p, b); assert.strictEqual(r.code, 200, p + ' ' + r.body); return r.json; };
const get = p => call('GET', p), post = (p, b) => call('POST', p, b || {});
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cote-'));
  const F = require('./aide/faux-ac');
  F.build(path.join(tmp, 'ac')); F.buildOthers(path.join(tmp, 'ac'));
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

const newTeam = async format => { const p = (await get('/api/ecurie/proposition')).packs[0];
  return post('/api/new/myteam', { packId: p.id, teamName: 'Porsche', color: '#d5001c', chassisCar: p.livery.car, liverySkin: p.livery.skin, customMate: { name: 'Samuel Vérel', number: '8' }, level: 'normal', format, settings: { format: 'race' } }); };
const apart = agenda => { const d = agenda.map(a => Date.parse(a.date) / 864e5); for (let i = 1; i < d.length; i++) assert.ok(d[i] - d[i - 1] > WEEKEND || agenda[i].id === agenda[i - 1].id, agenda[i - 1].name + ' / ' + agenda[i].name); };

test('Mon Ecurie : F1, GT, Hypercar, Formula E et Supreme dans une saison, avec Porsche et Samuel', async () => {
  const s = await newTeam(100), U = '/api/v2/a-cote/' + s.id;
  let i = await get(U);
  assert.deepStrictEqual(i.sides, []);
  const opt = c => i.options.find(x => x.cat === c);
  assert.strictEqual(opt('gt').cars[0].car, 'rss_gtm_protech_p92_f6');
  assert.strictEqual(opt('endurance').cars[0].car, 'rss_mph_protech_p96_v8');
  assert.strictEqual(opt('fe').cars[0].car, 'formula_e_gen4', 'la voiture qui a ta livree d\'abord');
  assert.strictEqual(opt('f2').why, 'Aucune voiture installée');
  const cats = ['gt', 'endurance', 'sf', 'fe'].map(cat => ({ cat })), plan = await post(U + '/plan', { cats });
  i = await post(U, { cats });
  const races = i.agenda.filter(a => !a.main).length;
  assert.strictEqual(races, plan.side, 'le total annonce est le bon');
  assert.ok(races > 0 && races <= s.season.calendar.length, 'pas plus de courses a cote que dans la saison');
  apart(i.agenda);
  assert.strictEqual(i.agenda.filter(a => a.next).length, 1);
  assert.strictEqual((await req('POST', U, { cats })).code, 400, 'deja dans la saison');
  for (const p of i.sides) {
    if (p.engine === 'endu') {
      const e = await get('/api/v2/endurance/save/' + p.id), mate = e.roster.filter(x => x.mate);
      assert.strictEqual(e.roster[0].team, 'Porsche');
      assert.strictEqual(e.roster.filter(x => /V[ée]rel/.test(x.name)).length, 1);
      assert.strictEqual(mate.length, 1); assert.strictEqual(mate[0].name, 'Samuel Vérel'); assert.strictEqual(mate[0].car, e.roster[0].car);
      if (p.category === 'gt') { assert.strictEqual(e.roster[0].skin, '88_Gabriel_Roger_Porsche'); assert.strictEqual(mate[0].skin, '08_Samuel_Verel_Porsche'); }
      assert.strictEqual(e.roster.filter(x => /Porsche$/.test(x.skin)).length, p.category === 'gt' ? 2 : 0, 'aucun adversaire avec tes livrees');
    } else {
      const ev = (await post('/api/save/' + p.id + '/launch')).event, me = ev.entries.find(x => x.isPlayer), mate = ev.entries.find(x => x.name === 'Samuel Vérel');
      assert.strictEqual(me.skin, '88_Gabriel_Roger_Porsche'); assert.strictEqual(mate.skin, '08_Samuel_Verel_Porsche');
      assert.strictEqual(ev.entries.filter(x => /V[ée]rel/.test(x.name)).length, 1, p.category + ' : Samuel une seule fois');
      assert.deepStrictEqual(ev.entries.filter(x => /Porsche/.test(x.skin) && !x.isPlayer && x !== mate).map(x => x.name), [], p.category + ' : ses livrees pour lui seul');
      assert.ok(ev.entries.length > 10); assert.strictEqual(new Set(ev.entries.map(x => x.name)).size, ev.entries.length);
      await post('/api/save/' + p.id + '/event/cancel');
    }
  }
});

test('bonus : une course jouee paie une seule fois, une course simulee ne paie pas, le classement F1 ne bouge pas', async () => {
  const s = await newTeam(100), U = '/api/v2/a-cote/' + s.id;
  let i = await post(U, { cats: [{ cat: 'gt' }, { cat: 'sf' }] });
  const gt = i.sides.find(p => p.category === 'gt'), sf = i.sides.find(p => p.category === 'sf'), before = (await get('/api/save/' + s.id));
  // course de GT gagnee : resultat ecrit dans la partie, comme apres le jeu
  const f = path.join(tmp, 'data', 'endurance', fs.readdirSync(path.join(tmp, 'data', 'endurance')).find(x => x.includes(gt.id.replace(/[^a-z0-9]+/gi, '_')) || x.startsWith(gt.id)));
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.calendar[0].status = 'done'; j.calendar[0].results = { race: [Object.assign({}, j.roster[0], { posClass: 1, pos: 1, points: 25 })] };
  fs.writeFileSync(f, JSON.stringify(j));
  i = await get('/api/v2/a-cote/' + gt.id);
  assert.strictEqual(i.child, true); assert.strictEqual(i.main.id, s.id);
  assert.strictEqual(i.bonus.length, 1); assert.ok(i.bonus[0].money > 0 && i.bonus[0].rep === 2);
  const after = await get('/api/save/' + s.id);
  assert.ok(Math.abs(after.myteam.budget - before.myteam.budget - i.bonus[0].money) < 0.01);
  assert.deepStrictEqual(after.standings, before.standings);
  assert.strictEqual((await get(U)).bonus.length, 0, 'paye une seule fois');
  await post('/api/save/' + sf.id + '/simulate');
  i = await get(U);
  assert.strictEqual(i.bonus[0].money, 0); assert.strictEqual((await get('/api/save/' + s.id)).myteam.budget, after.myteam.budget);
  // retirer un championnat
  i = await post(U + '/retirer', { id: sf.id });
  assert.deepStrictEqual(i.sides.map(p => p.category), ['gt']);
});

test('format 50 % : les autres championnats suivent, aussi quand il change avant le depart', async () => {
  const full = await newTeam(100), half = await newTeam(50);
  const a = await post('/api/v2/a-cote/' + full.id, { cats: [{ cat: 'gt' }] }), b = await post('/api/v2/a-cote/' + half.id, { cats: [{ cat: 'gt' }] });
  assert.strictEqual(a.main.percent, 100); assert.strictEqual(b.main.percent, 50);
  assert.ok(b.sides[0].total <= half.season.calendar.length && b.sides[0].total <= Math.round(8 * 0.5));
  apart(b.agenda);
  // la saison passe de 100 a 25 % avant la premiere course : la GT raccourcit aussi
  await post('/api/save/' + full.id + '/reconfigure', { format: 25 });
  const c = await get('/api/v2/a-cote/' + full.id);
  assert.strictEqual(c.main.percent, 25); assert.strictEqual(c.sides.length, 1); assert.ok(c.sides[0].total < a.sides[0].total); apart(c.agenda);
});

test('plus de week-end libre : le championnat ecarte est annonce', async () => {
  const s = await newTeam(25), U = '/api/v2/a-cote/' + s.id, cats = ['gt', 'endurance', 'sf', 'fe'].map(cat => ({ cat }));
  const p = await post(U + '/plan', { cats }), none = Object.keys(p.races).filter(k => !p.races[k]);
  const i = await post(U, { cats });
  assert.ok(none.length > 0); assert.strictEqual((i.left || []).length, none.length); assert.strictEqual(i.sides.length, 4 - none.length);
});
test('livree d\'attente : une vraie equipe avant une livree d\'essai', () => {
  const E = require('../app/lib/ecurie'), skins = {};
  for (const id of ['#55_DinamicGT_Test', '#12_Team_X', '#911_Manthey_Grello', '_sauvegarde']) skins[id] = { id };
  assert.deepStrictEqual(E.standIns({ skins }), ['#911_Manthey_Grello', '#12_Team_X', '#55_DinamicGT_Test']);
});

test('saison principale en GT, avec de la Formula E a cote', async () => {
  const g = await post('/api/v2/endurance/new', { type: 'championship', series: 'gt', counts: { GT3: 10 }, player: { cls: 'GT3', car: 'rss_gtm_protech_p92_f6', skin: '88_Gabriel_Roger_Porsche' } });
  const i = await post('/api/v2/a-cote/' + g.id, { cats: [{ cat: 'fe' }] });
  assert.strictEqual(i.main.cat, 'gt'); assert.strictEqual(i.sides[0].category, 'fe'); assert.strictEqual(i.sides[0].team, 'Porsche');
  assert.ok(!i.options.some(x => x.cat === 'gt')); apart(i.agenda);
});
