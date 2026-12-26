'use strict';
// Voiture a l'ecran : photo prise dans le jeu, sinon modele 3D (moteur-3d.js) ; vignettes de casques.

// ------------------------------------------------------------------ showroom 3D (vraies voitures d'AC)
function whenShowroom() { return window.Showroom ? Promise.resolve(window.Showroom) : new Promise(r => addEventListener('showroom-ready', () => r(window.Showroom), { once: true })); }
// Visionneuse 3D : el.ready -> controleur { show(car, skin), showHelmet(family, src), view(angle) }
function srView(opts, cls) {
  const el = h('div', { class: 'sr ' + (cls || '') }, h('div', { class: 'sr-spin' }, h('i'), h('span', null, 'Préparation du modèle 3D…')), h('div', { class: 'sr-err' }, 'Modèle 3D indisponible pour cette voiture'));
  // le moteur 3D (lourd) n'est charge que s'il sert vraiment : une livree photographiee s'affiche sans lui
  let pm = null;
  Object.defineProperty(el, 'ready', { get() {
    if (!pm) pm = whenShowroom().then(SR => { el.ctrl = SR.mount(el, opts || {}); if (el.accent && el.ctrl.setAccent) el.ctrl.setAccent(el.accent); return el.ctrl; });
    return pm;
  } });
  // modele verrouille par le createur de la voiture (la plupart des RSS et VRC) : retour a la photo, et la 3D n'est plus proposee pour elle
  el.verrouille = () => {
    const [car, skin] = el.srLast || [];
    if (!car || (ACR.get(car + '|' + (skin || '')) == null && !el.prefer2d)) return false; // aucune photo : le moteur 3D montre l'apercu de la livree
    if (!SANS3D.has(car)) { SANS3D.add(car); toast('Cette voiture n\'a pas de vue 3D ici : son créateur a verrouillé le modèle. Voici sa photo.', true); }
    srShow(el, car, skin);
    return true;
  };
  return el;
}
const SANS3D = new Set(); // voitures dont le modele 3D est verrouille
// bouton photo <-> 3D d'une vue ; pour un modele verrouille, il ouvre Content Manager, qui sait l'afficher
function bouton3d(v, cls, photo, trois) {
  const b = h('button', { class: 'chip-btn light' + (cls ? ' ' + cls : '') });
  const verrou = () => !!v.srLast && SANS3D.has(v.srLast[0]);
  const ecrire = () => {
    b.textContent = verrou() ? '🧊 3D dans Content Manager' : v.want3d ? photo : trois;
    b.title = verrou() ? 'Le créateur de cette voiture a verrouillé son modèle 3D : seul Content Manager peut l\'afficher' : 'Basculer entre la photo et le modèle 3D';
  };
  b.onclick = e => {
    e.stopPropagation();
    if (verrou()) { safe(() => API.post('/open-cm', {})); return; }
    v.want3d = !v.want3d; ecrire();
    if (v.srLast) srShow(v, v.srLast[0], v.srLast[1]);
  };
  v.addEventListener('sr-vue', ecrire);
  ecrire();
  return b;
}
// Vues 360° deja rendues par Assetto Corsa : elles remplacent la 3D partout (meme rendu pour toutes les voitures)
const COMPC = new Map(); // vue composee (photo + reflet) de chaque livree deja affichee, pour y revenir sans recalcul
let ACR = new Map();
let ACR_DONE = false, ACR_WAIT = null;
async function refreshAcr() { try { const l = await API.get('/acrender/index'); ACR = new Map(l.map(x => [x.car + '|' + x.skin, x.v])); } catch (e) { /* */ } ACR_DONE = true; }
// statut d'une photo (images, meta) memorise : plus d'aller-retour serveur quand on revient sur une livree
const ACR_STAT = new Map();
function acrStatus(car, skin) {
  const k = car + '|' + skin + '|' + (ACR.get(car + '|' + skin) || 0);
  if (!ACR_STAT.has(k)) { const p = API.get('/acrender/status?car=' + encodeURIComponent(car) + '&skin=' + encodeURIComponent(skin)); p.catch(() => ACR_STAT.delete(k)); ACR_STAT.set(k, p); }
  return ACR_STAT.get(k);
}
// prechargement (cache du navigateur) des photos des livrees voisines : le changement est alors instantane
const ACR_PRE = [];
function acrPrefetch(car, skin) {
  if (!car || !skin || !ACR_DONE || ACR.get(car + '|' + skin) == null) return;
  acrStatus(car, skin).then(s => {
    const f = (s.frames || [])[0];
    if (!f || s.video || (s.frames || []).length > 1) return;
    const base = '/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/', q = '?v=' + (s.v || 0);
    const urls = [base + f + q];
    if (s.meta && s.meta.mirror) urls.push(base + f.replace(/\.(jpg|png)$/, '_m.$1') + q);
    if (s.decor) urls.push(base + f.replace(/\.jpg$/, '_a.jpg') + q);
    if (s.meta && s.meta.fast && /\.jpg$/.test(f)) { urls.push(base + f.replace(/\.jpg$/, '_a.jpg') + q); urls.push(base + f.replace(/\.jpg$/, '_m_a.jpg') + q); }
    for (const u of urls) { const im = new Image(); im.src = u; ACR_PRE.push(im); if (im.decode) im.decode().catch(() => {}); }
    while (ACR_PRE.length > 48) ACR_PRE.shift();
  }).catch(() => {});
}
function srShow(el, car, skin) {
  if (!el || !car) return;
  // liste des photos pas encore chargee (ouverture du launcher) : on attend pour ne pas afficher la 3D en attendant
  if (!ACR_DONE) { el.srWant = [car, skin]; (ACR_WAIT = ACR_WAIT || refreshAcr()).then(() => { if (el.srWant && el.srWant[0] === car && el.srWant[1] === skin) srShow(el, car, skin); }); return; }
  el.srWant = null;
  el.srLast = [car, skin];
  el.dispatchEvent(new Event('sr-vue'));
  const veut3d = el.want3d && !SANS3D.has(car);
  const v = ACR.get(car + '|' + (skin || ''));
  if (el.still) el.still.style.display = 'none';
  // pas de photo 360° (ex. ta livree) : image 2D de la livree par defaut, la 3D reste a un clic
  if (v == null && el.prefer2d && !veut3d) {
    el.classList.remove('acr-mode', 'sr-error', 'sr-loading'); el.acrToken = (el.acrToken || 0) + 1;
    if (!el.still) { el.still = h('img', { class: 'sr-still', alt: '' }); el.append(el.still); }
    const tok = (el.stillTok = (el.stillTok || 0) + 1);
    el.still.onerror = () => { if (tok === el.stillTok) { el.still.style.display = 'none'; if (SANS3D.has(car)) return; el.want3d = true; srShow(el, car, skin); } };
    el.still.src = '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin || '') + '/preview.jpg';
    el.still.style.display = 'block';
    return;
  }
  if (v != null && !veut3d) {
    el.classList.add('acr-mode'); el.classList.remove('sr-error', 'sr-loading');
    if (!el.acr) { el.acr = acRenderCanvas(); el.append(el.acr); }
    const token = (el.acrToken = (el.acrToken || 0) + 1);
    acrStatus(car, skin).then(s => {
      if (token !== el.acrToken) return;
      el.acr.load('/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/', s.frames || [], Object.assign({}, s.meta || {}, { video: s.video, decor: s.decor }), s.v);
    }).catch(() => {});
    return;
  }
  el.classList.remove('acr-mode');
  el.acrToken = (el.acrToken || 0) + 1;
  // si le modele 3D est protege ou illisible : photo de la livree a la place
  el.style.backgroundImage = '';
  el.dataset.fallback = '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin || '') + '/preview.jpg';
  el.ready.then(c => c.show(car, skin));
}

// Vignette carree d'un casque (rendu 3D fige, prepare quand la vignette devient visible)
function helmetTile(family, src, label, selected, onclick, mineFlag) {
  const pic = h('div', { class: 'ht-pic' + (family ? ' loading' : ' none') }, family ? h('i') : h('span', null, '↺'));
  const el = h('div', { class: 'helm-tile' + (selected ? ' sel' : ''), title: label, onclick }, pic, h('small', null, mineFlag ? h('b', { class: 'red' }, 'TON CASQUE') : label), selected ? h('span', { class: 'ht-ok' }, '✓') : null);
  if (family && src) {
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      whenShowroom().then(SR => SR.helmetThumb(family, src)).then(url => {
        pic.classList.remove('loading');
        if (url) { pic.innerHTML = ''; pic.append(h('img', { src: url, alt: label })); } else { pic.innerHTML = ''; pic.classList.add('none'); pic.append(h('span', null, '?')); }
      });
    });
    setTimeout(() => io.observe(el), 0);
  }
  return el;
}

// bouton « Vue 3D / Photo » en haut a droite d'une vue (meme fonction que dans le showroom)
function viewToggle(v) {
  v.prefer2d = true;
  return bouton3d(v, 'sr-toggle', '📷 Photo', '🧊 Vue 3D');
}
