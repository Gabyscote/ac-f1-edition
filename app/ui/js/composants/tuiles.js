'use strict';
// Tuiles des modes de jeu (accueil et menu general).

// ------------------------------------------------------------------ modes de chaque categorie
const LADDER = [['f4', 'F4'], ['f3', 'F3'], ['f2', 'F2'], ['f1', 'F1']];
// echelle affichee sur la tuile Carriere pilote, propre a chaque categorie
function careerLadder(c) {
  if (c.id === 'endurance') return [['LMP3', 'LMP3'], ['GT3', 'GT3'], ['LMP2', 'LMP2'], ['HYPERCAR', 'Hypercar']].map(([k, l]) => ({ l, color: ECLS[k].color, on: false }));
  if (c.id === 'gt') return [{ l: 'GT3', color: ECLS.GT3.color, on: true }, { l: 'Sprints', color: ECLS.GT3.color }, { l: '24 H de Spa', color: ECLS.GT3.color }];
  if (['f1', 'f2', 'f3', 'f4'].includes(c.id)) return LADDER.slice(LADDER.findIndex(x => x[0] === c.id)).map(([id, l]) => ({ l, color: catColor(id), on: id === c.id }));
  return [{ l: c.short, color: c.color, on: true }];
}
const enduBase = c => c.id === 'gt' ? '#/gt' : '#/endurance';
const MODES = {
  career: { ic: 'career', t: () => 'Carrière pilote', tag: c => 'CARRIÈRE ' + (TAB_NAME[c.short] || c.short).toUpperCase(), href: c => c.engine === 'legacy' ? '#/carriere/' + c.id : enduBase(c) + '/carriere',
    d: c => c.id === 'endurance' ? 'Ton pilote débute en LMP3 ou en GT3. Les bonnes saisons t\'ouvrent la LMP2, puis l\'Hypercar et la victoire au Mans.'
      : c.id === 'gt' ? 'Une saison de GT3 après l\'autre : sprints, 3 heures et 24 Heures de Spa. Tes résultats t\'ouvrent les meilleures écuries.'
      : ['f2', 'f3', 'f4'].includes(c.id) ? 'Tu démarres en ' + c.name + ' : reste-y, ou monte saison après saison jusqu\'à la F1.'
      : c.id === 'f1' ? 'Ton pilote, ton écurie, saison après saison. Les bonnes saisons t\'ouvrent les meilleures places.'
      : 'Plusieurs saisons de ' + c.name + ' avec ton pilote : tes résultats décident de ton écurie suivante.' },
  myteam: { ic: 'team', t: () => 'Mon écurie', d: () => ((STATE.saves || []).some(s => s.type === 'myteam') ? 'Reprends ton écurie ou fondes-en une autre' : 'Crée ton équipe, recrute tes pilotes, développe la voiture'), href: () => '#/ecurie' },
  championship: { ic: 'champ', t: () => 'Championnat', d: c => c.id === 'f1' ? 'Une saison complète, l\'année de ton choix' : 'Une saison complète avec son calendrier et ses règles', href: c => '#/championnat/' + c.id },
  quick: { ic: 'flag', t: c => c.id === 'f1' ? 'Grand Prix' : 'Course rapide', d: () => 'Un week-end ou une course, tout de suite', href: c => '#/rapide/' + c.id },
  timetrial: { ic: 'clock', t: () => 'Contre-la-montre', d: () => 'Bats ton fantôme et tes records', href: () => '#/contre-la-montre' },
  multi: { ic: 'multi', t: () => 'Multijoueur', d: () => 'En direct avec tes amis, ou une carrière à deux', href: () => '#/multi' },
  'endu-champ': { ic: 'champ', t: c => c.id === 'gt' ? 'Championnat GT' : 'Championnat du monde', d: c => c.id === 'gt' ? 'Sprints et 24 Heures de Spa, en GT3' : 'Toutes les classes ensemble, points dans la tienne', href: c => enduBase(c) + '/nouvelle/championship' },
  'endu-quick': { ic: 'flag', t: c => c.id === 'gt' ? 'Course GT' : 'Course d\'endurance', d: () => 'Un circuit, de 20 minutes à 24 heures accélérées', href: c => enduBase(c) + '/nouvelle/quick' },
  saves: { ic: 'saves', t: () => 'Mes parties', d: () => 'Reprendre une course ou un championnat', href: c => enduBase(c) + '/parties' },
};
// l'accueil se lit en deux lignes : les tuiles de la categorie choisie (et la Course perso, ouverte a toutes les voitures), puis les raccourcis communs
const HOME_COMMON = ['timetrial', 'multi', 'saves'];
const HOME_LINKS = [['clock', 'Contre-la-montre', '#/contre-la-montre'], ['flag', 'Défis', '#/defis'], ['champ', 'Sur mesure', '#/sur-mesure'], ['multi', 'Multijoueur', '#/multi'], ['saves', 'Mes parties', '#/parties'], ['car', 'Showroom', '#/showroom'], ['photo', 'Mode photo', '#/mode-photo']];
function persoTile(i) {
  return h('div', { class: 'mtile perso', style: { animationDelay: (0.04 * i + 0.05) + 's' }, onclick: () => { FX.play('select'); go('#/course-perso'); } },
    h('span', { class: 'tag' }, 'TOUTES VOITURES'), h('span', { class: 'ic' }, icon('perso', 40)),
    h('div', { class: 'tt' }, 'Course perso'), h('div', { class: 'dd' }, 'N\'importe quelle voiture, n\'importe quel circuit, tes règles'));
}

// seul en piste, sans course : la meme pour toutes les categories
function freeTile(i) {
  return h('div', { class: 'mtile', style: { animationDelay: (0.04 * i + 0.05) + 's' }, onclick: () => { FX.play('select'); go('#/course-libre'); } },
    h('span', { class: 'ic' }, icon('wheel', 32)), h('div', { class: 'tt' }, 'Course libre'), h('div', { class: 'dd' }, 'Seul en piste, sans adversaire : roule autant que tu veux'), h('i', { class: 'bar' }));
}

function modeTile(c, key, i) {
  const M = MODES[key];
  const big = key === 'career';
  const off = c.available === false && key !== 'multi' && key !== 'saves' && (key !== 'career' || c.id !== 'f1');
  return h('div', { class: 'mtile' + (big ? ' big' : '') + (off ? ' off' : ''), style: { animationDelay: (0.04 * i + 0.05) + 's' },
    onclick: () => { if (off) { FX.play('error'); toast('Installe d\'abord une voiture de ' + c.name + ' (Menu › Installer un mod).'); return; } FX.play('select'); go(M.href(c)); } },
    M.tag ? h('span', { class: 'tag' }, typeof M.tag === 'function' ? M.tag(c) : M.tag) : null,
    h('span', { class: 'ic' }, icon(M.ic, big ? 40 : 32)),
    h('div', { class: 'tt' }, M.t(c)),
    h('div', { class: 'dd' }, M.d(c)),
    big ? h('div', { class: 'ladder' }, careerLadder(c).map(x => h('span', { class: x.on ? 'on' : '', style: { '--lc': x.color } }, x.l))) : null,
    h('i', { class: 'bar' }));
}

function tile(k, v, sub) { return h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), sub ? h('div', { class: 'sub2' }, sub) : null); }
