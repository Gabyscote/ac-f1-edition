// Fonds des menus, sobres (choix de gaby, 16/12) : rien de dessine a la main, juste de la lumiere et de la typo.
//  - studio  : fond tres sombre, halo et fines lignes a la couleur de la categorie, grand sigle en filigrane, un reflet qui passe
//  - circuit : le trace de la prochaine course (outline.png du circuit dans AC) en neon, une lumiere qui le parcourt
//  - livery  : grandes bandes diagonales aux couleurs de ton ecurie, ton numero en filigrane (dans une partie)
// window.CatBg.mount(el, catId, color, opts) -> { ready, stop() }. Tout est en CSS (calques composes par la carte graphique).
(function () {
  const SIGLE = { f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE', classic: 'F1', endurance: 'WEC', gt: 'GT3' };
  const d = (cls, style, txt) => { const e = document.createElement('div'); e.className = cls; if (style) for (const [k, v] of Object.entries(style)) k.startsWith('--') ? e.style.setProperty(k, v) : (e.style[k] = v); if (txt) e.textContent = txt; return e; };
  function mount(el, id, color, o) {
    o = o || {};
    const col = o.color || color || '#e10600';
    const root = d('sb sb-' + (o.mode || 'studio'), { '--c': col, '--c2': o.color2 || '#ffffff' });
    root.append(d('sb-base'), d('sb-halo'), d('sb-lines'), d('sb-sweep'));
    if (o.mode === 'livery') {
      root.append(d('sb-band b1'), d('sb-band b2'), d('sb-band b3'), d('sb-fade'), d('sb-big', null, o.number ? '#' + o.number : (SIGLE[id] || '')));
    } else {
      root.append(d('sb-big', null, SIGLE[id] || ''));
    }
    let ready = Promise.resolve();
    if (o.mode === 'circuit' && o.outline) {
      // le trace : une image en masque (l'outline.png d'AC), en couleur avec un halo, et une lumiere qui le parcourt
      const url = 'url("' + o.outline + '")';
      const trk = d('sb-track');
      const glow = d('sb-tl glow', { maskImage: url, webkitMaskImage: url });
      const line = d('sb-tl line', { maskImage: url, webkitMaskImage: url });
      trk.append(glow, line);
      if (o.label) trk.append(d('sb-cap', null, o.label));
      root.append(trk);
      // n'affiche le trace qu'une fois l'image chargee (sinon rien : le circuit n'a pas d'outline.png)
      ready = new Promise(res => {
        const im = new Image();
        im.onload = () => { trk.classList.add('ok'); res(); };
        im.onerror = () => { trk.remove(); res(); };
        im.src = o.outline;
        setTimeout(res, 1500);
      });
    }
    root.append(d('sb-vg'));
    el.append(root);
    return { ready, stop() { root.remove(); } };
  }
  window.CatBg = { mount };
})();
