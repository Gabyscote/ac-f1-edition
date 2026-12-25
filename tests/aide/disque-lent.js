'use strict';
// Precharge (node -r) : fait croire que les photos du launcher sont sur un disque dur froid. Chaque acces bloquant a data/acrender attend
// 8 ms (mesure sur un vrai disque dur) ; les acces non bloquants attendent autant, sans figer le moteur.
const fs = require('fs');
const MS = +(process.env.LENT_MS || 8), cell = new Int32Array(new SharedArrayBuffer(4));
const slow = p => typeof p === 'string' && /[\\/]acrender([\\/]|$)/.test(p);
for (const k of ['existsSync', 'statSync', 'readFileSync', 'readdirSync', 'accessSync']) {
  const f = fs[k];
  fs[k] = function (p, ...a) { if (slow(p)) Atomics.wait(cell, 0, 0, MS); return f.call(fs, p, ...a); };
}
for (const k of ['stat', 'readdir', 'readFile']) {
  const f = fs.promises[k];
  fs.promises[k] = async function (p, ...a) { if (slow(p)) await new Promise(r => setTimeout(r, MS)); return f.call(fs.promises, p, ...a); };
}
