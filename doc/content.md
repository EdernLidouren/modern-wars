# Le contenu du jeu

Les entités du jeu (factions, classes, locomotions, terrains, zones, armes, unités) sont des
DONNÉES, jamais du code : on ajoute une unité ou on change un coût de mouvement sans
toucher aux règles. Les règles qui s'en servent : `doc/rules.md`.

## Où il vit, comment il est chargé

```
data/content/
  factions.json      # une table par fichier : { id: entrée }
  classes.json
  locomotions.json
  terrains.json
  zones.json
  weapons.json
  units.json
  index.js           # charge les tables (fetch), les fait valider, exporte CONTENT
core/content.js      # validateContent : la validation et le registre
```

- Du JSON pur, comme les textes (`doc/i18n.md`) : aucune logique possible, lisible par
  n'importe quel outil.
- `data/content/index.js` est le point d'accès unique. Le registre est passé au core en
  paramètre par `main.js`, le point de composition, dès que la partie s'en sert ; le
  core ne l'importe jamais, ce qui lui permet de se vérifier sur de petits contenus
  construits à la main.
- **Échec au chargement** : `core/content.js`/`validateContent` lève une erreur à la
  première faute, qui nomme la table, l'entrée et le champ (« Contenu : units.scout :
  champ(s) inconnu(s) "movment". »). Le jeu ne démarre pas sur un contenu faux.
- Le registre rendu est gelé en profondeur : aucune règle ne peut le modifier.

## Identifiants

Minuscules ASCII, chiffres et soulignés, une lettre en tête : `light_tank`. Un
identifiant sert de valeur dans les sauvegardes et de morceau de clé de texte : le
renommer casse les deux.

## Les tables

Seuls existent les champs dont une règle a déjà besoin. Chaque étape du jeu ajoute les
siens, avec leur validation et une ligne ici. Tout champ inconnu est refusé, pour
qu'une faute de frappe ne passe jamais en silence. Un champ facultatif absent reçoit sa
valeur par défaut à la validation : le registre a toujours tous ses champs.

| Table | Champ | Valeur |
|---|---|---|
| `factions` | aucun | la palette des factions possibles, une couleur par entrée (`red`, `blue`...), dans l'ordre des couleurs par défaut d'une partie : la faction 1 prend la première, la faction 2 la deuxième (rouge, bleu, jaune, vert, la convention du genre, puis blanc, noir, violet, orange, turquoise, gris). L'entrée est vide : elle n'existe que pour son identifiant et ses textes (`faction.<id>.name`, `.member` et `.color`, la couleur seule). |
| `teams` | aucun | facultative : la palette des noms d'équipe (`gold`, `silver`, `bronze`, `iron`), que la configuration d'une partie propose. Même forme que les factions ; texte `team.<id>.name`. |
| `classes` | `zone` | les classes (`infantry`, `tank`, `light_structure`...), qui décident des dégâts reçus de chaque arme. `zone` (facultatif, faux par défaut) : vrai pour une classe de ZONE, faux pour une classe d'unité. Une unité est d'une classe d'unité, une zone d'une classe de zone ; une arme a une seule table de dégâts pour les deux. `all` est réservé (voir les bonus). |
| `locomotions` | `layer` | `surface` ou `air` : la couche (traversée, embuscade) |
| `locomotions` | `family` | `land`, `air` ou `sea` : la famille, terrestre, aérienne ou navale, ce que le joueur entend d'une unité (les sous-catégories du scanner, `doc/interface.md`/"Le scanner"). Sans effet sur les règles : un navire et un tank sont tous deux en surface. |
| `terrains` | `moveCosts` | `{ <locomotion>: coût }`, coût entier d'au moins 1 ; une locomotion absente ne peut ni traverser ni occuper le terrain |
| `terrains` | `cover` | la couverture, un pourcentage entier de 0 à 100 : réduit les dégâts subis par une unité de surface, jamais aérienne |
| `terrains` | `conceals` | facultatif, faux par défaut : vrai si une unité de surface peut s'y dissimuler (`doc/rules.md`/"Visibilité") |
| `terrains` | `landing` | facultatif, faux par défaut : vrai si un transport naval peut y embarquer et débarquer des unités (`doc/rules.md`/"Transport d'unités") |
| `terrains` | `visionBonus` | facultatif, aucun par défaut : `{ <classe d'unité>: bonus }`, les cases de vision en plus d'une unité de cette classe posée dessus, entier d'au moins 1 (`{ "infantry": 2 }` pour la montagne, `doc/rules.md`/"Visibilité") |
| `zones` | `class`, `moveCosts`, `cover`, `conceals`, `landing`, `visionBonus`, `production`, `headquarters`, `fallback`, `recruits`, `prices`, `vision`, `repairCost`, `repairs`, `resupplies`, `defenseBonus` | les types de zone (ville, base...), aux mêmes champs que les terrains : une zone REMPLACE le terrain de sa case pour les coûts de mouvement, la couverture et la furtivité. `production` (facultatif, 0 par défaut) : un entier à partir de 0, versé aux fonds de la faction qui la contrôle à chaque début de tour. `headquarters` (facultatif, faux par défaut) : un quartier général, dont la capture élimine sa faction ; il nomme alors dans `fallback` le type de zone qu'il devient, pris ou à la défaite de sa faction, un type qui n'est pas lui-même un quartier général (`"fallback": "city"`). Toute autre zone n'a pas de `fallback`. `recruits` (facultatif, aucun par défaut) : les types d'unité que la zone recrute, une fois chacun, qui ont un coût et une locomotion qui peut se tenir sur la zone, où ils apparaissent. `vision` (facultatif, 1 par défaut) : son champ de vision en cases, entier à partir de 0. `repairCost` (facultatif, 0 par défaut) : ce que coûte chaque tranche de sa propre réparation. `repairs`, `resupplies` (facultatifs, aucune par défaut) : les classes d'unité qu'elle répare, et celles qu'elle réapprovisionne, en début de tour (`doc/rules.md`/"Réparation et réapprovisionnement"), sans doublon. `class` : sa classe, une classe de zone (`light_structure`, `fortified_structure`), qui décide des dégâts qu'elle reçoit d'une attaque (`doc/rules.md`/"Les zones"). `defenseBonus` (facultatif, aucun par défaut) : ses **fortifications**, des bonus de défense au format des bonus d'unité, contre la classe de l'unité qui l'attaque (`{ "all": 20 }` pour le quartier général) ; une zone ciblée n'a pas de couverture. `factionAttackBonus`, `factionDefenseBonus` (facultatifs, aucun par défaut) : des bonus au même format, donnés à TOUTES les unités de la faction qui contrôle la zone, additionnés zone par zone (`{ "all": 5 }` pour la tour de communication). `prices` (facultatif, aucun par défaut) : `{ <type>: prix }`, le prix que la zone fait payer au lieu du coût de l'unité, entier d'au moins 0, pour un type qu'elle recrute ; une unité sans coût propre ne se recrute que là où une zone lui donne un prix. |
| `units` | `class` | une classe d'unité de la table `classes` |
| `units` | `locomotion` | une locomotion de la table `locomotions` |
| `weapons` | `minRange`, `maxRange`, `afterMove`, `damage` | les armes, partagées entre les unités qui les portent (voir ci-dessous) |
| `units` | `movement` | points de mouvement par tour, entier d'au moins 1 |
| `units` | `vision` | facultatif, 1 par défaut : son champ de vision en cases, entier d'au moins 1 |
| `units` | `capture` | facultatif, `false` par défaut : l'unité capture les zones, et peut donc traverser une zone ennemie et s'y arrêter (`doc/rules.md`/"Empilement et traversée") |
| `units` | `flare` | facultatif, `null` par défaut : l'unité tire des fusées éclairantes (`doc/rules.md`/"Fusées éclairantes"), `{ range, radius }` : sur une case à `range` pas ou moins (entier d'au moins 1), qui éclaire à `radius` pas ou moins (entier d'au moins 0), pour une munition, que sa réserve doit pouvoir payer (`{ "range": 6, "radius": 2 }`) |
| `units` | `materials` | facultatif, 0 par défaut : la réserve de matériaux, entier à partir de 0, pleine à la création, jamais regagnée (`doc/rules.md`/"Matériaux et déploiement") |
| `units` | `deploys` | facultatif, aucun par défaut : les types d'unité qu'elle déploie sur une case adjacente, sans doublon, chacun avec un coût ; chaque déploiement coûte un matériau, que sa réserve doit pouvoir payer (`["seaplane"]` pour le porte-avions) |
| `units` | `threats` | facultatif, aucune par défaut : `{ serious, critical }`, les types d'unité qui la menacent, écrits à la main : une menace sérieuse (un risque avéré) ou critique. Des types connus, sans doublon, chacun à un seul niveau. Un jugement de joueur, plus juste qu'un calcul tiré des dégâts : l'IA s'en sert pour peser les forces, choisir ses groupes et, plus tard, ses recrues (`doc/ai.md`) ; les fiches les disent. Traduites des listes de l'ancien portage (`yellowThreats`, `redThreats`), sans les trains ni le chasseur de blindé. |
| `units` | `dives` | facultatif, `false` par défaut : l'unité plonge, furtive d'elle-même, brouillard ou non, sauf à côté d'une unité ou d'une zone ennemie (`doc/rules.md`/"Visibilité") |
| `units` | `resupplies` | facultatif, aucune par défaut : les classes d'unité qu'elle réapprovisionne, en début de tour, adjacentes de sa faction et alliées, et à son bord, sans doublon |
| `units` | `transport` | facultatif, `null` par défaut : l'unité en transporte d'autres (`doc/rules.md`/"Transport d'unités"), `{ capacity, locomotions, naval?, launch?, repairs? }` : au plus `capacity` (entier d'au moins 1), dont la locomotion est dans `locomotions` (au moins une, sans doublon) ; `naval` (faux par défaut) : n'embarque et ne débarque que sur un sol `landing` ; `launch` (faux par défaut) : fait décoller ses unités au lieu de les débarquer (le porte-avions, `doc/rules.md`/"Transport d'unités") ; `repairs` (faux par défaut) : répare ses unités à bord en début de tour, comme une zone (le porte-avions, le remorqueur, `doc/rules.md`/"Réparation et réapprovisionnement") (`{ "capacity": 2, "locomotions": ["infantry", "tank"], "naval": true }`) |
| `units` | `ammo` | facultatif, 0 par défaut : la réserve de munitions, une seule jauge pour toutes les armes ; au moins 1 pour une unité qui a une arme principale |
| `units` | `cost` | facultatif, `null` par défaut : le coût de recrutement en fonds de guerre, entier d'au moins 0. Sans coût, seule une zone qui lui donne un prix (`prices`) peut recruter l'unité. |
| `units` | `weapons` | facultatif, aucune par défaut : `{ primary?, secondary? }`, l'identifiant d'une arme de la table `weapons` à chaque emplacement (`{ "primary": "light_cannon", "secondary": "light_machine_gun" }`) |
| `units` | `attackBonus`, `defenseBonus` | facultatifs, aucun par défaut : les bonus de **formation** (`doc/rules.md`/"Les unités"), `{ all?: n, <classe>?: n }`, des pourcentages entiers, négatifs pour un malus. `all` vaut contre toute classe ; une classe, contre elle seule : la classe de la cible pour l'attaque, celle de l'attaquant pour la défense. Un bonus d'attaque peut viser une classe de zone (un engin de siège) ; un bonus de défense, une classe d'unité seulement, puisque seule une unité attaque. |

Une arme, dans la table `weapons` :

| Champ | Valeur |
|---|---|
| `minRange`, `maxRange` | la portée en cases, `1 <= minRange <= maxRange` |
| `afterMove` | `true` si l'arme tire après un déplacement de l'unité |
| `damage` | `{ <classe>: dégâts de base }`, entiers d'au moins 0, contre des classes d'unité comme de zone ; une classe absente ou à 0 ne peut pas être visée (les armes légères n'ont rien contre les zones : l'infanterie capture, mais ne rase pas) |

Une arme ne dit pas ce qu'elle coûte en munitions : c'est l'emplacement où une unité la
porte qui le décide (`core/content.js`/`SLOT_AMMO_COSTS`, `doc/rules.md`/"Les unités") :
1 pour la principale, 0 pour la secondaire. La même arme peut ainsi être principale
sur une unité et secondaire sur une autre. Une arme se nomme par `weapon.<id>.name`.
Dans le registre validé, chaque emplacement d'une unité porte l'arme résolue,
recopiée de la table, avec son `id` et son `ammoCost`.

Exemple réel (`data/content/terrains.json`) : la forêt coûte 1 à l'infanterie et à
l'hélicoptère, 2 au tank, et ne figure pas dans les coûts du navire, qui ne peut donc
pas y entrer.

```json
"forest": { "moveCosts": { "helicopter": 1, "infantry": 1, "tank": 2 }, "cover": 30, "conceals": true }
```

Les règles qui se servent des armes et des bonus : `doc/rules.md`/"Combat".

## Noms traduits

Le contenu ne porte que des identifiants. Les noms vivent dans les textes, avec **un
fichier de textes par table de contenu, sous le même nom** : la table
`data/content/units.json` a ses textes dans `data/i18n/<langue>/units.json`. Ainsi aucun
fichier de textes ne grossit avec tout le contenu à la fois, et l'on sait toujours où
chercher. Une table nouvelle (zones...) amène son fichier de textes dans chaque
langue, et son nom dans `DOMAINS` (`data/i18n/index.js`).

Chaque entrée a son nom sous `<préfixe>.<id>.name`, le préfixe étant le nom de la
table au singulier : `faction.`, `class.`, `locomotion.`, `terrain.`, `zone.`, `weapon.`, `unit.`. Ses autres textes
viennent sous le même `<préfixe>.<id>.` : les terrains et les zones ont leur
`.description`, en phrases, la première ligne de leur fiche (`doc/interface.md`/"Les
fiches") ; les unités aussi. Le domaine `content` signale toute description manquante. Un nom s'écrit en minuscules
(`doc/i18n.md`/"Casse : noms en minuscules, phrases normales") ; ses formes (`def`,
genre...) s'ajoutent quand un gabarit en a besoin. Les noms d'unités ont leur
`plural` dans chaque langue, pour compter les unités d'un groupe (« 2 tanks légers ») :
une unité nouvelle l'amène avec son nom. Le domaine `content` des vérifications signale
tout nom manquant dans une langue.

### Nommer par la couleur de faction

Une faction se nomme par sa couleur, et tout ce qui lui appartient aussi : « faction
verte », « infanterie verte », « tank léger vert », plus tard « port vert ». À
l'oreille, une couleur se distingue mieux qu'un numéro ou qu'un nom propre.

- `faction.<id>.name` : le nom de la faction (« faction verte », “green faction”).
- `faction.<id>.member` : le gabarit qui colore un nom, reçu en paramètre `noun` par
  `nameRef` (« {noun} verte », “green {noun}”). En français, la couleur s'accorde au
  genre du nom : `{noun} {noun:gender, select, f {verte} other {vert}}`.

```js
t("faction.green.member", { noun: nameRef("unit.light_tank.name") })
// fr -> "tank léger vert"   en -> "green light tank"
```

Une zone neutre se nomme par `zone.neutral` (« {noun} neutre », “neutral {noun}”) :
« port neutre ».

Le genre doit donc être déclaré pour chaque nom d'unité et de zone dans les langues
qui en ont : `"unit.infantry.name": { "base": "infanterie", "gender": "f" }`. Un genre
oublié ne se remarque pas au rendu (le masculin sert de repli) : le domaine `content`
le signale.

## Ajouter une entrée

1. Son entrée dans la table, sous un identifiant neuf.
2. Son nom dans chaque langue, dans le fichier de textes de sa table
   (`python tools/i18n_set.py`, `doc/i18n.md`).
3. `node tools/verify.js` : la validation et les noms sont vérifiés par le domaine
   `content` (`core/checks/content.check.js`).

## Le contenu définitif

Sa source : les fiches de l'ancien portage, revues par l'utilisateur (protection × 10
pour la couverture, coûts de recrutement ÷ 10, sans carburant ni trains). Toutes les
valeurs restent à éprouver en jeu.

- **Terrains et zones : définitifs.** 17 terrains : plaine, forêt, route, montagne,
  falaise, rivière, pont de rivière, marécage, lande, terre brûlée, ruines, plage, mer,
  pont de mer, houle, récif, brume. Forêt, ruines, marécage, récif et brume
  dissimulent. Neuf zones : ville, base, port, aéroport, quartier général (où les
  navires peuvent aussi aller, et qui répare toutes les classes), tour de communication
  (+5 % en attaque et en défense à toute sa faction, sans réparation), radar (vision 5),
  aéroport et port temporaires (des villes pour l'air et pour la mer : sans production
  ni recrutement, ils réparent et réapprovisionnent les avions et hélicoptères, les
  navires et sous-marins).
- **Locomotions** : infanterie, véhicule (à roues, gêné hors des routes), tank (à
  chenilles), hélicoptère et avion (aériens, partout), navire, sous-marin, amphibie.
  L'amphibie va à terre comme l'infanterie, et sur l'eau comme un sous-marin, la houle
  exceptée.
- **Armes : définitives**, 26 armes, celles que portent les unités hors trains.
  Portée minimale à 1 au moins ; une arme qui tire de loin ne tire pas après un
  déplacement (`afterMove` faux), ni le canon antichar et le canon naval léger, qui
  portent de 1 à 3 cases : ils ripostent au contact (`doc/rules.md`/"Combat"). Les
  dégâts contre les zones sont nouveaux, l'ancien jeu n'attaquait pas les zones :
  bombes, canons navals, roquettes et obus en tête, les canons de char ensuite, rien
  pour les armes légères ni les armes antiaériennes ou antinavires.
- **Unités** : 29 unités.
  - Base : infanterie, grenadier, motard, éclaireur, génie, artillerie, tank
    antiaérien, tank léger, antichar, tank lourd, lance-missiles, lance-roquettes,
    machine de guerre.
  - Aéroport : hélicoptères de transport et d'attaque, intercepteur, chasseur,
    bombardier.
  - Port : corvette, chaland, patrouilleur, remorqueur, commando, croiseur, destroyer,
    sous-marin, cuirassé, porte-avions.
  - L'hydravion n'est recruté par aucune zone : le porte-avions le déploie, contre un de
    ses 4 matériaux.
  - Capturent : infanterie, grenadier, motard, commando. Transportent : génie,
    hélicoptère de transport et corvette (une infanterie ou un commando), chaland (deux
    unités terrestres), croiseur (un hélicoptère), porte-avions (deux avions ou
    hélicoptères), remorqueur (un navire ou un sous-marin). Réapprovisionnent : génie
    (toutes les classes), croiseur (les hélicoptères), porte-avions (les avions et
    hélicoptères), remorqueur (les navires et sous-marins).
  - En place depuis : la plongée du sous-marin, les fusées de l'éclaireur, le
    déploiement, la réparation et le décollage du porte-avions, la réparation du
    remorqueur, la vision de l'infanterie en montagne.
