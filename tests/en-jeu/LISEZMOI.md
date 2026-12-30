# Essais dans le vrai jeu

Ils ouvrent Assetto Corsa, roulent seuls, enregistrent un journal et des images, puis remettent tout comme avant. A lancer depuis un terminal de la session Windows (Steam ouvert, jeu ferme).

- `complet` : le vrai launcher sur une **copie** de son dossier `data`, une vraie course, le resultat lu par le launcher.
  `node essai.js <launcher> <jeu> <Documents\Assetto Corsa> <copie de data> [endurance.json | indy.json]`
  Dans la copie, retirer `telegram` et mettre `engineerVoice` a `false`.
- `serveur` : entree sur le serveur avec IA local, puis mesure des IA. `node essai.js <launcher> <jeu> <Documents\Assetto Corsa>`
- `nouveautes` : `node essai.js <jeu> <Documents\Assetto Corsa> <circuit> grille [soleil] [place] [bouchon] [m devant sa case]` pour la mise en grille (contacts coupes, IA rangees, note, nos feux, depart sans relance, penalite si l'on est devant sa case). Les essais `depasse` et `gare` datent de l'ancien tour de formation.
