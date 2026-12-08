'use strict';
// Repeint automatique du numero sur une livree.
// Principe : la livree du pilote remplace (A) et celle de son coequipier (B) sont identiques sauf aux endroits
// ou sont peints les numeros (et le nom). La difference A/B localise donc les numeros. On efface celui de A
// (en reprenant le fond chez B, puis en bouchant les trous), on detecte son orientation, sa taille et sa
// couleur, et on peint le nouveau numero au meme endroit.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Texture } = require('./dds');

// ------------------------------------------------------------------ police (chiffres)
let FONT = null;
function font() {
  if (FONT) return FONT;
  const meta = JSON.parse(fs.readFileSync(path.join(__dirname, 'digits.json'), 'utf8'));
  const raw = zlib.inflateSync(Buffer.from(meta.data, 'base64'));
  const glyphs = {};
  for (const [d, g] of Object.entries(meta.glyphs)) glyphs[d] = { w: g.w, h: g.h, data: raw.subarray(g.off, g.off + g.w * g.h) };
  FONT = { H: meta.height, glyphs };
  return FONT;
}

// Masque du texte (valeurs 0..1) a la hauteur native de la police
function textMask(str, shear) {
  const F = font();
  const digits = String(str).split('').filter(c => F.glyphs[c]);
  if (!digits.length) return null;
  const gap = Math.round(F.H * 0.05);
  const slant = Math.round(Math.abs(shear || 0) * F.H);
  let w = digits.reduce((s, c) => s + F.glyphs[c].w, 0) + gap * (digits.length - 1) + slant;
  const h = F.H;
  const data = new Float32Array(w * h);
  let x = 0;
  for (const c of digits) {
    const g = F.glyphs[c];
    for (let y = 0; y < h; y++) {
      const off = shear ? Math.round((shear > 0 ? (h - 1 - y) : y) * Math.abs(shear)) : 0;
      for (let gx = 0; gx < g.w; gx++) {
        const v = g.data[y * g.w + gx];
        if (v) data[y * w + x + gx + off] = Math.max(data[y * w + x + gx + off], v / 255);
      }
    }
    x += g.w + gap;
  }
  return { w, h, data };
}

function sample(m, u, v) {
  if (u < 0 || v < 0 || u > m.w - 1 || v > m.h - 1) return 0;
  const x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(m.w - 1, x0 + 1), y1 = Math.min(m.h - 1, y0 + 1);
  const fx = u - x0, fy = v - y0;
  const a = m.data[y0 * m.w + x0], b = m.data[y0 * m.w + x1], c = m.data[y1 * m.w + x0], d = m.data[y1 * m.w + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Orientation : rot = 0/90/180/270 (sens horaire), mir = miroir horizontal du texte
function toText(dx, dy, rot, mir) {
  let du, dv;
  if (rot === 0) { du = dx; dv = dy; } else if (rot === 90) { du = dy; dv = -dx; } else if (rot === 180) { du = -dx; dv = -dy; } else { du = -dy; dv = dx; }
  return [mir ? -du : du, dv];
}

// Rasterise un masque de texte dans une boite (bw x bh) selon une orientation, etire pour remplir la boite
function rasterFit(m, bw, bh, rot, mir) {
  const out = new Float32Array(bw * bh);
  const fw = (rot === 0 || rot === 180) ? bw : bh, fh = (rot === 0 || rot === 180) ? bh : bw;
  const su = m.w / fw, sv = m.h / fh;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const [du, dv] = toText(x + 0.5 - bw / 2, y + 0.5 - bh / 2, rot, mir);
    out[y * bw + x] = sample(m, (du + fw / 2) * su - 0.5, (dv + fh / 2) * sv - 0.5);
  }
  return out;
}

// ------------------------------------------------------------------ outils couleur
const dist2 = (d, i, c) => { const a = d[i] - c[0], b = d[i + 1] - c[1], e = d[i + 2] - c[2], f = d[i + 3] - c[3]; return a * a + b * b + e * e + f * f; };
function median(list) {
  if (!list.length) return [0, 0, 0, 255];
  const out = [];
  for (let c = 0; c < 4; c++) { const v = list.map(x => x[c]).sort((a, b) => a - b); out.push(v[v.length >> 1]); }
  return out;
}

// ------------------------------------------------------------------ composantes de difference (grille de blocs 4x4)
function components(mask, bw, bh, radius) {
  const seen = new Int32Array(bw * bh).fill(-1);
  const comps = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i] >= 0) continue;
    const id = comps.length;
    const c = { bx0: 1e9, by0: 1e9, bx1: -1, by1: -1, n: 0 };
    const stack = [i]; seen[i] = id;
    while (stack.length) {
      const j = stack.pop();
      const x = j % bw, y = (j / bw) | 0;
      c.n++;
      if (x < c.bx0) c.bx0 = x; if (y < c.by0) c.by0 = y; if (x > c.bx1) c.bx1 = x; if (y > c.by1) c.by1 = y;
      for (let yy = Math.max(0, y - radius); yy <= Math.min(bh - 1, y + radius); yy++) {
        for (let xx = Math.max(0, x - radius); xx <= Math.min(bw - 1, x + radius); xx++) {
          const k = yy * bw + xx;
          if (mask[k] && seen[k] < 0) { seen[k] = id; stack.push(k); }
        }
      }
    }
    c.id = id;
    comps.push(c);
  }
  comps.labels = seen;
  return comps;
}

// ------------------------------------------------------------------ traitement d'une zone
const STRETCH_MAX = 2.2;
function processRegion(texA, texB, comp, numA, numB, newNum, opts) {
  const L = texA.levels[0];
  const labels = opts.labels;
  const bwPx = (comp.bx1 - comp.bx0 + 1) * 4, bhPx = (comp.by1 - comp.by0 + 1) * 4;
  const margin = Math.max(8, Math.round(Math.max(bwPx, bhPx) * 0.35));
  const x0 = Math.max(0, (comp.bx0 * 4 - margin) & ~3), y0 = Math.max(0, (comp.by0 * 4 - margin) & ~3);
  const x1 = Math.min(L.w, ((comp.bx1 + 1) * 4 + margin + 3) & ~3), y1 = Math.min(L.h, ((comp.by1 + 1) * 4 + margin + 3) & ~3);
  const A = texA.read(0, x0, y0, x1, y1), B = texB.read(0, x0, y0, x1, y1);
  const w = A.w, h = A.h, n = w * h;
  const a = A.data, b = B.data;
  // pixels differents
  const D = new Uint8Array(n);
  let dx0 = w, dy0 = h, dx1 = -1, dy1 = -1, nd = 0;
  for (let i = 0; i < n; i++) {
    const q = i * 4;
    if (labels) {
      const gx = (A.x0 + (i % w)) >> 2, gy = (A.y0 + ((i / w) | 0)) >> 2;
      if (labels[gy * L.bw + gx] !== comp.id) continue;
    }
    if (Math.max(Math.abs(a[q] - b[q]), Math.abs(a[q + 1] - b[q + 1]), Math.abs(a[q + 2] - b[q + 2]), Math.abs(a[q + 3] - b[q + 3])) > 30) {
      D[i] = 1; nd++;
      const x = i % w, y = (i / w) | 0;
      if (x < dx0) dx0 = x; if (y < dy0) dy0 = y; if (x > dx1) dx1 = x; if (y > dy1) dy1 = y;
    }
  }
  if (nd < 40) return { ok: false, reason: 'trop petit' };
  // fond : pixels communs autour de la zone differente
  const ring = [];
  const rx0 = Math.max(0, dx0 - 6), ry0 = Math.max(0, dy0 - 6), rx1 = Math.min(w - 1, dx1 + 6), ry1 = Math.min(h - 1, dy1 + 6);
  for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
    if (x >= dx0 && x <= dx1 && y >= dy0 && y <= dy1) continue;
    const i = y * w + x;
    if (!D[i]) ring.push([a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]]);
  }
  const bg = median(ring);
  // encre de A / de B
  const inkA = [], inkB = [];
  for (let i = 0; i < n; i++) {
    if (!D[i]) continue;
    const da = dist2(a, i * 4, bg), db = dist2(b, i * 4, bg);
    if (da > db && da > 1600) inkA.push([a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]]);
    else if (db > da && db > 1600) inkB.push([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]]);
  }
  if (inkA.length < 20 || inkB.length < 20) return { ok: false, reason: 'pas d\'encre' };
  const cA = median(inkA), cB = median(inkB);
  // masques de glyphes (y compris la ou les deux numeros se chevauchent)
  const gA = new Uint8Array(n), gB = new Uint8Array(n);
  let ax0 = w, ay0 = h, ax1 = -1, ay1 = -1, bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  const bdx0 = Math.max(0, dx0 - 2), bdy0 = Math.max(0, dy0 - 2), bdx1 = Math.min(w - 1, dx1 + 2), bdy1 = Math.min(h - 1, dy1 + 2);
  for (let y = bdy0; y <= bdy1; y++) for (let x = bdx0; x <= bdx1; x++) {
    const i = y * w + x, q = i * 4;
    const ia = dist2(a, q, cA), ba = dist2(a, q, bg);
    if (ia < ba && (D[i] || ia < 900)) { gA[i] = 1; if (x < ax0) ax0 = x; if (y < ay0) ay0 = y; if (x > ax1) ax1 = x; if (y > ay1) ay1 = y; }
    const ib = dist2(b, q, cB), bb = dist2(b, q, bg);
    if (ib < bb && (D[i] || ib < 900)) { gB[i] = 1; if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x > bx1) bx1 = x; if (y > by1) by1 = y; }
  }
  if (ax1 < 0 || bx1 < 0) return { ok: false, reason: 'masque vide' };
  if (DEBUG) DEBUG.push({ masks: { gA, gB, D, w, h, boxA: [ax0, ay0, ax1, ay1], boxB: [bx0, by0, bx1, by1], cA, cB, bg, x0: A.x0, y0: A.y0 } });
  // orientation par comparaison avec les numeros rendus dans la police
  const best = matchOrientation(gA, gB, w, [ax0, ay0, ax1, ay1], [bx0, by0, bx1, by1], numA, numB);
  if (!best || best.iou < (opts.minScore != null ? opts.minScore : 0.45) || best.hCons < 0.75 || best.disc < 0.06 || Math.min(best.sA, best.sB) < 0.35) return { ok: false, reason: 'pas un numéro', score: best && best.iou, margin: best && +(best.hCons.toFixed(2) + '' + '').valueOf(), detail: best && { h: +best.hCons.toFixed(2), r: +best.rCons.toFixed(2), d: +best.disc.toFixed(2), sA: +best.sA.toFixed(2), sB: +best.sB.toFixed(2) } };
  // fond nettoye
  const C = Uint8Array.from(a);
  const hole = new Uint8Array(n);
  // marge d'effacement proportionnelle a la taille (halo anti-aliase, ombrages)
  const rad = Math.max(2, Math.min(8, Math.round(Math.min(ax1 - ax0 + 1, ay1 - ay0 + 1) / 22)));
  // encre « large » (reflets, ombrages des chiffres) reliee aux glyphes : effacee aussi, sinon il reste un fantome.
  // croissance de region depuis les glyphes, limitee a la zone des differences
  const gx0 = Math.max(0, dx0 - rad * 2), gy0 = Math.max(0, dy0 - rad * 2), gx1 = Math.min(w - 1, dx1 + rad * 2), gy1 = Math.min(h - 1, dy1 + rad * 2);
  const grow = (g, img, ink) => {
    const e = Uint8Array.from(g);
    const st = [];
    for (let i = 0; i < n; i++) if (g[i]) st.push(i);
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i / w) | 0;
      for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (xx < gx0 || yy < gy0 || xx > gx1 || yy > gy1) continue;
        const j = yy * w + xx;
        if (e[j]) continue;
        if (dist2(img, j * 4, ink) * 3 < dist2(img, j * 4, bg)) { e[j] = 1; st.push(j); }
      }
    }
    return e;
  };
  const eA = grow(gA, a, cA), eB = grow(gB, b, cB);
  const dil = dilate(eA, w, h, rad), dilB = dilate(eB, w, h, rad);
  for (let i = 0; i < n; i++) {
    if (!dil[i]) continue;
    if (!dilB[i]) { C[i * 4] = b[i * 4]; C[i * 4 + 1] = b[i * 4 + 1]; C[i * 4 + 2] = b[i * 4 + 2]; C[i * 4 + 3] = b[i * 4 + 3]; }
    else hole[i] = 1;
  }
  inpaint(C, hole, w, h);
  // nouveau numero
  const rot = best.rot, mir = best.mir, shear = best.shear;
  const frameA = (rot === 0 || rot === 180) ? [ax1 - ax0 + 1, ay1 - ay0 + 1] : [ay1 - ay0 + 1, ax1 - ax0 + 1];
  const frameB = (rot === 0 || rot === 180) ? [bx1 - bx0 + 1, by1 - by0 + 1] : [by1 - by0 + 1, bx1 - bx0 + 1];
  const mOld = textMask(numA, shear), mNew = textMask(newNum, shear);
  const hText = frameA[1];
  const stretch = (frameA[0] / frameA[1]) / (mOld.w / mOld.h);
  // proportions incompatibles avec un numero (ex. nom du pilote + drapeau) : on ne touche pas
  const mOldB = textMask(numB, shear);
  const stretchB = (frameB[0] / frameB[1]) / (mOldB.w / mOldB.h);
  if (stretch > STRETCH_MAX || stretch < 1 / STRETCH_MAX || stretchB > STRETCH_MAX || stretchB < 1 / STRETCH_MAX)
    return { ok: false, reason: 'proportions', stretch: +stretch.toFixed(2), stretchB: +stretchB.toFixed(2), rot: best.rot };
  let wText = hText * (mNew.w / mNew.h) * stretch;
  const maxW = Math.max(frameA[0], frameB[0]) * 1.12;
  let hFinal = hText;
  if (wText > maxW) { hFinal = hText * maxW / wText; wText = maxW; }
  const cx = (ax0 + ax1 + 1) / 2, cy = (ay0 + ay1 + 1) / 2;
  const su = mNew.w / wText, sv = mNew.h / hFinal;
  const out = { x0: A.x0, y0: A.y0, w, h, data: C };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [du, dv] = toText(x + 0.5 - cx, y + 0.5 - cy, rot, mir);
    const u = (du + wText / 2) * su - 0.5, v = (dv + hFinal / 2) * sv - 0.5;
    if (u < -1 || v < -1 || u > mNew.w || v > mNew.h) continue;
    // sur-echantillonnage 2x2 pour des bords propres
    let al = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const [eu, ev] = toText(x + 0.25 + sx * 0.5 - cx, y + 0.25 + sy * 0.5 - cy, rot, mir);
      al += sample(mNew, (eu + wText / 2) * su - 0.5, (ev + hFinal / 2) * sv - 0.5);
    }
    al /= 4;
    if (al <= 0.003) continue;
    const q = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) C[q + c] = Math.round(C[q + c] * (1 - al) + cA[c] * al);
  }
  return { ok: true, before: A, after: out, rot, mir, shear, score: best.iou, margin: best.hCons, detail: { h: +best.hCons.toFixed(2), r: +best.rCons.toFixed(2), d: +best.disc.toFixed(2), st: +stretch.toFixed(2), stB: +stretchB.toFixed(2) }, ink: cA, bg, box: [A.x0 + ax0, A.y0 + ay0, A.x0 + ax1, A.y0 + ay1] };
}

function dilate(m, w, h, r) {
  const out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) out[yy * w + xx] = 1;
  }
  return out;
}

// Bouche les trous par diffusion depuis les bords (fond uni ou degrade)
function inpaint(C, hole, w, h) {
  let left = 0;
  for (let i = 0; i < hole.length; i++) if (hole[i]) left++;
  let guard = 0;
  while (left > 0 && guard++ < 2000) {
    const fill = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!hole[i]) continue;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, k = 0;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const xx = x + ox, yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (hole[j]) continue;
        s0 += C[j * 4]; s1 += C[j * 4 + 1]; s2 += C[j * 4 + 2]; s3 += C[j * 4 + 3]; k++;
      }
      if (k) fill.push([i, s0 / k, s1 / k, s2 / k, s3 / k]);
    }
    if (!fill.length) break;
    for (const [i, r, g, bb, al] of fill) { C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = bb; C[i * 4 + 3] = al; hole[i] = 0; left--; }
  }
}

function crop(m, w, box, size) {
  const [x0, y0, x1, y1] = box;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const sc = Math.min(1, size / Math.max(bw, bh));
  const ow = Math.max(4, Math.round(bw * sc)), oh = Math.max(4, Math.round(bh * sc));
  const out = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const sx = x0 + Math.min(bw - 1, Math.floor((x + 0.5) / sc)), sy = y0 + Math.min(bh - 1, Math.floor((y + 0.5) / sc));
    out[y * ow + x] = m[sy * w + sx];
  }
  return { w: ow, h: oh, data: out };
}

function iou(a, b) {
  let inter = 0, uni = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] > 0.5 ? 1 : 0, y = b[i] > 0.5 ? 1 : 0; inter += x & y; uni += x | y; }
  return uni ? inter / uni : 0;
}


function fromText(du, dv, rot, mir) {
  if (mir) du = -du;
  if (rot === 0) return [du, dv];
  if (rot === 90) return [-dv, du];
  if (rot === 180) return [-du, -dv];
  return [dv, -du];
}

// Image du numero dans son propre repere (texte a l'endroit, italique redresse), hauteur ~64 px
function frameImage(m, w, box, rot, mir, shear) {
  const [x0, y0, x1, y1] = box;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const fw = (rot === 0 || rot === 180) ? bw : bh, fh = (rot === 0 || rot === 180) ? bh : bw;
  const s = 64 / fh;
  const ow = Math.max(4, Math.round((fw + Math.abs(shear) * fh) * s)), oh = 64;
  const out = new Float32Array(ow * oh);
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
  for (let v = 0; v < oh; v++) {
    const fv = (v + 0.5) / s - fh / 2;
    const sh = shear * (fh / 2 - (v + 0.5) / s); // italique : le haut est decale vers la droite
    for (let u = 0; u < ow; u++) {
      const fu = (u + 0.5) / s - (fw + Math.abs(shear) * fh) / 2 + sh;
      const [dx, dy] = fromText(fu, fv, rot, mir);
      const X = Math.round(cx + dx - 0.5), Y = Math.round(cy + dy - 0.5);
      if (X < x0 || Y < y0 || X > x1 || Y > y1) continue;
      out[v * ow + u] = m[Y * w + X] ? 1 : 0;
    }
  }
  return { w: ow, h: oh, data: out };
}

// Decoupe en chiffres + comparaison chiffre par chiffre avec la police (droite, sans italique)
function scoreFrame(F, num) {
  const digits = String(num).split('');
  const fnt = font();
  const col = new Float32Array(F.w);
  for (let u = 0; u < F.w; u++) { let t = 0; for (let v = 0; v < F.h; v++) t += F.data[v * F.w + u]; col[u] = t; }
  let first = 0, last = F.w - 1;
  while (first < F.w && col[first] === 0) first++;
  while (last > first && col[last] === 0) last--;
  if (last <= first) return 0;
  const widths = digits.map(d => (fnt.glyphs[d] || fnt.glyphs['0']).w);
  const total = widths.reduce((a, b) => a + b, 0);
  const cuts = [first];
  let acc = 0;
  for (let j = 0; j < digits.length - 1; j++) {
    acc += widths[j];
    const target = first + (last - first) * acc / total;
    const win = Math.max(2, Math.round((last - first) * 0.18));
    let bu = Math.round(target), bv = Infinity;
    for (let u = Math.max(cuts[cuts.length - 1] + 2, Math.round(target - win)); u <= Math.min(last - 2, Math.round(target + win)); u++) if (col[u] < bv) { bv = col[u]; bu = u; }
    cuts.push(bu);
  }
  cuts.push(last + 1);
  let s = 0;
  for (let j = 0; j < digits.length; j++) {
    const ua = cuts[j], ub = cuts[j + 1];
    let vy0 = F.h, vy1 = -1, ux0 = ub, ux1 = ua - 1;
    for (let v = 0; v < F.h; v++) for (let u = ua; u < ub; u++) if (F.data[v * F.w + u]) { if (v < vy0) vy0 = v; if (v > vy1) vy1 = v; if (u < ux0) ux0 = u; if (u > ux1) ux1 = u; }
    if (vy1 < 0) continue;
    const bw = ux1 - ux0 + 1, bh = vy1 - vy0 + 1;
    const g = textMask(digits[j], 0);
    const t = rasterFit(g, bw, bh, 0, false);
    const sub = new Float32Array(bw * bh);
    for (let v = 0; v < bh; v++) for (let u = 0; u < bw; u++) sub[v * bw + u] = F.data[(vy0 + v) * F.w + ux0 + u];
    s += iou(t, sub);
  }
  return s / digits.length;
}

let DEBUG = null;
function setDebug(v) { DEBUG = v; }

function matchOrientation(gA, gB, w, boxA, boxB, numA, numB) {
  let best = null;
  const dims = (box, rot) => { const bw = box[2] - box[0] + 1, bh = box[3] - box[1] + 1; return (rot === 0 || rot === 180) ? [bw, bh] : [bh, bw]; };
  const fwA = textMask(numA, 0).w, fwB = textMask(numB, 0).w;
  for (const shear of [0, 0.2, -0.2, 0.35, -0.35]) {
    for (const rot of [0, 90, 180, 270]) for (const mir of [false, true]) {
      const sA = scoreFrame(frameImage(gA, w, boxA, rot, mir, shear), numA);
      const sB = scoreFrame(frameImage(gB, w, boxB, rot, mir, shear), numB);
      // meme hauteur de chiffres chez les deux pilotes, et largeurs dans le bon rapport
      const [wa, ha] = dims(boxA, rot), [wb, hb] = dims(boxB, rot);
      const hCons = 1 - Math.abs(ha - hb) / Math.max(ha, hb);
      const ra = Math.max(1, wa - Math.abs(shear) * ha) / ha, rb = Math.max(1, wb - Math.abs(shear) * hb) / hb;
      const rCons = 1 - Math.min(1, Math.abs(Math.log((ra / rb) / (fwA / fwB))));
      const iouM = (sA + sB) / 2;
      const score = iouM + 0.25 * hCons + 0.1 * rCons - (shear ? 0.03 : 0) - (mir ? 0.015 : 0);
      if (DEBUG) DEBUG.push({ rot, mir, shear, score: +score.toFixed(3), sA: +sA.toFixed(2), sB: +sB.toFixed(2), hCons: +hCons.toFixed(2), rCons: +rCons.toFixed(2) });
      if (!best || score > best.score) best = { rot, mir, shear, score, iou: iouM, sA, sB, hCons, rCons };
    }
  }
  if (best && String(numA) !== String(numB)) {
    // les deux numeros doivent bien etre differents : A ressemble plus a numA qu'a numB, et inversement
    const fA = frameImage(gA, w, boxA, best.rot, best.mir, best.shear), fB = frameImage(gB, w, boxB, best.rot, best.mir, best.shear);
    best.disc = (best.sA - scoreFrame(fA, numB)) + (best.sB - scoreFrame(fB, numA));
  } else if (best) best.disc = 0;
  return best;
}

// ------------------------------------------------------------------ API
const SKIP_FILES = /helmet|visor|suit|glove|face|crew|_nm\b|_nm\.|normal|umbrella|tvcam|tcam/i;

/*
 repaint({ fileA, fileB, numA, numB, newNum, out })
 -> { changed: nombre de numeros repeints, regions:[...] } ; ecrit "out" seulement si au moins un numero a ete repeint
*/
function repaintFile(o) {
  const bufA = fs.readFileSync(o.fileA), bufB = fs.readFileSync(o.fileB);
  if (bufA.length !== bufB.length) return { changed: 0, reason: 'tailles différentes' };
  const A = new Texture(Buffer.from(bufA)), B = new Texture(bufB);
  if (A.w !== B.w || A.h !== B.h || A.fmt.type !== B.fmt.type || A.w < 256) return { changed: 0, reason: 'formats différents' };
  const L = A.levels[0];
  const mask = A.diffBlocks(B, 0);
  let nDiff = 0; for (let i = 0; i < mask.length; i++) nDiff += mask[i];
  if (!nDiff) return { changed: 0, reason: 'identiques' };
  if (nDiff > mask.length * 0.4) return { changed: 0, reason: 'livrées trop différentes' };
  const all = components(mask, L.bw, L.bh, 2);
  const comps = all.filter(c => c.n >= 4 && (c.bx1 - c.bx0 + 1) * (c.by1 - c.by0 + 1) * 16 < L.w * L.h * 0.2);
  const regions = [];
  for (const c of comps) {
    const r = processRegion(A, B, c, o.numA, o.numB, o.newNum, Object.assign({ labels: all.labels }, o));
    regions.push({ ok: r.ok, reason: r.reason, score: r.score && Math.round(r.score * 100) / 100, detail: r.detail, rot: r.rot, mir: r.mir, box: r.box });
    if (!r.ok) continue;
    A.write(0, r.after);
    A.propagate(r.before, r.after);
  }
  const changed = regions.filter(r => r.ok).length;
  if (changed && o.out) fs.writeFileSync(o.out, A.buf);
  return { changed, regions };
}

// Toutes les textures d'une skin : renvoie { nomFichier: cheminGenere }
function repaintSkin(o) {
  const res = { files: {}, report: [] };
  if (!o.numA || !o.numB || !o.newNum || String(o.numA) === String(o.newNum) || String(o.numA) === String(o.numB)) return res;
  const fa = fs.readdirSync(o.dirA), fb = new Set(fs.readdirSync(o.dirB).map(f => f.toLowerCase()));
  for (const f of fa) {
    if (!/\.dds$/i.test(f) || SKIP_FILES.test(f) || !fb.has(f.toLowerCase())) continue;
    const pa = path.join(o.dirA, f);
    const pb = path.join(o.dirB, fs.readdirSync(o.dirB).find(x => x.toLowerCase() === f.toLowerCase()));
    try {
      if (fs.statSync(pa).size < 200000) continue;
      const out = path.join(o.outDir, f);
      const r = repaintFile({ fileA: pa, fileB: pb, numA: o.numA, numB: o.numB, newNum: o.newNum, out });
      res.report.push({ file: f, changed: r.changed, reason: r.reason, regions: r.regions });
      if (r.changed) res.files[f.toLowerCase()] = out;
    } catch (e) {
      res.report.push({ file: f, error: e.message });
    }
  }
  return res;
}

module.exports = { setDebug, matchOrientation, repaintFile, repaintSkin, textMask, components, processRegion };
