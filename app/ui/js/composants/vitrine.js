'use strict';
// Vitrine : la photo de ta voiture et le circuit de ta prochaine course dans la moitie basse des ecrans courts
// (Reglages, premieres etapes d'une carriere). Elle prend seulement la place libre, sans rien pousser.
const VITRINE_PAGES = /^#\/(reglages|volant|categories|carriere|ecurie|championnat|rapide|(endurance|gt)\/nouvelle)(\/|$)/;
const VITRINE_MIN = 210; // moins haut que ca : rien
const VITRINE_KO = new Set(); // images absentes, a ne pas redemander

// derniere partie de cette categorie, sinon la derniere partie ; sinon la voiture d'une saison installee
function vitrineChoix(st, cat) {
  const L = (st.saves || []).filter(s => (s.preview || (s.card && s.card.preview)));
  const s = L.find(x => (LEVEL_CAT[x.card && x.card.level] || 'f1') === cat) || (cat ? null : L[0]);
  if (s) return { img: s.preview || s.card.preview, k: 'Ta voiture', t: s.card.team || s.name, d: s.card.season || '' };
  const p = cat === 'f1' || !cat ? (st.packs || []).find(x => x.preview) : ((st.juniors || []).find(j => LEVEL_CAT[j.level] === cat) || { variants: [] }).variants.find(x => x.preview);
  return p ? { img: p.preview, k: 'Dans ton garage', t: p.carName || p.label, d: '' } : null;
}
function vitrineOff(v) { v.querySelectorAll('.vitrine').forEach(x => x.remove()); }
function vitrinePose(v) {
  vitrineOff(v);
  const hs = location.hash || '#/', fa = footBar(v);
  if (!VITRINE_PAGES.test(hs) || !fa || !STATE) return;
  const z = parseFloat(document.getElementById('app').style.zoom) || 1, box = v.getBoundingClientRect();
  let bas = 0;
  for (const e of v.querySelectorAll('*')) { if ((e.firstElementChild && !e.matches('.panel, .card, .form, table')) || fa.contains(e) || e.offsetParent === null) continue; bas = Math.max(bas, e.getBoundingClientRect().bottom); }
  const haut = (fa.getBoundingClientRect().top - bas) / z - 44;
  if (haut < VITRINE_MIN) return;
  const c = vitrineChoix(STATE, /^#\/(reglages|volant|categories)/.test(hs) ? null : pageCat());
  if (!c || VITRINE_KO.has(c.img)) return;
  const im = h('img', { src: c.img, alt: '', onerror: () => { VITRINE_KO.add(c.img); vitrineOff(v); } });
  v.append(h('div', { class: 'vitrine', 'aria-hidden': 'true', style: { top: (bas - box.top) / z + v.scrollTop + 22 + 'px', height: Math.min(haut, 460) + 'px' } },
    h('div', { class: 'vt-t' }, h('span', null, c.k), h('b', null, c.t), c.d && c.d !== c.t ? h('small', null, c.d) : null), im));
}
