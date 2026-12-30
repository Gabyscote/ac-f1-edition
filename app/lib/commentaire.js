'use strict';
// Texte du commentateur de la presentation d'avant-course : uniquement ce que montrent les images (donnees de presentation.js), rien d'invente.
// { titre, circuit, pneus, carton, lignes: [une phrase par ligne de la grille], grille } ; une partie sans texte reste muette.
const ORD = ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième', 'onzième', 'douzième', 'treizième', 'quatorzième', 'quinzième', 'seizième', 'dix-septième', 'dix-huitième', 'dix-neuvième', 'vingtième'];
const ord = n => ORD[n] || n + 'e';
const NB = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six'];
const liste = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1] : l[0] || '';
const virgule = (x, n) => String(+x.toFixed(n)).replace('.', ',');
const chrono = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), k = Math.floor(ms % 1000 / 100); return (m ? m + (m > 1 ? ' minutes ' : ' minute ') : '') + s + ' secondes ' + k; };

// une ligne de la grille, de la moins bien placee a la mieux placee ; courte, pour garder le meme rythme partout.
// Les tournures changent d'une ligne a l'autre : une liste recitee toujours pareil sonne robot.
const maj = x => x.charAt(0).toUpperCase() + x.slice(1);
const DEUX = [(a, b) => `${maj(ord(a.pos))}, ${a.name}, et juste devant, ${b.name}.`, (a, b) => `En ${ord(a.pos)} position, ${a.name} ; ${ord(b.pos)}, ${b.name}.`,
  (a, b) => `${a.name} partira ${ord(a.pos)}, derrière ${b.name}.`, (a, b) => `À la ${ord(a.pos)} place, ${a.name}. ${b.name} est ${ord(b.pos)}.`];
function ligne(d, l, i) {
  const par = l.map(k => d.grille[k]), n = par.length, tete = par[n - 1];
  if (tete.pos === 1 && n === 2) return `Et en première ligne : ${par[0].name}, et en pole position, ${tete.name} !`;
  if (n === 2) return DEUX[i % DEUX.length](par[0], tete);
  return par.map((g, k) => `${g.pos === 1 ? 'Et en pole position' : k ? maj(ord(g.pos)) : 'En ' + ord(g.pos) + ' position'}, ${g.name}${g.pos === 1 ? ' !' : '.'}`).join(' ');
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
    out.carton = 'Et voici la grille de départ, du fond du peloton jusqu\'à la pole.';
    if (d.grille.length <= 26) out.lignes = (d.lignes || []).map((l, i) => ligne(d, l, i)); // grand plateau : les images seules, sinon c'est trop long
    out.grille = 'Tout le monde est en place, le départ est proche !';
  }
  return out;
}
module.exports = { textes, ord };
