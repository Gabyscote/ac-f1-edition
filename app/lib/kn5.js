'use strict';
// Lecture des modeles 3D d'Assetto Corsa (.kn5) pour le showroom du launcher.
// Lecture par morceaux (les fichiers des F1 font plusieurs centaines de Mo, surtout des textures) :
// on note seulement la position des textures et on lit la geometrie.
const fs = require('fs');

class Reader {
  constructor(file) { this.fd = fs.openSync(file, 'r'); this.size = fs.fstatSync(this.fd).size; this.pos = 0; this.buf = Buffer.alloc(0); this.bufPos = 0; }
  close() { try { fs.closeSync(this.fd); } catch (e) { /* deja ferme */ } }
  fill(n) {
    // garde un tampon de lecture d'au moins n octets a partir de pos
    if (this.pos >= this.bufPos && this.pos + n <= this.bufPos + this.buf.length) return;
    const len = Math.max(n, 4 << 20);
    const b = Buffer.alloc(Math.min(len, Math.max(n, this.size - this.pos)));
    fs.readSync(this.fd, b, 0, b.length, this.pos);
    this.buf = b; this.bufPos = this.pos;
  }
  bytes(n) { this.fill(n); const o = this.pos - this.bufPos; this.pos += n; return this.buf.subarray(o, o + n); }
  skip(n) { this.pos += n; }
  u8() { return this.bytes(1)[0]; }
  i32() { return this.bytes(4).readInt32LE(0); }
  u32() { return this.bytes(4).readUInt32LE(0); }
  f32() { return this.bytes(4).readFloatLE(0); }
  str() { const n = this.i32(); if (n < 0 || n > 4096) throw new Error('kn5 : nom invalide'); return this.bytes(n).toString('latin1'); }
}

function readMatrix(r) { const b = r.bytes(64); const m = new Array(16); for (let i = 0; i < 16; i++) m[i] = b.readFloatLE(i * 4); return m; }

// Matrices 4x4 d'AC : ligne-majeure, translation en 12..14 (convention DirectX)
function mul(a, b) {
  const o = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]; o[i * 4 + j] = s;
  }
  return o;
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/*
 parse(file, opts) -> { version, textures:[{name, offset, size}], materials:[{name, shader, blend, props:{}, tex:{slot:name}}], meshes:[...] }
 meshes : { name, material, pos Float32Array (monde), nrm Float32Array, uv Float32Array, idx Uint32Array, transparent }
 opts.lodOnly : ne garde que le premier niveau de detail (lodIn = 0)
*/
function parse(file, opts) {
  opts = opts || {};
  const r = new Reader(file);
  try {
    const magic = r.bytes(6).toString('latin1');
    if (magic !== 'sc6969') throw new Error('Ce fichier n\'est pas un modèle kn5');
    const version = r.i32();
    if (version > 5) r.i32();
    const textures = [];
    const nTex = r.i32();
    for (let i = 0; i < nTex; i++) {
      r.i32(); // actif
      const name = r.str();
      const size = r.i32();
      textures.push({ name, offset: r.pos, size });
      r.skip(size);
    }
    const materials = [];
    const nMat = r.i32();
    for (let i = 0; i < nMat; i++) {
      const m = { name: r.str(), shader: r.str(), props: {}, tex: {} };
      m.blend = r.u8();
      m.alphaTested = r.u8() !== 0;
      if (version > 4) r.i32(); // mode de profondeur
      const nProp = r.i32();
      for (let p = 0; p < nProp; p++) { const pn = r.str(); m.props[pn] = r.f32(); r.skip(36); }
      const nSamp = r.i32();
      for (let s = 0; s < nSamp; s++) { const sn = r.str(); r.i32(); m.tex[sn] = r.str(); }
      materials.push(m);
    }
    const meshes = [];
    let vertTotal = 0;
    const maxVerts = opts.maxVerts || 6e6;
    function node(parentM) {
      const cls = r.i32();
      const name = r.str();
      const nChild = r.i32();
      r.u8(); // actif
      let world = parentM;
      if (cls === 1) {
        world = mul(readMatrix(r), parentM);
      } else if (cls === 2 || cls === 3) {
        r.u8(); const visible = r.u8(); const transparent = r.u8();
        if (cls === 3) { const nb = r.i32(); for (let b = 0; b < nb; b++) { r.str(); r.skip(64); } }
        const nv = r.i32();
        const stride = cls === 2 ? 44 : 76;
        const vb = r.bytes(nv * stride);
        const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
        const M = parentM;
        for (let v = 0; v < nv; v++) {
          const o = v * stride;
          const x = vb.readFloatLE(o), y = vb.readFloatLE(o + 4), z = vb.readFloatLE(o + 8);
          const nx = vb.readFloatLE(o + 12), ny = vb.readFloatLE(o + 16), nz = vb.readFloatLE(o + 20);
          if (cls === 2) {
            pos[v * 3] = x * M[0] + y * M[4] + z * M[8] + M[12];
            pos[v * 3 + 1] = x * M[1] + y * M[5] + z * M[9] + M[13];
            pos[v * 3 + 2] = x * M[2] + y * M[6] + z * M[10] + M[14];
            nrm[v * 3] = nx * M[0] + ny * M[4] + nz * M[8];
            nrm[v * 3 + 1] = nx * M[1] + ny * M[5] + nz * M[9];
            nrm[v * 3 + 2] = nx * M[2] + ny * M[6] + nz * M[10];
          } else { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nrm[v * 3] = nx; nrm[v * 3 + 1] = ny; nrm[v * 3 + 2] = nz; }
          uv[v * 2] = vb.readFloatLE(o + 24); uv[v * 2 + 1] = vb.readFloatLE(o + 28);
        }
        const ni = r.i32();
        const ib = r.bytes(ni * 2);
        const idx = new Uint32Array(ni);
        for (let k = 0; k < ni; k++) idx[k] = ib.readUInt16LE(k * 2);
        const material = r.i32();
        r.i32(); // calque
        const lodIn = r.f32(), lodOut = r.f32();
        if (cls === 2) { r.skip(16); r.u8(); } // sphere englobante + rendu
        const keep = visible && nv > 0 && ni > 0 && (!opts.lodOnly || lodIn <= 0.001) && vertTotal + nv <= maxVerts;
        if (keep) { meshes.push({ name, material, pos, nrm, uv, idx, transparent: !!transparent }); vertTotal += nv; }
      } else throw new Error('kn5 : type de noeud inconnu ' + cls);
      for (let c = 0; c < nChild; c++) node(world);
    }
    node(IDENT);
    return { version, textures, materials, meshes, vertTotal };
  } finally { r.close(); }
}

// Lit les octets d'une texture integree
function readTexture(file, t) {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(t.size); fs.readSync(fd, b, 0, t.size, t.offset); return b; } finally { fs.closeSync(fd); }
}

// Noms des textures integrees seulement (lecture rapide de l'en-tete)
function textureNames(file) {
  const r = new Reader(file);
  try {
    if (r.bytes(6).toString('latin1') !== 'sc6969') return [];
    const version = r.i32(); if (version > 5) r.i32();
    const n = r.i32(), out = [];
    for (let i = 0; i < n; i++) { r.i32(); out.push(r.str()); const size = r.i32(); r.skip(size); }
    return out;
  } finally { r.close(); }
}

module.exports = { parse, readTexture, textureNames };
