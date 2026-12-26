'use strict';
// Remplace Atelier.cs dans les tests : meme protocole (une ligne par demande), fichiers factices. « RATE » dans le dossier final : echec.
const fs = require('fs'), path = require('path');
let buf = '';
process.stdin.setEncoding('utf8').on('data', d => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const p = buf.slice(0, i).split('\t'); buf = buf.slice(i + 1);
    const [dst, decor, v, a] = p[0] === 'A' ? [p[3], p[5], p[6], p[7]] : [p[2], p[3], p[4], p[5]];
    if (/RATE/.test(dst)) { console.log('KO\t' + p[1] + '\tvoiture mal cadree'); continue; }
    fs.mkdirSync(dst, { recursive: true });
    if (p[0] === 'A') for (const f of ['000.jpg', '000_a.jpg']) fs.writeFileSync(path.join(dst, f), 'photo');
    for (const f of [v, a]) if (f) fs.writeFileSync(f, decor);
    console.log('OK\t' + p[1]);
  }
});
