# Assetto Corsa F1 Edition

Un launcher façon jeu F1 officiel pour **Assetto Corsa** (Content Manager + Custom Shaders Patch) : carrière multi-saisons de 2007 à 2026, championnat, Mon Écurie, course rapide, showroom, mode photo, ingénieur radio en français, stratégies des IA, pénalités, moteurs et boîtes limités, parc fermé…

Créé par Gabriel Roger (avec Claude).

## Installation (Windows)

1. Il te faut **Assetto Corsa** (Steam), **Content Manager** et **Custom Shaders Patch**.
2. **[Télécharge AC-F1-Edition.zip](https://github.com/Gabyscote/ac-f1-edition/releases/latest/download/AC-F1-Edition.zip)** (ou : page **Releases** à droite → dernière version → `AC-F1-Edition.zip`).
   Pas de release visible ? Sur la page du dépôt : bouton vert **Code → Download ZIP**, ça marche aussi (même installation).
3. Clic droit sur le zip → **Extraire tout**, puis ouvre le dossier extrait.
4. Double-clique sur **`INSTALLER.cmd`**. Si Windows affiche « Windows a protégé votre ordinateur » : **Informations complémentaires → Exécuter quand même**.
5. L'installateur installe Node.js si besoin, copie le launcher dans `Documents\Assetto Corsa\F1 Launcher`, installe l'appli en jeu dans Assetto Corsa, crée un raccourci **AC F1 Edition** sur le Bureau et lance le launcher.
6. Dans le launcher : **Diagnostic → Contenu à installer** te dit quelles voitures, quels circuits et quelles applis installer (Pure, CMRT Complete HUD, applis de Nuzzi…), saison par saison.

Les voitures, circuits et applis des autres créateurs ne sont pas inclus : ils appartiennent à leurs auteurs. Le launcher règle et adapte automatiquement les applis une fois installées.

## Mises à jour

Quand une nouvelle version est publiée, un bouton **« Mettre à jour »** apparaît en haut à droite du launcher : un clic, et il se met à jour tout seul (tes parties sont gardées).

## Contenu de ce dépôt

- `app/` : le launcher (Node.js, sans dépendance)
  - `server.js` : démarrage ; `lib/serveur/` : un fichier par sujet (contenu, parties, lancement, photos…), et `routes/` pour les adresses `/api`
  - `ui/js/socle/` (navigation, mise en page), `ui/js/composants/` (tuiles, voitures, formulaires), `ui/js/ecrans/` (un fichier par écran), `ui/js/routeur.js` (adresse → écran)
  - `ui/css/` : l'ordre des feuilles est celui de `index.html`
  - Nouvel écran : un fichier dans `ecrans/`, une ligne dans `routeur.js`, une ligne dans `index.html` ; `fullPage` pour la page, `sections` pour ses volets
- `tests/` : `npm test`
- `lua/Gaby_Strategie_IA/` : l'appli en jeu (stratégies des IA, ingénieur, pénalités, réglages aux essais, enregistrement des tours pour « Où je perds du temps », dépassements et accrochages pour « Moments forts », bouton pour terminer la course, cinématique et classement final…)
- `INSTALLER.cmd` / `installer.ps1` : installation

## Musique des menus

La musique n'est pas fournie. Pour en avoir, mets tes propres fichiers MP3 dans `app/ui/music/` (main_menu.mp3, career.mp3, grand_prix.mp3…).
