'use strict';
// Presentation d'avant-course : lecture du trace des IA, calendrier par region, pneus, et la route qui ne change pas la partie
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../app/lib/presentation');

// ovale de deux lignes droites de 1000 m et deux demi-cercles de 200 m de rayon, une bosse de 10 m, au format de fast_lane.ai
function ovale() {
  const l = [];
  for (let i = 0; i < 100; i++) l.push([i * 10, 0, 0]);
  for (let i = 0; i < 63; i++) { const a = i / 63 * Math.PI; l.push([1000 + 200 * Math.sin(a), 10 * Math.sin(a), 200 - 200 * Math.cos(a)]); }
  for (let i = 0; i < 100; i++) l.push([1000 - i * 10, 0, 400]);
  for (let i = 0; i < 63; i++) { const a = i / 63 * Math.PI; l.push([-200 * Math.sin(a), 0, 200 + 200 * Math.cos(a)]); }
  const b = Buffer.alloc(16 + l.length * 20 + 4); b.writeInt32LE(7, 0); b.writeInt32LE(l.length, 4);
  l.forEach((p, i) => { p.forEach((v, k) => b.writeFloatLE(v, 16 + i * 20 + k * 4)); b.writeInt32LE(i, 32 + i * 20); });
  return b;
}
test('trace : points reguliers, longueur et virages lus dans fast_lane.ai', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-pres-')), 'fast_lane.ai');
  fs.writeFileSync(f, ovale());
  const l = P.lireLigne(f), r = P.reguliers(l, 420);
  assert.strictEqual(l.length, 326);
  assert.ok(Math.abs(r.long - 3256) < 5, String(r.long));
  const pas = r.pts.map((p, i) => { const q = r.pts[(i + 1) % 420]; return Math.hypot(q[0] - p[0], q[2] - p[2]); });
  assert.ok(Math.max(...pas) - Math.min(...pas) < 0.2, 'points a distance egale');
  assert.strictEqual(P.virages(l).length, 2);
  assert.ok(P.virages(l).every(v => v.n === ''), 'aucun numero invente');
  fs.writeFileSync(f, 'x'); assert.strictEqual(P.lireLigne(f), null, 'fichier illisible : pas de circuit, pas d\'erreur');
});
test('calendrier : la region vient de la position', () => {
  const g = (lat, lon) => P.region({ lat, lon });
  assert.deepStrictEqual([g(26, 50.5), g(40.4, 49.9), g(-37.8, 145), g(-23.7, -46.7), g(52, -1), g(25.5, 51.5)], ['Moyen-Orient', 'Europe', 'Asie et Océanie', 'Amériques', 'Europe', 'Moyen-Orient']);
});
test('pneus : gommes du Grand Prix, rien avant 2007', () => {
  const a = P.pneus(2025, 'silverstone');
  assert.deepStrictEqual(a.pneus.map(p => p.nom + p.gomme), ['Pluie', 'Inter', 'TendreC4', 'MédiumC3', 'DurC2']);
  assert.deepStrictEqual(a.gammes.filter(g => g.choisie).map(g => g.nom), ['C4', 'C3', 'C2']);
  assert.deepStrictEqual(P.pneus(2016, 'monaco').pneus.slice(2).map(p => p.nom), ['Ultra tendre', 'Super tendre', 'Tendre']);
  assert.deepStrictEqual(P.pneus(2004, 'monza').pneus, []);
});
module.exports = { ovale };

// ---- la route, avec le vrai serveur
test('route : grille complete, circuit installe, partie inchangee ; reservee a la F1', async () => {
  const cp = require('child_process'), PORT = +process.env.F1E_ESSAI_PORT || 19500 + Math.floor(Math.random() * 90), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-pres-')), base = 'http://127.0.0.1:' + PORT;
  require('./aide/faux-ac').build(path.join(tmp, 'ac'));
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  const tracks = path.join(tmp, 'ac', 'content', 'tracks'), pistes = fs.readdirSync(tracks, { recursive: true }).filter(f => f.endsWith('fast_lane.ai'));
  for (const f of pistes) {
    fs.writeFileSync(path.join(tracks, f), ovale());
    const d = path.join(tracks, path.dirname(path.dirname(f)), 'data'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'drs_zones.ini'), '[ZONE_0]\nDETECTION=0.9\nSTART=0.05\nEND=0.2\n');
    fs.writeFileSync(path.join(d, 'sections.ini'), ['Main Straight', 'Abbey', 'Copse Corner', 'Stowe', 'Club'].map((t, i) => `[SECTION_${i}]\nIN=${i / 5}\nOUT=${i / 5 + 0.1}\nTEXT=${t}\n`).join('\n'));
  }
  const srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  const api = async (p, b) => { const r = await fetch(base + '/api' + p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : {}); const j = await r.json(); assert.strictEqual(r.status, 200, p + ' ' + JSON.stringify(j)); return j; };
  try {
    for (let i = 0; i < 60; i++) { try { const h = await api('/v2/home'); if (!h.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
    const pack = (await api('/state')).packs.find(p => p.year === 2019), team = (await api('/pack/' + encodeURIComponent(pack.id))).teams[0].id;
    const save = await api('/new/championship', { packId: pack.id, team, seat: 0, settings: { format: 'race' } });
    const lu = () => fs.readdirSync(path.join(tmp, 'data'), { recursive: true }).filter(f => f.includes(save.id) && f.endsWith('.json')).map(f => fs.readFileSync(path.join(tmp, 'data', f), 'utf8')).join();
    const avant = lu(), { p } = await api('/save/' + save.id + '/presentation');
    assert.strictEqual(lu(), avant, 'regarder la presentation ne change pas la partie');
    assert.strictEqual(p.titreGrille, 'Grille de départ');
    assert.strictEqual(p.grille.length, 20);
    assert.strictEqual(p.grille.filter(g => g.me).length, 1);
    assert.strictEqual(p.circuit.pts.length, 420);
    assert.deepStrictEqual(p.circuit.virages.map(v => v.n), ['Abbey', 'Copse', 'Stowe', 'Club'], 'les noms du circuit, sans les lignes droites');
    assert.deepStrictEqual(p.circuit.drs, [[0.05, 0.2]]);
    assert.strictEqual(p.circuit.secteurs, undefined, 'secteurs inconnus : pas inventes');
    assert.strictEqual(p.calendrier.filter(c => c.moi).length, 1);
    assert.strictEqual(p.pneus.length, 5);
    assert.ok(p.circuit.infos[0].lignes.every(l => l[0] !== 'Ton record'));
    // F1E_ESSAI_PORT et F1E_GARDE (ms) : pour regarder l'ecran soi-meme
    if (process.env.F1E_GARDE) await new Promise(r => setTimeout(r, +process.env.F1E_GARDE));
  } finally { srv.kill(); }
});
