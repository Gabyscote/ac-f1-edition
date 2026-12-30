'use strict';
// Presentation d'avant-course : lecture du trace des IA, pneus et fabricants, commentateur, musiques, et la route qui ne change pas la partie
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
test('pneus : gommes du Grand Prix, rien avant 2007', () => {
  const a = P.pneus(2025, 'silverstone');
  assert.deepStrictEqual(a.pneus.map(p => p.nom + p.gomme), ['Pluie', 'Inter', 'TendreC4', 'MédiumC3', 'DurC2']);
  assert.deepStrictEqual(a.gammes.filter(g => g.choisie).map(g => g.nom), ['C4', 'C3', 'C2']);
  assert.deepStrictEqual(P.pneus(2016, 'monaco').pneus.slice(2).map(p => p.nom), ['Ultra tendre', 'Super tendre', 'Tendre']);
  assert.deepStrictEqual(P.pneus(2004, 'monza').pneus, []);
});
test('fabricant et nom de chaque championnat, selon l\'annee', () => {
  const M = require('../app/lib/donnees/marques');
  assert.deepStrictEqual([['F1', 2025], ['F1', 2009], ['F1', 2005], ['HYPERCAR', 2025], ['GT3', 2025], ['FE', 2023], ['SF', 2025]].map(x => M.fabricant(...x)), ['Pirelli', 'Bridgestone', '', 'Michelin', 'Goodyear', 'Hankook', 'Yokohama']);
  assert.strictEqual(M.nom('F1').a + ' ' + M.nom('F1').b, 'F1 Grand Prix'); assert.strictEqual(M.nom('endurance').a, 'Endurance');
});
test('commentateur : ne dit que ce qui est connu', () => {
  const { textes } = require('../app/lib/commentaire'), g = [1, 2, 3, 4, 5].map(pos => ({ pos, name: 'Pilote ' + pos, team: 'Ecurie ' + pos, me: pos === 4 }));
  const d = { gp: 'Grand Prix de Monaco', manche: 8, circuit: { name: 'Monaco' }, pneus: [], grille: g, lignes: P.lignes(g) }, t = textes(d);
  assert.deepStrictEqual(d.lignes, [[4], [3, 2], [1, 0]], 'du fond vers la pole'); assert.deepStrictEqual(P.lignes(Array.from({ length: 30 }))[9], [2, 1, 0]);
  assert.strictEqual(t.circuit, undefined); assert.strictEqual(t.pneus, undefined);
  assert.match(t.titre, /pour le Grand Prix de Monaco ! Huitième manche/);
  assert.strictEqual(t.lignes.length, 3); assert.match(t.lignes[0], /En cinquième position, Pilote 5/); assert.match(t.lignes[2], /première ligne : Pilote 2, et en pole position, Pilote 1 !$/);
  assert.match(textes(Object.assign({}, d, { lignes: [[2, 1, 0]] })).lignes[0], /^En troisième position, Pilote 3\. Deuxième, Pilote 2\. Et en pole position, Pilote 1 !$/);
});
test('musiques du joueur : celles de son dossier, sinon celle du launcher', () => {
  const M = require('../app/lib/musiques'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-mus-'));
  assert.strictEqual(M.avant(d).url, 'presentation/musique.mp3'); assert.strictEqual(M.fin(d), null); assert.strictEqual(M.fichier(d, '../x'), null);
  fs.mkdirSync(path.join(d, 'musique')); fs.writeFileSync(path.join(d, 'musique', 'avant-course.mp3'), 'x'); fs.writeFileSync(path.join(d, 'musique', 'fin-de-course.mp3'), 'x'); fs.writeFileSync(path.join(d, 'musique', 'musique.json'), '{"grille":105.6,"boucle":[141.6,180]}');
  assert.deepStrictEqual(M.avant(d), { url: '/musique-perso/avant-course', grille: 105.6, boucle: [141.6, 180] });
  assert.strictEqual(M.jeu(d, { musicVol: 0 }).musiqueVol, 0); assert.ok(M.jeu(d, {}).musiqueFin.endsWith('fin-de-course.mp3'));
});
test('photos : la photo detouree en pleine taille, sinon l\'image livree avec la voiture', () => {
  const { photo } = require('../app/lib/photogrille'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-pho-')), dos = path.join(d, 'acrender', 'auto', 'bleue');
  assert.deepStrictEqual(photo(d, 'auto', 'bleue'), { image: '/img/car/auto/bleue/preview.jpg?pleine=1' });
  fs.mkdirSync(dos, { recursive: true }); for (const f of ['000.jpg', '000_a.jpg']) fs.writeFileSync(path.join(dos, f), 'x'); fs.writeFileSync(path.join(dos, 'meta.json'), '{"detour":true}');
  const p = photo(d, 'auto', 'bleue'); assert.match(p.image, /^\/img\/acrender\/auto\/bleue\/000\.jpg\?v=\d+$/); assert.match(p.fond, /000_a\.jpg/);
  assert.deepStrictEqual(photo(d, 'auto', 'repeinte', 'bleue'), p, 'livree repeinte au lancement : la photo de celle d\'origine');
});
test('virages : accents lus dans les deux ecritures', () => {
  const T = require('../app/lib/tours'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-vir-')), dos = path.join(d, 'content', 'tracks', 'rbr', 'data'); fs.mkdirSync(dos, { recursive: true });
  for (const e of ['utf8', 'latin1']) { fs.writeFileSync(path.join(dos, 'sections.ini'), '[SECTION_0]\nIN=0.1\nOUT=0.2\nTEXT=Würth\n', e); assert.strictEqual(T.readTurns(d, 'rbr', '')[0].name, 'Würth', e); }
});
test('week-end : le jeu appelle, le launcher joue, le jeu reprend', () => {
  const G = require('../app/lib/grilleenjeu'); assert.strictEqual(G.appel(), null); assert.strictEqual(G.jeu({ etat: 1 }).phase, 'fini');
  assert.strictEqual(G.jeu({ ordre: [2, 0, 1] }).phase, 'appel'); const a = G.appel(); assert.deepStrictEqual(a.ordre, [2, 0, 1]);
  assert.strictEqual(G.launcher({ id: a.id - 1, phase: 'joue' }).ok, false); assert.ok(G.launcher({ id: a.id, phase: 'joue' }).ok); assert.strictEqual(G.appel(), null, 'une seule fois');
  assert.strictEqual(G.jeu({ etat: 1 }).phase, 'joue'); G.launcher({ id: a.id, phase: 'fini' }); assert.strictEqual(G.jeu({ etat: 1 }).phase, 'fini');
  G.jeu({ ordre: [0] }); G.jeu({ abandon: 1 }); assert.strictEqual(G.appel(), null, 'passee dans le jeu');
  assert.deepStrictEqual(P.parOrdre([2, 9, 0, 2], ['a', 'b', 'c']), ['c', 'a', 'b'], 'voiture de securite ignoree, oubliee remise a la fin');
});
module.exports = { ovale };

// ---- la route, avec le vrai serveur
test('route : grille complete, circuit installe, partie inchangee ; endurance aussi', async () => {
  const cp = require('child_process'), PORT = +process.env.F1E_ESSAI_PORT || 19500 + Math.floor(Math.random() * 90), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-pres-')), base = 'http://127.0.0.1:' + PORT;
  require('./aide/faux-ac').build(path.join(tmp, 'ac'));
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA'), { recursive: true });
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
    assert.strictEqual(p.fabricant, 'Pirelli'); assert.strictEqual(p.marque.b, 'Grand Prix'); assert.ok(p.pneus.every(x => x.marque === 'Pirelli')); assert.strictEqual(p.voix.lignes.length, 10);
    assert.strictEqual((await fetch(base + '/musique-perso/avant-course')).status, 404); assert.strictEqual((await fetch(base + '/commentaire/x.wav')).status, 404);
    assert.strictEqual(p.pneus.length, 5);
    assert.ok(p.circuit.infos[0].lignes.every(l => l[0] !== 'Ton record'));
    // week-end : rien avant les essais ni les qualifs ; la course, demandee par le jeu, avec la vraie grille
    const we = await api('/new/championship', { packId: pack.id, team, seat: 0, settings: { format: 'qr' } });
    assert.deepStrictEqual((await api('/save/' + we.id + '/presentation')).p, { plusTard: true });
    await api('/save/' + we.id + '/launch', {}); const noms = (await api('/save/' + we.id + '/event')).event.entries.map(e => e.name), ordre = noms.map((x, i) => i).reverse();
    const q = (await api('/save/' + we.id + '/presentation?ordre=' + ordre.join(','))).p; assert.deepStrictEqual(q.grille.map(g => g.name), noms.slice().reverse()); assert.strictEqual(q.seance, 'Course'); assert.strictEqual(q.titreGrille, 'Grille de départ');
    assert.match(fs.readFileSync(path.join(tmp, 'ac', 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_ia.ini'), 'utf8'), /^PRESENTATION=1/m);
    // F1E_ESSAI_PORT et F1E_GARDE (ms) : pour regarder l'ecran soi-meme
    if (process.env.F1E_GARDE) await new Promise(r => setTimeout(r, +process.env.F1E_GARDE));
  } finally { srv.kill(); }
});
