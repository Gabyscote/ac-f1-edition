'use strict';
// Vues 360° gardees en video (« rot.f1v ») : le launcher assemble chaque vue (photo du jeu + reflet), l'encode avec la carte
// graphique, et la relit image par image (rotation fluide a 30 images/s, glisser pour tourner, tres peu de place sur le disque).
// Format : 'F1V1' + taille de l'en-tete (4 octets) + en-tete JSON + images encodees a la suite.

const F1V_W = 1600, F1V_H = 900, F1V_KEY = 12;

async function f1vPickConfig() {
  const cands = [{ codec: 'avc1.640028', avc: { format: 'avc' } }, { codec: 'avc1.4d0028', avc: { format: 'avc' } }, { codec: 'vp09.00.40.08' }, { codec: 'vp8' }];
  for (const c of cands) {
    const t = Object.assign({ width: F1V_W, height: F1V_H, bitrate: 8000000, framerate: 30, latencyMode: 'quality' }, c);
    try { const s = await VideoEncoder.isConfigSupported(t); if (s.supported) return t; } catch (e) { /* suivant */ }
  }
  return null;
}

// encode les vues d'un rendu ; renvoie le fichier complet (Uint8Array)
async function f1vEncode(base, frames, meta, v, progress) {
  if (!window.VideoEncoder) throw new Error('WebCodecs absent');
  const cfg = await f1vPickConfig();
  if (!cfg) throw new Error('Aucun format vidéo disponible');
  const W = F1V_W, H = F1V_H, n = frames.length, DT = Math.round(1e6 / 30);
  const chunks = [];
  let decCfg = null, encErr = null;
  const enc = new VideoEncoder({
    output: (chunk, md) => { if (md && md.decoderConfig && !decCfg) decCfg = md.decoderConfig; const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); chunks.push({ key: chunk.type === 'key', ts: chunk.timestamp, data: d }); },
    error: e => { encErr = e; },
  });
  enc.configure(cfg);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const q = '?v=' + (v || 0);
  const ev = meta.mirrorEvery || 6;
  const load = f => benchImg(base + f + q);
  const ahead = [];
  for (let k = 0; k < Math.min(4, n); k++) ahead[k] = load(frames[k]);
  let mk = -1, mimg = null;
  for (let k = 0; k < n; k++) {
    if (encErr) throw encErr;
    if (k + 4 < n) ahead[k + 4] = load(frames[k + 4]);
    const a = await ahead[k]; ahead[k] = null;
    const kk = k - (k % ev);
    if (kk !== mk) { mk = kk; mimg = meta.mirror === false ? null : await load(frames[kk].replace(/\.jpg$/, '_m.jpg')).catch(() => null); }
    benchComposeGame(a, mimg, (meta.top || [])[k], W, H, x);
    const fr = new VideoFrame(cv, { timestamp: k * DT, duration: DT });
    enc.encode(fr, { keyFrame: k % F1V_KEY === 0 });
    fr.close();
    while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
    if (progress && k % 20 === 0) progress(k, n);
  }
  await enc.flush();
  enc.close();
  if (encErr) throw encErr;
  for (let k = 1; k < chunks.length; k++) if (chunks[k].ts <= chunks[k - 1].ts) throw new Error('vidéo réordonnée');
  if (chunks.length !== n) throw new Error('vidéo incomplète');
  const d = decCfg || { codec: cfg.codec, codedWidth: W, codedHeight: H };
  let desc = '';
  if (d.description) { const u = new Uint8Array(d.description.buffer ? d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength) : d.description); desc = btoa(String.fromCharCode(...u)); }
  const head = new TextEncoder().encode(JSON.stringify({ codec: d.codec, description: desc, w: W, h: H, dt: DT, n,
    key: chunks.map(c => c.key ? 1 : 0), size: chunks.map(c => c.data.byteLength) }));
  const total = 8 + head.length + chunks.reduce((s, c) => s + c.data.byteLength, 0);
  const out = new Uint8Array(total);
  out.set([70, 49, 86, 49], 0); // F1V1
  new DataView(out.buffer).setUint32(4, head.length, true);
  out.set(head, 8);
  let off = 8 + head.length;
  for (const c of chunks) { out.set(c.data, off); off += c.data.byteLength; }
  return out;
}

function f1vParse(buf) {
  const u = new Uint8Array(buf);
  if (String.fromCharCode(u[0], u[1], u[2], u[3]) !== 'F1V1') throw new Error('vidéo illisible');
  const hl = new DataView(buf).getUint32(4, true);
  const hd = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + hl)));
  const config = { codec: hd.codec, codedWidth: hd.w, codedHeight: hd.h };
  if (hd.description) config.description = Uint8Array.from(atob(hd.description), c => c.charCodeAt(0));
  let off = 8 + hl;
  const chunks = hd.size.map((s, i) => { const c = { key: !!hd.key[i], ts: i * hd.dt, data: u.subarray(off, off + s) }; off += s; return c; });
  return { config, chunks, w: hd.w, h: hd.h, dt: hd.dt };
}

// lecture image par image dans un canvas : show(i) affiche la vue i des qu'elle est decodee (decodeur materiel)
function f1vDriver(cv, v) {
  const ctx = cv.getContext('2d');
  const n = v.chunks.length, AHEAD = 8;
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
  const fwd = (a, b) => ((b - a) % n + n) % n;
  function ensure(i) {
    if (dec.state === 'closed') reset();
    if (!ready.has(i) && !pending.has(i) && (fed < 0 || fwd(fed, i) > 24)) {
      reset();
      for (let k = keyOf(i); k !== i; k = (k + 1) % n) feed(k);
      feed(i);
    }
    for (let g = 0; g < 40 && dec.decodeQueueSize < 8; g++) {
      const behind = fwd(fed, i), lead = fwd(i, fed);
      if (!((behind > 0 && behind <= 24) || lead < AHEAD)) break;
      feed((fed + 1) % n);
    }
  }
  reset();
  return {
    n,
    show(i) {
      if (stopped) return false;
      ensure(i);
      for (const [k, f] of ready) if (k !== i && fwd(i, k) > AHEAD + 2) { f.close(); ready.delete(k); }
      const f = ready.get(i);
      if (!f) return false;
      if (cv.width !== v.w || cv.height !== v.h) { cv.width = v.w; cv.height = v.h; }
      ctx.drawImage(f, 0, 0, cv.width, cv.height);
      return true;
    },
    stop() { stopped = true; try { dec.close(); } catch (e) { /* */ } for (const f of ready.values()) f.close(); ready.clear(); },
  };
}

// file d'attente en arriere-plan : chaque rendu termine devient une video (les images d'origine sont ensuite retirees)
const F1V_QUEUE = { running: false, off: false, done: 0 };
async function f1vQueue() {
  if (F1V_QUEUE.running || F1V_QUEUE.off) return;
  F1V_QUEUE.running = true;
  try {
    if (!window.VideoEncoder || !(await f1vPickConfig())) { F1V_QUEUE.off = true; return; }
    for (;;) {
      const list = await API.get('/acrender/needvideo');
      if (!list.length) break;
      const it = list[0];
      const base = '/img/acrender/' + encodeURIComponent(it.car) + '/' + encodeURIComponent(it.skin) + '/';
      const data = await f1vEncode(base, it.frames, it.meta || {}, it.v);
      const r = await fetch('/api/acrender/video?car=' + encodeURIComponent(it.car) + '&skin=' + encodeURIComponent(it.skin), { method: 'POST', body: data });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      F1V_QUEUE.done++;
      window.dispatchEvent(new CustomEvent('acr-video', { detail: { base } }));
    }
  } catch (e) { console.error('vidéo 360', e); F1V_QUEUE.fails = (F1V_QUEUE.fails || 0) + 1; if (F1V_QUEUE.fails > 3) F1V_QUEUE.off = true; }
  finally { F1V_QUEUE.running = false; }
}
setTimeout(f1vQueue, 6000);
setInterval(f1vQueue, 20000);
