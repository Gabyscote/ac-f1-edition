'use strict';
// Outils communs : JSON "a la AC", INI, noms, hasard reproductible
const fs = require('fs');
const path = require('path');

function stripAccents(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function slug(s) {
  return stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'x';
}

// Les fichiers ui_*.json d'AC sont souvent mal formes (virgules, retours ligne, tabulations)
function parseLooseJson(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/^﻿/, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
  try { return JSON.parse(s); } catch (e) { /* suite */ }
  try {
    const fixed = s.replace(/\r?\n/g, ' ').replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(fixed);
  } catch (e) { /* suite */ }
  const out = { _loose: true };
  const keys = ['name', 'brand', 'year', 'class', 'country', 'author', 'version', 'drivername', 'team', 'number',
    'skinname', 'city', 'length', 'pitboxes', 'description', 'priority'];
  for (const k of keys) {
    const m = s.match(new RegExp('"' + k + '"\\s*:\\s*(?:"([^"]*)"|(-?[0-9.]+))', 'i'));
    if (m) out[k] = m[1] != null ? m[1] : m[2];
  }
  const t = s.match(/"tags"\s*:\s*\[([^\]]*)\]/);
  if (t) out.tags = (t[1].match(/"([^"]*)"/g) || []).map(x => x.slice(1, -1));
  const g = s.match(/"geotags"\s*:\s*\[([^\]]*)\]/);
  if (g) out.geotags = (g[1].match(/"([^"]*)"/g) || []).map(x => x.slice(1, -1));
  return out;
}

function readJsonLoose(file) {
  try { return parseLooseJson(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { return fallback; }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), 'utf8');
  fs.renameSync(tmp, file);
}

// INI d'AC : sections dans l'ordre, cle=valeur, commentaires ';'
function parseIni(text) {
  const ini = {};
  let cur = null;
  for (const raw of String(text || '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const sec = line.match(/^\[([^\]]+)\]/);
    if (sec) { cur = sec[1].trim(); if (!ini[cur]) ini[cur] = {}; continue; }
    if (!cur) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    let val = line.slice(eq + 1);
    const sc = val.indexOf(';');
    if (sc >= 0 && !/^"/.test(val.trim())) val = val.slice(0, sc);
    ini[cur][line.slice(0, eq).trim()] = val.trim();
  }
  return ini;
}

function writeIni(ini) {
  const out = [];
  for (const [sec, kv] of Object.entries(ini)) {
    out.push('[' + sec + ']');
    for (const [k, v] of Object.entries(kv)) out.push(k + '=' + (v == null ? '' : v));
    out.push('');
  }
  return out.join('\r\n');
}

function readIni(file) {
  try { return parseIni(fs.readFileSync(file, 'latin1')); } catch (e) { return null; }
}

// Hasard reproductible (pour que la meme saison donne les memes notes)
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hashStr(String(seed));
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function parseLengthMeters(s) {
  if (s == null) return null;
  const str = String(s).toLowerCase().replace(',', '.').trim();
  const m = str.match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  if (/km/.test(str)) v *= 1000;
  else if (v < 100) v *= 1000; // "5.543m" veut dire 5,543 km
  return Math.round(v);
}

function listDirs(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch (e) { return []; }
}

function listFiles(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isFile()).map(d => d.name); } catch (e) { return []; }
}

function exists(p) { try { fs.accessSync(p); return true; } catch (e) { return false; } }

function mtime(p) { try { return fs.statSync(p).mtimeMs; } catch (e) { return 0; } }

function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}

module.exports = {
  stripAccents, slug, parseLooseJson, readJsonLoose, readJson, writeJson, parseIni, writeIni, readIni,
  hashStr, rng, clamp, parseLengthMeters, listDirs, listFiles, exists, mtime, uid,
};
