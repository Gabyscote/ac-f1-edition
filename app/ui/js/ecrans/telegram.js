'use strict';
/* « Trouver » > Telegram : recherche dans les canaux choisis, telechargement, verification et installation
   des voitures et circuits (lib/telegram). Rien ne defile : resultats et listes en pages. */
const TGF = { q: '', kind: 'all', page: 0 };
let TG_POLL = null;
const tgOpen = url => API.post('/open-url', { url }).catch(() => window.open(url));
const tgSize = n => !n ? '' : n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + ' Go' : n >= 1024 ** 2 ? Math.round(n / 1024 ** 2) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko';
const tgDate = d => { if (!d) return ''; const x = new Date(d); return x.getDate() + ' ' + MONTHS[x.getMonth()] + ' ' + x.getFullYear(); };
const TG_KIND = { car: 'Voiture', track: 'Circuit', trackext: 'Extension circuit', skin: 'Skin', pure: 'Pure', filter: 'Filtre', other: 'Autre' };
function tgPager(page, pages, set) {
  return h('div', { class: 'row pkpager' }, pages > 1 ? [h('button', { class: 'btn sm', disabled: page === 0, onclick: () => set(page - 1) }, '‹'), h('span', { class: 'muted' }, (page + 1) + ' / ' + pages), h('button', { class: 'btn sm', disabled: page >= pages - 1, onclick: () => set(page + 1) }, '›')] : null);
}

async function renderTgFinder(srcSwitch) {
  crumbs('Accueil', 'Catégories', 'Trouver', 'Telegram');
  FX.setScene('showroom');
  const st = await API.get('/v2/tg/status');
  const input = h('input', { type: 'search', class: 'fdq', placeholder: 'Ex. : F1 2005, Monza 1966, Spa, Pure, filtre…', value: TGF.q });
  const res = h('div', { class: 'fdres' });
  const info = h('div', { class: 'muted small tginfo' });
  const dlBtn = h('button', { class: 'btn sm', onclick: () => go('#/installer') });
  const setDl = jobs => { const act = jobs.filter(j => j.state === 'download' || j.state === 'verify').length, ready = jobs.filter(j => j.state === 'ready').length;
    dlBtn.replaceChildren('Téléchargements', act || ready ? h('span', { class: 'tgbadge' + (ready ? ' rdy' : '') }, String(act + ready)) : null); };
  setDl(st.jobs);
  let T = null, seq = 0;
  async function load(refresh) {
    const my = ++seq;
    if (!TGF.q.trim() && TGF.kind !== 'pure') { res.replaceChildren(h('div', { class: 'empty' }, st.config.channels.length ? 'Tape ce que tu cherches : une voiture, une saison, un circuit.' : 'Ajoute d\'abord tes canaux Telegram dans « Canaux et compte ».')); info.replaceChildren(acctLine()); return; }
    res.replaceChildren(h('div', { class: 'empty' }, 'Recherche dans ' + st.config.channels.length + ' canal' + (st.config.channels.length > 1 ? 'aux' : '') + '…'));
    const per = window.innerHeight < 820 ? 6 : window.innerHeight >= 1000 ? 12 : 8;
    const r = await API.get('/v2/tg/search?q=' + encodeURIComponent(TGF.q) + '&kind=' + TGF.kind + '&page=' + TGF.page + '&per=' + per + (refresh ? '&refresh=1' : ''));
    if (my !== seq) return;
    if (r.empty === 'channels') { res.replaceChildren(h('div', { class: 'empty' }, 'Aucun canal : ajoute-les dans « Canaux et compte ».')); return; }
    info.replaceChildren(acctLine(), ' · ', TGF.kind === 'pure' ? (r.pure ? 'Pure ' + r.pure + ' installé' : 'Pure pas installé') + ' · ' + (r.filters || 0) + ' filtre' + (r.filters > 1 ? 's' : '') + ' · ' : null, r.total + ' résultat' + (r.total > 1 ? 's' : '') + ', classés par pertinence',
      r.errors.length ? h('span', { class: 'tgerr', title: r.errors.map(e => e.channel + ' : ' + e.error).join('\n') }, ' · ⚠ ' + r.errors.length + ' canal' + (r.errors.length > 1 ? 'aux' : '') + ' non lu' + (r.errors.length > 1 ? 's' : '')) : null);
    res.replaceChildren(r.items.length ? h('div', { class: 'fdgrid tggrid' }, r.items.map(tgCard)) : h('div', { class: 'empty' }, 'Rien trouvé pour « ' + TGF.q + ' » dans tes canaux.'),
      tgPager(r.page, r.pages, p => { TGF.page = p; safe(load); }));
  }
  function acctLine() { return st.account.authorized ? '✓ Compte Telegram connecté' + (st.account.me ? ' (' + st.account.me + ')' : '') : 'Sans compte : canaux publics et liens seulement'; }
  function tgCard(it) {
    const color = it.kind === 'track' ? '#3ddc84' : it.kind === 'trackext' ? '#00b8a9' : it.kind === 'pure' ? '#7c5cff' : it.kind === 'filter' ? '#ff9f1c' : it.kind === 'skin' ? '#8a8aa0' : '#e10600';
    const dl = body => safe(async () => { setDl(await API.post('/v2/tg/download', Object.assign({ title: it.title, post: it.url }, body))); FX.play('select'); toast('Téléchargement lancé : ' + (body.title || it.title), true); });
    let act;
    if (it.paid) act = it.shop ? null : h('span', { class: 'muted small', title: 'Mod payant : à acheter chez son créateur' }, 'À acheter');
    else if (it.canTg && !it.needLogin) act = h('button', { class: 'btn sm pri', onclick: () => dl({ channel: it.channel, msg: it.id, name: it.file.name, size: it.file.size }) }, 'Télécharger');
    else if (it.direct) act = h('button', { class: 'btn sm pri', title: it.direct.url, onclick: () => dl({ link: it.direct.url }) }, 'Télécharger (' + it.direct.host + ')');
    else if (it.needLogin) act = h('button', { class: 'btn sm', title: 'Le fichier est posté dans le canal : il faut ton compte Telegram (gratuit) pour le récupérer', onclick: () => safe(() => tgSetupModal(() => renderFinder())) }, 'Connecter Telegram');
    else if (it.links.length && !it.shop) act = h('button', { class: 'btn sm', title: it.links[0].url, onclick: () => tgOpen(it.links[0].url) }, 'Ouvrir ' + it.links[0].host + ' ↗');
    return h('div', { class: 'fdcard tgcard', style: { '--cc': color } }, h('i', { class: 'band' }),
      h('div', { class: 'fdtop' }, h('span', { class: 'fdk' }, TG_KIND[it.kind] || 'Mod'), it.paid ? h('span', { class: 'fdk tgpaid', title: 'Mod payant : achète-le chez son créateur' }, 'Payant') : null,
        it.newer ? h('span', { class: 'fdk tgnew', title: 'Tu as Pure ' + it.installedVersion }, 'Nouvelle version') : it.same || it.haveFilter ? h('span', { class: 'fdk' }, 'Déjà installé') : null, h('span', { class: 'fdcat', title: it.channel }, it.channelTitle || it.channel), h('span', { class: 'fdreco tgscore', title: 'Score de pertinence' }, it.score.toFixed(1))),
      h('div', { class: 'fdt', title: it.title }, it.title),
      h('div', { class: 'muted small fdsub', title: it.text || '' }, (it.text || '').replace(/\s+/g, ' ').slice(0, 140) || '—'),
      h('div', { class: 'tgwhy' }, it.reasons.filter(r => r !== 'Payant').slice(0, 4).map(r => h('span', null, r)), it.also ? h('span', null, '+' + it.also + ' copie' + (it.also > 1 ? 's' : '')) : null),
      h('div', { class: 'fdb' }, h('span', { class: 'fdst' }, [tgDate(it.date), it.views ? (it.views >= 1000 ? Math.round(it.views / 100) / 10 + ' k' : it.views) + ' vues' : ''].filter(Boolean).join(' · ')), h('div', { class: 'grow' }),
        it.url ? h('button', { class: 'btn sm ghost', title: 'Voir le message dans Telegram', onclick: () => tgOpen(it.url) }, '↗') : null,
        it.kind === 'trackext' ? h('button', { class: 'btn sm', title: 'Voir le circuit de base à installer avant cette extension', onclick: () => safe(() => tgExtModal(it, dl)) }, 'Circuit + ext.') : null,
        it.shop ? h('button', { class: 'btn sm', title: 'Boutique du créateur (' + it.shop.host + ')', onclick: () => tgOpen(it.shop.url) }, 'Boutique ↗') : null, act));
  }
  input.addEventListener('input', () => { TGF.q = input.value; TGF.page = 0; clearTimeout(T); T = setTimeout(() => safe(load), 600); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(T); safe(load); } });
  const kinds = seg([['all', 'Tout'], ['car', 'Voitures'], ['track', 'Circuits'], ['trackext', 'Extensions'], ['pure', 'Pure / filtres']], TGF.kind, v => { TGF.kind = v; TGF.page = 0; safe(load); });
  view(h('h1', null, 'Trouver'),
    h('div', { class: 'sub' }, 'Cherche dans tes canaux Telegram. Le launcher classe les messages (nom du fichier, année, studio, vues…), télécharge ce que tu choisis, vérifie l\'archive, puis l\'installe dans Assetto Corsa seulement quand tu valides.'),
    h('div', { class: 'row fdbar' }, srcSwitch, input, kinds),
    h('div', { class: 'row tgbar' }, info, h('div', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', title: 'Relire les canaux', onclick: () => safe(() => load(true)) }, '⟳'),
      h('button', { class: 'btn sm', onclick: () => safe(() => tgSetupModal(() => renderFinder())) }, 'Canaux et compte'), dlBtn),
    res,
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/categories') }, '◂ Catégories')));
  clearInterval(TG_POLL);
  TG_POLL = setInterval(() => { if (!document.body.contains(dlBtn)) return clearInterval(TG_POLL); API.get('/v2/tg/jobs').then(setDl).catch(() => {}); }, 2500);
  await load();
  input.focus();
  hintsUi();
}

// ------------------------------------------------------------------ canaux et compte
async function tgSetupModal(onClose) {
  let st = await API.get('/v2/tg/status');
  let chPage = 0, dialogs = null, dPage = 0;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } });
  const left = h('div'), right = h('div');
  const close = () => { ov.remove(); if (onClose) onClose(); };
  const act = async (url, body, msg) => { st = await API.post(url, body); if (msg) toast(msg, true); draw(); };
  function drawChannels() {
    const add = h('input', { type: 'text', placeholder: 'https://t.me/nom_du_canal ou @nom', class: 'tgin' });
    const doAdd = () => safe(async () => { await act('/v2/tg/channels', { add: add.value }, 'Canal ajouté'); });
    add.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
    if (dialogs) {
      const per = 7, pages = Math.max(1, Math.ceil(dialogs.length / per));
      const have = new Set(st.config.channels.map(c => c.ref));
      return left.replaceChildren(h('h3', null, 'Mes canaux Telegram'), h('p', { class: 'muted small' }, 'Coche les canaux où chercher.'),
        h('div', { class: 'tglist' }, dialogs.slice(dPage * per, dPage * per + per).map(d => h('label', { class: 'pkit' }, h('input', { type: 'checkbox', checked: have.has(d.ref),
          onchange: e => safe(() => act('/v2/tg/channels', e.target.checked ? { add: d.ref, title: d.title } : { remove: d.ref })) }), h('div', { class: 'grow' }, h('b', null, d.title), h('div', { class: 'muted small' }, (d.broadcast ? 'Canal' : 'Groupe') + ' · ' + d.ref))))),
        tgPager(dPage, pages, p => { dPage = p; drawChannels(); }),
        h('button', { class: 'btn sm', onclick: () => { dialogs = null; drawChannels(); } }, '◂ Ma liste'));
    }
    const per = 6, list = st.config.channels, pages = Math.max(1, Math.ceil(list.length / per));
    chPage = Math.min(chPage, pages - 1);
    left.replaceChildren(h('h3', null, 'Canaux où chercher'),
      h('p', { class: 'muted small' }, 'Colle le lien d\'un canal (t.me/…). Les canaux publics marchent sans compte ; les canaux privés demandent ton compte.'),
      h('div', { class: 'row' }, add, h('button', { class: 'btn sm pri', onclick: doAdd }, 'Ajouter')),
      list.length ? h('div', { class: 'tglist mt' }, list.slice(chPage * per, chPage * per + per).map(c => h('div', { class: 'pkit' }, h('div', { class: 'grow' }, h('b', null, c.title || c.ref), h('div', { class: 'muted small' }, c.ref)),
        h('button', { class: 'icob', title: 'Retirer ce canal', onclick: () => safe(() => act('/v2/tg/channels', { remove: c.ref })) }, icon('close', 14)))))
        : h('div', { class: 'empty mt' }, 'Aucun canal pour l\'instant.'),
      tgPager(chPage, pages, p => { chPage = p; drawChannels(); }),
      st.account.authorized ? h('button', { class: 'btn sm', onclick: () => safe(async () => { dialogs = (await API.get('/v2/tg/dialogs')).channels; dPage = 0; drawChannels(); }) }, 'Choisir parmi mes canaux Telegram') : null);
  }
  function drawAccount() {
    const a = st.account, c = st.config;
    const step = (n, title, ...body) => h('div', { class: 'tgstep' }, h('div', { class: 'tgn' }, n), h('div', { class: 'grow' }, h('b', null, title), ...body));
    let body;
    if (a.authorized) body = [h('div', { class: 'tgok' }, '✓ Connecté' + (a.me ? ' : ' + a.me : '')), h('p', { class: 'muted small' }, 'Le launcher lit tes canaux (privés compris) et récupère les fichiers postés dedans. La session reste sur ce PC, dans le dossier de données du launcher.'),
      !st.python.fast ? h('div', { class: 'tgstep' }, h('div', { class: 'tgn' }, '⚡'), h('div', { class: 'grow' }, h('b', null, 'Accélérer les téléchargements (gratuit)'),
        h('p', { class: 'muted small' }, 'Installe cryptg, le module qui déchiffre les fichiers Telegram en natif : les téléchargements vont plusieurs fois plus vite.'),
        h('button', { class: 'btn sm pri', onclick: e => { e.target.disabled = true; e.target.textContent = 'Installation…'; safe(() => act('/v2/tg/module', {}, 'Téléchargements accélérés')).finally(() => { e.target.disabled = false; }); } }, 'Accélérer'))) : h('p', { class: 'muted small' }, '⚡ Téléchargements accélérés (cryptg).'),
      h('button', { class: 'btn sm ghost', onclick: () => { if (confirm('Déconnecter le compte Telegram de ce launcher ?')) safe(() => act('/v2/tg/logout', {}, 'Compte déconnecté')); } }, 'Se déconnecter')];
    else if (!st.python.found) body = [step('1', 'Installer Python (gratuit)', h('p', { class: 'muted small' }, 'Télécharge Python 3 sur python.org, coche « Add python.exe to PATH » pendant l\'installation, puis reviens ici.'),
      h('button', { class: 'btn sm', onclick: () => tgOpen('https://www.python.org/downloads/') }, 'Ouvrir python.org ↗'), ' ', h('button', { class: 'btn sm ghost', onclick: () => safe(async () => { st = await API.get('/v2/tg/status'); draw(); }) }, 'C\'est fait'))];
    else if (!st.python.telethon) body = [step('1', 'Installer le module Telegram (gratuit)', h('p', { class: 'muted small' }, 'Telethon, le module qui parle à Telegram. Une minute, une seule fois.'),
      h('button', { class: 'btn sm pri', onclick: e => { e.target.disabled = true; e.target.textContent = 'Installation…'; safe(() => act('/v2/tg/module', {}, 'Module Telegram installé')).finally(() => { e.target.disabled = false; }); } }, 'Installer'))];
    else if (!c.apiId || !c.hasHash) {
      const id = h('input', { type: 'text', class: 'tgin', placeholder: 'api_id (nombre)', value: c.apiId });
      const hash = h('input', { type: 'text', class: 'tgin', placeholder: 'api_hash (32 caractères)' });
      body = [step('1', 'Créer ta clé gratuite', h('p', { class: 'muted small' }, 'Sur my.telegram.org : connecte-toi avec ton numéro, « API development tools », remplis juste App title (ex. AC Paddock) et Short name (ex. acpaddock), plateforme Desktop, puis « Create application ».'),
        h('button', { class: 'btn sm', onclick: () => tgOpen('https://my.telegram.org/apps') }, 'Ouvrir my.telegram.org ↗')),
      step('2', 'Recopier api_id et api_hash', h('div', { class: 'row' }, id, hash), h('button', { class: 'btn sm pri mt', onclick: () => safe(() => act('/v2/tg/config', { apiId: id.value, apiHash: hash.value }, 'Clé enregistrée')) }, 'Enregistrer'))];
    } else if (a.step === 'code' || a.step === 'password') {
      const code = h('input', { type: a.step === 'password' ? 'password' : 'text', class: 'tgin', placeholder: a.step === 'password' ? 'Mot de passe Telegram (double authentification)' : 'Code reçu dans Telegram' });
      const ok = () => safe(() => act('/v2/tg/code', a.step === 'password' ? { password: code.value } : { code: code.value }));
      code.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
      body = [step('3', a.step === 'password' ? 'Ton mot de passe Telegram' : 'Le code de connexion', h('p', { class: 'muted small' }, a.step === 'password' ? 'Ton compte a la double authentification : tape ton mot de passe Telegram.' : 'Telegram vient de t\'envoyer un code dans l\'appli (conversation « Telegram »).'),
        h('div', { class: 'row' }, code, h('button', { class: 'btn sm pri', onclick: ok }, 'Valider')))];
      setTimeout(() => code.focus(), 50);
    } else {
      const phone = h('input', { type: 'tel', class: 'tgin', placeholder: '+33612345678' });
      body = [step('3', 'Te connecter', h('p', { class: 'muted small' }, 'Ton numéro au format international. Telegram t\'enverra un code dans l\'appli.'),
        h('div', { class: 'row' }, phone, h('button', { class: 'btn sm pri', onclick: () => safe(() => act('/v2/tg/login', { phone: phone.value })) }, 'Recevoir le code')),
        h('button', { class: 'btn sm ghost mt', onclick: () => safe(() => act('/v2/tg/config', { apiId: '', apiHash: '' })) }, 'Changer d\'api_id'))];
    }
    right.replaceChildren(h('h3', null, 'Compte Telegram (facultatif, gratuit)'),
      h('p', { class: 'muted small' }, 'Sans compte : canaux publics, et liens Drive, MediaFire, Dropbox… Avec ton compte : canaux privés, et fichiers postés directement dans les canaux.'), ...body);
  }
  function draw() { drawChannels(); drawAccount(); }
  ov.append(h('div', { class: 'modal rmodal tgmodal', style: { '--cc': '#2aabee' } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Trouver › Telegram'), h('h2', null, 'Canaux et compte')), h('button', { class: 'icob', title: 'Fermer', onclick: close }, icon('close', 18))),
    h('div', { class: 'rcols tgcols' }, left, right),
    h('div', { class: 'row mt' }, h('div', { class: 'grow' }), h('button', { class: 'btn pri', onclick: close }, 'Fermer'))));
  draw();
  document.body.append(ov);
}

// ------------------------------------------------------------------ extension de circuit : le circuit de base d'abord
async function tgExtModal(it, dl) {
  const info = await API.get('/v2/tg/base?title=' + encodeURIComponent(it.title));
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const baseBox = h('div', { class: 'tgjoblist' });
  const step = (n, title, ...body) => h('div', { class: 'tgstep' }, h('div', { class: 'tgn' }, n), h('div', { class: 'grow' }, h('b', null, title), ...body));
  const name = info.base ? info.base.circuit.replace(/\b\w/g, c => c.toUpperCase()) + (info.base.maker ? ' (' + info.base.maker.toUpperCase() + ')' : '') : null;
  if (!info.base) baseBox.append(h('p', { class: 'muted small' }, 'Le launcher ne reconnaît pas le circuit de cette extension dans son nom. Vérifie dans le message Telegram quel circuit il faut.'));
  else if (info.installed.length) baseBox.append(h('div', { class: 'tgok' }, '✓ Déjà installé'), h('div', { class: 'tgitems' }, info.installed.slice(0, 4).map(t => h('div', { class: 'pkit ok' }, h('span', { class: 'st' }, '✓'),
    h('div', { class: 'grow' }, h('b', null, t.name), h('div', { class: 'muted small' }, 'content\\tracks\\' + t.id + ' · ' + t.layouts + ' layout' + (t.layouts > 1 ? 's' : '')))))));
  else {
    baseBox.append(h('p', { class: 'muted small' }, 'Pas trouvé sur ton PC. Voici les circuits « ' + name + ' » de tes canaux :'), h('div', { class: 'empty' }, 'Recherche…'));
    API.get('/v2/tg/search?q=' + encodeURIComponent(info.base.query) + '&kind=track&per=4').then(async r => {
      if (!r.items.length && info.base.maker) r = await API.get('/v2/tg/search?q=' + encodeURIComponent(info.base.circuit) + '&kind=track&per=4');
      baseBox.lastChild.replaceWith(r.items.length ? h('div', { class: 'tgitems' }, r.items.map(t => h('div', { class: 'pkit' }, h('div', { class: 'grow' }, h('b', { title: t.title }, t.title),
        h('div', { class: 'muted small' }, [t.channelTitle, t.file && t.file.size ? tgSize(t.file.size) : '', tgDate(t.date)].filter(Boolean).join(' · '))),
        t.paid ? h('span', { class: 'fdk tgpaid' }, 'Payant') : (t.canTg && !t.needLogin) || t.direct ? h('button', { class: 'btn sm pri', onclick: () => dl(t.direct && !(t.canTg && !t.needLogin) ? { link: t.direct.url, title: t.title } : { channel: t.channel, msg: t.id, name: t.file.name, size: t.file.size, title: t.title }) }, 'Télécharger')
          : t.url ? h('button', { class: 'btn sm', onclick: () => tgOpen(t.url) }, '↗') : null))) : h('div', { class: 'empty' }, 'Aucun circuit « ' + name + ' » dans tes canaux : cherche-le sur Internet ou ajoute un canal de circuits.'));
    }).catch(e => { baseBox.lastChild.replaceWith(h('div', { class: 'tgerr small' }, e.message)); });
  }
  const extDl = it.paid ? null : (it.canTg && !it.needLogin) ? { channel: it.channel, msg: it.id, name: it.file.name, size: it.file.size } : it.direct ? { link: it.direct.url } : null;
  ov.append(h('div', { class: 'modal rmodal tgmodal', style: { '--cc': '#00b8a9' } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Extension de circuit'), h('h2', { title: it.title }, it.title)), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('p', { class: 'muted small' }, 'Une extension (nouveau layout, mise à jour, config) s\'ajoute par-dessus son circuit, sans l\'écraser. Il faut donc d\'abord le circuit de base.'),
    step('1', 'Le circuit de base' + (name ? ' : ' + name : ''), baseBox),
    step('2', 'L\'extension', h('div', { class: 'pkit' }, h('div', { class: 'grow' }, h('b', null, it.title), h('div', { class: 'muted small' }, [it.channelTitle, it.file && it.file.size ? tgSize(it.file.size) : '', tgDate(it.date)].filter(Boolean).join(' · '))),
      extDl ? h('button', { class: 'btn sm pri', onclick: () => dl(extDl) }, 'Télécharger') : it.needLogin ? h('span', { class: 'muted small' }, 'Connecte ton compte Telegram') : null),
      h('p', { class: 'muted small' }, 'Si l\'extension arrive avant le circuit, elle attend dans « Téléchargements » : installe le circuit, puis « Réessayer ».')),
    h('div', { class: 'row mt' }, h('div', { class: 'grow' }), h('button', { class: 'btn', onclick: () => ov.remove() }, 'Fermer'), h('button', { class: 'btn pri', onclick: () => { ov.remove(); go('#/installer'); } }, 'Voir les téléchargements'))));
  document.body.append(ov);
}
