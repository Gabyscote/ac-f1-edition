'use strict';
// Casques du joueur : recherche en arriere-plan, empreintes gardees d'une fois sur l'autre
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Liv = require('../app/lib/liveries');

test('casques : le tien est trouve, une copie ne compte pas, et rien n\'est relu tant que rien ne change', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-casq-')), cache = path.join(root, 'e.json'), skins = {};
  const put = (id, txt) => { const d = path.join(root, 'content', 'cars', 'c', 'skins', id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Helmet_2019.dds'), txt); skins[id] = { id, helmets: ['Helmet_2019.dds'] }; };
  put('moi_a', 'AAAA'); put('moi_b', 'AAAA'); put('moi_c', 'CCCC'); put('autre', 'CCCC'); put('autre2', 'DDDDDD');
  const run = () => Liv.findPlayerHelmets(root, { cars: { c: { id: 'c', name: 'C', skins } } }, s => s.id.startsWith('moi'), cache);
  assert.deepStrictEqual((await run())['helmet_2019.dds'].map(x => x.skin), ['moi_a']);
  assert.ok(fs.existsSync(cache));
  const real = fs.createReadStream; let read = 0;
  fs.createReadStream = (...a) => { read++; return real(...a); };
  try {
    await run(); assert.strictEqual(read, 0, 'empreintes deja connues');
    put('moi_c', 'EEEEE'); assert.deepStrictEqual((await run())['helmet_2019.dds'].map(x => x.skin), ['moi_a', 'moi_c']); assert.strictEqual(read, 1, 'seul le fichier change est relu');
  } finally { fs.createReadStream = real; fs.rmSync(root, { recursive: true, force: true }); }
});
