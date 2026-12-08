'use strict';
// « Ce qu'il te manque » : compare le contenu de ce PC avec celui que le launcher utilise chez Gabriel (catalogue.json)
const fs = require('fs');
const path = require('path');
let CAT = null;
function load() {
  if (CAT) return CAT;
  try { CAT = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'catalogue.json'), 'utf8')); } catch (e) { CAT = { apps: [], seasons: [], tracks: [] }; }
  return CAT;
}
const search = q => 'https://www.google.com/search?q=' + encodeURIComponent('assetto corsa ' + q + ' mod');
function missing(content, acRoot) {
  const c = load();
  const cars = (content && content.cars) || {}, tracks = (content && content.tracks) || {};
  const apps = c.apps.map(a => Object.assign({}, a, { ok: !!acRoot && fs.existsSync(path.join(acRoot, a.path)), link: search(a.name) }));
  const seasons = c.seasons.map(s => {
    const miss = s.cars.filter(x => !cars[x.id]).map(x => Object.assign({}, x, { link: search(x.name) }));
    return { id: s.id, year: s.year, label: s.label, total: s.cars.length, have: s.cars.length - miss.length, missing: miss };
  });
  const trs = c.tracks.map(t => Object.assign({}, t, { ok: !!(tracks[t.id] && tracks[t.id].layouts[t.layout || '']), link: search(t.name) }));
  const nMiss = apps.filter(a => !a.ok).length + seasons.reduce((n, s) => n + s.missing.length, 0) + trs.filter(t => !t.ok).length;
  return { generated: c.generated, apps, seasons, tracks: trs, missingCount: nMiss };
}
module.exports = { missing, load };
