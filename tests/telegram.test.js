'use strict';
// Source Telegram de « Trouver » : lecture de la page publique d'un canal, classement, verification et installation
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const SR = require('../app/lib/telegram/search');
const IN = require('../app/lib/telegram/install');
const FE = require('../app/lib/telegram/fetch');

const post = (id, o) => `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="acmods/${id}" data-view="x">
<div class="tgme_widget_message_bubble">${o.doc ? `<a class="tgme_widget_message_document_wrap" href="https://t.me/acmods/${id}"><div class="tgme_widget_message_document"><div class="tgme_widget_message_document_title accent_color" dir="auto">${o.doc}</div><div class="tgme_widget_message_document_extra" dir="auto">${o.size}</div></div></a>` : ''}
<div class="tgme_widget_message_text js-message_text" dir="auto">${o.text}</div>
<div class="tgme_widget_message_footer compact js-message_footer"><div class="tgme_widget_message_info short js-message_info"><span class="tgme_widget_message_views">${o.views}</span><span class="copyonly"></span><span class="tgme_widget_message_meta"><a class="tgme_widget_message_date" href="https://t.me/acmods/${id}"><time datetime="${o.date}" class="time">12:00</time></a></span></div></div></div></div></div>`;
const PAGE = `<html><head><meta property="og:title" content="AC Mods &amp; Tracks"></head><body><div class="tgme_channel_info"></div>
${post(10, { doc: 'vrc_2005_renault_r25.7z', size: '245.3 MB', text: 'Renault R25 2005 by VRC<br/>Bon mod', views: '12.4K', date: '2025-05-01T10:00:00+00:00' })}
${post(11, { text: 'F1 2005 pack <a href="https://www.mediafire.com/file/abc/pack.rar/file" target="_blank">mediafire</a> et <a href="https://t.me/autre">canal</a>', views: '3.1K', date: '2024-02-01T10:00:00+00:00' })}
${post(12, { doc: 'skin_r25_alonso.zip', size: '300 KB', text: 'skin R25 2005', views: '800', date: '2025-01-01T10:00:00+00:00' })}
${post(13, { text: 'F1 2005 en early access sur <a href="https://www.patreon.com/x">Patreon</a>', views: '5K', date: '2025-06-01T10:00:00+00:00' })}
${post(14, { doc: 'monza_1966.zip', size: '1.2 GB', text: 'Circuit Monza 1966 track', views: '9K', date: '2025-03-01T10:00:00+00:00' })}
</body></html>`;

test('page publique d\'un canal : messages, fichiers, liens, vues', () => {
  const rows = SR.parsePublic(PAGE, 'acmods');
  assert.strictEqual(rows.length, 5);
  assert.strictEqual(rows[0].channelTitle, 'AC Mods & Tracks');
  assert.deepStrictEqual(rows[0].file, { name: 'vrc_2005_renault_r25.7z', size: Math.round(245.3 * 1024 * 1024), mime: '' });
  assert.strictEqual(rows[0].views, 12400);
  assert.match(rows[0].text, /Renault R25 2005 by VRC\nBon mod/);
  assert.deepStrictEqual(rows[1].links, ['https://www.mediafire.com/file/abc/pack.rar/file', 'https://t.me/autre']);
  assert.strictEqual(rows[1].url, 'https://t.me/acmods/11');
});

test('nom de canal public', () => {
  assert.strictEqual(SR.publicName('https://t.me/s/acmods'), 'acmods');
  assert.strictEqual(SR.publicName('@acmods'), 'acmods');
  assert.strictEqual(SR.publicName('t.me/acmods/12'), null); // sans https : on accepte seulement @nom ou lien complet
  assert.strictEqual(SR.publicName('https://t.me/+AbCdEf'), null); // lien d'invitation prive
});

test('classement : la vraie voiture avant la skin, le payant et le circuit', () => {
  const rows = SR.parsePublic(PAGE, 'acmods');
  const r = SR.rank(rows, 'F1 2005 R25', { per: 10 });
  assert.strictEqual(r.items[0].file.name, 'vrc_2005_renault_r25.7z');
  assert.ok(r.items[0].reasons.includes('★ VRC'));
  const skin = r.items.find(x => x.file && /skin/.test(x.file.name));
  const paid = r.items.find(x => /patreon/i.test(x.text));
  assert.ok(r.items.indexOf(skin) > 0 && skin.kind === 'skin');
  assert.ok(paid.reasons.includes('Payant') && paid.paid);
  assert.strictEqual(paid.shop.host, 'Patreon'); // lien boutique, sans penalite de score
  assert.strictEqual(SR.score({ text: 'F1 2005 early access patreon', links: ['https://www.mediafire.com/file/a/x.zip/file'] }, SR.queryInfo('f1 2005')).score,
    SR.score({ text: 'F1 2005', links: ['https://www.mediafire.com/file/a/x.zip/file'] }, SR.queryInfo('f1 2005')).score);
  // circuits seulement
  const t = SR.rank(rows, 'monza', { kind: 'track' });
  assert.strictEqual(t.total, 1);
  assert.strictEqual(t.items[0].kind, 'track');
  // extension de circuit : a part, jamais avec les circuits
  const ext = [{ channel: '@a', id: 1, text: 'Monza 1966 extra layouts', file: { name: 'monza66_layouts_addon.zip', size: 5e7 }, links: [] }, { channel: '@a', id: 2, text: 'Monza 1966 track', file: { name: 'monza66.zip', size: 9e8 }, links: [] }];
  assert.deepStrictEqual(SR.rank(ext, 'monza', { kind: 'track' }).items.map(x => x.id), [2]);
  assert.deepStrictEqual(SR.rank(ext, 'monza', { kind: 'trackext' }).items.map(x => x.id), [1]);
  // extensions des circuits F1 2026 (sans le mot « track ») : jamais dans les voitures
  const f26 = ['Las Vegas F1 2026 Extension 4.0.zip', 'Abu Dhabi CHQ F1 2026 Extension 5.0 [chq Abu Dhabi].zip', 'Interlagos F1 2026 Extension 6.1.zip', 'Losail F1 2026 Extension 4.0 PREVIEW 1.zip', 'Mexico F1 2026 Extension 8.0 (ACU).zip', 'TRP F1-2026-Season-Part-2 V3.0.zip']
    .map((n, i) => ({ channel: '@a', id: i + 1, text: '', file: { name: n, size: 8e7 }, links: [] }));
  assert.deepStrictEqual(SR.rank(f26, 'F1 2026', { kind: 'car' }).items.map(x => x.id), [6]);
  assert.strictEqual(SR.rank(f26, 'F1 2026', { kind: 'trackext' }).total, 5);
  // le lien MediaFire est telechargeable directement, pas le lien vers un autre canal
  const mf = r.items.find(x => x.id === 11);
  assert.strictEqual(mf.direct.host, 'MediaFire');
  assert.strictEqual(mf.links.length, 1);
});

test('tri strict : circuits, extensions, voitures, skins et le reste a part', () => {
  const k = n => SR.score({ file: { name: n, size: 1e8 }, text: '', links: [] }, SR.queryInfo('')).kind;
  const want = { 'Las Vegas F1 2026 Extension 4.0.zip': 'trackext', 'Mexico F1 2026 Extension 8.0 (ACU).zip': 'trackext', 'Nordschleife Tourist update 1.2.zip': 'trackext',
    'Jeddah 2021 CHQ.zip': 'track', 'Spa 24h.zip': 'track', 'Red Bull Ring 2023.zip': 'track', 'Imola 2005.zip': 'track',
    'TRP F1-2026-Season-Part-2 V3.0.zip': 'car', 'vrc_2005_renault_r25.7z': 'car', 'Red Bull RB21 2025.zip': 'car', 'mclaren_mp4_20.7z': 'car', 'formula_hybrid_2005.zip': 'car',
    'skin_r25_alonso.zip': 'skin', 'random_pack_v2.zip': 'other' };
  for (const [n, kind] of Object.entries(want)) assert.strictEqual(k(n), kind, n);
  assert.deepStrictEqual(SR.baseOf('Abu Dhabi CHQ F1 2026 Extension 5.0'), { circuit: 'abu dhabi', maker: 'chq', query: 'abu dhabi chq' });
});

test('recherche publique : canaux prives signales, page relue sans resultat', async () => {
  const asked = [];
  const get = async u => { asked.push(u); return /q=F1%202005/.test(u) ? '<div class="tgme_channel_info"></div>' : PAGE; };
  const r = await SR.searchPublic(['@acmods', 'https://t.me/+secret'], 'F1 2005', get);
  assert.strictEqual(r.errors.length, 1);
  assert.match(r.errors[0].error, /privé/);
  assert.strictEqual(asked.length, 2); // 2e essai avec le mot le plus long
  assert.strictEqual(r.rows.length, 5);
});

test('liens : Google Drive, Dropbox, Pixeldrain, MediaFire, pages refusees', async () => {
  assert.strictEqual(await FE.resolve('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing'), 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMn&export=download&confirm=t');
  assert.match(await FE.resolve('https://www.dropbox.com/s/xx/car.zip?dl=0'), /dl=1$/);
  assert.strictEqual(await FE.resolve('https://pixeldrain.com/u/abc123'), 'https://pixeldrain.com/api/file/abc123?download');
  assert.strictEqual(await FE.resolve('https://www.mediafire.com/file/abc/pack.rar/file', async () => '<a class="input popsok" aria-label="Download file" href="https://download1500.mediafire.com/xyz/pack.rar" id="downloadButton">'), 'https://download1500.mediafire.com/xyz/pack.rar');
  await assert.rejects(FE.resolve('https://mega.nz/file/abc'), /navigateur/);
  assert.strictEqual(FE.safeName('../..\\evil:name?.zip'), '_.._evil_name_.zip');
});

// sous Windows, Python s'appelle « python » (python3 n'y est souvent qu'un raccourci vers le Microsoft Store)
const PY = ['python3', 'python'].find(c => { try { cp.execFileSync(c, ['-c', 'import zipfile'], { stdio: 'ignore' }); return true; } catch (e) { return false; } });
const hasZip = () => !!PY;
function makeZip(zip, files) {
  const src = 'import sys,zipfile,json\nz=zipfile.ZipFile(sys.argv[1],"w")\nfor k,v in json.loads(sys.argv[2]).items(): z.writestr(k,v)\nz.close()';
  cp.execFileSync(PY, ['-I', '-c', src, zip, JSON.stringify(files)]);
}

test('archive : voiture et circuit reconnus, installes avec sauvegarde, puis retires', { skip: !hasZip() }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-tg-'));
  const ac = path.join(tmp, 'ac');
  fs.mkdirSync(path.join(ac, 'content', 'cars', 'vrc_r25', 'old'), { recursive: true });
  const zip = path.join(tmp, 'pack.zip');
  makeZip(zip, {
    'Pack R25/content/cars/vrc_r25/data.acd': 'x', 'Pack R25/content/cars/vrc_r25/ui/ui_car.json': '{"name": "Renault R25"}', 'Pack R25/content/cars/vrc_r25/r25.kn5': 'k',
    'Pack R25/content/tracks/monza66/monza66.kn5': 'k', 'Pack R25/content/tracks/monza66/ui/ui_track.json': '{"name": "Monza 1966"}', 'Pack R25/content/tracks/monza66/data/surfaces.ini': '',
    'Pack R25/extension/config/cars/vrc_r25.ini': '', 'Pack R25/LISEZMOI.txt': 'merci',
  });
  const stage = path.join(tmp, 'x');
  await IN.extract(zip, stage);
  const an = IN.analyze(stage, ac);
  assert.ok(an.ok, an.problems.join());
  assert.deepStrictEqual(an.items.map(i => [i.type, i.id, i.name, i.exists]).sort(), [['car', 'vrc_r25', 'Renault R25', true], ['track', 'monza66', 'Monza 1966', false]]);
  const done = IN.install(an, ac, null, { title: 'test' });
  assert.strictEqual(done.length, 2);
  assert.ok(fs.existsSync(path.join(ac, 'content', 'cars', 'vrc_r25', 'data.acd')));
  assert.ok(fs.existsSync(path.join(ac, 'content', 'tracks', 'monza66', 'ui', 'ui_track.json')));
  const car = done.find(d => d.type === 'car');
  assert.ok(car.backup && fs.existsSync(path.join(ac, car.backup, 'old')), 'ancienne voiture sauvegardee');
  // retrait : le mod part dans _ac_paddock_retirees, l'ancienne version revient
  const r = IN.remove(car, ac);
  assert.ok(r.restored);
  assert.ok(fs.existsSync(path.join(ac, 'content', 'cars', 'vrc_r25', 'old')));
  assert.ok(fs.existsSync(path.join(ac, r.retired, 'data.acd')));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('extension de circuit : par-dessus le circuit, sans l\'ecraser, et retrait de ses seuls fichiers', { skip: !hasZip() }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-tg-'));
  const ac = path.join(tmp, 'ac');
  const base = path.join(ac, 'content', 'tracks', 'monza66');
  fs.mkdirSync(path.join(base, 'ui', 'gp'), { recursive: true });
  fs.writeFileSync(path.join(base, 'monza66.kn5'), 'BASE');
  fs.writeFileSync(path.join(base, 'models_gp.ini'), 'GP');
  fs.writeFileSync(path.join(base, 'ui', 'gp', 'ui_track.json'), '{"name": "Monza 1966 - GP"}');
  const zip = path.join(tmp, 'ext.zip');
  makeZip(zip, { 'monza66/ui/junior/ui_track.json': '{"name": "Monza Junior"}', 'monza66/models_junior.ini': 'J', 'monza66/models_gp.ini': 'GP v2',
    'extension/config/tracks/monza66.ini': '[LIGHTS]', 'extension/config/tracks/spa.ini': '[X]' });
  await IN.extract(zip, path.join(tmp, 'x'));
  const an = IN.analyze(path.join(tmp, 'x'), ac);
  assert.ok(an.ok, an.problems.join());
  const by = Object.fromEntries(an.items.map(i => [i.ext + ':' + i.id, i]));
  assert.strictEqual(by['layout:monza66'].type, 'trackext');
  assert.strictEqual(by['layout:monza66'].mode, 'merge');
  assert.match(by['layout:monza66'].name, /^Extension de Monza 1966$/);
  assert.strictEqual(by['csp:monza66'].mode, 'merge');
  assert.strictEqual(by['csp:spa'].mode, 'needsBase'); // circuit de base absent : pas installe
  const done = IN.install(an, ac, null, {});
  assert.deepStrictEqual(done.map(d => d.ext + ':' + d.id).sort(), ['csp:monza66', 'layout:monza66']);
  assert.strictEqual(fs.readFileSync(path.join(base, 'monza66.kn5'), 'utf8'), 'BASE', 'le circuit n\'est pas ecrase');
  assert.strictEqual(fs.readFileSync(path.join(base, 'models_gp.ini'), 'utf8'), 'GP v2');
  assert.ok(fs.existsSync(path.join(base, 'ui', 'junior', 'ui_track.json')));
  assert.ok(fs.existsSync(path.join(ac, 'extension', 'config', 'tracks', 'monza66.ini')));
  assert.ok(!fs.existsSync(path.join(ac, 'extension', 'config', 'tracks', 'spa.ini')));
  const lay = done.find(d => d.ext === 'layout');
  const r = IN.remove(lay, ac);
  assert.ok(r.restored);
  assert.strictEqual(fs.readFileSync(path.join(base, 'models_gp.ini'), 'utf8'), 'GP', 'fichier remplace remis');
  assert.ok(!fs.existsSync(path.join(base, 'models_junior.ini')));
  assert.ok(!fs.existsSync(path.join(base, 'ui', 'junior', 'ui_track.json')));
  assert.strictEqual(fs.readFileSync(path.join(base, 'monza66.kn5'), 'utf8'), 'BASE');
  // extension seule sans le circuit : refusee
  const an2 = IN.analyze(path.join(tmp, 'x'), path.join(tmp, 'vide'));
  assert.ok(!an2.ok);
  assert.match(an2.problems[0], /circuit de base/);
  assert.ok(an2.waitBase, 'extension en attente de son circuit');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Pure et filtres : reconnus, version comparee, copies par-dessus et retires', { skip: !hasZip() }, async () => {
  const qi = SR.queryInfo('pure');
  assert.strictEqual(SR.score({ file: { name: 'Pure_v2.4.1.zip', size: 2e7 }, text: 'Pure 2.4.1 weather', links: [] }, qi).kind, 'pure');
  assert.strictEqual(SR.score({ file: { name: 'Pure_v2.4.1.zip', size: 2e7 }, text: '', links: [] }, qi).version, '2.4.1');
  assert.strictEqual(SR.score({ file: { name: 'cinematic_ppfilter.ini', size: 4000 }, text: 'Mon filtre', links: [] }, qi).kind, 'filter');
  assert.ok(IN.cmpVer('2.4.1', '2.4') > 0 && IN.cmpVer('2.3', '2.3.0') === 0);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-tg-'));
  const ac = path.join(tmp, 'ac');
  fs.mkdirSync(path.join(ac, 'extension', 'weather', 'pure'), { recursive: true });
  fs.writeFileSync(path.join(ac, 'extension', 'weather', 'pure', 'manifest.ini'), '[ABOUT]\nVERSION=2.3\n');
  fs.writeFileSync(path.join(ac, 'extension', 'weather', 'pure', 'weather.lua'), 'old');
  fs.mkdirSync(path.join(ac, 'system', 'cfg', 'ppfilters'), { recursive: true });
  fs.writeFileSync(path.join(ac, 'system', 'cfg', 'ppfilters', 'default.ini'), '[TONEMAPPING]');
  assert.deepStrictEqual(IN.pureInfo(ac), { version: '2.3', filters: ['default.ini'] });
  const zip = path.join(tmp, 'pure.zip');
  makeZip(zip, { 'Pure 2.4/extension/weather/pure/manifest.ini': '[ABOUT]\nVERSION=2.4\n', 'Pure 2.4/extension/weather/pure/weather.lua': 'new',
    'Pure 2.4/apps/lua/PureConfig/PureConfig.lua': 'app', 'Pure 2.4/system/cfg/ppfilters/pure.ini': '[TONEMAPPING]', 'Pure 2.4/LISEZMOI.txt': 'x' });
  await IN.extract(zip, path.join(tmp, 'x'));
  const an = IN.analyze(path.join(tmp, 'x'), ac);
  assert.ok(an.ok, an.problems.join());
  assert.deepStrictEqual(an.items.map(i => [i.type, i.version, i.installed]), [['pure', '2.4', '2.3']]);
  const done = IN.install(an, ac, null, {});
  assert.strictEqual(fs.readFileSync(path.join(ac, 'extension', 'weather', 'pure', 'weather.lua'), 'utf8'), 'new');
  assert.ok(fs.existsSync(path.join(ac, 'apps', 'lua', 'PureConfig', 'PureConfig.lua')));
  assert.ok(!fs.existsSync(path.join(ac, 'LISEZMOI.txt')), 'seuls apps, extension, system sont copies');
  assert.strictEqual(IN.pureInfo(ac).version, '2.4');
  IN.remove(done[0], ac);
  assert.strictEqual(fs.readFileSync(path.join(ac, 'extension', 'weather', 'pure', 'weather.lua'), 'utf8'), 'old');
  assert.strictEqual(IN.pureInfo(ac).version, '2.3');
  assert.ok(!fs.existsSync(path.join(ac, 'apps', 'lua', 'PureConfig', 'PureConfig.lua')));
  assert.ok(fs.existsSync(path.join(ac, 'system', 'cfg', 'ppfilters', 'default.ini')));
  // filtres seuls dans une archive
  const z2 = path.join(tmp, 'f.zip');
  makeZip(z2, { 'Filtres/Cinematic.ini': '[TONEMAPPING]\n[DOF]\n', 'Filtres/LISEZMOI.ini': '[INFO]' });
  await IN.extract(z2, path.join(tmp, 'y'));
  const an2 = IN.analyze(path.join(tmp, 'y'), ac);
  assert.deepStrictEqual(an2.items.map(i => i.type + ':' + i.id), ['filter:Cinematic']);
  IN.install(an2, ac, null, {});
  assert.ok(fs.existsSync(path.join(ac, 'system', 'cfg', 'ppfilters', 'Cinematic.ini')));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('archive avec un programme : refusee', { skip: !hasZip() }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-tg-'));
  const zip = path.join(tmp, 'p.zip');
  makeZip(zip, { 'cars/x_car/data.acd': 'x', 'install.bat': 'del *' });
  await IN.extract(zip, path.join(tmp, 'x'));
  const an = IN.analyze(path.join(tmp, 'x'), null);
  assert.ok(!an.ok);
  assert.match(an.problems[0], /programmes/);
  assert.throws(() => IN.install(an, tmp, null), /programmes/);
  const zip2 = path.join(tmp, 'skin.zip');
  makeZip(zip2, { 'skins/alonso/livery.png': 'x' });
  await IN.extract(zip2, path.join(tmp, 'y'));
  assert.match(IN.analyze(path.join(tmp, 'y'), null).problems[0], /Aucune voiture/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('module : canaux, recherche publique et parcours complet d\'un lien', { skip: !hasZip() }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-tg-'));
  const ac = path.join(tmp, 'ac'); fs.mkdirSync(path.join(ac, 'content', 'cars'), { recursive: true });
  const zip = path.join(tmp, 'car.zip');
  makeZip(zip, { 'abc_car/data.acd': 'x', 'abc_car/ui/ui_car.json': '{"name":"ABC"}' });
  // petit serveur local qui sert l'archive (lien direct)
  const http = require('http');
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': fs.statSync(zip).size }); fs.createReadStream(zip).pipe(res); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const link = 'http://127.0.0.1:' + srv.address().port + '/car.zip';
  let changed = 0;
  const fakeWorker = { onEvent() {}, call: async () => { throw new Error('pas de compte'); }, findPython: async () => null, state: () => 'off', stop() {}, installTelethon: async () => ({}) };
  const content = { tracks: { vegas_strip: { layouts: { f1_2025: { name: 'Las Vegas Strip Circuit' } } }, monza: { layouts: { gp: { name: 'Monza' } } } } };
  const TG = require('../app/lib/telegram')({ data: path.join(tmp, 'data'), cfg: () => ({ acRoot: ac }), content: () => content, contentChanged: () => changed++, worker: fakeWorker, get: async () => PAGE });
  const bi = TG.baseInfo('Las Vegas F1 2026 Extension 4.0');
  assert.strictEqual(bi.base.circuit, 'las vegas');
  assert.deepStrictEqual(bi.installed.map(t => t.id), ['vegas_strip']);
  assert.deepStrictEqual(TG.baseInfo('Interlagos F1 2026 Extension 6.1').installed, []);
  const call = async (p, body, q) => {
    let out = null, code = 0;
    const res = { writeHead: c => { code = c; }, end: b => { out = JSON.parse(b); } };
    const req = { method: body ? 'POST' : 'GET', on: (ev, f) => { if (ev === 'data' && body) f(Buffer.from(JSON.stringify(body))); if (ev === 'end') f(); } };
    await TG.handle(req, res, p, new URL('http://x/api/v2' + p + (q || '')));
    return { code, out };
  };
  assert.strictEqual((await call('/tg/search', null, '?q=r25')).out.empty, 'channels');
  assert.strictEqual((await call('/tg/channels', { add: 'pas un canal !' })).code, 400);
  const st = await call('/tg/channels', { add: 'https://t.me/s/acmods' });
  assert.deepStrictEqual(st.out.config.channels.map(c => c.ref), ['@acmods']);
  const s = (await call('/tg/search', null, '?q=renault%20r25&per=3')).out;
  assert.strictEqual(s.items[0].file.name, 'vrc_2005_renault_r25.7z');
  assert.ok(s.items[0].needLogin, 'fichier poste dans le canal : il faut le compte');
  // mod payant : pas de telechargement automatique
  const paidRes = (await call('/tg/search', null, '?q=early%20access&per=10')).out.items.find(x => x.paid);
  assert.ok(paidRes);
  assert.match((await call('/tg/download', { channel: paidRes.channel, msg: paidRes.id, link: 'https://www.patreon.com/x' })).out.error || '', /payant/i);
  // fichier du canal sans compte : refuse proprement
  await call('/tg/download', { channel: '@acmods', msg: 10, name: 'x.7z', title: 'R25' });
  await new Promise(r => setTimeout(r, 50));
  assert.match(TG.status && (await call('/tg/jobs')).out[0].error, /Connecte ton compte/);
  // lien direct : telecharge, verifie, puis installe sur accord
  await call('/tg/download', { link, title: 'ABC' });
  let j;
  for (let i = 0; i < 100; i++) { j = (await call('/tg/jobs')).out.find(x => x.title === 'ABC'); if (j.state !== 'download' && j.state !== 'verify') break; await new Promise(r => setTimeout(r, 50)); }
  assert.strictEqual(j.state, 'ready', j.error);
  assert.deepStrictEqual(j.analysis.items.map(i => i.id), ['abc_car']);
  assert.ok(!fs.existsSync(path.join(ac, 'content', 'cars', 'abc_car')), 'rien n\'est installe avant l\'accord');
  const after = (await call('/tg/install', { job: j.id })).out;
  assert.ok(fs.existsSync(path.join(ac, 'content', 'cars', 'abc_car', 'data.acd')));
  assert.strictEqual(changed, 1);
  assert.strictEqual(after.history[0].id, 'abc_car');
  const rm = (await call('/tg/remove', { type: 'car', id: 'abc_car', at: after.history[0].at })).out;
  assert.ok(rm.history[0].removed);
  assert.ok(!fs.existsSync(path.join(ac, 'content', 'cars', 'abc_car')));
  srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('filtre avec ses scripts (C13…) : tout est installe, sauvegarde, puis retire', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-flt-'));
  const ac = path.join(tmp, 'ac'), stage = path.join(tmp, 'x');
  const put = (root, rel, txt) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, txt); };
  const read = rel => fs.readFileSync(path.join(ac, rel), 'utf8');
  const pp = 'system/cfg/ppfilters/';
  put(ac, pp + 'C13AEGIS.ini', 'ancien'); put(ac, pp + 'purelcs_scripts/C13AEGIS.lua', 'ancien'); put(ac, pp + 'purelcs_scripts/pure.lua', 'pure');
  put(stage, 'C13/' + pp + 'C13AEGIS.ini', 'neuf'); put(stage, 'C13/' + pp + 'purelcs_scripts/C13AEGIS.lua', 'neuf');
  put(stage, 'C13/' + pp + 'purelcs_scripts/C13Spice/x.fx', 'neuf'); put(stage, 'C13/extension/textures/color_grading/c.cube', 'neuf'); put(stage, 'C13/LISEZMOI.txt', 'merci');
  const an = IN.analyze(stage, ac);
  assert.ok(an.ok, an.problems.join());
  assert.deepStrictEqual(an.items.map(i => [i.type, i.id, i.exists, i.files]), [['filter', 'C13AEGIS', true, 4]]);
  const [rec] = IN.install(an, ac, null, null);
  assert.strictEqual(read(pp + 'purelcs_scripts/C13AEGIS.lua'), 'neuf');
  assert.strictEqual(read(pp + 'purelcs_scripts/C13Spice/x.fx'), 'neuf');
  assert.strictEqual(read('extension/textures/color_grading/c.cube'), 'neuf');
  assert.ok(!fs.existsSync(path.join(ac, 'LISEZMOI.txt')));
  IN.remove(JSON.parse(JSON.stringify(rec)), ac);
  assert.strictEqual(read(pp + 'C13AEGIS.ini'), 'ancien');
  assert.strictEqual(read(pp + 'purelcs_scripts/C13AEGIS.lua'), 'ancien');
  assert.strictEqual(read(pp + 'purelcs_scripts/pure.lua'), 'pure');
  assert.ok(!fs.existsSync(path.join(ac, 'extension/textures/color_grading/c.cube')));
  // archive qui commence directement au dossier ppfilters
  const s2 = path.join(tmp, 'y');
  put(s2, 'ppfilters/N.ini', 'n'); put(s2, 'ppfilters/pure_scripts/N.lua', 'n');
  IN.install(IN.analyze(s2, ac), ac, null, null);
  assert.strictEqual(read(pp + 'pure_scripts/N.lua'), 'n');
  fs.rmSync(tmp, { recursive: true, force: true });
});
