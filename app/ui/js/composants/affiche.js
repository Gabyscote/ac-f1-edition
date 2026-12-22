'use strict';
// Affiche de fin de saison : une image 1080 x 1350 avec la photo de la voiture, la place au championnat et chaque course.

const PO = { w: 1080, h: 1350, m: 64 };
const posterRank = s => s.champion ? 'Champion' : s.pos ? s.pos + (s.pos === 1 ? 'er' : 'e') + (s.of ? ' sur ' + s.of : '') : '';
// une image, ou null si elle n'existe pas
const posterImg = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const posterCode = c => c && c.length === 2 ? ISO3[c] : c;
function posterRgb(hex) { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || ''); return m ? [1, 2, 3].map(i => parseInt(m[i], 16)) : [225, 6, 0]; }
const posterLum = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

async function drawPoster(s, pilot) {
  const cv = h('canvas', { width: PO.w, height: PO.h }), g = cv.getContext('2d');
  await Promise.all([document.fonts.load('700 40px Arch'), document.fonts.load('500 40px Arch')]).catch(() => {});
  let photo = null;
  for (const u of s.photos || []) if ((photo = await posterImg(u))) break;
  const races = (s.races || []).slice(0, 30), flags = {};
  await Promise.all([...new Set(races.map(r => posterCode(r.flag)).filter(Boolean))].map(async c => { flags[c] = await posterImg('/img/flag/' + c); }));

  // couleur de l'ecurie : telle quelle en haut, eclaircie si besoin pour rester lisible sur le fond sombre
  const rgb = posterRgb(s.color), team = 'rgb(' + rgb + ')', onTeam = posterLum(rgb) > 0.55 ? '#0b0c10' : '#fff';
  let lit = rgb; while (posterLum(lit) < 0.25) lit = lit.map(v => v + (255 - v) * 0.15);
  const accent = 'rgb(' + lit.map(Math.round) + ')';
  const { w: W, h: H, m: M } = PO;
  // texte sur une ligne, reduit s'il depasse la largeur
  const text = (t, x, y, size, o) => {
    o = Object.assign({ color: '#fff', weight: 700, max: W - 2 * M, align: 'left' }, o);
    const font = z => o.weight + ' ' + z + 'px Arch, Bahnschrift, "Segoe UI", sans-serif';
    g.font = font(size);
    const wide = g.measureText(t).width;
    if (wide > o.max) g.font = font(Math.floor(size * o.max / wide));
    g.fillStyle = o.color; g.textAlign = o.align; g.textBaseline = 'alphabetic';
    g.fillText(t, x, y);
  };

  g.fillStyle = '#0b0c10'; g.fillRect(0, 0, W, H);
  g.fillStyle = team; g.fillRect(0, 0, W, 480);
  const cat = catById(s.cat) || {};
  text((cat.name || '') + (s.clsLabel && s.clsLabel !== cat.name ? ' · ' + s.clsLabel : ''), M, 84, 30, { color: onTeam, max: 640 });
  text('AC Paddock', W - M, 84, 30, { color: onTeam, align: 'right', weight: 500 });
  // l'annee sur toute la largeur
  g.font = '700 300px Arch, Bahnschrift, sans-serif';
  const year = String(s.year || ''), yw = g.measureText(year).width || 1, ys = Math.min(400, 300 * (W - 2 * M) / yw);
  text(year, W / 2, 116 + ys * 0.72, ys, { color: onTeam, align: 'center', max: W });

  // photo de la voiture : bord du haut en biais
  const py = Math.round(150 + ys * 0.72), ph = 860 - py;
  g.save(); g.beginPath(); g.moveTo(0, py + 34); g.lineTo(W, py - 6); g.lineTo(W, py + ph); g.lineTo(0, py + ph); g.closePath(); g.clip();
  g.fillStyle = '#15171d'; g.fillRect(0, py - 10, W, ph + 10);
  if (photo) {
    const k = Math.max(W / photo.naturalWidth, (ph + 10) / photo.naturalHeight), iw = photo.naturalWidth * k, ih = photo.naturalHeight * k;
    g.drawImage(photo, (W - iw) / 2, py - 10 + (ph + 10 - ih) / 2, iw, ih);
  } else text(String(pilot.number == null ? '' : pilot.number), W / 2, py + ph * 0.78, ph * 0.8, { color: accent, align: 'center' });
  // le bas de la photo se fond dans l'affiche
  const fade = g.createLinearGradient(0, py + ph - 140, 0, py + ph); fade.addColorStop(0, 'rgba(11,12,16,0)'); fade.addColorStop(1, '#0b0c10');
  g.fillStyle = fade; g.fillRect(0, py + ph - 140, W, 141);
  g.restore();

  // resultat et pilote
  const rank = s.champion ? 'Champion' : (s.pos || '–') + (s.pos === 1 ? 'er' : 'e') + ' du championnat';
  text(rank, M, 958, s.champion ? 128 : 92, { color: accent });
  text(pilot.name || '', M, 1036, 40, { max: 640 });
  text(s.team || '', W - M, 1036, 30, { color: '#b9bdc7', align: 'right', weight: 500, max: 290 });

  // chiffres
  const nb = (n, one, many) => [String(n).replace('.', ','), n > 1 ? many : one];
  const st = [nb(s.wins, 'victoire', 'victoires'), nb(s.podiums, 'podium', 'podiums'), nb(s.poles, 'pole', 'poles'), nb(s.points, 'point', 'points')];
  const sw = (W - 2 * M) / 4;
  st.forEach(([v, l], i) => { text(v, M + i * sw, 1126, 66, { max: sw - 16 }); text(l, M + i * sw, 1158, 24, { color: '#b9bdc7', weight: 500 }); });

  // chaque course : drapeau et place
  const n = races.length;
  if (n) {
    const rows = n > 10 ? 2 : 1, cols = Math.ceil(n / rows), gap = 8, cw = Math.min(160, (W - 2 * M - gap * (cols - 1)) / cols), ch = rows > 1 ? 52 : 64;
    races.forEach((r, i) => {
      const x = M + (i % cols) * (cw + gap), y = 1192 + Math.floor(i / cols) * (ch + gap);
      const won = !r.dnf && r.pos === 1, pod = !r.dnf && r.pos <= 3;
      g.fillStyle = won ? accent : pod ? '#f4f5f7' : '#1d2028'; g.fillRect(x, y, cw, ch);
      const ink = won ? (posterLum(lit) > 0.45 ? '#0b0c10' : '#fff') : pod ? '#0b0c10' : r.dnf ? '#8b919d' : '#f4f5f7';
      const c = posterCode(r.flag), f = flags[c], fw = Math.min(30, cw * 0.36), z = Math.min(26, cw * 0.32);
      if (f) g.drawImage(f, x + 6, y + (ch - fw * 0.66) / 2, fw, fw * 0.66);
      else if (c) text(c, x + 6, y + ch / 2 + 5, 14, { color: ink, weight: 500, max: fw });
      text(r.dnf ? 'AB' : 'P' + r.pos, x + cw - 7, y + ch / 2 + z * 0.36, z, { color: ink, align: 'right', max: cw - fw - 16 });
    });
  }
  return cv;
}

const posterBlob = cv => new Promise((ok, ko) => cv.toBlob(b => b ? ok(b) : ko(new Error('Image impossible à créer')), 'image/png'));
function posterModal(s, pilot) {
  document.querySelectorAll('.po-ov').forEach(x => x.remove());
  const ov = h('div', { class: 'overlay po-ov', onclick: e => { if (e.target === ov) ov.remove(); } });
  const pic = h('div', { class: 'po-pic' }), save = h('button', { class: 'btn pri', disabled: true }, 'Enregistrer l\'image'), copy = h('button', { class: 'btn', disabled: true }, 'Copier l\'image'), info = h('div', { class: 'muted small po-info' });
  const folder = h('button', { class: 'btn', onclick: () => safe(() => API.post('/v2/affiche/ouvrir', {})) }, 'Ouvrir le dossier');
  ov.append(h('div', { class: 'modal po-m' }, pic, h('div', { class: 'po-side' },
    h('h2', null, s.label), h('div', { class: 'muted' }, [posterRank(s), s.team].filter(Boolean).join(' · ')),
    h('p', null, 'Garde l\'affiche de ta saison, ou copie-la pour la coller dans une conversation avec tes potes.'),
    save, copy, info, h('div', { class: 'grow' }), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer'))));
  document.body.append(ov);
  safe(async () => {
    const cv = await drawPoster(s, pilot);
    pic.append(cv); save.disabled = copy.disabled = false;
    save.onclick = () => safe(async () => {
      const r = await API.req('/v2/affiche?nom=' + encodeURIComponent([s.label, pilot.name, s.id.split(':').slice(1).join(' ')].join(' ')), { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: await posterBlob(cv) });
      const j = await r.json(); if (j.error) throw new Error(j.error);
      FX.play('ok'); info.textContent = 'Enregistrée : ' + j.file; if (!folder.isConnected) copy.after(folder);
    });
    copy.onclick = () => safe(async () => {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': posterBlob(cv) })]); } catch (e) { throw new Error('La copie n\'a pas marché. Enregistre l\'image, puis envoie le fichier.'); }
      FX.play('ok'); info.textContent = 'Copiée : colle-la avec Ctrl + V.';
    });
  });
}
// affiche d'une partie : une saison precise (id), sinon la derniere terminee
function openPoster(save, id) {
  FX.play('select');
  return safe(async () => {
    const d = await API.get('/v2/saisons?partie=' + encodeURIComponent(save));
    const s = id ? d.list.find(x => x.id === id) : d.list[0];
    if (!s) throw new Error('Cette saison n\'a pas été gardée en entier : pas d\'affiche possible.');
    posterModal(s, d.pilot);
  });
}
