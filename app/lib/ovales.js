'use strict';
// Ovales : quels traces en sont, et la version ovale d'une voiture (« ..._oval » des moddeurs RSS et VRC, memes livrees que la version routiere).
const IDS = { vrc_southstar: true };
function isOval(track, layout) { return !!IDS[track] || /(^|[_-])(tri-)?oval($|[_-])|^ov_/i.test(layout || ''); }
function sibling(content, model) {
  const cars = (content && content.cars) || {}, m = String(model || '');
  return [m.replace(/_road$/, '_oval'), m + '_oval'].find(id => id !== m && cars[id]) || null;
}
// remplace les voitures d'un plateau par leur version ovale ; une livree absente de celle-ci laisse la place a une livree encore libre
function swap(content, entries, track, layout, jobs) {
  if (!isOval(track, layout)) return entries;
  const used = {}, later = [];
  for (const e of entries) {
    const to = sibling(content, e.model);
    if (!to) continue;
    const skins = content.cars[to].skins || {}, u = used[to] || (used[to] = new Set());
    e.model = to;
    if (skins[e.skin] && !u.has(e.skin)) u.add(e.skin); else later.push([e, Object.keys(skins), u]);
  }
  for (const [e, ids, u] of later) { const s = ids.find(x => !u.has(x)) || ids[0]; if (s) { e.skin = s; u.add(s); } }
  // livrees a fabriquer (ton nom, ton numero) : sur la version ovale, si sa base y existe
  for (const j of (jobs || []).slice()) {
    const to = sibling(content, j.car);
    if (!to) continue;
    if ((content.cars[to].skins || {})[j.base]) j.car = to; else jobs.splice(jobs.indexOf(j), 1);
  }
  return entries;
}
module.exports = { isOval, sibling, swap };
