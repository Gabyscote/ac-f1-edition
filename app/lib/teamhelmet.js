'use strict';
// Ton casque aux sponsors de l'ecurie : pour chaque modele de casque (patron de texture) de ton profil, une copie ou les
// emplacements de sponsors sont remplaces par ceux de l'ecurie de la voiture (pris sur les casques de ses pilotes).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const HT = require('./tex/helmetteam');
const DEF = require('./donnees/helmetzones');

function zonesFor(prof, tpl) {
  const own = (prof.helmetZones || {})[tpl];
  return Array.isArray(own) ? own : (DEF[tpl] || []);
}

// casques des pilotes de l'ecurie qui roulent avec cette voiture (un par pilote, les livrees speciales en dernier)
function donors(acRoot, car, tpl, isMine) {
  const dir = path.join(acRoot, 'content', 'cars', car, 'skins');
  let skins = [];
  try { skins = fs.readdirSync(dir); } catch (e) { return []; }
  skins.sort((a, b) => (a.includes('_') ? 1 : 0) - (b.includes('_') ? 1 : 0) || a.localeCompare(b));
  const seen = new Set(), out = [];
  for (const s of skins) {
    if (/^zz_f1e_/i.test(s) || (isMine && isMine(car, s))) continue;
    const drv = s.split(/[_ ]/)[0].toLowerCase();
    if (seen.has(drv)) continue;
    let f = null;
    try { f = fs.readdirSync(path.join(dir, s)).find(x => x.toLowerCase() === tpl); } catch (e) { continue; }
    if (!f) continue;
    seen.add(drv);
    out.push(path.join(dir, s, f));
    if (out.length >= 2) break;
  }
  return out;
}

function mtime(f) { try { return Math.round(fs.statSync(f).mtimeMs); } catch (e) { return 0; } }

// fabrique (ou reprend) le casque d'un patron pour une voiture ; renvoie le chemin, ou null si impossible
function make(o) {
  const { acRoot, dataDir, prof, car, tpl } = o;
  const src = (prof.helmets || {})[tpl];
  if (!src || !fs.existsSync(src)) return null;
  const zones = zonesFor(prof, tpl);
  if (!zones.length) return null;
  const team = donors(acRoot, car, tpl, o.isMine);
  if (!team.length) return null;
  const outDir = path.join(dataDir, 'casques');
  fs.mkdirSync(outDir, { recursive: true });
  const key = crypto.createHash('md5').update(JSON.stringify({ v: 1, src, sm: mtime(src), zones, team, tm: team.map(mtime) })).digest('hex').slice(0, 10);
  const out = path.join(outDir, (car + '__' + tpl.replace(/\.dds$/i, '')).replace(/[^\w.-]/g, '_') + '__' + key + '.dds');
  if (fs.existsSync(out)) return out;
  // anciennes versions pour cette voiture et ce patron : remplacees
  const pre = (car + '__' + tpl.replace(/\.dds$/i, '')).replace(/[^\w.-]/g, '_') + '__';
  for (const f of fs.readdirSync(outDir)) if (f.startsWith(pre)) { try { fs.unlinkSync(path.join(outDir, f)); } catch (e) { /* */ } }
  HT.build2({ playerFile: src, teamFiles: team, slots: zones.filter(z => z.mode !== 'erase'), erase: zones.filter(z => z.mode === 'erase'), out: out + '.tmp' });
  fs.renameSync(out + '.tmp', out);
  return out;
}

// fichiers de casque a utiliser pour une voiture : { 'helmet_2023_b.dds': chemin, ... } (les autres patrons inchanges)
function helmetFilesFor(o) {
  const out = Object.assign({}, o.prof.helmets || {});
  if (o.prof.teamHelmet === false) return out;
  for (const tpl of Object.keys(o.prof.helmets || {})) {
    try { const f = make(Object.assign({}, o, { tpl })); if (f) out[tpl] = f; } catch (e) { console.error('casque ecurie', o.car, tpl, e.message); }
  }
  return out;
}

// image d'apercu (1024 px) d'une texture
function previewPng(file) {
  const { Texture } = require('./tex/dds');
  const SR = require('./showroom');
  const img = HT.small(new Texture(fs.readFileSync(file)));
  for (let i = 3; i < img.length; i += 4) img[i] = 255;
  return SR.png(HT.A, HT.A, img);
}

module.exports = { make, helmetFilesFor, zonesFor, donors, previewPng, DEF };
