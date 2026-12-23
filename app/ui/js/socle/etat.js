'use strict';
// Etat du launcher (STATE, relu par loadState) et couleur du menu.

// interface legere (Reglages) : ni flou derriere les panneaux, ni fonds animes, ni animations d'entree
function applyLite(on) { document.body.classList.toggle('lite', !!on); }
try { applyLite(localStorage.getItem('acp_lite') === '1'); } catch (e) { /* */ }
const directLaunch = () => !!(STATE && STATE.settings && STATE.settings.launchMethod === 'direct');
const quiLance = () => (directLaunch() ? 'Assetto Corsa' : 'Content Manager'); // qui s'ouvre au lancement d'une course
async function loadState() {
  STATE = await API.get('/state');
  applyLite(STATE.settings && STATE.settings.lite);
  try { localStorage.setItem('acp_lite', STATE.settings && STATE.settings.lite ? '1' : '0'); } catch (e) { /* */ }
  const p = STATE.profile;
  $('#pnum').textContent = p.number || '';
  $('#pname').textContent = p.name;
  // Content Manager : on n'en parle que s'il manque
  $('#cmchip').hidden = !!STATE.cm;
  $('#stLeft').textContent = STATE.stats ? (STATE.stats.cars + ' voitures · ' + STATE.stats.tracks + ' circuits') : 'Analyse du contenu…';
  $('#stLeft').title = STATE.stats ? STATE.packs.length + ' saisons F1 détectées · ' + STATE.juniors.filter(j => !j.hidden).length + ' autres championnats' : '';
  const lastCareer = (STATE.saves || []).filter(x => x.type === 'career' && x.card).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0];
  if ($('#psub')) $('#psub').textContent = lastCareer && lastCareer.card.team ? lastCareer.card.team : (NATS[p.nat] || 'Mon pilote');
  try { FX.init(); FX.setVolumes((STATE.settings.musicVol != null ? STATE.settings.musicVol : 35) / 100, (STATE.settings.sfxVol != null ? STATE.settings.sfxVol : 60) / 100); PAD.setMaps(STATE.settings.pad || {}); } catch (e) { /* audio indisponible */ }
  refreshAcr();
  $('#stRight').textContent = 'v' + STATE.version;
  $('#stRight').title = 'Lancement ' + (directLaunch() ? 'direct, sans Content Manager' : 'par Content Manager');
  return STATE;
}

// ------------------------------------------------------------------ couleur du menu = couleur de ton ecurie
// (couleur ajustee pour rester lisible : ni trop sombre, ni trop claire pour du texte blanc)
function teamTheme(hex) {
  const root = document.documentElement.style;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  const bs = document.body && document.body.style;
  if (!m) { root.removeProperty('--red'); root.removeProperty('--red2'); root.removeProperty('--team-glow'); if (bs) { bs.removeProperty('--scene'); bs.removeProperty('--scene2'); } return; }
  let r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, ss = 0, l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; ss = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
  const hsl = (h, s2, l2) => 'hsl(' + Math.round(h * 360) + ', ' + Math.round(s2 * 100) + '%, ' + Math.round(l2 * 100) + '%)';
  const grey = ss < 0.18; // ecuries blanches / grises / noires : un gris acier lisible
  const s1 = grey ? 0.08 : Math.max(0.6, ss), l1 = Math.min(hh > 0.63 && hh < 0.8 ? 0.63 : 0.5, Math.max(0.4, l)); // un violet assombri vire au bleu electrique : on le garde clair
  root.setProperty('--red', hsl(hh, s1, l1));
  root.setProperty('--red2', hsl(hh, s1, Math.min(0.62, l1 + 0.1)));
  root.setProperty('--team-glow', 'hsla(' + Math.round(hh * 360) + ', ' + Math.round(s1 * 100) + '%, ' + Math.round(l1 * 100) + '%, 0.18)');
  // fond anime : teinte de l'ecurie (au lieu de la teinte de chaque menu)
  if (bs) { bs.setProperty('--scene', hsl(hh, s1, Math.min(0.55, l1 + 0.05))); bs.setProperty('--scene2', hsl(hh, grey ? 0.05 : 0.45, 0.07)); }
  try { localStorage.setItem('f1e_theme', hex); } catch (e) { /* */ }
}
try { const t = localStorage.getItem('f1e_theme'); if (t) teamTheme(t); } catch (e) { /* */ }
