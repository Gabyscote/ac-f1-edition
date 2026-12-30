'use strict';
// Recherche dans les canaux Telegram et classement des resultats, sans IA payante :
//  - canaux publics : page web publique https://t.me/s/<canal>?q=<recherche> (aucun compte) ;
//  - canaux prives : via le compte de l'utilisateur (worker.js / Telethon), memes lignes en sortie.
// Le classement est un score par mots-cles (nom du fichier, texte du message, annee, studio, vues, date…)
// avec les raisons affichees a cote de chaque resultat.
const U = require('../util');
const { studio } = require('../categories/finder');

const norm = t => U.stripAccents(String(t || '')).toLowerCase();
const ARCHIVE = /\.(zip|rar|7z)$/i;
const STOP = new Set(['mod', 'mods', 'assetto', 'corsa', 'ac', 'de', 'du', 'la', 'le', 'les', 'des', 'the', 'for', 'pour', 'and', 'et', 'with', 'avec', 'download', 'telecharger']);
const TRACK_WORDS = /\b(track|tracks|circuit|circuits|piste|layout|ring|raceway|speedway|autodromo|circuito|motorsport park|kart)\b/;
const CAR_WORDS = /\b(car|cars|voiture|voitures|f1|formula|formule|gt3|gt4|gte|lmp\d?|hypercar|lmh|lmdh|dtm|indy|rally|drift)\b/;
const PAID = /\b(patreon|paid|payant|early access|acces anticipe|buy|acheter|shop|boutique|gumroad|payhip|ko-?fi|sellfy)\b|€|\$\s?\d/;
// hebergeurs que le launcher sait telecharger directement (fetch.js), les autres s'ouvrent dans le navigateur
const HOSTS = [
  [/(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$/, 'Google Drive', true],
  [/(^|\.)mediafire\.com$/, 'MediaFire', true],
  [/(^|\.)dropbox\.com$|(^|\.)dropboxusercontent\.com$/, 'Dropbox', true],
  [/(^|\.)pixeldrain\.com$/, 'Pixeldrain', true],
  [/(^|\.)github\.com$|(^|\.)githubusercontent\.com$/, 'GitHub', true],
  [/(^|\.)mega\.nz$|(^|\.)mega\.co\.nz$/, 'MEGA', false],
  [/(^|\.)gofile\.io$/, 'Gofile', false],
  [/(^|\.)patreon\.com$/, 'Patreon', false, 'shop'],
  [/(^|\.)gumroad\.com$|(^|\.)payhip\.com$|(^|\.)ko-fi\.com$|(^|\.)sellfy\.store$|(^|\.)buymeacoffee\.com$|(^|\.)itch\.io$/, null, false, 'shop'],
  [/(^|\.)racedepartment\.com$|(^|\.)overtake\.gg$/, 'OverTake', false],
  [/(^|\.)sharemods\.com$|(^|\.)modsfire\.com$|(^|\.)workupload\.com$|(^|\.)1fichier\.com$/, null, false],
];
function linkInfo(u) {
  let url; try { url = new URL(u); } catch (e) { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (/(^|\.)t\.me$|(^|\.)telegram\.(me|org)$/.test(host)) return null;
  for (const [re, name, direct, shop] of HOSTS) if (re.test(host)) return { url: u, host: name || host.replace(/^www\./, ''), direct, shop: shop === 'shop' };
  const file = ARCHIVE.test(url.pathname);
  return { url: u, host: host.replace(/^www\./, ''), direct: file, file };
}

// ---------------------------------------------------------------- page publique t.me/s/<canal>
const decode = s => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, '\'').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).trim();
function sizeOf(t) {
  const m = /([\d.,]+)\s*(KB|MB|GB|Ko|Mo|Go|B)\b/i.exec(t || '');
  if (!m) return 0;
  const v = parseFloat(m[1].replace(',', '.'));
  const u = m[2].toUpperCase()[0];
  return Math.round(v * (u === 'G' ? 1024 ** 3 : u === 'M' ? 1024 ** 2 : u === 'K' ? 1024 : 1));
}
function viewsOf(t) {
  const m = /([\d.,]+)\s*([KM]?)/i.exec(t || '');
  if (!m) return 0;
  return Math.round(parseFloat(m[1].replace(',', '.')) * (m[2].toUpperCase() === 'M' ? 1e6 : m[2].toUpperCase() === 'K' ? 1e3 : 1));
}
// une ligne par message de la page publique (meme forme que tg_worker.py)
function parsePublic(html, channel) {
  const rows = [];
  const title = decode((/<meta property="og:title" content="([^"]*)"/.exec(html) || [])[1] || '') || channel;
  const parts = String(html || '').split(/<div class="tgme_widget_message_wrap/).slice(1);
  for (const p of parts) {
    const post = /data-post="([^"]+)"/.exec(p);
    if (!post) continue;
    const [chan, id] = post[1].split('/');
    const textM = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(p);
    const textHtml = textM ? textM[1] : '';
    const links = [];
    const re = /href="(https?:\/\/[^"]+)"/g; let m;
    while ((m = re.exec(textHtml))) links.push(decode(m[1]));
    const docT = /tgme_widget_message_document_title[^>]*>([\s\S]*?)<\/div>/.exec(p);
    const docX = /tgme_widget_message_document_extra[^>]*>([\s\S]*?)<\/div>/.exec(p);
    const views = /tgme_widget_message_views">([^<]*)</.exec(p);
    const date = /<time datetime="([^"]+)"/.exec(p);
    rows.push({ channel: '@' + chan, channelTitle: title, id: +id, date: date ? date[1] : null, text: decode(textHtml).slice(0, 1500),
      views: views ? viewsOf(views[1]) : 0, file: docT ? { name: decode(docT[1]), size: sizeOf(docX && decode(docX[1])), mime: '' } : null,
      links: Array.from(new Set(links)).slice(0, 12), url: 'https://t.me/' + chan + '/' + id, public: true });
  }
  return rows;
}
// nom de canal public a partir de ce que l'utilisateur colle (@nom, t.me/nom, https://t.me/s/nom)
function publicName(ref) {
  const s = String(ref || '').trim().replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\/(s\/)?/i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[A-Za-z][\w]{3,31}$/.test(s) ? s : null;
}
function fetchText(url, timeout) {
  const https = require('https');
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr,en' }, timeout: timeout || 15000 }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(fetchText(new URL(res.headers.location, url).href, timeout)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const parts = []; let n = 0;
      res.on('data', c => { parts.push(c); n += c.length; if (n > 4e6) req.destroy(); });
      res.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    });
    req.on('timeout', () => req.destroy(new Error('délai dépassé')));
    req.on('error', reject);
  });
}
async function searchPublic(channels, q, get) {
  get = get || fetchText;
  const rows = [], errors = [];
  await Promise.all(channels.map(async ref => {
    const name = publicName(ref);
    if (!name) { errors.push({ channel: ref, error: 'Canal privé : connecte ton compte Telegram pour le lire' }); return; }
    try {
      const html = await get('https://t.me/s/' + name + (q ? '?q=' + encodeURIComponent(q) : ''));
      if (!/tgme_channel_info|tgme_widget_message/.test(html)) { errors.push({ channel: ref, error: 'Canal introuvable ou sans aperçu public' }); return; }
      let r = parsePublic(html, name);
      // recherche stricte de Telegram : si rien, on retente avec le mot le plus long
      const words = String(q || '').split(/\s+/).filter(w => w.length > 2).sort((a, b) => b.length - a.length);
      if (!r.length && words[0] && words[0] !== String(q).trim()) r = parsePublic(await get('https://t.me/s/' + name + '?q=' + encodeURIComponent(words[0])), name);
      rows.push(...r);
    } catch (e) { errors.push({ channel: ref, error: e.message }); }
  }));
  return { rows, errors };
}

// ---------------------------------------------------------------- classement
function queryInfo(q) {
  const nq = norm(q);
  const years = (nq.match(/\b(19|20)\d\d\b/g) || []).map(Number);
  const words = nq.replace(/\b(19|20)\d\d\b/g, ' ').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w)));
  return { nq, years, words, wantTrack: TRACK_WORDS.test(nq), wantExt: EXT_WORDS.test(nq), wantPure: PURE_WORDS.test(nq), wantFilter: FILTER_WORDS.test(nq), wantSkin: /\b(skin|skins|livery|liveries|livree|livrees)\b/.test(nq) };
}
// devine si un resultat est une voiture ou un circuit
const EXT_WORDS = /\b(layouts?|extension|extensions|add ?-?on|addon|update|maj|mise a jour|patch|fix|hotfix|config|csp|vao|lights?|track ?config|reverse)\b/;
// Pure (meteo/lumiere CSP de Peter Boese) et filtres de post-traitement (ppfilters)
const FILTER_WORDS = /\b(pp ?filters?|ppfilter|filtres?|filters?|preset ?pp|post ?process(ing)?)\b/;
const PURE_WORDS = /(^|[^a-z])pure([^a-z]|$)/;
function verOf(fname, text) {
  const m = /(?:^|[^a-z0-9])v?(\d+(?:\.\d+){1,3})(?![\d.])/.exec(norm(fname).replace(/\.(zip|rar|7z|ini)$/, '').replace(/[_+-]+/g, ' ')) || /pure\s*v?(\d+(?:\.\d+){1,3})/.exec(norm(text));
  return m ? m[1] : null;
}
// noms de circuits (calendrier du launcher + circuits courants) : « Las Vegas F1 2026 Extension 4.0 » est un circuit
const CIRCUIT_NAMES = (() => {
  const set = new Set(['monza', 'spa', 'francorchamps', 'silverstone', 'interlagos', 'las vegas', 'vegas', 'losail', 'lusail', 'qatar', 'abu dhabi', 'yas marina', 'mexico', 'hermanos rodriguez',
    'suzuka', 'imola', 'monaco', 'baku', 'jeddah', 'bahrain', 'sakhir', 'melbourne', 'albert park', 'shanghai', 'miami', 'zandvoort', 'hungaroring', 'red bull ring', 'spielberg', 'barcelona',
    'catalunya', 'montreal', 'gilles villeneuve', 'singapore', 'marina bay', 'austin', 'cota', 'americas', 'le mans', 'sarthe', 'nurburgring', 'nordschleife', 'daytona', 'sebring', 'fuji',
    'portimao', 'algarve', 'mugello', 'paul ricard', 'castellet', 'hockenheim', 'sepang', 'istanbul', 'sochi', 'kyalami', 'madrid', 'madring', 'valencia', 'brands hatch', 'laguna seca',
    'watkins glen', 'bathurst', 'mount panorama', 'estoril', 'jerez', 'magny cours', 'donington', 'road america', 'road atlanta', 'indianapolis', 'long beach', 'adelaide', 'buenos aires', 'mosport']);
  try { for (const [id, c] of Object.entries(require('../donnees/circuits').CIRCUITS)) { set.add(norm(id).replace(/_/g, ' ')); if (c.name) set.add(norm(c.name)); } } catch (e) { /* */ }
  return Array.from(set).filter(w => w.length > 2);
})();
// nom de circuit present dans le texte (le plus long d'abord : « red bull ring » avant « red bull »)
const CIRCUIT_RES = CIRCUIT_NAMES.slice().sort((x, y) => y.length - x.length).map(n => [n, new RegExp('(^|[^a-z])' + n.replace(/ /g, '[ _-]?') + '([^a-z]|$)')]);
function circuitIn(t) { for (const [n, re] of CIRCUIT_RES) if (re.test(t)) return n; return null; }
const hasCircuit = t => circuitIn(t) != null;
const EXT_STRONG = /\b(extension|extensions|layouts?|track ?config|vao)\b/;
const EXT_SOFT = /\b(add ?-?on|addon|update|maj|mise a jour|patch|fix|hotfix|reverse|preview)\b/;
const CAR_STRONG = /\b(cars?|voitures?|season|saison|grid|grille|car ?pack|physics|physique)\b/;
const BRANDS = /\b(ferrari|mclaren|mercedes|williams|renault|alpine|aston ?martin|sauber|haas|toyota|porsche|bmw|audi|lotus|jordan|minardi|honda|cadillac|peugeot|lamborghini|bugatti|maserati|ligier|oreca|dallara|tatuus|brabham|tyrrell|benetton|arrows|super aguri|spyker|force india|racing point|alphatauri|toro rosso|ford|chevrolet|corvette|nissan|mazda|hyundai|acura|lexus|glickenhaus|vanwall|isotta|alfa romeo|bentley|red bull racing)\b/;
const SERIES = /\b(f[1-4]|formula|formule|gt[34]|gte|lmp ?\d?|hypercar|lmh|lmdh|dtm|indy(car)?|wec|imsa)\b/;
const SKIN = /\b(skins?|livery|liveries|livrees?|helmet|casque)\b/;
// classement strict : un resultat n'est « circuit » ou « voiture » que si les indices sont nets, sinon « autre »
function classify(head, full) {
  const circ = circuitIn(head);
  const rest = circ ? head.replace(CIRCUIT_RES.find(x => x[0] === circ)[1], ' ') : head;
  let track = 0, car = 0;
  if (TRACK_WORDS.test(head)) track += 3; else if (TRACK_WORDS.test(full)) track += 1;
  if (circ) track += 3;
  if (CAR_STRONG.test(rest)) car += 3;
  if (BRANDS.test(rest)) car += 2;
  // code de modele (r25, mp4 20, f2005, fw27, sf25…), pas « 24h » ni une annee
  const model = rest.replace(/\b\d+h\b/g, ' ').match(/\b[a-z]{1,4} ?\d{2,4}[a-z]?\b/g) || [];
  if (model.some(m => !/^[a-z]{1,4} ?(19|20)\d\d$/.test(m) && !/^v ?\d/.test(m))) car += 1;
  if (SERIES.test(rest)) car += 1;
  if (SKIN.test(head) && !/\b(cars?|voitures?|car ?pack)\b/.test(head)) return 'skin';
  if (track >= 3 && track > car) return EXT_STRONG.test(head) || EXT_SOFT.test(head) ? 'trackext' : 'track';
  if (EXT_STRONG.test(head) && circ && !CAR_STRONG.test(rest)) return 'trackext';
  if (car >= 1) return 'car';
  if (EXT_STRONG.test(head) && TRACK_WORDS.test(full)) return 'trackext';
  return 'other';
}
function kindOf(text, fname) {
  const f = norm(fname).replace(/\.(zip|rar|7z|ini)$/, '').replace(/[_.+-]+/g, ' ');
  const head = f + ' ' + norm(text).split('\n')[0];
  if (FILTER_WORDS.test(f) || (FILTER_WORDS.test(head) && !/\bcars?\b|\btracks?\b/.test(head))) return 'filter';
  if (PURE_WORDS.test(head) && /weather|meteo|csp|planner|lighting|lumiere|\bv?\d+\.\d+|pure$|^pure /.test(head)) return 'pure';
  return classify(head, norm(fname + ' ' + text));
}
// circuit de base d'une extension (« Abu Dhabi CHQ F1 2026 Extension 5.0 » -> abu dhabi, chq)
function baseOf(title) {
  const t = norm(title).replace(/[_.+-]+/g, ' ');
  const circ = circuitIn(t);
  if (!circ) return null;
  const maker = (/\b(chq|acu|fn|rt|vrc|ks|lilski|f1r|ddm|legion|asr|rss)\b/.exec(t) || [])[1] || null;
  return { circuit: circ, maker, query: circ + (maker ? ' ' + maker : '') };
}
// un mot de la recherche ; « f1 » trouve aussi « formula 1 », « formule 1 », « formula hybrid »…
const SYN = { f1: 'f1|formula ?1|formule ?1|formula hybrid|formula rss|formula ultra|gp', f2: 'f2|formula ?2|formule ?2|gp2', f3: 'f3|formula ?3|formule ?3|gp3', f4: 'f4|formula ?4|formule ?4' };
function wordRe(w) {
  const alt = SYN[w] || w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])(' + alt + ')($|[^a-z0-9])');
}
function score(row, qi) {
  const fname = norm(row.file && row.file.name).replace(/[_.+-]+/g, ' ');
  const text = norm(row.text);
  const all = fname + ' ' + text;
  const reasons = [];
  let s = 0;
  let hit = 0, softMiss = 0;
  for (const w of qi.words) {
    const re = wordRe(w);
    const inName = re.test(fname) || (w.length >= 4 && fname.includes(w));
    const inText = re.test(text);
    // mot de categorie (f1, gt3…) : souvent absent du nom du fichier (« renault_r25 »), peu penalise
    const soft = SYN[w] || /^(gt\d|lmp\d|lmh|lmdh|hypercar|indy|dtm)$/.test(w);
    if (inName) { s += 3; hit++; } else if (inText) { s += 2; hit++; } else if (soft) { s -= 1; softMiss++; } else s -= 3;
  }
  const need = qi.words.length - softMiss;
  if (qi.words.length && (need > 0 || hit)) { if (hit >= need && need > 0 || hit === qi.words.length) { s += 5; reasons.push('Tous les mots'); } else reasons.push(hit + '/' + qi.words.length + ' mots'); }
  if (qi.years.length) {
    const ys = (all.match(/\b(19|20)\d\d\b/g) || []).map(Number);
    if (ys.includes(qi.years[0])) { s += 4; reasons.push('Année ' + qi.years[0]); } else if (ys.length) s -= 4;
  }
  const links = (row.links || []).map(linkInfo).filter(Boolean);
  const direct = links.find(l => l.direct);
  if (row.file && ARCHIVE.test(row.file.name)) {
    s += 5; reasons.push('Archive ' + row.file.name.split('.').pop().toLowerCase() + (row.file.size ? ' · ' + human(row.file.size) : ''));
    if (row.file.size && row.file.size < 800 * 1024) { s -= 3; reasons.push('Très petit'); }
  } else if (row.file) { if (/\.ini$/i.test(row.file.name || '')) reasons.push('Fichier .ini'); else s -= 4; }
  else if (direct) { s += 3; reasons.push(direct.host); }
  else if (links.length) { s += 0.5; reasons.push(links[0].host); }
  else s -= 8; // rien a telecharger
  const st = studio(fname || text, row.text);
  if (st.reco) { s += 3; reasons.push('★ ' + st.name); }
  if (row.views) s += Math.min(3, Math.log10(row.views + 1) * 0.7);
  if (row.date) { const age = (Date.now() - Date.parse(row.date)) / (365 * 864e5); if (age >= 0) s += Math.max(0, 1.5 - age * 0.3); }
  if (/\b(update|maj|mise a jour|v\d+(\.\d+)+|fix(ed)?|final)\b/.test(all)) s += 0.5;
  // payant : pas de penalite, juste une etiquette et le lien de la boutique du createur
  const shop = links.find(l => l.shop);
  const paid = !!shop || PAID.test(text);
  if (paid) reasons.push('Payant');
  const kind = kindOf(row.text, row.file ? row.file.name : '');
  if (kind === 'skin' && !qi.wantSkin) s -= 2;
  if (qi.wantTrack && (kind === 'track' || kind === 'trackext')) s += 2;
  if (qi.wantTrack && kind === 'car') s -= 2;
  if (kind === 'other') s -= 1;
  if (qi.wantExt && kind === 'trackext') s += 2;
  if ((kind === 'pure' || kind === 'filter') && (qi.wantPure || qi.wantFilter)) s += 3;
  if (kind === 'skin' || kind === 'filter' || kind === 'pure') { /* pas de penalite « pas une voiture » */ }
  return { score: Math.round(s * 10) / 10, reasons, kind, links, direct: direct || null, studio: st.name, paid, shop: shop || null, version: kind === 'pure' || kind === 'filter' ? verOf(row.file ? row.file.name : '', row.text) : null };
}
function human(n) { return n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + ' Go' : n >= 1024 ** 2 ? Math.round(n / 1024 ** 2) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }

// rows de tous les canaux -> resultats tries, doublons regroupes (meme fichier repostes ailleurs)
function rank(rows, q, o) {
  o = o || {};
  const qi = queryInfo(q);
  const seen = new Map();
  for (const r of rows) {
    const sc = score(r, qi);
    if (o.kind && o.kind !== 'all' && sc.kind !== o.kind && !(o.kind === 'pure' && sc.kind === 'filter')) continue;
    const key = r.file ? 'f:' + norm(r.file.name) + ':' + (r.file.size || 0) : sc.direct ? 'l:' + sc.direct.url : 'm:' + r.channel + '/' + r.id;
    const it = Object.assign({}, r, sc, { key: r.channel + '/' + r.id, title: titleOf(r), also: 0 });
    const prev = seen.get(key);
    if (!prev) seen.set(key, it);
    else { const keep = it.score > prev.score ? it : prev; keep.also = prev.also + 1; keep.score = Math.max(it.score, prev.score) + 0.5; seen.set(key, keep); }
  }
  const list = Array.from(seen.values()).filter(x => x.file || x.links.length).sort((a, b) => b.score - a.score || ((Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)));
  const per = Math.max(1, Math.min(30, +o.per || 8));
  const pages = Math.max(1, Math.ceil(list.length / per));
  const page = Math.max(0, Math.min(pages - 1, +o.page || 0));
  return { q, total: list.length, page, pages, items: list.slice(page * per, page * per + per) };
}
function titleOf(r) {
  if (r.file && r.file.name) return r.file.name.replace(ARCHIVE, '').replace(/_+|(?<!\d)\.|\.(?!\d)/g, ' ').trim().split(/\s+/)
    .map(w => /\d/.test(w) && w.length <= 6 && !/^v?\d+(\.\d+)+$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const first = String(r.text || '').split('\n').map(x => x.trim()).find(x => x && !/^https?:/.test(x));
  return (first || 'Message ' + r.id).slice(0, 90);
}

module.exports = { baseOf, circuitIn, classify, verOf, parsePublic, searchPublic, publicName, rank, score, queryInfo, linkInfo, kindOf, fetchText, human, ARCHIVE };
