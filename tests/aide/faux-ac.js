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
function build(root, img) {
  const CI = require('../../app/lib/data/circuits');
  for (const y of [2019, 2020]) {
    const d = path.join(root, 'content', 'cars', 'rss_formula_hybrid_' + y);
    fs.mkdirSync(path.join(d, 'ui'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', 'ui_car.json'), JSON.stringify({ name: 'Formula Hybrid ' + y, brand: 'RSS', class: 'race', tags: ['formula'], year: y }));
    TEAMS[y].forEach((t, i) => { for (const k of [0, 1]) skin(d, t.replace(/ /g, '') + '_' + (20 + i * 2 + k), { team: t, drivername: 'Pilote ' + 'ABCDEFGHIJ'[i] + 'xyz'[k] + 'ov', number: String(20 + i * 2 + k), skinname: t }, img); });
    const me = { team: 'Porsche', drivername: 'Gabriel Roger', number: '88' }, sam = { team: 'Porsche', drivername: 'Samuel Vérel', number: '8' };
    skin(d, '88_Gabriel_Roger_Porsche', Object.assign({ skinname: 'Porsche 88' }, me), img);
    skin(d, '08_Samuel_Verel_Porsche', Object.assign({ skinname: 'Porsche 8' }, sam), img);
    skin(d, '88_Gabriel_Roger_Porsche_Suzuka', Object.assign({ skinname: 'Sakura' }, me), img);
    skin(d, '08_Samuel_Verel_Porsche_Suzuka', Object.assign({ skinname: 'Sakura 8' }, sam), img);
    skin(d, '88_Gabriel_Roger_Porsche_Germany', Object.assign({ skinname: 'Allemagne' }, me), img);
    skin(d, '_a_supprimer_doublon_88_Porsche', me, img);
  }
  for (const [c, id] of TRACKS) {
    const want = ((CI.circuit(c) || {}).tracks || [])[0] || [id, null];
    const d = path.join(root, 'content', 'tracks', want[0]), lay = want[1] || '';
    fs.mkdirSync(path.join(d, 'ui', lay), { recursive: true });
    fs.mkdirSync(path.join(d, lay, 'ai'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ui', lay, 'ui_track.json'), JSON.stringify({ name: c, length: String(Math.round((CI.circuit(c).km || 5) * 1000)), pitboxes: '30', country: 'X' }));
    fs.writeFileSync(path.join(d, lay, 'ai', 'fast_lane.ai'), 'x');
  }
}
module.exports = { build };
