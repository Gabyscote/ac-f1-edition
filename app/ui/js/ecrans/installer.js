'use strict';
/* « Installer un mod » : on glisse une archive, un dossier ou des fichiers n'importe ou dans le launcher. Le moteur
   regarde ce que c'est (lib/telegram/depot.js), la page montre ce qui sera installe et ou, et rien n'entre dans le jeu
   sans « Installer ». Les telechargements Telegram arrivent dans la meme liste. */
const INST = { tab: 'jobs', sel: null, jpage: 0, ipage: 0, hpage: 0, hq: '', st: null, cars: null, picks: {} };
let INST_POLL = null;
const INST_BUSY = ['upload', 'download', 'verify'];
const INST_COLOR = { car: '#e10600', carext: '#ff6b4a', track: '#3ddc84', trackext: '#00b8a9', skin: '#ffb01f', app: '#2aabee', pure: '#7c5cff', filter: '#ff9f1c', files: '#8a8aa0' };
const INST_KIND = { car: 'Voiture', carext: 'Complément', track: 'Circuit', trackext: 'Extension', skin: 'Livrée', app: 'Appli', pure: 'Pure', filter: 'Filtre', files: 'Fichiers' };
const instKey = i => i.key || i.type + ':' + i.id;
const instS = (n, t) => n + ' ' + t + (n > 1 ? 's' : '');
const instWait = () => ((INST.st || {}).jobs || []).filter(j => j.state === 'ready' || j.state === 'waitbase').length;

// ------------------------------------------------------------------ glisser-deposer, sur toutes les pages
const instHasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
let INST_HIDE = null;
function instVeil(on) {
  clearTimeout(INST_HIDE);
  const old = document.querySelector('.inst-veil');
  if (!on) { if (old) old.remove(); return; }
  if (!old) document.body.append(h('div', { class: 'inst-veil' }, h('div', null, icon('box', 64), h('b', null, 'Dépose ton mod ici'), h('span', null, 'Voiture, circuit, livrée, appli… en .zip, .rar, .7z ou en dossier'))));
  // le navigateur ne previent pas toujours quand on sort de la fenetre : sans nouvelle, le voile s'en va
  INST_HIDE = setTimeout(() => instVeil(false), 600);
}
window.addEventListener('dragover', e => { if (!instHasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; instVeil(true); });
window.addEventListener('drop', e => {
  if (!instHasFiles(e)) return;
  e.preventDefault(); instVeil(false);
  // a lire tout de suite : le navigateur vide la liste des la fin de l'evenement
  const entries = Array.from(e.dataTransfer.items || []).map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const plain = entries.length ? null : instFromInput(Array.from(e.dataTransfer.files));
  safe(async () => { await instSend(plain || await instGroups(entries)); });
});

// dossier depose -> tous ses fichiers, avec leur chemin
async function instReadDir(dir, base, out) {
  const rd = dir.createReader();
  for (;;) {
    const part = await new Promise((ok, ko) => rd.readEntries(ok, ko)); // par paquets de 100
    if (!part.length) return out;
    for (const x of part) { if (x.isDirectory) await instReadDir(x, base + x.name + '/', out); else out.push({ file: await new Promise((ok, ko) => x.file(ok, ko)), path: base + x.name }); }
  }
}
// une archive ou un dossier = un depot ; les fichiers poses en vrac vont ensemble
const instIsArchive = n => /\.(zip|rar|7z)$/i.test(n);
async function instGroups(entries) {
  const groups = [], loose = [];
  for (const x of entries) {
    if (x.isDirectory) groups.push({ title: x.name, files: await instReadDir(x, x.name + '/', []) });
    else { const file = await new Promise((ok, ko) => x.file(ok, ko)); if (instIsArchive(file.name)) groups.push({ title: file.name, files: [{ file, path: file.name }] }); else loose.push({ file, path: file.name }); }
  }
  return groups.concat(loose.length ? [{ title: loose.length === 1 ? loose[0].path : 'Fichiers déposés', files: loose }] : []);
}
function instFromInput(list) {
  const by = new Map(), loose = [];
  for (const file of list) {
    const rel = file.webkitRelativePath || '';
    if (rel) { const top = rel.split('/')[0]; if (!by.has(top)) by.set(top, []); by.get(top).push({ file, path: rel }); }
    else if (instIsArchive(file.name)) by.set(file.name, [{ file, path: file.name }]);
    else loose.push({ file, path: file.name });
  }
  return Array.from(by, ([title, files]) => ({ title, files })).concat(loose.length ? [{ title: loose.length === 1 ? loose[0].path : 'Fichiers déposés', files: loose }] : []);
}
async function instSend(groups) {
  groups = groups.filter(g => g.files.length);
  if (!groups.length) return toast('Ce dossier est vide');
  FX.play('select');
  INST.tab = 'jobs'; INST.jpage = 0;
  if (location.hash !== '#/installer') { document.querySelectorAll('.overlay').forEach(o => o.remove()); go('#/installer'); }
  for (const g of groups) {
    let job = null;
    await safe(async () => {
      job = (await API.post('/v2/tg/depot', { title: g.title, total: g.files.reduce((n, f) => n + f.file.size, 0) })).job;
      INST.sel = job; instPoll();
      for (const f of g.files) {
        const r = await (await API.req('/v2/tg/depot-fichier?job=' + job + '&chemin=' + encodeURIComponent(f.path), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f.file })).json();
        if (r.error) throw new Error(r.error);
      }
      await API.post('/v2/tg/depot-fin', { job });
      job = null;
    });
    // envoi interrompu : rien ne traine dans le dossier du jeu
    if (job) await API.post('/v2/tg/cancel', { job }).catch(() => {});
  }
  instPoll();
}

// ------------------------------------------------------------------ page
async function renderInstaller() {
  crumbs('Accueil', 'Installer un mod');
  FX.setScene('showroom');
  INST.st = await API.get('/v2/tg/status');
  instDraw();
  hintsUi();
  instPoll();
}
const instHere = () => location.hash === '#/installer' && document.querySelector('.inst');
// suit les copies et les verifications ; ne redessine que si quelque chose a bouge (on peut etre en train de cocher)
function instPoll() {
  clearInterval(INST_POLL);
  let last = '';
  const tick = async () => {
    if (location.hash !== '#/installer') return clearInterval(INST_POLL);
    const jobs = await API.get('/v2/tg/jobs').catch(() => null);
    if (!jobs || !INST.st || !instHere()) return;
    INST.st.jobs = jobs;
    const now = JSON.stringify(jobs.map(j => [j.id, j.state, INST_BUSY.includes(j.state) ? j.done : 0]));
    if (now !== last) { last = now; if (INST.tab === 'jobs') instDraw(); }
    if (!jobs.some(j => INST_BUSY.includes(j.state))) clearInterval(INST_POLL);
  };
  INST_POLL = setInterval(tick, 700);
  tick();
}
function instPicker(folder) {
  const inp = h('input', { type: 'file', multiple: true, style: { display: 'none' }, onchange: () => { const g = instFromInput(Array.from(inp.files)); inp.remove(); safe(() => instSend(g)); } });
  if (folder) inp.webkitdirectory = true;
  document.body.append(inp); inp.click();
}
function instDrop(big) {
  return h('div', { class: 'inst-drop' + (big ? ' big' : '') }, icon('box', big ? 60 : 30),
    h('div', { class: 'grow' }, h('b', null, 'Glisse ton mod ici'), big ? h('div', { class: 'muted small' }, 'Voiture, circuit, livrée, appli, filtre, Pure… en .zip, .rar, .7z ou en dossier. Le launcher regarde ce que c\'est et te demande avant d\'installer.') : null),
    h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => instPicker(false) }, big ? 'Choisir un fichier' : 'Fichier…'), h('button', { class: 'btn sm', onclick: () => instPicker(true) }, big ? 'Choisir un dossier' : 'Dossier…')));
}
function instDraw() {
  const st = INST.st, live = st.history.filter(r => !r.removed).length;
  fullPage({ title: 'Installer un mod', st: INST, redraw: instDraw,
    tabs: [['jobs', 'À installer' + (instWait() ? ' · ' + instWait() : '')], ['hist', 'Déjà installés · ' + live]],
    tools: INST.tab === 'hist' ? cpSearch(INST.hq, 'Chercher un mod…', v => { INST.hq = v; INST.hpage = 0; instHist(); }) : null,
    actions: () => [h('button', { class: 'btn ghost', onclick: () => go('#/trouver') }, 'Trouver un mod ▸')] },
  tab => h('div', { class: 'inst fp-slot' }, tab === 'hist' ? h('div', { class: 'fp-slot inst-h' }, instHistList()) : st.jobs.length ? instJobs() : instDrop(true)));
}

// ------------------------------------------------------------------ a installer
const instStateText = j => ({ upload: 'Copie', download: 'Téléchargement', verify: 'Je regarde ce que c\'est…', ready: 'À valider', waitbase: 'Il manque le contenu de base', refused: 'Rien à installer', error: 'Erreur', done: 'Installé' })[j.state] || j.state;
const instPct = j => j.total ? Math.min(100, Math.round(j.done / j.total * 100)) : 0;
function instJobs() {
  const jobs = INST.st.jobs;
  if (!jobs.some(j => j.id === INST.sel)) INST.sel = (jobs.find(j => j.state === 'ready') || jobs[0]).id;
  const row = j => h('div', { class: 'inst-j ' + j.state + (j.id === INST.sel ? ' on' : ''), tabindex: 0, title: j.title, onclick: () => { INST.sel = j.id; INST.ipage = 0; FX.play('tab'); instDraw(); } },
    h('b', null, j.title), h('span', { class: 'muted small' }, instStateText(j) + (j.state === 'upload' || j.state === 'download' ? ' · ' + instPct(j) + ' %' : j.state === 'ready' ? ' · ' + instS(j.analysis.items.length, 'élément') : '')),
    INST_BUSY.includes(j.state) ? h('div', { class: 'tgbar2' }, h('i', { style: { width: (j.state === 'verify' ? 100 : instPct(j)) + '%' } })) : null);
  return h('div', { class: 'inst-cols' },
    h('div', { class: 'inst-l' }, instDrop(false), cpPaged(jobs, row, { state: INST, key: 'jpage', w: 260, h: 56, cls: 'rows' })),
    h('div', { class: 'inst-r' }, instDetail(jobs.find(j => j.id === INST.sel))));
}
const instWhere = i => i.type === 'car' ? 'content\\cars\\' + i.id : i.type === 'track' ? 'content\\tracks\\' + i.id : i.type === 'skin' ? 'content\\cars\\' + (i.car || '?') + '\\skins\\' + i.id
  : i.type === 'pure' ? 'apps, extension, system' : i.type === 'filter' ? (i.pack && !i.dest ? 'extension, system' : 'system\\cfg\\ppfilters') : i.ext === 'csp' ? 'extension\\config\\tracks\\' + i.file : i.dest ? i.dest.replace(/\//g, '\\') : 'content\\tracks\\' + i.id;
function instNote(i) {
  if (i.mode === 'needsBase' && i.type !== 'skin') return (i.type === 'carext' ? 'Installe d\'abord la voiture « ' : 'Installe d\'abord le circuit « ') + i.base + ' »';
  if (i.type === 'skin') return !i.car ? (i.wanted ? 'La voiture « ' + i.wanted + ' » n\'est pas installée' : 'Choisis sa voiture') : i.guessed ? 'Voiture devinée, vérifie' : i.exists ? 'Déjà là : l\'ancienne est sauvegardée' : '';
  if (i.type === 'car' && i.exists) return 'Déjà là : mise à jour, tes ' + instS(i.mySkins || 0, 'livrée') + ' restent';
  if (i.type === 'app') return (i.exists ? 'Déjà là : mise à jour' : 'Nouvelle appli') + (i.native ? '. Contient du code compilé : coche seulement si tu connais l\'auteur' : '');
  if (i.type === 'pure') return i.installed ? 'Tu as la ' + i.installed : 'Nouvelle installation';
  if (i.type === 'carext') return 'Ajouté par-dessus, l\'original est sauvegardé';
  if (i.type === 'trackext') return 'Ajouté par-dessus le circuit';
  if (i.variant) return 'Plusieurs versions dans l\'archive : garde celle que tu veux';
  return i.exists ? 'Déjà là : l\'ancien est sauvegardé' : i.type === 'car' ? 'Nouvelle' : 'Nouveau';
}
function instPicks(j) {
  const p = INST.picks[j.id] = INST.picks[j.id] || { on: {}, car: {}, skins: {} };
  for (const i of j.analysis.items) { const k = instKey(i); if (!(k in p.on)) p.on[k] = !i.off && i.mode !== 'needsBase' && !(i.type === 'skin' && !i.car); }
  return p;
}
function instDetail(j) {
  if (!j) return null;
  const drop = (label, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: () => safe(async () => { INST.st.jobs = await API.post('/v2/tg/cancel', { job: j.id }); delete INST.picks[j.id]; instDraw(); }) }, label);
  const head = (sub, ...btns) => h('div', { class: 'inst-dh' }, h('div', { class: 'grow' }, h('h2', { title: j.title }, j.title), sub ? h('div', { class: 'muted small' }, sub) : null), ...btns);
  if (INST_BUSY.includes(j.state)) return [head(instStateText(j) + (j.state === 'verify' ? '' : ' · ' + tgSize(j.done) + (j.total ? ' sur ' + tgSize(j.total) : '')), drop('Annuler')), h('div', { class: 'tgbar2 fat' }, h('i', { style: { width: (j.state === 'verify' ? 100 : instPct(j)) + '%' } }))];
  if (j.state === 'done') {
    const car = j.installed.find(i => i.type === 'car' || i.type === 'skin'), trk = j.installed.find(i => i.type === 'track');
    return [head(null, drop('Effacer de la liste', 'ghost')), h('div', { class: 'empty' }, h('b', null, '✓ Installé'), h('p', null, j.installed.slice(0, 6).map(i => i.name).join(', ') + (j.installed.length > 6 ? ' et ' + (j.installed.length - 6) + ' autres' : '')),
      j.error ? h('p', { class: 'tgerr' }, 'Pas installé : ' + j.error) : null,
      car || trk ? h('button', { class: 'btn pri', onclick: () => persoWith(car ? { car: car.type === 'car' ? car.id : car.car, skin: car.type === 'skin' ? car.id : undefined } : { track: trk.id, layout: '' }) }, 'L\'essayer en course perso ▸') : null)];
  }
  if (j.state === 'error' || j.state === 'refused') return [head(null, drop('Effacer de la liste', 'ghost')), h('div', { class: 'empty' }, h('b', null, 'Pas installable'), h('p', null, j.error || j.analysis.problems.join('. ')),
    /7-Zip/.test(j.error || '') ? h('button', { class: 'btn', onclick: () => tgOpen('https://www.7-zip.org/') }, 'Ouvrir 7-zip.org ↗') : null)];

  const an = j.analysis, P = instPicks(j), items = an.items;
  const can = i => i.type === 'skin' ? !!(P.car[instKey(i)] || i.car) : i.mode !== 'needsBase';
  const count = h('span'), go2 = h('button', { class: 'btn pri', onclick: () => safe(install) }, count);
  const upd = () => { const n = items.filter(i => P.on[instKey(i)] && can(i)).length; count.textContent = n ? 'Installer ' + instS(n, 'élément') : 'Rien de coché'; go2.disabled = !n; };
  async function install() {
    const pick = items.filter(i => P.on[instKey(i)] && can(i)).map(instKey), opts = {};
    for (const i of items) { const k = instKey(i); if (P.car[k]) opts[k] = { car: P.car[k] }; else if (P.skins[k]) opts[k] = { skins: true }; }
    go2.disabled = true; count.textContent = 'Installation…';
    try {
      INST.st = await API.post('/v2/tg/install', { job: j.id, pick, opts });
      delete INST.picks[j.id]; INST.cars = null;
      const d = INST.st.jobs.find(x => x.id === j.id) || {};
      toast(d.error ? 'Installé en partie : ' + d.error : 'Installé dans Assetto Corsa', !d.error); FX.play('select');
      await loadState();
    } finally { if (instHere()) instDraw(); }
  }
  const card = i => {
    const k = instKey(i), ok = can(i), note = P.car[k] ? 'Voiture choisie' : instNote(i);
    const box = h('input', { type: 'checkbox', checked: !!P.on[k] && ok, disabled: !ok, onchange: e => { P.on[k] = e.target.checked; upd(); } });
    return h('div', { class: 'inst-i' + (ok ? '' : ' off'), style: { '--cc': INST_COLOR[i.type] } }, h('label', { class: 'grow' }, box, h('span', { class: 'fdk' }, INST_KIND[i.type]),
      h('span', { class: 'grow' }, h('b', { title: i.name }, i.name), h('small', { class: 'muted', title: instWhere(i) + (i.from ? '\nDans l\'archive : ' + i.from : '') }, note || 'Nouvelle')), h('small', { class: 'muted sz' }, tgSize(i.size))),
    i.type === 'skin' ? h('button', { class: 'btn sm', title: 'Changer la voiture de cette livrée', onclick: () => safe(() => instCarModal(i, j, P)) }, P.car[k] ? instCarName(P.car[k]) : i.car ? i.carName : 'Choisir la voiture') : null,
    i.type === 'car' && i.exists && i.skins && i.mySkins ? h('label', { class: 'inst-sk', title: 'Sinon, seules tes livrées actuelles sont gardées' }, h('input', { type: 'checkbox', checked: !!P.skins[k], onchange: e => { P.skins[k] = e.target.checked; } }), 'Ajouter aussi ses ' + instS(i.skins, 'livrée')) : null);
  };
  upd();
  const notes = [an.refused && an.refused.length ? instS(an.refused.length, 'programme') + ' ignoré' + (an.refused.length > 1 ? 's' : '') + ' (' + an.refused.slice(0, 3).join(', ') + ')' : '', an.extras.length ? 'Pas installé : ' + an.extras.join(', ') : '', ...an.problems].filter(Boolean);
  return [head(instS(items.length, 'élément') + ' reconnu' + (items.length > 1 ? 's' : ''), items.length > 1 ? h('button', { class: 'btn sm ghost', onclick: () => { const on = items.some(i => can(i) && !P.on[instKey(i)]); for (const i of items) P.on[instKey(i)] = on; instDraw(); } }, 'Tout cocher / décocher') : null),
    cpPaged(items, card, { state: INST, key: 'ipage', w: 900, h: 54, cls: 'rows' }),
    notes.length ? h('div', { class: 'inst-n small' }, notes.join(' · ')) : null,
    h('div', { class: 'inst-f' }, drop('Ne pas installer', 'ghost'), h('div', { class: 'grow' }), j.state === 'waitbase' ? h('button', { class: 'btn', onclick: () => safe(async () => { INST.st = await API.post('/v2/tg/recheck', { job: j.id }); instDraw(); if (INST.st.jobs.find(x => x.id === j.id).state === 'waitbase') toast('Toujours absent du jeu'); }) }, 'Revérifier') : go2)];
}
const instCarName = id => ((INST.cars || []).find(c => c.id === id) || {}).name || id;
// voiture d'une livree seule : les plus probables d'abord, puis toutes
async function instCarModal(i, j, P) {
  if (!INST.cars) INST.cars = (await API.get('/v2/perso/catalog')).cars.map(c => ({ id: c.id, name: carName(c) })).sort((a, b) => a.name.localeCompare(b.name));
  const st = { q: '', page: 0 }, k = instKey(i), slot = h('div', { class: 'inst-pick' });
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const loose = j.analysis.items.filter(x => x.type === 'skin' && (x.wanted || '') === (i.wanted || '') && (x.car || '') === (i.car || ''));
  const all = h('input', { type: 'checkbox', checked: loose.length > 1 });
  const set = id => { for (const x of all.checked ? loose : [i]) { P.car[instKey(x)] = id; P.on[instKey(x)] = true; } P.on[k] = true; ov.remove(); instDraw(); };
  const draw = () => {
    const q = st.q.toLowerCase(), g = i.guess || [];
    const list = INST.cars.filter(c => !q || (c.name + ' ' + c.id).toLowerCase().includes(q)).sort((a, b) => (g.includes(b.id) ? 9 - g.indexOf(b.id) : 0) - (g.includes(a.id) ? 9 - g.indexOf(a.id) : 0));
    slot.replaceChildren(cpPaged(list, c => h('div', { class: 'inst-j', tabindex: 0, title: c.id, onclick: () => set(c.id) }, h('b', null, c.name), h('span', { class: 'muted small' }, g.includes(c.id) ? 'Mêmes textures' : c.id)), { state: st, key: 'page', w: 280, h: 58, cls: 'rows' }));
  };
  ov.append(h('div', { class: 'modal rmodal' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', null, 'Pour quelle voiture ?'), h('div', { class: 'muted small' }, i.name)), cpSearch('', 'Chercher une voiture…', v => { st.q = v; st.page = 0; draw(); }), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    slot, loose.length > 1 ? h('label', { class: 'inst-sk' }, all, 'Pareil pour les ' + loose.length + ' livrées de ce dépôt') : null));
  document.body.append(ov);
  draw();
}

// ------------------------------------------------------------------ deja installes par le launcher
function instHistList() {
  const q = INST.hq.toLowerCase(), list = INST.st.history.filter(r => !r.removed && (!q || (r.name + ' ' + r.id + ' ' + (r.car || '')).toLowerCase().includes(q)));
  const del = r => safe(async () => {
    if (!confirm('Retirer « ' + r.name + ' » du jeu ?\n\nRien n\'est effacé : c\'est déplacé dans content\\_ac_paddock_retirees.' + (r.backup ? '\nCe qu\'il avait remplacé revient.' : ''))) return;
    INST.st = await API.post('/v2/tg/remove', { type: r.type, id: r.id, at: r.at }); toast('Retiré', true); instDraw();
  });
  return cpPaged(list, r => h('div', { class: 'inst-i', style: { '--cc': INST_COLOR[r.type] } }, h('span', { class: 'fdk' }, INST_KIND[r.type]),
    h('div', { class: 'grow' }, h('b', { title: r.name }, r.name), h('small', { class: 'muted' }, tgDate(r.at) + (r.car ? ' · ' + r.car : '') + (r.source && r.source.title ? ' · ' + r.source.title : ''))), h('button', { class: 'btn sm ghost', onclick: () => del(r) }, 'Retirer')),
  { state: INST, key: 'hpage', w: 520, h: 62, cls: 'rows', empty: INST.hq ? 'Aucun mod de ce nom.' : 'Ce que tu installes d\'ici apparaît dans cette liste, et tu peux le retirer.' });
}
function instHist() { const b = document.querySelector('.inst-h'); if (b) b.replaceChildren(instHistList()); }
