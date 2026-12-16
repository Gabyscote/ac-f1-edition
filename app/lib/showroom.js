'use strict';
// Showroom : modele 3D d'une voiture d'AC (kn5) + ses textures (livree choisie), converti pour le navigateur.
// Tout est mis en cache dans data/showroom (une seule conversion par voiture / texture).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const U = require('./util');
const KN5 = require('./kn5');
const DDS = require('./tex/dds');

let CACHE = null;
function setCacheDir(dir) { CACHE = dir; try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* deja la */ } }

// Modele principal d'une voiture : <id>.kn5, sinon le plus gros .kn5 (hors LOD / collision)
function mainKn5(acRoot, car) {
  const dir = path.join(acRoot, 'content', 'cars', car);
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /\.kn5$/i.test(f)); } catch (e) { return null; }
  const exact = files.find(f => f.toLowerCase() === car.toLowerCase() + '.kn5');
  if (exact) return path.join(dir, exact);
  const cands = files.filter(f => !/content_manager|collider|lod_?[b-z]\b|_lod[b-z]|lodb|lodc|lodd/i.test(f));
  let best = null, bs = -1;
  for (const f of cands.length ? cands : files) { const s = fs.statSync(path.join(dir, f)).size; if (s > bs) { bs = s; best = f; } }
  return best ? path.join(dir, best) : null;
}

const parsedMem = new Map(); // fichier -> { mtime, model } (pour retrouver les textures integrees)
// Modele protege par son createur : noeuds chiffres, ou sommets melanges (les triangles relient des points au hasard)
function scrambledRatio(m) {
  let tot = 0, bad = 0;
  for (const sh of m.meshes) {
    const P = sh.pos, I = sh.idx;
    if (I.length < 300) continue;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < mn[k]) mn[k] = P[i + k]; if (P[i + k] > mx[k]) mx[k] = P[i + k]; }
    const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    const L = [], step = 3 * Math.max(1, Math.floor(I.length / 3000));
    for (let t = 0; t + 1 < I.length; t += step) { const a = I[t] * 3, b = I[t + 1] * 3; L.push(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / diag); }
    L.sort((a, b) => a - b);
    const nv = P.length / 3;
    tot += nv; if (L[L.length >> 1] > 0.08) bad += nv;
  }
  return tot ? bad / tot : 0;
}
const PROTECTED = 'Modèle 3D protégé par son créateur';

function parsedOf(file) {
  const mt = U.mtime(file);
  const c = parsedMem.get(file);
  if (c && c.mtime === mt) return c.model;
  let model;
  try { model = KN5.parse(file, { lodOnly: true, maxVerts: 1.5e6 }); } catch (e) { throw new Error(/noeud inconnu|nom invalide/.test(e.message) ? PROTECTED : e.message); }
  if (scrambledRatio(model) > 0.25) throw new Error(PROTECTED);
  parsedMem.clear();
  parsedMem.set(file, { mtime: mt, model });
  return model;
}

function safeName(s) { return String(s).replace(/[^a-z0-9_.-]+/gi, '_').slice(0, 120); }

// Geometrie : en-tete JSON + tampons binaires (positions, normales, uv, indices), regroupes par materiau
function modelBin(acRoot, car) {
  const file = mainKn5(acRoot, car);
  if (!file) throw new Error('Modèle 3D introuvable pour ' + car);
  return binFromKn5(file, safeName(car), null);
}

function binFromKn5(file, key, keep) {
  const mt = U.mtime(file);
  const cf = CACHE && path.join(CACHE, key + '_' + mt + '_v2.bin');
  if (cf && U.exists(cf)) return fs.readFileSync(cf);
  const m = parsedOf(file);
  // fusion par materiau (moins d'appels de dessin dans le navigateur)
  const groups = new Map();
  for (const s of m.meshes) {
    if (keep && !keep(s, m.materials[s.material] || {})) continue;
    if (!groups.has(s.material)) groups.set(s.material, []);
    groups.get(s.material).push(s);
  }
  const parts = [], meta = [];
  let off = 0;
  const push = arr => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); parts.push(b); const o = off; off += b.length; return o; };
  for (const [mi, list] of groups) {
    const nv = list.reduce((a, s) => a + s.pos.length / 3, 0), ni = list.reduce((a, s) => a + s.idx.length, 0);
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let v = 0, k = 0;
    for (const s of list) {
      pos.set(s.pos, v * 3); nrm.set(s.nrm, v * 3); uv.set(s.uv, v * 2);
      for (let j = 0; j < s.idx.length; j++) idx[k + j] = s.idx[j] + v;
      v += s.pos.length / 3; k += s.idx.length;
    }
    const mat = m.materials[mi] || { name: '?', shader: '', props: {}, tex: {} };
    meta.push({ material: { name: mat.name, shader: mat.shader, blend: mat.blend, alphaTested: mat.alphaTested, props: mat.props, tex: mat.tex },
      transparent: list.some(s => s.transparent), nv, ni, pos: push(pos), nrm: push(nrm), uv: push(uv), idx: push(idx) });
  }
  const head = Buffer.from(JSON.stringify({ key, parts: meta }), 'utf8');
  const pad = (4 - ((4 + head.length) % 4)) % 4;
  const lenB = Buffer.alloc(4); lenB.writeUInt32LE(head.length + pad, 0);
  const out = Buffer.concat([lenB, head, Buffer.alloc(pad, 32), ...parts]);
  if (cf) { try { fs.writeFileSync(cf, out); } catch (e) { /* cache facultatif */ } }
  return out;
}

// ------------------------------------------------------------------ textures -> PNG
function crcTable() { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; }
const CRC = crcTable();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}

// DDS -> RGBA d'au plus "max" pixels de cote (niveau de mip adapte, sinon reduction par moyenne)
function ddsToRgba(buf, max) {
  const t = new DDS.Texture(buf);
  let lvl = 0;
  while (lvl < t.levels.length - 1 && Math.max(t.levels[lvl].w, t.levels[lvl].h) > max) lvl++;
  const L = t.levels[lvl];
  const f = Math.max(1, Math.ceil(Math.max(L.w, L.h) / max));
  if (f === 1) { const r = t.read(lvl, 0, 0, L.w, L.h); return { w: r.w, h: r.h, data: r.data }; }
  const W = Math.floor(L.w / f), H = Math.floor(L.h / f);
  const out = new Uint8Array(W * H * 4);
  const strip = 4 * f;
  for (let y0 = 0; y0 < H * f; y0 += strip) {
    const r = t.read(lvl, 0, y0, W * f, Math.min(H * f, y0 + strip));
    for (let yy = 0; yy < r.h / f; yy++) for (let x = 0; x < W; x++) {
      let a = 0, b = 0, c = 0, d = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const s = ((yy * f + j) * r.w + x * f + i) * 4; a += r.data[s]; b += r.data[s + 1]; c += r.data[s + 2]; d += r.data[s + 3]; }
      const n = f * f, o = ((y0 / f + yy) * W + x) * 4;
      out[o] = a / n; out[o + 1] = b / n; out[o + 2] = c / n; out[o + 3] = d / n;
    }
  }
  return { w: W, h: H, data: out };
}

// Texture d'une voiture (celle de la livree si elle existe, sinon celle du modele) -> { type, body }
function texture(acRoot, car, skin, name, max) {
  const file = mainKn5(acRoot, car);
  if (!file) throw new Error('Modèle introuvable');
  max = max || 1024;
  let src = null, srcFile = null, srcMt = 0;
  if (skin && /[\\/\0]|^\.\.?$/.test(String(skin))) skin = ''; // nom de livree seulement, jamais un chemin
  if (skin) {
    const sdir = path.join(acRoot, 'content', 'cars', car, 'skins', skin);
    try {
      const f = fs.readdirSync(sdir).find(x => x.toLowerCase() === String(name).toLowerCase());
      if (f) { srcFile = path.join(sdir, f); srcMt = U.mtime(srcFile); }
    } catch (e) { /* pas de dossier */ }
  }
  const key = safeName(car) + '_' + safeName(srcFile ? skin : '_') + '_' + safeName(name) + '_' + max + '_' + (srcMt || U.mtime(file)) + '.png';
  const cf = CACHE && path.join(CACHE, key);
  if (cf && U.exists(cf)) return { type: 'image/png', body: fs.readFileSync(cf) };
  if (srcFile) src = fs.readFileSync(srcFile);
  else {
    const m = parsedOf(file);
    const t = m.textures.find(x => x.name.toLowerCase() === String(name).toLowerCase());
    if (!t) throw new Error('Texture introuvable : ' + name);
    src = KN5.readTexture(file, t);
  }
  return encodeTex(src, max, cf);
}

function encodeTex(src, max, cf) {
  let body;
  if (src[0] === 0x89 && src[1] === 0x50) return { type: 'image/png', body: src };
  if (src[0] === 0xff && src[1] === 0xd8) return { type: 'image/jpeg', body: src };
  let img;
  try { img = ddsToRgba(src, max); } catch (e) { img = { w: 4, h: 4, data: new Uint8Array(64).fill(150) }; } // format exotique : gris neutre
  body = png(img.w, img.h, img.data);
  if (cf) { try { fs.writeFileSync(cf, body); } catch (e) { /* cache facultatif */ } }
  return { type: 'image/png', body };
}

// ------------------------------------------------------------------ casques (modeles de pilote d'AC)
// Index : texture de casque (ex. vrc-driver-helmet.dds) -> modele de pilote qui l'utilise
let helmetIndex = null;
function driverIndex(acRoot) {
  if (helmetIndex) return helmetIndex;
  const dir = path.join(acRoot, 'content', 'driver');
  const cf = CACHE && path.join(CACHE, 'drivers_index.json');
  const files = (() => { try { return fs.readdirSync(dir).filter(f => /\.kn5$/i.test(f)); } catch (e) { return []; } })();
  const sig = files.map(f => f + ':' + U.mtime(path.join(dir, f))).join('|');
  const cached = cf && U.readJson(cf, null);
  if (cached && cached.sig === sig) return (helmetIndex = cached.map);
  const map = {};
  for (const f of files) {
    try {
      const names = KN5.textureNames(path.join(dir, f));
      for (const n of names) if (/helmet|helm|casque/i.test(n)) (map[n.toLowerCase()] = map[n.toLowerCase()] || []).push(f);
    } catch (e) { /* modele illisible */ }
  }
  if (cf) { try { fs.writeFileSync(cf, JSON.stringify({ sig, map })); } catch (e) { /* */ } }
  return (helmetIndex = map);
}

// Modele de pilote ou la texture du casque couvre le plus de surface (le casque complet, pas un detail)
const bestHelmet = {};
function helmetKn5(acRoot, family) {
  const fam = String(family).toLowerCase();
  let list = driverIndex(acRoot)[fam];
  if (!list) return null;
  if (!Array.isArray(list)) list = [list];
  if (!bestHelmet[fam]) {
    let best = list[0], bv = -1;
    for (const f of list.slice(0, 12)) {
      try {
        const m = KN5.parse(path.join(acRoot, 'content', 'driver', f), { lodOnly: true });
        let v = 0;
        for (const sh of m.meshes) { const mat = m.materials[sh.material] || {}; if (Object.values(mat.tex || {}).some(t => String(t).toLowerCase() === fam)) v += sh.pos.length / 3; }
        if (v > bv) { bv = v; best = f; }
      } catch (e) { /* illisible */ }
    }
    bestHelmet[fam] = best;
  }
  return path.join(acRoot, 'content', 'driver', bestHelmet[fam]);
}

// Modele du casque seul : les maillages dont le materiau utilise la texture du casque (+ visiere)
function helmetBin(acRoot, family) {
  const file = helmetKn5(acRoot, family);
  if (!file) throw new Error('Aucun modèle de casque pour ' + family);
  const fam = String(family).toLowerCase();
  const m = parsedOf(file);
  // maillages du casque : ceux qui utilisent la texture, plus ceux qui sont tout pres (visiere, aileron)
  const usesFam = mat => Object.values(mat.tex || {}).some(t => String(t).toLowerCase() === fam);
  const isHelm = (s, mat) => usesFam(mat) || (/visor|visiere|glass/i.test((mat.name || '') + ' ' + s.name) && !/face|hans|body|suit|glove/i.test(s.name));
  return binFromKn5(file, 'helmet_' + safeName(fam), isHelm);
}

// Texture d'un casque : celle de la livree choisie pour la famille, sinon celle du modele de pilote
function helmetTexture(acRoot, family, name, src, max) {
  const file = helmetKn5(acRoot, family);
  if (!file) throw new Error('Modèle de casque introuvable');
  const root = path.resolve(acRoot, 'content');
  let buf = null, key;
  if (src && String(name).toLowerCase() === String(family).toLowerCase()) {
    const abs = path.resolve(src);
    if (!abs.toLowerCase().startsWith(root.toLowerCase()) || !U.exists(abs)) throw new Error('Casque introuvable');
    key = 'hsrc_' + safeName(abs.slice(root.length)) + '_' + U.mtime(abs) + '_' + max + '.png';
    const cf = CACHE && path.join(CACHE, key);
    if (cf && U.exists(cf)) return { type: 'image/png', body: fs.readFileSync(cf) };
    buf = fs.readFileSync(abs);
    return encodeTex(buf, max || 1024, cf);
  }
  const m = parsedOf(file);
  const t = m.textures.find(x => x.name.toLowerCase() === String(name).toLowerCase());
  if (!t) throw new Error('Texture introuvable : ' + name);
  key = 'hdrv_' + safeName(path.basename(file)) + '_' + safeName(name) + '_' + U.mtime(file) + '_' + max + '.png';
  const cf = CACHE && path.join(CACHE, key);
  if (cf && U.exists(cf)) return { type: 'image/png', body: fs.readFileSync(cf) };
  return encodeTex(KN5.readTexture(file, t), max || 1024, cf);
}

module.exports = { setCacheDir, mainKn5, modelBin, texture, png, helmetBin, helmetTexture, driverIndex };
