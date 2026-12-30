// Presentation d'avant-course, comme a la television : titre, circuit en 3D, pneus, remontee de grille jusqu'a la pole, grille complete.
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
// voix : phrases du commentateur { url, dur } ; une partie attend la fin de la sienne. D.loc(nom, t) : temps dans la partie, a la cadence des animations.
function deroule(d, voix) {
  const v = voix || {}, pl = d.grille.length > 0, tient = (base, x) => Math.max(base, x ? Math.ceil((x.dur + 0.9) / MESURE) : 0) * MESURE;
  const P = [['titre', tient(3, v.titre), true, 6], ['circuit', tient(9, v.circuit), !!d.circuit.pts, 22], ['pneus', tient(5, v.pneus), !!(d.pneus && d.pneus.length), 12], ['carton', tient(v.carton ? 2 : 1, v.carton), pl, 3.6]];
  let t = 0; const D = { rythme: {} };
  for (const [nom, s, la, base] of P) if (la) { D[nom] = [t, t + s]; D.rythme[nom] = base / s; t += s; }
  if (pl) {
    // toutes les lignes durent autant : celle dont la phrase est la plus longue donne le rythme (au demi-temps de mesure)
    const n = (d.lignes || []).length, long = Math.max(0, ...(v.lignes || []).map(x => (x ? x.dur + 0.7 : 0)));
    if (n > 1) { D.pas = Math.max(4, Math.ceil(long / 1.2)) * 1.2; D.remontee = [t, t + n * D.pas]; t = D.remontee[1]; }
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

// sol des deux scenes : nuit bleue, quadrillage et reperes
const nappeStudio = () => toile(2048, 2048, (g, w) => {
  const r = g.createRadialGradient(w / 2, w * .5, 0, w / 2, w * .5, w * .5); r.addColorStop(0, '#1c3479'); r.addColorStop(.28, '#12225a'); r.addColorStop(.6, '#080f2e'); r.addColorStop(1, '#04081c'); g.fillStyle = r; g.fillRect(0, 0, w, w);
  g.strokeStyle = 'rgba(140,175,255,.07)'; g.lineWidth = 1.5; for (let i = 0; i <= 64; i++) { const v = i * w / 64; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, w); g.moveTo(0, v); g.lineTo(w, v); g.stroke(); }
  g.fillStyle = 'rgba(180,205,255,.22)'; for (let i = 0; i <= 64; i += 4) for (let j = 0; j <= 64; j += 4) { g.fillRect(i * w / 64 - 5, j * w / 64 - 1, 10, 2); g.fillRect(i * w / 64 - 1, j * w / 64 - 5, 2, 10); }
});

// ---------- 1. circuit : une maquette eclairee, posee sur un sol sombre ----------
function sceneCircuit(d, env) {
  const c = d.circuit, T = trace(c), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 300), W = 0.3, H = 0.12, accent = new THREE.Color(d.marque.couleur);
  T.pts.forEach(p => { p.y *= 0.8; });
  S.background = new THREE.Color(0x04081c); S.fog = new THREE.Fog(0x04081c, 26, 58); S.environment = env; S.environmentIntensity = 0.32;
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshStandardMaterial({ map: nappeStudio(), roughness: 0.42, metalness: 0.25 })); sol.rotation.x = -Math.PI / 2; sol.position.y = -0.03; sol.receiveShadow = true;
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

// ---------- 2. le studio : les pneus, puis la grille devant lui ; meme nuit bleue et meme sol que la maquette du circuit ----------
const MARQUES = { Pirelli: ['#ffd900', '#c4000f'], Michelin: ['#17469e', '#ffe500'], Goodyear: ['#0a3ea0', '#ffd100'], Bridgestone: ['#d7000f', '#ffffff'], Firestone: ['#c8102e', '#ffffff'], Yokohama: ['#d7000f', '#ffffff'], Hankook: ['#f26a00', '#ffffff'], Dunlop: ['#ffd100', '#111111'] };
function sceneStudio(d, env) {
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 200), accent = new THREE.Color(d.marque.couleur), BLEU2 = new THREE.Color(0x3a7bff);
  S.background = new THREE.Color(0x04081c); S.fog = new THREE.Fog(0x04081c, 20, 62); S.environment = env; S.environmentIntensity = 0.42;
  const std = (col, o) => new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.7 }, o)), lumiere = (map, col, k = 1) => new THREE.MeshBasicMaterial({ map, color: col, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const cle = new THREE.DirectionalLight(0xeaf0ff, 3.2); cle.position.set(-6, 9, 9); cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); Object.assign(cle.shadow.camera, { left: -10, right: 10, top: 6, bottom: -6, near: 1, far: 30 }); cle.shadow.radius = 5; cle.shadow.bias = -0.0004;
  const contre = new THREE.PointLight(accent, 90, 26); contre.position.set(9, 7, -4); const froid = new THREE.PointLight(BLEU2, 90, 26); froid.position.set(-9, 7, -4);
  S.add(cle, contre, froid, new THREE.HemisphereLight(0x9db6ff, 0x060a20, 0.7));
  // sol sombre et verni : ce qui est pose dessus s'y reflete (copie retournee, vue au travers)
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), std(0xffffff, { map: nappeStudio(), roughness: 0.62, metalness: 0.2, transparent: true, opacity: 0.84, envMapIntensity: 0.35 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; sol.renderOrder = 1; S.add(sol);
  // fond : une lueur large derriere, puis des tubes de lumiere de part et d'autre, plus serres vers les bords
  const halo = toile(512, 512, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.42)'); r.addColorStop(.7, 'rgba(255,255,255,.1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const lueur = (w, h, x, y, z, col, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lumiere(halo, col, k)); m.position.set(x, y, z); S.add(m); return m; };
  lueur(46, 20, 0, 1.5, -17, new THREE.Color(0x2d55d8), 0.5); const chaude = lueur(26, 11, 9, 0.5, -16.5, accent, 0.42), froide = lueur(26, 11, -9, 0.5, -16.5, BLEU2, 0.4);
  const trait = toile(64, 512, (g, w, h) => { const r = g.createLinearGradient(0, 0, w, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.42, 'rgba(255,255,255,.22)'); r.addColorStop(.47, '#fff'); r.addColorStop(.53, '#fff'); r.addColorStop(.58, 'rgba(255,255,255,.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.3, 'rgba(0,0,0,.9)'); v.addColorStop(1, '#000'); g.fillStyle = v; g.fillRect(0, 0, w, h); });
  const tubes = []; for (const e of [-1, 1]) for (let i = 0; i < 9; i++) { const h = 6.5 + alea(i * 5 + e) * 4.5, x = e * (5.2 + i * 1.55 + alea(i + e * 9) * 0.5), z = -12 - alea(i * 3 + e) * 5; for (const sens of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.85, h), lumiere(trait, e > 0 ? accent : BLEU2, 1)); m.position.set(x, sens * h / 2, z); m.scale.y = sens; m.material.side = THREE.DoubleSide; m.k = (sens > 0 ? 0.62 : 0.5) * (1 - i * 0.05); m.i = i; S.add(m); tubes.push(m); } }
  // poussiere de lumiere, tres discrete
  const pts = new THREE.BufferGeometry(); pts.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 160 }, (x, i) => [(alea(i) - .5) * 34, alea(i + .4) * 9, -14 + alea(i + .8) * 16]).flat(), 3));
  const poudre = new THREE.Points(pts, new THREE.PointsMaterial({ size: 0.07, map: halo, color: 0x9fb8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })); S.add(poudre);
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
    // anneau de lumiere a la couleur de la gomme, sous le pneu
    const anneau = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.5), lumiere(halo, new THREE.Color(p.couleur), 0.34)); anneau.rotation.x = -Math.PI / 2; anneau.position.set(0, -0.985, 0.1); anneau.renderOrder = 2; G.add(anneau);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: toile(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }) })); contact.rotation.x = -Math.PI / 2; contact.position.set(0, -0.98, 0); contact.renderOrder = 3; G.add(contact);
    const reflet = new THREE.Group(), pose2 = pose.clone(); pose2.traverse(o => { o.castShadow = false; }); reflet.scale.y = -1; reflet.position.y = -1; reflet.add(pose2); G0.add(reflet);
    return { G, pose, reflet, pose2 };
  });
  const v = new THREE.Vector3(), LACET = 0.42;
  return { S, cam, rend(t, nom) {
    G0.visible = nom === 'pneus'; const vit = nom === 'pneus' ? 1 : 0.7;
    tubes.forEach(m => { m.material.opacity = m.k * vit * sortie(part(t, 0.1 + m.i * 0.09, 1 + m.i * 0.09)) * (0.82 + 0.18 * Math.sin(t * 0.8 + m.i * 1.7)); }); chaude.material.opacity = 0.42 + 0.06 * Math.sin(t * 0.6); froide.material.opacity = 0.4 + 0.06 * Math.sin(t * 0.6 + 2); poudre.position.set(t * 0.08, t * 0.03, 0);
    if (nom !== 'pneus') { camera(cam, [[0, [-2.4, 2.2, 15], [0, 2.4, -6], 34], [14, [2.4, 2.6, 13.5], [0, 2.4, -6], 34]], t); return; }
    roues.forEach((r, i) => { const a = sortie(part(t, 0.4 + i * 0.13, 2.2 + i * 0.13)), x = (i - (N - 1) / 2) * ecart, z = part(t, 11, 11.8), tourne = doux(part(t, 1.7 + i * 0.1, 3 + i * 0.1)) * (1 - doux(part(t, 10.5, 11.1))); r.G.position.x = mix(x - 24, x, a) + z * z * 28; r.pose.rotation.set(0, 0, 0); r.pose.rotation.order = 'YXZ'; r.pose.rotation.y = -LACET * tourne; r.pose.rotation.z = -(r.G.position.x - x); r.reflet.position.x = r.G.position.x; r.pose2.rotation.copy(r.pose.rotation); });
    camera(cam, [[0, [-3, 0.45, 12], [1, 1.5, 0], 32], [2.6, [-1.5, 1.35, 14], [0, 1.72, 0], 29], [12, [1.7, 1.6, 13], [0, 1.72, 0], 29]], t); cam.updateMatrixWorld();
  }, ecran(i) { v.set((i - (N - 1) / 2) * ecart, 2.2, 0).project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; } };
}

// ---------- habillage (HTML par-dessus la 3D) ----------
const el = (cl, html = '', p) => { const e = document.createElement('div'); e.className = cl; e.innerHTML = html; if (p) p.append(e); return e; };
const net = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const montre = (e, k, tr = '') => { e.style.opacity = k; e.style.visibility = k > 0.003 ? 'visible' : 'hidden'; e.style.transform = tr; };
// photo d'une voiture (app/lib/photogrille.js). Detouree : le decor de la case, garde la ou la photo le laisse voir (fond), puis la voiture par-dessus.
// L'adresse attend dans data-src : une photo en pleine taille n'est chargee que peu avant de passer a l'ecran.
const photo = g => (g.image ? `<div class="pr-ph${g.fond ? ' det' : ''}">${g.fond ? `<img data-src="${net(g.fond)}" alt="">` : ''}<img data-src="${net(g.image)}" alt=""></div>` : '');
const charge = e => { for (const im of e.querySelectorAll('img[data-src]')) { im.decoding = 'async'; im.onerror = () => { const p = im.closest('.pr-ph'); if (p) p.remove(); }; im.src = im.dataset.src; im.removeAttribute('data-src'); } };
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
    O.remontee = el('pr-rem', '', racine);
    O.rangees = (d.lignes || []).map(l => { const e = el('pr-rang r' + (d.lignes[0].length > 2 || d.lignes.some(x => x.length > 2) ? 3 : 2), l.map(k => { const g = d.grille[k], [prenom, ...nom] = String(g.name || '').split(' ');
      return `<article class="${g.me ? 'me' : ''}" style="--c:${net(g.color || '#888')}">${photo(g)}<b>${g.pos}<sup>${g.pos === 1 ? 'er' : 'e'}</sup></b><div class="pr-nom">${g.me ? '<strong>Toi</strong>' : ''}<span>${net(nom.length ? prenom : '')}</span><h2>${net(nom.length ? nom.join(' ') : prenom)}</h2><small>${net([g.numero && '#' + g.numero, g.cls, g.team].filter(Boolean).join('  ·  '))}</small></div></article>`; }).join(''), O.remontee); return e; });
    // la grille en petit, en bas, pole a droite : chaque place s'allume quand elle est passee
    O.liste = d.grille.length > 26 ? [] : d.grille.map((g, i) => { const e = el('pr-li' + (g.me ? ' me' : ''), `<b>${g.pos}</b>${net(String(g.name || '').split(' ').pop().slice(0, 3).toUpperCase())}`, O.remontee); e.style.setProperty('--c', g.color || '#888'); const col = Math.ceil(d.grille.length / 2), pas = 90 / col; e.style.top = i % 2 ? '92.2%' : '86.6%'; e.style.left = 5 + (col - 1 - Math.floor(i / 2)) * pas + (i % 2 ? 0 : pas * 0.12) + '%'; e.style.width = pas * 0.84 + '%'; return e; });
    O.grille = el('pr-grille', `<header><h2>${net(d.titreGrille || 'Grille de départ')}</h2><span>${H}</span></header>`, racine);
    const n = d.grille.length, col = n <= 9 ? 3 : n <= 20 ? 4 : n <= 30 ? 5 : 6, zone = el('pr-g', '', O.grille);
    O.cases = d.grille.map(g => el('pr-c' + (g.me ? ' me' : ''), `${photo(g)}<b>${g.pos}</b><div><span>${net(g.name)}</span><small>${net([g.cls, g.team].filter(Boolean).join(' · '))}</small></div>`, zone));
    O.cases.forEach((c, i) => { c.style.setProperty('--c', d.grille[i].color || '#888'); });
    zone.style.setProperty('--n', Math.ceil(d.grille.length / col)); zone.style.setProperty('--col', col);
  }
  O.coin = el('pr-coin', `${marque}<span>${H}</span>`, racine);
  O.volet = el('pr-volet', '<i></i><i></i><i></i>', racine);
  O.passer = el('pr-passer', '<button class="btn ghost" data-r="non">◂ Retour</button><button class="btn ghost" data-r="voix">Couper la voix</button><button class="btn" data-r="suite">Passer</button><button class="btn pri big" data-r="oui">En piste ▸</button>', racine);
  O.depart = el('pr-depart', '<i></i><i></i><i></i><i></i><i></i><span>Le jeu s\'ouvre…</span>', racine);
  return O;
}
function rendHabillage(O, d, D, t, scenes) {
  const dans = n => D[n] && t >= D[n][0] && t < D[n][1], loc = n => D.loc(n, t), pct = (e, p) => { e.style.left = p[0] * 100 + '%'; e.style.top = p[1] * 100 + '%'; };
  // 1. titre : les lames s'ouvrent, le nom monte devant des trainees de lumiere
  { const x = loc('titre'), on = dans('titre'), a = part(x, 0.35, 1.2), z = doux(part(x, 5, 5.6)); montre(O.fond, on || dans('carton') || dans('remontee') ? 1 : 0); const y = on ? x : D.carton ? t - D.carton[0] + 2 : 0; [...O.fond.children].forEach((e, i) => { const q = ((y * (0.16 + i * 0.035) + i * 0.31) % 1.4) - 0.2; e.style.transform = `translateX(${mix(-60, 160, q)}vw) skewX(-24deg)`; });
    montre(O.titre, on ? 1 - z : 0, `scale(${1 + x * 0.01 + z * 0.12})`); [...O.titre.children].forEach((e, i) => { const k = sortie(part(x, 0.35 + i * 0.16, 1.15 + i * 0.16)); e.style.opacity = a ? k : 0; e.style.translate = `0 ${(1 - k) * 5}vh`; e.style.clipPath = `inset(-20% ${(1 - k) * 100}% -20% -5%)`; });
    const l = sortie(part(x, 0.05, 0.9)); montre(O.barH, on ? 1 - z : 0, `translateY(${-110 + l * 110 - z * 110}%) skewY(35deg)`); montre(O.barB, on ? 1 - z : 0, `translateY(${110 - l * 110 + z * 110}%) skewY(35deg)`); }
  // rappel du championnat, en haut a gauche
  { const on = dans('circuit') || dans('pneus') || dans('remontee'); montre(O.coin, on ? 1 : 0); montre(O.ombre, dans('circuit') || dans('pneus') ? 1 : 0); }
  // 2. circuit : un panneau puis l'autre, et le nom des virages
  { const x = dans('circuit') ? loc('circuit') : -9; O.panneaux.forEach((e, i) => { const t0 = i ? 10.4 : 3, t1 = i || O.panneaux.length < 2 ? 17.2 : 10, a = sortie(part(x, t0, t0 + 0.6)), z = doux(part(x, t1, t1 + 0.35)); montre(e, x < 0 ? 0 : a * (1 - z)); e.style.clipPath = `inset(${z * 100}% 0 ${(1 - a) * 100}% 0)`; [...e.querySelectorAll('div')].forEach((l, k) => { const q = sortie(part(x, t0 + 0.3 + k * 0.14, t0 + 0.9 + k * 0.14)); l.style.opacity = q; l.style.transform = `translateX(${(1 - q) * -3}vh)`; }); });
    O.virages.forEach((e, i) => { const V = x > 0 && scenes.circuit ? scenes.circuit.vir[i] : null; montre(e, V && V.nom ? V.a : 0, 'translate(-50%, -100%)'); if (V && V.a > 0) pct(e, scenes.circuit.ecran(V)); }); }
  // 3. pneus
  if (O.pneus) { const x = dans('pneus') ? loc('pneus') : -9, z = part(x, 10.4, 10.8), a = sortie(part(x, 2.6, 3.2)); montre(O.gommes, x < 0 ? 0 : a * (1 - z), `translateY(${(1 - a) * -60}%)`); [...O.gommes.querySelectorAll('div i')].forEach((e, k) => { e.style.setProperty('--on', part(x, 3.3 + k * 0.12, 3.6 + k * 0.12)); });
    O.pneus.forEach((e, i) => { const b = sortie(part(x, 2.7 + i * 0.12, 3.3 + i * 0.12)); if (x > 0 && scenes.studio) pct(e, scenes.studio.ecran(i)); montre(e, x < 0 ? 0 : b * (1 - z), `translate(-50%, -100%) scaleY(${b * (1 - z)})`); }); }
  // 4. carton, les premiers et toi, puis la grille
  if (O.carton) {
    const x = dans('carton') ? loc('carton') : -9; montre(O.carton, x < 0 ? 0 : 1, `scale(${1 + Math.max(0, x) * 0.012})`); [...O.carton.firstChild.children].forEach((e, i) => { const k = sortie(part(x, 0.35 + i * 0.12, 1 + i * 0.12)); e.style.opacity = k; e.style.transform = `translateY(${(1 - k) * 4}vh)`; });
    // remontee : la ligne suivante descend d'en haut, comme si on avancait sur la grille ; les voitures finissent de glisser a leur place
    const r = D.remontee && t >= D.remontee[0] && t < D.remontee[1] + 0.5 ? t - D.remontee[0] : -9, n = O.rangees.length; montre(O.remontee, r < 0 ? 0 : 1);
    if (r >= 0) {
      const la = Math.floor(r / D.pas); for (let i = la; i < Math.min(n, la + 4); i++) charge(O.rangees[i]); if (la > n / 2) O.cases.forEach(charge);
      O.rangees.forEach((e, i) => { const u = r - i * D.pas, a = i ? doux(part(u, -0.3, 0.3)) : 1, z = i < n - 1 ? doux(part(u, D.pas - 0.3, D.pas + 0.3)) : 0, on = a > 0 && z < 1; montre(e, on ? 1 : 0, `translateY(${(z - (1 - a)) * 100}%)`); if (!on) return;
        [...e.children].forEach((c, k) => { const q = sortie(part(u, 0 + k * 0.12, 0.8 + k * 0.12)), im = c.querySelector('.pr-ph'), v = Math.max(0, u); if (im) im.style.setProperty('--x', `${(1 - q) * 22 - v * 0.45}%`); c.querySelectorAll('b, .pr-nom').forEach((x, j) => { const y = sortie(part(u, 0.15 + k * 0.12 + j * 0.1, 0.75 + k * 0.12 + j * 0.1)); x.style.opacity = y; x.style.translate = `${(1 - y) * 8}vh 0`; }); }); });
      O.liste.forEach((e, i) => { const k = d.lignes.findIndex(l => l.includes(i)), u = r - k * D.pas; montre(e, 0.28 + 0.72 * part(u, 0.4, 0.8), `scale(${1 + 0.25 * part(u, 0.4, 0.55) * (1 - part(u, 0.55, 0.9))})`); e.classList.toggle('ici', u >= 0.4 && u < D.pas); });
    }
    const y = D.grille && t >= D.grille[0] ? t - D.grille[0] : -9; if (dans('carton')) O.rangees.slice(0, 3).forEach(charge); if (y >= 0) O.cases.forEach(charge); montre(O.voile, y < 0 ? 0 : 1); montre(O.grille, y < 0 ? 0 : 1); O.grille.firstChild.style.opacity = part(y, 0.3, 0.8); O.cases.forEach((c, i) => { const q = 0.4 + i * Math.min(0.12, 3 / O.cases.length), b = sortie(part(y, q, q + 0.5)); montre(c, y < 0 ? 0 : b, `translateY(${(1 - b) * 5}vh)`); });
  }
  // bandes en biais entre deux parties
  { let k = -1; for (const n of ['circuit', 'pneus', 'carton', 'remontee', 'grille']) if (D[n] && Math.abs(t - D[n][0]) < 0.5) k = part(t, D[n][0] - 0.45, D[n][0] + 0.45); montre(O.volet, k < 0 ? 0 : 1); if (k >= 0) [...O.volet.children].forEach((e, i) => { const p = clamp(k * 1.24 - i * 0.12); e.style.transform = `translateX(${mix(-150, 150, p)}%) skewX(-24deg)`; }); }
  O.passer.classList.toggle('haut', dans('remontee')); const f = O.passer.classList.contains('fin'); O.passer.classList.toggle('fin', !!D.grille && t > D.grille[0] + 1.5 || t >= D.fin);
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
  if (D.circuit) scenes.circuit = sceneCircuit(d, env); if (D.pneus || D.grille) scenes.studio = sceneStudio(d, env);
  for (const n of Object.keys(scenes)) { scenes[n].rend(3, 'pneus'); if (R.compileAsync) await R.compileAsync(scenes[n].S, scenes[n].cam).catch(() => null); }
  const taille = () => { const w = racine.clientWidth, h = racine.clientHeight; R.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); R.setSize(w, h, false); for (const s of Object.values(scenes)) s.cam.aspect = w / h; }; taille(); window.addEventListener('resize', taille);
  return { D, rend(t) {
    const n = ['circuit', 'pneus', 'grille'].find(k => D[k] && t >= D[k][0] && (t < D[k][1] || k === 'grille')), s = scenes[n === 'circuit' ? n : 'studio'];
    if (n && s) { s.rend(D.loc(n, t), n); R.render(s.S, s.cam); }
    R.domElement.style.visibility = n && s ? 'visible' : 'hidden'; racine.classList.toggle('floue', n === 'grille'); rendHabillage(O, d, D, t, scenes);
  }, fin() { window.removeEventListener('resize', taille); for (const s of Object.values(scenes)) s.S.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); m.dispose(); } }); env.dispose(); R.dispose(); R.forceContextLoss(); } };
}
// o.son : { url, grille (s dans le morceau ou la grille doit tomber), volume } ; o.voix : { titre, circuit, pneus, carton, grille, lignes: [] } de { url, dur }
// La musique demarre plus loin dans le morceau quand la presentation est plus courte : la grille tombe toujours sur le changement.
function bande(D, son, voix) {
  const depart = D.carton ? D.carton[0] : 0, A = son ? new Audio(son.url) : null, dites = []; let dit = null, muet = false, niveau = 0, fini = false;
  const cale = t => son.grille - depart + t; // instant du morceau
  if (voix) { for (const n of ['titre', 'circuit', 'pneus', 'carton', 'grille']) if (D[n] && voix[n]) dites.push([D[n][0] + (n === 'grille' ? 0.5 : 0.7), voix[n]]); if (D.remontee) (voix.lignes || []).forEach((v, i) => { if (v) dites.push([D.remontee[0] + i * D.pas + 0.3, v]); }); }
  const L = dites.map(([t, v]) => { const a = new Audio(v.url); a.preload = 'auto'; return { t, a, dur: v.dur, fait: false }; });
  if (A) { A.preload = 'auto'; A.volume = 0; if (cale(0) > 0) A.currentTime = cale(0); }
  // fenetre passee derriere le jeu : plus aucune image, donc plus de son non plus (il continuait pendant la course)
  const pause = () => { if (!document.hidden) return; for (const x of L) x.a.pause(); dit = null; if (A) A.pause(); };
  document.addEventListener('visibilitychange', pause);
  return {
    avance(t, dt) {
      if (fini) return;
      if (A && A.paused && cale(t) >= 0 && !A.ended && !document.hidden) A.play().catch(() => {});
      if (A && son.boucle && A.currentTime >= son.boucle[1]) A.currentTime -= son.boucle[1] - son.boucle[0]; // un nombre entier de phrases musicales
      for (const x of L) if (!x.fait && t >= x.t) { x.fait = true; if (t < x.t + 1) { if (dit) dit.a.pause(); dit = x; x.a.muted = muet; x.a.play().catch(() => { dit = null; }); x.a.onended = () => { if (dit === x) dit = null; }; } }
      const vise = dit && !muet ? 0.3 : 1; niveau += clamp(vise - niveau, -dt * 2.2, dt * (niveau < 0.3 ? 1.2 : 0.8)); if (A) A.volume = clamp(son.volume * niveau);
    },
    saute(t) { if (dit) { dit.a.pause(); dit = null; } for (const x of L) x.fait = x.t < t - 0.2; if (A) { A.currentTime = Math.max(0, cale(t)); niveau = 0.2; } },
    coupe() { muet = !muet; for (const x of L) x.a.muted = muet; return muet; }, parle: L.length > 0,
    // fondu mesure au temps : cachee, la page n'a plus qu'un reveil par seconde
    fin() { fini = true; for (const x of L) x.a.pause(); if (A) { const v0 = A.volume, d0 = performance.now(), k = setInterval(() => { A.volume = document.hidden ? 0 : clamp(v0 * (1 - (performance.now() - d0) / 600)); if (A.volume <= 0) { clearInterval(k); A.pause(); document.removeEventListener('visibilitychange', pause); } }, 40); if (document.hidden) A.pause(); } },
  };
}
async function jouer(d, opts = {}) {
  const racine = el('overlay pres'); racine.tabIndex = -1; document.body.append(racine);
  let P; try { P = await prepare(d, racine, opts.voix); } catch (e) { console.warn('Presentation', e); racine.remove(); return true; } // jamais un obstacle au lancement
  if (opts.pose) return { P, racine };
  if (opts.arret && opts.arret.aborted) { P.fin(); racine.remove(); return false; }
  if (opts.pret) opts.pret();
  const B = bande(P.D, opts.son, opts.voix), silence = racine.querySelector('[data-r=voix]'); silence.hidden = !B.parle;
  return new Promise(ok => {
    let t = 0, avant = performance.now(), fini = false;
    const suite = () => { t = P.D.grille ? P.D.grille[0] + 0.01 : P.D.fin; B.saute(t); if (!P.D.grille) sort(true); };
    const ferme = () => { P.fin(); racine.remove(); };
    // en partant pour la course, la derniere image reste jusqu'a ce que le jeu soit la (opts.garde) : on ne revoit jamais le menu
    const sort = v => { if (fini) return; fini = true; document.removeEventListener('keydown', touche, true); B.fin(); if (v && opts.garde) { P.rend(Math.max(t, P.D.grille ? P.D.grille[0] + 8 : 0)); racine.classList.add('depart'); opts.garde({ racine, ferme }); } else ferme(); ok(v); };
    const entre = () => { if (P.D.grille && t < P.D.grille[0]) suite(); else sort(true); };
    const touche = e => { if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); sort(false); } else if (['Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); entre(); } };
    document.addEventListener('keydown', touche, true);
    if (opts.arret) opts.arret.addEventListener('abort', () => sort(false)); // passee dans le jeu
    let cache; const bouge = () => { racine.classList.add('bouge'); clearTimeout(cache); cache = setTimeout(() => racine.classList.remove('bouge'), 2500); }; racine.addEventListener('mousemove', bouge); bouge();
    racine.addEventListener('click', e => { const r = e.target.dataset && e.target.dataset.r; if (r === 'non') sort(false); else if (r === 'oui') sort(true); else if (r === 'suite') suite(); else if (r === 'voix') silence.textContent = B.coupe() ? 'Remettre la voix' : 'Couper la voix'; });
    const pas = n => { if (fini) return; const dt = Math.min(0.1, (n - avant) / 1000); t += dt; avant = n; B.avance(t, dt); P.rend(Math.min(t, P.D.fin + 60)); requestAnimationFrame(pas); };
    racine.querySelector('[data-r=suite]').focus({ preventScroll: true });
    requestAnimationFrame(n => { avant = n; pas(n); });
  });
}
window.Presentation = { jouer, deroule };
