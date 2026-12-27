// Presentation d'avant-course, comme a la television : titre, circuit en 3D, pneus, premiers de la grille et toi, remontee de grille, grille complete.
// window.Presentation.jouer(donnees, { son }) -> Promise(true pour lancer la course, false pour revenir). Donnees : app/lib/presentation.js.
// Toute l'image depend d'un seul temps (en secondes) : passer, revenir ou filmer ne demande rien d'autre que de changer ce temps.
import * as THREE from 'three';
import { RoomEnvironment } from '../../vendor/RoomEnvironment.js';

const ROUGE = 0xff1f1f, BLEU = 0x2f8bff, JAUNE = 0xffd21f, VERT = 0x2bea6b, NUIT = 0x05070f;
const css = c => '#' + c.toString(16).padStart(6, '0');
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const part = (t, a, b) => clamp((t - a) / (b - a));          // avancement de a vers b
const doux = x => x * x * (3 - 2 * x);
const sortie = x => 1 - Math.pow(1 - x, 4);                  // part vite, arrive doucement
const mix = (a, b, k) => a + (b - a) * k;
const POLICE = "'Arch', 'Bahnschrift', 'Segoe UI', sans-serif";

// ---------- deroule (s) ; une partie sans donnees (circuit illisible, grille pas encore faite) est sautee ----------
const MESURE = 2.4; // une mesure de la musique : chaque partie en dure un nombre entier
const vedettes = d => (d.vedettes || []).map(i => d.grille[i]);
// remontee de grille : les lignes qu'on n'a pas encore vues en grand, deux voitures par ligne (trois quand le plateau est grand)
function rangees(d) {
  const par = d.grille.length > 26 ? 3 : 2, vus = (d.vedettes || []).slice(0, 3).join() === '0,1,2' ? 2 : 0, out = [];
  if (d.grille.length > 4) for (let i = par === 2 ? vus : 0; i < d.grille.length; i += par) out.push(d.grille.slice(i, i + par));
  return out;
}
// voix : phrases du commentateur { url, dur } ; une partie attend la fin de la sienne. D.loc(nom, t) : temps dans la partie, a la cadence des animations.
function deroule(d, voix) {
  const v = voix || {}, pl = d.grille.length > 0, tient = (base, x) => Math.max(base, x ? Math.ceil((x.dur + 0.9) / MESURE) : 0) * MESURE;
  const P = [['titre', tient(3, v.titre), true, 6], ['circuit', tient(9, v.circuit), !!d.circuit.pts, 22], ['pneus', tient(5, v.pneus), !!(d.pneus && d.pneus.length), 12], ['carton', tient(v.carton ? 2 : 1, v.carton), pl, 3.6]];
  let t = 0; const D = { rythme: {}, ved: [] };
  for (const [nom, s, la, base] of P) if (la) { D[nom] = [t, t + s]; D.rythme[nom] = base / s; t += s; }
  if (pl) {
    const t0 = t; vedettes(d).forEach((g, i) => { const s = tient(1, (v.vedettes || [])[i]); D.ved.push([t, t + s]); t += s; });
    if (t > t0) D.vedettes = [t0, t];
    const R = rangees(d), n = R.length;
    if (n) { const s = Math.ceil(Math.max(Math.min(n * 1.2, 16.8), v.remontee ? v.remontee.dur + 0.9 : 0) / MESURE) * MESURE; D.remontee = [t, t + s]; t += s; }
    D.grille = [t, t + 9.6]; t += 9.6;
  }
  D.fin = t; D.loc = (nom, x) => (x - D[nom][0]) * (D.rythme[nom] || 1);
  return D;
}

// ---------- petits outils 3D ----------
function toile(w, h, dessine) { const c = document.createElement('canvas'); c.width = w; c.height = h; dessine(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function ecrit(txt, { px = 120, col = '#fff', espace = 0, fond = null, marge = 20, poids = 700 } = {}) {
  const m = document.createElement('canvas').getContext('2d'); m.font = `${poids} ${px}px ${POLICE}`; m.letterSpacing = espace + 'px';
  const w = Math.ceil(m.measureText(txt).width + marge * 2), h = Math.ceil(px * 1.12 + marge * 2);
  const map = toile(w, h, g => { if (fond) { g.fillStyle = fond; g.fillRect(0, 0, w, h); } g.font = m.font; g.letterSpacing = espace + 'px'; g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(txt, marge, h / 2 + px * 0.04); });
  return { map, ratio: w / h };
}
// texte pose a plat (haut du texte vers -z)
function auSol(txt, haut, opts) {
  const { map, ratio } = ecrit(txt, opts);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(haut * ratio, haut), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2;
  return m;
}
function camera(cam, cles, t) { // cles : [t, position, cible, focale]
  let i = 0; while (i < cles.length - 2 && t > cles[i + 1][0]) i++;
  const a = cles[i], b = cles[i + 1], k = doux(part(t, a[0], b[0]));
  cam.position.set(...a[1].map((v, n) => mix(v, b[1][n], k)));
  cam.lookAt(...a[2].map((v, n) => mix(v, b[2][n], k)));
  cam.fov = mix(a[3], b[3], k); cam.updateProjectionMatrix();
}
const alea = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- circuit : trace centre, tourne dans la largeur, 10 unites de demi-longueur ----------
function trace(c) {
  const P = c.pts, n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, mz = P.reduce((s, p) => s + p[2], 0) / n;
  let xx = 0, zz = 0, xz = 0;
  for (const p of P) { const x = p[0] - mx, z = p[2] - mz; xx += x * x; zz += z * z; xz += x * z; }
  const a = -0.5 * Math.atan2(2 * xz, xx - zz), ca = Math.cos(a), sa = Math.sin(a);
  let q = P.map(p => { const x = p[0] - mx, z = p[2] - mz; return [x * ca - z * sa, p[1], x * sa + z * ca]; });
  // la ligne droite des stands devant : on la voit mieux
  if (q[0][2] < 0) q = q.map(p => [-p[0], p[1], -p[2]]);
  const x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), z0 = Math.min(...q.map(p => p[2])), z1 = Math.max(...q.map(p => p[2])), y0 = Math.min(...q.map(p => p[1]));
  const e = Math.min(20 / (x1 - x0), 14.5 / (z1 - z0));
  const pts = q.map(p => new THREE.Vector3((p[0] - (x0 + x1) / 2) * e, (p[1] - y0) * e * 2.2, (p[2] - (z0 + z1) / 2) * e));
  const at = s => { const k = ((s % 1) + 1) % 1 * n, i = Math.floor(k) % n; return pts[i].clone().lerp(pts[(i + 1) % n], k - Math.floor(k)); };
  const dir = s => at(s + 1.5 / n).sub(at(s - 1.5 / n)).setY(0).normalize();
  const cote = s => { const d = dir(s); return new THREE.Vector3(-d.z, 0, d.x); };          // droite du sens de la marche
  let aire = 0; for (let i = 0; i < n; i++) { const p = pts[i], r = pts[(i + 1) % n]; aire += p.x * r.z - r.x * p.z; }
  const dehors = s => cote(s).multiplyScalar(aire > 0 ? -1 : 1);                             // vers l'exterieur du circuit
  return { n, pts, at, dir, cote, dehors, echelle: e };
}
// ruban de s0 a s1 (tours) ; geo.setDrawRange le fait avancer
function ruban(T, s0, s1, larg, y, mat, bord = 0, decal = 0) {
  if (s1 <= s0) s1 += 1;
  const N = Math.max(2, Math.ceil((s1 - s0) * T.n)), v = [], uv = [], idx = [];
  for (let k = 0; k <= N; k++) {
    const s = s0 + (s1 - s0) * k / N, p = T.at(s).add(T.cote(s).multiplyScalar(decal)), c = T.cote(s).multiplyScalar(larg / 2);
    v.push(p.x - c.x, p.y + y, p.z - c.z, p.x + c.x, p.y + y, p.z + c.z); uv.push(k / N, 0, k / N, 1);
    if (bord) { v.push(p.x - c.x, bord, p.z - c.z, p.x + c.x, bord, p.z + c.z); uv.push(k / N, 0, k / N, 1); }
    const w = bord ? 4 : 2, i = k * w;
    if (k < N) { idx.push(i, i + 1, i + w, i + 1, i + w + 1, i + w); if (bord) idx.push(i + 2, i, i + w, i + 2, i + w, i + w + 2, i + 1, i + 3, i + w + 1, i + 3, i + w + 3, i + w + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat), par = bord ? 18 : 6;
  m.avance = k => g.setDrawRange(0, Math.round(N * clamp(k)) * par);
  return m;
}

// ---------- 1. circuit : une maquette eclairee, posee sur un sol sombre ----------
function sceneCircuit(d, env) {
  const c = d.circuit, T = trace(c), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 300), W = 0.3, H = 0.12, accent = new THREE.Color(d.marque.couleur);
  T.pts.forEach(p => { p.y *= 0.8; });
  S.background = new THREE.Color(0x04081c); S.fog = new THREE.Fog(0x04081c, 26, 58); S.environment = env; S.environmentIntensity = 0.32;
  const nappe = toile(2048, 2048, (g, w) => {
    const r = g.createRadialGradient(w / 2, w * .5, 0, w / 2, w * .5, w * .5); r.addColorStop(0, '#1c3479'); r.addColorStop(.28, '#12225a'); r.addColorStop(.6, '#080f2e'); r.addColorStop(1, '#04081c'); g.fillStyle = r; g.fillRect(0, 0, w, w);
    g.strokeStyle = 'rgba(140,175,255,.07)'; g.lineWidth = 1.5; for (let i = 0; i <= 64; i++) { const v = i * w / 64; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, w); g.moveTo(0, v); g.lineTo(w, v); g.stroke(); }
    g.fillStyle = 'rgba(180,205,255,.22)'; for (let i = 0; i <= 64; i += 4) for (let j = 0; j <= 64; j += 4) { g.fillRect(i * w / 64 - 5, j * w / 64 - 1, 10, 2); g.fillRect(i * w / 64 - 1, j * w / 64 - 5, 2, 10); }
  });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshStandardMaterial({ map: nappe, roughness: 0.42, metalness: 0.25 })); sol.rotation.x = -Math.PI / 2; sol.position.y = -0.03; sol.receiveShadow = true;
  const lum = new THREE.DirectionalLight(0xe6eeff, 3.4); lum.position.set(-10, 13, 3); lum.castShadow = true; lum.shadow.mapSize.set(2048, 2048); Object.assign(lum.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 }); lum.shadow.radius = 4; lum.shadow.bias = -0.0004;
  const contre = new THREE.PointLight(accent, 34, 26); contre.position.set(12, 5, -9); const bleu = new THREE.PointLight(0x3a7bff, 40, 26); bleu.position.set(-13, 4, 8);
  S.add(sol, new THREE.HemisphereLight(0x86a8ff, 0x060a20, 0.8), lum, contre, bleu);
  const cc = T.pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(T.n);
  for (const k of [0.3, 0.45, 0.6, 1.35, 1.6, 1.95, 2.4]) S.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(T.pts.map(p => new THREE.Vector3(cc.x + (p.x - cc.x) * k, 0, cc.z + (p.z - cc.z) * k))), new THREE.LineBasicMaterial({ color: 0x86a8ff, transparent: true, opacity: 0.13 })));
  const std = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.5 }, o)), DS = { side: THREE.DoubleSide };
  const flou = toile(4, 128, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#000'); r.addColorStop(.5, '#fff'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const lueur = (a, b, larg, col, y, force = 0.5) => { const m = ruban(T, a, b, larg, y, new THREE.MeshBasicMaterial({ color: col, map: flou, transparent: true, opacity: force, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.force = force; m.renderOrder = 2; S.add(m); return m; };
  const vif = color => new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide, transparent: true });
  const socle = ruban(T, 0, 1, W * 1.9, H, std(0x33488f, { side: THREE.DoubleSide, roughness: 0.3, metalness: 0.55 }), -0.03), piste = ruban(T, 0, 1, W, H + 0.012, std(0x14161f, { side: THREE.DoubleSide, roughness: 0.7 })); socle.castShadow = true; piste.receiveShadow = socle.receiveShadow = true; S.add(socle, piste);
  const lignes = [1, -1].map(e => { const r = ruban(T, 0, 1, 0.018, H + 0.02, vif(0xe9eefc), 0, e * W * 0.47); S.add(r); return r; }), halo = lueur(0, 1, W * 5, d.marque.couleur, -0.012, 0.36);
  // un trait de lumiere fait le tour, comme une voiture
  const comete = ruban(T, 0, 1, W * 0.42, H + 0.03, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { h: { value: 0 }, c: { value: accent }, k: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 u; uniform float h, k; uniform vec3 c; void main(){ float d = fract(h - u.x), q = pow(max(0., 1. - d / .13), 2.) * (1. - pow(abs(u.y * 2. - 1.), 2.)); gl_FragColor = vec4(mix(c, vec3(1.), smoothstep(.03, 0., d)) * 1.6, q * k); }' })); comete.renderOrder = 4; S.add(comete);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), libre = (p, r) => T.pts.every(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > r * r), v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const courbe = u => { const a = T.dir(u - 0.006), b = T.dir(u + 0.006); return a.x * b.z - a.z * b.x; };
  // vibreurs dans les virages
  const NV = 900, vib = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.6 }), NV * 2); let nv = 0;
  for (let k = 0; k < NV; k++) { const u = k / NV, x = courbe(u); if (Math.abs(x) < 0.035) continue; const f = T.dir(u); for (const e of [1, -1]) { const p = T.at(u).add(T.cote(u).multiplyScalar(e * W * 0.6)); p.y += H + 0.008; M.compose(p, Q.setFromAxisAngle(Y, Math.atan2(f.x, f.z)), v3(0.055, 0.03, 20 * 2.6 / NV)); vib.setMatrixAt(nv, M); vib.setColorAt(nv++, new THREE.Color(k % 4 < 2 ? d.marque.couleur : 0xf3f5fb)); } }
  vib.count = nv; S.add(vib);
  // tribunes et batiments : des volumes a deux etages, plus hauts dans les lignes droites
  const NB = 520, bloc = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.32, metalness: 0.35 }), NB * 2); bloc.castShadow = bloc.receiveShadow = true; let nb = 0;
  for (let k = 0; k < 230; k++) for (const e of [1, -1]) {
    const u = k / 230, tourne = courbe(u), r = alea(k * 7 + e), droit = Math.abs(tourne) < 0.02; if (u < 0.045 || u > 0.93 || (droit ? r > 0.3 : Math.sign(tourne) === e || r > 0.85) || nb > NB * 2 - 2) continue;
    const larg = 0.12 + alea(k + e * 3) * 0.16, p = T.at(u).add(T.cote(u).multiplyScalar(e * (W * 1.25 + larg / 2 + r * 0.1))); if (!libre(p, W * 0.95 + larg / 2)) continue;
    const h = 0.1 + alea(k * 3 + e) * (droit ? 0.3 : 0.14), f = T.dir(u); Q.setFromAxisAngle(Y, Math.atan2(f.x, f.z)); const y = p.y;
    M.compose(p.clone().setY(y + h / 2 - 0.03), Q, v3(larg, h + 0.06, 0.24)); bloc.setMatrixAt(nb, M); bloc.setColorAt(nb++, new THREE.Color([0x3c57b4, 0x2b4293, 0x4d6ccf][k % 3]));
    if (h > 0.2) { M.compose(p.clone().setY(y + h + 0.035), Q, v3(larg * 1.25, 0.025, 0.27)); bloc.setMatrixAt(nb, M); bloc.setColorAt(nb++, new THREE.Color(0xc9d6ff)); }
  }
  bloc.count = nb; S.add(bloc);
  // ligne de depart, stands vitres et tribune
  const f0 = T.dir(0), a0 = Math.atan2(f0.x, f0.z), dedans = T.dehors(0).multiplyScalar(-1), p0 = T.at(0), droite = new THREE.Group(); S.add(droite);
  const boite = (w, h, l, cote, y, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.copy(p0).add(dedans.clone().multiplyScalar(cote)).setY(p0.y + y); m.rotation.y = a0; m.castShadow = true; droite.add(m); return m; };
  const vitres = toile(512, 64, (g, w, h) => { g.fillStyle = '#0a1024'; g.fillRect(0, 0, w, h); for (let i = 0; i < 32; i++) for (let k = 0; k < 2; k++) { g.fillStyle = alea(i * 3 + k) > .25 ? `rgba(255,${225 + alea(i) * 25 | 0},190,${.55 + alea(i + k) * .45})` : '#1b2850'; g.fillRect(i * 16 + 2, k * 32 + 6, 12, 20); } });
  boite(0.42, 0.3, 2.6, 0.72, 0.13, new THREE.MeshBasicMaterial({ map: vitres })); boite(0.56, 0.035, 2.75, 0.7, 0.3, std(0xf0f4ff, { metalness: 0.3, roughness: 0.3 })); boite(0.3, 0.12, 1.1, 0.74, 0.38, std(0x5d7be0)); boite(0.34, 0.025, 1.2, 0.74, 0.455, std(0xf0f4ff));
  for (let i = 0; i < 4; i++) boite(0.13, 0.12 + i * 0.09, 2.2, -0.62 - i * 0.13, 0.03 + i * 0.045, std([0x4463c4, 0x3b56ad][i % 2], { roughness: 0.4 })); boite(0.6, 0.03, 2.3, -0.86, 0.56, std(0xf0f4ff, { metalness: 0.3, roughness: 0.3 }));
  const damier = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.12), new THREE.MeshBasicMaterial({ map: toile(128, 32, g => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(i * 8, j * 8, 8, 8); } }) })); damier.rotation.order = 'YXZ'; damier.rotation.set(-Math.PI / 2, a0, 0); damier.position.copy(p0).setY(p0.y + H + 0.035); droite.add(damier);
  // texte pose le long du trace, sur sa plaque, la ou il y a de la place
  function long(txt, s, dist, haut, col) {
    const m = auSol(txt, haut, { col, espace: 16, fond: 'rgba(5,9,30,.86)', marge: 34 }), f = T.dir(s), o = T.dehors(s); let a = Math.atan2(-f.z, f.x); if (Math.cos(a) < -0.05) a += Math.PI;
    m.material.toneMapped = false; m.rotation.y = a; m.position.copy(T.at(s)).add(o.multiplyScalar(dist)).setY(0.03); m.renderOrder = 3; S.add(m); return m;
  }
  function large(txt, a, b, dist, haut, col) {
    let mieux = null; const l = b > a ? b - a : b - a + 1;
    for (let k = 3; k <= 7; k++) for (const e of [1, -1]) {
      const s = a + l * k / 10, f = T.dir(s), m = T.at(s).add(T.dehors(s).multiplyScalar(dist * e)); let q9 = 9;
      for (const u of [-2.6, -1.3, 0, 1.3, 2.6]) { const q = m.clone().add(f.clone().multiplyScalar(u * haut)); for (const p of T.pts) q9 = Math.min(q9, Math.hypot(p.x - q.x, p.z - q.z)); }
      const note = Math.min(q9, dist * 0.95) - Math.abs(k - 5) * 0.02 + (e > 0 ? 0.03 : 0) - (m.x < -8.5 ? 0.6 : 0); // a gauche, le panneau le cacherait
      if (!mieux || note > mieux.note) mieux = { note, s, e };
    }
    return long(txt, mieux.s, dist * mieux.e, haut, col);
  }
  const zone = (a, b, col, txt, dist, haut) => { const r = ruban(T, a, b, W * 0.92, H + 0.024, vif(col)); S.add(r); return { r, g: lueur(a, b, W * 4.6, col, 0, 0.75), l: large(txt, a, b, dist, haut, css(col)) }; };
  const sect = c.secteurs ? [[0, c.secteurs[0], ROUGE], [c.secteurs[0], c.secteurs[1], BLEU], [c.secteurs[1], 1, JAUNE]].map(([a, b, col], i) => zone(a, b, col, 'SECTEUR ' + (i + 1), 1.3, 0.72)) : [];
  const drs = (c.drs || []).map(([a, b], i) => zone(a, b, VERT, 'ZONE DRS ' + (i + 1), 1.05, 0.55));
  const montreZone = (x, a, z) => { x.r.avance(doux(a)); x.g.avance(doux(a)); x.r.visible = x.g.visible = z > 0 && a > 0; x.r.material.opacity = z; x.g.material.opacity = z * x.g.force; x.l.visible = z > 0 && a > 0.5; x.l.material.opacity = z * part(a, 0.5, 1); };
  // un mat par virage ; son nom est ecrit par-dessus l'image (rendHabillage)
  const matTige = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }), tete = new THREE.MeshBasicMaterial({ color: d.marque.couleur, toneMapped: false });
  const vir = (c.virages || []).map((v, i) => { const G = new THREE.Group(), t = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), matTige), b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), tete); t.position.y = 0.5; G.add(t, b); G.position.copy(T.at(v.s)).setY(T.at(v.s).y + H); S.add(G); return { G, nom: String(v.n), h: 0.5 }; });
  // mur au nom du circuit, pour la descente sur la ligne
  const g = c.geo, deg = (x, p, n) => { const v = Math.abs(x), D = Math.floor(v), m = Math.floor((v - D) * 60); return D + '° ' + String(m).padStart(2, '0') + "' " + String(Math.floor(((v - D) * 60 - m) * 60)).padStart(2, '0') + '" ' + (x >= 0 ? p : n); };
  const murs = [[c.name.toUpperCase() + '     ' + (g ? deg(g.lat, 'N', 'S') + '   ' + deg(g.lon, 'E', 'O') + '     ' : ''), 3, 2.3, d.marque.couleur], [(d.gp + '  ' + (d.annee || '')).toUpperCase() + '     ', 1.5, 4.9, '#1a2f96']].map(([txt, h, y, fd]) => {
    const { map, ratio } = ecrit(txt, { px: 130, marge: 10 }); map.wrapS = THREE.RepeatWrapping; const r = 24; map.repeat.x = -Math.max(1, Math.round(2 * Math.PI * r / (h * ratio)));
    const o = { side: THREE.BackSide, fog: false, toneMapped: false }, fond = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.1, r + 0.1, h, 96, 1, true), new THREE.MeshBasicMaterial(Object.assign({ color: fd }, o))), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h * 0.8, 96, 1, true), new THREE.MeshBasicMaterial(Object.assign({ map, transparent: true }, o)));
    const G = new THREE.Group(); G.add(fond, m); G.position.y = y; S.add(G); return G;
  });
  const r0 = f0.clone().multiplyScalar(-1), cles = [[0, [-13, 5, 13], [-1, 0, 1], 30], [2.6, [-9, 15.6, 22.6], [-3.9, 0, 0.6], 36], [9.5, [-5.5, 18.9, 22.6], [-4.2, 0, 0.7], 36], [17, [-1.5, 18.4, 23.2], [-3.6, 0.2, 0.6], 36], [19.8, [p0.x + r0.x * 6, p0.y + 1.5, p0.z + r0.z * 6], [p0.x, p0.y + 0.75, p0.z], 42], [22, [p0.x + r0.x * 1.4, p0.y + 0.26, p0.z + r0.z * 1.4], [p0.x + f0.x * 6, p0.y + 0.7, p0.z + f0.z * 6], 50]];
  const v = new THREE.Vector3(), ecran = p => { v.copy(p).project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
  // hauteur des mats : un nom qui en toucherait un autre monte d'un cran
  camera(cam, cles, 16); cam.updateMatrixWorld(); { const pose = [], dim = x => [0.016 + x.nom.length * 0.0082, 0.042]; for (const x of vir.filter(x => x.nom).sort((a, b) => ecran(b.G.position)[1] - ecran(a.G.position)[1])) for (x.h = 0.5; ; x.h += 0.25) { const e = ecran(x.G.position.clone().setY(x.G.position.y + x.h)), [w, h] = dim(x); if (x.h > 3 || pose.every(q => Math.abs(q[0] - e[0]) > (q[2] + w) / 2 || Math.abs(q[1] - e[1]) > h)) { pose.push([e[0], e[1], w]); break; } } }
  return { S, cam, vir, rend(t) {
    const e = doux(part(t, 0.2, 2.4)); [piste, socle, halo, ...lignes].forEach(x => x.avance(e)); vib.count = Math.round(nv * e); bloc.count = Math.round(nb * doux(part(t, 0.6, 2.8)));
    const h = sortie(part(t, 0.9, 2)); droite.visible = h > 0; droite.scale.y = Math.max(0.01, h);
    comete.visible = t > 2.2; comete.material.uniforms.h.value = (t - 2.2) / 6.5; comete.material.uniforms.k.value = part(t, 2.2, 3);
    sect.forEach((x, i) => montreZone(x, part(t, 2.6 + i * 0.7, 3.8 + i * 0.7), 1 - part(t, 9, 9.5)));
    drs.forEach((x, i) => montreZone(x, part(t, 9.8 + i * 0.5, 10.8 + i * 0.5), 1 - part(t, 13.4, 13.9)));
    vir.forEach((x, i) => { const a = sortie(part(t, 14 + i * 0.05, 14.5 + i * 0.05)) * (1 - part(t, 17.4, 17.8)); x.G.visible = a > 0; x.a = a; x.G.children[0].scale.y = Math.max(0.01, x.h * a); x.G.children[0].position.y = x.h * a / 2; x.G.children[1].position.y = 0.03; });
    murs.forEach((x, i) => { x.visible = t > 18.5; x.rotation.y = t * (i ? -0.03 : 0.035); });
    camera(cam, cles, t); cam.updateMatrixWorld();
  }, ecran: x => ecran(v.copy(x.G.position).setY(x.G.position.y + x.h * x.a).clone()) };
}

// ---------- 2. la ligne droite des stands : les pneus, puis la grille devant elle ----------
const BRUIT = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float b(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a*b(p); p = p*2.03 + 7.1; a *= .5; } return s; }`;
const MARQUES = { Pirelli: ['#ffd900', '#c4000f'], Michelin: ['#17469e', '#ffe500'], Goodyear: ['#0a3ea0', '#ffd100'], Bridgestone: ['#d7000f', '#ffffff'], Firestone: ['#c8102e', '#ffffff'], Yokohama: ['#d7000f', '#ffffff'], Hankook: ['#f26a00', '#ffffff'], Dunlop: ['#ffd100', '#111111'] };
function sceneLigne(d, env) {
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900), brume = new THREE.Color(0xc3d2e2), v3 = (x, y, z) => new THREE.Vector3(x, y, z), accent = d.marque.couleur;
  S.fog = new THREE.Fog(0xc3d2e2, 30, 190); S.environment = env; S.environmentIntensity = 0.55;
  const ciel = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 }, brume: { value: brume } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: BRUIT + `varying vec3 v; uniform float t; uniform vec3 brume; void main(){ vec3 n = normalize(v); float y = max(n.y, .012); vec2 p = n.xz / (y + .12) * .55 + vec2(t*.008, 0.);
      float c = fbm(p*1.7), o = smoothstep(.46, .7, c), l = smoothstep(.35, .85, fbm(p*1.7 + vec2(.13,.1)));
      vec3 bleu = mix(vec3(.46,.66,.9), vec3(.13,.33,.7), pow(clamp(n.y*2.,0.,1.), .6)), nu = mix(vec3(1.), vec3(.64,.7,.79), l*o);
      gl_FragColor = vec4(mix(brume, mix(bleu, nu, o*.95), smoothstep(.0, .16, n.y)), 1.);
      #include <colorspace_fragment>
      }` })); S.add(ciel);
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.6); sun.position.set(-9, 10, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 1, far: 50 }); sun.shadow.radius = 5; sun.shadow.bias = -0.0004;
  S.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x4c4f57, 1.1));
  const std = (col, o) => new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.7 }, o)), boite = (w, h, p, x, y, z, mat, ombre) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, p), mat); m.position.set(x, y, z); m.castShadow = !!ombre; m.receiveShadow = true; S.add(m); return m; };
  const rep = (tex, x, y) => { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(x, y); return tex; };
  // bitume : grain, joints, gomme deposee sur la trajectoire
  const grain = rep(toile(1024, 1024, (g, w) => { g.fillStyle = '#4b4d53'; g.fillRect(0, 0, w, w); for (let i = 0; i < 90000; i++) { const v = 45 + alea(i) * 75 | 0; g.fillStyle = `rgba(${v},${v},${v + 5},.55)`; g.fillRect(alea(i + .3) * w, alea(i + .7) * w, 1.7, 1.7); } }), 6, 60);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(26, 260), std(0xb9bcc4, { map: grain, bumpMap: grain, bumpScale: 0.6, roughness: 0.82 })); sol.rotation.x = -Math.PI / 2; sol.position.z = -100; sol.receiveShadow = true;
  const gomme = new THREE.Mesh(new THREE.PlaneGeometry(14, 260), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.5, map: toile(512, 4, (g, w, h) => { for (const [x, l] of [[.18, .07], [.31, .06], [.69, .06], [.82, .07], [.5, .3]]) { const r = g.createLinearGradient((x - l) * w, 0, (x + l) * w, 0); r.addColorStop(0, 'rgba(8,8,11,0)'); r.addColorStop(.5, 'rgba(8,8,11,.6)'); r.addColorStop(1, 'rgba(8,8,11,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); } }) })); gomme.rotation.x = -Math.PI / 2; gomme.position.set(0, 0.004, -100);
  const herbe = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), std(0x55703c)); herbe.rotation.x = -Math.PI / 2; herbe.position.set(0, -0.05, -150); S.add(sol, gomme, herbe);
  // cases de la grille et ligne d'arrivee
  const blanc = std(0xf4f5f7, { roughness: 0.6 });
  for (let k = 0; k < 14; k++) { const x = k % 2 ? -2.9 : 2.9, z = 1.7 - k * 7; boite(2.5, 0.012, 0.16, x, 0.008, z, blanc); for (const e of [-1, 1]) boite(0.14, 0.012, 0.95, x + e * 1.18, 0.008, z + 0.5, blanc); }
  const arrivee = new THREE.Mesh(new THREE.PlaneGeometry(15, 0.9), new THREE.MeshBasicMaterial({ map: toile(1024, 64, g => { for (let i = 0; i < 64; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#eceef2' : '#1a1b20'; g.fillRect(i * 16, j * 16, 16, 16); } }) })); arrivee.rotation.x = -Math.PI / 2; arrivee.position.set(0, 0.009, 7.4); S.add(arrivee);
  for (const e of [-1, 1]) boite(0.16, 0.012, 260, e * 7.1, 0.008, -100, blanc);
  // murs avec le nom du circuit et du championnat
  const pub = rep(toile(2048, 128, (g, w, h) => { [[d.circuit.name.toUpperCase(), accent, '#fff'], [(d.marque.a + ' ' + d.marque.b).trim().toUpperCase(), '#f4f5f7', '#0b0d14']].forEach(([t, f, c], i) => { g.fillStyle = f; g.fillRect(i * w / 2, 0, w / 2, h); g.fillStyle = c; g.font = `700 78px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, (i + .5) * w / 2, h * .54, w / 2 - 60); }); }), 13, 1);
  for (const e of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(210, 1), std(0xffffff, { map: pub, roughness: 0.55 })); m.rotation.y = -e * Math.PI / 2; m.position.set(e * 9.3, 0.5, -90); S.add(m); boite(0.4, 1, 210, e * 9.52, 0.5, -90, std(0xe7eaef)); boite(0.08, 1.5, 210, e * 9.5, 1.75, -90, std(0xbfc9d4, { transparent: true, opacity: 0.28 })); }
  // tribunes pleines a gauche, stands vitres a droite
  const foule = rep(toile(1024, 512, (g, w, h) => { g.fillStyle = '#2d3343'; g.fillRect(0, 0, w, h); const C = ['#e8e9ee', '#c8323a', '#2c4f9c', '#e3b23c', '#8d95a5', '#d98a5b', '#3b4152', '#f2d6c4']; for (let r = 0; r < 26; r++) for (let i = 0; i < 128; i++) { if (alea(r * 131 + i) > .88) continue; const x = i * 8 + alea(i + r) * 3, y = r * 19.7 + 5; g.fillStyle = C[alea(i * 3 + r * 7) * C.length | 0]; g.fillRect(x, y + 5, 6, 10); g.fillStyle = '#d9a988'; g.fillRect(x + 1.2, y, 3.6, 5); } }), 22, 1);
  for (const [x, y, z0] of [[-15.5, 4.1, 0], [-24.5, 12.2, 0]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 9.5), new THREE.MeshLambertMaterial({ map: foule })); m.rotation.order = 'YXZ'; m.rotation.set(-0.72, Math.PI / 2, 0); m.position.set(x, y, -85 + z0); S.add(m); boite(0.3, 1.1, 190, x + 3.9, y - 3.4, -85, std(0xf2f4f8)); }
  boite(15, 0.28, 192, -24, 19.5, -85, std(0xf4f6fa, { metalness: 0.2, roughness: 0.4 })); for (let i = 0; i < 12; i++) boite(0.35, 19, 0.35, -30.5, 9.6, 6 - i * 16, std(0xdfe4ec));
  const verre = rep(toile(1024, 128, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#b9d3ee'); r.addColorStop(1, '#4b6a92'); g.fillStyle = r; g.fillRect(0, 0, w, h); g.fillStyle = '#e9eef6'; for (let i = 0; i < 16; i++) g.fillRect(i * 64, 0, 4, h); for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(25,32,52,.55)'; g.fillRect(alea(i) * w, h * .5, 10, h * .5); } }), 11, 1);
  const garage = rep(toile(1024, 256, (g, w, h) => { g.fillStyle = '#eef1f6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = '#10131c'; g.fillRect(i * 256 + 22, 40, 212, h); g.fillStyle = 'rgba(255,240,210,.75)'; g.fillRect(i * 256 + 50, 56, 156, 8); g.fillStyle = accent; g.fillRect(i * 256 + 22, 30, 212, 8); } }), 9, 1);
  for (const [h, y, x, map] of [[3.6, 1.8, 15, garage], [2.6, 5.1, 14.4, verre], [2.6, 8.2, 15.4, verre]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(190, h), std(0xffffff, { map, roughness: map === verre ? 0.12 : 0.6, metalness: map === verre ? 0.35 : 0 })); m.rotation.y = -Math.PI / 2; m.position.set(x, y, -85); S.add(m); boite(9, 0.4, 191, x + 3.6, y + h / 2 + 0.1, -85, std(0xf7f8fb, { roughness: 0.4 })); }
  // portique des feux
  const noir = std(0x14171f, { roughness: 0.35, metalness: 0.5 }), rouge = new THREE.MeshBasicMaterial({ color: 0xff1a1a, toneMapped: false }), eteint = std(0x2a0b0d);
  const feux = []; for (const [z, prem] of [[-15, 1], [-62, 0]]) { boite(20.6, 1.7, 0.9, 0, 8, z, noir, true); for (const e of [-1, 1]) boite(0.7, 9, 0.9, e * 10, 4.5, z, noir, true); const n = ecrit(d.circuit.name.toUpperCase(), { px: 120, espace: 8 }), h = 1.5, m = new THREE.Mesh(new THREE.PlaneGeometry(h * n.ratio, h), new THREE.MeshBasicMaterial({ map: n.map, transparent: true, toneMapped: false })); m.position.set(prem ? -5 : 0, 8, z + 0.47); S.add(m);
    boite(20.6, 0.12, 0.94, 0, 7.12, z, new THREE.MeshBasicMaterial({ color: accent, toneMapped: false }));
    if (prem) for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), eteint); b.position.set(3 + i * 1.15, 8, z + 0.48); S.add(b); feux.push(b); } }
  // ---- pneus
  const G0 = new THREE.Group(); S.add(G0); const liste = d.pneus || [];
  const metal = std(0x8f949f, { roughness: 0.22, metalness: 1 }), sombre = std(0x1d1f26, { roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide });
  const prof = [[0.55, -0.36], [0.66, -0.41], [0.8, -0.44], [0.9, -0.425], [0.96, -0.385], [0.988, -0.32], [0.998, -0.2], [1, 0], [0.998, 0.2], [0.988, 0.32], [0.96, 0.385], [0.9, 0.425], [0.8, 0.44], [0.66, 0.41], [0.55, 0.36]].map(([r, w]) => new THREE.Vector2(r, w));
  const rainures = n => { const t = toile(1024, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#000'; g.lineWidth = n > 1 ? 11 : 8; for (let i = 0; i < 24; i++) for (const e of [0, 1]) { const x = i * w / 24, y = e ? h * .78 : h * .22; g.beginPath(); g.moveTo(x, h / 2); g.quadraticCurveTo(x + 26, (h / 2 + y) / 2, x + 14, y); g.stroke(); if (n > 1) { g.beginPath(); g.moveTo(x + 22, h / 2 + (e ? 14 : -14)); g.lineTo(x + 38, y); g.stroke(); } } g.fillRect; g.fillStyle = '#000'; if (n > 1) for (const y of [.4, .6]) g.fillRect(0, h * y - 4, w, 8); }); return t; };
  const arc = (g, txt, R, a0, px, sens = 1) => { g.font = `700 ${px}px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const l = [...txt].map(c => g.measureText(c).width + px * .06), tot = l.reduce((x, y) => x + y, 0) / R; let a = a0 - tot / 2; [...txt].forEach((c, i) => { a += l[i] / R / 2; g.save(); g.rotate(a); g.fillText(c, 0, -R); g.restore(); a += l[i] / R / 2; }); return tot; };
  const N = liste.length, ecart = Math.min(2.55, 11.4 / Math.max(1, N)), roues = liste.map((p, i) => {
    const G = new THREE.Group(), R = new THREE.Group(), pose = new THREE.Group(), relief = p.relief ? rainures(p.relief) : null; if (relief) relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
    const pn = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), std(relief ? 0xffffff : 0x17181c, { roughness: 0.78, map: relief ? toile(1024, 256, (g, w, h) => { g.fillStyle = '#1b1c21'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'multiply'; g.drawImage(relief.image, 0, 0); }) : null, envMapIntensity: 0.8 })); pn.castShadow = true; R.add(pn);
    const marque = toile(1024, 1024, (g, w) => { g.translate(w / 2, w / 2); const q = p.couleur, m = p.marque || '';
      g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2; for (const r of [.33, .345, .447, .455]) { g.beginPath(); g.arc(0, 0, w * r, 0, 7); g.stroke(); }
      g.fillStyle = q; const demi = m ? arc(g, m.toUpperCase(), w * .394, 0, 92) / 2 + .1 : 0; if (m) arc(g, m.toUpperCase(), w * .394, Math.PI, 92);
      g.strokeStyle = q; g.lineWidth = 26; for (const c of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, w * .394, c - Math.PI / 2 + (demi || .12), c + Math.PI / 2 - (demi || .12)); g.stroke(); } });
    const flanc = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.94, 96, 6), new THREE.MeshStandardMaterial({ map: marque, transparent: true, roughness: 0.55, emissive: 0xffffff, emissiveMap: marque, emissiveIntensity: 0.18, polygonOffset: true, polygonOffsetFactor: -2 }));
    { const u = flanc.geometry.attributes.uv, f = flanc.geometry.attributes.position; for (let k = 0; k < u.count; k++) { const x = f.getX(k), y = f.getY(k), r = Math.hypot(x, y); u.setXY(k, x / 2 + 0.5, y / 2 + 0.5); f.setZ(k, r < 0.8 ? mix(0.392, 0.44, (r - 0.6) / 0.2) : r < 0.9 ? mix(0.44, 0.425, (r - 0.8) / 0.1) : mix(0.425, 0.395, (r - 0.9) / 0.05)); } flanc.geometry.computeVertexNormals(); } flanc.position.y = 0.006; flanc.rotation.x = -Math.PI / 2; R.add(flanc);
    const levre = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.022, 16, 96), metal); levre.rotation.x = Math.PI / 2; levre.position.y = 0.37; const jante = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.5, 0.42, 64, 1, true), sombre); jante.position.y = 0.17; const fond = new THREE.Mesh(new THREE.CircleGeometry(0.56, 64), std(0x08090c)); fond.rotation.x = -Math.PI / 2; fond.position.y = 0.02; R.add(levre, jante, fond);
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; for (const e of [-0.13, 0.13]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.07, 0.46), metal); b.position.set(Math.sin(a + e * .55) * 0.32, 0.3, Math.cos(a + e * .55) * 0.32); b.rotation.set(0.09, a + e, 0); R.add(b); } }
    const col = new THREE.Color(p.couleur), moyeu = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.12, 40), sombre), ecrou = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.14, 6), std(col, { metalness: 0.7, roughness: 0.25 })); moyeu.position.y = 0.33; ecrou.position.y = 0.42; const cercle = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.009, 12, 96), new THREE.MeshBasicMaterial({ color: col })); cercle.rotation.x = Math.PI / 2; cercle.position.y = 0.385; R.add(moyeu, ecrou, cercle);
    R.rotation.x = Math.PI / 2; pose.add(R); G.add(pose); G.position.set((i - (N - 1) / 2) * ecart, 1, 0); G0.add(G);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: toile(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }) })); contact.rotation.x = -Math.PI / 2; contact.position.set(0, -0.988, 0); G.add(contact);
    return { G, pose };
  });
  const v = new THREE.Vector3(), LACET = 0.42;
  return { S, cam, rend(t, nom) {
    ciel.material.uniforms.t.value = t; G0.visible = nom === 'pneus';
    if (nom === 'remontee') { feux.forEach(f => { f.material = eteint; }); cam.position.set(0, 2.7, -58 + t * 72); cam.lookAt(0, 1.6, -80 + t * 72); cam.fov = 42; cam.updateProjectionMatrix(); return; }
    if (nom !== 'pneus') { const k = nom === 'grille' ? t : t - 9; feux.forEach((f, i) => { f.material = nom === 'grille' && t > 11.4 + i * 0.5 ? rouge : eteint; }); cam.position.set(mix(1.6, -1.2, k / 14), 2.4, 24 - k * 0.55); cam.lookAt(0, 3.6, -20); cam.fov = 38; cam.updateProjectionMatrix(); return; }
    feux.forEach(f => { f.material = eteint; });
    roues.forEach((r, i) => { const a = sortie(part(t, 0.4 + i * 0.13, 2.2 + i * 0.13)), x = (i - (N - 1) / 2) * ecart, z = part(t, 11, 11.8), tourne = doux(part(t, 1.7 + i * 0.1, 3 + i * 0.1)) * (1 - doux(part(t, 10.5, 11.1))); r.G.position.x = mix(x - 24, x, a) + z * z * 28; r.pose.rotation.set(0, 0, 0); r.pose.rotation.order = 'YXZ'; r.pose.rotation.y = -LACET * tourne; r.pose.rotation.z = -(r.G.position.x - x); });
    camera(cam, [[0, [-3, 0.45, 13], [1, 1.6, 0], 34], [2.6, [-1.6, 1.5, 15.2], [0, 1.95, 0], 31], [12, [1.8, 1.8, 14.2], [0, 1.95, 0], 31]], t); cam.updateMatrixWorld();
  }, ecran(i) { v.set((i - (N - 1) / 2) * ecart, 2.2, 0).project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; } };
}

// ---------- habillage (HTML par-dessus la 3D) ----------
const el = (cl, html = '', p) => { const e = document.createElement('div'); e.className = cl; e.innerHTML = html; if (p) p.append(e); return e; };
const net = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const montre = (e, k, tr = '') => { e.style.opacity = k; e.style.visibility = k > 0.003 ? 'visible' : 'hidden'; e.style.transform = tr; };
function habillage(d, racine, D) {
  const O = {}, H = [net(d.manche ? 'Manche ' + d.manche : d.seance), net(d.pays || d.circuit.name)].filter(Boolean).join(' · ');
  const marque = `<i class="pr-marque"><b>${net(d.marque.a)}</b>${d.marque.b ? `<span>${net(d.marque.b)}</span>` : ''}</i>`;
  O.fond = el('pr-fond', '<i></i><i></i><i></i><i></i><i></i><i></i>', racine);
  O.titre = el('pr-titre', `${marque}<small>${net(d.serie)}</small><h1>${net(d.gp)}</h1><em>${net([d.circuit.name, d.annee].filter(Boolean).join('  ·  '))}</em>`, racine);
  O.barH = el('pr-lame h', '', racine); O.barB = el('pr-lame b', '', racine);
  O.ombre = el('pr-ombre', '', racine);
  O.panneaux = (d.circuit.infos || []).map(p => el('pr-pan', `<h3>${net(p.titre)}</h3>` + p.lignes.map(l => `<div><span>${net(l[0])}</span><b>${net(l[1])}${l[2] ? `<u>${net(l[2])}</u>` : ''}</b></div>`).join(''), racine));
  O.virages = (d.circuit.virages || []).map(v => el('pr-vir', net(v.n), racine));
  if (D.pneus) {
    const f = d.fabricant, m = MARQUES[f] || ['#fff', '#111'];
    O.gommes = el('pr-gom', `<h3>${net(d.titrePneus || 'Pneus du Grand Prix')}${f ? `<i style="background:${m[0]};color:${m[1]}">${net(f)}</i>` : ''}</h3>` + ((d.gammes || []).length ? `<div><span>Tendre</span>${d.gammes.map(g => `<i class="${g.choisie ? 'on' : ''}" style="--c:${g.couleur || '#777'}">${net(g.nom)}</i>`).join('')}<span>Dur</span></div>` : ''), racine);
    O.pneus = d.pneus.map(p => { const e = el('pr-pn', `<b>${net(p.nom)}</b><i>${net(p.role)}</i>${p.gomme ? `<small>${net(p.gomme)}</small>` : ''}`, racine); e.style.setProperty('--c', p.couleur); return e; });
  }
  if (D.carton) {
    O.voile = el('pr-voile', '', racine);
    O.carton = el('pr-carton', `<div>${marque}<span>${H}</span><h1>${net(d.titreGrille || 'Grille de départ')}</h1><em>${net(d.circuit.name)}</em></div>`, racine);
    O.vedettes = vedettes(d).map(g => { const [prenom, ...nom] = String(g.name || '').split(' '), e = el('pr-ved', `${g.image ? `<img src="${net(g.image)}" alt="">` : ''}<div class="pr-num">${g.pos}</div><div class="pr-nom">${g.me ? '<strong>Toi</strong>' : g.cls ? `<strong>${net(g.cls)}</strong>` : ''}<span>${net(nom.length ? prenom : '')}</span><h2>${net(nom.length ? nom.join(' ') : prenom)}</h2><small>${net(g.team)}</small></div>`, racine); e.style.setProperty('--c', g.color || d.marque.couleur); const im = e.querySelector('img'); if (im) im.onerror = () => im.remove(); return e; });
    O.remontee = el('pr-rem', '', racine);
    O.rangees = rangees(d).map((r, i, l) => { const e = el('pr-rang', r.map(g => `<article class="${g.me ? 'me' : ''}" style="--c:${net(g.color || '#888')}"><figure>${g.image ? `<img src="${net(g.image)}" alt="">` : ''}</figure><b>${g.pos}</b><div><span>${net(g.name)}</span><small>${net([g.cls, g.team].filter(Boolean).join(' · '))}</small></div></article>`).join(''), O.remontee); e.classList.toggle('trois', l[0].length === 3); e.querySelectorAll('img').forEach(im => { im.onerror = () => im.remove(); }); return e; });
    O.grille = el('pr-grille', `<header><h2>${net(d.titreGrille || 'Grille de départ')}</h2><span>${H}</span></header>`, racine);
    const n = d.grille.length, col = n <= 9 ? 3 : n <= 20 ? 4 : n <= 30 ? 5 : 6, zone = el('pr-g', '', O.grille);
    O.cases = d.grille.map(g => el('pr-c' + (g.me ? ' me' : ''), `${g.image ? `<img src="${net(g.image)}" alt="">` : ''}<b>${g.pos}</b><div><span>${net(g.name)}</span><small>${net([g.cls, g.team].filter(Boolean).join(' · '))}</small></div>`, zone));
    O.cases.forEach((c, i) => { c.style.setProperty('--c', d.grille[i].color || '#888'); c.querySelectorAll('img').forEach(im => { im.onerror = () => im.remove(); }); });
    zone.style.setProperty('--n', Math.ceil(d.grille.length / col)); zone.style.setProperty('--col', col);
  }
  O.coin = el('pr-coin', `${marque}<span>${H}</span>`, racine);
  O.volet = el('pr-volet', '<i></i><i></i><i></i>', racine);
  O.passer = el('pr-passer', '<button class="btn ghost" data-r="non">◂ Retour</button><button class="btn ghost" data-r="voix">Couper la voix</button><button class="btn" data-r="suite">Passer</button><button class="btn pri big" data-r="oui">En piste ▸</button>', racine);
  return O;
}
function rendHabillage(O, d, D, t, scenes) {
  const dans = n => D[n] && t >= D[n][0] && t < D[n][1], loc = n => D.loc(n, t), pct = (e, p) => { e.style.left = p[0] * 100 + '%'; e.style.top = p[1] * 100 + '%'; };
  // 1. titre : les lames s'ouvrent, le nom monte devant des trainees de lumiere
  { const x = loc('titre'), on = dans('titre'), a = part(x, 0.35, 1.2), z = doux(part(x, 5, 5.6)); montre(O.fond, on || dans('carton') ? 1 : 0); const y = dans('carton') ? loc('carton') + 2 : x; [...O.fond.children].forEach((e, i) => { const q = ((y * (0.16 + i * 0.035) + i * 0.31) % 1.4) - 0.2; e.style.transform = `translateX(${mix(-60, 160, q)}vw) skewX(-24deg)`; });
    montre(O.titre, on ? 1 - z : 0, `scale(${1 + x * 0.01 + z * 0.12})`); [...O.titre.children].forEach((e, i) => { const k = sortie(part(x, 0.35 + i * 0.16, 1.15 + i * 0.16)); e.style.opacity = a ? k : 0; e.style.translate = `0 ${(1 - k) * 5}vh`; e.style.clipPath = `inset(-20% ${(1 - k) * 100}% -20% -5%)`; });
    const l = sortie(part(x, 0.05, 0.9)); montre(O.barH, on ? 1 - z : 0, `translateY(${-110 + l * 110 - z * 110}%) skewY(35deg)`); montre(O.barB, on ? 1 - z : 0, `translateY(${110 - l * 110 + z * 110}%) skewY(35deg)`); }
  // rappel du championnat, en haut a gauche
  { const on = dans('circuit') || dans('pneus') || dans('vedettes') || dans('remontee'); montre(O.coin, on ? 1 : 0); montre(O.ombre, dans('circuit') || dans('pneus') ? 1 : 0); }
  // 2. circuit : un panneau puis l'autre, et le nom des virages
  { const x = dans('circuit') ? loc('circuit') : -9; O.panneaux.forEach((e, i) => { const t0 = i ? 10.4 : 3, t1 = i || O.panneaux.length < 2 ? 17.2 : 10, a = sortie(part(x, t0, t0 + 0.6)), z = doux(part(x, t1, t1 + 0.35)); montre(e, x < 0 ? 0 : a * (1 - z)); e.style.clipPath = `inset(${z * 100}% 0 ${(1 - a) * 100}% 0)`; [...e.querySelectorAll('div')].forEach((l, k) => { const q = sortie(part(x, t0 + 0.3 + k * 0.14, t0 + 0.9 + k * 0.14)); l.style.opacity = q; l.style.transform = `translateX(${(1 - q) * -3}vh)`; }); });
    O.virages.forEach((e, i) => { const V = x > 0 && scenes.circuit ? scenes.circuit.vir[i] : null; montre(e, V && V.nom ? V.a : 0, 'translate(-50%, -100%)'); if (V && V.a > 0) pct(e, scenes.circuit.ecran(V)); }); }
  // 3. pneus
  if (O.pneus) { const x = dans('pneus') ? loc('pneus') : -9, z = part(x, 10.4, 10.8), a = sortie(part(x, 2.6, 3.2)); montre(O.gommes, x < 0 ? 0 : a * (1 - z), `translateY(${(1 - a) * -60}%)`); [...O.gommes.querySelectorAll('div i')].forEach((e, k) => { e.style.setProperty('--on', part(x, 3.3 + k * 0.12, 3.6 + k * 0.12)); });
    O.pneus.forEach((e, i) => { const b = sortie(part(x, 2.7 + i * 0.12, 3.3 + i * 0.12)); if (x > 0 && scenes.ligne) pct(e, scenes.ligne.ecran(i)); montre(e, x < 0 ? 0 : b * (1 - z), `translate(-50%, -100%) scaleY(${b * (1 - z)})`); }); }
  // 4. carton, les premiers et toi, puis la grille
  if (O.carton) {
    const x = dans('carton') ? loc('carton') : -9; montre(O.carton, x < 0 ? 0 : 1, `scale(${1 + Math.max(0, x) * 0.012})`); [...O.carton.firstChild.children].forEach((e, i) => { const k = sortie(part(x, 0.35 + i * 0.12, 1 + i * 0.12)); e.style.opacity = k; e.style.transform = `translateY(${(1 - k) * 4}vh)`; });
    const w = dans('vedettes') ? loc('vedettes') : -9; O.vedettes.forEach((e, i) => { const u = t - D.ved[i][0], on = w >= 0 && u >= 0 && t < D.ved[i][1] + 0.35; montre(e, on ? 1 : 0); if (!on) return; e.style.zIndex = i; const a = i ? sortie(part(u, 0, 0.5)) : 1; e.style.clipPath = `polygon(${mix(130, -30, a)}% 0, 130% 0, 130% 100%, ${mix(100, -60, a)}% 100%)`;
      const im = e.querySelector('img'), k = sortie(part(u, 0.15, 0.9)); if (im) im.style.transform = `translate(${3 + (1 - k) * 12 - u * 0.5}%, -9%)`; e.querySelector('.pr-num').style.transform = `translateX(${(1 - k) * -30 + u * 0.5}vh)`; const n = e.querySelector('.pr-nom'), q = sortie(part(u, 0.3, 0.95)); n.style.opacity = q; n.style.transform = `translateX(${(1 - q) * -10}vh)`; });
    // remontee : la ligne du moment est au premier plan, la precedente s'eloigne vers l'horizon, la suivante arrive d'en bas
    const r = dans('remontee') || D.remontee && t >= D.remontee[0] && t < D.remontee[1] + 0.5 ? t - D.remontee[0] : -9, n = O.rangees.length; montre(O.remontee, r < 0 ? 0 : 1);
    if (r >= 0) { const pas = (D.remontee[1] - D.remontee[0]) / n, k = Math.min(n - 0.01, r / pas), q = Math.floor(k) + doux(part(k % 1, 0.45, 1)) * (k < n - 1 ? 1 : 0); O.rangees.forEach((e, i) => { const x = q - i + (i ? 0 : 0), s = 1 / (1 + 0.72 * Math.max(-0.75, x)), a = part(x, -0.75, -0.35) * (1 - part(x, 1.15, 1.6)) * (i ? 1 : part(r, 0.1, 0.4)); montre(e, a, `translateY(${-7 + 65 * s}vh) scale(${s})`); e.style.zIndex = i; }); }
    const y = D.grille && t >= D.grille[0] ? t - D.grille[0] : -9; montre(O.voile, y < 0 ? 0 : 1); montre(O.grille, y < 0 ? 0 : 1); O.grille.firstChild.style.opacity = part(y, 0.3, 0.8); O.cases.forEach((c, i) => { const q = 0.4 + i * Math.min(0.12, 3 / O.cases.length), b = sortie(part(y, q, q + 0.5)); montre(c, y < 0 ? 0 : b, `translateY(${(1 - b) * 5}vh)`); });
  }
  // bandes en biais entre deux parties
  { let k = -1; for (const n of ['circuit', 'pneus', 'carton', 'vedettes', 'remontee', 'grille']) if (D[n] && Math.abs(t - D[n][0]) < 0.5) k = part(t, D[n][0] - 0.45, D[n][0] + 0.45); montre(O.volet, k < 0 ? 0 : 1); if (k >= 0) [...O.volet.children].forEach((e, i) => { const p = clamp(k * 1.24 - i * 0.12); e.style.transform = `translateX(${mix(-150, 150, p)}%) skewX(-24deg)`; }); }
  const f = O.passer.classList.contains('fin'); O.passer.classList.toggle('fin', !!D.grille && t > D.grille[0] + 1.5 || t >= D.fin);
  if (!f && O.passer.classList.contains('fin')) O.passer.querySelector('[data-r=oui]').focus({ preventScroll: true }); // la manette et le volant valident le bon bouton
}

// ---------- lecture ----------
async function prepare(d, racine, voix) {
  await Promise.all([700, 500].map(p => document.fonts.load(`${p} 40px 'Arch'`).catch(() => null)));
  racine.style.setProperty('--a', d.marque.couleur);
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.domElement.className = 'pr-3d'; racine.append(R.domElement);
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  const D = deroule(d, voix), scenes = {}, O = habillage(d, racine, D);
  if (D.circuit) scenes.circuit = sceneCircuit(d, env); if (D.pneus || D.grille) scenes.ligne = sceneLigne(d, env);
  for (const n of Object.keys(scenes)) { scenes[n].rend(3, 'pneus'); if (R.compileAsync) await R.compileAsync(scenes[n].S, scenes[n].cam).catch(() => null); }
  const taille = () => { const w = racine.clientWidth, h = racine.clientHeight; R.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); R.setSize(w, h, false); for (const s of Object.values(scenes)) s.cam.aspect = w / h; }; taille(); window.addEventListener('resize', taille);
  return { D, rend(t) {
    const n = ['circuit', 'pneus', 'remontee', 'grille'].find(k => D[k] && t >= D[k][0] && (t < D[k][1] || k === 'grille')), s = scenes[n === 'circuit' ? n : 'ligne'];
    if (n && s) { s.rend(n === 'remontee' ? part(t, ...D.remontee) : D.loc(n, t), n); R.render(s.S, s.cam); }
    R.domElement.style.visibility = n && s ? 'visible' : 'hidden'; racine.classList.toggle('floue', n === 'grille' || n === 'remontee'); rendHabillage(O, d, D, t, scenes);
  }, fin() { window.removeEventListener('resize', taille); for (const s of Object.values(scenes)) s.S.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); m.dispose(); } }); env.dispose(); R.dispose(); R.forceContextLoss(); } };
}
// o.son : { url, grille (s dans le morceau ou la grille doit tomber), volume } ; o.voix : { titre, circuit, pneus, carton, grille, vedettes: [] } de { url, dur }
// La musique demarre plus loin dans le morceau quand la presentation est plus courte : la grille tombe toujours sur le changement.
function bande(D, son, voix) {
  const depart = D.carton ? D.carton[0] : 0, A = son ? new Audio(son.url) : null, dites = []; let dit = null, muet = false, niveau = 0, fini = false;
  const cale = t => son.grille - depart + t; // instant du morceau
  if (voix) { for (const n of ['titre', 'circuit', 'pneus', 'carton', 'remontee', 'grille']) if (D[n] && voix[n]) dites.push([D[n][0] + (n === 'grille' ? 0.5 : 0.7), voix[n]]); D.ved.forEach(([t0], i) => { const v = voix.vedettes && voix.vedettes[i]; if (v) dites.push([t0 + 0.35, v]); }); }
  const L = dites.map(([t, v]) => { const a = new Audio(v.url); a.preload = 'auto'; return { t, a, dur: v.dur, fait: false }; });
  if (A) { A.preload = 'auto'; A.volume = 0; if (cale(0) > 0) A.currentTime = cale(0); }
  return {
    avance(t, dt) {
      if (fini) return;
      if (A && A.paused && cale(t) >= 0 && !A.ended) A.play().catch(() => {});
      for (const x of L) if (!x.fait && t >= x.t) { x.fait = true; if (t < x.t + 1) { if (dit) dit.a.pause(); dit = x; x.a.muted = muet; x.a.play().catch(() => { dit = null; }); x.a.onended = () => { if (dit === x) dit = null; }; } }
      const vise = dit && !muet ? 0.3 : 1; niveau += clamp(vise - niveau, -dt * 2.2, dt * (niveau < 0.3 ? 1.2 : 0.8)); if (A) A.volume = clamp(son.volume * niveau);
    },
    saute(t) { if (dit) { dit.a.pause(); dit = null; } for (const x of L) x.fait = x.t < t - 0.2; if (A) { A.currentTime = Math.max(0, cale(t)); niveau = 0.2; } },
    coupe() { muet = !muet; for (const x of L) x.a.muted = muet; return muet; }, parle: L.length > 0,
    fin() { fini = true; for (const x of L) x.a.pause(); if (A) { const k = setInterval(() => { A.volume = Math.max(0, A.volume - 0.04); if (A.volume <= 0) { clearInterval(k); A.pause(); } }, 40); } },
  };
}
async function jouer(d, opts = {}) {
  const racine = el('overlay pres'); racine.tabIndex = -1; document.body.append(racine);
  let P; try { P = await prepare(d, racine, opts.voix); } catch (e) { console.warn('Presentation', e); racine.remove(); return true; } // jamais un obstacle au lancement
  if (opts.pose) return { P, racine };
  if (opts.pret) opts.pret();
  const B = bande(P.D, opts.son, opts.voix), silence = racine.querySelector('[data-r=voix]'); silence.hidden = !B.parle;
  return new Promise(ok => {
    let t = 0, avant = performance.now(), fini = false;
    const suite = () => { t = P.D.grille ? P.D.grille[0] + 0.01 : P.D.fin; B.saute(t); if (!P.D.grille) sort(true); };
    const sort = v => { if (fini) return; fini = true; document.removeEventListener('keydown', touche, true); B.fin(); P.fin(); racine.remove(); ok(v); };
    const entre = () => { if (P.D.grille && t < P.D.grille[0]) suite(); else sort(true); };
    const touche = e => { if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); sort(false); } else if (['Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); entre(); } };
    document.addEventListener('keydown', touche, true);
    let cache; const bouge = () => { racine.classList.add('bouge'); clearTimeout(cache); cache = setTimeout(() => racine.classList.remove('bouge'), 2500); }; racine.addEventListener('mousemove', bouge); bouge();
    racine.addEventListener('click', e => { const r = e.target.dataset && e.target.dataset.r; if (r === 'non') sort(false); else if (r === 'oui') sort(true); else if (r === 'suite') suite(); else if (r === 'voix') silence.textContent = B.coupe() ? 'Remettre la voix' : 'Couper la voix'; });
    const pas = n => { if (fini) return; const dt = Math.min(0.1, (n - avant) / 1000); t += dt; avant = n; B.avance(t, dt); P.rend(Math.min(t, P.D.fin + 60)); requestAnimationFrame(pas); };
    racine.querySelector('[data-r=suite]').focus({ preventScroll: true });
    requestAnimationFrame(n => { avant = n; pas(n); });
  });
}
window.Presentation = { jouer, deroule };
