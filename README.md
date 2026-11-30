# Modern Wars

Nom de code provisoire. Jeu de tactique au tour par tour, purement audio, pensé pour les lecteurs d'écran, jouable dans le navigateur.

## Lancer en local

Les modules JavaScript ne se chargent pas en ouvrant `index.html` directement : il faut un petit serveur local. Depuis ce dossier :

```
python -m http.server 8000
```

Puis ouvrir http://localhost:8000.

## Organisation prévue

Les dossiers sont créés au fur et à mesure des besoins.

```
src/
  toolkit/   menus, lecteur d'écran, audio (copié depuis l'autre projet)
  core/      état de la partie, règles, commandes → événements (aucun DOM, aucun son)
  data/      unités, terrains, armes, commandants, cartes
  ai/        déplacements, carte des menaces, scores, coordination
  ui/        vues du jeu, branchées sur le toolkit
  i18n/      textes
  storage/   sauvegardes versionnées, import/export de cartes
tests/
```

## Principes

- Sobriété : le moins de dépendances et d'outillage possible.
- Le moteur (`core/`) ne parle pas : il renvoie des événements, et l'interface décide quoi annoncer et quoi jouer.
- Aucun asset propriétaire dans ce dépôt.
