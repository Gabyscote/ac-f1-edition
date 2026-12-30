'use strict';
// Structure : chaque fichier de lib/serveur exporte bien ce que les autres lui demandent, et index.html ne cite que des fichiers presents.
const test = require('node:test');
const assert = require('assert');
const cp = require('child_process');
const vm = require('vm');
const fs = require('fs');
const os = require('os');
const path = require('path');
const APP = path.join(__dirname, '..', 'app');
// dans un processus a part : le moteur garde des minuteries. On regarde les noms recus au chargement
// (deux fichiers qui s'appellent l'un l'autre peuvent recevoir « undefined »).
test('modules du moteur : aucun import vide', () => {
  const code = `
    const M = require('module'), load = M.prototype._compile;
    M.prototype._compile = function (src, file) {
      if (/[\\\\/]app[\\\\/](server\\.js|lib[\\\\/]serveur[\\\\/])/.test(file)) {
        const names = [...src.matchAll(/^const \\{ ([^}]+) \\} = require\\('\\.[^']*'\\);/gm)].flatMap(m => m[1].split(', '));
        src += '\\n' + names.map(n => 'if (typeof ' + n + ' === "undefined") console.log("VIDE ' + n + ' dans " + __filename);').join('');
      }
      return load.call(this, src, file);
    };
    require(process.argv[1]); console.log('charge'); process.exit(0);`;
  const r = cp.spawnSync(process.execPath, ['-e', code, path.join(APP, 'server.js')], { encoding: 'utf8', timeout: 30000,
    env: Object.assign({}, process.env, { F1E_NO_LAUNCH: '1', F1E_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-struct-')) }) });
  assert.strictEqual(r.stdout.trim(), 'charge', r.stdout + r.stderr);
});

test('interface : index.html ne cite que des fichiers presents, et aucun ecran n\'est oublie', () => {
  const ui = path.join(APP, 'ui');
  const html = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
  const cited = [...html.matchAll(/(?:src|href)="\/?((?:js|css)\/[^"]+)"/g)].map(m => m[1]);
  for (const f of cited) assert.ok(fs.existsSync(path.join(ui, f)), f + ' manquant');
  for (const d of ['js', 'css']) for (const f of fs.readdirSync(path.join(ui, d), { recursive: true })) {
    const rel = d + '/' + f.replace(/\\/g, '/');
    const src = /\.js$/.test(rel) ? fs.readFileSync(path.join(ui, rel), 'utf8') : '';
    if (src && !/^import /m.test(src)) new vm.Script(src, { filename: rel }); // une faute de frappe laisserait l'ecran vide
    if (/\.(js|css)$/.test(rel)) assert.ok(cited.includes(rel), rel + ' n\'est pas charge par index.html');
  }
});

test('interface : toutes les pages de Réglages gardent la même musique', () => {
  const js = f => fs.readFileSync(path.join(APP, 'ui', 'js', f), 'utf8');
  const scenes = js('routeur.js').split('function sceneForRoute')[0];
  const pages = [.../const OPTIONS = (\[.*\]);/.exec(js('socle/menu-general.js'))[1].matchAll(/'(#\/[^']+)'/g)].map(m => m[1]);
  assert.ok(pages.length > 5);
  for (const p of pages) assert.ok(scenes.includes('\'' + p + '\': \'options\''), p + ' change de musique');
});
