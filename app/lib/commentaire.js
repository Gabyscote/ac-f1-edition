'use strict';
// Texte du commentateur de la presentation d'avant-course : uniquement ce que montrent les images (donnees de presentation.js), rien d'invente.
// { titre, circuit, pneus, carton, vedettes: [une phrase par pilote montre], remontee, grille } ; une partie sans texte reste muette.
const ORD = ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième', 'onzième', 'douzième', 'treizième', 'quatorzième', 'quinzième', 'seizième', 'dix-septième', 'dix-huitième', 'dix-neuvième', 'vingtième'];
const ord = n => ORD[n] || n + 'e';
const NB = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six'];
const liste = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1] : l[0] || '';
const virgule = (x, n) => String(+x.toFixed(n)).replace('.', ',');
const chrono = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), k = Math.floor(ms % 1000 / 100); return (m ? m + (m > 1 ? ' minutes ' : ' minute ') : '') + s + ' secondes ' + k; };

function vedette(d, g, i) {
  const pour = g.team ? ', ' + (g.me ? 'avec' : 'pour') + ' ' + g.team : '', classes = new Set(d.grille.map(x => x.cls).filter(Boolean)).size > 1;
  if (d.engages) return g.me ? `Et ${g.name}${pour}, à suivre de près.` : `${i ? 'Il y aura aussi' : 'Parmi les favoris,'} ${g.name}${pour}.`;
  if (classes) return g.me ? `Et ${g.name}, en ${g.cls}${pour}.` : `En tête de la catégorie ${g.cls}, ${g.name}${pour}.`;
  if (g.me) return g.pos === 1 ? `En pole position, ${g.name}${pour} !` : `Et ${g.name}${pour}, s'élancera de la ${ord(g.pos)} place.`;
  return g.pos === 1 ? `En pole position, ${g.name}${pour} !` : g.pos === 2 ? `À ses côtés en première ligne, ${g.name}${pour}.` : `En ${ord(g.pos)} position, ${g.name}${pour}.`;
}
function textes(d) {
  const c = d.circuit, out = {};
  out.titre = `Bonjour à tous, et bienvenue ${/^Grand Prix/i.test(d.gp) ? 'pour le ' + d.gp : 'à ' + c.name} !` + (d.manche ? ` ${ord(d.manche).replace(/^./, x => x.toUpperCase())} manche de la saison.` : '');
  if (c.pts) {
    const dist = d.tours && c.long * d.tours / 1000;
    out.circuit = `Voici le circuit : ${c.name}. ${virgule(c.long / 1000, 1)} kilomètres par tour` + (dist ? `, à parcourir ${d.tours} fois, soit ${Math.round(dist)} kilomètres de course.` : d.heures ? `, pour une course de ${virgule(d.heures, 1)} heures.` : '.')
      + (c.droite ? ` La plus longue ligne droite mesure ${Math.round(c.droite / 10) * 10} mètres` : '') + (c.drs && c.drs.length ? `, et il y a ${NB[c.drs.length] || c.drs.length} zone${c.drs.length > 1 ? 's' : ''} de DRS.` : c.droite ? '.' : '')
      + (d.recordMs ? ` Ici, le record à battre, c'est ${chrono(d.recordMs)}.` : '');
  }
  if (d.pneus && d.pneus.length) {
    const choisies = (d.gammes || []).filter(g => g.choisie).map(g => g.nom).reverse(), neuf = /^C\d/.test(choisies[0] || '');
    if (choisies.length) out.pneus = `Côté pneus, ${d.fabricant ? d.fabricant + ' apporte' : 'on dispose de'} ${neuf ? 'les gommes ' + liste(choisies) : liste(d.pneus.filter(p => !p.relief).map(p => 'le ' + p.nom.toLowerCase()))}. Le plus tendre est le plus rapide, le plus dur tient le plus longtemps. Et si la pluie s'en mêle, il y aura les intermédiaires et les pneus pluie.`;
    else {
      const m = [...new Set(d.pneus.map(p => p.marque).filter(Boolean))];
      out.pneus = (m.length ? `Côté pneus, ${m.length > 1 ? 'les fabricants sont' : 'le fabricant est'} ${liste(m)}. ` : 'Un mot sur les pneus. ') + (d.pneus.some(p => p.relief === 2) ? 'Des slicks si la piste reste sèche, des pneus pluie si elle est mouillée.' : 'Un seul type de pneus, par tous les temps.');
    }
  }
  if (d.grille.length) {
    const vus = (d.vedettes || []).map(i => d.grille[i]), reste = d.grille.filter(g => !vus.includes(g)).slice(0, 3);
    out.carton = d.engages ? 'Et voici les engagés.' : 'Et voici la grille de départ.';
    out.vedettes = vus.map((g, i) => vedette(d, g, i));
    if (reste.length) out.remontee = (d.engages ? 'On retrouve aussi ' : 'Derrière, on retrouve ') + liste(reste.map(g => g.name)) + (d.grille.length > vus.length + reste.length ? ', puis le reste du plateau.' : '.');
    out.grille = (d.engages ? 'Place aux qualifications !' : 'Tout le monde est en place, le départ est proche !');
  }
  return out;
}
module.exports = { textes, ord };
