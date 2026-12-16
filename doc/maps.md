# Les cartes et l'état de partie

Une carte décrit le début d'une partie ; l'état de partie la suit coup après coup. Les
deux sont des données pures et sérialisables. Les règles qui s'en servent :
`doc/rules.md` ; le contenu qu'elles citent (terrains, unités) : `doc/content.md`.

Les cartes ne sont pas faites pour être éditées à la main : un éditeur de cartes en jeu
les écrira un jour. Leur format sert d'abord le code.

## Le format des cartes

```
data/maps/
  index.js        # charge les cartes (fetch), les valide, exporte MAPS et CLASSIC_MAP_IDS
  classic/        # les cartes du mode classique
    index.json        # leurs identifiants, dans l'ordre de la liste du jeu
    flatland.json     # une carte par fichier, son identifiant est le nom du fichier
    passes.json
    archipelago.json
    crossroads.json
    royal_peak.json   # pic royal, importée de l'ancien portage
    cross_marina.json # cross marina, importée de l'ancien portage
    globalization.json  # mondialisation, importée de l'ancien portage
    test.json         # la carte de test
    showcase.json     # la carte vitrine : tout le contenu du jeu, pour chaque faction
    regions.json      # la carte d'analyse : une île, une vallée, des mers séparées
```

Les sept premières sont les vraies cartes du mode classique, chacune symétrique,
pour qu'aucune faction n'ait l'avantage du terrain, et chacune avec son problème à
résoudre, de la plus simple à la plus exigeante. Elles servent aussi à éprouver l'IA
(`doc/ai.md`) :

| Carte | Taille | Factions | Ce qu'elle pose |
|---|---|---|---|
| plaine rase (`flatland`) | 14 × 10 | 2 | presque vide et plate : avancer, attaquer, capturer, sans rien d'autre |
| deux cols (`passes`) | 24 × 14 | 2 | une crête franchie par deux routes, des falaises que même l'infanterie évite, et devant chaque base une rivière que les véhicules ne passent que par un pont : deux goulots |
| archipel (`archipelago`) | 22 × 16 | 2 | une île par faction, trois îles à prendre : rien ne se gagne sans transport |
| carrefour (`crossroads`) | 24 × 24 | 4 | une route en anneau autour d'un lac, plusieurs fronts à la fois |
| pic royal (`royal_peak`) | 15 × 15 | 4 | importée de l'ancien portage, symétrique par quart de tour : aucune unité au départ, une base par faction, quatre aéroports et cinq tours de communication à prendre, l'une au centre, sans mer |
| cross marina (`cross_marina`) | 25 × 25 | 8 | importée de l'ancien portage, presque symétrique par quart de tour, en quatre équipes de deux : aucune unité au départ, un QG et une base par faction ; à prendre, 76 villes, une base, huit aéroports, huit ports, des aéroports et des ports temporaires, une zone centrale très disputée. Pour plus tard : l'IA ne joue pas encore en équipe (`doc/ai.md`), et le duel donne à chaque équipe un membre de chaque IA |
| mondialisation (`globalization`) | 19 × 19 | 4 | importée de l'ancien portage, symétrique par quart de tour, sans équipes : aucune unité au départ, une base, un aéroport et cinq villes par faction, et pas de QG (une faction ne perd que par épuisement) ; un tiers de mer, des ponts de mer qui relient tout à pied, et à prendre quatre bases, quatre aéroports, quatre ports et douze villes : terrestre, aérien et naval à la fois |

La carte vitrine (`showcase`, 25 × 14, 2 factions en miroir, sans brouillard) sert à tout
essayer, les sons d'abord : chaque type d'unité et de zone pour chaque faction, chaque
terrain dans chaque moitié, et chaque zone neutre (sauf le quartier général) dans la
colonne du milieu. Un type ajouté au contenu du jeu s'ajoute aussi à elle : une
vérification le réclame (`core/checks/setup.check.js`). Du nord au sud, les zones
fortifiées, les terrains, l'infanterie et les véhicules, les blindés et les appareils
aériens, une rivière et son pont, la côte et ses ports, la flotte, les terrains de mer.
Les unités et les zones y sont séparées d'une case, pour que chaque son s'entende seul.

Les cartes de l'ancien portage s'importent par `tools/import-awcm.js` (`doc/tools.md`) ;
pic royal est la première, une référence pour juger l'IA : l'utilisateur sait ce
qu'une partie moyenne y donne. Mondialisation la complète, plus grande, avec la mer.

Une carte s'écrit en entier, pas à la main dans l'éditeur ; un générateur peut la
dessiner en caractères puis la compléter par symétrie, et `tools/analyze-map.js` en
vérifie la forme (régions, îles, passages).

Un dossier par mode : pour l'instant, le mode classique. Les cartes de scénario auront
le leur, avec des champs en plus (objectifs, conditions de victoire, couleurs imposées) ;
le format ci-dessous est leur socle commun. Le nom d'une carte est un texte
(`data/i18n/<langue>/maps.json`, `map.classic.<id>.name`), en minuscules comme tout nom.

Une carte est un objet à trois champs obligatoires, et deux facultatifs :

| Champ | Valeur |
|---|---|
| `terrain` | les lignes de la grille, du nord au sud ; chaque ligne, d'ouest en est, un identifiant de terrain par case. Toutes les lignes ont la même longueur. |
| `factions` | les factions, dans l'ordre de jeu, de 2 à 8 (`core/setup.js`/`MAX_FACTIONS`) : un objet par faction, vide le plus souvent (`[{}, {}]`). Ses champs, facultatifs, sont des valeurs PAR DÉFAUT de la configuration : `team`, l'équipe que la carte propose, un nom de la palette des équipes (`gold`, `silver`..., `doc/content.md`), sans elle la faction fait équipe seule ; `color`, une couleur de la palette des factions que la carte impose (une carte de scénario), jamais la même pour deux factions. |
| `units` | les unités de départ : `{ type, faction, x, y, cargo? }`, `faction` le NUMÉRO de sa faction (1 pour la première), `x` la colonne (0 à l'ouest), `y` la ligne (0 au nord) ; `cargo` (facultatif, vide par défaut) : les unités à bord d'un transport, `[{ type }]`, de sa faction |
| `fog` | facultatif, `false` par défaut : le brouillard de guerre que la carte propose (`doc/rules.md`/"Visibilité") |
| `zones` | facultatif : les zones, `{ type, x, y }` pour une zone neutre, `{ type, x, y, faction }` pour une zone contrôlée, `faction` le numéro de sa faction. Une zone au plus par case ; un quartier général n'est jamais neutre ; une unité qui ne capture pas ne commence jamais sur une zone ennemie. |

La taille du plateau se déduit de la grille : elle n'est écrite nulle part ailleurs. Le
fichier ne nomme pas ses factions par leur couleur : elle se choisit à la configuration.

Extrait réel (`data/maps/classic/test.json`) :

```json
"fog": true,
"factions": [{}, {}],
"units": [
  { "type": "infantry", "faction": 1, "x": 0, "y": 0 },
```

**Échec au chargement** : `data/maps/index.js` crée une partie à blanc avec chaque carte
et sa configuration par défaut (`core/setup.js`/`gameFromMap`). Une carte fausse lève
une erreur qui nomme la carte et la faute (« Carte : unité 2 : le terrain « field » est
impraticable pour la locomotion « hull ». (data/maps/classic/test.json) »), et le jeu
ne démarre pas.

Ajouter une carte classique : son fichier dans `data/maps/classic/`, son identifiant
dans `data/maps/classic/index.json`, son nom dans `data/i18n/fr/maps.json` et
`data/i18n/en/maps.json`, puis `node tools/verify.js`.

## La configuration

Ce qui se choisit avant de jouer une carte (`core/setup.js`) :
`{ factions: [{ color, controller, team, temper }], fog, baseIncome, seed }`, une entrée
par faction de la carte, dans l'ordre.

- **Par défaut** (`defaultSetup`) : la couleur imposée par la carte, sinon la suivante
  de la palette, dans son ordre (rouge, bleu, jaune, vert, blanc, noir, violet, orange,
  turquoise, gris : la convention du genre pour les quatre premières), sans reprendre
  une couleur imposée ; un joueur au clavier (`human`) ; l'équipe proposée par la carte,
  sinon `null` (seule) ; le tempérament aléatoire ; le brouillard de la carte ; le
  revenu de base des règles (`config/rules.js`/`baseIncome`, 100) ; la graine 0.
- **Le revenu de base** : un entier dans l'intervalle des règles (`baseIncomeRange`, de
  0 à 500) ; hors de lui, c'est une configuration mal formée.
- **Les pilotes** : `human`, au clavier, ou `computer`, l'ordinateur, que l'IA joue
  (`doc/ai.md`).
- **Le tempérament** (`SETUP_TEMPERS`) : `random`, ou un profil de `config/tempers.js`
  (`balanced`, `conqueror`, `predator`, `strategist`, `bastion`), le style que l'IA
  joue pour cette faction (`doc/ai.md`/"Le tempérament"). Facultatif : absent, le
  profil de repli, `balanced`.
- **La graine** (`seed`) : un entier, facultatif (0). Les tirages du lancement en
  dépendent : `drawTempers` tire un profil pour chaque faction `random`, dans l'ordre
  des factions, par `lib/rng.js`. Même graine, mêmes tempéraments. Le core n'a aucun
  aléa : c'est la vue qui donne une graine neuve à chaque partie.
- **Les refus** (`setupProblem`) : `no_human`, aucune faction au clavier ; `one_team`,
  toutes dans la même équipe.
- **La partie** (`gameFromMap`) : la carte « résolue », ses factions nommées par leur
  couleur, puis `core/game.js`/`createGame`, puis les pilotes choisis et les
  tempéraments tirés. Une
  configuration mal formée (une couleur en double, une couleur imposée changée, une
  valeur inconnue) lève une erreur : c'est une faute de programme, pas un refus.

L'état de partie nomme ses factions par leur couleur : la configuration ne change rien
à sa forme.

## L'état de partie

`core/game.js`/`createGame` fait d'une carte résolue (ses factions nommées par leur
couleur, `{ id, team? }`) une partie neuve ; `core/setup.js`/`gameFromMap` l'appelle
depuis le fichier d'une carte et sa configuration. L'état EST la
sauvegarde (`doc/save.md`) : rien n'est caché ailleurs.

| Champ | Valeur |
|---|---|
| `terrain` | la grille de la carte, recopiée : une partie ne dépend jamais du fichier de sa carte, qui peut changer ou disparaître |
| `fog` | le brouillard de guerre, `true` ou `false`, recopié de la carte |
| `baseIncome` | le revenu de base de chaque faction à chaque début de tour, entier d'au moins 0, choisi à la configuration (`doc/rules.md`/"Déroulement d'un tour") |
| `flares` | les fusées éclairantes allumées, `{ faction, x, y, radius }`, dans l'ordre où elles ont été tirées : la faction qui l'a tirée, jamais une faction qui a perdu, la case visée, sur le plateau, et le rayon éclairé, recopié des données au tir. Aucune à la création ; une fusée s'éteint au début du tour suivant de sa faction (`doc/rules.md`/"Fusées éclairantes"). |
| `factions` | `{ id, team, controller, temper, defeated, funds }` dans l'ordre de jeu, l'équipe toujours écrite ; `controller` dit qui pilote la faction : `human` (au clavier) ou `computer` (l'ordinateur). Une carte ne le dit pas : c'est un choix de la configuration. `temper` : son tempérament, un profil de `config/tempers.js`, celui que l'IA joue si elle la pilote ; tiré au lancement si la configuration le voulait aléatoire, et jamais dit au joueur (`balanced` pour une partie créée sans configuration). `defeated` : la faction a perdu (`doc/rules.md`/"Victoire et défaite"), elle ne joue plus, jusqu'à la fin de la partie. `funds` : ses fonds de guerre, un entier à partir de 0 (`doc/rules.md`/"Déroulement d'un tour"). |
| `units` | `{ id, type, faction, number, x, y, status, passed, captured, integrity, ammo, materials, level, experience, hidden, spent, halted, cargo }`, les unités sur la carte, triées par `id` ; `cargo` : les unités à bord (`doc/rules.md`/"Transport d'unités"), triées par `id`, au plus la capacité du type, de la faction du transport et d'une locomotion qu'il accepte ; une unité à bord n'a que `{ id, type, faction, number, integrity, ammo, materials, level, experience }`, ni case, ni statut de tour, ni chargement à elle (rien ne s'imbrique) ; ses id et numéro comptent avec ceux de la carte : à la création, chaque transport est suivi de son chargement dans l'ordre des ids ; `spent` : les points de mouvement dépensés pendant le tour de sa faction, de 0 à son mouvement, et `halted` : l'unité est là où une interruption l'a laissée, sans s'y être arrêtée (`doc/rules.md`/"Vocabulaire") ; tous deux remis à zéro au début du tour de sa faction ; `hidden` : l'unité est furtive (`doc/rules.md`/"Visibilité", `core/stealth.js`), faux à la création ; seule sa forme se vérifie, puisque des capacités pourront un jour rendre furtive hors des conditions naturelles ; `number` : son numéro dans les annonces, à partir de 1, unique parmi les unités de sa faction et de son type (`doc/rules.md`/"Les unités") ; `status` dit où en est l'unité dans le tour de sa faction : `ready` (peut se déplacer puis agir), `moved` (s'est déplacée, peut encore agir), `done` (a fini son tour). `passed` : son joueur lui a fait passer son tour (`doc/rules.md`/"Plateau, actions et déplacements"), toujours faux pour une unité au statut `done`. `captured` : l'unité a capturé pendant ce tour (`doc/rules.md`/"Capture"), vrai seulement pour une unité `done` de la faction qui joue ; la fin du tour de sa faction l'efface. Toutes les unités d'une faction redeviennent `ready`, sans marque, au début de son tour. `integrity` : de 1 à 100 (100 : indemne, l'état de toute unité neuve) ; à 0, l'unité est retirée de la partie, jamais gardée à 0. `ammo` : ses munitions, de 0 à la réserve de son type (`doc/content.md`), pleine à la création. `materials` : ses matériaux, de 0 à la réserve de son type, pleine à la création, jamais regagnés (`doc/rules.md`/"Matériaux et déploiement"). `level` : son niveau, de 0 au maximum (`doc/rules.md`/"Niveaux et expérience"), 0 à la création ; `experience` : ses points vers le niveau suivant, de 0 au niveau actuel (il en faut le niveau plus 1), toujours 0 au niveau maximum. |
| `zones` | `{ x, y, type, faction, integrity, capture, known }`, triées dans l'ordre de lecture (ligne par ligne du nord au sud, d'ouest en est) : une au plus par case. `faction` : celle qui la contrôle, ou `null` pour une zone neutre, jamais une faction qui a perdu. `integrity` : de 0 à 100, 100 à la création ; une zone rasée reste sur la carte, à 0. `capture` : la jauge de capture, 0 sans capture en cours, toujours sous le plus haut seuil (200) ; elle peut avoir atteint le seuil actuel (100 plus l'intégrité) quand une attaque a fait baisser l'intégrité depuis, et l'unité conclura à sa prochaine capture ; une capture en cours demande, sur la case, une unité qui capture, ennemie de la zone. Un quartier général appartient toujours à une faction : celui d'une faction vaincue est devenu son type de repli (`doc/content.md`). `known` : ce que chaque faction sait de son propriétaire, `{ <faction>: faction ou null }`, une entrée par faction de la partie : le dernier qu'elle a vu, toujours le vrai là où elle doit le savoir (`doc/rules.md`/"Visibilité", `core/visibility.js`). Une faction citée peut avoir perdu depuis. |
| `passedZones` | `{ x, y }`, les zones de recrutement de la faction qui joue qui ont passé leur tour (`core/turn.js`/`passZone`), dans l'ordre de lecture, une fois chacune : chacune une zone qui recrute, à la faction qui joue. Aucune à la création, et vide à chaque début de tour (`doc/rules.md`/"Recrutement"). |
| `notes` | le carnet de chaque faction, `{ <faction>: objet JSON }`, une entrée au plus par faction de la partie, aucune à la création. Ce qu'elle a choisi de noter pour plus tard, écrit par le geste `core/turn.js`/`writeNotes` (la faction qui joue, pour elle-même, sans rien raconter aux journaux). Le core n'en lit jamais l'intérieur, il vérifie seulement que c'est un objet JSON : l'IA y garde sa mémoire, dans un format qui n'appartient qu'à elle (`doc/ai.md`/"La mémoire"). |
| `nextUnitId` | le prochain id d'unité |
| `turn` | le tour global, à partir de 1 |
| `currentFaction` | l'id de la faction qui joue, jamais une faction qui a perdu |
| `journals` | le journal de chaque faction, `{ <faction>: [...] }`, une entrée par faction de la partie, vide pour une faction éliminée : les évènements qu'elle a vus depuis son tour précédent (`doc/rules.md`/"Visibilité"), dans l'ordre : `{ kind, ... }`, des en-têtes (`round`, `turn`) et ce que chaque geste a fait (déplacement, attaque, riposte, capture, zone prise, recrutement, montée de niveau, embarquement, débarquement, décollage, fusée éclairante, déploiement, élimination), puis, en début de tour, ses réparations et réapprovisionnements. Des données, jamais des phrases ; les unités et les zones y sont photographiées (`{ faction, type, number }`, `{ type, faction }`), et une faction citée peut avoir perdu depuis ; un évènement vu en partie garde ce qui en a été vu (un tireur non vu réduit à son type, un déplacement de la première à la dernière case vue). Les cases qu'il cite gardent leur sol (`grounds`, la zone d'alors ou null pour un terrain). La forme de chaque sorte, et ce qui s'efface d'un tour à l'autre : `core/history.js` ; ce que le joueur en entend : `doc/interface.md`/"L'historique". |

- **Un seul statut** plutôt que deux oui/non « a bougé », « a agi » : aucune combinaison
  absurde n'est écrivable.
- **Ids d'unité** : 1, 2, 3... dans l'ordre de la carte, puis `nextUnitId` pour chaque
  unité recrutée. Un id n'est jamais réutilisé, même après la disparition de son unité :
  il désigne toujours la même.
- **Une seule écriture** : unités triées, aucun champ facultatif. Deux états égaux se
  comparent tels quels.
- **Invariants vérifiés** : grille rectangulaire de terrains connus, au moins deux
  équipes, une unité au plus par case, une zone au plus par case, chaque unité sur un
  sol (zone ou terrain) praticable pour sa locomotion, jamais arrêtée sur une zone
  ennemie si elle ne capture pas, `nextUnitId` au-dessus de tous les ids.

**Relecture** : `core/game.js`/`validateGameState` refuse en bloc un état faux
(`{ success: false, reason: "invalid", detail }`, `detail` nommant la faute pour le
développeur), jamais de réparation silencieuse.

Seuls existent les champs dont une règle a déjà besoin. Chaque étape ajoute les siens
(intégrité, fonds, zones...), avec leur validation, une ligne ici, et, une fois le jeu
publié, une migration (`doc/save.md`/"Changer la forme de l'état").

Vérifications : le domaine `game` (`core/checks/game.check.js`).
