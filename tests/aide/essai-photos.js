'use strict';
// Essai des photos dans le vrai jeu, sans toucher au launcher installe ni aux apercus des livrees (a lancer a la main, sous Windows, jeu ferme) :
//   node tests/aide/essai-photos.js <dossier resultat> <config.json du launcher ou -> '{"attente":0.8,"lampes":0}' voiture/livree voiture/livree...
// Les reglages, les photos et les couleurs vont dans le dossier resultat ; temps.json donne les durees.
const fs = require('fs'), path = require('path');
const [, , sortie, vraiData, reglage, ...choix] = process.argv;
fs.mkdirSync(sortie, { recursive: true });
if (vraiData && vraiData !== '-') for (const f of fs.readdirSync(vraiData)) if (/\.json$/.test(f) && !/acrender_index|photos_temps/.test(f) && !fs.existsSync(path.join(sortie, f))) fs.copyFileSync(path.join(vraiData, f), path.join(sortie, f));
process.env.F1E_DATA = path.resolve(sortie);
const app = path.join(__dirname, '..', '..', 'app', 'lib');
require(path.join(app, 'serveur', 'contenu')).rescan(true);
const { S } = require(path.join(app, 'serveur', 'etat')), F = require(path.join(app, 'serveur', 'photos')), C = require(path.join(app, 'serveur', 'couleurs'));
const Seance = require(path.join(app, 'photos', 'seance')), AR = require(path.join(app, 'acrender')), Game = require(path.join(app, 'game'));
(async () => {
  if (Game.isAcRunning()) throw new Error('Assetto Corsa est ouvert : essai annule');
  const m = new Map();
  for (const c of choix) { const i = c.indexOf('/'), car = c.slice(0, i), skin = c.slice(i + 1); if (!S.content.cars[car] || !S.content.cars[car].skins[skin]) { console.log('absente : ' + c); continue; } if (!m.has(car)) m.set(car, []); m.get(car).push({ skin }); }
  const file = [...m].map(([car, items]) => ({ car, items }));
  await C.measure(file.flatMap(v => v.items.map(i => ({ car: v.car, skin: i.skin }))));
  const g = F.grille(), plan = Seance.plan(file, (c, s) => path.join(require(path.join(app, 'serveur', 'etat')).CFG.acRoot, 'content', 'cars', c, 'skins', s), g ? g.places : 1);
  console.log('grille', JSON.stringify(g), 'voitures', plan.map(v => v.car + ' x' + v.items.length).join(', '));
  const t0 = Date.now(), jalons = []; let dernier = '';
  const suivre = Seance.suivre;
  Seance.suivre = ouvert => { const b = suivre(ouvert), e = Seance.enCours(), k = ouvert + ' ' + (e ? e.faites : 'fin'); if (k !== dernier) { dernier = k; jalons.push([Date.now() - t0, 'jeu ' + (ouvert ? 'ouvert' : 'ferme'), e ? e.faites : null]); } if (b && !b.fermerJeu) fin(b); return b; };
  F.photographier(plan, JSON.parse(reglage || '{}'), true);
  function fin(b) {
    const res = { total: (Date.now() - t0) / 1000, bilan: b, jalons, livrees: b.livrees.map(l => { let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(AR.dirOf(process.env.F1E_DATA, l.car, l.skin), 'meta.json'))); } catch (e) { /* ratee */ } return { car: l.car, skin: l.skin, etat: l.etat, erreur: l.erreur, bandes: l.bandes, meta }; }) };
    delete res.bilan.livrees;
    fs.writeFileSync(path.join(sortie, 'temps.json'), JSON.stringify(res, null, 1));
    console.log(JSON.stringify(res)); setTimeout(() => process.exit(0), 20000);
  }
})().catch(e => { console.error(e); process.exit(1); });
