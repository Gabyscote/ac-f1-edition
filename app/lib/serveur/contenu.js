'use strict';
// Contenu du jeu : lecture des voitures et circuits, saisons detectees, plateaux personnalises.
module.exports = { playerTokens, applyContent, refreshContent, rescan, customPack, initHelmets, playerHelmets }; // avant les require : les modules s'appellent entre eux
const path = require('path');
const U = require('../util');
const Content = require('../content');
const Seasons = require('../seasons');
const NOMS = require('../noms');
const SC = require('../safetycar');
const T = require('../donnees/teams');
const D = require('../donnees/drivers');
const Liv = require('../liveries');
const { S, CFG, DATA, store } = require('./etat');

function playerTokens(profile) {
  const t = (profile.tokens || []).map(x => U.stripAccents(x).toLowerCase());
  if (profile.name) t.push('=' + D.norm(profile.name));
  return Array.from(new Set(t));
}

// calculs qui dependent du contenu (saisons, juniors, skins du joueur...) : rapides, refaits a chaque changement
function applyContent(prof) {
  const toks = playerTokens(prof);
  NOMS.contenu(S.content);
  S.packs = Seasons.detectSeasons(S.content, { playerTokens: toks });
  S.juniors = Seasons.detectJuniors(S.content, { playerTokens: toks });
  S.playerSkins = [];
  S.safetyCars = SC.detect(S.content);
  for (const car of Object.values(S.content.cars)) {
    for (const sk of Object.values(car.skins)) {
      if (!sk.generated && Seasons.isPlayerSkin(sk, toks)) S.playerSkins.push({ car: car.id, skin: sk.id, lineage: T.detectLineage(sk.team || sk.id, car.year), team: sk.team });
    }
  }
  return toks;
}

// Verification du contenu en arriere-plan (le moteur reste disponible pendant ce temps)
function refreshContent() {
  if (S.refreshing || !S.content) return;
  S.refreshing = true;
  const t0 = Date.now();
  Content.refreshAsync(CFG.acRoot, S.content, path.join(DATA, 'cache_contenu.json')).then(r => {
    S.refreshing = false;
    if (r.changed) {
      S.content = r.out;
      try { applyContent(store.profile()); } catch (e) { console.error(e); }
      console.log('Contenu mis à jour (' + (Date.now() - t0) + ' ms) : ' + Object.keys(S.content.cars).length + ' voitures');
    } else console.log('Contenu vérifié en arrière-plan (' + (Date.now() - t0) + ' ms), rien de nouveau');
  }).catch(e => { S.refreshing = false; console.error('Vérification du contenu', e.message); });
}

// quick : demarrage rapide avec le cache (la verification suit en arriere-plan)
function rescan(force, quick) {
  S.scanning = true;
  try {
    const t0 = Date.now();
    const cached = quick && !force ? Content.loadCache(CFG.acRoot, path.join(DATA, 'cache_contenu.json')) : null;
    S.content = cached || Content.scanAll(CFG.acRoot, path.join(DATA, 'cache_contenu.json'), { force });
    const prof = store.profile();
    const toks = applyContent(prof);
    S.scanMs = Date.now() - t0;
    S.error = null;
    initHelmets(prof, toks);
    if (cached) setTimeout(refreshContent, 1500);
  } catch (e) {
    S.error = e.message;
    console.error(e);
  }
  S.scanning = false;
}

// casques perso du joueur : une seule recherche a la fois, en arriere-plan
let _find = null;
function playerHelmets(toks) {
  const key = toks.join('|');
  if (_find && _find.content === S.content && _find.key === key) return _find.p;
  const mine = { content: S.content, key };
  mine.p = Liv.findPlayerHelmets(CFG.acRoot, S.content, sk => Seasons.isPlayerSkin(sk, toks), path.join(DATA, 'empreintes_casques.json')).finally(() => { if (_find === mine) _find = null; });
  return (_find = mine).p;
}
// Au premier lancement : on equipe automatiquement les casques perso trouves dans les skins du joueur
async function initHelmets(prof, toks) {
  if (prof.helmetsInit) return;
  try {
    const mine = await playerHelmets(toks);
    prof = store.profile(); // le profil a pu changer pendant la recherche
    prof.helmets = prof.helmets || {};
    for (const [fam, list] of Object.entries(mine)) {
      if (prof.helmets[fam] || !list.length) continue;
      const best = list.slice().sort((a, b) => ((S.content.cars[b.car] || {}).year || 0) - ((S.content.cars[a.car] || {}).year || 0))[0];
      prof.helmets[fam] = best.src;
    }
    prof.helmetsInit = true;
    store.saveProfile(prof);
  } catch (e) { console.error('Casques', e.message); }
}

function customPack(c, picks, id) {
  const teams = [], cars = new Set();
  let maxYear = 0;
  for (const pk of picks) {
    const src = c.packs.find(x => x.id === pk.packId && !x.custom);
    const t0 = src && src.teams.find(t => t.id === pk.teamId);
    if (!t0) continue;
    const pre = src.year + '_';
    const t = JSON.parse(JSON.stringify(t0));
    t.id = pre + t.id; t.name = t.name + ' ' + src.year; t.official = true; t.reserves = [];
    t.drivers = (t.drivers || []).slice(0, 2).map(d => Object.assign(d, { id: pre + d.id }));
    t.era = src.year;
    teams.push(t);
    cars.add(t.car); for (const a of (t.altCars || [])) cars.add(a);
    maxYear = Math.max(maxYear, src.year);
  }
  if (teams.length < 2) throw new Error('Choisis au moins 2 écuries');
  if (teams.length > 15) throw new Error('Maximum 15 écuries (30 voitures)');
  teams.sort((a, b) => (b.rating || 0) - (a.rating || 0)).forEach((t, i) => { t.rank = i + 1; });
  return { id: id || ('custom_' + Date.now().toString(36)), custom: true, year: maxYear, kind: 'multi', label: 'Plateau personnalisé', title: 'Plateau personnalisé · ' + teams.length + ' écuries',
    source: 'custom', complete: true, officialTeams: teams.length, expectedTeams: teams.length, drivers: teams.length * 2, hasCalendar: true, cars: [...cars], teams };
}
