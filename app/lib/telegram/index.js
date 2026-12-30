'use strict';
// Source Telegram de la page « Trouver » : canaux choisis par l'utilisateur, recherche, telechargement,
// verification et installation des voitures et circuits. Tout est gratuit :
//  - sans compte : canaux publics lus par leur page web publique (t.me/s/…), liens Drive/MediaFire/… telecharges ;
//  - avec son compte (api_id gratuit de my.telegram.org + Telethon) : canaux prives et fichiers postes dans les canaux.
// Etat : data/telegram/config.json (canaux, api_id), data/telegram/installs.json (historique), session Telethon.
const fs = require('fs'), path = require('path');
const U = require('../util');
const SR = require('./search');
const FE = require('./fetch');
const IN = require('./install');
const DEPOT = require('./depot');
const { pipeline } = require('stream/promises');
const { send, fail, readBody } = require('../core/http');

module.exports = function telegram(o) {
  // o = { data, cfg: () => CFG, contentChanged: () => void, worker?, get? (tests) }
  const dir = path.join(o.data, 'telegram');
  fs.mkdirSync(dir, { recursive: true });
  const W = o.worker || require('./worker')(dir);
  const cfgFile = path.join(dir, 'config.json'), histFile = path.join(dir, 'installs.json');
  const conf = () => Object.assign({ channels: [] }, U.readJson(cfgFile, {}));
  const saveConf = c => U.writeJson(cfgFile, c);
  const hist = () => U.readJson(histFile, []);
  const saveHist = h => U.writeJson(histFile, h.slice(-1000));
  const acRoot = () => (o.cfg() || {}).acRoot;
  let account = { authorized: false, me: null, step: 'off', error: '' };
  const jobs = new Map();
  const cache = new Map();
  // resultats reperes comme payants : pas de telechargement automatique (a acheter chez le createur)
  const paidKeys = new Set();

  W.onEvent(ev => { if (ev.event === 'progress' && jobs.has(ev.job)) { const j = jobs.get(ev.job); j.done = ev.done; j.total = ev.total; } });

  // ------------------------------------------------------------ compte
  // appel au processus Telegram ; s'il a redemarre (module mis a jour…), on se reconnecte une fois
  async function tgc(cmd, args, timeout) {
    try { return await W.call(cmd, args, timeout); } catch (e) {
      if (!/Pas encore connect/.test(e.message)) throw e;
      await connect();
      return W.call(cmd, args, timeout);
    }
  }
  async function connect() {
    const c = conf();
    if (!c.apiId || !c.apiHash) throw new Error('Renseigne d\'abord ton api_id et ton api_hash (my.telegram.org)');
    const r = await W.call('init', { api_id: +c.apiId, api_hash: c.apiHash, session: path.join(dir, 'session') });
    account = Object.assign(account, { authorized: r.authorized, me: r.me, step: r.authorized ? 'on' : 'login', error: '' });
    return account;
  }
  // au demarrage du launcher : reconnexion discrete si une session existe
  function autoConnect() {
    const c = conf();
    if (c.apiId && c.apiHash && fs.existsSync(path.join(dir, 'session.session'))) connect().catch(e => { account.error = e.message; });
  }
  async function status() {
    const c = conf();
    const p = await W.findPython().catch(() => null);
    return {
      config: { apiId: c.apiId || '', hasHash: !!c.apiHash, phone: c.phone ? c.phone.replace(/\d(?=\d{2})/g, '•') : '', channels: c.channels },
      account: Object.assign({}, account, { worker: W.state() }),
      python: { found: !!p, telethon: !!(p && p.telethon), fast: !!(p && p.cryptg) },
      sevenZip: !!IN.find7z(),
      jobs: jobsView(), history: hist().slice(-300).reverse(),
    };
  }

  // ------------------------------------------------------------ recherche
  async function search(q, opt) {
    const c = conf();
    const refs = c.channels.map(x => x.ref);
    if (!refs.length) return { q, total: 0, page: 0, pages: 1, items: [], errors: [], empty: 'channels' };
    const key = q + '|' + (q.trim() ? '' : opt.kind) + '|' + refs.join(',') + '|' + account.authorized;
    let hit = cache.get(key);
    if (!hit || Date.now() - hit.at > 5 * 60000 || opt.refresh) {
      // « Pure / filtres » sans texte : toutes les versions de Pure et tous les filtres des canaux
      const qs = q.trim() ? [q] : opt.kind === 'pure' ? ['pure', 'ppfilter', 'filter', 'filtre'] : [q];
      const rows = [], errors = [];
      for (const one of qs) {
        let r;
        if (account.authorized) r = await tgc('search', { channels: refs, q: one, limit: 40 }, 120000);
        else r = await SR.searchPublic(refs, one, o.get);
        rows.push(...(r.rows || []));
        for (const e of r.errors || []) if (!errors.some(x => x.channel === e.channel)) errors.push(e);
      }
      const seenRow = new Set();
      hit = { at: Date.now(), rows: rows.filter(x => { const k = x.channel + '/' + x.id; if (seenRow.has(k)) return false; seenRow.add(k); return true; }), errors };
      cache.set(key, hit);
      if (cache.size > 20) cache.delete(cache.keys().next().value);
      // titres des canaux retenus pour les reglages
      let ch = false;
      for (const row of hit.rows) { const x = c.channels.find(y => y.ref === row.channel || SR.publicName(y.ref) === SR.publicName(row.channel)); if (x && !x.title && row.channelTitle) { x.title = row.channelTitle; ch = true; } }
      if (ch) saveConf(c);
    }
    const r = SR.rank(hit.rows, q.trim() || opt.kind !== 'pure' ? q : 'pure', opt);
    const pi = acRoot() ? IN.pureInfo(acRoot()) : { version: null, filters: [] };
    for (const it of r.items) {
      if (it.paid) { paidKeys.add(it.channel + '/' + it.id); if (it.direct) paidKeys.add(it.direct.url); }
      if (it.kind === 'pure') { it.installedVersion = pi.version; it.newer = !!(it.version && pi.version && pi.version !== '?' && IN.cmpVer(it.version, pi.version) > 0); it.same = !!(it.version && pi.version && IN.cmpVer(it.version, pi.version) === 0); }
      if (it.kind === 'filter' && it.file) { const base = it.file.name.replace(SR.ARCHIVE, '').replace(/\.ini$/i, '').toLowerCase(); it.haveFilter = pi.filters.some(f => f.replace(/\.ini$/i, '').toLowerCase() === base); }
      it.canTg = !!it.file && (SR.ARCHIVE.test(it.file.name || '') || (it.kind === 'filter' && /\.ini$/i.test(it.file.name || '')));
      it.needLogin = it.canTg && !account.authorized;
    }
    return Object.assign(r, { errors: hit.errors, account: account.authorized, pure: pi.version, filters: pi.filters.length });
  }

  // ------------------------------------------------------------ telechargements
  function jobsView() {
    return Array.from(jobs.values()).sort((a, b) => b.created - a.created).map(j => ({ id: j.id, title: j.title, state: j.state, done: j.done, total: j.total, error: j.error,
      file: j.file && path.basename(j.file), analysis: j.analysis && Object.assign({}, j.analysis, { items: j.analysis.items.map(i => Object.assign({}, i, { src: undefined, rels: undefined })) }), installed: j.installed, depot: !!j.depot, created: j.created }));
  }
  function startJob(b) {
    if (paidKeys.has(b.link) || paidKeys.has(b.channel + '/' + b.msg)) throw new Error('Mod payant : achète-le sur la boutique de son créateur');
    const id = U.uid('dl');
    const j = { id, title: String(b.title || 'Téléchargement').slice(0, 120), state: 'download', done: 0, total: +(b.size || 0), created: Date.now(), source: null, abort: {} };
    jobs.set(id, j);
    const work = path.join(dir, 'tmp', id);
    const run = async () => {
      if (b.link) {
        j.source = { link: b.link, post: b.post || null };
        const url = await FE.resolve(b.link, o.get);
        const r = await FE.download(url, work, (d, t) => { j.done = d; j.total = t; }, 0, j.abort);
        j.file = r.path;
      } else {
        if (!account.authorized) throw new Error('Connecte ton compte Telegram pour télécharger les fichiers postés dans les canaux');
        const name = FE.safeName(b.name || ('telegram_' + b.msg + '.zip'));
        fs.mkdirSync(work, { recursive: true });
        j.source = { channel: b.channel, msg: +b.msg, post: b.post || null };
        const r = await tgc('download', { channel: b.channel, msg: +b.msg, out: path.join(work, name), job: id }, 6 * 3600 * 1000);
        j.file = r.path;
      }
      if (j.state === 'cancel') return;
      j.state = 'verify';
      const stage = path.join(work, 'x');
      if (/\.ini$/i.test(j.file)) { fs.mkdirSync(path.join(stage, 'ppfilters'), { recursive: true }); fs.copyFileSync(j.file, path.join(stage, 'ppfilters', path.basename(j.file))); } // filtre poste seul
      else await IN.extract(j.file, stage);
      j.stage = stage;
      j.analysis = IN.analyze(stage, acRoot());
      // extension dont le circuit n'est pas encore installe : on attend, « Réessayer » apres avoir installe le circuit
      j.state = j.analysis.ok ? 'ready' : j.analysis.waitBase ? 'waitbase' : 'refused';
    };
    run().catch(e => { if (j.state !== 'cancel') { j.state = 'error'; j.error = e.message; } IN.rmrf(path.join(work, 'x')); });
    return j;
  }
  // ------------------------------------------------------------ fichiers glisses dans le launcher (page « Installer un mod »)
  // Le navigateur envoie les fichiers un par un ; ils attendent sur le disque du jeu (l'installation est alors un simple deplacement).
  const waitDir = () => path.join(acRoot(), '_ac_paddock_depot');
  function startDepot(b) {
    if (!acRoot() || !fs.existsSync(path.join(acRoot(), 'content'))) throw new Error('Dossier d\'Assetto Corsa introuvable');
    const id = U.uid('dl'), total = +b.total || 0;
    let work = path.join(waitDir(), id);
    try { fs.mkdirSync(path.join(work, 'recu'), { recursive: true }); } catch (e) { work = path.join(dir, 'tmp', id); fs.mkdirSync(path.join(work, 'recu'), { recursive: true }); }
    let free = Infinity; try { const s = fs.statfsSync(work); free = s.bavail * s.bsize; } catch (e) { /* on essaie quand meme */ }
    if (free < total * 2) { IN.rmrf(work); throw new Error('Pas assez de place sur le disque du jeu : il reste ' + (free / 1024 ** 3).toFixed(1) + ' Go'); }
    const j = { id, depot: true, title: String(b.title || 'Fichiers déposés').slice(0, 120), state: 'upload', done: 0, total, created: Date.now(), source: { depot: true }, work, abort: {} };
    jobs.set(id, j);
    return j;
  }
  const depotJob = id => { const j = jobs.get(id); if (!j || !j.depot || j.state !== 'upload') throw new Error('Dépôt annulé'); return j; };
  async function depotFile(id, rel, req) {
    const j = depotJob(id), clean = DEPOT.relPath(rel);
    if (!clean) throw new Error('Nom de fichier refusé : ' + rel);
    const to = path.join(j.work, 'recu', clean);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    j.abort.abort = () => req.destroy();
    req.on('data', c => { j.done += c.length; });
    await pipeline(req, fs.createWriteStream(to));
  }
  function depotEnd(id) {
    const j = depotJob(id), recu = path.join(j.work, 'recu');
    j.state = 'verify';
    const run = async () => {
      const top = fs.readdirSync(recu);
      const one = top.length === 1 && DEPOT.ARCHIVE.test(top[0]) && fs.statSync(path.join(recu, top[0])).isFile();
      j.stage = one ? path.join(j.work, 'x') : recu;
      if (one) { await IN.extract(path.join(recu, top[0]), j.stage); IN.rmrf(recu); }
      const an = await DEPOT.inspect(j.stage, acRoot(), j.title);
      if (j.state === 'verify') setDepot(j, an);
    };
    run().catch(e => { if (j.state !== 'cancel') { j.state = 'error'; j.error = e.message; } IN.rmrf(j.work); });
    return j;
  }
  function setDepot(j, an) { j.analysis = an; j.state = an.ok ? 'ready' : an.waitBase ? 'waitbase' : 'refused'; if (j.state === 'refused') IN.rmrf(j.work); }
  async function installDepot(j, pick, opts) {
    if (j.busy) throw new Error('Installation déjà en cours');
    j.busy = true;
    try {
      const { done, errors } = DEPOT.install(await DEPOT.inspect(j.stage, acRoot(), j.title), acRoot(), pick, { title: j.title, depot: true }, opts);
      saveHist(hist().concat(done));
      j.state = 'done'; j.error = errors.join(' · '); j.installed = done.map(d => ({ type: d.type, id: d.id, name: d.name, car: d.car }));
      IN.rmrf(j.work);
    } finally { j.busy = false; if (o.contentChanged) o.contentChanged(); }
    return j;
  }
  async function recheckJob(id) {
    const j = jobs.get(id);
    if (!j || !j.stage || (j.state !== 'waitbase' && j.state !== 'ready')) throw new Error('Rien à revérifier');
    if (j.depot) { setDepot(j, await DEPOT.inspect(j.stage, acRoot(), j.title)); return j; }
    j.analysis = IN.analyze(j.stage, acRoot());
    j.state = j.analysis.ok ? 'ready' : j.analysis.waitBase ? 'waitbase' : 'refused';
    return j;
  }
  // circuit de base d'une extension : deja installe ? sinon quoi chercher
  function baseInfo(title) {
    const b = SR.baseOf(title);
    if (!b) return { base: null, installed: [] };
    const tracks = (o.content && o.content() && o.content().tracks) || {};
    const C = (() => { try { return require('../donnees/circuits').CIRCUITS; } catch (e) { return {}; } })();
    const n = s => U.stripAccents(String(s || '')).toLowerCase().replace(/[_.+-]+/g, ' ');
    const ids = new Set();
    for (const [key, c] of Object.entries(C)) if (n(key) === b.circuit || n(c.name) === b.circuit) for (const t of c.tracks || []) ids.add(t[0]);
    const squash = s => n(s).replace(/\s+/g, '');
    const installed = [];
    for (const [id, t] of Object.entries(tracks)) {
      const names = Object.values(t.layouts || {}).map(l => l.name);
      if (ids.has(id) || squash(id).includes(squash(b.circuit)) || names.some(x => squash(x).includes(squash(b.circuit))))
        installed.push({ id, name: names[0] || id, layouts: Object.keys(t.layouts || {}).length, maker: !!(b.maker && n(id).includes(b.maker)) });
    }
    installed.sort((x, y) => y.maker - x.maker);
    return { base: b, installed: installed.slice(0, 6) };
  }
  async function installJob(id, pick, opts) {
    const j = jobs.get(id);
    if (!j || j.state !== 'ready') throw new Error('Rien à installer pour ce téléchargement');
    if (j.depot) return installDepot(j, pick, opts);
    j.analysis = IN.analyze(j.stage, acRoot()); // reverifie juste avant
    const done = IN.install(j.analysis, acRoot(), pick, Object.assign({ title: j.title }, j.source));
    if (!done.length) throw new Error('Choisis au moins une voiture ou un circuit');
    saveHist(hist().concat(done));
    j.state = 'done'; j.installed = done.map(d => ({ type: d.type, id: d.id, name: d.name }));
    IN.rmrf(path.join(dir, 'tmp', id));
    if (o.contentChanged) o.contentChanged();
    return j;
  }
  function cancelJob(id) {
    const j = jobs.get(id);
    if (!j) return;
    if (j.busy) throw new Error('Installation en cours');
    const was = j.state;
    j.state = 'cancel';
    if ((was === 'download' || was === 'upload') && j.abort.abort) j.abort.abort();
    IN.rmrf(j.work || path.join(dir, 'tmp', id));
    jobs.delete(id);
  }
  function removeInstalled(b) {
    const h = hist();
    const i = h.findIndex(x => x.type === b.type && x.id === b.id && x.at === +b.at);
    if (i < 0) throw new Error('Élément introuvable dans l\'historique');
    const r = IN.remove(h[i], acRoot());
    h[i] = Object.assign({}, h[i], { removed: Date.now() });
    saveHist(h);
    if (o.contentChanged) o.contentChanged();
    return r;
  }
  // au demarrage : dossiers temporaires d'une session precedente
  setTimeout(() => { for (const t of [path.join(dir, 'tmp'), acRoot() && waitDir()]) try { for (const d of fs.readdirSync(t)) if (!jobs.has(d)) IN.rmrf(path.join(t, d)); } catch (e) { /* */ } }, 20000).unref();

  // ------------------------------------------------------------ routes /api/v2/tg/*
  async function handle(req, res, p, url) {
    try {
      if (p === '/tg/status') return send(res, 200, await status());
      if (p === '/tg/jobs') return send(res, 200, jobsView());
      if (p === '/tg/search') return send(res, 200, await search(url.searchParams.get('q') || '', { kind: url.searchParams.get('kind'), page: url.searchParams.get('page'), per: url.searchParams.get('per'), refresh: url.searchParams.get('refresh') === '1' }));
      if (p === '/tg/base') return send(res, 200, baseInfo(url.searchParams.get('title') || ''));
      if (p === '/tg/dialogs') { if (!account.authorized) throw new Error('Connecte d\'abord ton compte'); return send(res, 200, await tgc('dialogs', {}, 60000)); }
      if (req.method !== 'POST') return fail(res, 'Action inconnue', 404);
      if (p === '/tg/depot-fichier') { await depotFile(url.searchParams.get('job'), url.searchParams.get('chemin'), req); return send(res, 200, { ok: true }); }
      const b = await readBody(req);
      if (p === '/tg/config') {
        const c = conf();
        if (b.apiId !== undefined) { const v = String(b.apiId).trim(); if (v && !/^\d{3,12}$/.test(v)) throw new Error('L\'api_id est un nombre'); c.apiId = v; }
        if (b.apiHash !== undefined && String(b.apiHash).trim()) { const v = String(b.apiHash).trim(); if (!/^[0-9a-f]{32}$/i.test(v)) throw new Error('L\'api_hash fait 32 caractères (chiffres et lettres a à f)'); c.apiHash = v; }
        saveConf(c); return send(res, 200, await status());
      }
      if (p === '/tg/channels') {
        const c = conf();
        if (b.add) {
          const ref = String(b.add).trim().slice(0, 200);
          const pub = SR.publicName(ref);
          const norm = pub ? '@' + pub : /^id:-?\d+$/.test(ref) ? ref : null;
          if (!norm) throw new Error('Nom de canal non reconnu : colle son lien t.me/… ou son @nom');
          if (!c.channels.some(x => x.ref.toLowerCase() === norm.toLowerCase())) c.channels.push({ ref: norm, title: String(b.title || '').slice(0, 80) });
        }
        if (b.remove) c.channels = c.channels.filter(x => x.ref !== b.remove);
        saveConf(c); cache.clear(); return send(res, 200, await status());
      }
      if (p === '/tg/module') { await W.installTelethon(() => !Array.from(jobs.values()).some(j => j.state === 'download' && j.source && j.source.channel)); return send(res, 200, await status()); }
      if (p === '/tg/login') {
        await connect();
        if (account.authorized) return send(res, 200, await status());
        const phone = String(b.phone || conf().phone || '').replace(/[\s.-]/g, '');
        if (!/^\+\d{8,15}$/.test(phone)) throw new Error('Numéro au format international, ex. +33612345678');
        const c = conf(); c.phone = phone; saveConf(c);
        await tgc('send_code', { phone });
        account.step = 'code';
        return send(res, 200, await status());
      }
      if (p === '/tg/code') {
        const r = await tgc('sign_in', b.password ? { password: String(b.password) } : { code: String(b.code || '') });
        account = Object.assign(account, { authorized: !!r.authorized, me: r.me || null, step: r.authorized ? 'on' : r.need_password ? 'password' : 'code' });
        cache.clear();
        return send(res, 200, await status());
      }
      if (p === '/tg/logout') {
        try { await tgc('logout', {}); } catch (e) { /* deja deconnecte */ }
        W.stop(); account = { authorized: false, me: null, step: 'off', error: '' };
        try { fs.unlinkSync(path.join(dir, 'session.session')); } catch (e) { /* */ }
        cache.clear(); return send(res, 200, await status());
      }
      if (p === '/tg/download') {
        if (b.link && !/^https?:\/\//.test(String(b.link))) throw new Error('Lien refusé');
        if (!b.link && !(b.channel && b.msg)) throw new Error('Rien à télécharger');
        startJob(b); return send(res, 200, jobsView());
      }
      if (p === '/tg/depot') return send(res, 200, { job: startDepot(b).id });
      if (p === '/tg/depot-fin') { depotEnd(String(b.job || '')); return send(res, 200, jobsView()); }
      if (p === '/tg/install') { await installJob(String(b.job || ''), Array.isArray(b.pick) ? b.pick.map(String) : null, b.opts && typeof b.opts === 'object' ? b.opts : null); return send(res, 200, await status()); }
      if (p === '/tg/recheck') { await recheckJob(String(b.job || '')); return send(res, 200, await status()); }
      if (p === '/tg/cancel') { cancelJob(String(b.job || '')); return send(res, 200, jobsView()); }
      if (p === '/tg/remove') { const r = removeInstalled(b); return send(res, 200, Object.assign(await status(), { result: r })); }
      return fail(res, 'Action inconnue', 404);
    } catch (e) {
      return fail(res, e, 400);
    }
  }
  return { handle, search, status, startJob, startDepot, installJob, baseInfo, recheckJob, cancelJob, removeInstalled, autoConnect, jobs };
};
