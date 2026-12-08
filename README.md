# Assetto Corsa F1 Edition

Un launcher façon jeu F1 officiel pour **Assetto Corsa** (Content Manager + Custom Shaders Patch) : carrière multi-saisons de 2007 à 2026, championnat, Mon Écurie, course rapide, showroom, ingénieur radio en français, stratégies des IA, pénalités, moteurs et boîtes limités, parc fermé…

Créé par Gabriel Roger (avec Claude).

## Installation

1. Il te faut **Assetto Corsa** (Steam), **Content Manager** et **Custom Shaders Patch**.
2. Télécharge la dernière version : **Releases** (à droite) → `AC-F1-Edition.zip`.
3. Dézippe, puis double-clique sur **`INSTALLER.cmd`**.
4. Le launcher s'ouvre. Va dans **Diagnostic → Contenu à installer** : il te dit quelles voitures, quels circuits et quelles applis installer (Pure, CMRT Complete HUD, applis de Nuzzi…), saison par saison.

Les voitures, circuits et applis des autres créateurs ne sont pas inclus : ils appartiennent à leurs auteurs. Le launcher règle et adapte automatiquement les applis une fois installées.

## Mises à jour

Quand une nouvelle version est publiée, un bouton **« Mettre à jour »** apparaît en haut à droite du launcher : un clic, et il se met à jour tout seul (tes parties sont gardées).

## Contenu de ce dépôt

- `app/` : le launcher (Node.js, sans dépendance)
- `lua/Gaby_Strategie_IA/` : l'appli en jeu (stratégies des IA, ingénieur, pénalités, réglages aux essais…)
- `INSTALLER.cmd` / `installer.ps1` : installation

## Musique des menus

La musique n'est pas fournie. Pour en avoir, mets tes propres fichiers MP3 dans `app/ui/music/` (main_menu.mp3, career.mp3, grand_prix.mp3…).
