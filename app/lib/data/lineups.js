'use strict';
// Titulaires reels de chaque ecurie (pilotes ayant dispute le plus de Grands Prix de la saison), pour choisir les 2 pilotes
// d'une ecurie quand un pack contient plus de livrees que de baquets (pilotes de reserve, livrees d'autres annees...).
// Ecuries par lignee : brackley = Honda/Brawn/Mercedes, enstone = Renault/Lotus/Alpine, hinwil = BMW Sauber/Sauber/Alfa Romeo/Kick/Audi,
// aston = Spyker/Force India/Racing Point/Aston Martin, faenza = Toro Rosso/AlphaTauri/RB, banbury = Virgin/Marussia/Manor, caterham = Lotus Racing/Caterham.
const D = require('./drivers');

const RAW = {
  2007: 'ferrari:Kimi Raikkonen,Felipe Massa mclaren:Fernando Alonso,Lewis Hamilton hinwil:Nick Heidfeld,Robert Kubica enstone:Giancarlo Fisichella,Heikki Kovalainen williams:Nico Rosberg,Alexander Wurz redbull:David Coulthard,Mark Webber toyota:Ralf Schumacher,Jarno Trulli faenza:Vitantonio Liuzzi,Scott Speed brackley:Jenson Button,Rubens Barrichello superaguri:Takuma Sato,Anthony Davidson aston:Christijan Albers,Adrian Sutil',
  2008: 'ferrari:Kimi Raikkonen,Felipe Massa mclaren:Lewis Hamilton,Heikki Kovalainen hinwil:Nick Heidfeld,Robert Kubica enstone:Fernando Alonso,Nelson Piquet toyota:Jarno Trulli,Timo Glock faenza:Sebastien Bourdais,Sebastian Vettel redbull:David Coulthard,Mark Webber williams:Nico Rosberg,Kazuki Nakajima brackley:Jenson Button,Rubens Barrichello aston:Giancarlo Fisichella,Adrian Sutil superaguri:Takuma Sato,Anthony Davidson',
  2009: 'brackley:Jenson Button,Rubens Barrichello redbull:Sebastian Vettel,Mark Webber mclaren:Lewis Hamilton,Heikki Kovalainen ferrari:Kimi Raikkonen,Felipe Massa toyota:Jarno Trulli,Timo Glock hinwil:Nick Heidfeld,Robert Kubica williams:Nico Rosberg,Kazuki Nakajima enstone:Fernando Alonso,Nelson Piquet aston:Giancarlo Fisichella,Adrian Sutil faenza:Sebastien Bourdais,Sebastien Buemi',
  2010: 'redbull:Sebastian Vettel,Mark Webber mclaren:Lewis Hamilton,Jenson Button ferrari:Fernando Alonso,Felipe Massa brackley:Michael Schumacher,Nico Rosberg enstone:Robert Kubica,Vitaly Petrov williams:Rubens Barrichello,Nico Hulkenberg aston:Adrian Sutil,Vitantonio Liuzzi hinwil:Pedro de la Rosa,Kamui Kobayashi faenza:Sebastien Buemi,Jaime Alguersuari caterham:Jarno Trulli,Heikki Kovalainen hrt:Bruno Senna,Karun Chandhok banbury:Timo Glock,Lucas di Grassi',
  2011: 'redbull:Sebastian Vettel,Mark Webber mclaren:Lewis Hamilton,Jenson Button ferrari:Fernando Alonso,Felipe Massa brackley:Michael Schumacher,Nico Rosberg enstone:Nick Heidfeld,Vitaly Petrov aston:Adrian Sutil,Paul di Resta hinwil:Kamui Kobayashi,Sergio Perez faenza:Sebastien Buemi,Jaime Alguersuari williams:Rubens Barrichello,Pastor Maldonado caterham:Jarno Trulli,Heikki Kovalainen hrt:Vitantonio Liuzzi,Narain Karthikeyan banbury:Timo Glock,Jerome d\'Ambrosio',
  2012: 'redbull:Sebastian Vettel,Mark Webber ferrari:Fernando Alonso,Felipe Massa mclaren:Lewis Hamilton,Jenson Button enstone:Kimi Raikkonen,Romain Grosjean brackley:Michael Schumacher,Nico Rosberg hinwil:Kamui Kobayashi,Sergio Perez aston:Paul di Resta,Nico Hulkenberg williams:Pastor Maldonado,Bruno Senna faenza:Daniel Ricciardo,Jean-Eric Vergne caterham:Heikki Kovalainen,Vitaly Petrov banbury:Timo Glock,Charles Pic hrt:Pedro de la Rosa,Narain Karthikeyan',
  2013: 'redbull:Sebastian Vettel,Mark Webber brackley:Lewis Hamilton,Nico Rosberg ferrari:Fernando Alonso,Felipe Massa enstone:Kimi Raikkonen,Romain Grosjean mclaren:Jenson Button,Sergio Perez aston:Paul di Resta,Adrian Sutil hinwil:Nico Hulkenberg,Esteban Gutierrez faenza:Daniel Ricciardo,Jean-Eric Vergne williams:Pastor Maldonado,Valtteri Bottas banbury:Jules Bianchi,Max Chilton caterham:Charles Pic,Giedo van der Garde',
  2014: 'brackley:Lewis Hamilton,Nico Rosberg redbull:Sebastian Vettel,Daniel Ricciardo williams:Felipe Massa,Valtteri Bottas ferrari:Fernando Alonso,Kimi Raikkonen mclaren:Jenson Button,Kevin Magnussen aston:Nico Hulkenberg,Sergio Perez faenza:Jean-Eric Vergne,Daniil Kvyat enstone:Romain Grosjean,Pastor Maldonado banbury:Jules Bianchi,Max Chilton hinwil:Adrian Sutil,Esteban Gutierrez caterham:Kamui Kobayashi,Marcus Ericsson',
  2015: 'brackley:Lewis Hamilton,Nico Rosberg ferrari:Sebastian Vettel,Kimi Raikkonen williams:Felipe Massa,Valtteri Bottas redbull:Daniel Ricciardo,Daniil Kvyat aston:Nico Hulkenberg,Sergio Perez enstone:Romain Grosjean,Pastor Maldonado faenza:Max Verstappen,Carlos Sainz hinwil:Marcus Ericsson,Felipe Nasr mclaren:Fernando Alonso,Jenson Button banbury:Will Stevens,Roberto Merhi',
  2016: 'brackley:Lewis Hamilton,Nico Rosberg redbull:Daniel Ricciardo,Max Verstappen ferrari:Sebastian Vettel,Kimi Raikkonen aston:Nico Hulkenberg,Sergio Perez williams:Felipe Massa,Valtteri Bottas mclaren:Fernando Alonso,Jenson Button faenza:Carlos Sainz,Daniil Kvyat haas:Romain Grosjean,Esteban Gutierrez enstone:Kevin Magnussen,Jolyon Palmer hinwil:Marcus Ericsson,Felipe Nasr banbury:Pascal Wehrlein,Rio Haryanto',
  2017: 'brackley:Lewis Hamilton,Valtteri Bottas ferrari:Sebastian Vettel,Kimi Raikkonen redbull:Daniel Ricciardo,Max Verstappen aston:Sergio Perez,Esteban Ocon williams:Felipe Massa,Lance Stroll enstone:Nico Hulkenberg,Jolyon Palmer faenza:Daniil Kvyat,Carlos Sainz haas:Romain Grosjean,Kevin Magnussen mclaren:Fernando Alonso,Stoffel Vandoorne hinwil:Marcus Ericsson,Pascal Wehrlein',
  2018: 'brackley:Lewis Hamilton,Valtteri Bottas ferrari:Sebastian Vettel,Kimi Raikkonen redbull:Daniel Ricciardo,Max Verstappen enstone:Nico Hulkenberg,Carlos Sainz haas:Romain Grosjean,Kevin Magnussen mclaren:Fernando Alonso,Stoffel Vandoorne aston:Sergio Perez,Esteban Ocon hinwil:Marcus Ericsson,Charles Leclerc faenza:Pierre Gasly,Brendon Hartley williams:Lance Stroll,Sergey Sirotkin',
  2019: 'brackley:Lewis Hamilton,Valtteri Bottas ferrari:Sebastian Vettel,Charles Leclerc redbull:Max Verstappen,Pierre Gasly mclaren:Carlos Sainz,Lando Norris enstone:Daniel Ricciardo,Nico Hulkenberg faenza:Daniil Kvyat,Alexander Albon aston:Sergio Perez,Lance Stroll hinwil:Kimi Raikkonen,Antonio Giovinazzi haas:Romain Grosjean,Kevin Magnussen williams:George Russell,Robert Kubica',
  2020: 'brackley:Lewis Hamilton,Valtteri Bottas redbull:Max Verstappen,Alexander Albon mclaren:Carlos Sainz,Lando Norris aston:Sergio Perez,Lance Stroll enstone:Daniel Ricciardo,Esteban Ocon ferrari:Sebastian Vettel,Charles Leclerc faenza:Pierre Gasly,Daniil Kvyat hinwil:Kimi Raikkonen,Antonio Giovinazzi haas:Romain Grosjean,Kevin Magnussen williams:George Russell,Nicholas Latifi',
  2021: 'brackley:Lewis Hamilton,Valtteri Bottas redbull:Max Verstappen,Sergio Perez ferrari:Charles Leclerc,Carlos Sainz mclaren:Daniel Ricciardo,Lando Norris enstone:Fernando Alonso,Esteban Ocon faenza:Pierre Gasly,Yuki Tsunoda aston:Sebastian Vettel,Lance Stroll williams:George Russell,Nicholas Latifi hinwil:Kimi Raikkonen,Antonio Giovinazzi haas:Mick Schumacher,Nikita Mazepin',
  2022: 'redbull:Max Verstappen,Sergio Perez ferrari:Charles Leclerc,Carlos Sainz brackley:Lewis Hamilton,George Russell enstone:Fernando Alonso,Esteban Ocon mclaren:Lando Norris,Daniel Ricciardo hinwil:Valtteri Bottas,Guanyu Zhou aston:Sebastian Vettel,Lance Stroll haas:Kevin Magnussen,Mick Schumacher faenza:Pierre Gasly,Yuki Tsunoda williams:Alexander Albon,Nicholas Latifi',
  2023: 'redbull:Max Verstappen,Sergio Perez brackley:Lewis Hamilton,George Russell ferrari:Charles Leclerc,Carlos Sainz mclaren:Lando Norris,Oscar Piastri aston:Fernando Alonso,Lance Stroll enstone:Pierre Gasly,Esteban Ocon williams:Alexander Albon,Logan Sargeant faenza:Yuki Tsunoda,Nyck de Vries hinwil:Valtteri Bottas,Guanyu Zhou haas:Nico Hulkenberg,Kevin Magnussen',
  2024: 'mclaren:Lando Norris,Oscar Piastri ferrari:Charles Leclerc,Carlos Sainz redbull:Max Verstappen,Sergio Perez brackley:Lewis Hamilton,George Russell aston:Fernando Alonso,Lance Stroll enstone:Pierre Gasly,Esteban Ocon haas:Nico Hulkenberg,Kevin Magnussen faenza:Yuki Tsunoda,Daniel Ricciardo williams:Alexander Albon,Logan Sargeant hinwil:Valtteri Bottas,Guanyu Zhou',
  2025: 'mclaren:Lando Norris,Oscar Piastri brackley:George Russell,Kimi Antonelli redbull:Max Verstappen,Yuki Tsunoda ferrari:Charles Leclerc,Lewis Hamilton williams:Alexander Albon,Carlos Sainz faenza:Isack Hadjar,Liam Lawson aston:Fernando Alonso,Lance Stroll haas:Esteban Ocon,Oliver Bearman hinwil:Nico Hulkenberg,Gabriel Bortoleto enstone:Pierre Gasly,Franco Colapinto',
  2026: 'mclaren:Lando Norris,Oscar Piastri brackley:George Russell,Kimi Antonelli redbull:Max Verstappen,Isack Hadjar ferrari:Charles Leclerc,Lewis Hamilton williams:Alexander Albon,Carlos Sainz faenza:Liam Lawson,Arvid Lindblad aston:Fernando Alonso,Lance Stroll haas:Esteban Ocon,Oliver Bearman hinwil:Nico Hulkenberg,Gabriel Bortoleto enstone:Pierre Gasly,Franco Colapinto cadillac:Sergio Perez,Valtteri Bottas',
};

const CACHE = {};
function keysOf(name, year) {
  const hit = D.lookup(name, year);
  const k = D.norm(name);
  return { key: hit ? hit.key : k, full: k };
}
// liste des 2 titulaires d'une ecurie pour une annee : [{key, full, surname}]
function lineup(lineage, year) {
  const ck = lineage + ':' + year;
  if (CACHE[ck] !== undefined) return CACHE[ck];
  let out = null;
  const raw = RAW[year];
  if (raw) for (const part of raw.match(/[a-z]+:[^:]+?(?= [a-z]+:|$)/g) || []) {
    const i = part.indexOf(':');
    if (part.slice(0, i) !== lineage) continue;
    out = part.slice(i + 1).split(',').map(n => n.trim()).filter(Boolean).map(n => Object.assign(keysOf(n, year), { surname: D.norm(n).split(' ').pop() }));
  }
  CACHE[ck] = out;
  return out;
}
// rang du pilote dans la liste des titulaires (0 ou 1), -1 s'il n'en fait pas partie
function seatOf(lineage, year, driver) {
  const L = lineup(lineage, year);
  if (!L) return -1;
  const k = D.norm(driver.key || driver.name || '');
  const nm = D.norm(driver.name || '');
  for (let i = 0; i < L.length; i++) {
    const x = L[i];
    if (k === x.key || k === x.full || nm === x.full) return i;
  }
  // meme nom de famille, si un seul titulaire le porte (Schumacher : prenom obligatoire)
  for (let i = 0; i < L.length; i++) {
    const x = L[i];
    if (x.surname === 'schumacher') continue;
    if (nm.split(' ').pop() === x.surname || k.split(' ').pop() === x.surname) {
      // meme nom mais autre prenom (Arthur et Charles Leclerc) : ce n'est pas le titulaire
      const f1 = (nm || k).split(' ')[0], f2 = (x.full || '').split(' ')[0];
      if (f1 && f2 && f1 !== x.surname && f2 !== x.surname && !x.full.includes(f1) && !(nm || k).includes(f2)) continue;
      return i;
    }
  }
  return -1;
}

module.exports = { lineup, seatOf, RAW };
