// AC F1 Edition — sons d'interface, musique du menu (synthetisee, aucune piste externe) et navigation au volant / manette
'use strict';

// ===================================================================== AUDIO
const FX = (() => {
  let ctx = null, master = null, musicBus = null, sfxBus = null, comp = null;
  let musicVol = 0.35, sfxVol = 0.6, musicWanted = true, musicOn = false, focused = true, raceMode = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 8; comp.knee.value = 6;
    master = ctx.createGain(); master.gain.value = 1;
    musicBus = ctx.createGain(); musicBus.gain.value = 0;
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol;
    musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    // echo pour l'arpege
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    updateMusic();
    return true;
  }
  let noiseBuf = null;

  // --------------------------------------------------------------- sons d'interface
  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function blip(freq, dur, type, peak, when, slideTo) {
    const t = (when || ctx.currentTime) + 0.005;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env(g, t, 0.004, dur, peak || 0.25);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, fType, freq, peak, when, q) {
    const t = (when || ctx.currentTime) + 0.005;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = fType; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.003, dur, peak);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
    return f;
  }
  // souffle filtre qui balaie les frequences (effet « swipe » des menus F1)
  function sweep(dur, f0, f1, peak, when, q) {
    const t = (when || ctx.currentTime) + 0.005;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q || 1.4;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
  }
  // petit « clac » mecanique : transitoire aigu + coup sourd
  function clack(peak, when) {
    noise(0.018, 'bandpass', 3200, 0.05 * peak, when, 2.5);
    blip(140, 0.05, 'sine', 0.09 * peak, when, 90);
  }
  let lastMove = 0;
  const SOUNDS = {
    move() { const n = performance.now(); if (n - lastMove < 45) return; lastMove = n; noise(0.014, 'bandpass', 4200, 0.03, null, 3); blip(2300, 0.018, 'sine', 0.018); },
    select() { clack(1); sweep(0.16, 900, 5200, 0.035, ctx.currentTime + 0.01); blip(1320, 0.06, 'triangle', 0.035, ctx.currentTime + 0.02); },
    ok() { clack(1); blip(990, 0.07, 'triangle', 0.04); blip(1480, 0.1, 'triangle', 0.04, ctx.currentTime + 0.06); },
    back() { sweep(0.14, 4200, 700, 0.03); blip(160, 0.05, 'sine', 0.06, null, 100); },
    tab() { sweep(0.12, 1200, 6000, 0.03); noise(0.012, 'bandpass', 3800, 0.03, null, 3); },
    error() { blip(220, 0.09, 'square', 0.025, null, 180); blip(220, 0.09, 'square', 0.025, ctx.currentTime + 0.12, 160); },
    launch() { sweep(0.55, 300, 6500, 0.05); blip(90, 0.35, 'sine', 0.08, ctx.currentTime + 0.05, 55); },
    lights() {}, result() { sweep(0.4, 600, 5000, 0.04); },
  };
  function play(name) {
    if (!sfxVol || !SOUNDS[name]) return;
    if (!init()) return;
    try { SOUNDS[name](); } catch (e) { /* ignore */ }
  }

  // --------------------------------------------------------------- musique des menus (bande originale F1 2021, ui/music/*.mp3)
  // une piste par ecran, fondu enchaine entre les ecrans, jingles ponctuels, coupure pendant la course
  // Volume pilote par le moteur audio (GainNode) : les fondus sont programmes sur le fil audio, ils restent rapides
  // meme quand la fenetre passe derriere le jeu (Windows/Edge ralentissent alors les minuteries de la page).
  const TRACKS = {}; // nom -> { a: HTMLAudioElement, g: GainNode|null }
  let scene = null, sceneWanted = 'main_menu', sting = null, stingAt = 0;
  const FADE_IN = 1.2, FADE_OUT = 0.6;
  function wire(a) {
    if (!init() || !ctx) return null;
    try { const src = ctx.createMediaElementSource(a); const g = ctx.createGain(); g.gain.value = 0; src.connect(g); g.connect(master); return g; }
    catch (e) { return null; }
  }
  function el(name) {
    if (!TRACKS[name]) {
      const a = new Audio('music/' + name + '.mp3');
      a.preload = 'auto'; a.loop = true; a.volume = 1;
      const t = { a, g: null };
      t.g = wire(a);
      if (!t.g) a.volume = 0;
      // en cas d'erreur de chargement, on recree le lecteur a la prochaine occasion (pas de silence definitif)
      a.addEventListener('error', () => { if (TRACKS[name] === t) delete TRACKS[name]; });
      TRACKS[name] = t;
    }
    return TRACKS[name];
  }
  function audible() { return musicWanted && musicVol > 0 && focused && !raceMode && !document.hidden; }
  function level() { return Math.min(1, musicVol * 1.15); }
  function rampTo(t, v, dur) {
    if (t.g) {
      const now = ctx.currentTime, gg = t.g.gain;
      gg.cancelScheduledValues(now); gg.setValueAtTime(gg.value, now); gg.linearRampToValueAtTime(v, now + dur);
    } else t.a.volume = v; // secours sans moteur audio
    if (v > 0 && t.a.paused) t.a.play().catch(() => {});
    if (v === 0) { clearTimeout(t.pt); t.pt = setTimeout(() => { if ((t.g ? t.g.gain.value : t.a.volume) < 0.01) t.a.pause(); }, dur * 1000 + 200); }
    else clearTimeout(t.pt);
  }
  function apply() {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    const on = audible();
    for (const [name, t] of Object.entries(TRACKS)) {
      const want = on && name === scene ? level() * (sting ? 0.18 : 1) : 0;
      if (t._want === want && !(want > 0 && t.a.paused)) continue;
      t._want = want;
      rampTo(t, want, want > 0 ? FADE_IN : FADE_OUT);
    }
    // le jingle suit les memes regles : coupe des qu'on part en piste ou que le jeu passe devant
    if (sting && !on) { const st = sting; sting = null; rampTo(st, 0, FADE_OUT); setTimeout(() => { try { st.a.pause(); } catch (e) { /* */ } }, FADE_OUT * 1000 + 100); apply(); return; }
  }
  function kick() { apply(); }
  function setScene(name) {
    try { document.body.dataset.scene = name || ''; } catch (e) { /* */ }
    sceneWanted = name;
    if (name && name !== scene) {
      if (sting && performance.now() - stingAt > 1500) { rampTo(sting, 0, 0.4); sting = null; }
      scene = name;
      const t = el(name);
      if (t.a.ended || t.a.currentTime > t.a.duration - 2) t.a.currentTime = 0;
    }
    apply();
    musicUi(name); // nom du morceau dans la barre du bas (barre-du-haut.js)
  }
  function playSting(name, onEnd) {
    if (!musicWanted || !musicVol || !audible()) return;
    const a = new Audio('music/' + name + '.mp3');
    const t = { a, g: wire(a) };
    if (!t.g) a.volume = level();
    else t.g.gain.value = level();
    t._want = level();
    sting = t; stingAt = performance.now(); apply();
    const done = () => { if (sting === t) { sting = null; apply(); } };
    a.addEventListener('ended', () => { done(); onEnd && onEnd(); });
    a.addEventListener('error', done);
    setTimeout(() => { if (sting === t) { rampTo(t, 0, 0.4); done(); } }, 40000); // jamais de musique « etouffee » pour toujours
    a.play().catch(done);
  }
  function updateMusic() { apply(); }
  // surveillance : focus reel de la fenetre (retour du jeu, fenetre recouverte…)
  setInterval(() => {
    const f = document.hasFocus();
    if (f !== focused) { focused = f; apply(); }
    else if (scene && audible()) { const t = TRACKS[scene]; if (!t || t.a.paused) apply(); }
  }, 1000);
  window.addEventListener('focus', () => { focused = true; updateMusic(); });
  window.addEventListener('blur', () => { focused = false; updateMusic(); });
  document.addEventListener('visibilitychange', updateMusic);
  // le navigateur peut exiger une premiere interaction avant de jouer du son
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => init(), { once: false, passive: true }));

  return {
    init, play, setScene, playSting,
    setVolumes(m, s) { musicVol = Math.max(0, Math.min(1, m)); sfxVol = Math.max(0, Math.min(1, s)); if (sfxBus) sfxBus.gain.value = sfxVol; updateMusic(); },
    setRace(on) { raceMode = !!on; updateMusic(); },
    toggleMusic() { musicWanted = !musicWanted; init(); updateMusic(); return musicWanted; },
    get musicWanted() { return musicWanted; },
    get scene() { return scene; },
    get playing() { return Object.entries(TRACKS).filter(([n, t]) => !t.a.paused).map(([n, t]) => n + ':' + (t.g ? t.g.gain.value : t.a.volume).toFixed(2)); },
    get stingOn() { return !!sting; },
  };
})();

// ===================================================================== VOLANT / MANETTE
// Manette standard (Xbox…) reconnue d'office. Volant (T300 + SF1000…) : touches a apprendre une fois dans Reglages.
const PAD = (() => {
  const ACTIONS = [['up', 'Haut'], ['down', 'Bas'], ['left', 'Gauche'], ['right', 'Droite'], ['ok', 'Valider'], ['back', 'Retour'], ['prevTab', 'Onglet précédent (facultatif)'], ['nextTab', 'Onglet suivant (facultatif)']];
  const STANDARD = { up: [{ b: 12 }, { a: 1, v: -1, r: 0.45 }], down: [{ b: 13 }, { a: 1, v: 1, r: 0.45 }], left: [{ b: 14 }, { a: 0, v: -1, r: 0.45 }], right: [{ b: 15 }, { a: 0, v: 1, r: 0.45 }], ok: { b: 0 }, back: { b: 1 }, prevTab: { b: 4 }, nextTab: { b: 5 }, y: { b: 3 }, start: { b: 9 } };
  const LOOP = ACTIONS.concat([['y'], ['start']]); // Y (showroom) et Start (reglages) : manettes standard seulement
  let maps = {};           // id de peripherique -> { action: {b} | {a, v} }
  let learning = null;     // { pad, idx, cb, base }
  let prev = {};           // etats precedents par peripherique
  let hold = {};           // repetition des directions
  let onAction = () => {};
  let hinted = {};
  let running = false;

  function setMaps(m) { maps = m || {}; }
  function mapFor(gp) { return maps[gp.id] || (gp.mapping === 'standard' ? STANDARD : null); }
  function active(gp, b) {
    if (!b) return false;
    if (Array.isArray(b)) return b.some(x => active(gp, x));
    if (b.b != null) return !!(gp.buttons[b.b] && gp.buttons[b.b].pressed);
    if (b.a != null) { const v = gp.axes[b.a]; return v != null && Math.abs(v - b.v) < (b.r || 0.12); }
    return false;
  }
  function pads() { return Array.from((navigator.getGamepads && navigator.getGamepads()) || []).filter(Boolean); }

  let suspendu = false; // le volant ne commande plus le launcher : le joueur essaie ses boutons (page Touches)
  function loop() {
    running = true;
    const now = performance.now();
    const list = pads();
    if (capt) captStep(list);
    else if (learning) learnStep(list);
    else if (suspendu && document.hasFocus() && !document.hidden) for (const gp of list) { const m = mapFor(gp), st = prev[gp.id] || (prev[gp.id] = {}); if (m) for (const [act] of LOOP) { st[act] = active(gp, m[act]); hold[gp.id + act] = 1e15; } } // rien ne part, pas meme en reprenant bouton enfonce
    else if (document.hasFocus() && !document.hidden) {
      for (const gp of list) {
        const m = mapFor(gp);
        if (!m) {
          const anyBtn = gp.buttons.some(b => b.pressed);
          if (anyBtn && !hinted[gp.id]) { hinted[gp.id] = true; onAction('unmapped', gp); }
          continue;
        }
        const st = prev[gp.id] || (prev[gp.id] = {});
        for (const [act] of LOOP) {
          const on = active(gp, m[act]);
          const was = st[act];
          if (on && !was) { onAction(act, gp); hold[gp.id + act] = now + 380; }
          else if (on && was && /up|down|left|right/.test(act) && now >= (hold[gp.id + act] || 1e15)) { onAction(act, gp); hold[gp.id + act] = now + 120; }
          st[act] = on;
        }
      }
    }
    // fenetre en arriere-plan (pendant la course) : on arrete de lire le volant, il reprend au retour dans le launcher
    if (!learning && !capt && (document.hidden || !document.hasFocus())) { running = false; return; }
    if (list.length || learning || capt) requestAnimationFrame(loop); else running = false;
  }
  window.addEventListener('focus', () => { if (!running && pads().length) requestAnimationFrame(loop); });
  window.addEventListener('gamepadconnected', () => { if (!running) requestAnimationFrame(loop); });
  // certains volants ne declenchent l'evenement qu'au premier appui : on verifie regulierement
  setInterval(() => { if (!running && document.hasFocus() && !document.hidden && pads().length) requestAnimationFrame(loop); }, 1500);

  // ---- apprentissage : on attend un bouton nouvellement appuye ou un axe qui bouge nettement (croix du volant)
  function snapshot(gp) { return { b: gp.buttons.map(x => x.pressed), a: gp.axes.slice() }; }
  function learn(cb) {
    const list = pads();
    if (!list.length) return cb({ error: 'Aucun volant ni manette détecté. Appuie sur un bouton du volant puis réessaie.' });
    learning = { idx: 0, cb, base: {}, map: {}, pad: null, wait: performance.now() + 400, release: false };
    for (const gp of list) learning.base[gp.id] = snapshot(gp);
    cb({ step: 0, label: ACTIONS[0][1] });
    if (!running) requestAnimationFrame(loop);
  }
  function learnStep(list) {
    const L = learning, now = performance.now();
    if (now < L.wait) return;
    for (const gp of list) {
      if (L.pad && gp.id !== L.pad) continue;
      const base = L.base[gp.id] || snapshot(gp);
      if (L.release) { // attendre que tout soit relache
        const busy = gp.buttons.some((b, i) => b.pressed && !base.b[i]) || gp.axes.some((v, i) => Math.abs(v - base.a[i]) > 0.3 && !isSteer(i, gp));
        if (!busy) L.release = false;
        return;
      }
      let got = null;
      gp.buttons.forEach((b, i) => { if (!got && b.pressed && !base.b[i]) got = { b: i }; });
      if (!got) gp.axes.forEach((v, i) => { if (!got && !isSteer(i, gp) && Math.abs(v - base.a[i]) > 0.3) got = { a: i, v: Math.round(v * 1000) / 1000 }; });
      if (!got) { L.cand = null; continue; }
      // un axe doit rester stable quelques images (croix du volant), pas juste passer (pedale, volant)
      if (got.a != null) {
        if (!L.cand || L.cand.a !== got.a || Math.abs(L.cand.v - got.v) > 0.02) { L.cand = got; L.candN = 0; return; }
        if (++L.candN < 4) return;
        L.cand = null;
      }
      L.pad = gp.id; L.map[ACTIONS[L.idx][0]] = got; L.idx++; L.release = true; L.wait = now + 250;
      FX.play('select');
      if (L.idx >= ACTIONS.length) { const res = { done: true, pad: gp.id, map: L.map }; learning = null; L.cb(res); return; }
      L.cb({ step: L.idx, label: ACTIONS[L.idx][1], got });
      return;
    }
  }
  // axe de direction du volant (et pedales) : bouge en continu, jamais pris pour une touche
  function isSteer(i, gp) { return gp.mapping !== 'standard' && i === 0; }
  function skip() { if (!learning) return; const L = learning; L.idx++; if (L.idx >= ACTIONS.length) { learning = null; L.cb({ done: true, pad: L.pad, map: L.map }); } else L.cb({ step: L.idx, label: ACTIONS[L.idx][1] }); }
  function cancel() { learning = null; if (capt && !capt.fin) capt = null; }

  // ---- un seul appui (page Touches) : cb({ vendeur, produit, b | pov }) pour un volant, cb({ x }) pour une manette. pov : 0 gauche, 1 haut, 2 droite, 3 bas
  // un bouton du volant garde enfonce pendant qu'on en presse un autre : cb({ ..., b | pov, avec }). Le bouton seul compte donc quand on le relache.
  let capt = null; // { cb, tenu, base, tient: { pad, b }, fin } ; tenu(objet) : ce bouton est enfonce, on attend la suite ; fin : on attend que le bouton soit relache avant de rendre la navigation
  const ids = gp => { const m = /Vendor: (\w+) Product: (\w+)/i.exec(gp.id) || /^(\w{4})-(\w{4})-/.exec(gp.id) || []; return { vendeur: (m[1] || '').toLowerCase(), produit: (m[2] || '').toLowerCase() }; };
  const appareil = gp => { const i = ids(gp); return i.produit + i.vendeur; }; // comme dans controls.ini
  const cle = r => r.produit + r.vendeur;
  const croix = gp => { const v = gp.axes[9], i = v == null || v > 1.01 ? -1 : Math.round((v + 1) * 3.5); return [1, -1, 2, -1, 3, -1, 0][i] ?? -1; }; // huit positions sur l'axe 9
  function capture(cb, tenu) { learning = null; capt = { cb, tenu, base: {} }; if (!running) requestAnimationFrame(loop); }
  function captStep(list) {
    const C = capt;
    if (C.fin) { if (!list.some(gp => gp.buttons.some((b, i) => b.pressed && !(C.base[gp.index] || {})[i]) || gp.mapping !== 'standard' && croix(gp) >= 0)) capt = null; return; }
    if (C.tient) {
      const gp = list.find(g => g.index === C.tient.pad), a = C.tient.b;
      if (!gp) { C.tient = null; return; }
      const base = C.base[gp.index], i = gp.buttons.findIndex((b, k) => b.pressed && !base[k] && k !== a), pov = croix(gp);
      if (i < 0 && pov < 0 && gp.buttons[a].pressed) return;
      C.fin = true;
      return C.cb(Object.assign(ids(gp), i >= 0 ? { b: i, avec: a } : pov >= 0 ? { pov, avec: a } : { b: a }));
    }
    for (const gp of list) {
      const base = C.base[gp.index] || (C.base[gp.index] = gp.buttons.map(b => b.pressed)), std = gp.mapping === 'standard';
      gp.buttons.forEach((b, i) => { if (!b.pressed) base[i] = false; }); // deja enfonce au debut (levier en H) : ignore tant qu'il n'est pas relache
      const i = gp.buttons.findIndex((b, k) => b.pressed && !base[k]), pov = std ? -1 : croix(gp);
      if (i < 0 && pov < 0) { C.pret = C.pret || {}; C.pret[gp.index] = true; continue; }
      if (i < 0 && !(C.pret || {})[gp.index]) continue;
      if (!std && i >= 0 && C.tenu) { C.tient = { pad: gp.index, b: i }; C.tenu(Object.assign(ids(gp), { b: i })); return; }
      C.fin = true;
      C.cb(std ? { x: i } : Object.assign(ids(gp), i >= 0 ? { b: i } : { pov }));
      return;
    }
  }

  return { ACTIONS, setMaps, learn, skip, cancel, capture, cle, appareil, croix, pads, suspendre(on) { suspendu = on; }, carte: gp => maps[gp.id] || null, set onAction(f) { onAction = f; } };
})();
