'use strict';
// Circuit et tours simules pour tester « Où je perds du temps » : une boucle fermee, une vitesse limite par la courbure,
// et des pilotes qui freinent plus tot, passent moins vite ou reaccelerent plus tard dans certains virages.
const PTS = [[0, 0], [420, 0], [560, 40], [500, 170], [640, 330], [900, 420], [860, 560], [560, 470], [420, 330], [300, 300], [260, 520], [60, 600], [-60, 480], [120, 260], [-60, 200], [-240, 120], [-220, 0]];
const SC = 1.7;

function build() {
  const n = PTS.length, P = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [PTS[(i + n - 1) % n], PTS[i], PTS[(i + 1) % n], PTS[(i + 2) % n]];
    for (let j = 0; j < 200; j++) { const t = j / 200, f = k => SC * 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); P.push([f(0), f(1)]); }
  }
  // un point par metre
  const out = [P[0]]; let left = 1;
  for (let i = 1; i <= P.length; i++) { let a = P[i - 1]; const b = P[i % P.length]; let L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (L >= left) { a = [a[0] + (b[0] - a[0]) * left / L, a[1] + (b[1] - a[1]) * left / L]; out.push(a); L -= left; left = 1; } left -= L; }
  const m = out.length, lim = new Array(m);
  for (let i = 0; i < m; i++) {
    const w = 12, a = out[(i + m - w) % m], b = out[i], c = out[(i + w) % m];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    const k = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) / w;
    lim[i] = Math.min(88, Math.sqrt(26 / Math.max(k, 1e-5)));
  }
  return { len: m, xy: out, lim };
}
// faults : [{ at (0 a 1), early m, slow (0 a 1), late m }]
function drive(T, faults, grip) {
  const m = T.len, v = T.lim.map(x => Math.min(88, x * (grip || 1)));
  for (const f of faults || []) {
    // le virage : le point le plus lent autour de « at »
    let c = Math.round(f.at * m); for (let i = c - 120; i <= c + 120; i++) if (T.lim[(i + m) % m] < T.lim[(c + m) % m]) c = i;
    const low = v[(c + m) % m] * (f.slow || 1), a = c - (f.early || 0), b = c + (f.late || 0);
    for (let i = a; i <= b; i++) v[(i + m) % m] = Math.min(v[(i + m) % m], low);
  }
  for (let r = 0; r < 2; r++) for (let i = m - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % m] ** 2 + 2 * 34));
  for (let r = 0; r < 2; r++) for (let i = 0; i < m; i++) { const p = v[(i + m - 1) % m]; v[i] = Math.min(v[i], Math.sqrt(p * p + 2 * Math.min(11, 620 / p))); }
  const gas = [], brake = []; let t = 0; const at = [0];
  for (let i = 0; i < m; i++) { const nx = v[(i + 1) % m], acc = (nx * nx - v[i] * v[i]) / 2; brake.push(acc < -8 ? 1 : 0); gas.push(acc < -1 ? 0 : acc > 0.3 || v[i] > 85 ? 1 : 0.5); t += 1 / ((v[i] + nx) / 2); at.push(t * 1000); }
  return { v, gas, brake, at, ms: Math.round(t * 1000) };
}
module.exports = { build, drive };
