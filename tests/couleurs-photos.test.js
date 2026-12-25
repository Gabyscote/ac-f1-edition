'use strict';
// Fond des photos : la couleur de chaque livree, pas celle de la premiere ecurie de la voiture
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const LC = require('../app/lib/livcolors');

test('bandes d\'une livree : dominante, 2e couleur, blanc, voiture neutre', () => {
  const b = LC.liveryBands({ hex: '#2f3a92', share: 0.4, white: 0.05, hex2: '', share2: 0 });
  assert.ok(LC.sameHue(b[0], '#2f3a92'));
  assert.ok(LC.sameHue(LC.liveryBands({ hex: '#2f3a92', share: 0.4, white: 0.3, hex2: '#c02020', share2: 0.1 })[1], '#ff0000'));
  assert.strictEqual(LC.liveryBands({ hex: '#c02020', share: 0.1, white: 0.4, hex2: '', share2: 0 })[1], '#e8e8e8');
  assert.strictEqual(LC.liveryBands({ hex: '#c02020', share: 0.01, white: 0.5 }), LC.NEUTRAL);
  assert.strictEqual(LC.liveryBands({ src: 'x' }), null); // apercu illisible
});

test('chaque livree a son fond ; les photos au mauvais fond reviennent dans la file sans etre effacees', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-coul-'));
  const put = (f, t) => { f = path.join(root, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  const orange = ['#ff8000', '#8c4600', '#ff9529'];
  const car = (id, ui, skins) => {
    put(`ac/content/cars/${id}/ui/ui_car.json`, JSON.stringify(ui));
    for (const [s, team, bands] of skins) {
      put(`ac/content/cars/${id}/skins/${s}/ui_skin.json`, JSON.stringify({ team, drivername: s }));
      put(`ac/content/cars/${id}/skins/${s}/preview.jpg`, 'x');
      if (!bands) continue;
      for (const f of ['000.jpg', 'resized.json', 'status.json']) put(`data/acrender/${id}/${s}/${f}`, '{"state":"done"}');
      put(`data/acrender/${id}/${s}/id.json`, JSON.stringify({ car: id, skin: s, v: 9, bands }));
    }
  };
  // six ecuries : saison detectee, McLaren en tete (c'est sa couleur qui servait a toutes les livrees)
  const teams = ['McLaren', 'Mercedes', 'Red Bull Racing', 'Williams', 'Aston Martin', 'Haas'].flatMap(t => [1, 2].map(n => [t.replace(/ /g, '') + '_' + n, t, null]));
  car('formula_x_2026', { name: 'Formula X 2026', brand: 'RSS', class: 'race', year: 2026, tags: ['formula'] },
    teams.concat([['Ferrari_16', 'Ferrari', orange], ['00_blue_34', 'RSS', orange], ['05_orange_98', 'RSS', orange], ['sans_apercu', 'RSS', orange]]));
  car('gt_y', { name: 'GT Y', brand: 'Ferrari', class: 'race', year: 2020, tags: ['gt3'] }, [['verte', 'Ferrari', ['#f39200', '#865000', '#f9ca8b']]]);
  for (const d of ['ac/content/tracks', 'docs/cfg']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const code = `
    const LC = require('./app/lib/livcolors'); let calls = 0;
    const COL = { Ferrari_16: '#9a3432', '00_blue_34': '#2f3a92', '05_orange_98': '#b85a1c', verte: '#208040' };
    LC.analyze = (files, cb) => { calls += files.length; const r = {}; for (const f of files) { const h = COL[f.key.split('/')[1]]; if (h) r[f.key] = { hex: h, share: 0.4, white: 0, hex2: '', share2: 0 }; } cb(r); };
    require('./app/lib/serveur/contenu').rescan(true);
    const { S, DATA } = require('./app/lib/serveur/etat'), F = require('./app/lib/serveur/photos'), C = require('./app/lib/serveur/couleurs'), AR = require('./app/lib/acrender');
    const all = Object.values(S.content.cars).flatMap(c => Object.keys(c.skins).map(skin => ({ car: c.id, skin })));
    (async () => {
      await AR.indexFast(DATA);
      const out = { avant: F.renderBatchView().done }; // Ferrari : deja connue comme fausse, sans lire d'apercu
      await C.measure(all); const n = calls; await C.measure(all); out.relus = calls - n;
      const of = (c, s) => F.bandsOf(c, s, null)[0];
      out.bandes = [of('formula_x_2026', 'McLaren_1'), of('formula_x_2026', 'Ferrari_16')];
      out.hues = [LC.sameHue(of('formula_x_2026', '00_blue_34'), '#0000ff'), LC.sameHue(of('gt_y', 'verte'), '#20a040')];
      out.stale = all.filter(x => C.stale(x.car, x.skin)).map(x => x.skin).sort();
      out.apres = F.renderBatchView().done; out.reste = require('fs').existsSync(AR.dirOf(DATA, 'gt_y', 'verte') + '/000.jpg');
      console.log('RES' + JSON.stringify(out)); process.exit(0);
    })();`;
  const r = cp.spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: Object.assign({}, process.env, { F1E_DATA: path.join(root, 'data'), F1E_AC: path.join(root, 'ac'), F1E_DOCS: path.join(root, 'docs'), F1E_NO_LAUNCH: '1' }) });
  const m = /RES(.*)/.exec(r.stdout); assert.ok(m, r.stderr);
  assert.deepStrictEqual(JSON.parse(m[1]), { avant: 4, relus: 0, bandes: ['#FF8000', '#D40000'], hues: [true, true], stale: ['00_blue_34', 'Ferrari_16', 'verte'], apres: 2, reste: true });
});
