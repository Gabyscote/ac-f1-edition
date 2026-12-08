'use strict';
// Textures DDS : lecture et reecriture partielle (BC1, BC2, BC3, BC7, RGBA/BGRA/BGR non compresses)
// On ne re-encode que les blocs modifies : le reste de la texture garde ses octets d'origine.
const { P2, P3, A2, A3_1, A3_2 } = require('./bc7tables');

const W2 = [0, 21, 43, 64];
const W3 = [0, 9, 18, 27, 37, 46, 55, 64];
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const WT = { 2: W2, 3: W3, 4: W4 };

// ------------------------------------------------------------------ en-tete
function ctz(m) { if (!m) return -1; let n = 0; while (!(m & 1)) { m >>>= 1; n++; } return n; }

function parse(buf) {
  if (buf.length < 128 || buf.readUInt32LE(0) !== 0x20534444) throw new Error('Pas un fichier DDS');
  const h = buf.readUInt32LE(12), w = buf.readUInt32LE(16);
  let mips = buf.readUInt32LE(28) || 1;
  const pfFlags = buf.readUInt32LE(80);
  const four = buf.toString('latin1', 84, 88);
  const bits = buf.readUInt32LE(88);
  const masks = [buf.readUInt32LE(92), buf.readUInt32LE(96), buf.readUInt32LE(100), buf.readUInt32LE(104)];
  let off = 128, f = null;
  if (pfFlags & 4) {
    if (four === 'DX10') {
      const dx = buf.readUInt32LE(128);
      off = 148;
      const map = {
        70: 'bc1', 71: 'bc1', 72: 'bc1', 73: 'bc2', 74: 'bc2', 75: 'bc2', 76: 'bc3', 77: 'bc3', 78: 'bc3', 97: 'bc7', 98: 'bc7', 99: 'bc7',
      };
      if (map[dx]) f = { type: map[dx], block: map[dx] === 'bc1' ? 8 : 16 };
      else if (dx === 28 || dx === 29 || dx === 27) f = { type: 'raw', bpp: 4, order: [0, 1, 2, 3] };
      else if (dx === 87 || dx === 91 || dx === 90) f = { type: 'raw', bpp: 4, order: [2, 1, 0, 3] };
      else if (dx === 88 || dx === 93 || dx === 92) f = { type: 'raw', bpp: 4, order: [2, 1, 0, -1] };
      else throw new Error('Format DXGI non géré : ' + dx);
    } else if (four === 'DXT1') f = { type: 'bc1', block: 8 };
    else if (four === 'DXT2' || four === 'DXT3') f = { type: 'bc2', block: 16 };
    else if (four === 'DXT4' || four === 'DXT5') f = { type: 'bc3', block: 16 };
    else throw new Error('Format non géré : ' + four);
  } else if (pfFlags & 0x40 && (bits === 32 || bits === 24)) {
    const bpp = bits / 8;
    const order = masks.map(m => (m ? ctz(m) / 8 : -1));
    if (!(pfFlags & 1)) order[3] = -1;
    f = { type: 'raw', bpp, order };
  } else if (pfFlags & 0x40 && bits === 16) {
    // 16 bits par pixel (565, 1555, 4444) : lecture seulement
    f = { type: 'raw16', bpp: 2, masks: masks.map((m, k) => (k === 3 && !(pfFlags & 1)) ? 0 : m) };
  } else throw new Error('Format de texture non géré');
  const levels = [];
  let o = off;
  for (let i = 0; i < mips; i++) {
    const lw = Math.max(1, w >> i), lh = Math.max(1, h >> i);
    let size, bw, bh;
    if (f.type === 'raw' || f.type === 'raw16') { size = lw * lh * f.bpp; bw = Math.ceil(lw / 4); bh = Math.ceil(lh / 4); }
    else { bw = Math.ceil(lw / 4); bh = Math.ceil(lh / 4); size = bw * bh * f.block; }
    if (o + size > buf.length) break;
    levels.push({ w: lw, h: lh, bw, bh, offset: o, size });
    o += size;
  }
  if (!levels.length) throw new Error('Texture tronquée');
  return { w, h, mips: levels.length, fmt: f, levels, dataOffset: off };
}

// ------------------------------------------------------------------ decodage BC1 / BC2 / BC3
function rgb565(c, out, i) {
  const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31;
  out[i] = (r << 3) | (r >> 2); out[i + 1] = (g << 2) | (g >> 4); out[i + 2] = (b << 3) | (b >> 2);
}

const _pal = new Uint8Array(16);
function decodeColor(buf, o, out, fourColor) {
  const c0 = buf[o] | (buf[o + 1] << 8), c1 = buf[o + 2] | (buf[o + 3] << 8);
  const p = _pal;
  rgb565(c0, p, 0); rgb565(c1, p, 4); p[3] = 255; p[7] = 255;
  if (fourColor || c0 > c1) {
    for (let k = 0; k < 3; k++) { p[8 + k] = ((2 * p[k] + p[4 + k]) / 3) | 0; p[12 + k] = ((p[k] + 2 * p[4 + k]) / 3) | 0; }
    p[11] = 255; p[15] = 255;
  } else {
    for (let k = 0; k < 3; k++) { p[8 + k] = (p[k] + p[4 + k]) >> 1; p[12 + k] = 0; }
    p[11] = 255; p[15] = 0;
  }
  const idx = buf[o + 4] | (buf[o + 5] << 8) | (buf[o + 6] << 16) | (buf[o + 7] << 24);
  for (let i = 0; i < 16; i++) {
    const s = ((idx >>> (2 * i)) & 3) * 4;
    out[i * 4] = p[s]; out[i * 4 + 1] = p[s + 1]; out[i * 4 + 2] = p[s + 2]; out[i * 4 + 3] = p[s + 3];
  }
}

function decodeAlphaBC3(buf, o, out) {
  const a0 = buf[o], a1 = buf[o + 1];
  const pal = [a0, a1];
  if (a0 > a1) for (let k = 1; k < 7; k++) pal.push((((7 - k) * a0 + k * a1) / 7) | 0);
  else { for (let k = 1; k < 5; k++) pal.push((((5 - k) * a0 + k * a1) / 5) | 0); pal.push(0, 255); }
  let lo = buf[o + 2] | (buf[o + 3] << 8) | (buf[o + 4] << 16);
  let hi = buf[o + 5] | (buf[o + 6] << 8) | (buf[o + 7] << 16);
  for (let i = 0; i < 16; i++) {
    const v = i < 8 ? (lo >> (3 * i)) & 7 : (hi >> (3 * (i - 8))) & 7;
    out[i * 4 + 3] = pal[v];
  }
}

// ------------------------------------------------------------------ decodage BC7
const BC7_MODES = [
  { ns: 3, pb: 4, rb: 0, isb: 0, cb: 4, ab: 0, epb: 1, spb: 0, ib: 3, ib2: 0 },
  { ns: 2, pb: 6, rb: 0, isb: 0, cb: 6, ab: 0, epb: 0, spb: 1, ib: 3, ib2: 0 },
  { ns: 3, pb: 6, rb: 0, isb: 0, cb: 5, ab: 0, epb: 0, spb: 0, ib: 2, ib2: 0 },
  { ns: 2, pb: 6, rb: 0, isb: 0, cb: 7, ab: 0, epb: 1, spb: 0, ib: 2, ib2: 0 },
  { ns: 1, pb: 0, rb: 2, isb: 1, cb: 5, ab: 6, epb: 0, spb: 0, ib: 2, ib2: 3 },
  { ns: 1, pb: 0, rb: 2, isb: 0, cb: 7, ab: 8, epb: 0, spb: 0, ib: 2, ib2: 2 },
  { ns: 1, pb: 0, rb: 0, isb: 0, cb: 7, ab: 7, epb: 1, spb: 0, ib: 4, ib2: 0 },
  { ns: 2, pb: 6, rb: 0, isb: 0, cb: 5, ab: 5, epb: 1, spb: 0, ib: 2, ib2: 0 },
];

function decodeBC7(buf, o, out) {
  let pos = 0;
  const bit = () => { const v = (buf[o + (pos >> 3)] >> (pos & 7)) & 1; pos++; return v; };
  const bitsN = (n) => { let v = 0; for (let i = 0; i < n; i++) v |= bit() << i; return v; };
  let mode = 0;
  while (mode < 8 && !bit()) mode++;
  if (mode === 8) { out.fill(0); return; }
  const M = BC7_MODES[mode];
  const part = bitsN(M.pb), rot = bitsN(M.rb), isb = bitsN(M.isb);
  const ne = M.ns * 2;
  const ep = []; // ep[e] = [r,g,b,a]
  for (let e = 0; e < ne; e++) ep.push([0, 0, 0, 255]);
  for (let c = 0; c < 3; c++) for (let e = 0; e < ne; e++) ep[e][c] = bitsN(M.cb);
  if (M.ab) for (let e = 0; e < ne; e++) ep[e][3] = bitsN(M.ab);
  let cbits = M.cb, abits = M.ab;
  if (M.epb) {
    for (let e = 0; e < ne; e++) { const p = bit(); for (let c = 0; c < 3; c++) ep[e][c] = (ep[e][c] << 1) | p; if (M.ab) ep[e][3] = (ep[e][3] << 1) | p; }
    cbits++; if (M.ab) abits++;
  } else if (M.spb) {
    for (let s = 0; s < M.ns; s++) { const p = bit(); for (const e of [2 * s, 2 * s + 1]) for (let c = 0; c < 3; c++) ep[e][c] = (ep[e][c] << 1) | p; }
    cbits++;
  }
  for (let e = 0; e < ne; e++) {
    for (let c = 0; c < 3; c++) ep[e][c] = (ep[e][c] << (8 - cbits)) | (ep[e][c] >> (2 * cbits - 8));
    if (M.ab) ep[e][3] = (ep[e][3] << (8 - abits)) | (ep[e][3] >> (2 * abits - 8));
  }
  // partitions et ancres
  const sub = new Uint8Array(16);
  const anchors = [0, 0, 0];
  if (M.ns === 2) { for (let i = 0; i < 16; i++) sub[i] = P2[part * 16 + i]; anchors[1] = A2[part]; }
  else if (M.ns === 3) { for (let i = 0; i < 16; i++) sub[i] = P3[part * 16 + i]; anchors[1] = A3_1[part]; anchors[2] = A3_2[part]; }
  const isAnchor = (i) => i === 0 || (M.ns > 1 && i === anchors[sub[i]] && sub[i] > 0);
  const idx1 = new Uint8Array(16), idx2 = new Uint8Array(16);
  for (let i = 0; i < 16; i++) idx1[i] = bitsN(isAnchor(i) ? M.ib - 1 : M.ib);
  if (M.ib2) for (let i = 0; i < 16; i++) idx2[i] = bitsN(i === 0 ? M.ib2 - 1 : M.ib2);
  for (let i = 0; i < 16; i++) {
    const s = sub[i];
    const e0 = ep[2 * s], e1 = ep[2 * s + 1];
    let ci, ai, cw, aw;
    if (M.ib2) {
      if (isb) { ci = idx2[i]; cw = WT[M.ib2]; ai = idx1[i]; aw = WT[M.ib]; }
      else { ci = idx1[i]; cw = WT[M.ib]; ai = idx2[i]; aw = WT[M.ib2]; }
    } else { ci = ai = idx1[i]; cw = aw = WT[M.ib]; }
    const q = i * 4;
    for (let c = 0; c < 3; c++) out[q + c] = ((64 - cw[ci]) * e0[c] + cw[ci] * e1[c] + 32) >> 6;
    out[q + 3] = ((64 - aw[ai]) * e0[3] + aw[ai] * e1[3] + 32) >> 6;
    if (rot === 1) { const t = out[q]; out[q] = out[q + 3]; out[q + 3] = t; }
    else if (rot === 2) { const t = out[q + 1]; out[q + 1] = out[q + 3]; out[q + 3] = t; }
    else if (rot === 3) { const t = out[q + 2]; out[q + 2] = out[q + 3]; out[q + 3] = t; }
  }
}

function decodeBlock(type, buf, o, out) {
  if (type === 'bc1') decodeColor(buf, o, out, false);
  else if (type === 'bc2') {
    decodeColor(buf, o + 8, out, true);
    for (let i = 0; i < 16; i++) { const v = (buf[o + (i >> 1)] >> ((i & 1) * 4)) & 15; out[i * 4 + 3] = v * 17; }
  } else if (type === 'bc3') { decodeColor(buf, o + 8, out, true); decodeAlphaBC3(buf, o, out); }
  else if (type === 'bc7') decodeBC7(buf, o, out);
}

// ------------------------------------------------------------------ encodage
function principal(px, n, ch) {
  // moyenne + axe principal (iteration de puissance)
  const mean = new Float64Array(ch);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) mean[c] += px[i * 4 + c];
  for (let c = 0; c < ch; c++) mean[c] /= n;
  const cov = new Float64Array(ch * ch);
  for (let i = 0; i < n; i++) for (let a = 0; a < ch; a++) { const da = px[i * 4 + a] - mean[a]; for (let b = 0; b < ch; b++) cov[a * ch + b] += da * (px[i * 4 + b] - mean[b]); }
  let v = new Float64Array(ch).fill(1);
  for (let it = 0; it < 8; it++) {
    const nv = new Float64Array(ch);
    for (let a = 0; a < ch; a++) for (let b = 0; b < ch; b++) nv[a] += cov[a * ch + b] * v[b];
    let len = 0; for (let a = 0; a < ch; a++) len += nv[a] * nv[a];
    len = Math.sqrt(len);
    if (len < 1e-9) break;
    for (let a = 0; a < ch; a++) v[a] = nv[a] / len;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    let d = 0; for (let c = 0; c < ch; c++) d += (px[i * 4 + c] - mean[c]) * v[c];
    if (d < lo) lo = d; if (d > hi) hi = d;
  }
  if (!isFinite(lo)) { lo = 0; hi = 0; }
  const e0 = [], e1 = [];
  for (let c = 0; c < ch; c++) { e0.push(mean[c] + v[c] * lo); e1.push(mean[c] + v[c] * hi); }
  return [e0, e1];
}

const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
function to565(c) { return ((cl(c[0]) >> 3) << 11) | ((cl(c[1]) >> 2) << 5) | (cl(c[2]) >> 3); }

function encodeColor(px, buf, o) {
  const [a, b] = principal(px, 16, 3);
  let c0 = to565(a), c1 = to565(b);
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  const p = new Uint8Array(16);
  rgb565(c0, p, 0); rgb565(c1, p, 4);
  for (let k = 0; k < 3; k++) { p[8 + k] = ((2 * p[k] + p[4 + k]) / 3) | 0; p[12 + k] = ((p[k] + 2 * p[4 + k]) / 3) | 0; }
  let idx = 0;
  if (c0 !== c1) {
    for (let i = 0; i < 16; i++) {
      let best = 0, bd = Infinity;
      for (let s = 0; s < 4; s++) {
        const dr = px[i * 4] - p[s * 4], dg = px[i * 4 + 1] - p[s * 4 + 1], db = px[i * 4 + 2] - p[s * 4 + 2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bd) { bd = d; best = s; }
      }
      idx |= best << (2 * i);
    }
  }
  buf[o] = c0 & 255; buf[o + 1] = c0 >> 8; buf[o + 2] = c1 & 255; buf[o + 3] = c1 >> 8;
  buf.writeUInt32LE(idx >>> 0, o + 4);
}

function encodeAlphaBC3(px, buf, o) {
  let mn = 255, mx = 0;
  for (let i = 0; i < 16; i++) { const a = px[i * 4 + 3]; if (a < mn) mn = a; if (a > mx) mx = a; }
  buf[o] = mx; buf[o + 1] = mn;
  const pal = [mx, mn];
  for (let k = 1; k < 7; k++) pal.push((((7 - k) * mx + k * mn) / 7) | 0);
  let lo = 0, hi = 0;
  for (let i = 0; i < 16; i++) {
    let best = 0;
    if (mx !== mn) { let bd = Infinity; for (let s = 0; s < 8; s++) { const d = Math.abs(px[i * 4 + 3] - pal[s]); if (d < bd) { bd = d; best = s; } } }
    if (i < 8) lo |= best << (3 * i); else hi |= best << (3 * (i - 8));
  }
  buf[o + 2] = lo & 255; buf[o + 3] = (lo >> 8) & 255; buf[o + 4] = (lo >> 16) & 255;
  buf[o + 5] = hi & 255; buf[o + 6] = (hi >> 8) & 255; buf[o + 7] = (hi >> 16) & 255;
}

// BC7 mode 6 (1 sous-ensemble, RGBA 7 bits + bit P, index 4 bits) : simple et de bonne qualite
function encodeBC7(px, buf, o) {
  const [a, b] = principal(px, 16, 4);
  const quant = (e) => {
    let best = null, be = Infinity;
    for (let p = 0; p < 2; p++) {
      const q = e.map(v => Math.max(0, Math.min(127, Math.round((cl(v) - p) / 2))));
      const r = q.map(x => (x << 1) | p);
      let err = 0; for (let c = 0; c < 4; c++) err += (r[c] - e[c]) * (r[c] - e[c]);
      if (err < be) { be = err; best = { q, p, r }; }
    }
    return best;
  };
  let A = quant(a), B = quant(b);
  const idx = new Uint8Array(16);
  const assign = () => {
    for (let i = 0; i < 16; i++) {
      let best = 0, bd = Infinity;
      for (let s = 0; s < 16; s++) {
        const w = W4[s];
        let d = 0;
        for (let c = 0; c < 4; c++) { const v = ((64 - w) * A.r[c] + w * B.r[c] + 32) >> 6; const t = px[i * 4 + c] - v; d += t * t; }
        if (d < bd) { bd = d; best = s; }
      }
      idx[i] = best;
    }
  };
  assign();
  if (idx[0] >= 8) { const t = A; A = B; B = t; for (let i = 0; i < 16; i++) idx[i] = 15 - idx[i]; }
  buf.fill(0, o, o + 16);
  let pos = 0;
  const put = (v, n) => { for (let i = 0; i < n; i++) { if ((v >> i) & 1) buf[o + ((pos + i) >> 3)] |= 1 << ((pos + i) & 7); } pos += n; };
  put(64, 7);
  for (let c = 0; c < 4; c++) { put(A.q[c], 7); put(B.q[c], 7); }
  put(A.p, 1); put(B.p, 1);
  put(idx[0], 3);
  for (let i = 1; i < 16; i++) put(idx[i], 4);
}

function encodeBlock(type, px, buf, o) {
  if (type === 'bc1') encodeColor(px, buf, o);
  else if (type === 'bc2') {
    for (let i = 0; i < 8; i++) {
      const a0 = Math.round(px[(2 * i) * 4 + 3] * 15 / 255), a1 = Math.round(px[(2 * i + 1) * 4 + 3] * 15 / 255);
      buf[o + i] = a0 | (a1 << 4);
    }
    encodeColor(px, buf, o + 8);
  } else if (type === 'bc3') { encodeAlphaBC3(px, buf, o); encodeColor(px, buf, o + 8); }
  else if (type === 'bc7') encodeBC7(px, buf, o);
}

// ------------------------------------------------------------------ acces par region
class Texture {
  constructor(buf) { this.buf = buf; Object.assign(this, parse(buf)); }

  // Lit une region [x0,x1) x [y0,y1) d'un niveau -> RGBA
  read(level, x0, y0, x1, y1) {
    const L = this.levels[level], f = this.fmt;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(L.w, x1); y1 = Math.min(L.h, y1);
    const w = x1 - x0, h = y1 - y0;
    const out = new Uint8Array(Math.max(0, w * h * 4));
    if (w <= 0 || h <= 0) return { x0, y0, w: 0, h: 0, data: out };
    if (f.type === 'raw16') {
      const ch = f.masks.map(m => m ? { m, s: ctz(m), max: m >>> ctz(m) } : null);
      for (let y = 0; y < h; y++) {
        let s = L.offset + ((y0 + y) * L.w + x0) * 2, d = y * w * 4;
        for (let x = 0; x < w; x++, s += 2, d += 4) {
          const v = this.buf.readUInt16LE(s);
          for (let c = 0; c < 4; c++) out[d + c] = ch[c] ? Math.round(((v & ch[c].m) >>> ch[c].s) * 255 / ch[c].max) : 255;
        }
      }
      return { x0, y0, w, h, data: out };
    }
    if (f.type === 'raw') {
      const ord = f.order;
      for (let y = 0; y < h; y++) {
        let s = L.offset + ((y0 + y) * L.w + x0) * f.bpp, d = y * w * 4;
        for (let x = 0; x < w; x++, s += f.bpp, d += 4) {
          out[d] = this.buf[s + ord[0]]; out[d + 1] = this.buf[s + ord[1]]; out[d + 2] = this.buf[s + ord[2]];
          out[d + 3] = ord[3] >= 0 ? this.buf[s + ord[3]] : 255;
        }
      }
      return { x0, y0, w, h, data: out };
    }
    const tmp = new Uint8Array(64);
    const bx0 = x0 >> 2, by0 = y0 >> 2, bx1 = (x1 + 3) >> 2, by1 = (y1 + 3) >> 2;
    for (let by = by0; by < by1; by++) for (let bx = bx0; bx < bx1; bx++) {
      decodeBlock(f.type, this.buf, L.offset + (by * L.bw + bx) * f.block, tmp);
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py - y0;
        if (y < 0 || y >= h) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px - x0;
          if (x < 0 || x >= w) continue;
          const d = (y * w + x) * 4, s = (py * 4 + px) * 4;
          out[d] = tmp[s]; out[d + 1] = tmp[s + 1]; out[d + 2] = tmp[s + 2]; out[d + 3] = tmp[s + 3];
        }
      }
    }
    return { x0, y0, w, h, data: out };
  }

  // Ecrit une region RGBA (alignee sur 4 pour les formats compresses : sinon les pixels hors region sont relus)
  write(level, reg) {
    const L = this.levels[level], f = this.fmt;
    const { x0, y0, w, h, data } = reg;
    if (f.type === 'raw16') throw new Error('Écriture 16 bits non gérée');
    if (f.type === 'raw') {
      const ord = f.order;
      for (let y = 0; y < h; y++) {
        let d = L.offset + ((y0 + y) * L.w + x0) * f.bpp, s = y * w * 4;
        for (let x = 0; x < w; x++, d += f.bpp, s += 4) {
          this.buf[d + ord[0]] = data[s]; this.buf[d + ord[1]] = data[s + 1]; this.buf[d + ord[2]] = data[s + 2];
          if (ord[3] >= 0) this.buf[d + ord[3]] = data[s + 3];
        }
      }
      return;
    }
    const bx0 = x0 >> 2, by0 = y0 >> 2, bx1 = (x0 + w + 3) >> 2, by1 = (y0 + h + 3) >> 2;
    const px = new Uint8Array(64);
    for (let by = by0; by < by1; by++) for (let bx = bx0; bx < bx1; bx++) {
      const off = L.offset + (by * L.bw + bx) * f.block;
      decodeBlock(f.type, this.buf, off, px); // pixels hors region conserves
      let touched = false;
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py - y0;
        if (y < 0 || y >= h) continue;
        for (let qx = 0; qx < 4; qx++) {
          const x = bx * 4 + qx - x0;
          if (x < 0 || x >= w) continue;
          const s = (y * w + x) * 4, d = (py * 4 + qx) * 4;
          if (px[d] !== data[s] || px[d + 1] !== data[s + 1] || px[d + 2] !== data[s + 2] || px[d + 3] !== data[s + 3]) touched = true;
          px[d] = data[s]; px[d + 1] = data[s + 1]; px[d + 2] = data[s + 2]; px[d + 3] = data[s + 3];
        }
      }
      if (touched) encodeBlock(f.type, px, this.buf, off);
    }
  }

  // Blocs 4x4 differents entre deux textures de meme format (comparaison des octets bruts)
  diffBlocks(other, level) {
    const L = this.levels[level], L2 = other.levels[level], f = this.fmt;
    const mask = new Uint8Array(L.bw * L.bh);
    if (f.type === 'raw') {
      for (let y = 0; y < L.h; y++) {
        const a = L.offset + y * L.w * f.bpp, b = L2.offset + y * L.w * f.bpp;
        for (let x = 0; x < L.w; x++) {
          const ia = a + x * f.bpp, ib = b + x * f.bpp;
          let diff = false;
          for (let k = 0; k < f.bpp; k++) if (Math.abs(this.buf[ia + k] - other.buf[ib + k]) > 24) { diff = true; break; }
          if (diff) mask[(y >> 2) * L.bw + (x >> 2)] = 1;
        }
      }
      return mask;
    }
    const n = L.bw * L.bh, B = f.block;
    for (let i = 0; i < n; i++) {
      const a = L.offset + i * B, b = L2.offset + i * B;
      for (let k = 0; k < B; k++) if (this.buf[a + k] !== other.buf[b + k]) { mask[i] = 1; break; }
    }
    return mask;
  }

  // Propage une modification du niveau 0 (avant -> apres) dans tous les mipmaps
  propagate(before, after) {
    const { x0, y0, w, h } = after;
    for (let k = 1; k < this.mips; k++) {
      const L = this.levels[k];
      const s = 1 << k;
      const kx0 = (x0 >> k) & ~3, ky0 = (y0 >> k) & ~3;
      const kx1 = Math.min(L.w, (((x0 + w + s - 1) >> k) + 3) & ~3), ky1 = Math.min(L.h, (((y0 + h + s - 1) >> k) + 3) & ~3);
      if (kx1 <= kx0 || ky1 <= ky0) continue;
      const reg = this.read(k, kx0, ky0, kx1, ky1);
      const acc = new Float32Array(reg.w * reg.h * 4);
      let any = false;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const d0 = after.data[i] - before.data[i], d1 = after.data[i + 1] - before.data[i + 1], d2 = after.data[i + 2] - before.data[i + 2], d3 = after.data[i + 3] - before.data[i + 3];
        if (!d0 && !d1 && !d2 && !d3) continue;
        const kx = ((x0 + x) >> k) - kx0, ky = ((y0 + y) >> k) - ky0;
        if (kx < 0 || ky < 0 || kx >= reg.w || ky >= reg.h) continue;
        const j = (ky * reg.w + kx) * 4;
        acc[j] += d0; acc[j + 1] += d1; acc[j + 2] += d2; acc[j + 3] += d3;
        any = true;
      }
      if (!any) continue;
      const area = s * s;
      for (let j = 0; j < acc.length; j++) if (acc[j]) reg.data[j] = cl(reg.data[j] + acc[j] / area);
      this.write(k, reg);
    }
  }
}

module.exports = { parse, Texture, decodeBlock, encodeBlock };
