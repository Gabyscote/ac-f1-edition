'use strict';
// Index des photos 360 : la file des videos et « livree prete ? » se servent de l'index (plus de parcours complet du disque)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('needVideo et isReadyFast passent par l index', async () => {
  const AR = require('../app/lib/acrender');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-idx-'));
  const mk = (car, skin, nFrames, video) => {
    const d = AR.dirOf(data, car, skin);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'id.json'), JSON.stringify({ car, skin, v: 9 }));
    fs.writeFileSync(path.join(d, 'status.json'), JSON.stringify({ state: 'done' }));
    // sous Windows, une livree n'est « prete » qu'une fois ses images redimensionnees (resized.json)
    fs.writeFileSync(path.join(d, 'resized.json'), '{"ok":true}');
    for (let i = 0; i < nFrames; i++) fs.writeFileSync(path.join(d, String(i).padStart(3, '0') + '.jpg'), 'x');
    if (video) fs.writeFileSync(path.join(d, 'rot.f1v'), 'F1V1');
  };
  mk('car_a', 'skin1', 300, false);   // attend sa video
  mk('car_a', 'skin2', 1, false);     // trop peu d'images
  mk('car_b', 'skin1', 0, true);      // deja en video
  const need = await AR.needVideo(data);
  assert.deepStrictEqual(need.map(x => x.car + '/' + x.skin), ['car_a/skin1']);
  assert.strictEqual(need[0].frames.length, 300);
  assert.ok(AR.isReadyFast(data, 'car_b', 'skin1'));
  assert.ok(!AR.isReadyFast(data, 'car_c', 'skin1'));
  // photos effacees pour etre refaites : plus « prete » malgre l'index
  fs.rmSync(AR.dirOf(data, 'car_b', 'skin1'), { recursive: true });
  assert.ok(!AR.isReadyFast(data, 'car_b', 'skin1'));
  // video enregistree : sort de la file tout de suite
  const buf = Buffer.concat([Buffer.from('F1V1'), Buffer.alloc(2000)]);
  AR.saveVideo(data, 'car_a', 'skin1', buf);
  assert.deepStrictEqual(await AR.needVideo(data), []);
  fs.rmSync(data, { recursive: true, force: true });
});
