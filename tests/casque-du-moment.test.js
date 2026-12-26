'use strict';
// Casque du moment : liste sans doublon, pose sur une copie de la livree dans chaque mode, livrees d'origine intactes
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const K = require('../app/lib/casques');

const PORT = 19500 + Math.floor(Math.random() * 90);
const BELL = '; mon casque\r\n[DRIVER3D_MODEL]\r\nNAME=rh_bell\r\nPOSITION=0,0,0\r\n\r\n[DRIVER3D_HIDE_OBJECT_0]\r\nNAME=DRIVER:HELMET\r\n';
const PNEUS = '[TYRES]\r\nX=1 ; note\r\n\r\n';
let srv, tmp, ac;
function req(method, p, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* */ } ok({ code: res.statusCode, body: d, json: j }); });
    });
    r.on('error', ko); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
const post = async (p, b) => { const r = await req('POST', p, b || {}); assert.strictEqual(r.code, 200, p + ' ' + r.body); return r.json; };
const skin = (car, id) => path.join(ac, 'content', 'cars', car, 'skins', id);
const put = (dir, f, txt) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), txt); };
const read = (car, id, f) => fs.readFileSync(path.join(skin(car, id), f), 'latin1');
const lastIni = () => { const d = path.join(tmp, 'data', 'courses'), f = fs.readdirSync(d).map(x => [fs.statSync(path.join(d, x)).mtimeMs, x]).sort((a, b) => b[0] - a[0])[0][1]; return fs.readFileSync(path.join(d, f), 'latin1'); };
const mySkin = () => lastIni().match(/\[CAR_0\][^[]*?SKIN=(\S+)/)[1];
const H = 'rss_formula_hybrid_2019', H20 = 'rss_formula_hybrid_2020', ME = '88_Gabriel_Roger_Porsche';

test('ext_config : seul le pilote 3D change', () => {
  const x = K.splitExt(PNEUS + BELL + '[GLASS]\nA=1');
  assert.strictEqual(x.model, 'rh_bell');
  assert.match(x.rest, /\[TYRES\]\r\nX=1 ; note[\s\S]*\[GLASS\]\r\nA=1/);
  const t = K.withPilote(PNEUS + '[DRIVER3D_MODEL]\nNAME=autre\n', x.pilote);
  assert.match(t, /X=1 ; note/); assert.match(t, /NAME=rh_bell/); assert.doesNotMatch(t, /autre/);
  assert.strictEqual(K.splitExt(K.withPilote(BELL, '')).model, '');
});

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cqm-')); ac = path.join(tmp, 'ac');
  const A = require('./aide/faux-ac'); A.build(ac); A.buildOthers(ac);
  for (const c of [H, H20]) for (const s of fs.readdirSync(path.join(ac, 'content', 'cars', c, 'skins'))) put(skin(c, s), 'HELMET_2012.dds', 'usine');
  for (const s of [ME, ME + '_Suzuka']) {
    put(skin(H, s), 'ext_config.ini', PNEUS + BELL); put(skin(H, s), 'Helmet_2019.dds', 'VIOLET');
    put(skin(H, s), 'casques/violet/Helmet_2019.dds', 'VIOLET'); put(skin(H, s), 'casques/blanc/Helmet_2019.dds', 'BLANC');
  }
  put(skin(H, ME), 'casques/noir_violet/Helmet_2019.dds', 'NOIR');
  put(skin('rss_formula_rss_supreme_25', ME), 'RSS_Helmet.dds', 'UNIQUE');
  put(skin('rss_formula_rss_supreme_25', 'equipe_10'), 'RSS_Helmet.dds', 'usine');
  // GT : la livree au nom du joueur n'a pas de casque, celle de Samuel sait porter le modele Bell
  put(skin('rss_gtm_protech_p92_f6', '08_Samuel_Verel_Porsche'), 'ext_config.ini', BELL); put(skin('rss_gtm_protech_p92_f6', '08_Samuel_Verel_Porsche'), 'Helmet_2019.dds', 'SAM');
  put(skin('rss_gtm_protech_p92_f6', ME), 'ext_config.ini', PNEUS);
  fs.mkdirSync(path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'docs', 'cfg'), { recursive: true });
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: ac, F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1' }) });
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/v2/home'); if (r.code === 200 && !r.json.scanning) break; } catch (e) { /* */ } await new Promise(r => setTimeout(r, 200)); }
  await post('/api/profile', { name: 'Gabriel Roger', number: 88, nat: 'FRA' });
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } fs.rmSync(tmp, { recursive: true, force: true }); });

let L;
const nomme = n => L.find(x => x.nom === n);
test('liste : chaque casque une fois, et ceux que la voiture sait porter', async () => {
  const d = (await req('GET', '/api/casques?attendre=1&car=' + H)).json; L = d.liste;
  assert.deepStrictEqual(L.map(x => [x.nom, x.ok]), [['Blanc', true], ['Noir violet', true], ['Violet', true], ['Formula RSS Supreme 25', false]]);
  assert.strictEqual(d.choix, null);
  const gt = (await req('GET', '/api/casques?attendre=1&car=ferrari_296_gt3')).json;
  assert.ok(gt.liste.every(x => !x.ok));
  assert.strictEqual((await req('POST', '/api/casques', { src: path.join(ac, 'autre.dds') })).code >= 400, true, 'jamais un fichier hors de la liste');
});

let spa;
test('Course perso : casque pose sur une copie, livree d\'origine intacte, retour a celui de la livree', async () => {
  const cat = (await req('GET', '/api/v2/perso/catalog')).json; spa = cat && cat.tracks && cat.tracks[0];
  assert.ok(spa, 'circuit');
  const go = async (car, s) => { await post('/api/v2/perso/launch', { car, skin: s, track: spa.track, layout: spa.layout, grid: { mode: 'solo' }, sessions: { raceMode: 'laps', laps: 3 } }); const k = mySkin(); await post('/api/v2/perso/cancel'); return k; };
  assert.strictEqual(await go(H, ME), ME, 'aucun casque choisi : rien ne change');
  await post('/api/casques', { src: nomme('Noir violet').src });
  let k = await go(H, ME);
  assert.match(k, /^zz_f1e_casque_/);
  assert.strictEqual(read(H, k, 'Helmet_2019.dds'), 'NOIR');
  assert.strictEqual(read(H, k, 'ext_config.ini'), PNEUS + BELL);
  assert.strictEqual(JSON.parse(read(H, k, 'ui_skin.json')).skinname, 'Porsche 88');
  assert.strictEqual(read(H, ME, 'Helmet_2019.dds'), 'VIOLET', 'livree d\'origine intacte');
  await post('/api/casques', { src: nomme('Blanc').src });
  k = await go(H, ME); assert.strictEqual(read(H, k, 'Helmet_2019.dds'), 'BLANC');
  // livree sans ce modele : le pilote 3D vient d'une autre livree de la voiture, les pneus restent
  k = await go('rss_gtm_protech_p92_f6', ME);
  assert.strictEqual(read('rss_gtm_protech_p92_f6', k, 'Helmet_2019.dds'), 'BLANC');
  assert.match(read('rss_gtm_protech_p92_f6', k, 'ext_config.ini'), /TYRES[\s\S]*rh_bell/);
  // voiture qui ne sait pas le porter
  assert.strictEqual(await go('ferrari_296_gt3', 'equipe_10'), 'equipe_10');
  assert.strictEqual((await req('GET', '/api/casques/etat?car=ferrari_296_gt3')).json.ok, false);
  // fichier du casque remplace : la copie est refaite
  fs.rmSync(nomme('Blanc').src); fs.writeFileSync(nomme('Blanc').src, 'BLANC 2');
  k = await go(H, ME); assert.strictEqual(read(H, k, 'Helmet_2019.dds'), 'BLANC 2');
  // casque range dans une autre livree : retrouve a son nom
  fs.rmSync(nomme('Blanc').src);
  k = await go(H, ME); assert.strictEqual(read(H, k, 'Helmet_2019.dds').slice(0, 5), 'BLANC');
  await post('/api/casques', {});
  assert.strictEqual(await go(H, ME), ME);
});

test('Mon Ecurie, Endurance et contre-la-montre : meme casque', async () => {
  await post('/api/casques', { src: nomme('Noir violet').src });
  const pk = (await req('GET', '/api/ecurie/proposition')).json.packs[0];
  const s = await post('/api/new/myteam', { packId: pk.id, teamName: 'Porsche', color: '#d5001c', chassisCar: pk.livery.car, liverySkin: pk.livery.skin, customMate: { name: 'Samuel Vérel', number: '8' }, level: 'normal', settings: { format: 'race' } });
  assert.strictEqual(s.next.car, H);
  await post('/api/save/' + s.id + '/launch');
  assert.strictEqual(read(H, mySkin(), 'Helmet_2019.dds'), 'NOIR');
  await post('/api/tt/car', { car: H, skin: ME });
  await post('/api/tt/launch', { track: spa.track, layout: spa.layout });
  assert.strictEqual(read(H, mySkin(), 'Helmet_2019.dds'), 'NOIR');
  const e = await post('/api/v2/endurance/new', { type: 'quick', series: 'gt', track: spa.track, layout: spa.layout, counts: { GT3: 6 }, player: { cls: 'GT3', car: 'rss_gtm_protech_p92_f6', skin: ME }, realMinutes: 20, raceHours: 1 });
  await post('/api/v2/endurance/save/' + (e.id || e.save.id) + '/launch');
  assert.strictEqual(read('rss_gtm_protech_p92_f6', mySkin(), 'Helmet_2019.dds'), 'NOIR');
});
