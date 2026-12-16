// Fonds animes des categories : une scene de course dessinee en direct (pas d'image ni de video a telecharger),
// facon photo de nuit en pose longue : trainees de phares qui filent dans un virage, lumieres floues au loin, brume.
// Chaque categorie a son ambiance : etincelles (F1), soleil couchant (F2), stands au crepuscule (F3), matin gris (F4),
// ovale (IndyCar), pluie de nuit (Super Formula), ville neon (Formula E), pellicule ancienne (classiques),
// nuit du Mans (endurance), aube dans la foret (GT).
// window.CatBg.mount(el, catId, color) -> { stop() }. Ne dessine rien quand la fenetre est cachee.
(function () {
  const THEMES = {
    f1:        { sky: ['#06070b', '#1a0709'], glow: '#ff1a0a', kerb: ['#e10600', '#ffffff'], trails: ['#ff2a1a', '#ff2a1a', '#ffffff', '#ff7a4a'], fx: 'sparks', speed: 1.25, bend: 1 },
    f2:        { sky: ['#120a10', '#4a2014'], glow: '#ff8a2a', kerb: ['#0090d0', '#ffffff'], trails: ['#ffd29a', '#ffb35a', '#5cc8ff', '#ffffff'], fx: 'sun', speed: 1.0, bend: -0.8 },
    f3:        { sky: ['#0a0814', '#24143a'], glow: '#8a6cff', kerb: ['#7a5cff', '#ffffff'], trails: ['#a48bff', '#ffffff', '#ff9a3d'], fx: 'dust', speed: 0.85, bend: 0.7 },
    f4:        { sky: ['#0d1015', '#262c38'], glow: '#ff7a00', kerb: ['#ff7a00', '#ffffff'], trails: ['#ffb066', '#ffffff', '#ff7a00'], fx: 'mist', speed: 0.95, bend: -1 },
    indy:      { sky: ['#110c06', '#40290c'], glow: '#e0b03a', kerb: ['#d4af37', '#ffffff'], trails: ['#ffe08a', '#d4af37', '#ffffff'], fx: 'oval', speed: 1.6, bend: 1.4 },
    sf:        { sky: ['#05060c', '#190816'], glow: '#ff2d55', kerb: ['#ff2d55', '#ffffff'], trails: ['#ff5c7c', '#7fd6ff', '#ffffff'], fx: 'rain', speed: 1.1, bend: -0.9 },
    fe:        { sky: ['#020708', '#041a17'], glow: '#00d494', kerb: ['#00c389', '#ffffff'], trails: ['#00ffb0', '#3fd2ff', '#ffffff'], fx: 'city', speed: 1.0, bend: 1.1 },
    classic:   { sky: ['#120e09', '#33261a'], glow: '#d2b070', kerb: ['#b33a2a', '#e8dcc0'], trails: ['#f0d9a0', '#e0b070', '#ffffff'], fx: 'grain', speed: 0.75, bend: -0.6 },
    endurance: { sky: ['#03050b', '#08142a'], glow: '#2a8cff', kerb: ['#0a7cff', '#ffffff'], trails: ['#ffffff', '#ff2a1a', '#ff2a1a', '#9cc8ff'], fx: 'night', speed: 1.0, bend: 0.9 },
    gt:        { sky: ['#0c0d0a', '#33240f'], glow: '#ffa21a', kerb: ['#f39200', '#ffffff'], trails: ['#ffc266', '#ffffff', '#f39200'], fx: 'rays', speed: 0.95, bend: -1.1 },
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }


  function mount(el, id, color) {
    const T = THEMES[id] || Object.assign({}, THEMES.f1, { glow: color || THEMES.f1.glow });
    const cv = document.createElement('canvas'); cv.className = 'catbg-cv';
    el.append(cv, Object.assign(document.createElement('div'), { className: 'catbg-vg' }));
    const x = cv.getContext('2d');
    const bgc = document.createElement('canvas'); const bx = bgc.getContext('2d'); // decor fixe, dessine une fois par taille
    let W = 0, H = 0, HZ = 0, dpr = 1, raf = 0, last = 0, t = 0, stopped = false;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let trails = [], parts = [], bokeh = [], slow = false, cost = 0;
    const sprites = {};

    // piste : z = 0 a l'horizon, 1 au pied de l'ecran ; le virage part vers la droite (le texte du menu est a gauche)
    function proj(z, lane) {
      const zz = Math.pow(z, 1.7);
      const y = HZ + (H * 1.08 - HZ) * zz;
      const half = W * 0.85 * zz + 3;
      const sway = Math.sin(t * 0.00009) * 0.04;
      const cx = W * (0.64 + sway) + T.bend * W * 0.16 * Math.pow(1 - z, 2.2) - W * 0.12 * zz;
      return { x: cx + lane * half, y };
    }
    function decor() {
      bgc.width = cv.width; bgc.height = cv.height; bx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = bx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, T.sky[0]); g.addColorStop(HZ / H, T.sky[1]); g.addColorStop(Math.min(1, HZ / H + 0.12), '#07080b'); g.addColorStop(1, '#030304');
      bx.fillStyle = g; bx.fillRect(0, 0, W, H);
      const vx = W * 0.66;
      const sun = T.fx === 'sun' || T.fx === 'rays';
      const rg = bx.createRadialGradient(vx, HZ, 0, vx, HZ, W * 0.55);
      rg.addColorStop(0, rgba(T.glow, sun ? 0.6 : 0.34)); rg.addColorStop(0.3, rgba(T.glow, 0.1)); rg.addColorStop(1, 'rgba(0,0,0,0)');
      bx.fillStyle = rg; bx.fillRect(0, 0, W, H);
      if (T.fx === 'night' || T.fx === 'sparks' || T.fx === 'city') for (let i = 0; i < 120; i++) { bx.fillStyle = 'rgba(255,255,255,' + rnd(0.05, 0.35) + ')'; const r = rnd(0.4, 1.1); bx.fillRect(rnd(0, W), rnd(0, HZ * 0.85), r, r); }
      if (sun) { bx.save(); bx.shadowColor = '#ffcf8a'; bx.shadowBlur = 60; bx.fillStyle = 'rgba(255,214,150,.85)'; bx.beginPath(); bx.arc(vx + W * 0.05, HZ + 4, Math.min(W, H) * 0.045, Math.PI, 0); bx.fill(); bx.restore(); }
      // silhouettes floues a l'horizon (arbres, tribunes, immeubles) : dessinees a part puis floutees d'un coup
      // (a mi-resolution : le flou coute quatre fois moins cher et la difference ne se voit pas)
      const tmp = document.createElement('canvas'); tmp.width = Math.ceil(cv.width / 2); tmp.height = Math.ceil(cv.height / 2);
      const sx = tmp.getContext('2d'); sx.setTransform(dpr / 2, 0, 0, dpr / 2, 0, 0);
      if (T.fx === 'city' || T.fx === 'rain') {
        let cx = 0; while (cx < W) { const w = rnd(20, 70), hh = rnd(30, T.fx === 'city' ? 200 : 110); sx.fillStyle = 'rgba(3,6,8,.96)'; sx.fillRect(cx, HZ - hh, w, hh + 3);
          for (let wy = HZ - hh + 8; wy < HZ - 6; wy += 10) for (let wx = cx + 5; wx < cx + w - 5; wx += 9) if (Math.random() < 0.28) { sx.fillStyle = rgba(pick(T.trails), rnd(0.25, 0.6)); sx.fillRect(wx, wy, 3, 4); }
          cx += w + rnd(2, 10); }
      } else if (T.fx === 'oval' || T.fx === 'dust') {
        sx.fillStyle = 'rgba(4,4,6,.9)'; sx.beginPath(); sx.moveTo(0, HZ - H * 0.06); sx.quadraticCurveTo(W * 0.5, HZ - H * 0.12, W, HZ - H * 0.05); sx.lineTo(W, HZ + 2); sx.lineTo(0, HZ + 2); sx.fill();
        for (let i = 0; i < 90; i++) { sx.fillStyle = rgba(T.glow, rnd(0.2, 0.6)); sx.fillRect(rnd(0, W), HZ - rnd(H * 0.02, H * 0.09), 2, 2); }
      } else if (T.fx === 'rays' || T.fx === 'mist' || T.fx === 'grain' || T.fx === 'sun') {
        // lisiere de foret : des houppiers ronds qui se chevauchent
        sx.fillStyle = 'rgba(4,5,4,.94)'; sx.fillRect(0, HZ - H * 0.03, W, H * 0.03 + 2);
        for (let i = 0; i < 260; i++) { const tx = rnd(-20, W + 20), r = rnd(H * 0.012, H * 0.04), ty = HZ - H * 0.02 - rnd(0, H * 0.08); sx.beginPath(); sx.ellipse(tx, ty, r * 0.8, r * 1.3, 0, 0, Math.PI * 2); sx.fill(); }
      } else if (T.fx === 'night') {
        sx.fillStyle = 'rgba(3,4,8,.92)'; sx.fillRect(0, HZ - H * 0.03, W, H * 0.03 + 2);
        const cx = W * 0.85, cy = HZ - H * 0.12, r = H * 0.1;
        sx.strokeStyle = 'rgba(255,255,255,.12)'; sx.lineWidth = 1.2; sx.beginPath(); sx.arc(cx, cy, r, 0, Math.PI * 2); sx.stroke();
        for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; sx.fillStyle = i % 2 ? 'rgba(255,80,60,.7)' : 'rgba(140,190,255,.7)'; sx.fillRect(cx + Math.cos(a) * r - 2, cy + Math.sin(a) * r - 2, 4, 4); sx.strokeStyle = 'rgba(255,255,255,.05)'; sx.beginPath(); sx.moveTo(cx, cy); sx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); sx.stroke(); }
      } else {
        sx.fillStyle = 'rgba(4,4,6,.9)'; sx.fillRect(0, HZ - H * 0.025, W, H * 0.025 + 2);
        for (let i = 0; i < 40; i++) { sx.fillStyle = rgba(T.glow, rnd(0.15, 0.5)); sx.fillRect(rnd(0, W), HZ - rnd(2, H * 0.03), 2, 2); }
      }
      bx.save(); bx.setTransform(1, 0, 0, 1, 0, 0); bx.filter = 'blur(' + Math.max(1, Math.round(1.25 * dpr)) + 'px)'; bx.drawImage(tmp, 0, 0, cv.width, cv.height);
      bx.restore();
      // brume a l'horizon
      const fg = bx.createLinearGradient(0, HZ - H * 0.12, 0, HZ + H * 0.14);
      fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, rgba(T.glow, T.fx === 'mist' ? 0.22 : 0.12)); fg.addColorStop(1, 'rgba(0,0,0,0)');
      bx.fillStyle = fg; bx.fillRect(0, HZ - H * 0.12, W, H * 0.26);
    }
    function resize() {
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      W = el.clientWidth || window.innerWidth; H = el.clientHeight || window.innerHeight; HZ = H * 0.5;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      decor();
      bokeh = Array.from({ length: 34 }, () => ({ x: rnd(W * 0.3, W * 1.05), y: HZ + rnd(-H * 0.18, H * 0.06), r: rnd(3, 26), c: pick(T.trails.concat([T.glow])), a: rnd(0.04, 0.16), v: rnd(-0.004, 0.004), p: Math.random() * 6 }));
      trails = []; for (let i = 0; i < 22; i++) trails.push(newTrail(true));
    }
    // trainee : un phare (ou feu arriere) en pose longue, qui file vers le spectateur le long du virage
    function newTrail(spread) {
      return { z: spread ? rnd(0.02, 0.95) : rnd(0, 0.08), lane: rnd(-0.8, 0.8), c: pick(T.trails), w: rnd(0.8, 2.2), sp: rnd(0.5, 1) * T.speed, len: rnd(0.12, 0.38) };
    }
    function road() {
      // bords de piste : deux lignes fines qui s'eclairent pres du spectateur, vibreurs seulement au premier plan
      x.lineCap = 'round';
      for (const side of [-1, 1]) {
        x.beginPath();
        for (let i = 0; i <= 40; i++) { const p = proj(i / 40, side); i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }
        const g = x.createLinearGradient(0, HZ, 0, H); g.addColorStop(0, rgba(T.kerb[0], 0)); g.addColorStop(1, rgba(T.kerb[0], 0.55));
        x.strokeStyle = g; x.lineWidth = 1.4; x.stroke();
      }
      const off = (t * 0.0011 * T.speed) % 1;
      for (const side of [-1, 1]) for (let k = 0; k < 16; k++) {
        const z0 = 0.35 + 0.65 * (k + off) / 16, z1 = 0.35 + 0.65 * (k + off + 0.5) / 16;
        if (z1 > 1.02) continue;
        const a = proj(z0, side), b = proj(z1, side), a2 = proj(z0, side * 1.05), b2 = proj(z1, side * 1.05);
        x.fillStyle = rgba(T.kerb[k % 2], 0.22 * (z0 - 0.35) / 0.65);
        x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.lineTo(b2.x, b2.y); x.lineTo(a2.x, a2.y); x.fill();
      }
      // reflet sur l'asphalte
      const rg = x.createLinearGradient(0, HZ, 0, H);
      rg.addColorStop(0, rgba(T.glow, T.fx === 'rain' ? 0.2 : 0.08)); rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.globalCompositeOperation = 'lighter'; x.fillStyle = rg; x.fillRect(0, HZ, W, H - HZ); x.globalCompositeOperation = 'source-over';
    }
    // disque flou pre-dessine par couleur (au lieu d'un degrade recalcule a chaque image)
    function bokehSprite(col) {
      if (sprites[col]) return sprites[col];
      const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d');
      const g = k.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, rgba(col, 1)); g.addColorStop(0.75, rgba(col, 0.8)); g.addColorStop(1, rgba(col, 0));
      k.fillStyle = g; k.fillRect(0, 0, 64, 64); return (sprites[col] = c);
    }
    function drawBokeh(dt) {
      x.globalCompositeOperation = 'lighter';
      for (const b of bokeh) {
        b.x += b.v * dt; if (b.x < W * 0.2) b.x = W * 1.05; if (b.x > W * 1.08) b.x = W * 0.25;
        const a = b.a * (0.7 + 0.3 * Math.sin(t * 0.0008 + b.p));
        x.globalAlpha = Math.max(0, a); x.drawImage(bokehSprite(b.c), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    }
    function moveTrails(dt) {
      for (const tr of trails) tr.z += dt * 0.00016 * tr.sp * (0.35 + tr.z * 1.8);
      trails = trails.map(tr => tr.z - tr.len > 1.1 ? newTrail(false) : tr);
    }
    function drawTrails() {
      x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
      for (const tr of trails) {
        const z1 = Math.min(1.1, tr.z), z0 = Math.max(0, z1 - tr.len * (0.4 + z1));
        if (z1 <= z0) continue;
        // halo puis coeur de la trainee, en plusieurs segments pour suivre la courbe
        for (const [wm, am] of [[5, 0.10], [1, 0.9]]) {
          let prev = proj(z0, tr.lane);
          for (let i = 1; i <= 10; i++) {
            const z = z0 + (z1 - z0) * i / 10, p = proj(z, tr.lane), f = i / 10;
            x.strokeStyle = rgba(tr.c, am * f * Math.min(1, z * 4));
            x.lineWidth = tr.w * wm * (0.3 + z * 3.2);
            x.beginPath(); x.moveTo(prev.x, prev.y); x.lineTo(p.x, p.y); x.stroke();
            prev = p;
          }
        }
      }
      x.globalCompositeOperation = 'source-over';
    }
    function drawParts(dt) {
      if (T.fx === 'sparks') {
        if (Math.random() < 0.35) { const p = proj(rnd(0.6, 0.95), rnd(-0.25, 0.35)); for (let i = 0; i < 6; i++) parts.push({ x: p.x, y: p.y, vx: rnd(-1.1, 0.3), vy: rnd(-0.45, 0.05), l: 1 }); }
        x.globalCompositeOperation = 'lighter';
        for (const p of parts) { const ox = p.x, oy = p.y; p.x += p.vx * dt * 0.7; p.y += p.vy * dt * 0.7; p.vy += 0.0018 * dt; p.l -= dt * 0.0019;
          x.strokeStyle = 'rgba(255,' + Math.round(140 + 90 * p.l) + ',70,' + Math.max(0, p.l) + ')'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(ox, oy); x.lineTo(p.x, p.y); x.stroke(); }
        x.globalCompositeOperation = 'source-over';
        parts = parts.filter(p => p.l > 0).slice(-300);
      } else if (T.fx === 'rain') {
        while (parts.length < 220) parts.push({ x: rnd(0, W), y: rnd(-H, H), v: rnd(0.9, 1.7), l: rnd(10, 22) });
        x.strokeStyle = 'rgba(200,215,255,.14)'; x.lineWidth = 1; x.beginPath();
        for (const p of parts) { p.y += p.v * dt; p.x -= p.v * dt * 0.16; if (p.y > H) { p.y = -20; p.x = rnd(0, W * 1.2); } x.moveTo(p.x, p.y); x.lineTo(p.x + p.l * 0.16, p.y - p.l); }
        x.stroke();
      } else if (T.fx === 'grain') {
        for (let i = 0; i < 140; i++) { x.fillStyle = 'rgba(255,240,210,' + rnd(0.02, 0.07) + ')'; x.fillRect(rnd(0, W), rnd(0, H), rnd(1, 2), rnd(1, 2)); }
        if (Math.random() < 0.06) { x.fillStyle = 'rgba(255,240,210,.05)'; x.fillRect(rnd(0, W), 0, 1, H); }
      } else if (T.fx === 'rays') {
        x.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) { const a = 1.9 + i * 0.12 + Math.sin(t * 0.00015 + i) * 0.015, ox = W * 0.72, oy = HZ - H * 0.05;
          x.fillStyle = 'rgba(255,200,130,.022)'; x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + Math.cos(a) * W * 1.4, oy + Math.sin(a) * W * 1.4); x.lineTo(ox + Math.cos(a + 0.05) * W * 1.4, oy + Math.sin(a + 0.05) * W * 1.4); x.fill(); }
        x.globalCompositeOperation = 'source-over';
      } else if (T.fx === 'mist') {
        for (let i = 0; i < 4; i++) { const mx = ((t * 0.006 * (i + 1) + i * 500) % (W + 800)) - 400, my = HZ + H * (0.02 + i * 0.05);
          const g = x.createRadialGradient(mx, my, 0, mx, my, 380); g.addColorStop(0, 'rgba(170,180,200,.07)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(mx - 380, my - 380, 760, 760); }
      } else if (T.fx === 'dust' || T.fx === 'night') {
        while (parts.length < 60) parts.push({ x: rnd(0, W), y: rnd(0, H), v: rnd(0.004, 0.016), p: Math.random() * 6 });
        for (const p of parts) { p.y -= p.v * dt; p.x += Math.sin(t * 0.0006 + p.p) * 0.12; if (p.y < 0) p.y = H; x.fillStyle = rgba(T.glow, 0.22); x.fillRect(p.x, p.y, 1.6, 1.6); }
      }
    }
    // (le vignettage est en CSS, au-dessus du canvas : rien a recalculer a chaque image)
    function paint(dt) { x.drawImage(bgc, 0, 0, W, H); drawBokeh(dt); road(); moveTrails(dt); drawTrails(); drawParts(dt); }
    function frame(now) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) { last = now; return; }
      const dt = Math.min(50, now - (last || now));
      if (slow && dt < 30 && t > 0) return; // PC lent : 30 images/s
      last = now; t += dt;
      const t0 = performance.now();
      paint(dt);
      // moyenne glissante du temps de dessin : au-dela de 9 ms on passe a 30 images/s pour ne pas gener le menu
      cost = cost * 0.95 + (performance.now() - t0) * 0.05;
      if (!slow && t > 2000 && cost > 9) slow = true;
    }
    let rt = null, ro = null, done;
    const ready = new Promise(r => { done = r; });
    // premiere image un cran plus tard : l'ecran qui s'affiche (et son animation) passe d'abord
    setTimeout(() => {
      if (stopped) return;
      resize();
      ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(resize, 120); }); ro.observe(el);
      t = reduce ? 3000 : 0; paint(16);
      if (!reduce) raf = requestAnimationFrame(frame);
      done();
    }, 60);
    return { ready, stop() { stopped = true; cancelAnimationFrame(raf); clearTimeout(rt); if (ro) ro.disconnect(); cv.remove(); } };
  }
  window.CatBg = { mount, THEMES };
})();
