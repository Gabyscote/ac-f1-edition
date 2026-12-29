# Assetto Corsa F1 Edition

Un launcher façon jeu F1 officiel pour **Assetto Corsa** (Content Manager + Custom Shaders Patch) : carrière multi-saisons de 2007 à 2026, championnat, Mon Écurie, course rapide, showroom, mode photo, ingénieur radio en français, stratégies des IA, pénalités, moteurs et boîtes limités, parc fermé…

Créé par Gabyscote (avec Claude).

## Installation (Windows)

1. **[Télécharge l'installateur](https://github.com/Gabyscote/ac-f1-edition/releases/latest/download/Installer-AC-Paddock.cmd)**.
2. Double-clique dessus. Si Windows affiche « Windows a protégé votre ordinateur » : **Informations complémentaires → Exécuter quand même** (le programme n'est pas signé, son contenu est lisible dans [`INSTALLER.cmd`](INSTALLER.cmd)).
3. Une fenêtre vérifie ton PC et te guide. Clique sur **Installer**, puis sur **Ouvrir AC Paddock**.

Il te faut **Assetto Corsa** (Steam). L'installateur le trouve tout seul et te donne les liens de **Content Manager** et **Custom Shaders Patch**, gratuits, s'ils manquent. Il s'occupe du reste, sans droits d'administrateur.

Au premier démarrage, le launcher te demande ton nom, ton numéro et ta nationalité : ta carrière, tes réglages et tes trophées sont les tiens et restent sur ton PC. La page **Contenu à installer** te montre ensuite les voitures et circuits à ajouter.

Ton navigateur refuse le fichier ? Prends [AC-F1-Edition.zip](https://github.com/Gabyscote/ac-f1-edition/releases/latest/download/AC-F1-Edition.zip), ouvre-le et double-clique sur `INSTALLER.cmd`.

Les voitures, circuits et applis des autres créateurs ne sont pas inclus : ils appartiennent à leurs auteurs. Le launcher règle et adapte automatiquement les applis une fois installées.

## Mises à jour

Quand une nouvelle version est publiée, un bouton **« Mettre à jour »** apparaît en haut à droite du launcher : un clic, et il se met à jour tout seul. Tes parties et tes réglages sont gardés.

## Contenu de ce dépôt

- `app/` : le launcher (Node.js, sans dépendance)
  - `server.js` : démarrage ; `lib/serveur/` : un fichier par sujet (contenu, parties, lancement, photos…), et `routes/` pour les adresses `/api`
  - `ui/js/socle/` (navigation, mise en page), `ui/js/composants/` (tuiles, voitures, formulaires), `ui/js/ecrans/` (un fichier par écran), `ui/js/routeur.js` (adresse → écran)
  - `ui/css/` : l'ordre des feuilles est celui de `index.html`
  - Nouvel écran : un fichier dans `ecrans/`, une ligne dans `routeur.js`, une ligne dans `index.html` ; `fullPage` pour la page, `sections` pour ses volets
- `tests/` : `npm test`
- `lua/Gaby_Strategie_IA/` : l'appli en jeu (stratégies des IA, ingénieur, pénalités, réglages aux essais, enregistrement des tours pour « Où je perds du temps », dépassements et accrochages pour « Moments forts », bouton pour terminer la course, cinématique et classement final…)
- `INSTALLER.cmd` : l'installateur, fenêtre comprise (essayé sous Windows par `tests/installateur/essai.ps1` à chaque envoi)

## Musique et voix

Les phrases de l'ingénieur s'enregistrent toutes seules sur ton PC au premier démarrage, launcher ouvert et jeu fermé.

La musique des menus n'est pas fournie. Pour en avoir, mets tes propres fichiers MP3 dans `app/ui/music/` (main_menu.mp3, career.mp3, grand_prix.mp3…).
