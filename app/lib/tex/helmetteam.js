'use strict';
// Casque aux sponsors de l'ecurie : ton casque perso garde son dessin, mais ses sponsors sont effaces et remplaces par ceux
// de l'ecurie ou tu cours. Marche avec n'importe quel modele de casque (patron de texture) :
//  - les emplacements de sponsors d'une ecurie = ce qui est identique sur les casques de ses pilotes (meme patron), mais
//    different chez les autres ecuries (sinon c'est une partie commune du casque : visiere, sangles...) ;
//  - les emplacements de sponsors en general = la reunion de ceux de toutes les ecuries de la saison ;
//  - sur ton casque, ces emplacements sont effaces (bouches avec les couleurs autour), puis les sponsors de l'ecurie sont poses.
const fs = require('fs');
const { Texture } = require('./dds');

const A = 1024; // resolution d'analyse
const TH = 26;  // ecart de couleur toleree (par canal)

function level0(t) {
  const L = t.levels[0];
  return t.read(0, 0, 0, L.w, L.h);
}
// image d'analyse (A x A), depuis le mipmap de cette taille s'il existe
function small(t) {
  const k = t.levels.findIndex(l => l.w === A && l.h === A);
  if (k >= 0) return t.read(k, 0, 0, A, A).data;
  const L = t.levels[0], r = level0(t), f = L.w / A;
  const out = new Uint8Array(A * A * 4);
  if (f < 1 || L.w !== L.h || f !== Math.round(f)) {
    // taille inhabituelle : echantillonnage simple
    for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
      const s = (Math.floor(y * L.h / A) * L.w + Math.floor(x * L.w / A)) * 4, d = (y * A + x) * 4;
      for (let c = 0; c < 4; c++) out[d + c] = r.data[s + c];
    }
    return out;
  }
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
    for (let yy = 0; yy < f; yy++) for (let xx = 0; xx < f; xx++) {
      const s = ((y * f + yy) * L.w + x * f + xx) * 4;
      s0 += r.data[s]; s1 += r.data[s + 1]; s2 += r.data[s + 2]; s3 += r.data[s + 3];
    }
    const n = f * f, d = (y * A + x) * 4;
    out[d] = s0 / n; out[d + 1] = s1 / n; out[d + 2] = s2 / n; out[d + 3] = s3 / n;
  }
  return out;
}
const same = (a, i, b, j) => Math.abs(a[i] - b[j]) < TH && Math.abs(a[i + 1] - b[j + 1]) < TH && Math.abs(a[i + 2] - b[j + 2]) < TH;

function dilate(m, w, h, r) {
  if (r <= 0) return m.slice();
  const t = new Uint8Array(m.length), out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) t[y * w + xx] = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x]) for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) out[yy * w + x] = 1;
  return out;
}
function erode(m, w, h, r) {
  const inv = m.map(v => v ? 0 : 1);
  return dilate(inv, w, h, r).map(v => v ? 0 : 1);
}
// garde les zones qui ressemblent a des logos : ni minuscules, ni enormes, avec des contours (pas un aplat du patron)
function logoLike(m, w, h, img, min, max) {
  const seen = new Uint8Array(m.length), out = new Uint8Array(m.length), st = [];
  const edge = p => { const i = p * 4; const x = p % w; if (x < 1 || p < w) return false; const g = (j) => Math.abs(img[i] - img[j]) + Math.abs(img[i + 1] - img[j + 1]) + Math.abs(img[i + 2] - img[j + 2]); return g(i - 4) + g(i - w * 4) > 90; };
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    const comp = []; st.push(i); seen[i] = 1;
    while (st.length) {
      const p = st.pop(); comp.push(p);
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && m[q] && !seen[q]) { seen[q] = 1; st.push(q); }
    }
    if (comp.length < min || comp.length > max) continue;
    let e = 0; for (const p of comp) if (edge(p)) e++;
    if (e < comp.length * 0.06) continue;
    for (const p of comp) out[p] = 1;
  }
  return out;
}
// retire les petites taches isolees
function dropSmall(m, w, h, min) {
  const seen = new Uint8Array(m.length), out = new Uint8Array(m.length), st = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    const comp = []; st.push(i); seen[i] = 1;
    while (st.length) {
      const p = st.pop(); comp.push(p);
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && m[q] && !seen[q]) { seen[q] = 1; st.push(q); }
    }
    if (comp.length >= min) for (const p of comp) out[p] = 1;
  }
  return out;
}

// Emplacements des sponsors d'une ecurie : identiques sur ses casques, absents (differents) chez les autres
// team : images d'analyse des casques de l'ecurie (au moins 2 pilotes differents) ; others : casques des autres ecuries
function sponsorMask(team, others) {
  const n = A * A, m = new Uint8Array(n);
  if (team.length < 2) return m;
  const t0 = team[0];
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    let agree = 0;
    for (let k = 1; k < team.length; k++) if (same(t0, i, team[k], i)) agree++;
    if (agree < Math.max(1, Math.ceil((team.length - 1) * 0.6))) continue;
    // partie commune a tous les casques (fond du patron, visiere, sangles) : pas un sponsor
    let gen = 0;
    for (const o of others) if (same(t0, i, o, i)) gen++;
    if (others.length && gen >= Math.max(1, others.length * 0.25)) continue;
    m[p] = 1;
  }
  return logoLike(erode(dilate(m, A, A, 2), A, A, 2), A, A, t0, 12, A * A * 0.03);
}

// remplissage des trous par moyennes successives (pyramide) : couleur et degrades du dessin autour
function pushPull(C, hole, w, h) {
  if (w <= 1 || h <= 1) return;
  const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2);
  const C2 = new Float32Array(w2 * h2 * 4), H2 = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, k = 0;
    for (let yy = y * 2; yy < Math.min(h, y * 2 + 2); yy++) for (let xx = x * 2; xx < Math.min(w, x * 2 + 2); xx++) {
      const p = yy * w + xx;
      if (hole[p]) continue;
      s0 += C[p * 4]; s1 += C[p * 4 + 1]; s2 += C[p * 4 + 2]; s3 += C[p * 4 + 3]; k++;
    }
    const q = y * w2 + x;
    if (k) { C2[q * 4] = s0 / k; C2[q * 4 + 1] = s1 / k; C2[q * 4 + 2] = s2 / k; C2[q * 4 + 3] = s3 / k; } else H2[q] = 1;
  }
  if (H2.some(v => v)) pushPull(C2, H2, w2, h2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (!hole[p]) continue;
    const q = Math.min(h2 - 1, y >> 1) * w2 + Math.min(w2 - 1, x >> 1);
    for (let c = 0; c < 4; c++) C[p * 4 + c] = C2[q * 4 + c];
  }
}
function blurHoles(C, hole, w, h, passes) {
  for (let k = 0; k < passes; k++) {
    const D = C.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!hole[p]) continue;
      for (let c = 0; c < 4; c++) D[p * 4 + c] = (C[(p - 1) * 4 + c] + C[(p + 1) * 4 + c] + C[(p - w) * 4 + c] + C[(p + w) * 4 + c]) / 4;
    }
    C.set(D);
  }
}

// Analyse d'une saison : emplacements de sponsors de chaque ecurie pour un patron de casque
// teams : { idEcurie: [fichiers .dds des casques de ses pilotes] }
function analyse(teams) {
  const imgs = {};
  for (const [id, files] of Object.entries(teams)) imgs[id] = files.map(f => { try { return small(new Texture(fs.readFileSync(f))); } catch (e) { return null; } }).filter(Boolean);
  const masks = {}, union = new Uint8Array(A * A);
  for (const [id, list] of Object.entries(imgs)) {
    if (list.length < 2) continue;
    const others = [].concat(...Object.entries(imgs).filter(([k]) => k !== id).map(([, l]) => l));
    masks[id] = sponsorMask(list, others);
    for (let p = 0; p < union.length; p++) if (masks[id][p]) union[p] = 1;
  }
  return { masks, union, imgs };
}

// Fabrique le casque : ton dessin, sponsors effaces, ceux de l'ecurie poses
// o = { playerFile, teamFiles (casques de l'ecurie, le premier sert de modele), mask (sponsors de l'ecurie), union, out }
function build(o) {
  const P = new Texture(Buffer.from(fs.readFileSync(o.playerFile)));
  const T0 = new Texture(fs.readFileSync(o.teamFiles[0]));
  const T1 = o.teamFiles[1] ? new Texture(fs.readFileSync(o.teamFiles[1])) : null;
  const L = P.levels[0], W = L.w, Hh = L.h;
  const pS = small(P);
  // effacement : tous les emplacements de sponsors de la saison (un peu elargis), bouches a la resolution d'analyse
  const erase = dilate(o.union, A, A, 2);
  const fill = new Float32Array(A * A * 4);
  for (let i = 0; i < fill.length; i++) fill[i] = pS[i];
  pushPull(fill, erase.slice(), A, A);
  blurHoles(fill, erase, A, A, 6);
  const put = dilate(o.mask, A, A, 1);
  const p0 = level0(P), t0 = T0.w === W && T0.h === Hh ? level0(T0) : null, t1 = T1 && T1.w === W && T1.h === Hh ? level0(T1) : null;
  const before = { x0: 0, y0: 0, w: W, h: Hh, data: p0.data.slice() };
  const d = p0.data, fx = A / W, fy = A / Hh;
  for (let y = 0; y < Hh; y++) {
    const ay = Math.min(A - 1, Math.floor(y * fy));
    for (let x = 0; x < W; x++) {
      const ax = Math.min(A - 1, Math.floor(x * fx)), a = ay * A + ax, i = (y * W + x) * 4;
      const inPut = put[a] && t0 && (!t1 || same(t0.data, i, t1.data, i));
      if (inPut) { d[i] = t0.data[i]; d[i + 1] = t0.data[i + 1]; d[i + 2] = t0.data[i + 2]; continue; }
      if (erase[a]) {
        // couleur de remplissage interpolee (bilineaire) pour un raccord doux
        const gx = Math.max(0, Math.min(A - 1.001, x * fx - 0.5)), gy = Math.max(0, Math.min(A - 1.001, y * fy - 0.5));
        const x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
        for (let c = 0; c < 3; c++) {
          const q = (k, l) => fill[((y0 + l) * A + x0 + k) * 4 + c];
          d[i + c] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
        }
      }
    }
  }
  P.write(0, p0);
  if (P.mips > 1) P.propagate(before, p0);
  fs.writeFileSync(o.out, P.buf);
  return { out: o.out, w: W, h: Hh };
}

module.exports = { analyse, build, small, sponsorMask, A };

// ---- methode par emplacements (fiable) ----
// slots : emplacements de sponsors du patron (rectangles 0..1) :
//   mode 'plate' : plaque complete (barre de sponsors du menton) copiee telle quelle depuis le casque d'un pilote de l'ecurie ;
//   mode 'decal' : ton contenu y est remplace par ta couleur de fond, puis les logos de l'ecurie (ce qui est identique sur
//                  les casques de ses deux pilotes) y sont poses, comme des autocollants ;
// erase : zones a effacer en plus (tes propres sponsors ailleurs sur le casque), remplies avec la couleur autour.
function ringColor(d, W, H, r) {
  // couleur la plus frequente juste autour de la zone (fond du dessin)
  const x0 = Math.floor(r.x0 * W), x1 = Math.ceil(r.x1 * W), y0 = Math.floor(r.y0 * H), y1 = Math.ceil(r.y1 * H);
  const m = Math.max(3, Math.round(W / 400)), counts = new Map();
  let best = null, bn = 0;
  const add = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4, k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
    const e = counts.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; counts.set(k, e);
    if (e[0] > bn) { bn = e[0]; best = e; }
  };
  for (let x = x0 - m; x < x1 + m; x++) for (let k = 1; k <= m; k++) { add(x, y0 - k); add(x, y1 + k - 1); }
  for (let y = y0; y < y1; y++) for (let k = 1; k <= m; k++) { add(x0 - k, y); add(x1 + k - 1, y); }
  return best ? [best[1] / best[0], best[2] / best[0], best[3] / best[0]] : [128, 128, 128];
}
function build2(o) {
  const P = new Texture(Buffer.from(fs.readFileSync(o.playerFile)));
  const T0 = new Texture(fs.readFileSync(o.teamFiles[0]));
  const T1 = o.teamFiles[1] ? new Texture(fs.readFileSync(o.teamFiles[1])) : null;
  const L = P.levels[0], W = L.w, H = L.h;
  // casques de l'ecurie remis a la taille du tien (ils peuvent etre plus petits ou plus grands)
  const fit = T => {
    if (!T) return null;
    const r = level0(T), tw = T.levels[0].w, th = T.levels[0].h;
    if (tw === W && th === H) return r;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      const ty = Math.min(th - 1, Math.floor((y + 0.5) * th / H));
      for (let x = 0; x < W; x++) {
        const tx = Math.min(tw - 1, Math.floor((x + 0.5) * tw / W)), s = (ty * tw + tx) * 4, i = (y * W + x) * 4;
        out[i] = r.data[s]; out[i + 1] = r.data[s + 1]; out[i + 2] = r.data[s + 2]; out[i + 3] = r.data[s + 3];
      }
    }
    return { data: out };
  };
  const p0 = level0(P), t0 = fit(T0), t1 = fit(T1);
  const before = { x0: 0, y0: 0, w: W, h: H, data: p0.data.slice() };
  const d = p0.data, orig = before.data;
  const zones = (o.erase || []).map(r => Object.assign({ mode: 'erase' }, r)).concat((o.slots || []).map(r => Object.assign({ mode: 'decal' }, r)));
  for (const r of zones) {
    const col = ringColor(orig, W, H, r);
    const x0 = Math.max(0, Math.floor(r.x0 * W)), x1 = Math.min(W, Math.ceil(r.x1 * W)), y0 = Math.max(0, Math.floor(r.y0 * H)), y1 = Math.min(H, Math.ceil(r.y1 * H));
    // bords arrondis pour les plaques (forme de pilule)
    const rad = r.mode === 'plate' ? (y1 - y0) / 2 : 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (rad) {
        const cx = x < x0 + rad ? x0 + rad : x > x1 - rad ? x1 - rad : x, cy = y0 + rad;
        if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
      }
      const i = (y * W + x) * 4;
      if (r.mode === 'plate' && t0) { d[i] = t0.data[i]; d[i + 1] = t0.data[i + 1]; d[i + 2] = t0.data[i + 2]; continue; }
      if (r.mode === 'decal' && t0 && (!t1 || same(t0.data, i, t1.data, i))) { d[i] = t0.data[i]; d[i + 1] = t0.data[i + 1]; d[i + 2] = t0.data[i + 2]; continue; }
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2];
    }
  }
  P.write(0, p0);
  if (P.mips > 1) P.propagate(before, p0);
  fs.writeFileSync(o.out, P.buf);
  return { out: o.out };
}
module.exports.build2 = build2;
