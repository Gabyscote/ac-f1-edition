'use strict';
// Voix de l'ingenieur : phrases enregistrees avec la synthese vocale de Windows (voix francaise si installee),
// passees dans un filtre « radio », puis jouees en course par l'appli Strategie IA (apps/lua/Gaby_Strategie_IA/voice).
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('./util');

const VERSION = 4; // change = tout est regenere

// Phrases de l'ingenieur : lues dans apps/lua/Gaby_Strategie_IA/phrases.lua (une seule liste pour le texte et la voix)
const FIXED = {};
function loadPhrases(acRoot) {
  const out = {};
  try {
    const txt = fs.readFileSync(path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'phrases.lua'), 'utf8');
    const re = /^\s*([a-z0-9_]+)\s*=\s*"([^"]*)"\s*,/gim;
    let m;
    while ((m = re.exec(txt))) out[m[1]] = m[2];
  } catch (e) { /* appli absente */ }
  return out;
}
for (let i = 1; i <= 30; i++) FIXED['p' + i] = 'P' + i;
for (let s = 0; s < 10; s++) for (let d = 0; d < 10; d++) FIXED['g' + s + '_' + d] = s + ',' + d + (s === 0 || (s === 1 && d === 0) ? ' seconde' : ' secondes');
FIXED.g_far = 'plus de dix secondes';

function voiceDir(acRoot) { return path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'voice'); }
function nameKey(name) { return 'n_' + U.slug(String(name || '').split(' ').pop()).replace(/-/g, '_'); }

// ------------------------------------------------------------------ filtre radio (WAV PCM 16 bits mono)
function readWav(buf) {
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('latin1', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === 'data') data = buf.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) return null;
  const n = Math.floor(data.length / 2 / fmt.ch), s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = data.readInt16LE(i * 2 * fmt.ch) / 32768;
  return { rate: fmt.rate, s };
}
function writeWav(rate, s) {
  const b = Buffer.alloc(44 + s.length * 2);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1'); b.writeUInt32LE(s.length * 2, 40);
  for (let i = 0; i < s.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(s[i] * 32767))), 44 + i * 2);
  return b;
}
function biquad(s, rate, type, f0, q) {
  const w = 2 * Math.PI * f0 / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < s.length; i++) {
    const x = s[i], y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y; s[i] = y;
  }
}
// bande passante de radio, legere saturation, souffle, et les « bips » d'ouverture / fermeture
function radioize(wav) {
  const { rate } = wav;
  const s = wav.s;
  biquad(s, rate, 'hp', 420, 0.8); biquad(s, rate, 'hp', 420, 0.8);
  biquad(s, rate, 'lp', 3100, 0.8); biquad(s, rate, 'lp', 3100, 0.8);
  let peak = 0.001; for (let i = 0; i < s.length; i++) peak = Math.max(peak, Math.abs(s[i]));
  for (let i = 0; i < s.length; i++) s[i] = Math.tanh(s[i] / peak * 2.2) * 0.55 + (Math.random() - 0.5) * 0.012;
  const beep = (f, dur) => { const n = Math.floor(rate * dur), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = Math.sin(2 * Math.PI * f * i / rate) * 0.18 * Math.min(1, (n - i) / (rate * 0.01)); return o; };
  const sil = n => new Float32Array(Math.floor(rate * n));
  const hiss = n => { const o = new Float32Array(Math.floor(rate * n)); for (let i = 0; i < o.length; i++) o[i] = (Math.random() - 0.5) * 0.03; return o; };
  const parts = [beep(1250, 0.06), hiss(0.08), s, hiss(0.1), beep(900, 0.05), sil(0.05)];
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return { rate, s: out };
}
// morceau sans bips (pour les phrases composees : seul le premier et le dernier morceau ont le bip)
function plainize(wav) {
  const s = wav.s;
  // effet radio leger (la voix reste naturelle) : bande 250 Hz - 5 kHz, compression douce
  biquad(s, wav.rate, 'hp', 250, 0.7);
  biquad(s, wav.rate, 'lp', 5000, 0.7);
  let peak = 0.001; for (let i = 0; i < s.length; i++) peak = Math.max(peak, Math.abs(s[i]));
  for (let i = 0; i < s.length; i++) s[i] = Math.tanh(s[i] / peak * 1.5) * 0.7 + (Math.random() - 0.5) * 0.006;
  // on retire les silences de debut et de fin de la synthese
  let a = 0, b = s.length - 1;
  while (a < b && Math.abs(s[a]) < 0.03) a++;
  while (b > a && Math.abs(s[b]) < 0.03) b--;
  return { rate: wav.rate, s: s.slice(Math.max(0, a - 200), Math.min(s.length, b + 600)) };
}

// ------------------------------------------------------------------ generation (PowerShell + System.Speech, Windows seulement)
let busy = null;
function readIndex(dir) {
  const idx = {};
  try { for (const l of fs.readFileSync(path.join(dir, 'index.ini'), 'utf8').split(/\r?\n/)) { const m = l.match(/^([\w]+)=([\d.]+)\|(.*)$/); if (m) idx[m[1]] = { dur: +m[2], text: m[3] }; } } catch (e) { /* pas encore */ }
  return idx;
}
function writeIndex(dir, idx) {
  const lines = ['; Voix de l\'ingenieur (AC F1 Edition) : cle=duree|texte', 'VERSION=' + VERSION + '|'];
  for (const [k, v] of Object.entries(idx)) if (k !== 'VERSION') lines.push(k + '=' + v.dur.toFixed(2) + '|' + v.text);
  fs.writeFileSync(path.join(dir, 'index.ini'), lines.join('\r\n'), 'utf8');
}

// phrases a generer : fixes + noms des pilotes de la course
function wanted(names, acRoot) {
  const w = Object.assign({}, FIXED, acRoot ? loadPhrases(acRoot) : {});
  for (const n of names || []) { const last = String(n || '').split(' ').pop(); if (last) w[nameKey(n)] = last; }
  return w;
}

// Voix utilisee : la plus naturelle disponible (« Natural / Neural », si installees), sinon une voix francaise classique.
// Si elle change (voix naturelles installees), toutes les phrases sont reenregistrees.
const PICK_VOICE = [
  '$fr = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like "fr*" }',
  '$v = $fr | Where-Object { $_.VoiceInfo.Name -match "Natural|Neural|Online" } | Select-Object -First 1',
  'if (-not $v) { $v = $fr | Select-Object -First 1 }',
];
let voiceCache = null;
function bestVoice(cb) {
  if (voiceCache && Date.now() - voiceCache.t < 10 * 60 * 1000) return cb(voiceCache.name);
  const script = ['Add-Type -AssemblyName System.Speech', '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer'].concat(PICK_VOICE, ['if ($v) { [Console]::Out.Write($v.VoiceInfo.Name) }']).join('; ');
  cp.execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: 20000 }, (err, out) => {
    const name = String(out || '').trim();
    voiceCache = { t: Date.now(), name };
    cb(name);
  });
}
function listVoices(cb) {
  if (process.platform !== 'win32') return cb([]);
  const script = 'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | ForEach-Object { [Console]::Out.WriteLine($_.VoiceInfo.Name + "|" + $_.VoiceInfo.Culture.Name + "|" + $_.Enabled) }';
  cp.execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: 20000 }, (err, out) => {
    cb(String(out || '').split(/\r?\n/).filter(Boolean).map(l => { const [name, culture, en] = l.split('|'); return { name, culture, enabled: en === 'True' }; }));
  });
}

function ensure(acRoot, names, done) {
  if (process.platform !== 'win32') { if (done) done(new Error('Windows uniquement')); return null; }
  if (busy) { if (done) busy.then(() => done(null), done); return busy; }
  busy = new Promise(res => bestVoice(res)).then(vname => { busy = null; return ensureWith(acRoot, names, vname); });
  if (done) busy.then(() => done(null), done);
  return busy;
}
function ensureWith(acRoot, names, vname) {
  const done = null;
  const dir = voiceDir(acRoot);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* */ }
  // bips radio (fournis avec le launcher)
  for (const b of ['radio_in.wav', 'radio_out.wav']) {
    try { const src = path.join(__dirname, '..', 'assets', b), dst = path.join(dir, b); if (U.exists(src) && !U.exists(dst)) fs.copyFileSync(src, dst); } catch (e) { /* */ }
  }
  const idx = readIndex(dir);
  const fresh = idx.VERSION && +idx.VERSION.dur === VERSION && (!vname || (idx.VOICE && idx.VOICE.text === vname));
  const w = wanted(names, acRoot);
  const todo = Object.entries(w).filter(([k, t]) => !fresh || !idx[k] || idx[k].text !== t || !U.exists(path.join(dir, k + '.wav')));
  if (!todo.length) { if (done) done(null); return Promise.resolve(); }
  const tmp = path.join(dir, '_tmp'); try { fs.mkdirSync(tmp, { recursive: true }); } catch (e) { /* */ }
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, '﻿' + todo.map(([k, t]) => k + '\t' + t.replace(/[\t\r\n]/g, ' ')).join('\r\n'), 'utf8');
  const ps = [
    'Add-Type -AssemblyName System.Speech',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    // voix la plus naturelle disponible : voix « Natural / Neural » (si installees), sinon une voix francaise classique
  ].concat(PICK_VOICE, [
    'if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }',
    '$s.Rate = 1',
    '$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)',
    'Get-Content -LiteralPath "' + list.replace(/"/g, '`"') + '" -Encoding UTF8 | ForEach-Object {',
    '  $p = $_ -split "`t", 2',
    '  if ($p.Length -eq 2) { $s.SetOutputToWaveFile((Join-Path "' + tmp.replace(/"/g, '`"') + '" ($p[0] + ".wav")), $fmt); $s.Speak($p[1]) }',
    '}',
    '$s.SetOutputToNull()',
  ]).join('\r\n');
  const psFile = path.join(tmp, 'gen.ps1');
  fs.writeFileSync(psFile, '﻿' + ps, 'utf8');
  busy = new Promise((resolve, reject) => {
    const child = cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile], { windowsHide: true, stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', () => {
      try {
        for (const [k, t] of todo) {
          const f = path.join(tmp, k + '.wav');
          if (!U.exists(f)) continue;
          const wv = readWav(fs.readFileSync(f));
          if (!wv) continue;
          // tous les morceaux sans bip : les vrais bips radio (radio_in / radio_out) sont joues autour de chaque message
          const r = plainize(wv);
          fs.writeFileSync(path.join(dir, k + '.wav'), writeWav(r.rate, r.s));
          idx[k] = { dur: r.s.length / r.rate, text: t };
          try { fs.unlinkSync(f); } catch (e) { /* */ }
        }
        idx.VERSION = { dur: VERSION, text: '' };
        if (vname) idx.VOICE = { dur: 0, text: vname };
        writeIndex(dir, idx);
        resolve();
      } catch (e) { reject(e); }
    });
  }).finally(() => { busy = null; });
  if (done) busy.then(() => done(null), done);
  return busy;
}

module.exports = { listVoices, ensure, nameKey, voiceDir, FIXED, loadPhrases, radioize, readWav, writeWav };
