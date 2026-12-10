'use strict';
// Sauvegardes (profil, carrieres, championnats) en JSON dans le dossier data du launcher
const fs = require('fs');
const path = require('path');
const U = require('./util');

class Store {
  constructor(dataDir) {
    this.dir = dataDir;
    this.savesDir = path.join(dataDir, 'saves');
    fs.mkdirSync(this.savesDir, { recursive: true });
  }
  file(name) { return path.join(this.dir, name); }
  get(name, fallback) { return U.readJson(this.file(name), fallback); }
  set(name, data) { U.writeJson(this.file(name), data); return data; }

  profile() {
    return Object.assign({
      name: 'Gabriel Roger', short: 'ROG', nat: 'FRA', number: 88, tokens: ['gaby', 'roger', 'gabyscote'],
      helmets: {}, cspHelmets: {}, created: Date.now(),
    }, this.get('profile.json', {}));
  }
  saveProfile(p) { return this.set('profile.json', p); }

  settings() {
    return Object.assign({
      difficulty: 95, spread: 4, aggression: 35, distancePct: 25, format: 'full', practiceMin: 30, qualiMin: 18,
      sprints: true, weather: 'auto', weatherChange: 'auto', redFlag: 'rare', engineerRadio: 'important', engineerVoice: true, engineerVolume: 80, engineerAi: 'auto', specialLiveries: true, penalties: true, components: true, parcFerme: true, jumpStart: 2, drsLap: 'auto', applyNuzzi: true,
      safetyCar: 'on', vsc: 'auto', aiAssist: 1, adaptive: true, perfMode: 'auto', perfScale: 1, repaintNumbers: true, safetyCarModel: 'auto', musicVol: 35, sfxVol: 60, pad: {},
      launchMethod: 'cm', timeMult: 1, trackState: 'auto', allTeams: false, engineerSetup: true,
    }, Store.migrate(this.get('settings.json', {})));
  }
  // reglages d'avant la mise a jour DRS/SC : l'ancien DRS fixe au tour 3 devient « selon l'epoque »
  static migrate(st) {
    if (st && st.safetyCar === undefined && (st.drsLap === 3 || st.drsLap === '3')) st = Object.assign({}, st, { drsLap: 'auto' });
    return st || {};
  }
  saveSettings(s) { return this.set('settings.json', s); }

  listSaves() {
    // resume de chaque partie memorise tant que le fichier ne change pas (evite de relire et reparser les sauvegardes a chaque clic)
    const cache = this._sumCache || (this._sumCache = new Map());
    const out = U.listFiles(this.savesDir).filter(f => f.endsWith('.json')).map(f => {
      const file = path.join(this.savesDir, f);
      let key = null;
      try { const st = fs.statSync(file); key = st.mtimeMs + ':' + st.size; } catch (e) { return null; }
      const c = cache.get(file);
      if (c && c.key === key) return c.v;
      const s = U.readJson(file, null);
      const v = s ? { id: s.id, type: s.type, name: s.name, updated: s.updated, created: s.created, summary: s.summary || '', card: s.card || null } : null;
      cache.set(file, { key, v });
      return v;
    }).filter(Boolean).sort((a, b) => b.updated - a.updated);
    return out;
  }
  load(id) { return U.readJson(path.join(this.savesDir, U.slug(id) + '.json'), null); }
  save(s) {
    s.updated = Date.now();
    U.writeJson(path.join(this.savesDir, U.slug(s.id) + '.json'), s);
    return s;
  }
  remove(id) {
    const f = path.join(this.savesDir, U.slug(id) + '.json');
    if (U.exists(f)) fs.renameSync(f, f + '.supprime');
  }
}

module.exports = Store;
