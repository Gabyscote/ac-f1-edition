'use strict';
// Apres une course, le circuit redevient celui d'origine : un serveur en ligne compare data/surfaces.ini et refuse une version modifiee
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Apps = require('../app/lib/apps');

test('circuit : autorise pendant la partie, rendu octet pour octet apres', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-circ-'));
  try {
    const poser = (rel, txt) => { const f = path.join(ac, 'content', 'tracks', rel, 'data', 'surfaces.ini'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, txt); return f; };
    // accents hors UTF-8 et fin de fichier sans retour a la ligne : comme les vrais circuits
    const brut = Buffer.concat([Buffer.from('[SURFACE_0]\r\nKEY=ROAD\r\nWAV_PITCH=0\r\n; virage '), Buffer.from([0xe9]), Buffer.from('\r\n[SURFACE_1]\r\nKEY=GRASS')]);
    const a = poser('spa/gp', brut), b = poser('monza', '[SURFACE_0]\nKEY=ROAD\nWAV_PITCH=0\n'), c = poser('imola', '[SURFACE_0]\nKEY=ROAD\nWAV_PITCH=0\n');
    for (const [t, l] of [['spa', 'gp'], ['monza', ''], ['imola', '']]) assert.strictEqual(Apps.ensureTrackPhysics(ac, t, l).changed, true);
    assert.match(fs.readFileSync(a, 'latin1'), /WAV_PITCH=extended-0[\s\S]*ALLOW_APPS=1/);
    fs.appendFileSync(c, '; mis a jour par son auteur\n');
    const change = fs.readFileSync(c);
    Apps.finPartie(ac);
    assert.ok(fs.readFileSync(a).equals(brut), 'octets d\'origine');
    assert.strictEqual(fs.readFileSync(b, 'utf8'), '[SURFACE_0]\nKEY=ROAD\nWAV_PITCH=0\n');
    assert.ok(!fs.existsSync(a + '.bak_f1e'));
    assert.ok(fs.readFileSync(c).equals(change), 'un fichier change par quelqu\'un d\'autre reste tel quel');
    assert.strictEqual(Apps.ensureTrackPhysics(ac, 'spa', 'gp').changed, true, 'la course suivante l\'autorise de nouveau');
  } finally { fs.rmSync(ac, { recursive: true, force: true }); }
});
