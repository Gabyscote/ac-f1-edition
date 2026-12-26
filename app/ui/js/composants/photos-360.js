'use strict';
// Photos 360° prises dans Assetto Corsa : affichage et boutons pour les lancer.

// Vue 360° photographiee dans Assetto Corsa (toutes les voitures, protegees ou non) : fond noir, bandes aux couleurs
// de l'ecurie (rendues dans le jeu) et reflet sur le sol (ajoute ici, sous la ligne des roues)
function acRenderCanvas() {
  const cv = h('canvas', { class: 'acr-cv' });
  const S = { frames: [], imgs: [], mirrors: [], masks: [], mmasks: [], comp: [], meta: {}, idx: 0, base: '', shown: '' };
  // vue composee : photo normale + vrai reflet (photo prise par une camera symetrique sous le sol, retournee) la ou le sol est visible
  // decor du rendu rapide (voiture detouree) : fond noir et bandes aux couleurs de l'ecurie, comme dans le jeu
  const DECOR = {};
  function decor(W, H, color) {
    const key = W + 'x' + H + color;
    if (DECOR[key]) return DECOR[key];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    const hex = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#e10600';
    const rgb = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16));
    // bandes diagonales qui montent vers la droite (bord gauche -> bord droit, en fraction de la hauteur)
    const band = (l0, l1, r0, r1, fill) => { x.beginPath(); x.moveTo(0, l0 * H); x.lineTo(W, r0 * H); x.lineTo(W, r1 * H); x.lineTo(0, l1 * H); x.closePath(); x.fillStyle = fill; x.fill(); };
    band(0.06, 0.15, -0.30, -0.17, 'rgb(' + rgb.map(v => Math.round(v * 0.55)).join(',') + ')');
    band(0.27, 0.43, -0.08, 0.31, 'rgb(' + rgb.join(',') + ')');
    band(0.70, 0.725, 0.34, 0.365, 'rgb(235,235,235)');
    return (DECOR[key] = c);
  }
  // image + masque de transparence (JPG « _a ») -> image detouree
  function cutout(img, mask, W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, W, H);
    if (!mask) return c;
    const d = x.getImageData(0, 0, W, H);
    const t = document.createElement('canvas'); t.width = W; t.height = H;
    const tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(mask, 0, 0, W, H);
    const md = tx.getImageData(0, 0, W, H).data, p = d.data;
    for (let i = 3; i < p.length; i += 4) p[i] = md[i - 1];
    x.putImageData(d, 0, 0);
    return c;
  }
  const ok = im => im && im.complete && im.naturalWidth;
  function composeFast(k, a0) {
    const W = a0.naturalWidth, H = a0.naturalHeight;
    const am = S.masks[k];
    if (am && !ok(am)) return null;
    const a = cutout(a0, am, W, H);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.drawImage(decor(W, H, S.meta.color), 0, 0);
    const kk = k - (k % mEvery());
    const m0 = S.mirrors[kk], mm = S.mmasks[kk];
    if (ok(m0) && (!mm || ok(mm))) {
      const m = cutout(m0, mm, m0.naturalWidth, m0.naturalHeight);
      // reflet : photo de la camera symetrique sous le sol, retournee, qui s'efface en s'eloignant des roues
      const t = document.createElement('canvas'); t.width = W; t.height = H;
      const tx = t.getContext('2d');
      tx.save(); tx.translate(0, H); tx.scale(1, -1); tx.drawImage(m, 0, 0, W, H); tx.restore();
      const top = Math.max(0, Math.min(1, ((S.meta.top || [])[k] != null ? S.meta.top[k] : 0.55))) * H;
      const g = tx.createLinearGradient(0, top, 0, top + H * 0.36);
      g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      tx.globalCompositeOperation = 'destination-in'; tx.fillStyle = g; tx.fillRect(0, 0, W, H);
      tx.globalCompositeOperation = 'destination-out'; tx.fillStyle = '#000'; tx.fillRect(0, 0, W, Math.max(0, top - 2));
      x.drawImage(t, 0, 0);
    }
    x.drawImage(a, 0, 0);
    return c;
  }
  // photo detouree : le fond (liste de formes envoyee par le launcher) garde sa place la ou il est visible, puis la voiture et son reflet s'ajoutent
  function composeDetour(k, a) {
    const m = S.masks[k];
    if (!ok(a) || !ok(m)) return null;
    const cle = S.base + '|' + S.meta.decor.cle, deja = COMPC.get(cle);
    if (deja) return deja;
    const W = a.naturalWidth, H = a.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    for (const f of S.meta.decor.formes) {
      const g = x.createLinearGradient(f.g[0] * W, f.g[1] * H, f.g[2] * W, f.g[3] * H); g.addColorStop(0, f.a); g.addColorStop(1, f.b);
      x.fillStyle = g; x.beginPath(); f.p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0] * W, q[1] * H)); x.closePath(); x.fill();
    }
    x.globalCompositeOperation = 'multiply'; x.drawImage(m, 0, 0, W, H);
    x.globalCompositeOperation = 'lighter'; x.drawImage(a, 0, 0);
    COMPC.set(cle, c); if (COMPC.size > 20) COMPC.delete(COMPC.keys().next().value);
    return c;
  }
  // reflet photographie une vue sur N (le plus proche est reutilise)
  function mEvery() { return S.meta.mirrorEvery || (S.frames.length >= 90 ? 2 : 1); }
  function compose(k) {
    if (S.comp[k]) return S.comp[k];
    const a = S.imgs[k];
    if (!a || !a.complete || !a.naturalWidth) return null;
    if (S.meta.decor) return (S.comp[k] = composeDetour(k, a));
    if (S.meta.fast) { const c = composeFast(k, a); if (!c) return null; S.comp[k] = c; trim(k); return c; }
    const cached = S.frames.length === 1 && COMPC.get(S.base);
    if (cached) { S.comp[k] = cached; return cached; }
    const m = S.mirrors[k - (k % mEvery())] || S.mirrors[k];
    if (!m) return a; // ancien rendu sans reflet
    if (!m.complete || !m.naturalWidth) return a;
    const W = a.naturalWidth, H = a.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(a, 0, 0);
    const N = x.getImageData(0, 0, W, H);
    const t = document.createElement('canvas'); t.width = W; t.height = H;
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.translate(0, H); tx.scale(1, -1); tx.drawImage(m, 0, 0, W, H);
    const M = tx.getImageData(0, 0, W, H).data, D = N.data;
    const top = Math.max(0, Math.min(1, ((S.meta.top || [])[k] != null ? S.meta.top[k] : 0.55))) * H;
    const span = H * 0.38;
    for (let y = Math.floor(top); y < H; y++) {
      const fade = 0.45 * Math.max(0, 1 - (y - top) / span);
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
    S.comp[k] = c;
    if (S.frames.length === 1 && (!S.mirrors[0] || S.mirrors[0].complete)) { COMPC.set(S.base, c); if (COMPC.size > 20) COMPC.delete(COMPC.keys().next().value); }
    trim(k);
    return c;
  }
  // on garde peu d'images composees en memoire (120 vues par livree)
  function trim(k) {
    const keep = 16, ks = Object.keys(S.comp).filter(j => S.comp[j]);
    if (ks.length > keep) for (const j of ks) if (Math.abs(+j - k) > keep / 2 && Math.abs(+j - k) < S.frames.length - keep / 2) S.comp[j] = null;
  }
  // rotation continue : transition tres courte entre deux vues voisines (3° d'ecart)
  function draw() {
    const n = S.frames.length; if (!n) return;
    const fl = Math.floor(S.idx), f = S.idx - fl;
    const k = ((fl % n) + n) % n, k2 = (k + 1) % n;
    const key = String(k);
    if (key === S.shown && cv.width > 1) return;
    if (S.video) { if (S.video.show(k)) S.shown = key; return; }
    const src = compose(k);
    if (!src) { const a = S.imgs[k]; if (a) a.onload = () => { S.shown = ''; draw(); }; return; }
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d');
    c.globalAlpha = 1; c.drawImage(src, 0, 0);
    S.shown = key;
  }
  // tourne tout seul lentement (un tour en 24 s) ; a la main (souris, palettes du volant, Q/E), reprise apres 8 s
  let last = 0, seen = false, manualUntil = 0;
  function loop(t) {
    if (cv.isConnected) seen = true; else if (seen) { if (S.video) { S.video.stop(); S.video = null; S.base = ''; } return; }
    const n = S.frames.length;
    if (last && n && cv.isConnected && dragX == null && Date.now() > manualUntil) { S.idx += (t - last) / 1000 * n / 12; draw(); }
    else if (S.video && cv.isConnected) draw(); // image pas encore decodee : on reessaie
    last = t; requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  cv.rotate = d => { const n = S.frames.length; if (!n) return; manualUntil = Date.now() + 8000; S.idx = Math.round(S.idx + d * n / 16); draw(); };
  cv.load = (base, frames, meta, v) => {
    const key = base + '|' + (v || 0) + '|' + frames.length + '|' + !!(meta && meta.video) + '|' + ((meta && meta.decor && meta.decor.cle) || '');
    if (key === S.base) return draw();
    if (S.video) { S.video.stop(); S.video = null; }
    S.cur = base;
    if (meta && meta.video && window.VideoDecoder) {
      // rotation gardee en video : lue image par image
      S.base = key; S.meta = meta; S.shown = ''; S.imgs = []; S.mirrors = []; S.masks = []; S.mmasks = [];
      fetch(base + 'rot.f1v?v=' + (v || 0)).then(r => r.arrayBuffer()).then(buf => {
        if (S.base !== key) return;
        const vid = f1vParse(buf);
        S.frames = new Array(vid.chunks.length).fill('');
        S.idx = Math.round(S.frames.length / 8);
        S.video = f1vDriver(cv, vid);
        draw();
      }).catch(e => console.error('vidéo 360', e));
      return;
    }
    S.base = key; S.frames = frames; S.meta = meta || {}; S.comp = []; S.shown = '';
    S.idx = Math.round(frames.length / 8); // depart : trois-quarts avant
    const q = '?v=' + (v || 0);
    S.imgs = frames.map(f => { const im = new Image(); im.src = base + f + q; return im; });
    // rendu rapide : masques de transparence a cote de chaque image (et de chaque reflet)
    const redraw = () => { S.shown = ''; draw(); };
    const maskOf = f => { const im = new Image(); im.onload = () => { S.comp = []; redraw(); }; im.src = base + f.replace(/\.jpg$/, '_a.jpg') + q; return im; };
    const jpgFast = (S.meta.fast || S.meta.decor) && /\.jpg$/.test(frames[0] || '');
    S.masks = frames.map(f => jpgFast ? maskOf(f) : null);
    S.mmasks = frames.map((f, k) => jpgFast && S.meta.mirror && !(k % mEvery()) ? maskOf(f.replace(/\.jpg$/, '_m.jpg')) : null);
    S.mirrors = frames.map((f, k) => {
      if (!S.meta.mirror || k % mEvery()) return null;
      const im = new Image(); im.onload = () => { S.comp[k] = null; S.comp[k + 1] = null; S.shown = ''; draw(); };
      im.src = base + f.replace(/\.(jpg|png)$/, '_m.$1') + q; return im;
    });
    draw();
  };
  // la video de cette livree vient d'etre faite (images retirees) : on recharge
  window.addEventListener('acr-video', e => {
    if (!cv.isConnected || !S.cur || e.detail.base !== S.cur) return;
    const m = S.cur.match(/\/img\/acrender\/([^/]+)\/([^/]+)\/$/);
    if (m) API.get('/acrender/status?car=' + m[1] + '&skin=' + m[2]).then(s => cv.load(S.cur, s.frames || [], Object.assign({}, s.meta || {}, { video: s.video, decor: s.decor }), s.v)).catch(() => {});
  });
  var dragX = null;
  cv.addEventListener('pointerdown', e => { dragX = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (dragX == null || !S.frames.length) return; const px = Math.max(2, cv.clientWidth / S.frames.length / 1.2); S.idx -= (e.clientX - dragX) / px; dragX = e.clientX; draw(); });
  const up = () => { dragX = null; manualUntil = Date.now() + 8000; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return cv;
}

// bouton « Rendre cette saison en 360° » : rend seulement les livrees de la saison affichee (environ 1 min par livree)
function acrSeasonButton(getPackId, onProgress, what) {
  what = what || 'la saison';
  const btn = h('button', { class: 'btn sm pri' }, '360° …');
  let timer = null, lastDone = -1, lastPack = null;
  async function tick() {
    if (lastDone >= 0 && !document.body.contains(btn)) return;
    clearTimeout(timer);
    const pid = getPackId();
    try {
      const b = await API.get('/acrender/batch?packId=' + encodeURIComponent(pid));
      if (pid !== lastPack) { lastPack = pid; lastDone = -1; }
      const left = b.total - b.done;
      const mine = b.active && b.scope === pid;
      btn.disabled = false;
      if (mine) { btn.textContent = '● Photos de ' + what + ' : ' + b.done + ' / ' + b.total + ' — arrêter'; btn.onclick = () => safe(async () => { await API.post('/acrender/batch', { action: 'stop' }); tick(); }); }
      else if (!left) { btn.textContent = 'Photos : ' + what.replace(/^la /, '') + ' prête'; btn.disabled = true; }
      else if (b.active) { btn.textContent = 'Un autre rendu est en cours'; btn.disabled = true; }
      else {
        btn.textContent = 'Photographier ' + what + ' (' + left + ' livrée' + (left > 1 ? 's' : '') + ', ~' + Math.max(1, b.estimateMin) + ' min)';
        btn.onclick = () => safe(async () => { await API.post('/acrender/batch', { action: 'start', packId: pid }); toast('Photos lancées : Assetto Corsa va s\'ouvrir et se fermer tout seul, ne joue pas pendant ce temps.', true); tick(); });
      }
      if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
      timer = setTimeout(tick, b.active ? 4000 : 20000);
    } catch (e) { timer = setTimeout(tick, 20000); }
  }
  btn.refresh = () => { lastDone = -1; tick(); };
  setTimeout(tick, 50);
  return btn;
}

// bouton compact « 360° : x / y » (ouvre le detail du rendu de toutes les livrees)
function acrBatchButton(onProgress) {
  const btn = h('button', { class: 'btn sm' }, '360° …');
  let timer = null, lastDone = -1;
  async function tick() {
    if (lastDone >= 0 && !document.body.contains(btn)) return;
    try {
      const b = await API.get('/acrender/batch');
      btn.textContent = 'Photos : ' + b.done + ' / ' + b.total + (b.active ? ' ●' : '');
      btn.title = b.active ? 'Rendu en cours' : 'Vues 360° rendues par Assetto Corsa';
      if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
      timer = setTimeout(tick, b.active ? 5000 : 30000);
    } catch (e) { timer = setTimeout(tick, 30000); }
  }
  btn.onclick = () => {
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) { ov.remove(); clearTimeout(timer); tick(); } } });
    ov.append(h('div', { class: 'modal', style: { width: 'min(760px, 94vw)' } }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Photos de toutes les livrées'),
      h('button', { class: 'btn ghost', onclick: () => { ov.remove(); clearTimeout(timer); tick(); } }, 'Fermer ✕')), acrBatchPanel(onProgress)));
    document.body.append(ov);
  };
  setTimeout(tick, 50);
  return btn;
}

// Rendu de toutes les livrees (une seance d'AC par voiture, enchainees automatiquement)
function acrBatchPanel(onProgress) {
  const txt = h('div', { class: 'grow small' }, 'Vues 360° rendues par Assetto Corsa…');
  const btn = h('button', { class: 'btn sm' }, '…');
  const box = h('div', { class: 'panel mt row acr-batch' }, txt, btn);
  let timer = null, lastDone = -1;
  async function refresh(post) {
    if (!document.body.contains(box) && post == null && lastDone >= 0) return;
    let b;
    try { b = post ? await API.post('/acrender/batch', { action: post }) : await API.get('/acrender/batch'); } catch (e) { txt.textContent = 'Erreur : ' + e.message; return; }
    const left = b.total - b.done;
    const h0 = Math.floor(b.estimateMin / 60), m0 = b.estimateMin % 60;
    txt.textContent = 'Photos prises dans Assetto Corsa : ' + b.done + ' / ' + b.total + ' livrées prêtes' +
      (b.active ? ' · rendu en cours' + (b.current ? ' (' + (b.current.cars && b.current.cars.length > 1 ? b.current.cars.length + ' voitures à la fois' : b.current.car) + ')' : '') + ' · reste environ ' + (h0 ? h0 + ' h ' : '') + m0 + ' min. Ne joue pas pendant ce temps : AC s\'ouvre et se ferme tout seul.' : left ? ' · il en reste ' + left + ' (environ ' + (h0 ? h0 + ' h ' : '') + m0 + ' min)' : ' · tout est prêt') +
      (b.error ? ' · ' + b.error : '');
    btn.textContent = b.active ? 'Arrêter après cette séance' : left ? 'Photographier toutes les livrées' : 'Tout est prêt';
    btn.disabled = !b.active && !left;
    btn.onclick = () => refresh(b.active ? 'stop' : 'start');
    if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
    clearTimeout(timer);
    if (document.body.contains(box) || lastDone < 0) timer = setTimeout(() => refresh(), b.active ? 5000 : 20000);
  }
  setTimeout(() => refresh(), 50);
  return box;
}

async function acRenderView(car, skin, title, color, onDone) {
  const q = '?car=' + encodeURIComponent(car) + '&skin=' + encodeURIComponent(skin);
  const base = '/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/';
  const cv = acRenderCanvas();
  const info = h('div', { class: 'muted small' });
  const stage = h('div', { class: 'acr-stage' }, cv);
  let timer = null, alive = true, wasRunning = false;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } });
  function close() { alive = false; clearTimeout(timer); ov.remove(); }
  const btn = h('button', { class: 'btn pri', onclick: () => go() }, 'Prendre la photo');
  async function go() {
    btn.disabled = true;
    try { await API.post('/acrender', { car, skin, color }); poll(); } catch (e) { btn.disabled = false; info.textContent = 'Erreur : ' + e.message; }
  }
  async function poll() {
    if (!alive) return;
    let s;
    try { s = await API.get('/acrender/status' + q); } catch (e) { s = null; }
    if (s) {
      const ready = s.state === 'done' || s.state === 'idle' || s.state === 'error';
      if (ready && ((s.frames || []).length || s.video)) cv.load(base, s.frames || [], Object.assign({}, s.meta || {}, { video: s.video, decor: s.decor }), s.v);
      if (s.state === 'loading') info.textContent = 'Lancement d\'Assetto Corsa… ne touche à rien, le jeu se fermera tout seul à la fin.';
      else if (s.state === 'running') info.textContent = 'Rendu en cours dans le jeu : ' + (s.done || 0) + ' / ' + (s.total || 36) + ' vues. Ne touche à rien, le jeu se fermera tout seul.';
      else if (s.state === 'finishing') info.textContent = 'Photos prises, préparation des images…';
      else if (s.state === 'error') { info.textContent = 'Le rendu s\'est arrêté : ' + s.error; btn.disabled = false; }
      else if ((s.frames || []).length || s.video) { info.textContent = (s.video ? '360 vues (vidéo)' : (s.frames.length === 1 ? 'Photo prête' : s.frames.length + ' vues')) + (s.meta && s.meta.ms ? ' · photos prises en ' + (s.meta.ms / 1000).toFixed(1) + ' s' + (s.meta.fast ? ' (rendu rapide)' : '') : '') + ''; btn.disabled = false; btn.textContent = 'Refaire la photo'; if (wasRunning) { wasRunning = false; await refreshAcr(); if (onDone) onDone(); } }
      else info.textContent = 'Pas encore de rendu pour cette livrée.';
      if (s.state === 'running' || s.state === 'loading' || s.state === 'finishing') { wasRunning = true; timer = setTimeout(poll, 1500); }
    }
  }
  ov.append(h('div', { class: 'modal acr-modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title || car), h('button', { class: 'btn ghost', onclick: close }, 'Fermer ✕')),
    stage, h('div', { class: 'row mt' }, h('div', { class: 'grow' }, info),
      h('button', { class: 'btn ghost', title: 'Compare plusieurs façons de photographier la voiture (aspect, temps, vidéo)', onclick: () => benchView(car, skin, color, title) }, '🧪 Banc d\'essai'), btn)));
  document.body.append(ov);
  poll();
}
