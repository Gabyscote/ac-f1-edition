'use strict';
// Banc d'essai du rendu 360° : plusieurs facons de photographier la voiture dans Assetto Corsa, comparees a la methode
// actuelle (aspect, temps par livree), et apercu d'une rotation encodee en video (lecture fluide, peu de place sur le disque).

const BENCH_METHODS = [
  { id: 'A', name: 'Actuelle : photo du jeu', note: 'Ce que tu as aujourd\'hui (référence).', ref: true },
  { id: 'B', name: 'Photo du jeu « turbo »', note: 'Même rendu que le jeu, sans pause entre les photos.' },
  { id: 'C', name: 'Image hors écran, scène complète', note: 'Calculée à part par CSP, avec le post-traitement du jeu.' },
  { id: 'Ce', name: 'Hors écran, luminosité imposée', note: 'Pareil, avec l\'exposition de la vue de jeu.' },
  { id: 'F', name: 'Voiture seule, post-traitement du jeu', note: 'Fond noir uni (sans bandes).' },
  { id: 'D9', name: 'Voiture seule, conversion simplifiée', note: 'Voiture détourée posée sur le décor du launcher.', alpha: true },
  { id: 'D13', name: 'Voiture seule, conversion simplifiée, plus clair', note: 'Pareil, 45 % plus lumineux.', alpha: true },
];
// 2e essai : reglages de la photo du jeu (format d'enregistrement, nombre d'echantillons de l'anticrenelage)
const BENCH_METHODS2 = [
  { id: 'R', name: 'Actuelle : photo du jeu (JPG, 24 échantillons)', note: 'Ce que tu as aujourd\'hui (référence).', ref: true },
  { id: 'J8', name: 'JPG, 8 échantillons', note: 'Anticrénelage un peu moins poussé.' },
  { id: 'BM24', name: 'BMP puis JPG, 24 échantillons', note: 'Le jeu enregistre sans compresser, le launcher convertit à côté.' },
  { id: 'BM8', name: 'BMP puis JPG, 8 échantillons', note: 'Les deux à la fois.' },
  { id: 'J1', name: 'JPG sans accumulation', note: 'Une seule image : bords moins lisses.' },
  { id: 'Q', name: 'Capture simple', note: 'Copie directe de l\'écran.' },
  { id: 'DS24', name: 'DDS, 24 échantillons', note: 'Format brut (pas d\'aperçu ici).', noPic: true },
];
let BENCH_SHOTS = 480; // par livree : 360 vues + reflets

function benchImg(url) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image ' + url)); im.src = url; });
}
// decor du launcher (fond noir + bandes de l'ecurie), comme pour le rendu rapide
function benchDecor(x, W, H, color) {
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const hex = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#e10600';
  const rgb = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16));
  const band = (l0, l1, r0, r1, fill) => { x.beginPath(); x.moveTo(0, l0 * H); x.lineTo(W, r0 * H); x.lineTo(W, r1 * H); x.lineTo(0, l1 * H); x.closePath(); x.fillStyle = fill; x.fill(); };
  band(0.06, 0.15, -0.30, -0.17, 'rgb(' + rgb.map(v => Math.round(v * 0.55)).join(',') + ')');
  band(0.27, 0.43, -0.08, 0.31, 'rgb(' + rgb.join(',') + ')');
  band(0.70, 0.725, 0.34, 0.365, 'rgb(235,235,235)');
}
function benchCanvas(im, W, H, alpha, color) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (alpha) benchDecor(x, W, H, color);
  x.drawImage(im, 0, 0, W, H);
  return c;
}
// ecart moyen entre deux images (0 = identiques), en %
function benchDiff(a, b) {
  const W = 192, H = 108;
  const px = c => { const t = document.createElement('canvas'); t.width = W; t.height = H; const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
  const p = px(a), q = px(b);
  let s = 0;
  for (let i = 0; i < p.length; i += 4) s += Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
  return s / (W * H * 3 * 255) * 100;
}
// vue composee comme dans le jeu : photo normale + reflet (photo de la camera sous le sol, retournee) la ou le sol est noir
function benchComposeGame(a, m, top, W, H, x) {
  x.drawImage(a, 0, 0, W, H);
  if (!m) return;
  const N = x.getImageData(0, 0, W, H);
  const t = benchComposeGame.tmp || (benchComposeGame.tmp = document.createElement('canvas'));
  if (t.width !== W || t.height !== H) { t.width = W; t.height = H; }
  const tx = t.getContext('2d', { willReadFrequently: true });
  tx.setTransform(1, 0, 0, -1, 0, H); tx.drawImage(m, 0, 0, W, H); tx.setTransform(1, 0, 0, 1, 0, 0);
  const M = tx.getImageData(0, 0, W, H).data, D = N.data;
  const y0 = Math.max(0, Math.min(1, top == null ? 0.55 : top)) * H, span = H * 0.38;
  for (let y = Math.floor(y0); y < H; y++) {
    const fade = 0.45 * Math.max(0, 1 - (y - y0) / span);
    if (fade <= 0) break;
    for (let xx = 0, i = y * W * 4; xx < W; xx++, i += 4) {
      const lum = Math.max(D[i], D[i + 1], D[i + 2]);
      const w = lum <= 6 ? 1 : lum >= 16 ? 0 : (16 - lum) / 10;
      if (!w) continue;
      const f = fade * w;
      D[i] = Math.min(255, D[i] + M[i] * f); D[i + 1] = Math.min(255, D[i + 1] + M[i + 1] * f); D[i + 2] = Math.min(255, D[i + 2] + M[i + 2] * f);
    }
  }
  x.putImageData(N, 0, 0);
}

function benchView(car, skin, color, title) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } });
  const info = h('div', { class: 'muted small grow' }, 'Chargement…');
  const bar = h('div', { class: 'bench-bar' }, h('i'));
  const btn = h('button', { class: 'btn pri', onclick: () => go() }, 'Lancer le banc d\'essai (≈ 3 min)');
  const body = h('div', { class: 'bench-body' });
  let alive = true, timer = null, shownV = -1;
  function close() { alive = false; clearTimeout(timer); ov.remove(); if (body.stop) body.stop(); }
  async function go() {
    btn.disabled = true;
    try { await API.post('/acbench', { car, skin, color }); toast('Banc d\'essai lancé : Assetto Corsa va s\'ouvrir et se fermer tout seul, ne touche à rien.', true); poll(); }
    catch (e) { btn.disabled = false; info.textContent = 'Erreur : ' + e.message; }
  }
  async function poll() {
    if (!alive) return;
    let b;
    try { b = await API.get('/acbench'); } catch (e) { info.textContent = 'Erreur : ' + e.message; return; }
    const st = b.status || {};
    const running = st.state === 'loading' || st.state === 'running';
    bar.style.display = running ? '' : 'none';
    bar.firstChild.style.width = (st.pct || 0) + '%';
    btn.disabled = running;
    if (running) info.textContent = (st.step || 'En cours') + '… Ne touche à rien, le jeu se fermera tout seul.';
    else if (st.state === 'error') info.textContent = 'Le banc d\'essai s\'est arrêté : ' + (st.error || 'erreur inconnue');
    else if (b.result) info.textContent = 'Dernier essai : ' + (b.info ? b.info.car + ' / ' + b.info.skin : '') + '. Choisis l\'angle, clique sur une image pour l\'agrandir.';
    else info.textContent = 'Lance le banc d\'essai : le jeu photographie cette livrée de plusieurs façons, puis tout s\'affiche ici pour comparer.';
    if (b.result && b.v !== shownV && !running) { shownV = b.v; benchResults(body, b); }
    if (running) timer = setTimeout(poll, 2000);
  }
  ov.append(h('div', { class: 'modal bench-modal' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Banc d\'essai du rendu 360° — ' + (title || car)), h('button', { class: 'btn ghost', onclick: close }, 'Fermer ✕')),
    h('div', { class: 'row mt' }, info, btn), bar, body));
  document.body.append(ov);
  poll();
}

async function benchResults(body, b) {
  if (body.stop) body.stop();
  body.innerHTML = '';
  const R = b.result || {};
  const files = new Set(b.files || []);
  const round2 = R.round === 2;
  const METHODS = round2 ? BENCH_METHODS2 : BENCH_METHODS;
  const REF = round2 ? 'R' : 'A';
  BENCH_SHOTS = round2 ? 420 : 480;
  const color = (b.info && b.info.color) || R.color || '#e10600';
  const url = f => '/img/acbench/' + f + '?v=' + b.v;
  const fileOf = (id, ang) => ['jpg', 'png', 'bmp'].map(e => id + '_' + String(ang).padStart(3, '0') + '.' + e).find(f => files.has(f));
  const ANG = []; for (let a = 0; a < 360; a += 30) ANG.push(a);
  const secs = id => id === 'A' ? R.A_ms * BENCH_SHOTS / 1000 : id === 'B' ? R.B_ms / 1000 : R[id + '_ms'] != null ? R[id + '_ms'] * BENCH_SHOTS / 1000 : null;
  const conv = b.converted && b.converted.n ? b.converted.ms / b.converted.n * BENCH_SHOTS / 1000 : null;
  const fmtS = s => s == null ? '—' : s < 90 ? Math.round(s) + ' s' : (s / 60).toFixed(1).replace('.', ',') + ' min';

  // synchro de la photo turbo : compare chaque angle a la reference
  const sync = h('div', { class: 'bench-sync small' }, 'Vérification des photos turbo…');
  const angBox = h('div', { class: 'bench-angles' });
  const grid = h('div', { class: 'bench-grid' });
  const vid = h('div', { class: 'bench-video panel mt' });
  const fromName = round2 && (BENCH_METHODS2.find(m => m.id === R.T_from) || {}).name;
  body.append(h('div', { class: 'bench-sum small muted mt' },
    'Résolution ' + R.w + '×' + R.h + (R.fps ? ' · ' + Math.round(R.fps) + ' images/s dans le jeu' : '') + ' · temps indiqués pour une livrée complète (360 vues + ' + (BENCH_SHOTS - 360) + ' reflets), hors chargement du jeu.' +
    (R.B_errors ? ' · ' + R.B_errors + ' photo(s) turbo en erreur' + (R.lastError ? ' (' + R.lastError + ')' : '') : '') + (R.timeouts ? ' · attentes trop longues : ' + R.timeouts : '')),
  round2 && R.T_ms ? h('div', { class: 'small mt' }, h('b', null, 'Livrée complète faite pour de vrai : '), R.T_shots + ' photos en ' + fmtS(R.T_ms / 1000) + ' (' + fromName + ')' +
    (R.T_errors ? ', ' + R.T_errors + ' en erreur' : '') + (conv != null && R.T_ext === '.bmp' ? ' + conversion en JPG ≈ ' + fmtS(conv) + ' (en parallèle)' : '') + (R.H_ms ? ' · image HDR hors écran : ' + Math.round(R.H_ms) + ' ms' : '')) : null,
  sync, h('div', { class: 'row mt' }, h('b', null, 'Angle'), angBox), grid, vid);

  let ang = 30;
  const cache = {};
  async function canvasOf(id, a, W, H) {
    const f = fileOf(id, a); if (!f) return null;
    const k = id + a + 'x' + W;
    if (cache[k]) return cache[k];
    const m = METHODS.find(x => x.id === id) || {};
    return (cache[k] = benchImg(url(f)).then(im => benchCanvas(im, W, H, m.alpha, color)).catch(() => null));
  }
  async function draw() {
    [...angBox.children].forEach(x => x.classList.toggle('on', +x.dataset.a === ang));
    grid.innerHTML = '';
    const ref = await canvasOf(REF, ang, 640, 360);
    for (const m of METHODS) {
      const c = m.noPic ? null : await canvasOf(m.id, ang, 640, 360);
      const err = R[m.id + '_error'];
      if (!c && !err && !(m.noPic && R[m.id + '_ms'])) continue;
      const d = c && ref && !m.ref ? benchDiff(ref, c) : null;
      const card = h('div', { class: 'bench-card' + (m.ref ? ' ref' : '') },
        c ? h('div', { class: 'bench-pic' }) : h('div', { class: 'bench-pic err small' }, err ? 'Échec : ' + err : 'Pas d\'aperçu pour ce format'),
        h('div', { class: 'bench-name' }, m.name),
        h('div', { class: 'small muted' }, m.note),
        h('div', { class: 'small' }, '⏱ ', h('b', null, fmtS(secs(m.id))), ' par livrée', d != null ? ' · écart avec l\'actuelle : ' : '', d != null ? h('b', { class: d < 1.5 ? 'ok' : d < 4 ? '' : 'red' }, d.toFixed(1).replace('.', ',') + ' %') : ''));
      if (c) {
        const pic = card.firstChild;
        const cc = document.createElement('canvas'); cc.width = c.width; cc.height = c.height; cc.getContext('2d').drawImage(c, 0, 0); pic.append(cc);
        pic.onclick = async () => {
          const big = await canvasOf(m.id, ang, R.w || 1920, R.h || 1080);
          if (!big) return;
          const o = h('div', { class: 'overlay bench-zoom', onclick: () => o.remove() }, h('div', { class: 'bench-zoom-in' }, big, h('div', { class: 'small muted' }, m.name + ' · ' + ang + '° · clic pour fermer')));
          document.body.append(o);
        };
      }
      grid.append(card);
    }
  }
  for (const a of ANG) angBox.append(h('button', { class: 'btn sm', 'data-a': a, onclick: () => { ang = a; draw(); } }, a + '°'));
  draw();

  // les photos turbo correspondent-elles au bon angle ? (et les photos prises sans attendre)
  (async () => {
    const res = {};
    for (const id of round2 ? ['T'] : ['B', 'S01', 'S11']) {
      let tot = 0, cnt = 0;
      for (const a of ANG) {
        const r = await canvasOf(REF, a, 320, 180), c = await canvasOf(id, a, 320, 180);
        if (r && c) { tot += benchDiff(r, c); cnt++; }
      }
      res[id] = cnt ? tot / cnt : null;
    }
    const ok = v => v != null && v < 2;
    sync.innerHTML = '';
    if (round2) return sync.append(h('b', null, 'Livrée complète : '), res.T == null ? 'pas de résultat' : ok(res.T) ? h('span', { class: 'ok' }, 'chaque vue est au bon angle ✓ (écart ' + res.T.toFixed(1).replace('.', ',') + ' %)') : h('span', { class: 'red' }, 'vues différentes de la référence (écart ' + res.T.toFixed(1).replace('.', ',') + ' %)'));
    sync.append(h('b', null, 'Photos turbo : '),
      res.B == null ? 'pas de résultat' : ok(res.B) ? h('span', { class: 'ok' }, 'identiques à la méthode actuelle ✓') : h('span', { class: 'red' }, 'différentes de la méthode actuelle (écart ' + res.B.toFixed(1) + ' %)'),
      ' · photo prise juste après le déplacement de la caméra : ', res.S01 == null ? '—' : ok(res.S01) ? h('span', { class: 'ok' }, 'bonne ✓') : h('span', { class: 'red' }, 'décalée'),
      ' · une image après : ', res.S11 == null ? '—' : ok(res.S11) ? h('span', { class: 'ok' }, 'bonne ✓') : h('span', { class: 'red' }, 'décalée'));
  })();

  benchVideoBox(vid, b, url, files);
  body.stop = () => { if (vid.stop) vid.stop(); };
}

// ---------- apercu video : les 360 vues turbo (avec reflet) encodees en video, lues image par image ----------
function benchVideoBox(box, b, url, files) {
  const meta = b.meta || {};
  const n = meta.n || 360;
  const pre = (b.result || {}).round === 2 ? 'T' : 'B';
  meta.prefix = pre;
  const have = files.has(pre + '_' + String(n - 1).padStart(3, '0') + '.jpg');
  const txt = h('div', { class: 'small grow' }, have ? 'Aperçu fluide : les 360 vues de la livrée complète (reflet compris) encodées en vidéo, comme le launcher pourrait les garder. Rotation à 30 images/s, glisse pour tourner.' : 'Pas de livrée complète pour l\'aperçu vidéo.');
  const btn = h('button', { class: 'btn pri', disabled: !have }, 'Créer l\'aperçu vidéo');
  const stage = h('div', { class: 'acr-stage', style: { display: 'none' } });
  const stats = h('div', { class: 'small muted mt' });
  box.append(h('div', { class: 'row' }, txt, btn), stage, stats);
  btn.onclick = async () => {
    btn.disabled = true;
    try { await make(); } catch (e) { stats.textContent = 'Erreur : ' + (e.message || e); console.error(e); }
    btn.disabled = false;
  };
  async function make() {
    if (box.stop) box.stop();
    const v = await benchEncode(n, meta, url, (k, msg) => { stats.textContent = msg || ('Encodage : ' + k + ' / ' + n + ' vues…'); });
    let total = 0; try { const bb = await API.get('/acrender/batch'); total = bb.total || 0; } catch (e) { /* */ }
    const mb = v.bytes / 1048576;
    const info = 'Vidéo ' + v.codec + ' ' + v.w + '×' + v.h + ' : ' + mb.toFixed(1).replace('.', ',') + ' Mo pour la livrée (environ ' + Math.round(v.jpgBytes / 1048576) + ' Mo en images JPG)' +
      (total ? ' · ≈ ' + (mb * total / 1024).toFixed(1).replace('.', ',') + ' Go pour tes ' + total + ' livrées' : '') + ' · encodée en ' + (v.ms / 1000).toFixed(1).replace('.', ',') + ' s';
    stage.style.display = '';
    stage.innerHTML = '';
    const p = benchPlayer(v, s => { stats.textContent = info + ' · lecture : ' + s; });
    stage.append(p);
    box.stop = () => p.stop();
    btn.textContent = 'Refaire l\'aperçu vidéo';
  }
}

async function benchEncode(n, meta, url, progress) {
  if (!window.VideoEncoder || !window.VideoDecoder) throw new Error('Ce navigateur ne sait pas encoder de vidéo (WebCodecs absent)');
  const W = 1600, H = 900;
  const cands = [{ codec: 'avc1.640028', avc: { format: 'avc' } }, { codec: 'avc1.4d0028', avc: { format: 'avc' } }, { codec: 'vp09.00.40.08' }, { codec: 'vp8' }];
  let cfg = null;
  for (const c of cands) {
    const t = Object.assign({ width: W, height: H, bitrate: 8000000, framerate: 30, latencyMode: 'quality' }, c);
    try { const s = await VideoEncoder.isConfigSupported(t); if (s.supported) { cfg = t; break; } } catch (e) { /* suivant */ }
  }
  if (!cfg) throw new Error('Aucun format vidéo disponible pour l\'encodage');
  const chunks = [];
  let decCfg = null, encErr = null;
  const enc = new VideoEncoder({
    output: (chunk, md) => { if (md && md.decoderConfig && !decCfg) decCfg = md.decoderConfig; const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); chunks.push({ key: chunk.type === 'key', ts: chunk.timestamp, data: d }); },
    error: e => { encErr = e; },
  });
  enc.configure(cfg);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const DT = Math.round(1e6 / 30);
  const t0 = performance.now();
  const ev = meta.mirrorEvery || 3;
  let jpgBytes = 0;
  const P = meta.prefix || 'B';
  const loadB = k => benchImg(url(P + '_' + String(k).padStart(3, '0') + '.jpg'));
  const loadM = k => benchImg(url(P + '_' + String(k).padStart(3, '0') + '_m.jpg')).catch(() => null);
  const ahead = [];
  for (let k = 0; k < Math.min(4, n); k++) ahead[k] = loadB(k);
  let mk = -1, mimg = null;
  for (let k = 0; k < n; k++) {
    if (encErr) throw encErr;
    if (k + 4 < n) ahead[k + 4] = loadB(k + 4);
    const a = await ahead[k]; ahead[k] = null;
    const kk = k - (k % ev);
    if (kk !== mk) { mk = kk; mimg = await loadM(kk); }
    benchComposeGame(a, mimg, (meta.top || [])[k], W, H, x);
    jpgBytes += 75000 + (k % ev ? 0 : 25000); // ordre de grandeur des images actuelles (1600 px + reflet)
    const fr = new VideoFrame(cv, { timestamp: k * DT, duration: DT });
    enc.encode(fr, { keyFrame: k % 12 === 0 });
    fr.close();
    while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
    if (k % 10 === 0) progress(k);
  }
  progress(n, 'Finalisation de la vidéo…');
  await enc.flush();
  enc.close();
  if (encErr) throw encErr;
  // les images doivent sortir dans l'ordre (pas d'images B) pour la lecture image par image
  for (let k = 1; k < chunks.length; k++) if (chunks[k].ts <= chunks[k - 1].ts) throw new Error('vidéo réordonnée par l\'encodeur (' + cfg.codec + ')');
  if (chunks.length !== n) throw new Error('vidéo incomplète : ' + chunks.length + ' / ' + n + ' images');
  return { codec: cfg.codec.startsWith('avc') ? 'H.264' : cfg.codec.startsWith('vp09') ? 'VP9' : 'VP8', config: decCfg || { codec: cfg.codec, codedWidth: W, codedHeight: H }, chunks, w: W, h: H, dt: DT,
    bytes: chunks.reduce((s, c) => s + c.data.byteLength, 0), ms: performance.now() - t0, jpgBytes };
}

// lecteur : decode la video au fil de la rotation (decodeur materiel), boucle sans coupure, glisser pour tourner
function benchPlayer(v, onStats) {
  const cv = h('canvas', { class: 'acr-cv' }); cv.width = v.w; cv.height = v.h;
  const ctx = cv.getContext('2d');
  const n = v.chunks.length, FR = 30, AHEAD = 8;
  const keyOf = i => { while (i > 0 && !v.chunks[i].key) i--; return i; };
  const ready = new Map(), pending = new Set();
  let dec = null, fed = -1, stopped = false;
  function reset() {
    if (dec) { try { dec.close(); } catch (e) { /* */ } }
    for (const f of ready.values()) f.close();
    ready.clear(); pending.clear(); fed = -1;
    dec = new VideoDecoder({
      output: f => { const i = Math.round(f.timestamp / v.dt) % n; pending.delete(i); if (stopped) return f.close(); if (ready.has(i)) ready.get(i).close(); ready.set(i, f); },
      error: e => { console.error('video', e); },
    });
    dec.configure(v.config);
  }
  function feed(i) { const c = v.chunks[i]; pending.add(i); dec.decode(new EncodedVideoChunk({ type: c.key ? 'key' : 'delta', timestamp: c.ts, data: c.data })); fed = i; }
  const fwd = (a, b) => ((b - a) % n + n) % n; // pas de a vers b dans le sens de rotation
  function ensure(i) {
    if (!ready.has(i) && !pending.has(i) && (fed < 0 || fwd(fed, i) > 24)) {
      reset();
      for (let k = keyOf(i); k !== i; k = (k + 1) % n) feed(k);
      feed(i);
    }
    // suite continue : rattrape si la lecture a depasse le decodage, puis garde quelques images d'avance
    for (let g = 0; g < 40 && dec.decodeQueueSize < 8; g++) {
      const behind = fwd(fed, i), lead = fwd(i, fed);
      if (!((behind > 0 && behind <= 24) || lead < AHEAD)) break;
      feed((fed + 1) % n);
    }
  }
  function prune(i) {
    for (const [k, f] of ready) if (fwd(i, k) > AHEAD + 2 && k !== i) { f.close(); ready.delete(k); }
  }
  reset();
  let pos = Math.round(n / 12), last = 0, dragX = null, manualUntil = 0, shown = -1, drawn = 0, missed = 0, t0 = 0;
  function loop(t) {
    if (stopped) return;
    if (!t0) t0 = t;
    if (last && dragX == null && Date.now() > manualUntil) pos += (t - last) / 1000 * FR;
    last = t;
    const i = ((Math.floor(pos) % n) + n) % n;
    ensure(i);
    if (i !== shown) {
      const f = ready.get(i);
      if (f) { ctx.drawImage(f, 0, 0, cv.width, cv.height); shown = i; drawn++; } else if (shown >= 0) missed++;
    }
    prune(i);
    if (t - t0 > 1000) { onStats(Math.round(drawn * 1000 / (t - t0)) + ' images/s affichées' + (missed ? ', ' + missed + ' en retard' : ', aucune en retard')); t0 = t; drawn = 0; missed = 0; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  cv.addEventListener('pointerdown', e => { dragX = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (dragX == null) return; pos -= (e.clientX - dragX) / Math.max(1, cv.clientWidth / n * 1.2); dragX = e.clientX; });
  const up = () => { dragX = null; manualUntil = Date.now() + 8000; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.stop = () => { stopped = true; try { dec.close(); } catch (e) { /* */ } for (const f of ready.values()) f.close(); ready.clear(); };
  // arret automatique quand la fenetre est fermee
  const watch = setInterval(() => { if (!cv.isConnected && drawn + shown > 0) { clearInterval(watch); cv.stop(); } }, 1000);
  return cv;
}
