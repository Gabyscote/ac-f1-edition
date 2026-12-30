'use strict';
// Salon multijoueur : les places d'un serveur en ligne (voiture par voiture, libre ou prise), et l'entree sur le serveur avec une voiture precise.
// Le jeu ne permet pas de changer de voiture en restant en piste : on quitte, on choisit une autre place ici, et on revient sur le meme serveur.
const http = require('http');
const path = require('path');
const U = require('./util');

// etat du serveur, publie par l'outil de partage (port 8050)
function lire(ip, port) {
  return new Promise((ok, ko) => {
    const loin = () => ko(new Error('Le serveur ne répond pas (PC de l\'hôte éteint, serveur arrêté, ou pas connecté à Tailscale ?)'));
    const r = http.get({ host: ip, port, path: '/api/details', timeout: 6000 }, res => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', d => { b += d; if (b.length > 5e6) r.destroy(); });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { /* serveur en cours de demarrage */ } j && Array.isArray(j.cars) ? ok(j) : loin(); });
      res.on('close', loin);
    });
    r.on('timeout', () => r.destroy());
    r.on('error', loin);
  });
}

// une ligne par modele : { car, name, installed, n, free, skins (places libres d'abord), drivers }
function places(details, content) {
  const C = (content && content.cars) || {}, T = (content && content.tracks) || {};
  const slots = ((details.players || {}).Cars || []).filter(s => s.Model);
  const by = new Map(details.cars.map(id => [id, { car: id, name: C[id] ? C[id].name : id, installed: !!C[id], n: 0, free: 0, skins: [], drivers: [] }]));
  for (const s of slots) {
    const g = by.get(s.Model); if (!g) continue;
    g.n++;
    if (s.IsConnected) { g.drivers.push(s.DriverName || 'Pilote'); g.skins.push(s.Skin); } else g.skins.splice(g.free++, 0, s.Skin);
  }
  // « piste-trace » : trackBase n'est donne que si le circuit a plusieurs traces
  // AssettoServer met devant la version de CSP demandee : « csp/2651/../piste »
  const nu = x => String(x || '').replace(/^csp\/\d+\/(?:.*\/)?/, '');
  const full = nu(details.track), track = nu(details.trackBase) || full;
  const layout = full !== track && full.startsWith(track + '-') ? full.slice(track.length + 1) : '';
  const L = T[track] && T[track].layouts[layout];
  return { track, layout, trackName: L ? L.name : track, trackInstalled: !!L, cars: [...by.values()], total: slots.length, connected: slots.filter(s => s.IsConnected).length };
}

// race.ini d'une entree en ligne ; base : le race.ini en place (options du joueur gardees)
function raceIni(o) { // { base, ip, port, httpPort, serverName, password, car, skin, track, layout, name, nat, guid }
  const ini = {}, base = o.base || {};
  for (const [s, kv] of Object.entries(base)) if (!/^(CAR_\d+|SESSION_\d+|RACE|REMOTE|REPLAY|BENCHMARK|RESTART|GHOST_CAR|__PREVIEW_GENERATION)$/.test(s)) ini[s] = kv;
  for (const s of ['REPLAY', 'BENCHMARK', 'RESTART', '__PREVIEW_GENERATION']) ini[s] = { ACTIVE: 0 };
  ini.GHOST_CAR = { RECORDING: 0, PLAYING: 0, SECONDS_ADVANTAGE: 0, LOAD: 0, FILE: '', ENABLED: 0 };
  const name = String(o.name || 'Pilote').replace(/[\r\n]/g, ' ');
  ini.REMOTE = { ACTIVE: 1, SERVER_IP: o.ip, SERVER_PORT: o.port, SERVER_NAME: String(o.serverName || '').replace(/[\r\n]/g, ' '), SERVER_HTTP_PORT: o.httpPort, REQUESTED_CAR: o.car, NAME: name, TEAM: '', GUID: o.guid || '', PASSWORD: o.password || '' };
  // fonctions de CSP annoncees par le serveur : CSP les renvoie a l'entree, et AssettoServer refuse le joueur sans elles
  const fonctions = (Array.isArray(o.features) ? o.features : []).filter(x => /^[\w.:-]+$/.test(x));
  if (fonctions.length) ini.REMOTE.__FEATURES = fonctions.join(',');
  ini.RACE = { TRACK: o.track, CONFIG_TRACK: o.layout || '', MODEL: o.car, MODEL_CONFIG: '', SKIN: o.skin || '', CARS: 1, AI_LEVEL: 100, FIXED_SETUP: 0, PENALTIES: 1, DRIFT_MODE: 0, RACE_LAPS: 0, JUMP_START_PENALTY: 0 };
  ini.CAR_0 = { SETUP: '', SKIN: o.skin || '', MODEL: '-', MODEL_CONFIG: '', BALLAST: 0, RESTRICTOR: 0, DRIVER_NAME: name, NATIONALITY: '', NATION_CODE: o.nat || '' };
  return U.writeIni(ini);
}

/*
 entrer(o) : lance le jeu directement sur le serveur, avec la voiture choisie.
 o : { code: { ip, port, pw }, car, content, profile, acRoot, docsAc, cm: () => ouvre la partie dans Content Manager, avant: () => volant, graphismes… }
 Si le jeu ne s'ouvre pas ou plante au chargement, Content Manager prend le relais.
*/
async function entrer(o) {
  const Game = require('./game'), Direct = require('./direct'), Steam = require('./steam');
  if (await Game.isAcRunningAsync()) throw new Error('Quitte d\'abord la piste (Échap, puis Quitter), puis choisis ta nouvelle voiture.');
  const d = await lire(o.code.ip, o.code.port), p = places(d, o.content);
  const g = p.cars.find(c => c.car === o.car);
  if (!g) throw new Error('Cette voiture n\'est pas sur le serveur');
  if (!g.installed || !p.trackInstalled) throw new Error((g.installed ? 'Il te manque le circuit' : 'Il te manque cette voiture') + ' : passe par « Content Manager » pour le télécharger.');
  if (!g.free) throw new Error('Plus de place libre avec cette voiture');
  await o.avant(o.car);
  require('./apps').rendreCircuits(o.acRoot); // le serveur refuse un circuit modifie
  const f = path.join(o.docsAc, 'cfg', 'race.ini');
  const txt = raceIni({ base: U.readIni(f), ip: o.code.ip, port: d.tport || d.port || 9600, httpPort: d.cport || 8081, serverName: d.name, features: d.features, password: o.code.pw, car: o.car, skin: g.skins[0],
    track: p.track, layout: p.layout, name: (o.profile || {}).name, nat: (o.profile || {}).nat, guid: await Steam.guid() });
  if (process.env.F1E_NO_LAUNCH === '1' || process.platform !== 'win32') return { ok: true, simulated: true, ini: txt };
  Direct.ecrireCourse(o.docsAc, txt);
  Steam.launch(() => Direct.suivre({ acRoot: o.acRoot, docsAc: o.docsAc, repli: o.cm }, { running: Game.isAcRunningAsync })
    .then(etat => { if (etat === 'fini') fermer(f); }).catch(e => console.error('Entrée sur le serveur', e.message)));
  return { ok: true };
}
// une fois sorti : la prochaine course ouverte avec ce fichier ne doit pas repartir sur le serveur
function fermer(f) {
  const V = require('./volant'), fs = require('fs');
  try { fs.writeFileSync(f, V.poser(V.poser(fs.readFileSync(f, 'latin1'), 'REMOTE', 'ACTIVE', 0), 'REMOTE', 'PASSWORD', ''), 'latin1'); } catch (e) { /* */ }
}

module.exports = { lire, places, raceIni, entrer, fermer };
