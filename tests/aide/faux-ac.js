'use strict';
// Fausse installation d'Assetto Corsa pour les tests de Mon Ecurie : deux saisons mono-voiture, avec les livrees Porsche du joueur et de son ami.
const fs = require('fs');
const path = require('path');
const TEAMS = { 2019: ['Mercedes', 'Ferrari', 'Red Bull', 'McLaren', 'Renault', 'Toro Rosso', 'Racing Point', 'Alfa Romeo', 'Haas', 'Williams'],
  2020: ['Mercedes', 'Red Bull', 'McLaren', 'Racing Point', 'Renault', 'Ferrari', 'AlphaTauri', 'Alfa Romeo', 'Haas', 'Williams'] };
const TRACKS = [['melbourne', 'ks_melbourne'], ['suzuka', 'suzuka'], ['spa', 'spa'], ['monza', 'monza'], ['nurburgring', 'ks_nurburgring'], ['hockenheim', 'hockenheim']];
function skin(dir, id, ui, img) {
  const d = path.join(dir, 'skins', id);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'ui_skin.json'), JSON.stringify(ui));
  if (img) fs.writeFileSync(path.join(d, 'preview.jpg'), img(id));
}
// voitures des autres championnats : mine = livrees du joueur et de Hugo deja posees
const OTHERS = [['rss_formula_rss_supreme_25', 'Formula RSS Supreme 25', 2025, ['formula'], 10, true], ['formula_e_gen4', 'Formula E Gen4', 2026, ['formula'], 1, true], ['vrc_formula_lithium_2023_csp', 'Formula Lithium 2023', 2023, ['formula'], 20, false],
  ['rss_mph_protech_p96_v8', 'Protech P96 V8', 2023, ['lmdh', 'race'], 7, false], ['rss_gtm_protech_p92_f6', 'GT-M Protech P92 F6', 2023, ['gt3', 'race'], 20, true], ['ferrari_296_gt3', 'Ferrari 296 GT3', 2023, ['gt3', 'race'], 6, false]];
const MORE_TRACKS = ['barcelona', 'zandvoort', 'fuji', 'monaco', 'mexico', 'losail', 'silverstone', 'imola', 'shanghai', 'valencia', 'cota'];
function buildOthers(root, img) {
  for (const [id, name, year, tags, n, mine] of OTHERS) {
    const d = path.join(root, 'content', 'cars', id);
    fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name, brand: 'RSS', class: 'race', tags, year }));
    for (let i = 0; i < n; i++) skin(d, 'equipe_' + (i + 10), { team: 'Team ' + 'ABCDEFGHIJ'[i >> 1], drivername: 'Pilote ' + 'ABCDEFGHIJKLMNOPQRST'[i] + 'ov', number: String(10 + i) }, img);
    if (mine) { skin(d, '88_Alex_Martin_Porsche', { team: 'Porsche', drivername: 'Alex Martin', number: '88' }, img); skin(d, '08_Hugo_Durand_Porsche', { team: 'Porsche', drivername: 'Hugo Durand', number: '8' }, img); }
  }
  tracks(root, MORE_TRACKS.map(c => [c, c]), '60');
}
function build(root, img) {
  // le joueur s'est deja presente : ses livrees sont reconnues a son nom
  const data = path.join(root, '..', 'data');
  fs.mkdirSync(data, { recursive: true });
  if (!fs.existsSync(path.join(data, 'profile.json'))) fs.writeFileSync(path.join(data, 'profile.json'), JSON.stringify({ name: 'Alex Martin', number: 88, nat: 'FRA', tokens: ['martin'], accueil: true }));
  for (const y of [2019, 2020]) {
    const d = path.join(root, 'content', 'cars', 'rss_formula_hybrid_' + y);
    fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name: 'Formula Hybrid ' + y, brand: 'RSS', class: 'race', tags: ['formula'], year: y }));
    TEAMS[y].forEach((t, i) => { for (const k of [0, 1]) skin(d, t.replace(/ /g, '') + '_' + (20 + i * 2 + k), { team: t, drivername: 'Pilote ' + 'ABCDEFGHIJ'[i] + 'xyz'[k] + 'ov', number: String(20 + i * 2 + k), skinname: t }, img); });
    const me = { team: 'Porsche', drivername: 'Alex Martin', number: '88' }, sam = { team: 'Porsche', drivername: 'Hugo Durand', number: '8' };
    skin(d, '88_Alex_Martin_Porsche', Object.assign({ skinname: 'Porsche 88' }, me), img);
    skin(d, '08_Hugo_Durand_Porsche', Object.assign({ skinname: 'Porsche 8' }, sam), img);
    skin(d, '88_Alex_Martin_Porsche_Suzuka', Object.assign({ skinname: 'Sakura' }, me), img);
    skin(d, '08_Hugo_Durand_Porsche_Suzuka', Object.assign({ skinname: 'Sakura 8' }, sam), img);
    skin(d, '88_Alex_Martin_Porsche_Germany', Object.assign({ skinname: 'Allemagne' }, me), img);
    skin(d, '_a_supprimer_doublon_88_Porsche', me, img);
  }
  tracks(root, TRACKS, '30');
}
function tracks(root, list, pits) {
  const CI = require('../../app/lib/donnees/circuits');
  for (const [c, id] of list) {
    const want = ((CI.circuit(c) || {}).tracks || [])[0] || [id, null];
    const d = path.join(root, 'content', 'tracks', want[0]), lay = want[1] || '';
    fs.mkdirSync(path.join(d, 'ui', lay), { recursive: true });
    fs.mkdirSync(path.join(d, lay, 'ai'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', lay, 'ui_track.json'), JSON.stringify({ name: c, length: String(Math.round((CI.circuit(c).km || 5) * 1000)), pitboxes: pits, country: 'X' }));
    fs.writeFileSync(path.join(d, lay, 'ai', 'fast_lane.ai'), 'x');
  }
}
module.exports = { build, buildOthers };
