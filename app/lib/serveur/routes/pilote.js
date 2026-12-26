'use strict';
// Pilote : profil et casques.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const path = require('path');
const Liv = require('../../liveries');
const { readBody, send } = require('../../core/http');
const { store, S, CFG } = require('../etat');
const { casques, casqueInfo, choisir } = require('../casque');
const { playerHelmets, initHelmets, applyContent, rescan, playerTokens } = require('../contenu');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/profile' && req.method === 'POST') {
    const b = await readBody(req);
    const prof = Object.assign(store.profile(), b);
    store.saveProfile(prof);
    if (b.name || b.tokens) { if (S.content) { try { initHelmets(prof, applyContent(prof)); } catch (e) { console.error(e); } } else rescan(false); }
    return send(res, 200, prof);
  }
  // casque du moment, choisi avant une course : « etat » sans la liste
  if (p === '/api/casques/etat') return send(res, 200, casqueInfo(url.searchParams.get('car')));
  if (p === '/api/casques' && req.method === 'POST') return send(res, 200, await choisir(await readBody(req)));
  if (p === '/api/casques') return send(res, 200, await casques(url.searchParams.get('car'), !!url.searchParams.get('attendre')));
  if (p === '/api/helmets') {
    const prof = store.profile();
    const toks = playerTokens(prof);
    // premiere fois : la lecture de tous les casques est longue, la page s'ouvre sans l'attendre (« attendre » : l'ecran la redemande)
    const work = playerHelmets(toks);
    const mine = await (url.searchParams.get('attendre') ? work : Promise.race([work, new Promise(ok => setTimeout(ok, 300, null))]));
    const fams = Liv.helmetFamilies(S.content, 300);
    for (const f of fams) for (const sm of f.samples) sm.src = path.join(CFG.acRoot, 'content', 'cars', sm.car, 'skins', sm.skin, sm.file);
    return send(res, 200, { mine: mine || {}, pending: !mine, families: fams.slice(0, 40), csp: S.content.helmets || {}, current: prof.helmets || {}, currentCsp: prof.cspHelmets || {} });
  }
  // casque aux sponsors de l'ecurie : reglages, emplacements, voitures disponibles
  if (p === '/api/helmet/team-info') {
    const TH = require('../../teamhelmet');
    const prof = store.profile();
    const templates = Object.entries(prof.helmets || {}).map(([tpl, src]) => {
      const cars = [], seen = new Set();
      const packs = S.packs.slice().sort((a, b) => b.year - a.year);
      for (const pk of packs) for (const t of pk.teams) {
        if (!t.official || seen.has(t.car)) continue;
        const c = S.content.cars[t.car];
        // au moins deux pilotes de l'ecurie (pas tes livrees) avec ce modele de casque
        if (!c || Object.entries(c.skins).filter(([sid, sk]) => !/^zz_f1e_/i.test(sid) && !S.playerSkins.some(x => x.car === t.car && x.skin === sid) && (sk.helmets || []).some(h => h.toLowerCase() === tpl)).length < 2) continue;
        seen.add(t.car); cars.push({ car: t.car, label: pk.year + ' · ' + t.name, color: t.color });
      }
      return { tpl, src, zones: TH.zonesFor(prof, tpl), custom: !!(prof.helmetZones || {})[tpl], hasDefault: !!TH.DEF[tpl], cars: cars.slice(0, 80) };
    });
    return send(res, 200, { active: prof.teamHelmet !== false, templates });
  }
  if (p === '/api/helmet/zones' && req.method === 'POST') {
    const b = await readBody(req);
    const prof = store.profile();
    if (typeof b.active === 'boolean') prof.teamHelmet = b.active;
    if (b.tpl) {
      prof.helmetZones = prof.helmetZones || {};
      const ok = z => ['plate', 'decal', 'erase'].includes(z.mode) && ['x0', 'y0', 'x1', 'y1'].every(k => typeof z[k] === 'number' && z[k] >= 0 && z[k] <= 1) && z.x1 > z.x0 && z.y1 > z.y0;
      if (Array.isArray(b.zones)) prof.helmetZones[String(b.tpl).toLowerCase()] = b.zones.filter(ok).slice(0, 40).map(z => ({ x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1, mode: z.mode }));
      else delete prof.helmetZones[String(b.tpl).toLowerCase()];
    }
    store.saveProfile(prof);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/helmet/pick' && req.method === 'POST') {
    const b = await readBody(req);
    const prof = store.profile();
    prof.helmets = prof.helmets || {};
    prof.cspHelmets = prof.cspHelmets || {};
    if (b.family && b.car && b.skin && b.file) prof.helmets[b.family.toLowerCase()] = path.join(CFG.acRoot, 'content', 'cars', b.car, 'skins', b.skin, b.file);
    else if (b.family && b.src) prof.helmets[b.family.toLowerCase()] = b.src;
    else if (b.family && b.clear) delete prof.helmets[b.family.toLowerCase()];
    if (b.cspFamily) { if (b.design) prof.cspHelmets[b.cspFamily] = '\\' + b.cspFamily + '\\' + b.design; else delete prof.cspHelmets[b.cspFamily]; }
    if (b.family && prof.casque && prof.casque.famille === b.family.toLowerCase()) delete prof.casque; // choix plus recent, pour ce type de casque
    store.saveProfile(prof);
    return send(res, 200, prof);
  }
  return false;
};
