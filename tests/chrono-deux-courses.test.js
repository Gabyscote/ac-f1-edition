'use strict';
// Contre-la-montre avec n'importe quelle voiture ; F2 et F3 : deux courses par week-end (la longue, puis la courte en grille inversee)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process');
const PORT = 19700 + Math.floor(Math.random() * 90);
let srv, tmp;
async function call(method, p, body) {
  const r = await new Promise((ok, ko) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok({ code: res.statusCode, body: d }));
    });
    q.on('error', ko); if (body) q.write(JSON.stringify(body)); q.end();
  });
  assert.strictEqual(r.code, 200, p + ' ' + r.body);
  return JSON.parse(r.body);
}
const get = p => call('GET', p), post = (p, b) => call('POST', p, b || {});
const lastIni = () => {
  const dir = path.join(tmp, 'data', 'courses'), f = fs.readdirSync(dir).filter(x => x.endsWith('.ini')).map(x => path.join(dir, x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  return fs.readFileSync(f, 'utf8');
};
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-chrono-'));
  const F = require('./aide/faux-ac'), ac = path.join(tmp, 'ac');
  F.build(ac); F.buildOthers(ac);
  for (const [id, name] of [['rss_formula_rss_2_v6_2024', 'Formula RSS 2 V6 2024'], ['rss_formula_rss_3_v6_2026', 'Formula RSS 3 V6 2026']]) {
    const d = path.join(ac, 'content', 'cars', id);
    fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name, brand: 'RSS', class: 'race', tags: ['formula'], year: 2024 }));
    for (let i = 0; i < 16; i++) {
      const s = path.join(d, 'skins', 'pilote_' + (i + 10)); fs.mkdirSync(s, { recursive: true });
      fs.writeFileSync(path.join(s, 'ui_skin.json'), JSON.stringify({ team: 'Team ' + 'ABCDEFGH'[i >> 1], drivername: 'Pilote ' + 'ABCDEFGHIJKLMNOP'[i] + 'ov', number: String(10 + i) }));
    }
  }
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: ac, F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { if (!(await get('/api/v2/home')).scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('contre-la-montre : une GT3, avec la livree choisie', async () => {
  const v = await post('/api/tt/car', { car: 'rss_gtm_protech_p92_f6', skin: '88_Gabriel_Roger_Porsche' });
  assert.strictEqual(v.carInfo.car, 'rss_gtm_protech_p92_f6'); assert.ok(v.carInfo.carName);
  assert.ok(v.circuits.length > 3, 'des circuits sont proposes');
  const c = v.circuits[0];
  const ev = (await post('/api/tt/launch', { track: c.track, layout: c.layout })).event;
  assert.strictEqual(ev.car, 'rss_gtm_protech_p92_f6');
  assert.match(lastIni(), /MODEL=rss_gtm_protech_p92_f6[\s\S]*SKIN=88_Gabriel_Roger_Porsche/); assert.match(lastIni(), /^CARS=1\b/m);
  await post('/api/tt/event/cancel');
});
test('contre-la-montre : l\'ancien choix par ecurie marche encore', async () => {
  const p = (await get('/api/state')).packs[0], t = (await get('/api/pack/' + encodeURIComponent(p.id))).teams[0];
  const v = await post('/api/tt/car', { packId: p.id, team: t.id, seat: 0 });
  assert.strictEqual(v.carInfo.team, t.name);
});

for (const [cat, level, car, n, top] of [['f2', 'F2', 'rss_formula_rss_2_v6_2024', 10, 10], ['f3', 'F3', 'rss_formula_rss_3_v6_2026', 12, 10]]) test(level + ' : longue course avec qualifs, puis courte en grille inversee', async () => {
  const rules = (await get('/api/v2/rules?cat=' + cat)).values;
  assert.strictEqual(rules.deuxCourses, true, 'propose d\'office');
  const pid = 'series:' + level + ':' + car, t = (await get('/api/pack/' + encodeURIComponent(pid))).teams[0];
  const s = await post('/api/new/championship', { packId: pid, team: t.id, seat: 0, settings: { deuxCourses: true, format: 'full', practiceMin: 10, qualiMin: 10 } });
  let ev = (await post('/api/save/' + s.id + '/launch')).event;
  assert.deepStrictEqual([ev.step, ev.sessions.map(x => x.type).join('')], ['gp', 'PQR']);
  const long = ev.sessions[2].laps;
  await post('/api/save/' + s.id + '/event/cancel');
  await post('/api/save/' + s.id + '/simulate');
  let f = await get('/api/save/' + s.id);
  const gp = f.season.calendar.find(r => r.results.gp).results.gp, pts = f.standings.drivers.find(d => d.id === gp.order[0].id).points;
  assert.strictEqual(f.next.step, 'sprint');
  ev = (await post('/api/save/' + s.id + '/launch')).event;
  assert.deepStrictEqual([ev.step, ev.sessions.map(x => x.type).join('')], ['sprint', 'R']); assert.ok(ev.sessions[0].laps < long);
  const grid = gp.order.map(o => o.id), want = grid.slice(0, n).reverse().concat(grid.slice(n));
  assert.strictEqual(ev.startingPosition, want.indexOf('player') + 1);
  assert.deepStrictEqual(ev.entries.filter(e => !e.isPlayer).map(e => e.id), want.filter(x => x !== 'player'));
  await post('/api/save/' + s.id + '/event/cancel');
  await post('/api/save/' + s.id + '/simulate');
  f = await get('/api/save/' + s.id);
  const sp = f.season.calendar[0].results.sprint || f.season.calendar.find(r => r.results.sprint).results.sprint, w = sp.order[0].id;
  const tot = f.standings.drivers.reduce((a, d) => a + d.points, 0);
  const sprintPts = level === 'F2' ? 39 : 55; // 10-8-6-5-4-3-2-1, ou 10 a 1
  assert.ok(Math.abs(tot - (101 + 2 + 1 + sprintPts + 1)) <= 2, 'total des points ' + tot);
  assert.strictEqual(f.next.step, 'gp'); assert.ok(w && pts >= 25);
});
