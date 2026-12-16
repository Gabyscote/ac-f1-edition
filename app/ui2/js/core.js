// Outils communs de la nouvelle interface : appels au moteur, creation d'elements, icones, petits formats
export const api = {
  async get(p) { const r = await fetch('/api' + p); const j = await r.json().catch(() => ({})); if (!r.ok || (j && j.error)) throw new Error((j && j.error) || 'Erreur ' + r.status); return j; },
  async post(p, b) {
    const r = await fetch('/api' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok || (j && j.error)) throw new Error((j && j.error) || 'Erreur ' + r.status); return j;
  },
};

// h('div', { class: 'x', onclick }, enfants...) ; le texte est toujours echappe (jamais d'innerHTML avec des donnees)
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'svg') el.innerHTML = v; // icones dessinees ici, jamais du contenu
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(4)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

const P = {
  home: '<path d="M4 11.5 12 5l8 6.5V20H4z"/><path d="M9.5 20v-5h5v5"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h13l-2.5 4L18 12H5"/>',
  book: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  back: '<path d="M14.5 5 8 12l6.5 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  old: '<rect x="4" y="5" width="16" height="12" rx="1.5"/><path d="M9 20h6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
export const icon = (n, s = 20) => h('span', { 'aria-hidden': 'true', style: { display: 'inline-flex' },
  svg: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (P[n] || '') + '</svg>' });

export function toast(msg, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg);
  document.body.append(t); setTimeout(() => t.remove(), bad ? 7000 : 3500);
}
export async function guard(fn) { try { return await fn(); } catch (e) { toast(e.message || String(e), true); console.error(e); return null; } }

export const CAT_COLORS = { f1: '#e10600', monoplaces: '#00a3e0', endurance: '#0a7cff' };
export function setCat(cat) { document.documentElement.dataset.cat = cat || 'f1'; }
export function view(...nodes) { const v = document.getElementById('view'); v.replaceChildren(h('div', { class: 'page' }, ...nodes)); v.focus({ preventScroll: true }); window.scrollTo(0, 0); }
export function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'à l\'instant'; if (m < 60) return 'il y a ' + m + ' min';
  const hh = Math.round(m / 60); if (hh < 24) return 'il y a ' + hh + ' h';
  const d = Math.round(hh / 24); return d < 30 ? 'il y a ' + d + ' j' : new Date(ts).toLocaleDateString('fr-FR');
}
export const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
// lien vers l'ancienne interface (toujours disponible)
export const legacy = hash => '/' + (hash || '#/');
