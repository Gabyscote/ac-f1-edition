'use strict';
// Demarre le moteur dans un dossier vide (AC factice) et verifie les routes et les protections
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const cp = require('child_process');

const PORT = 18900 + Math.floor(Math.random() * 90);
let srv, tmp;

function req(method, p, headers, body) {
  return new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: headers || {} }, res => {
      let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok({ code: res.statusCode, body: d }));
    });
    r.on('error', ko); if (body) r.write(body); r.end();
  });
}
async function waitUp() {
  for (let i = 0; i < 60; i++) { try { const r = await req('GET', '/api/ping'); if (r.code === 200) return; } catch (e) { /* demarrage */ } await new Promise(r => setTimeout(r, 200)); }
  throw new Error('moteur pas demarre');
}

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-'));
  for (const d of ['ac/content/cars', 'ac/content/tracks', 'docs/cfg', 'data', 'secret']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'secret', 'preview.jpg'), 'SECRET');
  srv = cp.spawn(process.execPath, [path.join(__dirname, '..', 'app', 'server.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { F1E_DATA: path.join(tmp, 'data'), F1E_AC: path.join(tmp, 'ac'), F1E_DOCS: path.join(tmp, 'docs'), F1E_PORT: String(PORT), F1E_NO_BROWSER: '1', F1E_NO_AUTOQUIT: '1', F1E_NO_STEAM: '1', F1E_NO_LAUNCH: '1',
      // pas les logos de Content Manager installes sur le PC qui lance les tests
      LOCALAPPDATA: path.join(tmp, 'localappdata') }) });
  await waitUp();
});
test.after(() => { try { srv.kill(); } catch (e) { /* */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ } });

test('routes principales', async () => {
  for (const p of ['/api/ping', '/api/state', '/api/tracks', '/api/missing', '/api/tt']) {
    const r = await req('GET', p);
    assert.strictEqual(r.code, 200, p);
    JSON.parse(r.body);
  }
  const ui = await req('GET', '/');
  assert.strictEqual(ui.code, 200);
});

test('une page d\'un autre site ne peut pas piloter le launcher', async () => {
  const r = await req('POST', '/api/open-url', { Origin: 'https://site-malveillant.example', 'Content-Type': 'text/plain' }, '{"url":"https://x.y/"}');
  assert.strictEqual(r.code, 403);
  const r2 = await req('POST', '/api/open-url', { 'Sec-Fetch-Site': 'cross-site' }, '{}');
  assert.strictEqual(r2.code, 403);
  const r3 = await req('GET', '/api/ping', { Host: 'attaque.example:' + PORT });
  assert.strictEqual(r3.code, 403);
});

test('l\'interface et l\'appli en jeu restent acceptees', async () => {
  const r = await req('POST', '/api/profile', { Origin: 'http://127.0.0.1:' + PORT, 'Content-Type': 'application/json' }, '{}');
  assert.notStrictEqual(r.code, 403);
  const r2 = await req('GET', '/api/ping', { Host: '127.0.0.1:' + PORT });
  assert.strictEqual(r2.code, 200);
});

test('les adresses d\'images ne sortent pas du dossier d\'AC', async () => {
  const r = await req('GET', '/img/car/..%2F..%2F..%2Fsecret/..%2F..%2Fsecret/preview.jpg');
  assert.notStrictEqual(r.body, 'SECRET');
  assert.strictEqual(r.code, 403);
});

test('images absentes : 404 propre', async () => {
  for (const p of ['/img/flag/FRA', '/img/car/x/y/preview.jpg', '/img/track/t/-/outline.png', '/img/teamlogo/Ferrari', '/img/badge/x']) {
    const r = await req('GET', p);
    assert.strictEqual(r.code, 404, p);
  }
});

test('categories : packs et regles par categorie', async () => {
  const H = { Origin: 'http://127.0.0.1:' + PORT, 'Content-Type': 'application/json' };
  const p = JSON.parse((await req('GET', '/api/v2/packs')).body);
  assert.strictEqual(p.cats.length, 10);
  const r = JSON.parse((await req('GET', '/api/v2/rules?cat=f2')).body);
  assert.strictEqual(r.values.qualiMin, 30);
  const w = await req('POST', '/api/v2/rules', H, JSON.stringify({ cat: 'f2', values: { qualiMin: 20, tyreRule: false } }));
  assert.strictEqual(w.code, 200);
  const r2 = JSON.parse((await req('GET', '/api/v2/rules?cat=f2')).body);
  assert.strictEqual(r2.values.qualiMin, 20); assert.strictEqual(r2.custom, true);
  const z = JSON.parse((await req('POST', '/api/v2/rules', H, JSON.stringify({ cat: 'f2', reset: true }))).body);
  assert.strictEqual(z.values.qualiMin, 30);
  const e = await req('POST', '/api/v2/packs/enabled', H, JSON.stringify({ enabled: { f1: true, f2: false } }));
  assert.strictEqual(e.code, 200);
  const cats = JSON.parse((await req('GET', '/api/v2/categories')).body);
  assert.strictEqual(cats.find(c => c.id === 'f1').enabled, true);
  assert.strictEqual(cats.find(c => c.id === 'f2').enabled, false);
  assert.strictEqual((await req('GET', '/api/v2/rules?cat=nope')).code, 404);
});
