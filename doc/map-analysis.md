# L'analyse de la carte

Ce que le core reconnaît de la carte au-delà d'une case : sa géographie (régions
d'accès, îles, paysage, passages), les itinéraires, les groupes d'unités, les secteurs et
la vue d'ensemble. Ce qu'un joueur voyant saisit d'un coup d'œil,
et ce que l'IA doit savoir pour décider : les deux posent les mêmes questions, le core
y répond une fois pour les deux. La carte des menaces, de la même famille, est décrite
avec la vision tactique (`doc/interface.md`/"Les menaces").

Tout est calculé, jamais sauvegardé : une analyse se refait à partir de l'état, et
reste DÉTERMINISTE (mêmes cases, mêmes numéros, dans l'ordre de lecture).

## Les outils de grille

`core/grid.js` : le graphe d'une grille, sans rien savoir du jeu. Des cases repérées
par leur index (`y * width + x`), voisines quand elles se touchent par un côté, comme
pour un déplacement, et une fonction qui dit si l'on peut s'y tenir. Il porte les
algorithmes classiques dont l'analyse a besoin, écrits ici plutôt que pris dans une
bibliothèque, pour garder la maîtrise de l'ordre des résultats :

- `gridNeighbors` : les voisines d'une case ;
- `gridComponents` : les composantes connexes (de proche en proche, sans passer par
  une case interdite) ;
- `gridRegions` : les régions de cases voisines de même clé, coins compris ou non
  (`gridNeighborsWithCorners`).


## Les régions d'accès

`core/regions.js`. Une région d'accès, ce sont les cases qu'une **locomotion** rejoint
de proche en proche, chacune lui étant praticable (son coût de mouvement existe sur le
sol de la case, zone ou terrain). Une vallée fermée de montagnes est une région à elle
seule pour les chenilles, pas pour l'infanterie qui franchit les montagnes ; la mer
d'un port est une région pour les navires ; les airs n'en font souvent qu'une.

- **Par locomotion**, pas par famille : deux locomotions terrestres n'ont pas les
  mêmes régions dès qu'un sol praticable à l'une ne l'est pas à l'autre. Une
  locomotion amphibie, qui passe sur terre et sur mer, a simplement de plus grandes
  régions, sans cas particulier.
- **La géographie pure** : le terrain et les zones (leur type et leur place), jamais
  les unités ni les propriétaires. Elle ne change que si un quartier général tombe et
  devient un type de zone aux coûts différents (`fallback`, `doc/content.md`).
- Chaque région : ses cases, le rectangle qui la contient, ses zones (type et place).
- `regionsAt` regroupe les locomotions dont la région d'une case est exactement la
  même : sur une plaine ouverte, infanterie, chenilles et roues n'en font qu'une.

## Les îles

Une île, au sens du jeu, se juge pour une faction et une locomotion : une région qui
contient des zones, mais aucune des zones de la faction qui recrutent cette locomotion
(`core/regions.js`/`isIsland`, d'après `recruitRegions`). Ses unités de cette
locomotion n'y arrivent qu'en transport, et n'en repartent pas sans lui : la vallée de
la carte d'analyse est une île pour les tanks rouges, pas pour leur infanterie ; l'île
du détroit en est une pour les deux.

- Une région sans zone n'est jamais une île : il n'y a rien à y prendre (un lac, une
  baie).
- Une locomotion que la faction ne recrute nulle part : la question ne se pose pas
  (`null`), ni île ni terre ferme.
- Les zones de la faction telles qu'elles sont : elle sait toujours ce qui lui
  appartient. L'île change donc avec les captures : prendre le port d'une île en fait
  une terre ferme pour les navires, une base pour les unités terrestres.

C'est la conclusion dont l'IA aura besoin pour estimer ses besoins en transport.

Voir ce que le core reconnaît sur une carte : `node tools/analyze-map.js`
(`doc/tools.md`).

## Les régions de terrain

`core/regions.js`/`terrainRegions` : le paysage de la carte, les cases voisines du même
terrain (`core/grid.js`/`gridRegions`). Ses forêts, où se cacher ; ses chaînes de
montagnes, qui barrent ; ses mers ; son réseau de routes.

- **Par type de terrain exact.** Chaque terrain du contenu est déjà sa propre famille ;
  un champ de regroupement viendra le jour où deux terrains devront compter ensemble
  (colline et montagne).
- **Coins compris** : deux bois qui se touchent par un coin font une seule forêt (8
  voisines, `gridNeighborsWithCorners`), quand un déplacement n'en a que 4. Une route
  droite coupe encore une forêt en deux ; la tolérance aux trous viendra s'il le faut,
  sur de vraies cartes.
- **Le terrain sous les zones** : une ville bâtie en forêt reste dans la forêt. Jamais
  les unités : le paysage ne change jamais en partie.
- Chaque région : son terrain, ses cases, le rectangle qui la contient.

## Les itinéraires

`core/routes.js`/`turnsTo` : en combien de tours une unité de la carte rejoint une case,
ou ce qui l'en empêche. La question du joueur avant chaque plan, et celle de l'IA pour
planifier : savoir ce qui bloque lui dira quelles options lui restent (un transport
naval ou aérien pour une autre région, un détour pour des ennemis).

- **Deux savoirs.** En géographie seule, le terrain et les zones, ni les unités ni les
  propriétaires : valable partout, même dans le brouillard. Avec ce que sait la faction
  de l'unité (`known`), les obstacles des déplacements en plus
  (`core/movement.js`/`knownObstacles`, `doc/rules.md`/"Empilement et traversée") : les
  ennemis vus de sa couche barrent la route, ses unités et celles de ses alliés se
  traversent, une zone ennemie connue bloque une unité de surface ou ne se survole que
  sans s'y arrêter. Une photographie : les unités bougeront d'ici là.
- **Les tours.** 0 : l'unité y est ; 1 : avec ce qui lui reste ce tour-ci (son
  mouvement moins ce qu'une interruption lui a pris, rien si elle a fini, tout son
  mouvement pour une unité d'une autre faction) ; puis un tour de plus par mouvement
  complet. Le coût d'une case ne se coupe pas entre deux tours, et un tour finit sur une
  case où l'unité peut s'arrêter : ni sur une unité qu'on voit, ni sur une zone
  ennemie (avec le savoir de la faction).
- **Ce qui empêche**, la première raison qui vaut : le sol impraticable (`ground`), une
  autre région d'accès (`region`, un transport est nécessaire), puis avec le savoir de
  la faction une case occupée (`occupied`), une zone ennemie où elle ne peut pas
  s'arrêter (`zone`), des ennemis ou zones ennemies connus qui barrent tous les chemins
  (`blocked`). En géographie seule, `movement` : une case de passage coûte plus que
  tout son mouvement (rare).

- **Au plus près.** Inaccessible, l'itinéraire rend aussi les cases où l'unité peut
  finir son déplacement les plus proches de la cible (`nearest`), en cases (la mesure
  des portées) : toutes celles à la plus petite distance, de la plus vite atteinte à la
  plus lente, puis dans l'ordre de lecture. Sa propre case en fait partie, à 0 tour.
  La côte d'en face d'une île, où le transport viendra la chercher ; la case devant
  l'ennemi qui barre la route. Le premier pas vers le placement de l'IA, qui notera ces
  cases (couverture, menaces) au lieu de les prendre par la seule distance.
- **Le champ.** `turnsField` rend d'un coup les tours jusqu'à CHAQUE case, par la
  géographie seule, pour qui pose la question pour beaucoup de cases depuis un même
  départ (la course aux zones neutres) : la même recherche, menée jusqu'au bout.
- **Le chemin.** Accessible, l'itinéraire rend aussi un chemin qui arrive en ce nombre
  de tours (`path`, départ exclu, cible comprise) : un des plus rapides, pas le seul.
  La vue d'ensemble y lit les passages empruntés.

Le calcul : un Dijkstra sur les couples (case, tour), qui garde à chacun les points
dépensés dans le tour ; depuis chacun, entrer dans une voisine si les points suffisent,
ou finir le tour sur place si l'on peut s'y arrêter.

## Les groupes d'unités

`core/groups.js`/`unitGroups` : les forces telles qu'on les voit. Des unités d'une même
faction proches les unes des autres, de proche en proche : deux unités sont du même
groupe quand on passe de l'une à l'autre par des unités de cette faction distantes
chacune de 2 cases au plus (`config/analysis.js`/`groupLink`, une case vide au plus
entre elles). Où l'ennemi masse ses forces, où il est dispersé, quelle unité est
isolée, donc vulnérable.

- **Par faction**, pas par équipe : deux alliés côte à côte font deux groupes, chacun
  de sa couleur.
- **D'après ce que voit la faction qui regarde** : ni unité dans le brouillard, ni
  unité furtive cachée hors de son camp. Les unités à bord n'y sont pas.
- Chaque groupe : ses unités, son **centre** (la case de son unité la plus proche de
  la moyenne des positions, une vraie case où amener le curseur), le rectangle qui le
  contient. Une unité isolée est un groupe d'une seule.
- L'ordre ne dépend que des positions (l'ordre de lecture de la première unité de
  chaque groupe), jamais de l'ordre des calculs : il reste déterministe.

Des groupes **observés**, recalculés à chaque état : un constat. Les **formations**
qu'une IA décidera de constituer seront autre chose, des intentions gardées dans
l'état : un tank qui attend son hélicoptère et son artillerie forme déjà un groupe
d'attaque sans être encore à côté d'eux.

## Les passages

`core/passages.js`/`passages` : les goulots, les cases d'une région d'accès dont la
perte la couperait en deux côtés qui comptent. Un pont, un col, une langue de terre, un
couloir entre la mer et la montagne : faciles à tenir, impossibles à forcer de front.

- **Par locomotion**, comme les régions : un goulot pour les chenilles n'en est pas un
  pour l'hélicoptère.
- **Deux largeurs.** Une case qui coupe seule la région (un point d'articulation, au
  sens des graphes) ; deux cases proches, à 2 cases au plus l'une de l'autre, qui la
  coupent ensemble quand aucune ne la coupe seule.
- **Un passage**, ce sont les cases de passage qui se touchent, coins compris : une
  langue de terre de quatre cases est un seul passage. Ses deux **entrées** en font
  partie : la case de chaque bout, côté terre, coupe aussi la région, et c'est là qu'on
  le tient.
- **Les côtés qui comptent** : d'au moins 6 cases (`config/analysis.js`/
  `passageMinSide`). En dessous, ce n'est qu'un recoin, et la case devant chaque port
  serait un passage.
- Chaque passage : la région qu'il coupe, ses cases, sa largeur, et les côtés qu'il
  sépare une fois toutes ses cases retirées (leur taille, leurs zones), du plus grand
  au plus petit.
- `passagesAt` regroupe les locomotions dont le passage a les mêmes cases, le même
  goulot. Leurs côtés peuvent différer : l'infanterie, qui franchit les montagnes,
  relie souvent de plus grands côtés que les chenilles par la même langue de terre ;
  chacun garde les siens.
- La géographie pure : calculés une fois par carte, comme les régions d'accès. Sur une
  carte de quelques centaines de cases, quelques dizaines de millisecondes.

Pour l'IA, un passage ne sera pas un cas à part, mais une donnée de plus dans le score
d'une case : on le tient, on évite de s'y engouffrer sous le feu.

## Les secteurs

`core/sectors.js`/`sectorsOf`, réglages `config/analysis.js`/`sectors`. La carte
découpée en théâtres autour de ses bases, sans rien annoter dans les cartes. Communs au
joueur, qui y lit qui est où (« La vue d'ensemble »), et à l'IA, qui y prend une
posture par front (`doc/ai.md`/"Les secteurs") :

- **Les ancres** : les QG et les zones qui recrutent, quel qu'en soit le
  propriétaire. Deux ancres d'une même région d'accès, à `merge` pas au plus (3), de
  proche en proche, ancrent un même secteur : un QG et sa base.
- **Une île sans base** (une région d'accès, pour `locomotion`, l'infanterie, qui a des
  zones mais aucune ancre) fait son propre secteur, ancré sur ses zones.
- **Chaque case** va au secteur de l'ancre la plus proche dans sa région d'accès ; la
  mer, à l'ancre la plus proche tout court.

La géographie seule, comme les régions d'accès : ni propriétaires ni unités, les mêmes
secteurs pour toutes les factions. Ils suivent l'ordre de lecture de leur première
ancre, qui donne aussi leur clé (« x,y »).

## La vue d'ensemble

`core/overview.js`/`mapOverview` : ce qu'un joueur voyant saisit en deux secondes en
ouvrant une carte. Des faits, que la vue met en lignes (`doc/interface.md`/"La vue
d'ensemble") et que l'IA pourra lire :

- **Les neuf régions** (`areaOf`) : la carte en trois colonnes sur trois lignes,
  nord-ouest, nord, nord-est, ouest, centre, est, sud-ouest, sud, sud-est, les tiers
  arrondis vers le bas (sur 14 colonnes : 5, 5 et 4). Pour situer sans coordonnées, avec
  les directions du scanner, jamais relatives au joueur, qui changeraient de sens d'une
  faction à l'autre. Leur ordre va au pavé numérique, un jour.
- **La symétrie** (`symmetryOf`), sur le terrain et le type des zones, jamais les
  propriétaires : un quart de tour (carte carrée), les deux miroirs, un demi-tour, un
  miroir d'ouest en est, du nord au sud, une diagonale (carte carrée). Une symétrie
  exacte d'abord, la plus forte ; sinon « presque », la plus forte dont au moins
  `config/analysis.js`/`symmetry` (90 %) des cases répondent à leur image.
- **Ce qui se recrute** : chaque type de zone qui recrute, avec son nombre, zéro
  compris (« aucun port » dit qu'il n'y aura pas de marine), rangés par la famille de
  ce qu'ils recrutent : terre, air, mer.
- **Les secteurs** : chacun situé dans la région de son QG, sinon du centre de ses
  ancres, avec ses ancres et leurs propriétaires, tels que les sait la faction qui
  regarde (rien du brouillard ne fuit), ou les vrais avant la partie. Chacun se mesure
  depuis son QG, sinon sa première ancre (`seat`).
- **Le paysage** (`landscapeOf`, réglages `config/analysis.js`/`landscape`), le terrain
  seul, sous les zones : la part de chaque terrain, puis ses GRANDES MASSES. Une masse :
  les cases d'un même terrain à `gap` cases ou moins (2 : une case d'écart, que le pont
  ne coupe pas la rivière, ni la falaise la chaîne), de proche en proche. Elle compte
  si elle a au moins `min` cases (6) et couvre au moins `share` de la carte (2,5 % : le
  lac du carrefour) ou s'étend sur au moins `span` de sa hauteur ou de sa largeur (la
  moitié : une rivière, fine mais qui la traverse). Jamais le terrain le plus répandu,
  le fond de la carte ; au plus `count` (8), les plus grandes. Chacune se situe par les
  régions où est au moins `area` de ses cases (10 %, sans ses bouts), et par sa
  traversée : du nord au sud, plus haute que large, ou d'ouest en est.
- **Les zones neutres**, celles que la faction qui regarde sait neutres : combien, de
  quels types, et la COURSE pour les prendre. Chaque QG d'une faction en jeu lance
  `config/analysis.js`/`capturer` (l'infanterie, celle qui capture), par la géographie
  seule (`core/routes.js`/`turnsField`, une recherche par QG pour toutes les zones) ;
  une zone est au QG qui l'atteint en moins de tours, à égalité entre plusieurs, ou
  hors d'atteinte à pied. Par la course et non par les secteurs : une ville au milieu,
  à égale distance de deux bases, irait au premier secteur venu, la course dit
  l'égalité.
- **Les distances** (`sectorDistance`), du QG de la faction qui regarde à chaque autre
  secteur ; avant la partie, sans faction qui regarde, du QG de la première faction en
  jeu, la question de qui choisit une carte (`from` dit laquelle) ; aucune pour le
  secteur de ce QG :
  - **en cases**, à vol d'oiseau (la mesure des portées) : l'ordre de grandeur, ce que
    voit d'abord un voyant ;
  - **en tours**, pour chaque modèle de `config/analysis.js`/`models` : l'infanterie,
    le pas courant ; le tank léger, le plus mobile des tous-terrains, que montagnes et
    rivières arrêtent ; le chasseur, que rien ne ralentit. Une unité imaginée sur le
    QG, avec tout son mouvement, par la géographie seule (l'itinéraire, `known:
    false`) : ni unités ni propriétaires. L'écart entre les trois dit la géographie ;
    sans chemin, la raison de l'itinéraire (`region` : il faut un transport) ;
  - **les passages** que le chemin de chaque modèle emprunte, dans l'ordre, chacun par
    la case où il y entre ; ni celui du départ ni celui de l'arrivée.

  Les passages sont le plus long à calculer (une demi-seconde sur le carrefour) : la
  vue passe ceux de son cache (`view/geography.js`), rempli dès l'entrée en partie,
  et de nouveau au retour à l'écran de partie quand un QG vient de tomber :
  l'attente tombe là où le joueur l'attend, pas à l'ouverture d'un menu.

Sur les cartes classiques (`node tools/map-overview.js`) : la plaine rase, les cols et
l'archipel sont symétriques par demi-tour, le carrefour par quart de tour ; la carte
de test et la carte d'analyse n'ont pas de symétrie. Sur les cols, le tank léger passe
par deux goulots pour rejoindre le bleu (6 tours, l'infanterie 11) ; sur l'archipel,
seul le chasseur rejoint un autre secteur sans transport.

## Dans le relevé

`core/survey.js`/`geographyOf` range cette géographie pour le scanner, en dernière
catégorie du relevé (`doc/interface.md`/"Le scanner") : le paysage (sans le terrain de
fond, le plus répandu), les passages, les îles de la faction ; les locomotions aux
mêmes cases réunies. Un exemplaire y est un ensemble de cases, situé par sa case la
plus proche (`nearestCell`). `surveyTree` ne l'ajoute que si on lui passe ces entrées :
la vue les tire de son analyse en cache, et l'IA fera de même.

## La carte d'analyse

`data/maps/classic/regions.json` : une carte écrite pour mettre l'analyse à l'épreuve,
dans la liste du mode classique en attendant de vraies cartes. Deux terres, celle de la
faction 1 à l'ouest et celle de la faction 2 à l'est, séparées par un détroit et
reliées au sud par une langue de terre. On y trouve :

- une **vallée** fermée de montagnes au nord-ouest (C - 2, D - 2), avec une ville
  neutre : une région à elle seule pour les tanks et les véhicules, ouverte à
  l'infanterie ;
- une **île** au milieu du détroit (H - 3 à I - 4), une ville et un port neutres :
  une région terrestre isolée, qu'on n'atteint que par la mer ou les airs ;
- **trois mers** : le détroit avec les trois ports, un lac fermé à l'est (M - 5 à
  N - 6) et une baie au sud de la langue de terre (G - 9 à J - 10) ;
- **un passage** : la langue de terre (F - 8 à K - 8, entrées comprises), seul lien
  terrestre entre l'ouest et l'est.

Ce qu'en dit l'outil, régions d'accès (sans l'hélicoptère, qui va partout) :

```
- infantry : 120 cases, de A - 1 à P - 10, 9 zones : …
- infantry, tank, vehicle : 4 cases, de H - 3 à I - 4, 2 zones : city neutre en H - 3 ; port neutre en I - 4.
- ship : 27 cases, de F - 1 à K - 7, 3 zones : port faction 2 en K - 3 ; port neutre en I - 4 ; port faction 1 en F - 5.
- ship : 4 cases, de M - 5 à N - 6, aucune zone.
- ship : 8 cases, de G - 9 à J - 10, aucune zone.
- tank, vehicle : 108 cases, de A - 1 à P - 10, 8 zones : …
- tank, vehicle : 2 cases, de C - 2 à D - 2, 1 zone : city neutre en C - 2.
```
