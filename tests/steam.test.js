'use strict';
// Le jeu ne doit jamais partir avant que Steam soit pret (sinon le launcher officiel d'Assetto Corsa s'ouvre tout seul)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const Steam = require(path.join(__dirname, '..', 'app', 'lib', 'steam'));

const reg = (pid, user) => '    pid    REG_DWORD    0x' + pid.toString(16) + '\r\n    ActiveUser    REG_DWORD    0x' + user.toString(16) + '\r\n';
const task = '"steam.exe","24212","Console","1","200 000 Ko"\r\n';

test('etat de Steam : pret seulement si le processus note tourne et qu\'un compte est connecte', () => {
  assert.deepStrictEqual(Steam.parseState(task, reg(24212, 123)), { running: true, ready: true });
  assert.deepStrictEqual(Steam.parseState(task, reg(24212, 0)), { running: true, ready: false }, 'connexion en cours');
  assert.deepStrictEqual(Steam.parseState(task, reg(999, 123)), { running: true, ready: false }, 'vieille valeur');
  assert.deepStrictEqual(Steam.parseState('INFO: aucune tache', reg(24212, 123)), { running: false, ready: false });
  assert.deepStrictEqual(Steam.parseState('', ''), { running: false, ready: false });
});

// Steam simule : une suite d'etats, la derniere se repete
function io(states) {
  const o = { opened: 0, msgs: [], state: async () => (states.length > 1 ? states.shift() : states[0]), findExe: async () => 'steam.exe', open: () => { o.opened++; }, sleep: async () => { o.msgs.push(Steam.message()); } };
  return o;
}
const OFF = { running: false, ready: false }, BOOT = { running: true, ready: false }, OK = { running: true, ready: true };

test('lancement : attend Steam, le demarre une fois, n\'insiste pas s\'il ne se connecte pas', async () => {
  let n = 0; const go = () => { n++; };
  let o = io([OK]);
  assert.strictEqual(await Steam.whenReady(go, o), true);
  assert.deepStrictEqual([n, o.opened, o.msgs.length], [1, 0, 0], 'Steam pret : aucun delai');
  o = io([OFF, BOOT, BOOT, OK]);
  assert.strictEqual(await Steam.whenReady(go, o), true);
  assert.deepStrictEqual([n, o.opened], [2, 1]);
  assert.match(o.msgs[0], /Steam démarre/);
  assert.strictEqual(Steam.message(), '');
  o = io([BOOT]);
  assert.strictEqual(await Steam.whenReady(go, o), false);
  assert.deepStrictEqual([n, o.opened, Steam.failed()], [2, 0, true], 'jamais connecte : le jeu ne part pas');
  assert.match(Steam.message(), /connecte-toi/);
  o = io([OFF]); o.findExe = async () => '';
  assert.strictEqual(await Steam.whenReady(go, o), true, 'PC sans Steam : lance comme avant');
  assert.deepStrictEqual([n, Steam.failed()], [3, false]);
});

test('annulation ou nouveau lancement pendant l\'attente : une seule course part', async () => {
  const done = [];
  const o = io([BOOT]); let k = 0; o.sleep = async () => { if (++k === 3) Steam.cancel(); };
  assert.strictEqual(await Steam.whenReady(() => done.push('a'), o), false);
  const p = io([BOOT, BOOT, OK]); p.sleep = () => new Promise(r => setTimeout(r, 5));
  const a = Steam.whenReady(() => done.push('b'), p);
  await Steam.whenReady(() => done.push('c'), io([OK]));
  await a;
  assert.deepStrictEqual(done, ['c']);
});
