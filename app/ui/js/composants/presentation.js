// Presentation d'avant-course, comme a la television : titre, globe, circuit en 3D, pneus, vue du ciel, grille de depart.
// window.Presentation.jouer(donnees, { son }) -> Promise(true pour lancer la course, false pour revenir). Donnees : app/lib/presentation.js.
// Toute l'image depend d'un seul temps (en secondes) : passer, revenir ou filmer ne demande rien d'autre que de changer ce temps.
import * as THREE from 'three';

const ROUGE = 0xff1f1f, BLEU = 0x2f7bff, JAUNE = 0xffd21f, VERT = 0x2bea6b, NUIT = 0x070b1d;
const css = c => '#' + c.toString(16).padStart(6, '0');
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const part = (t, a, b) => clamp((t - a) / (b - a));          // avancement de a vers b
const doux = x => x * x * (3 - 2 * x);
const sortie = x => 1 - Math.pow(1 - x, 4);                  // part vite, arrive doucement
const mix = (a, b, k) => a + (b - a) * k;
const POLICE = "'Arch', 'Bahnschrift', 'Segoe UI', sans-serif";

// ---------- deroule (s), en mesures de 2 s comme la musique (tests/outils/musique_presentation.py) ; une partie sans donnees (pneus avant 2007, grille pas encore faite) est sautee ----------
const PARTIES = [['titre', 6], ['globe', 12], ['circuit', 22], ['pneus', 12], ['ciel', 8], ['carton', 4], ['grille', 16]];
function deroule(d) {
  const garde = { globe: d.calendrier.length > 0 && !!d.circuit.geo, circuit: !!d.circuit.pts, pneus: d.pneus && d.pneus.length > 0, ciel: !!d.circuit.pts, carton: d.grille.length > 0, grille: d.grille.length > 0 };
  let t = 0; const out = {};
  for (const [nom, s] of PARTIES) if (garde[nom] !== false) { out[nom] = [t, t + s]; t += s; }
  out.fin = t;
  return out;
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
function ruban(T, s0, s1, larg, y, mat, bord = 0) {
  if (s1 <= s0) s1 += 1;
  const N = Math.max(2, Math.ceil((s1 - s0) * T.n)), v = [], idx = [];
  for (let k = 0; k <= N; k++) {
    const s = s0 + (s1 - s0) * k / N, p = T.at(s), c = T.cote(s).multiplyScalar(larg / 2);
    v.push(p.x - c.x, p.y + y, p.z - c.z, p.x + c.x, p.y + y, p.z + c.z);
    if (bord) v.push(p.x - c.x, bord, p.z - c.z, p.x + c.x, bord, p.z + c.z);
    const w = bord ? 4 : 2, i = k * w;
    if (k < N) { idx.push(i, i + 1, i + w, i + 1, i + w + 1, i + w); if (bord) idx.push(i + 2, i, i + w, i + 2, i + w, i + w + 2, i + 1, i + 3, i + w + 1, i + 3, i + w + 3, i + w + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat), par = bord ? 18 : 6;
  m.avance = k => g.setDrawRange(0, Math.round(N * clamp(k)) * par);
  return m;
}

// ---------- 1. globe ----------
function sceneGlobe(d) {
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 200);
  S.background = new THREE.Color(0x0a1234);
  const terre = new THREE.Group(); S.add(terre);
  const tex = new THREE.TextureLoader().load('/presentation/terre.jpg'); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  terre.add(new THREE.Mesh(new THREE.SphereGeometry(3, 96, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0x0b2a66, emissiveIntensity: 0.55 })));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(3.5, 64, 48), new THREE.ShaderMaterial({ transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position,1.); v = normalize(p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 n; varying vec3 v; void main(){ float k = pow(clamp(dot(n, v), 0., 1.), 3.2); gl_FragColor = vec4(.16,.5,1.,1.) * k * 2.6; }' }));
  S.add(halo, new THREE.AmbientLight(0xbfd4ff, 1.5));
  const soleil = new THREE.DirectionalLight(0xffffff, 2.6); soleil.position.set(-4, 5, 8); S.add(soleil);
  const pos = (g, r = 3) => { const a = g.lat * Math.PI / 180, o = g.lon * Math.PI / 180; return new THREE.Vector3(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)).multiplyScalar(r); };
  const point = toile(64, 64, g => { g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(32, 32, 22, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 9, 0, 7); g.fill(); });
  // regions, dans l'ordre du voyage ; la tienne en dernier
  const ordre = ['Asie et Océanie', 'Moyen-Orient', 'Europe', 'Amériques', 'Afrique'], R = [];
  for (const nom of ordre) { const l = d.calendrier.filter(m => m.geo && m.region === nom); if (l.length) R.push({ nom, l }); }
  const ici = R.findIndex(r => r.l.some(m => m.moi)); if (ici >= 0) R.push(...R.splice(ici, 1));
  for (const r of R) {
    r.g = new THREE.Group(); terre.add(r.g); r.mats = [];
    r.c = r.l.reduce((s, m) => s.add(pos(m.geo, 1)), new THREE.Vector3()).normalize();
    for (const m of r.l) {
      const mat = new THREE.MeshBasicMaterial({ map: point, transparent: true, color: m.moi ? ROUGE : 0xffffff, depthWrite: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), mat); p.position.copy(pos(m.geo, 3.02)); p.lookAt(p.position.clone().multiplyScalar(2)); r.g.add(p); r.mats.push(mat);
      const a = pos(m.geo, 1), ecart = a.angleTo(r.c), arc = []; // au-dessus du sol, d'autant plus haut que c'est loin
      for (let k = 0; k <= 40; k++) arc.push(a.clone().lerp(r.c, k / 40).normalize().multiplyScalar(3.02 + Math.sin(k / 40 * Math.PI / 2) * (0.12 + ecart * 0.55)));
      const li = new THREE.BufferGeometry().setFromPoints(arc);
      const lm = new THREE.LineBasicMaterial({ color: m.moi ? 0xff5050 : 0xcfe0ff, transparent: true, opacity: 0.7 }); r.g.add(new THREE.Line(li, lm)); r.mats.push(lm);
    }
  }
  const but = d.circuit.geo && pos(d.circuit.geo, 3.03);
  const cible = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: point, color: ROUGE, transparent: true, depthWrite: false }));
  cible.position.copy(but); cible.lookAt(but.clone().multiplyScalar(2)); terre.add(cible);
  // anneaux de texte autour du globe
  const anneaux = [d.pays || d.gp, 'Manche ' + (d.manche || 1), d.circuit.name].map((txt, i) => {
    const { map, ratio } = ecrit((txt + '   ').toUpperCase(), { px: 90, col: '#4f7dff', marge: 6 }); map.wrapS = THREE.RepeatWrapping; const h = 1.1 - i * 0.2, r = 9 + i * 1.7; map.repeat.x = Math.round(2 * Math.PI * r / (h * ratio));
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 96, 1, true), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.2 - i * 0.04, side: THREE.BackSide, depthWrite: false })); m.position.y = -1.6 + i * 1.9; m.scale.x = -1; m.rotation.z = 0.05; S.add(m); return m;
  });
  const sol = [['Manche ' + (d.manche || 1), css(ROUGE), 0.62, 0], [d.circuit.name, '#ffffff', 1.05, 0.95], [d.pays || '', css(ROUGE), 0.62, 1.86]].filter(x => x[0]).map(([t, col, h, z]) => {
    const m = auSol(t.toUpperCase(), h, { col, espace: h < 1 ? 26 : 6 }), max = 9; if (m.geometry.parameters.width > max) m.scale.setScalar(max / m.geometry.parameters.width); m.position.set(0, -3.6, 2.3 + z); S.add(m); return m; });
  // rotation qui amene un point du globe face a la camera, un peu au-dessus du centre
  const face = (v, monte = 0.25) => { const n = v.clone().normalize(); const lon = Math.atan2(n.x, n.z), lat = Math.asin(n.y); return [lat - monte, -lon]; };
  const etapes = R.map(r => face(r.c)); if (but) etapes.push(face(but, 0.35));
  for (let i = 1; i < etapes.length; i++) while (etapes[i][1] - etapes[i - 1][1] > Math.PI) etapes[i][1] -= 2 * Math.PI; // toujours par le chemin le plus court
  for (let i = 1; i < etapes.length; i++) while (etapes[i][1] - etapes[i - 1][1] < -Math.PI) etapes[i][1] += 2 * Math.PI;
  const voyage = 7.4, pas = voyage / Math.max(1, R.length);
  return { S, cam, regions: R, pas, voyage, rend(t) {
    const k = t / pas, i = Math.min(R.length - 1, Math.floor(k)), arrive = part(t, voyage - 0.4, voyage + 1.1);
    let a = etapes[i], b = etapes[Math.min(i + 1, etapes.length - 1)], f = doux(part(k - i, 0.62, 1)); if (t >= voyage) { a = b = etapes[etapes.length - 1]; f = 0; }
    terre.rotation.x = mix(a[0], b[0], f); terre.rotation.y = 0; terre.children.forEach(o => { o.rotation.order = 'YXZ'; });
    const lon = mix(a[1], b[1], f) + (t - voyage) * 0.012;
    terre.quaternion.setFromEuler(new THREE.Euler(mix(a[0], b[0], f), 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), lon));
    R.forEach((r, n) => { const o = clamp(1 - Math.abs(k - n - 0.45) * 1.5 + 0.55) * (t < voyage ? 1 : 1 - arrive); r.g.visible = o > 0.01; r.mats.forEach(m => { m.opacity = o; }); });
    cible.visible = t > voyage - 0.3; cible.scale.setScalar((1 + 0.22 * Math.sin(t * 7)) * sortie(part(t, voyage - 0.3, voyage + 0.5)));
    anneaux.forEach((m, n) => { m.rotation.y = t * (n % 2 ? -0.05 : 0.06); });
    const o = doux(arrive); sol.forEach((m, n) => { m.material.opacity = clamp(o * 2 - n * 0.3); m.position.x = (1 - sortie(clamp(arrive * 1.3 - n * 0.12))) * (n % 2 ? 6 : -6); });
    const e = sortie(part(t, 0, 1.6));
    cam.position.set(mix(1.1, 0, o), mix(0.2, 1.5, o), mix(mix(16, 11.4, e), 12.6, o)); cam.lookAt(mix(1.1, 0, o), mix(0, -1.75, o), 0); cam.fov = 35; cam.updateProjectionMatrix();
  } };
}

// ---------- 2. circuit ----------
function sceneCircuit(d) {
  const c = d.circuit, T = trace(c), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 300), W = 0.2;
  S.background = new THREE.Color(0x101a4a); S.fog = new THREE.Fog(0x16235c, 26, 62);
  const sol = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x1c3174, roughness: 0.55, metalness: 0.25 })); sol.rotation.x = -Math.PI / 2; sol.position.y = -0.02; sol.receiveShadow = true;
  const lum = new THREE.DirectionalLight(0xdfe9ff, 2.4); lum.position.set(-9, 14, 5); lum.castShadow = true; lum.shadow.mapSize.set(2048, 2048); Object.assign(lum.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 }); lum.shadow.radius = 5;
  const contre = new THREE.PointLight(0xff2a4a, 26, 34); contre.position.set(13, 7, -11);
  S.add(sol, new THREE.HemisphereLight(0x8fb0ff, 0x0a1030, 1.3), lum, contre);
  // courbes de niveau : le trace qui se resserre et s'elargit
  const cc = T.pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(T.n);
  for (const k of [0.32, 0.5, 0.68, 1.3, 1.55, 1.9, 2.4]) S.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(T.pts.map(p => new THREE.Vector3(cc.x + (p.x - cc.x) * k, 0, cc.z + (p.z - cc.z) * k))), new THREE.LineBasicMaterial({ color: 0x5f86e8, transparent: true, opacity: 0.2 })));
  const std = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6 }, o)), vif = color => new THREE.MeshBasicMaterial({ color });
  const socle = ruban(T, 0, 1, W * 1.75, 0.02, std(0x24346f, { side: THREE.DoubleSide }), -0.02), piste = ruban(T, 0, 1, W, 0.035, std(0x0a0d18, { side: THREE.DoubleSide })); socle.castShadow = true; S.add(socle, piste);
  const fil = ruban(T, 0, 1, W * 0.16, 0.05, vif(0xff3b3b)); fil.material.side = THREE.DoubleSide; S.add(fil);
  // rails autour de la piste : des blocs la ou le circuit tourne
  const bloc = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0x2c4699, { roughness: 0.4 }), 420), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); bloc.castShadow = true;
  let nb = 0; const libre = (p, r) => T.pts.every(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > r * r);
  for (let k = 0; k < 210; k++) for (const s of [1, -1]) {
    const u = k / 210, v = T.dir(u - 0.008), w = T.dir(u + 0.008), tourne = v.x * w.z - v.z * w.x, r = alea(k * 7 + s);
    const droit = Math.abs(tourne) < 0.03; if (droit ? r > 0.16 : Math.sign(tourne) === s || r > 0.8) continue;
    const p = T.at(u).add(T.cote(u).multiplyScalar(s * (W * 1.35 + r * 0.08))), h = 0.08 + alea(k * 3 + s) * (droit ? 0.2 : 0.1); if (!libre(p, W * 0.95) || nb >= 420) continue;
    const f = T.dir(u); M.compose(p.setY(p.y + h / 2), Q.setFromAxisAngle(Y, Math.atan2(f.x, f.z)), new THREE.Vector3(0.09 + r * 0.06, h, 0.32)); bloc.setMatrixAt(nb++, M);
  }
  bloc.count = nb; S.add(bloc);
  // ligne de depart et stands
  const f0 = T.dir(0), a0 = Math.atan2(f0.x, f0.z), dedans = T.dehors(0).multiplyScalar(-1);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 2.2), std(0x3f63cf, { roughness: 0.35 })); stand.position.copy(T.at(0)).add(dedans.clone().multiplyScalar(0.55)).setY(T.at(0).y + 0.15); stand.rotation.y = a0; stand.castShadow = true;
  const tribune = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 1.8), std(0x36529f)); tribune.position.copy(T.at(0)).sub(dedans.clone().multiplyScalar(0.6)).setY(T.at(0).y + 0.18); tribune.rotation.y = a0; tribune.castShadow = true;
  const damier = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.7, 0.14), new THREE.MeshBasicMaterial({ map: toile(128, 16, g => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(i * 8, j * 8, 8, 8); } }) })); damier.rotation.order = 'YXZ'; damier.rotation.set(-Math.PI / 2, a0, 0); damier.position.copy(T.at(0)).setY(T.at(0).y + 0.06);
  S.add(stand, tribune, damier);
  // texte le long du trace, a l'exterieur, lisible depuis la camera
  function long(txt, s, dist, haut, col) {
    const m = auSol(txt, haut, { col, espace: 14 }), f = T.dir(s), o = T.dehors(s); let a = Math.atan2(-f.z, f.x); if (Math.cos(a) < -0.05) a += Math.PI;
    m.rotation.y = a; m.position.copy(T.at(s)).add(o.multiplyScalar(dist)).setY(0.05); S.add(m); return m;
  }
  // le milieu de la portion la plus degagee, et le cote ou le texte ne touche pas la piste
  function large(txt, a, b, dist, haut, col) {
    let mieux = null; const l = b > a ? b - a : b - a + 1;
    for (let k = 3; k <= 7; k++) for (const e of [1, -1]) {
      const s = a + l * k / 10, f = T.dir(s), m = T.at(s).add(T.dehors(s).multiplyScalar(dist * e)); let d = 9;
      for (const u of [-2, -1, 0, 1, 2]) { const q = m.clone().add(f.clone().multiplyScalar(u * haut)); for (const p of T.pts) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); }
      const note = Math.min(d, dist * 0.95) - Math.abs(k - 5) * 0.02 + (e > 0 ? 0.03 : 0) - (m.x < -8.5 ? 0.6 : 0); // a gauche, le panneau le cacherait
      if (!mieux || note > mieux.note) mieux = { note, s, e };
    }
    return long(txt, mieux.s, dist * mieux.e, haut, col);
  }
  const sect = c.secteurs ? [[0, c.secteurs[0], ROUGE], [c.secteurs[0], c.secteurs[1], BLEU], [c.secteurs[1], 1, JAUNE]].map(([a, b, col], i) => {
    const r = ruban(T, a, b, W * 0.8, 0.06, vif(col)); r.material.side = THREE.DoubleSide; r.material.transparent = true; S.add(r); return { r, l: large('SECTEUR ' + (i + 1), a, b, 1.05, 0.9, css(col)) }; }) : [];
  const drs = (c.drs || []).map(([a, b], i) => { const r = ruban(T, a, b, W * 0.9, 0.065, vif(VERT)); r.material.side = THREE.DoubleSide; r.material.transparent = true; S.add(r); return { r, l: large('ZONE DRS ' + (i + 1), a, b, 0.8, 0.62, css(VERT)) }; });
  const vir = (c.virages || []).map((v, i) => {
    const nom = String(v.n), e = nom ? ecrit(nom, { px: 90, fond: '#e10d22', marge: 26 }) : null, l = !e ? 0.3 : nom.length < 3 ? 0.66 : 0.55 * e.ratio; // numero, nom, ou simple repere
    const m = new THREE.Mesh(new THREE.BoxGeometry(l, 0.07, !e ? 0.3 : nom.length < 3 ? 0.5 : 0.55), [0, 0, 1, 0, 0, 0].map(x => x ? new THREE.MeshBasicMaterial(e ? { map: e.map } : { color: 0xe10d22 }) : new THREE.MeshBasicMaterial({ color: 0x8c0a18 })));
    // du cote ou il y a de la place
    let p = null; for (const q of [0.62, 0.8, 1]) for (const s of [1, -1]) { const x = T.at(v.s).add(T.dehors(v.s).multiplyScalar((q + (nom.length > 2 ? l * 0.35 : 0)) * s)); if (!p && libre(x, 0.42)) p = x; } m.position.copy(p || T.at(v.s)).setY(0.12); S.add(m); return m;
  });
  // mur circulaire au nom du circuit
  const g = c.geo, deg = (x, p, n) => { const v = Math.abs(x), D = Math.floor(v), m = Math.floor((v - D) * 60); return D + '° ' + String(m).padStart(2, '0') + "' " + String(Math.floor(((v - D) * 60 - m) * 60)).padStart(2, '0') + '" ' + (x >= 0 ? p : n); };
  const murs = [[c.name.toUpperCase() + (g ? '     ' + deg(g.lat, 'N', 'S') + '   ' + deg(g.lon, 'E', 'O') + '     ' : '     '), 3.2, 2.4], [(d.gp + '  ' + (d.annee || '')).toUpperCase() + '     ' + c.name.toUpperCase() + '     ', 3.2, 6]].map(([txt, h, y], i) => {
    const { map, ratio } = ecrit(txt, { px: 130, marge: 10 }); map.wrapS = THREE.RepeatWrapping; const r = 24; map.repeat.x = Math.max(1, Math.round(2 * Math.PI * r / (h * ratio)));
    const fond = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.1, r + 0.1, h, 96, 1, true), new THREE.MeshBasicMaterial({ color: i ? 0x3a2ac0 : 0x2741c9, side: THREE.BackSide, fog: false })), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h * 0.86, 96, 1, true), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.BackSide, fog: false })); map.repeat.x *= -1;
    const G = new THREE.Group(); G.add(fond, m); G.position.y = y; S.add(G); return { G, m };
  });
  const p0 = T.at(0), v0 = f0.clone().multiplyScalar(-1);
  const bas = [p0.x + v0.x * 5.5, p0.y + 0.42, p0.z + v0.z * 5.5];
  const cles = [[0, [-15, 9, 17], [-1, 0, 2], 32], [2.2, [-8, 15, 20], [-2.4, 0, 0.6], 35], [9.5, [-6, 19, 19.5], [-4, 0, 0.6], 35], [17, [-2.5, 18.5, 20.5], [-4, 0, 0.6], 35], [20, bas, [p0.x, p0.y + 0.8, p0.z], 42], [22, [p0.x + v0.x * 1.2, p0.y + 0.16, p0.z + v0.z * 1.2], [p0.x + f0.x * 6, p0.y + 0.6, p0.z + f0.z * 6], 48]];
  return { S, cam, rend(t) {
    const e = doux(part(t, 0.2, 2.4)); fil.avance(e); piste.avance(e); socle.avance(e); bloc.visible = t > 0.6; bloc.count = Math.round(nb * doux(part(t, 0.6, 2.6)));
    const h = sortie(part(t, 0.9, 2)); stand.scale.y = tribune.scale.y = Math.max(0.01, h); damier.visible = t > 0.4;
    sect.forEach((x, i) => { const a = part(t, 2.2 + i * 0.55, 3.1 + i * 0.55), z = 1 - part(t, 9, 9.5); x.r.avance(doux(a)); x.r.visible = z > 0 && a > 0; x.r.material.opacity = z; x.l.material.opacity = z * part(a, 0.5, 1); });
    drs.forEach((x, i) => { const a = part(t, 9.8 + i * 0.5, 10.7 + i * 0.5), z = 1 - part(t, 14, 14.5); x.r.avance(doux(a)); x.r.visible = z > 0 && a > 0; x.r.material.opacity = z; x.l.material.opacity = z * part(a, 0.5, 1); });
    vir.forEach((m, i) => { const a = sortie(part(t, 14.7 + i * 0.06, 15.2 + i * 0.06)); m.visible = a > 0; m.scale.setScalar(Math.max(0.01, a)); m.position.y = 0.12 + (1 - a) * 1.5; });
    murs.forEach((x, i) => { x.G.rotation.y = t * (i ? -0.03 : 0.035); });
    camera(cam, cles, t);
  } };
}

// ---------- 3. pneus ----------
function scenePneus(d) {
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400);
  S.background = new THREE.Color(0xb4c2d2); S.fog = new THREE.Fog(0xb4c2d2, 14, 95);
  const bitume = toile(512, 512, (g, w) => { g.fillStyle = '#3b3e44'; g.fillRect(0, 0, w, w); for (let i = 0; i < 26000; i++) { const v = 40 + alea(i) * 50 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(alea(i + .3) * w, alea(i + .7) * w, 1.6, 1.6); } }); bitume.wrapS = bitume.wrapT = THREE.RepeatWrapping; bitume.repeat.set(16, 60);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(60, 240), new THREE.MeshStandardMaterial({ map: bitume, roughness: 0.75 })); sol.rotation.x = -Math.PI / 2; sol.position.z = -90; sol.receiveShadow = true;
  const sun = new THREE.DirectionalLight(0xfff4e2, 3); sun.position.set(-7, 9, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 }); sun.shadow.radius = 4;
  S.add(sol, sun, new THREE.HemisphereLight(0xe4eeff, 0x55585e, 2.2));
  const boite = (w, h, p, x, y, z, col, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, p), new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.8 }, o))); m.position.set(x, y, z); S.add(m); return m; };
  for (const z of [0, 1, 2, 3, 4, 5, 6]) { const x = z % 2 ? -2.6 : 2.6; boite(2.2, 0.012, 0.12, x, 0.006, 1.8 - z * 8, 0xf4f4f4); boite(0.12, 0.012, 0.9, x - 1.05, 0.006, 2.2 - z * 8, 0xf4f4f4); boite(0.12, 0.012, 0.9, x + 1.05, 0.006, 2.2 - z * 8, 0xf4f4f4); }
  for (const s of [-1, 1]) {
    boite(0.3, 1, 200, s * 9.2, 0.5, -90, 0xd9dde3); boite(0.1, 0.35, 200, s * 9, 0.62, -90, d.couleur || ROUGE);
    for (let i = 0; i < 9; i++) for (let e = 0; e < 5; e++) boite(1.7, 0.75, 17, s * (11.5 + e * 1.5), 1 + e * 0.95, -8 - i * 19, [0x5c6f8f, 0x74859f, 0x4a5c7c][(i + e) % 3]);
    for (let i = 0; i < 9; i++) boite(9, 0.3, 17.5, s * 15, 7.6 + (s > 0 ? 1.2 : 0), -8 - i * 19, 0xeef1f5);
  }
  for (const z of [-26, -62]) { boite(21, 1.3, 0.8, 0, 6.6, z, 0x1a1d26); boite(0.6, 7, 0.8, -10, 3.3, z, 0x1a1d26); boite(0.6, 7, 0.8, 10, 3.3, z, 0x1a1d26); const n = ecrit(d.circuit.name.toUpperCase(), { px: 100 }), h = 0.9, m = new THREE.Mesh(new THREE.PlaneGeometry(h * n.ratio, h), new THREE.MeshBasicMaterial({ map: n.map, transparent: true })); m.position.set(0, 6.6, z + 0.45); S.add(m); }
  const gomme = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.82 }), jante = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.35, metalness: 0.75 });
  // profil d'un pneu : rayon, largeur
  const prof = [[0.42, -0.36], [0.6, -0.4], [0.86, -0.42], [0.95, -0.37], [0.99, -0.27], [1, 0], [0.99, 0.27], [0.95, 0.37], [0.86, 0.42], [0.6, 0.4], [0.42, 0.36]].map(([r, w]) => new THREE.Vector2(r, w));
  const N = d.pneus.length, ecart = Math.min(2.45, 11 / N), roues = d.pneus.map((p, i) => {
    const G = new THREE.Group(), R = new THREE.Group(), pn = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), gomme); pn.castShadow = true; R.add(pn);
    const col = new THREE.Color(p.couleur), marque = toile(1024, 1024, (g, w) => { g.translate(w / 2, w / 2); g.strokeStyle = p.couleur; g.lineWidth = 34; for (const a of [-0.11, 0.39]) { g.beginPath(); g.arc(0, 0, w * 0.385, Math.PI * 2 * a, Math.PI * 2 * (a + 0.22)); g.stroke(); }
      g.fillStyle = p.couleur; g.font = `700 84px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; [...'ACPADDOCK'].forEach((c, k, l) => { for (const b of [0, Math.PI]) { const a = b + (k - (l.length - 1) / 2) * 0.17; g.save(); g.rotate(a); g.fillText(c, 0, -w * 0.385); g.restore(); } }); });
    const flanc = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.9, 72), new THREE.MeshStandardMaterial({ map: marque, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: marque, emissiveIntensity: 0.25 })); const uv = flanc.geometry.attributes.uv, fp = flanc.geometry.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, fp.getX(k) / 2 + 0.5, fp.getY(k) / 2 + 0.5); flanc.position.y = 0.427; flanc.rotation.x = -Math.PI / 2; R.add(flanc);
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.36, 0.6, 48, 1, true), jante); j.material.side = THREE.DoubleSide; R.add(j);
    const fond = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 48), jante); fond.position.y = 0.05; R.add(fond);
    for (let k = 0; k < 10; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.4), jante), a = k * Math.PI / 5; b.position.set(Math.sin(a) * 0.22, 0.24, Math.cos(a) * 0.22); b.rotation.y = a; R.add(b); }
    const ecrou = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 24), new THREE.MeshStandardMaterial({ color: col, metalness: 0.4, roughness: 0.4 })); ecrou.position.y = 0.3; R.add(ecrou);
    R.rotation.x = Math.PI / 2; G.add(R); G.position.set((i - (N - 1) / 2) * ecart, 1, 0); S.add(G); return { G, R };
  });
  const v = new THREE.Vector3();
  return { S, cam, roues, rend(t) {
    roues.forEach((r, i) => { const a = sortie(part(t, 0.5 + i * 0.13, 2.1 + i * 0.13)), x = (i - (N - 1) / 2) * ecart, z = part(t, 11, 11.8); r.G.position.x = mix(x - 22, x, a) + z * z * 26; r.G.rotation.z = -(r.G.position.x - x); });
    camera(cam, [[0, [0.4, 0.5, 15], [0, 2.2, 0], 34], [2.4, [-1.5, 1.35, 12.6], [0, 1.95, 0], 34], [12, [1.5, 1.6, 11.6], [0, 1.95, 0], 34]], t);
  }, ecran(i) { v.set((i - (N - 1) / 2) * ecart, 2.32, 0).project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; } };
}

// ---------- 4. vue du ciel ----------
const BRUIT = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float b(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a*b(p); p = p*2.03 + 7.1; a *= .5; } return s; }`;
function sceneCiel(d) {
  const T = trace(d.circuit), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 900), brume = new THREE.Color(0xb9cbdc), sable = d.sable ? 1 : 0;
  const ciel = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 }, brume: { value: brume } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: BRUIT + `varying vec3 v; uniform float t; uniform vec3 brume; void main(){ vec3 n = normalize(v); float y = max(n.y, .012); vec2 p = n.xz / (y + .06) * .5 + vec2(t*.006, 0.);
      float c = fbm(p*1.7), o = smoothstep(.47, .66, c), l = smoothstep(.35, .85, fbm(p*1.7 + vec2(.13,.1)));
      vec3 bleu = mix(vec3(.42,.65,.92), vec3(.07,.26,.66), pow(clamp(n.y*2.4,0.,1.), .5)), nu = mix(vec3(1.), vec3(.58,.65,.75), l*o);
      vec3 col = mix(bleu, nu, o*.95); gl_FragColor = vec4(mix(brume, col, smoothstep(.0, .055, n.y)), 1.); }` }));
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShaderMaterial({ uniforms: { brume: { value: brume }, sable: { value: sable } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: BRUIT + `varying vec3 w; uniform vec3 brume; uniform float sable; void main(){ vec2 p = w.xz * .16; p += .5*vec2(b(p*.5), b(p*.5+9.)); vec2 g = p*mat2(.94,.34,-.34,.94); vec2 i = floor(g), f = fract(g); if (h(i) > .5) { f.x = fract(f.x*2.); i.x += .37*step(.5, fract(g.x)); }
      float r = h(i+3.); vec3 vert = mix(vec3(.17,.3,.1), vec3(.32,.42,.16), r); vert = mix(vert, vec3(.62,.55,.27), step(.8, r)); float haie = smoothstep(.0,.035,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
      vec3 col = mix(vec3(.07,.15,.05), vert, haie); col = mix(col, vec3(.05,.13,.05)*(.7+.6*b(w.xz*9.)), smoothstep(.56,.6,fbm(w.xz*.11+4.))); col = mix(col, mix(vec3(.66,.53,.36), vec3(.8,.68,.48), fbm(w.xz*.3)), sable); col *= .82 + .36*fbm(w.xz*3.);
      float d2 = length(w.xz); col = mix(mix(col, vec3(.3,.4,.2), .55*(1.-sable)), col, smoothstep(9., 15., d2)); float ombre = smoothstep(.5,.62,fbm(w.xz*.035+2.)); col *= 1. - .35*ombre;
      gl_FragColor = vec4(mix(col*1.15, brume, 1.-exp(-pow(length(w - cameraPosition)*.0105, 1.6))), 1.); }` })); terrain.rotation.x = -Math.PI / 2;
  S.add(ciel, terrain); S.fog = new THREE.FogExp2(0xb9cbdc, 0.0075);
  const sun = new THREE.DirectionalLight(0xfff3dd, 3); sun.position.set(-30, 45, 20); S.add(sun, new THREE.HemisphereLight(0xdcebff, 0x4d5a38, 1.7));
  const L = v => new THREE.MeshLambertMaterial({ color: v, side: THREE.DoubleSide });
  T.pts.forEach(p => { p.y *= 0.25; });
  S.add(ruban(T, 0, 1, 0.5, 0.012, L(sable ? 0xb79a6a : 0x6d8a45)), ruban(T, 0, 1, 0.24, 0.022, L(0xcfd2d6)), ruban(T, 0, 1, 0.2, 0.03, L(0x3d4046)));
  const libre = (p, r) => T.pts.every(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > r * r), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3();
  const semer = (geo, n, pose) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), n); let k = 0; const col = new THREE.Color(); for (let i = 0; i < n * 3 && k < n; i++) { const r = pose(i); if (!r) continue; M.compose(r.p, Q.setFromAxisAngle(Y, r.a || 0), sc.set(...r.s)); m.setMatrixAt(k, M); m.setColorAt(k++, col.set(r.c)); } m.count = k; S.add(m); };
  // tribunes et batiments le long de la piste, voitures garees autour, arbres
  semer(new THREE.BoxGeometry(1, 1, 1), 170, i => { const u = alea(i), s = alea(i + .5) > 0.5 ? 1 : -1, f = T.dir(u), p = T.at(u).add(T.cote(u).multiplyScalar(s * (0.36 + alea(i + .2) * 0.4))); if (!libre(p, 0.3)) return null; const h = 0.05 + alea(i + .8) * 0.13; p.y = h / 2; return { p, a: Math.atan2(f.x, f.z), s: [0.1 + alea(i + .4) * 0.1, h, 0.25 + alea(i + .6) * 0.7], c: alea(i + .1) > 0.93 ? 0xb8393a : [0xf1f3f5, 0xc9d0d9, 0x8fa1b8, 0xdfe2e6][i % 4] }; });
  { const f = T.dir(0), p = T.at(0).sub(T.dehors(0).multiplyScalar(0.62)); p.y = 0.12; semer(new THREE.BoxGeometry(1, 1, 1), 1, () => ({ p, a: Math.atan2(f.x, f.z), s: [0.4, 0.24, 2.6], c: 0xf5f7fa })); }
  const parc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = alea(i + 40) * 6.28, r = 9.5 + alea(i + 41) * 5; return [Math.cos(a) * r * 1.25, Math.sin(a) * r, alea(i + 42) * 3]; });
  semer(new THREE.BoxGeometry(1, 1, 1), 5200, i => { const q = parc[i % parc.length], x = ((i / parc.length | 0) % 34 - 17) * 0.085, z = Math.floor((i / parc.length | 0) / 34) * 0.15 - 1.2; if (alea(i) > 0.86) return null; const p = new THREE.Vector3(q[0] + x * Math.cos(q[2]) - z * Math.sin(q[2]), 0.03, q[1] + x * Math.sin(q[2]) + z * Math.cos(q[2])); return libre(p, 0.45) ? { p, a: -q[2], s: [0.036, 0.03, 0.075], c: [0xe9ebee, 0xaab1ba, 0x2d3138, 0x35568c, 0x8b929c, 0x50565f, 0x8e3030][Math.floor(alea(i + .7) * 7)] } : null; });
  if (!sable) semer(new THREE.IcosahedronGeometry(1, 0), 5200, i => { const q = alea(i % 90 + .13) * 6.28, r0 = 6 + alea(i % 90 + .6) * 46, r = 1.1 + alea(i % 90 + .9) * 2.2, a = alea(i) * 6.28, e = Math.sqrt(alea(i + .5)) * r, p = new THREE.Vector3(Math.cos(q) * r0 * 1.2 + Math.cos(a) * e, 0.1, Math.sin(q) * r0 + Math.sin(a) * e); if (!libre(p, 0.6) || parc.some(k => Math.hypot(k[0] - p.x, k[1] - p.z) < 2.8)) return null; const h = 0.12 + alea(i + .3) * 0.12; return { p, s: [h, h * 1.2, h], c: [0x1f3d18, 0x2a4a1d, 0x35561f][i % 3] }; });
  return { S, cam, rend(t) { ciel.material.uniforms.t.value = t; const a = 0.16 - t * 0.0065, r = 33 - t * 0.12; cam.position.set(Math.sin(a) * r, 11.5, Math.cos(a) * r); cam.lookAt(0, mix(2.2, 21, doux(part(t, 5.2, 12.5))), -4); ciel.position.copy(cam.position); } };
}

// ---------- habillage (HTML par-dessus la 3D) ----------
const el = (cl, html = '', p) => { const e = document.createElement('div'); e.className = cl; e.innerHTML = html; if (p) p.append(e); return e; };
const net = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const montre = (e, k, tr = '') => { e.style.opacity = k; e.style.visibility = k > 0.003 ? 'visible' : 'hidden'; e.style.transform = tr; };
function habillage(d, racine, D) {
  const O = {}, H = [net(d.manche ? 'Manche ' + d.manche : d.seance), net(d.pays || d.circuit.name)].filter(Boolean).join(' · ');
  O.titre = el('pr-titre', `<i class="pr-marque"><b>AC</b> PADDOCK</i><small>${net(d.serie)}</small><h1>${net(d.gp)}</h1><em>${net(d.annee)}</em>`, racine);
  O.barH = el('pr-lame h', '', racine); O.barB = el('pr-lame b', '', racine);
  if (D.globe) O.regions = [];
  O.panneaux = (d.circuit.infos || []).map(p => { const e = el('pr-pan', `<h3>${net(p.titre)}</h3>` + p.lignes.map(l => `<div><span>${net(l[0])}</span><b>${net(l[1])}${l[2] ? `<u>${net(l[2])}</u>` : ''}</b>${l[3] ? `<small>${net(l[3])}</small>` : ''}</div>`).join(''), racine); return e; });
  if (D.pneus) {
    O.gommes = el('pr-gom', `<h3>Pneus du Grand Prix</h3><div><span>Tendre</span>${(d.gammes || []).map(g => `<i class="${g.choisie ? 'on' : ''}" style="--c:${g.couleur || '#777'}">${net(g.nom)}</i>`).join('')}<span>Dur</span></div>`, racine);
    O.pneus = d.pneus.map(p => el('pr-pn', `<b style="color:${p.couleur}">${net(p.nom)}</b><i style="background:${p.couleur}">${net(p.role)}</i>${p.gomme ? `<small>${net(p.gomme)}</small>` : ''}`, racine));
  }
  O.bandeau = el('pr-ban', `<i class="pr-marque"><b>AC</b> PADDOCK</i><div><span>${H}</span><b>${net(d.seance)}</b></div><div><span>${net(d.circuit.name)}</span><b>${net(d.resume)}</b></div>`, racine);
  if (D.carton) {
    O.carton = el('pr-carton', `<div><i class="pr-marque"><b>AC</b> PADDOCK</i><span>${H}</span><h1>${net(d.titreGrille || 'Grille de départ')}</h1><em>${net(d.circuit.name)}</em></div>`, racine);
    O.voile = el('pr-voile', '', racine);
    O.grille = el('pr-grille', `<header><span>${H}</span><h2>${net(d.titreGrille || 'Grille de départ')}</h2></header>`, racine);
    const zone = el('pr-g', '', O.grille);
    O.cases = d.grille.map(g => el('pr-c' + (g.me ? ' me' : ''), `<b>${g.pos}</b><div><span>${net(g.name)}</span><small>${net(g.team)}</small></div>${g.image ? `<img src="${net(g.image)}" alt="">` : ''}`, zone));
    O.cases.forEach((c, i) => { c.style.setProperty('--c', d.grille[i].color || '#888'); c.querySelectorAll('img').forEach(im => { im.onerror = () => im.remove(); }); });
    zone.style.setProperty('--n', Math.ceil(d.grille.length / 2));
  }
  O.volet = el('pr-volet', '<i></i><i></i><i></i>', racine);
  O.passer = el('pr-passer', '<button class="btn ghost" data-r="non">◂ Retour</button><button class="btn" data-r="suite">Passer</button><button class="btn pri big" data-r="oui">En piste ▸</button>', racine);
  return O;
}
function rendHabillage(O, d, D, t, scenes) {
  const dans = n => D[n] && t >= D[n][0] && t < D[n][1], loc = n => t - D[n][0];
  // 1. titre : deux lames rouges s'ouvrent, le nom monte
  { const x = loc('titre'), on = dans('titre'), a = sortie(part(x, 0.35, 1.2)), z = doux(part(x, 4.3, 5)); montre(O.titre, on ? a * (1 - z) : 0, `translateY(${(1 - a) * 6 + z * -8}vh) scale(${1 + x * 0.012})`);
    const l = sortie(part(x, 0.1, 0.9)), f = doux(part(x, 4.5, 5.7)); montre(O.barH, on ? 1 : 0, `translate(${f * 60}vw, ${-100 + l * 100 + f * 45}%) skewY(35deg) scaleY(${1 + f * 3})`); montre(O.barB, on ? 1 : 0, `translate(${-f * 60}vw, ${100 - l * 100 - f * 45}%) skewY(35deg) scaleY(${1 + f * 3})`); }
  // 2. globe : une liste par region
  if (O.regions && scenes.globe) { const G = scenes.globe; if (!O.regions.length) O.regions = G.regions.map(r => el('pr-reg', `<h3>${net(r.nom)}</h3>` + r.l.map(m => `<span class="${m.moi ? 'moi' : ''}">${net(m.nom)}</span>`).join(''), O.titre.parentNode));
    const x = dans('globe') ? loc('globe') : -9; O.regions.forEach((e, i) => { const a = sortie(part(x, i * G.pas + 0.25, i * G.pas + 0.8)), z = part(x, (i + 1) * G.pas - 0.25, (i + 1) * G.pas + 0.05); montre(e, x < 0 ? 0 : a * (1 - z), `perspective(1200px) rotateY(${-14 + (1 - a) * -40 + z * 30}deg) translateY(${z * -12}vh)`); }); }
  // 3. circuit : un panneau, puis l'autre
  { const x = dans('circuit') ? loc('circuit') : -9; O.panneaux.forEach((e, i) => { const t0 = i ? 11 : 4.2, t1 = i || O.panneaux.length < 2 ? 17 : 10.7, a = sortie(part(x, t0, t0 + 0.6)), z = doux(part(x, t1, t1 + 0.35)); montre(e, x < 0 ? 0 : a * (1 - z)); e.style.clipPath = `inset(${z * 100}% 0 ${(1 - a) * 100}% 0)`; [...e.querySelectorAll('div')].forEach((l, k) => { l.style.opacity = part(x, t0 + 0.35 + k * 0.16, t0 + 0.75 + k * 0.16); }); }); }
  // 4. pneus
  if (O.pneus) { const x = dans('pneus') ? loc('pneus') : -9, z = part(x, 10.7, 11.1), a = sortie(part(x, 3, 3.6)); montre(O.gommes, x < 0 ? 0 : a * (1 - z), `translate(-50%, ${(1 - a) * -60}%)`); [...O.gommes.querySelectorAll('i')].forEach((e, k) => { e.style.setProperty('--on', part(x, 3.6 + k * 0.12, 3.9 + k * 0.12)); });
    O.pneus.forEach((e, i) => { const b = sortie(part(x, 2.3 + i * 0.12, 2.9 + i * 0.12)); if (x > 0 && scenes.pneus) { const p = scenes.pneus.ecran(i); e.style.left = p[0] * 100 + '%'; e.style.top = p[1] * 100 + '%'; } montre(e, x < 0 ? 0 : b * (1 - z), `translate(-50%, -100%) perspective(900px) rotateX(${(1 - b) * -90 + z * 90}deg)`); }); }
  // 5. ciel
  { const x = dans('ciel') ? loc('ciel') : -9, a = sortie(part(x, 1, 1.7)), z = part(x, 6.8, 7.2); montre(O.bandeau, x < 0 ? 0 : a * (1 - z)); O.bandeau.style.clipPath = `inset(0 ${(1 - a) * 100}% 0 0)`; }
  // 6 et 7. carton, puis la grille qui se remplit devant le ciel
  if (O.carton) { const x = dans('carton') ? loc('carton') : dans('grille') || t >= D.fin ? 99 : -9, a = sortie(part(x, 0, 0.6)), z = doux(part(x, 3.4, 4)); montre(O.carton, x < 0 || x > 50 ? 0 : 1); O.carton.style.clipPath = `polygon(${mix(120, -30, a)}% 0, 130% 0, 130% 100%, ${mix(100, -50, a)}% 100%)`; O.carton.firstChild.style.transform = `scale(${1.06 - x * 0.015})`; O.carton.firstChild.style.opacity = part(x, 0.3, 0.8); O.carton.style.opacity = 1 - z;
    const y = D.grille && t >= D.grille[0] - 0.4 ? t - D.grille[0] : -9; montre(O.voile, y < -1 ? 0 : 1); montre(O.grille, y < -1 ? 0 : part(y, 0, 0.5)); O.cases.forEach((c, i) => { const q = 0.5 + i * Math.min(0.42, 9 / O.cases.length), b = sortie(part(y, q, q + 0.55)); montre(c, y < -1 ? 0 : b, `translateX(${(1 - b) * (i % 2 ? 60 : -60)}px)`); }); }
  // volet rouge entre deux parties
  { let k = -1; for (const n of ['globe', 'circuit', 'pneus', 'ciel']) if (D[n] && Math.abs(t - D[n][0]) < 0.55) k = part(t, D[n][0] - 0.5, D[n][0] + 0.5); montre(O.volet, k < 0 ? 0 : 1); if (k >= 0) [...O.volet.children].forEach((e, i) => { const p = clamp(k * 1.3 - i * 0.1); e.style.transform = `translateX(${mix(-135, 135, p)}%) skewX(-24deg)`; }); }
  const f = O.passer.classList.contains('fin'); O.passer.classList.toggle('fin', !!D.grille && t > D.grille[0] + 1.5 || t >= D.fin);
  if (!f && O.passer.classList.contains('fin')) O.passer.querySelector('[data-r=oui]').focus({ preventScroll: true }); // la manette et le volant valident le bon bouton
}

// ---------- lecture ----------
const FAIT = { globe: sceneGlobe, circuit: sceneCircuit, pneus: scenePneus, ciel: sceneCiel };
async function prepare(d, racine) {
  await Promise.all([700, 500].map(p => document.fonts.load(`${p} 40px 'Arch'`).catch(() => null)));
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); R.outputColorSpace = THREE.SRGBColorSpace; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.domElement.className = 'pr-3d'; racine.append(R.domElement);
  const D = deroule(d), scenes = {}, O = habillage(d, racine, D);
  for (const n of Object.keys(FAIT)) if (D[n]) { scenes[n] = FAIT[n](d); scenes[n].rend(0); if (R.compileAsync) await R.compileAsync(scenes[n].S, scenes[n].cam).catch(() => null); }
  const taille = () => { const w = racine.clientWidth, h = racine.clientHeight; R.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); R.setSize(w, h, false); for (const s of Object.values(scenes)) s.cam.aspect = w / h; }; taille(); window.addEventListener('resize', taille);
  const vide = new THREE.Scene(); vide.background = new THREE.Color(NUIT); const vcam = new THREE.PerspectiveCamera();
  return { D, rend(t) {
    let n = Object.keys(FAIT).find(k => D[k] && t >= D[k][0] && t < D[k][1]); if (!n && D.ciel && t >= D.ciel[1]) n = 'ciel';
    if (n) { scenes[n].rend(t - D[n][0]); R.render(scenes[n].S, scenes[n].cam); } else R.render(vide, vcam);
    racine.classList.toggle('vide', !n); rendHabillage(O, d, D, t, scenes);
  }, fin() { window.removeEventListener('resize', taille); for (const s of Object.values(scenes)) s.S.traverse(o => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); m.dispose(); } }); R.dispose(); R.forceContextLoss(); } };
}
async function jouer(d, opts = {}) {
  const racine = el('overlay pres'); racine.tabIndex = -1; document.body.append(racine);
  let P; try { P = await prepare(d, racine); } catch (e) { console.warn('Presentation', e); racine.remove(); return true; } // jamais un obstacle au lancement
  if (opts.pose) return { P, racine };
  const son = opts.son ? new Audio(opts.son) : null; if (son) { son.volume = clamp(opts.volume == null ? 0.8 : opts.volume); son.play().catch(() => {}); }
  return new Promise(ok => {
    let t = 0, avant = performance.now(), fini = false;
    const suite = () => { t = P.D.grille ? P.D.grille[0] + 0.01 : P.D.fin; if (son && son.duration > t) son.currentTime = t; if (!P.D.grille) sort(true); };
    const sort = v => { if (fini) return; fini = true; document.removeEventListener('keydown', touche, true); if (son) { const a = setInterval(() => { son.volume = Math.max(0, son.volume - 0.06); if (son.volume <= 0) { clearInterval(a); son.pause(); } }, 40); } P.fin(); racine.remove(); if (opts.fin) opts.fin(); ok(v); };
    const entre = () => { if (P.D.grille && t < P.D.grille[0]) suite(); else sort(true); };
    const touche = e => { if (['Escape', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); sort(false); } else if (['Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); entre(); } };
    document.addEventListener('keydown', touche, true);
    let cache; const bouge = () => { racine.classList.add('bouge'); clearTimeout(cache); cache = setTimeout(() => racine.classList.remove('bouge'), 2500); }; racine.addEventListener('mousemove', bouge); bouge();
    racine.addEventListener('click', e => { const r = e.target.dataset && e.target.dataset.r; if (r === 'non') sort(false); else if (r === 'oui') sort(true); else if (r === 'suite') suite(); });
    const pas = n => { if (fini) return; t += Math.min(0.1, (n - avant) / 1000); avant = n; P.rend(Math.min(t, P.D.fin + 60)); requestAnimationFrame(pas); };
    racine.querySelector('[data-r=suite]').focus({ preventScroll: true });
    requestAnimationFrame(n => { avant = n; pas(n); });
  });
}
window.Presentation = { jouer, deroule };
