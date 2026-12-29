'use strict';
// Carrosserie deformable : option de CSP posee pour la course, fichier du joueur rendu ensuite (au plus un saut de ligne final en plus, sans effet)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const C = require('../app/lib/carrosserie');
const { valeur } = require('../app/lib/volant');

const CSP = '[PHYSICAL_DAMAGE]\r\n; Additional visual damage\r\nENABLED=0 ; Enabled; 1 or 0; new\r\nSTRENGTH=1\r\n';
function pc(txt, csp = CSP) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-car-')), f = path.join(d, 'docs', 'cfg', 'extension', 'tyres_fx.ini'), x = path.join(d, 'ac', 'extension', 'config', 'tyres_fx.ini');
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.mkdirSync(path.dirname(x), { recursive: true });
  if (txt != null) fs.writeFileSync(f, txt, 'latin1');
  if (csp != null) fs.writeFileSync(x, csp, 'latin1');
  C.init({ data: d, docsAc: () => path.join(d, 'docs'), acRoot: () => path.join(d, 'ac') });
  return { lire: () => (fs.existsSync(f) ? fs.readFileSync(f, 'latin1') : null), csp: () => fs.readFileSync(x, 'latin1') };
}
const active = t => valeur(t, 'PHYSICAL_DAMAGE', 'ENABLED');

test('posee pour la course puis fichier du joueur rendu', () => {
  for (const ini of ['\n[BLURRED_RIMS]\nENABLED=1', '[PHYSICAL_DAMAGE]\r\nENABLED=0 ; non\r\nSTRENGTH=2\r\n', null]) {
    const j = pc(ini);
    C.debut(true); assert.strictEqual(active(j.lire()), '1');
    if (ini && ini.includes('BLURRED')) assert.strictEqual(valeur(j.lire(), 'BLURRED_RIMS', 'ENABLED'), '1');
    C.debut(true); assert.strictEqual(active(j.lire()), '1', 'deux lancements de suite');
    C.annuler(); const fin = j.lire(); assert.ok(fin === ini || fin === ini + '\n', JSON.stringify(fin));
    assert.strictEqual(j.csp(), CSP, 'fichier de CSP jamais touche');
  }
});

test('rien si coupee, en ligne, deja active ou inconnue de CSP', () => {
  const ini = '[BLURRED_RIMS]\nENABLED=1\n';
  let j = pc(ini); C.debut(false); assert.strictEqual(j.lire(), ini);
  C.debut(true); C.debut(false); assert.strictEqual(j.lire(), ini, 'course puis multijoueur');
  for (const csp of [null, '[BLURRED_RIMS]\nENABLED=0\n']) { j = pc(ini, csp); C.debut(true); assert.strictEqual(j.lire(), ini); }
  const deja = '[PHYSICAL_DAMAGE]\nENABLED=1\n'; j = pc(deja); C.debut(true); C.annuler(); assert.strictEqual(j.lire(), deja);
});
