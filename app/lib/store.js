'use strict';
// Sauvegardes (profil, carrieres, championnats) en JSON dans le dossier data du launcher
const fs = require('fs');
const path = require('path');
const U = require('./util');
const NOMS = require('./noms');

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
      // pilote neutre, le temps que le joueur se presente (« accueil » : ecran de bienvenue deja valide)
      name: 'Pilote', short: 'PIL', nat: 'FRA', number: 99, tokens: [], accueil: false,
      helmets: {}, cspHelmets: {}, created: Date.now(),
    }, this.get('profile.json', {}));
  }
  saveProfile(p) { return this.set('profile.json', p); }

  settings() {
    return Object.assign({
      difficulty: 95, spread: 4, aggression: 35, distancePct: 25, format: 'full', practiceMin: 30, qualiMin: 18,
      sprints: true, weather: 'auto', weatherChange: 'auto', redFlag: 'rare', engineerRadio: 'important', engineerVoice: true, engineerVolume: 80, engineerAi: 'auto', specialLiveries: true, penalties: true, components: true, parcFerme: true, jumpStart: 2, drsLap: 'auto', applyNuzzi: true,
      safetyCar: 'on', vsc: 'auto', aiAssist: 1, adaptive: true, perfMode: 'auto', perfScale: 1, repaintNumbers: true, safetyCarModel: 'auto', musicVol: 35, sfxVol: 60, pad: {},
      engineerVoiceName: 'fr-FR-RemyMultilingualNeural', launchMethod: 'cm', timeMult: 1, trackState: 'auto', allTeams: false, engineerSetup: true, presentation: true, commentateur: true, voixCommentateur: 'fr-FR-RemyMultilingualNeural', cutscene: true, finLauncher: true, retours: 0, degats: 2, carrosserie: true, garage: true, lecteur: true,
      // vie de pilote (carriere et Mon Ecurie), puis imprevus et ambiance de course
      interviews: true, permis: true, journal: true, rancune: true, pepins: true, standsVivants: true, avantCourse: true, formation: false,
    }, Store.migrate(this.get('settings.json', {})));
  }
  // reglages d'avant la mise a jour DRS/SC : l'ancien DRS fixe au tour 3 devient « selon l'epoque »
  static migrate(st) {
    if (st && st.safetyCar === undefined && (st.drsLap === 3 || st.drsLap === '3')) st = Object.assign({}, st, { drsLap: 'auto' });
    // Henri etait la voix par defaut et sonne robotique : on passe a Remy, sauf si Henri est choisi expres depuis (voixChoisie)
    if (st && st.engineerVoiceName === 'fr-FR-HenriNeural' && !st.voixChoisie) st = Object.assign({}, st, { engineerVoiceName: 'fr-FR-RemyMultilingualNeural' });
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
      const s = U.readJson(file, null) || this.load(f.replace(/\.json$/, '')); // abimee : sa copie de secours
      const v = s ? { id: s.id, type: s.type, name: s.name, updated: s.updated, created: s.created, summary: NOMS.resume(s.summary || ''), card: s.card ? Object.assign({}, s.card, { season: NOMS.resume(s.card.season) }) : null, parent: s.parent || null } : null;
      cache.set(file, { key, v });
      return v;
    }).filter(Boolean).sort((a, b) => b.updated - a.updated);
    return out;
  }
  save(s, keepDate) {
    if (!keepDate || !s.updated) s.updated = Date.now();
    const f = path.join(this.savesDir, U.slug(s.id) + '.json');
    this.backup(f, U.slug(s.id));
    U.writeJson(f, s);
    return s;
  }
  // copies de secours tournantes (3 par partie, au plus une toutes les 10 minutes) dans saves\secours
  backup(file, slug) {
    try {
      const dir = path.join(this.savesDir, 'secours');
      const b1 = path.join(dir, slug + '.1.json');
      if (!fs.existsSync(file) || Date.now() - U.mtime(b1) < 10 * 60 * 1000) return;
      fs.mkdirSync(dir, { recursive: true });
      for (let i = 2; i >= 1; i--) { const a = path.join(dir, slug + '.' + i + '.json'); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(dir, slug + '.' + (i + 1) + '.json')); }
      fs.copyFileSync(file, b1);
    } catch (e) { /* une copie de secours ratee ne bloque jamais la sauvegarde */ }
  }
  // partie abimee (fichier illisible) : on reprend la copie de secours la plus recente
  load(id) {
    const slug = U.slug(id);
    const v = U.readJson(path.join(this.savesDir, slug + '.json'), null);
    if (v && v.season) v.season.label = NOMS.titre(v.season.label); // parties d'avant : l'annee n'est plus dite deux fois
    if (v || !fs.existsSync(path.join(this.savesDir, slug + '.json'))) return v;
    for (let i = 1; i <= 3; i++) { const b = U.readJson(path.join(this.savesDir, 'secours', slug + '.' + i + '.json'), null); if (b) { console.error('Partie ' + id + ' illisible : copie de secours n°' + i + ' reprise'); return b; } }
    return null;
  }
  remove(id) {
    const f = path.join(this.savesDir, U.slug(id) + '.json');
    if (U.exists(f)) fs.renameSync(f, f + '.supprime');
  }
}

module.exports = Store;
