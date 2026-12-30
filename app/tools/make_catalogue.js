'use strict';
// Genere catalogue.json : tout le contenu que le launcher sait utiliser, lu sur le PC de reference (voitures par saison, circuits, applis).
// Sert a l'ecran « Ce qu'il te manque » chez les autres joueurs.  node tools/make_catalogue.js [cache_contenu.json]
const fs = require('fs');
const path = require('path');
const Seasons = require('../lib/seasons');
const Modes = require('../lib/modes');
const APP = path.resolve(__dirname, '..');
const cacheFile = process.argv[2] || path.join(APP, '..', 'data', 'cache_contenu.json');
const content = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
const packs = Seasons.detectSeasons(content, { playerTokens: [] });
const seasons = [];
const trackUse = {};
for (const pk of packs.filter(p => p.complete || p.officialTeams >= 6).sort((a, b) => a.year - b.year)) {
  const cars = {};
  for (const t of pk.teams.filter(t => t.official)) for (const id of [t.car].concat(t.altCars || [])) {
    const c = content.cars[id];
    if (c && !cars[id]) cars[id] = { id, name: c.name || id, team: t.name };
  }
  let cal = [];
  try { cal = Modes.buildCalendar({ content, packs, trackPrefs: {} }, pk.year, 'F1', pk, { keepMissing: true }).rounds; } catch (e) { /* */ }
  for (const r of cal) if (r.track) {
    const k = r.track + '|' + (r.layout || '');
    const tr = content.tracks[r.track];
    const lay = tr && tr.layouts[r.layout || ''];
    trackUse[k] = trackUse[k] || { id: r.track, layout: r.layout || '', name: (lay && lay.name) || r.trackName || r.track, gp: r.gp, years: [] };
    if (!trackUse[k].years.includes(pk.year)) trackUse[k].years.push(pk.year);
  }
  seasons.push({ id: pk.id, year: pk.year, label: pk.title || pk.label, cars: Object.values(cars) });
}
const apps = [
  { id: 'csp', name: 'Custom Shaders Patch (CSP)', path: 'extension/config', how: 'Content Manager > Réglages > Custom Shaders Patch' },
  { id: 'pure', name: 'Pure (météo et lumières)', path: 'extension/weather/pure', how: 'Pure, par Peter Boese (patreon / overtake.gg)' },
  { id: 'cmrt', name: 'CMRT Complete HUD', path: 'apps/lua/CMRT-Complete-HUD', how: 'CMRT Complete HUD (overtake.gg)' },
  { id: 'nuzzi_fia', name: 'Nuzzi FIA App', path: 'apps/lua/Nuzzis_FIA_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_pit', name: 'Nuzzi Pit App', path: 'apps/lua/Nuzzis_Pit_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_drs', name: 'Nuzzi FIA DRS App', path: 'apps/lua/Nuzzis_FIA_DRS_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_quali', name: 'Nuzzi Quali App', path: 'apps/lua/Nuzzis_Quali_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_start', name: 'Nuzzi Rolling Start App', path: 'apps/lua/Nuzzis_Rolling_Start_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_battery', name: 'Nuzzi AI Battery Control', path: 'apps/lua/Nuzzis_AI_Battery_Control_App', how: 'Applis de Nuzzi (overtake.gg)' },
  { id: 'nuzzi_fail', name: 'Nuzzi Mechanical Failure App', path: 'apps/lua/Nuzzis_Mechanical_Failure_App', how: 'Applis de Nuzzi (overtake.gg)' },
];
const out = { generated: new Date().toISOString().slice(0, 10), apps, seasons, tracks: Object.values(trackUse).sort((a, b) => a.name.localeCompare(b.name)) };
fs.writeFileSync(path.join(APP, 'catalogue.json'), JSON.stringify(out, null, 1));
console.log(seasons.length + ' saisons, ' + seasons.reduce((n, s) => n + s.cars.length, 0) + ' voitures, ' + out.tracks.length + ' circuits');
