# Documentation de référence

Un document par domaine, consulté AU BESOIN quand on touche ce domaine. Le détail du
code vit dans les en-têtes de fichiers ; la doc y renvoie plutôt que de le recopier.

## Index

| Document | Domaine |
|---|---|
| [`rules.md`](rules.md) | Les règles du jeu de base : tour, victoire, déplacements, traversée, visibilité et furtivité, événements, unités, zones, réparation, capture, combat, transport, règles réglables, extensions prévues. La référence de ce que le core doit faire. |
| [`content.md`](content.md) | Le contenu du jeu (terrains, locomotions, unités) : fichiers de données, chargement, validation au chargement, champs de chaque table, noms traduits, ajout d'une entrée, contenu définitif. |
| [`maps.md`](maps.md) | Les cartes et l'état de partie : format d'une carte, validation au chargement, champs de l'état, ids d'unité, invariants, relecture. |
| [`getting-started.md`](getting-started.md) | Les recettes : lancer le jeu, partir du kit pour un projet, où mettre les règles du jeu, ajouter un menu, un écran, une table de touches, un texte, une préférence, un son, rajouter un mode debug. Par là qu'on commence. |
| [`map-analysis.md`](map-analysis.md) | L'analyse de la carte, commune au joueur et à l'IA : les outils de grille, les régions d'accès par locomotion ; plus tard les régions de terrain, les groupes d'unités, les passages. |
| [`ai.md`](ai.md) | L'IA : son répertoire `ai/`, sa frontière avec le reste du jeu, son déroulement, où elle en est. |
| [`interface.md`](interface.md) | L'écran de partie : explorer la carte, ce que dit une case, le menu d'actions d'une unité, viser une case, début et fin de tour, ce qui n'est pas sauvegardé. |
| [`accessibility.md`](accessibility.md) | Ce qu'il faut faire et ne pas faire pour un jeu joué au lecteur d'écran et au clavier : la page, les annonces, les sons d'interface, les menus, le clavier, le son, la limite connue de NVDA. |
| [`help.md`](help.md) | Raccourcis clavier : tables déclarées par `defineBindings`, aide des touches générée et contextuelle (F1, Maj+H), noms des touches. |
| [`i18n.md`](i18n.md) | Textes et langues : un fichier par domaine, parité fr/en, casse, typographie, langue de l'interface, grammaire des gabarits (pluriel, ordinaux, choix, formes de nom, listes). |
| [`save.md`](save.md) | Préférences et sauvegarde de la partie : contraintes, relecture d'une donnée suspecte, export et import, changement de forme de l'état (migrations). |
| [`audio.md`](audio.md) | Le son : quoi utiliser pour quoi dans `lib/audio.js`, spatialisation en stéréo et volume, vocabulaire des en-têtes du moteur. |
| [`tools.md`](tools.md) | Les outils de `tools/` : vérification générale, vérifications, textes, manifeste des sons, audit de la doc, exports sans usage, serveur de dev. |

## Où va une nouvelle info ?

Chaque fait vit à UN SEUL endroit, jamais recopié.

| Tu ajoutes ou modifies... | Ça va dans... |
|---|---|
| Une règle du jeu, une règle réglable, un point à valider en jeu | `doc/rules.md` ; les valeurs chiffrées : les données ou `config/` |
| Un champ de contenu (terrain, unité...), son format | `doc/content.md` ; les valeurs : `data/content/` |
| Un champ de carte ou de l'état de partie | `doc/maps.md` ; les cartes : `data/maps/` |
| Une analyse de la carte (régions, groupes, passages) | `doc/map-analysis.md` |
| Ce que fait l'IA, sa frontière avec le jeu | `doc/ai.md` ; ses réglages : `ai/` |
| Ce que dit ou fait l'écran de partie (un mode, une annonce, un menu d'actions) | `doc/interface.md` ; les textes : `data/i18n/` |
| Une règle d'accessibilité apprise (à faire, à éviter) | `doc/accessibility.md` |
| Une façon de faire courante, pas à pas | `doc/getting-started.md` |
| Un raccourci, une table de raccourcis, l'aide des touches | `doc/help.md` |
| Une famille de clés de texte, une convention de traduction | `doc/i18n.md` |
| Une préférence, le format de sauvegarde, une migration | `doc/save.md` |
| Un usage du moteur audio | `doc/audio.md` ; un mécanisme du moteur lui-même : l'en-tête du module de `lib/audio/` |
| Un outil de `tools/` | `doc/tools.md` et l'en-tête de l'outil |
| Une liste EXHAUSTIVE (actions d'une table, préférences, domaines de vérification) | NULLE PART en doc : elle vit dans le code, la doc y renvoie |

Un domaine du jeu qui n'entre dans aucune ligne : un nouveau fichier `doc/<domaine>.md`
sur le même modèle (référence descriptive, exemples réels, renvoi au code pour les
listes), ajouté à l'index ci-dessus.

La doc fait partie du travail : une tâche qui change un comportement, un format ou une
liste décrits ici met la doc à jour DANS LA MÊME tâche. `node tools/doc-audit.js` (donc
`node tools/verify.js`) vérifie que tout fichier, identifiant et section cités existe
encore.
