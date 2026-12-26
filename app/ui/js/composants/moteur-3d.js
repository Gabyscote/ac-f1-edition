// Showroom 3D : la vraie voiture d'Assetto Corsa (modele kn5 + livree) affichee dans le launcher.
// window.Showroom.mount(element, { car, skin, autoRotate }) -> { show(car, skin), dispose() }
import * as THREE from 'three';
import { OrbitControls } from '/vendor/OrbitControls.js';
import { RoomEnvironment } from '/vendor/RoomEnvironment.js';

const modelCache = new Map(); // car -> Promise<{parts, buf}>

function loadModel(url) {
  const car = url;
  if (!modelCache.has(car)) {
    modelCache.set(car, fetch(url).then(async r => {
      if (!r.ok) { let m = 'Modèle indisponible'; try { m = (await r.json()).error || m; } catch (e) { /* */ } throw new Error(m); }
      const buf = await r.arrayBuffer();
      const len = new DataView(buf).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
      return { parts: head.parts, base: 4 + len, buf };
    }).catch(e => { modelCache.delete(car); throw e; }));
  }
  return modelCache.get(car);
}

const SKIP_MAT = /shadow|damage|dirt|blur|driver_?glass|lightglow|glow_|flare/i;

function mount(el, opts) {
  opts = opts || {};
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.snapshot });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'sr-canvas';
  el.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  camera.position.set(4.6, 1.5, 5.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 2.2; controls.maxDistance = 11; controls.maxPolarAngle = Math.PI * 0.495;
  controls.enablePan = false;
  controls.autoRotate = opts.autoRotate !== false; controls.autoRotateSpeed = 0.6;
  controls.target.set(0, 0.45, 0);
  renderer.domElement.addEventListener('pointerdown', () => { controls.autoRotate = false; clearTimeout(mount._t); mount._t = setTimeout(() => { controls.autoRotate = opts.autoRotate !== false; }, 6000); });

  // studio : sol sombre brillant, projecteurs
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 96), new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.55, metalness: 0.15, envMapIntensity: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.35, 3.42, 128), new THREE.MeshBasicMaterial({ color: 0xe10600, transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; scene.add(ring);
  if (!opts.light) scene.fog = new THREE.Fog(0x07080b, 8, 15);
  const hemi = new THREE.HemisphereLight(0xdde4ff, 0x111111, 0.55); scene.add(hemi);
  const key = new THREE.SpotLight(0xffffff, 120, 30, Math.PI / 5, 0.6, 1.4);
  key.position.set(3.5, 7, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; scene.add(key);
  const rim = new THREE.SpotLight(0xffd6c8, 35, 30, Math.PI / 5, 0.7, 1.5); rim.position.set(-5, 3, -5); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xbfd2ff, 0.8); fill.position.set(-4, 5, 6); scene.add(fill);
  // scene de showroom (opts.light) : vraie piece 3D — sol brillant, plateau tournant, mur courbe et bandes lumineuses a la couleur de l'ecurie
  const accentMats = [];
  let platform = null;
  if (opts.light) {
    scene.fog = new THREE.Fog(0x0e0f12, 13, 28);
    scene.background = new THREE.Color(0x0e0f12);
    floor.geometry.dispose(); floor.geometry = new THREE.CircleGeometry(30, 96);
    floor.material = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.5, metalness: 0.25, envMapIntensity: 0.06 });
    hemi.intensity = 0.18; fill.intensity = 0.25;
    ring.visible = false;
    // plateau tournant
    platform = new THREE.Group();
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.7, 0.12, 96), new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.35, metalness: 0.5 }));
    disk.position.y = 0.06; disk.receiveShadow = true; disk.castShadow = false; platform.add(disk);
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe10600, emissive: 0xe10600, emissiveIntensity: 1.4, roughness: 0.4 });
    accentMats.push(edgeMat);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(3.66, 0.025, 8, 160), edgeMat); edge.rotation.x = Math.PI / 2; edge.position.y = 0.12; platform.add(edge);
    const top = new THREE.Mesh(new THREE.CircleGeometry(3.55, 96), new THREE.MeshStandardMaterial({ color: 0x18191d, roughness: 0.4, metalness: 0.3, envMapIntensity: 0.15 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.121; top.receiveShadow = true; platform.add(top);
    scene.add(platform);
    // mur courbe du fond, avec bandes lumineuses verticales et une barre horizontale
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 9, 96, 1, true), new THREE.MeshStandardMaterial({ color: 0x101115, roughness: 0.95, metalness: 0, envMapIntensity: 0.04, side: THREE.BackSide }));
    wall.position.y = 4.5; scene.add(wall);
    const stripMat = new THREE.MeshStandardMaterial({ color: 0xe10600, emissive: 0xe10600, emissiveIntensity: 1.1 });
    accentMats.push(stripMat);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0xffffff, emissiveIntensity: 0.35 });
    for (let k = 0; k < 18; k++) {
      const ang = (k / 18) * Math.PI * 2;
      const tall = k % 3 === 0;
      const m = new THREE.Mesh(new THREE.BoxGeometry(tall ? 0.22 : 0.08, tall ? 6.5 : 4.5, 0.05), tall ? stripMat : whiteMat);
      m.position.set(Math.sin(ang) * 12.9, tall ? 3.6 : 3.0, Math.cos(ang) * 12.9); m.lookAt(0, m.position.y, 0); scene.add(m);
    }
    const bar = new THREE.Mesh(new THREE.TorusGeometry(12.85, 0.05, 6, 192), stripMat); bar.rotation.x = Math.PI / 2; bar.position.y = 0.6; scene.add(bar);
    // eclairage de plateau : douche au-dessus, et lumiere d'ambiance a la couleur de l'ecurie
    key.position.set(1.5, 9, 2.5); key.angle = Math.PI / 5.5; key.penumbra = 0.9; key.intensity = 110;
    const top2 = new THREE.SpotLight(0xffffff, 80, 30, Math.PI / 7, 0.9, 1.5); top2.position.set(-4, 8, -3); scene.add(top2);
    const amb = new THREE.PointLight(0xe10600, 18, 26, 1.6); amb.position.set(0, 5, -9); scene.add(amb);
    accentMats.push({ isLight: amb });
    controls.maxDistance = 10.5;
  }
  function setAccent(hex) {
    const c = new THREE.Color(hex || '#e10600');
    for (const m of accentMats) { if (m.isLight) m.isLight.color.copy(c); else { m.color.copy(c); m.emissive.copy(c); } }
  }

  const texLoader = new THREE.TextureLoader();
  let pending = 0, shown = false;
  const texCache = new Map();
  function tex(src, name, srgb, max) {
    const url = src(name, max);
    const k = url;
    if (!texCache.has(k)) {
      pending++;
      const t = texLoader.load(url, () => { t.needsUpdate = true; pending--; }, undefined, () => { pending--; });
      t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      texCache.set(k, t);
    }
    return texCache.get(k);
  }

  function materialFor(p, src, helmet) {
    const m = p.material, P = m.props || {}, T = m.tex || {};
    const nm = (m.name + ' ' + m.shader).toLowerCase();
    const exp = P.ksSpecularEXP || 20;
    const rough = Math.max(0.12, Math.min(0.95, 1 - Math.log(Math.max(2, exp)) / Math.log(600)));
    const isLivery = helmet || (T.txDiffuse && /multimap|paint|chassis|body|livery/i.test(nm + ' ' + T.txDiffuse));
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: /tyre|tire|rubber/.test(nm) ? 0.92 : isLivery ? 0.38 : rough,
      metalness: isLivery ? 0.15 : /chrome|metal|rim|wheel/.test(nm) ? 0.6 : 0.08, envMapIntensity: isLivery ? 0.7 : 0.5,
    });
    if (T.txDiffuse) mat.map = tex(src, T.txDiffuse, true, isLivery ? 2048 : 1024);
    // texture de detail d'AC (carbone, metal…) : multipliee la ou l'alpha de la texture principale est bas
    if (mat.map && T.txDetail && T.txDetail.toLowerCase() !== T.txDiffuse.toLowerCase() && P.useDetail !== 0 && !helmet) {
      const det = tex(src, T.txDetail, false, 512);
      const scale = P.detailUVMultiplier || 1;
      mat.onBeforeCompile = sh => {
        sh.uniforms.detailMap = { value: det }; sh.uniforms.detailScale = { value: scale };
        sh.fragmentShader = 'uniform sampler2D detailMap; uniform float detailScale;\n' + sh.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\n  { vec3 dc = pow(texture2D(detailMap, vMapUv * detailScale).rgb, vec3(2.2)); diffuseColor.rgb *= mix(dc, vec3(1.0), sampledDiffuseColor.a); diffuseColor.a = 1.0; }');
      };
      mat.customProgramCacheKey = () => 'acdetail';
    }
    if (T.txNormal && !/flat|null/i.test(T.txNormal)) { mat.normalMap = tex(src, T.txNormal, false); }
    // decals (shaders « AT ») : seules les parties opaques de la texture sont dessinees, par-dessus la peinture
    if (m.alphaTested || /AT(_|$)/.test(m.shader)) { mat.alphaTest = 0.4; mat.side = THREE.DoubleSide; mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2; }
    if (m.blend === 1 || /glass|visor|windscreen/.test(nm)) { mat.transparent = true; mat.depthWrite = false; mat.opacity = /glass|visor|windscreen/.test(nm) ? 0.45 : 1; mat.roughness = 0.05; }
    return mat;
  }

  let current = null, token = 0;
  function clearCar() {
    if (!current) return;
    scene.remove(current);
    current.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    current = null;
  }

  const enc = encodeURIComponent;
  function show(car, skin) {
    return showModel('/api/showroom/model?car=' + enc(car), (name, max) => '/api/showroom/tex?car=' + enc(car) + '&skin=' + enc(skin || '') + '&name=' + enc(name) + (max ? '&max=' + max : ''), false);
  }
  function showHelmet(family, src) {
    return showModel('/api/showroom/helmet?family=' + enc(family), (name, max) => '/api/showroom/htex?family=' + enc(family) + '&name=' + enc(name) + '&src=' + enc(src || '') + (max ? '&max=' + max : ''), true);
  }
  async function showModel(modelUrl, src, helmet) {
    const my = ++token; shown = false;
    el.classList.add('sr-loading'); el.classList.remove('sr-error');
    const oldCm = el.querySelector('.sr-cm'); if (oldCm) oldCm.remove();
    try {
      const md = await loadModel(modelUrl);
      if (my !== token) return;
      const group = new THREE.Group();
      for (const p of md.parts) {
        if ((!helmet && SKIP_MAT.test(p.material.name)) || !p.ni) continue;
        const pos = new Float32Array(md.buf, md.base + p.pos, p.nv * 3);
        const nrm = new Float32Array(md.buf, md.base + p.nrm, p.nv * 3);
        const uv = new Float32Array(md.buf, md.base + p.uv, p.nv * 2);
        const idxSrc = new Uint32Array(md.buf, md.base + p.idx, p.ni);
        const idx = idxSrc;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setIndex(new THREE.BufferAttribute(idx, 1));
        const mesh = new THREE.Mesh(g, materialFor(p, src, helmet));
        mesh.castShadow = !mesh.material.transparent; mesh.receiveShadow = true;
        if (mesh.material.transparent) mesh.renderOrder = 2;
        group.add(mesh);
      }
      // pose au sol et centrage
      const box = new THREE.Box3().setFromObject(group);
      const c = box.getCenter(new THREE.Vector3());
      group.position.set(-c.x, -box.min.y + (platform && !helmet ? 0.122 : 0), -c.z);
      if (platform) platform.visible = !helmet;
      clearCar();
      current = group; scene.add(group);
      floor.visible = !helmet; ring.visible = !helmet && !opts.light;
      const len = box.getSize(new THREE.Vector3()).length();
      controls.target.set(0, (box.max.y - box.min.y) * (helmet ? 0.5 : 0.4), 0);
      controls.minDistance = len * 0.45; controls.maxDistance = len * 2.2;
      camera.position.setLength(len * (helmet ? 1.8 : 1.3));
      el.classList.remove('sr-loading'); shown = true;
      el.classList.add('sr-in'); setTimeout(() => el.classList.remove('sr-in'), 700);
    } catch (e) {
      if (my !== token) return;
      const verrou = /protégé/.test(e.message || '');
      if (verrou && !helmet && el.verrouille && el.verrouille()) { el.classList.remove('sr-loading'); clearCar(); return; } // la vue revient a la photo
      el.classList.remove('sr-loading'); el.classList.add('sr-error');
      el.dataset.error = e.message || 'Modèle indisponible';
      const msg = el.querySelector('.sr-err');
      if (msg) msg.textContent = verrou ? 'Vue 3D indisponible pour cette voiture : voici son image' : 'Modèle 3D indisponible : aperçu photo';
      if (el.dataset.fallback && !helmet) el.style.backgroundImage = 'url("' + el.dataset.fallback + '")';
      if (msg && verrou && !el.querySelector('.sr-cm')) {
        const b = document.createElement('button'); b.className = 'btn sm sr-cm'; b.textContent = 'Voir en 3D dans Content Manager';
        b.onclick = ev => { ev.stopPropagation(); fetch('/api/open-cm', { method: 'POST', body: '{}' }); };
        el.append(b);
      }
      clearCar();
    }
  }

  function resize() {
    const w = el.clientWidth || 800, h = el.clientHeight || 450;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(el); resize();
  let alive = true;
  (function loop() {
    if (!alive) return;
    if (!document.body.contains(el)) { dispose(); return; }
    // fenetre en arriere-plan (pendant la course) : on ne dessine plus, pour laisser toute la carte graphique au jeu
    if (document.hidden || !document.hasFocus()) { setTimeout(loop, 400); return; }
    requestAnimationFrame(loop);
    controls.update(); renderer.render(scene, camera);
  })();
  function dispose() {
    if (!alive) return; alive = false; ro.disconnect(); clearCar();
    texCache.forEach(t => t.dispose()); texCache.clear();
    controls.dispose(); pmrem.dispose(); renderer.dispose(); renderer.domElement.remove();
  }
  if (opts.car) show(opts.car, opts.skin);
  if (opts.helmet) showHelmet(opts.helmet.family, opts.helmet.src);
  // image fixe de ce qui est affiche (vignettes), une fois le modele et ses textures charges
  async function capture(timeout) {
    const t0 = performance.now();
    while ((!shown || pending > 0) && !el.classList.contains('sr-error') && performance.now() - t0 < (timeout || 15000)) await new Promise(r => setTimeout(r, 60));
    if (el.classList.contains('sr-error')) return null;
    controls.update(); renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  }
  return { show, showHelmet, dispose, capture, setAccent, view: (az) => { controls.autoRotate = false; const r = camera.position.length(); camera.position.set(Math.sin(az) * r * 0.9, r * 0.28, Math.cos(az) * r * 0.9); } };
}

// Vignettes de casques : un seul rendu cache, a la chaine (pas une visionneuse par casque)
const thumbCache = new Map();
let thumbView = null, thumbQueue = Promise.resolve();
function helmetThumb(family, src) {
  const key = family + '|' + src;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const p = thumbQueue = thumbQueue.then(async () => {
    if (!thumbView) {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-2000px;top:0;width:320px;height:320px;';
      document.body.append(host);
      thumbView = { host, ctrl: mount(host, { snapshot: true, autoRotate: false }) };
    }
    const c = thumbView.ctrl;
    await c.showHelmet(family, src);
    c.view(0.55);
    return c.capture(20000);
  }).catch(() => null);
  thumbCache.set(key, p);
  return p;
}

window.Showroom = { mount, helmetThumb, ready: true };
window.dispatchEvent(new Event('showroom-ready'));
