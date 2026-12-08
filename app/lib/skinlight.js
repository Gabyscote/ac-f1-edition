'use strict';
// Luminosite moyenne d'une livree (livery.png : petit dessin de la voiture, fond transparent) -> facteur d'exposition pour la photo :
// une voiture blanche ou tres claire est reduite pour ne pas bruler les details, une voiture sombre reste telle quelle.
const fs = require('fs');
const zlib = require('zlib');

function decode(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let p = 8, w = 0, h = 0, depth = 8, ct = 0, il = 0, pal = null, trns = null;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!w || !h || depth !== 8 || il !== 0 || !idat.length) return null;
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  if (!ch) return null;
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ch, stride = w * ch;
  if (raw.length < (stride + 1) * h) return null;
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], so = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - stride + x] : 0, c = x >= bpp && y ? out[o - stride + x - bpp] : 0;
      let v = raw[so + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : pb <= pc ? b : c; }
      out[o + x] = v & 255;
    }
  }
  return { w, h, ct, ch, data: out, pal, trns };
}

// luminosite moyenne (0..1) des pixels opaques et non noirs ; null si illisible
function meanLum(file) {
  let img;
  try { img = decode(fs.readFileSync(file)); } catch (e) { return null; }
  if (!img) return null;
  let sum = 0, n = 0;
  const { w, h, ct, ch, data, pal, trns } = img;
  for (let i = 0; i < w * h; i++) {
    let r, g, b, a = 255;
    if (ct === 6) { r = data[i * 4]; g = data[i * 4 + 1]; b = data[i * 4 + 2]; a = data[i * 4 + 3]; }
    else if (ct === 2) { r = data[i * 3]; g = data[i * 3 + 1]; b = data[i * 3 + 2]; }
    else if (ct === 0) { r = g = b = data[i]; }
    else if (ct === 4) { r = g = b = data[i * 2]; a = data[i * 2 + 1]; }
    else if (ct === 3) { const k = data[i]; if (!pal) return null; r = pal[k * 3]; g = pal[k * 3 + 1]; b = pal[k * 3 + 2]; if (trns && k < trns.length) a = trns[k]; }
    if (a < 128) continue;
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (l < 0.04) continue;
    sum += l; n++;
  }
  return n > 200 ? sum / n : null;
}

// facteur d'exposition : 1 = inchange ; une voiture tres claire descend jusqu'a 0.6
function exposureFactor(file) {
  const l = meanLum(file);
  if (l == null) return 1;
  return Math.round(Math.max(0.6, Math.min(1, 1 - (l - 0.45) * 1.1)) * 100) / 100;
}

module.exports = { meanLum, exposureFactor };
