# Modern Wars : consignes de travail

Jeu de tactique au tour par tour, purement audio, joué au lecteur d'écran dans le navigateur. Nom de code provisoire. Le code est public (licence MIT) et pensé pour être réutilisable.

## Référence

Le dossier parent (`../client/`) contient l'ancien portage Python dont ce projet est la refonte. On peut le lire pour retrouver une règle ou une idée (combat, officiers, IA), mais on ne le modifie pas, et on n'en reprend aucun contenu propre au jeu d'origine : noms, personnages, campagne, musiques.

## Git

- Claude crée les commits et les branches lui-même, quand une étape cohérente est terminée et vérifiée.
- **Claude ne pousse jamais.** Le push reste à l'utilisateur, en toutes circonstances.
- `dev/` est ignoré par git : notes, todo et fichiers temporaires de l'utilisateur. On peut y lire, on n'y range rien sans le demander.

## Outillage

- Modules ES natifs, sans étape de compilation ni bundler.
- Le moins de dépendances possible. On écrit nous-mêmes ce dont on a besoin : un petit module JS de tests et de simulation, des scripts Python pour les vérifications (parité des traductions, etc.).
- Test en local avec `python -m http.server 8000`, puis l'utilisateur pousse.
- Publication prévue sur GitHub Pages depuis `main`, sans Action. Le jour où Pages est activé, ajouter un fichier `.nojekyll` vide à la racine.

## Règles qui évitent les pièges de Pages

- Chemins toujours relatifs (`src/main.js`, jamais `/src/main.js`) : le site vit sous `/modern-wars/`.
- Noms de fichiers en minuscules. Windows ignore la casse, Pages non : une erreur de casse marche en local et casse en ligne.

## Architecture

- `src/toolkit/` : menus, sortie lecteur d'écran, musique, sons d'interface. Il vient de l'autre projet de l'utilisateur et se copie tel quel : on ne le modifie pas ici.
- Le moteur (`src/core/`) ne contient ni DOM ni son. Il reçoit des commandes et renvoie des événements structurés, et l'interface décide quoi annoncer et quoi jouer.
- Une seule source de vérité pour l'état de la partie, sérialisable en JSON.
- Les autres dossiers (`data/`, `ai/`, `ui/`, `i18n/`, `storage/`) se créent quand on en a besoin. Le README décrit leur rôle.

## Lecteur d'écran et sons

- L'utilisateur maîtrise le lecteur d'écran bien mieux que Claude. Sur ce sujet, Claude propose et l'utilisateur décide.
- Les sons et leurs licences sont gérés par l'utilisateur. Aucun asset propriétaire dans le dépôt.
