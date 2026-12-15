# L'IA

L'IA joue les factions pilotées par l'ordinateur (`controller: "computer"`, choisi à la
configuration de la partie, `doc/maps.md`/"La configuration"). Elle vit dans son propre
répertoire, `ai/`, qu'on retravaille souvent et librement : ce document fixe la
frontière, pour qu'un changement de l'IA ne touche jamais le reste du jeu.

## La frontière

- **Une seule entrée** : le reste du jeu n'importe que `ai/index.js`/`playComputerTurns`
  (`main.js`, `view/game-screen.js`). Tout le reste de `ai/` se découpe, se renomme et
  se jette sans prévenir personne.
- **Ce qu'elle lit** : le core (`core/`) et ses analyses (régions, itinéraires,
  groupes, passages, menaces : `doc/map-analysis.md`), les valeurs de `config/`.
  Jamais `view/`, jamais le DOM, l'audio ni une API du navigateur : comme le core, elle
  tourne au terminal.
- **Le core ne la connaît pas** : aucun fichier de `core/` n'importe `ai/`.
- **Elle joue comme un joueur** : par les gestes du core (`core/turn.js`), un par
  décision, jamais en écrivant l'état elle-même. Un geste refusé est une décision à
  revoir, pas une erreur à contourner.
- **Elle ne triche pas** : elle ne décide que d'après ce que voit et sait sa faction
  (`core/visibility.js`). Tant qu'aucune vue filtrée ne le garantit par construction,
  c'est une discipline, que ses vérifications éprouvent.
- **Déterministe** : même état, mêmes décisions. Aucun `Math.random`, aucune horloge ;
  un aléa viendrait d'une graine de l'état (`lib/rng.js`).
- **Ses réglages vivent chez elle** : les poids et seuils de l'IA restent dans `ai/`,
  et non dans `config/`, pour que la retravailler ne sorte jamais de son répertoire.
- **Ses vérifications** : `ai/checks/`, le domaine « ai », lancé avec les autres
  (`node tools/run-checks.js ai`).

## Le déroulement

`ai/index.js`/`playComputerTurns` joue les factions de l'ordinateur à la suite, depuis
la fin du tour d'un joueur jusqu'à celui de la faction au clavier suivante, ou la fin
de la partie. Pour chacune : ses gestes (`ai/turn.js`/`playFactionTurn`), puis la fin
de son tour, le geste du core. Au plus un tour par faction de la partie : sans
faction au clavier, la main s'arrête au lieu de tourner sans fin.

## Ce qu'elle sait des unités

- **Les menaces** (`threats` des unités, `doc/content.md`) : pour chaque type, ceux qui
  le menacent sérieusement ou critiquement, écrits à la main. Le langage commun de la
  stratégie : peser un groupe ennemi face à une unité, choisir une escorte, et, lues à
  l'envers (qui menace ce qui me menace), les contres à recruter. Le calcul exact des
  dégâts (`core/combat.js`/`forecast`) ne sert qu'à la tactique : décider si une attaque
  précise vaut le coup.

## Le tour, couche par couche

Chaque couche lit la précédente. L'IA recalcule tout à chaque tour ; ce qui passe d'un
tour à l'autre tient dans sa mémoire (ci-dessous).

1. **La perception** (`ai/perception.js`/`perceive`) : ce que sait la faction, rassemblé
   une fois. Ses unités, les alliées et ennemies qu'elle voit, les ennemis qu'elle se
   rappelle sans les voir, chaque zone sous le
   propriétaire qu'elle lui connaît, sa base (son QG puis ses zones qui recrutent, sinon
   le centre de ses unités), celle de l'ennemi d'après ce qu'elle en sait, et la portée
   en tours de chaque unité connue. Le **front** s'en déduit (`depthOf`) : la profondeur
   d'une case, 0 sur ma base, 1 sur celle de l'ennemi.
2. **Les forces** (`ai/forces.js`) : la valeur d'une unité (son coût à son intégrité),
   le poids d'une menace d'après ses listes (`ai/tuning.js`/`threat` : critique,
   sérieuse, ordinaire si elle peut la blesser sans être dans ses listes, aucune), et
   ce que craint chacune de ses unités.
3. **Les objectifs** (`ai/objectives.js`), notés.
4. **Les formations** (`ai/assign.js`) : à chaque unité son objectif, sa place dans la
   formation qui le sert, et ses buts ; avant tout, une unité à sec qui ne peut plus
   rien va se réapprovisionner (`ai/supply.js`, « Le réapprovisionnement »).
5. **Le tour joué** (`ai/turn.js`), par les gestes du core, en trois temps (quatre
   dans le brouillard, où elle **éclaire** d'abord, ci-dessous) : les
   **attaques** (`ai/attack.js`), à chaque fois la meilleure de toutes ses unités, puis
   on recommence ; puis le **déplacement** (`ai/move.js`) et la capture des autres,
   dans l'ordre des affectations ; enfin le **recrutement** (`ai/recruit.js`), sur ses
   zones libérées. Elle pense une fois, au début de son tour : ses
   affectations ne changent pas en cours de tour. Au bout de ses gestes, elle écrit sa
   mémoire dans son carnet.
6. Plus tard : le ralliement et la marche des formations, des comportements.

## La mémoire

`ai/memory.js`. Ce qu'une faction de l'ordinateur retient d'un tour à l'autre vit dans
son **carnet**, le champ `notes` de l'état (`doc/maps.md`), écrit par un geste du core
(`core/turn.js`/`writeNotes`) au bout de son tour, comme un joueur prendrait des notes.
Le core n'en lit jamais l'intérieur : son format n'appartient qu'à l'IA, versionné dans
`ai/memory.js`/`MEMORY_VERSION`, **sans migration** : un carnet d'une autre version, ou
abîmé, est oublié, et l'IA repart de rien, naïve un tour, sans que rien ne casse. On
peut donc changer sa forme aussi souvent que le reste de l'IA ; il suffit d'en monter
la version.

Ce qu'elle retient :

- **Les ennemis vus**, tels qu'au dernier regard (type, case, intégrité, tour). Un
  ennemi qu'elle ne voit plus devient un **fantôme** : il compte pour ses craintes, les
  oppositions, les gardes et l'exposition, depuis sa dernière case connue, mais elle
  ne le vise jamais (l'attaque ne porte que sur les ennemis vus, une liste à part dans
  la perception). Il est oublié quand elle revoit sa case sans lui (il n'y est plus,
  ou s'y cache : elle ne peut pas le savoir), au bout de `memory.forget` tours, ou
  quand sa faction a perdu. La mémoire ne lit jamais une unité qu'elle ne voit pas.
- **Ses affectations** du tour précédent : reprendre le même objectif compte un peu
  plus (`memory.stick`), pour qu'une unité ne change pas d'avis au moindre écart de
  notes. Le journal le dit (« maintenu »).
- **Le ralliement de ses formations** : depuis quel tour chacune attend ses escortes
  (sa patience, `doc/ai.md`/"Les formations"). Ajouté en version 2 du carnet ; un
  carnet de version 1 est oublié.
- **Les appels de renfort de ses duos** : depuis quel tour chacun appelle
  (`ai/squads.js`, le moment de renoncer), à part du ralliement, dont le début peut être
  plus ancien. Ajoutés en version 8.
- **Sa posture**, et depuis quel tour elle la tient (`doc/ai.md`/"Les postures").
  Ajoutée en version 3.
- **La posture de chaque secteur** où elle joue, de même (`doc/ai.md`/"Les
  secteurs"). Ajoutée en version 4.
- **Ses fronts** : pour chaque secteur, le dernier tour où l'une de ses unités ou de
  ses zones y a été frappée, et ce qu'elle y a infligé et perdu, tour par tour, sur
  les `front.window` derniers tours (`doc/ai.md`/"Les fronts"). Tirés de son journal
  en fin de tour (`ai/fronts.js`/`frontsOf`) : il raconte alors les tours des autres
  depuis le sien, puis le sien, chaque évènement une seule fois d'un tour à l'autre.
  Ajoutés en version 5.
- **Son axe** : le secteur où elle voulait pousser au tour précédent, et depuis quand
  (`doc/ai.md`/"Les fronts"). Gardé un tour où elle n'a pas de surplus. Ajouté en
  version 6.

Une faction au clavier n'a pas de carnet : le journal du mode debug la montre sans
mémoire.

## Les distances

En **tours**, jamais en cases : un tank à dix cases sur la route arrive avant une
infanterie à six. `ai/reach.js` en fait une ESTIMATION, une fois par unité pour toute
la carte : le chemin compte le sol et les zones ennemies connues, pas les unités (elles
auront bougé), et les points de mouvement se répartissent en tours sans regarder où un
tour peut finir. « À 1 tour », c'est au prochain tour de jeu de l'unité : ce tour-ci
pour les siennes, le suivant de l'ennemi pour les siennes à lui. Frapper : une arme qui
tire après un déplacement frappe le tour où l'unité arrive à portée, une autre le tour
d'après. Assez juste pour peser des forces ; un déplacement joué passera toujours par
les gestes du core.

**Des mesures relatives** autant que possible (remarque de l'utilisateur) : un seuil en
cases ne dit pas la même chose sur une petite carte et sur une grande. Les tours
rapportent une distance à la vitesse des unités ; la **profondeur**
(`ai/perception.js`/`depthOf`) rapporte une case à l'étendue du front, entre ma base et
celle de l'ennemi (sa base inconnue : à la taille de la carte) ; la garnison se compte
en part de l'armée ; le pré carré à sauver d'abord, en profondeur (`alert.depth`).
Les trous de formation à combler se pèsent en tours de la recrue pour rejoindre leur
tête (`recruit.fill`). Restent en cases les seuils de marche (`leash`, `straggler`), qui
parlent des membres d'une formation entre eux.

Le pré carré mesuré en cases (8) changeait de sens d'une carte à l'autre : à peu près
une profondeur de 0,6 sur la plaine rase, de 0,3 aux cols. En duel (48 parties),
contre la même IA qui le mesure en cases : 4 contre 4 à une profondeur de 0,25, 5
contre 5 à 0,4, 3 contre 4 à 0,6 ; neutre, on garde la mesure relative pour son
principe, à 0,4.

## Les objectifs

Chacun part de ce que vaut sa cible, puis la pèse par les forces en présence, jamais
au-delà de `ai/tuning.js`/`horizon` tours. Les poids vivent dans `ai/tuning.js`, à
régler en lisant le journal. La valeur d'une zone (`worth`) : son QG, son recrutement,
sa production, et ce qu'un type à part vaut en plus, réglé à la main (`worth.special` :
la tour de communication, qui renforce toutes les unités de sa faction ; le radar, qui
voit loin).

- **Alerte rouge** (`red`) : un de mes QG qu'une unité ennemie connue qui capture peut
  prendre en `red.horizon` de ses tours au plus (2). Sa chute se compte en tours
  ennemis : ses tours pour y arriver (elle capture le tour de son arrivée), plus ceux de
  la jauge qu'il lui reste à remplir à son intégrité, moins un ; une de mes unités sur
  le QG la retarde d'un tour, le temps de la déloger. Sa note, `red.priority` fois la
  valeur du QG, passe avant tout : perdre le QG, c'est perdre la partie. Elle remplace
  l'alerte et la garde de ce QG. Sa formation n'en est pas une comme les autres
  (`ai/assign.js`/`rally`) : servie avant toutes, elle prend **toutes** les unités
  libres qui peuvent, en `red.reach` tours au plus (3), venir près du QG ou frapper une
  de ses menaces, sauf celle qui achève une capture ce tour-ci. Chacune va là d'où
  frapper la menace la plus pressée qu'elle peut blesser, sinon autour du QG ; au tour,
  l'une **bloque** (`ai/turn.js`/`blockersOf`) : celle déjà sur le QG, sinon une qui
  peut s'y poser ce tour-ci, d'après les cases exactes du core (un ennemi ne capture pas
  une zone occupée), d'abord une qui ne frappe aucune menace, puis la plus solide. Elle
  ne frappe que depuis le QG. Toutes foncent : ni réparation ni abri en chemin. Le
  journal l'écrit en tête (« ALERTE ROUGE »), avec ses menaces et ce qui l'entoure.

  Une idée de l'ancienne IA, qu'elle faisait mal : rare dans les parties entre IA (deux
  fois en quatre parties de 60 tours), elle compte contre un joueur qui fonce sur le
  QG. Duel contre la même IA sans elle (48 parties) : 8 victoires contre 6, 18 contre 16
  sans vainqueur ; à 3 tours d'horizon, 8 contre 7 et 16 contre 17 : neutre, on garde 2.
- **Alerte** : une zone à moi ou à un allié sur laquelle se tient une unité ennemie vue
  qui capture. Une haute priorité (`alert.priority`), réduite par la distance de la
  zone à ma base (de moitié à la profondeur `alert.depth` : on sauve d'abord son pré carré),
  accrue par la jauge déjà remplie et par la force ennemie autour (au plus de
  `alert.threat`). Sa formation réunit assez de force pour abattre le capteur et ce qui
  l'entoure (`doc/ai.md`/"Les formations"). La zone d'un allié pèse moins (`alert.allied`) : aider ses alliés
  est bien, inutile si l'on perd ses propres zones. Une zone en alerte n'a plus d'objectif de garde : il ne s'agit plus
  de s'y poser, mais de la reprendre au capteur.
- **Capturer** une zone neutre ou ennemie : sa valeur, moins ce qu'elle perd en territoire ennemi (`territory` : sa
  profondeur), divisée par la route de son unité qui capture la plus proche
  (`delay`), réduite selon le rapport entre l'opposition (les ennemis qui peuvent
  frapper ce capteur sur la zone, pesés par ses menaces) et le soutien (mes unités qui
  peuvent venir sur elle ou à côté), au plus de `opposition`. Note 0 si aucune unité
  qui capture n'y arrive : il faudra un transport.

  Une zone neutre qui recrute y ajoute sa **tête de pont** (`foothold`) : la valeur
  des autres zones neutres de son secteur (`doc/ai.md`/"Les secteurs"), qu'elle
  ouvre. Comme un joueur qui repère une région, prend sa base, puis les villes
  autour en y recrutant de quoi la tenir. Sur mondialisation, une base neutre, son
  aéroport voisin et ses deux villes : la base vaut 2 200 à prendre, au lieu de 700.
  Sur pic royal, les aéroports d'angle tombent plus tôt (la moitié au tour 12 au plus
  tard, sur six parties de 40 tours, au lieu du tour 16). En duel contre la même IA sans
  tête de pont (72 parties, les cinq cartes du banc et mondialisation, revenus 50,
  100, 200) : 4 victoires partout, la plus grosse armée dans 31 parties sans vainqueur
  contre 29, 1 001 zones contre 957 (pic royal 299 contre 279, mondialisation 306
  contre 283). À la moitié de leur valeur ou au quart, neutre aussi.
- **Défendre** une de mes zones qu'un ennemi peut atteindre, elle ou une voisine : sa
  valeur, à proportion de la pression, la somme des poids des ennemis (`pressure`, plus
  pour une unité qui capture) divisés par le carré de leurs tours. Ou la tenir en
  **garnison**, même sans ennemi en vue (`garrison`), si sa note est plus haute :
  `garrison.value` fois l'**importance** de son type, fois 1 moins sa profondeur
  (`garrison.depth`). L'ordre des importances est celui de l'utilisateur :

  | Zone | Importance |
  |---|---|
  | QG, base militaire (elle donne l'infanterie, qui reprend les zones, et les unités les plus polyvalentes) | 100 % |
  | port, aéroport | 85 % |
  | ville (des fonds, et surtout une réparation, rare) | 60 % |
  | tour de communication, radar | 40 % |
  | zones temporaires | 20 % |

  La profondeur fait tenir d'abord ce qui est près de chez soi : le périmètre s'étend
  à mesure que l'armée grandit, puisque les garnisons ne prennent pas plus de
  `garrison.share` de sa valeur (10 %). Une garnison et la garde d'une zone menacée
  sont le même objectif (même clé) : quand un ennemi approche, l'unité en garnison en
  devient la tête sans bouger, et cette garde ne compte plus dans la part permise.
  Garder préfère les unités faites pour tenir sans bouger, la **garde fixe**
  (`garrison.keepers` : l'antichar, l'artillerie, le lance-roquettes, le patrouilleur,
  idée de l'utilisateur) ; les autres comptent pour `garrison.others`, une unité qui
  capture moins encore (`guardByCapturer`). Une garnison n'a ni escorte ni soutien :
  rien ne la menace, et ils ramèneraient l'armée chez elle. Le journal la dit
  (« Garnison : … Importance 100 %, profondeur 0 %. »).

  Duel contre la même IA sans garnison, chaque unité gardant au même prix (48
  parties) :

  | Garnisons | Victoires | Plus grosse armée, sans vainqueur |
  |---|---|---|
  | 5 % de l'armée | 9 contre 3 | 16 contre 20 |
  | **10 % (retenu)** | **11 contre 4** | **17 contre 16** |
  | 15 % | 7 contre 4 | 21 contre 16 |
  | 20 % | 7 contre 3 | 17 contre 21 |
  | 20 %, sans préférer la garde fixe (`others` 1) | 3 contre 4 | 18 contre 23 |
  | 10 %, la garde fixe bien plus préférée (`others` 0,25) | 3 contre 5 | 25 contre 15 |

  Toute part de garnison gagne, si la garde fixe est préférée à moitié : sans
  préférence, la garnison retient des tanks et des capteurs ; trop préférée, sans doute une
  garde fixe lointaine passe avant une unité sur place, et les zones restent vides
  plus longtemps. Les deux ne gagnent plus.

  Dans le brouillard, certains types gardent en **patrouille** (`garrison.patrols`,
  choix de l'utilisateur : l'éclaireur, de loin le meilleur sur terre ; le chasseur ;
  le sous-marin et le croiseur, à peine moins cher et qui voit aussi loin ; l'hydravion
  et le porte-avions pour compléter, ce dernier pas encore recruté) : ils voient loin et
  vont vite, et gardent alors au prix d'une garde fixe, hors de la part de l'armée
  permise aux garnisons (elle éclaire pour toute l'armée). Au lieu de se poser sur la
  zone, la patrouille prend un **poste** à moins de son mouvement d'elle (elle y
  revient en un tour), celui d'où elle voit le plus de cases qu'aucune autre de mes
  unités ou zones ne voit. Une case qu'elle voit déjà d'où elle est compte moins
  (`patrol.seen`) : elle va voir ailleurs, et tourne ainsi d'un poste à l'autre sans
  rien retenir. Une case moins profonde que la zone compte moins aussi
  (`patrol.rear`) : on guette d'abord le côté ennemi. Ce qu'elle repère, les tirs à
  distance le frappent. Menacée, la zone se garde de près : la patrouille revient s'y
  poser. Le journal dit le poste (« garde en patrouille, poste en … »).

  En duel, contre la même IA sans patrouille (48 parties) : 5 victoires contre 3, 22
  contre 18 sans vainqueur ; neutre, parce qu'elle est rare : la moitié des parties est
  sans brouillard, et un chasseur a presque toujours mieux à faire (quatre patrouilles
  en 40 tours aux cols). Comptée dans la part des garnisons, elle n'avait presque jamais
  lieu (3 contre 3, quels que soient `patrol.seen` et `patrol.rear`).
- **Détruire** une unité ennemie vue que mes unités peuvent frapper : sa valeur, à
  proportion de ma frappe (pesée par ce qu'elle craint de chacune) rapportée à ce qu'il
  faut pour l'abattre (`killStrike` fois sa valeur), puis du rapport entre ma frappe et
  sa couverture (les ennemis qui peuvent venir à son aide). Une unité isolée, à portée
  de ce qu'elle craint, est une proie.

- **Assiéger** (`siege`, `ai/objectives.js`/`siegeObjectives`) une zone ennemie connue, que mes unités peuvent frapper d'ici
  l'horizon. La raser (la laisser à 0) la rend neutre : son propriétaire perd sa
  production, son recrutement, ses réparations. Sa valeur est donc celle de la capture,
  sans réduction de territoire (la perte est la même pour l'ennemi, au front ou au fond
  de chez lui ; l'opposition dit ce qu'il en coûte d'y aller). Sa **chute** se compte
  tour par tour (`siegeFall`) : chacun de mes frappeurs tire une fois par tour dès qu'il
  est à portée (`ai/reach.js`/`strikeClassTurns`), à ses dégâts estimés (`siegeDamage` :
  la meilleure arme contre la classe de la zone, munitions comptées, à son intégrité,
  moins les fortifications de la zone, sans les bonus d'attaque), et la zone regagne 20
  entre deux tours (`RULES.repairAmount`, au plus 100). Une unité ennemie posée dessus
  la protège : un tour de plus, le temps de la déloger. Note : valeur × la route jusqu'à
  la chute (`delay`, comme la capture) × le rapport entre l'opposition (les ennemis qui
  peuvent frapper sur la zone mon frappeur le plus fort) et le soutien (mes autres
  unités qui peuvent venir, frappeurs compris) ; seule une zone qui tombe d'ici
  l'horizon est un objectif, et pour un QG, qui
  ne devient jamais neutre : le raser ne sert qu'à le prendre (le lien avec la capture
  viendra ensuite). Une estimation : chaque frappeur compte pour chaque zone à sa portée,
  comme s'il ne tirait que sur elle.

  Le journal dit chaque siège parmi les objectifs, avec ses frappeurs ; ceux qui ne
  tombent pas, les plus nombreux, en une ligne (« Sièges impossibles d'ici 3 tours »).
  Sa formation et ses tirs : `doc/ai.md`/"Les formations" et "L'attaque". Avant qu'ils
  ne soient joués, sur six parties de 40 tours (pic royal, mondialisation, les
  cols), un siège sur cinq listé tombe d'ici trois tours (994 sur 4 955), presque
  toujours en trois, jamais en un : les frappeurs sont surtout des tanks légers (15
  contre une structure fortifiée, moins que la réparation), avec peu d'artillerie.
  Le mieux noté est souvent la tour de communication (900, une structure légère).

  Ce que permettent les dégâts actuels, seul et à 100 d'intégrité : une ville tombe en
  2 tours sous n'importe quel spécialiste (artillerie 60, lance-roquettes et cuirassé
  70, bombardier 80) ; une structure fortifiée en 2 sous le bombardier (60), 3 sous le
  lance-roquettes ou le cuirassé (50), 4 sous l'artillerie (45) ; deux spécialistes la
  rasent en un tour. Sous 20 par tour (les tanks légers, l'infanterie lourde), la
  réparation efface tout : un siège est l'affaire de quelques spécialistes ensemble.

  Joué, au poids 1 (`weights.siege`), sur des parties de 40 tours : mondialisation, 25
  tours de formation de siège et 19 tirs, dont une base rouge usée sur plusieurs tours
  par une artillerie et deux hélicoptères, puis rasée par un tank léger ; pic royal
  et les cols, à peine (la défense y prend tout) ; la plaine, rien. En duel contre la
  même IA qui ne les joue pas (`siege.play` faux ; 72 parties, les cinq cartes du banc
  et mondialisation, revenus 50, 100, 200) : 3 victoires partout, la plus grosse armée
  dans 30 parties sans vainqueur contre 36, 1 003 zones contre 977 (la plaine 28 contre
  36). Au poids 2 : 4 victoires partout, 25 contre 39, 992 zones contre 980. Neutre :
  raser seul ne fait que priver l'ennemi, que reprendre une zone rasée remet d'aplomb ;
  il pèsera avec la capture qui la suit. D'abord, la formation de siège se ralliait
  comme une destruction : sa tête, seule, attendait des escortes qui ne venaient pas
  (81 tours de ralliement sur 93 à mondialisation, au poids 4) ; elle part désormais
  comme une capture.

- **Capturer en douce** (`sneak`, `ai/objectives.js`/`sneakObjectives`), idée de
  l'utilisateur : un capteur qui va prendre, en marge, une zone que l'ennemi ne garde
  pas ; « sur un malentendu, ça passe », une
  infanterie à laquelle on ne prête pas attention prend une zone. Ce qui compte n'est
  pas la force autour de la zone, mais ce qui peut **intercepter** le capteur, en
  route et pendant sa capture. Pour chaque zone ennemie, sauf un QG (l'alerte rouge de
  l'ennemi tombe sur le capteur dès qu'il est vu : aucune de ces expéditions n'a
  réussi), et chaque zone neutre du côté de l'ennemi (territoire d'au moins
  `sneak.margin`, la moitié : les autres, la capture ordinaire les prend), le capteur
  qui y est déjà engagé, sinon le plus proche, à `sneak.reach` tours au plus (8) ; son chemin, l'un des moins chers
  (`ai/reach.js`/`pathTo`, remonté depuis l'arrivée) ; ses **arrêts**, la dernière
  case de chaque tour de route, puis la zone, où il reste le temps de la prendre. Le
  **risque** d'un arrêt : les ennemis connus qui peuvent l'y frapper d'ici son arrivée
  (sur la zone, d'ici la fin de sa capture), chacun à sa valeur pesée par ses menaces,
  divisée par ses tours pour le frapper (`sneak.falloff`, 1 : un ennemi lointain a
  mieux à faire que de lui courir après). Sa **sûreté** : la valeur du capteur sur
  elle plus le pire de ces risques, 1 sans rien qui l'intercepte. Note : comme la
  capture, (valeur + tête de pont) × territoire, réduite par la route, puis par la
  sûreté. Sont des objectifs celles assez sûres pour partir (`sneak.safety`, 50 %),
  ou pour continuer celle où un capteur est engagé (`sneak.keep`, 25 % : il ne renonce
  pas au premier ennemi aperçu) ; le journal dit leur pire arrêt et qui l'y menace.

  **Le jeu** (`sneak.play`) : au plus `sneak.max` expéditions à la fois (1), choisies
  avant toute tête (`ai/assign.js`/`planOf`), celle où un capteur est déjà engagé
  d'abord : il ne change pas de cible d'un tour à l'autre, ni ne revient au partage.
  Le capteur ne doit être **vital nulle part ailleurs** (critère de l'utilisateur) :
  pas le plus proche de mes capteurs d'une capture ordinaire à `horizon` tours au
  plus, la zone qu'il viserait en douce mise à part.
  Il part SEUL (rôle `sneak`, sans formation), aucune formation ne capture la même
  zone, et aucun soutien ne s'y rend ; au tour, il ne tire jamais (tirer le ferait
  voir et le retiendrait), avance à l'abri comme les autres (`ai/move.js`) et capture
  sur la zone. Il ne quitte l'expédition que si elle n'est plus assez sûre, ou si la
  zone change de main. Non jouée, le journal dit à part les cinq mieux notées
  (« Captures discrètes en vue, sans effet encore »).

  En duel contre `sneak.play` à `false` (72 parties) : **neutre**, 3 victoires
  partout, la plus grosse armée 36 fois contre 30, zones 979 contre 994 (sans
  brouillard 485 contre 478, dans le brouillard 494 contre 511). Sans le critère
  « vital », elle perdait dans le brouillard (458 contre 546) : le premier capteur
  partait au loin au lieu de prendre les zones neutres proches, et l'IA perdait le
  rythme de ses prises ; plus prudente (`safety` 70 %, `keep` 40 %), elle perdait
  plus encore (430 contre 578). Les mêmes réglages, objectifs dits mais aucune
  expédition (`max` 0), donnent des parties identiques : pas d'effet de bord. Sur
  huit parties de 40 tours, les expéditions sont rares sans brouillard (une sur
  mondialisation), de deux à huit par partie dans le brouillard, et prennent des
  zones ennemies que rien d'autre ne prenait (pic royal 2 au lieu de 1, mondialisation
  1 au lieu de 0) : « sur un malentendu », peu souvent.

- **Le capteur opportuniste** (`opportunist`, `ai/assign.js`/`planOf`), idée de
  l'utilisateur : un capteur vital nulle part ailleurs suit une formation qui avance, et
  s'en détache pour prendre une zone que son avance a laissée sûre. Il n'est pas un
  objectif : après les têtes et les escortes, au plus `opportunist.max` capteurs (2),
  les moins précieux d'abord, parmi ceux restés libres et ceux qui menaient **seuls**
  une capture au-delà de `horizon` tours (les expéditions du diagnostic, « Ce qu'il lui
  manque » : leur formation est défaite s'ils trouvent mieux). Chacun, dans l'ordre :
  - **saisit l'occasion** (rôle `seize`) qu'il tenait au tour précédent, si sa sûreté
    reste d'au moins `keep` (25 %) ; sinon la mieux notée des zones neutres ou ennemies
    (pas un QG) à `reach` tours (2), sûre d'au moins `safety` (50 %), que ni une
    capture discrète ni une capture menée de près ne vise. La prise se note comme une
    capture discrète (`ai/objectives.js`/`seizeOf`), à ceci près que mes autres unités
    à 1 tour de la zone la **couvrent** : leur valeur (`cover`) se retranche du risque.
    Sans elle, aucune occasion ne passait : derrière une formation, la zone est au
    front, et sa sûreté ne dépassait pas 23 % ;
  - sinon **suit** (rôle `follow`) la formation de `opportunist.follow` (destruction,
    siège) qui avance la plus proche, sa tête à `leash` tours au plus (4) : ses buts
    sont les cases autour de la tête, sans être de la formation (sa force ne compte
    pas).

  Ni l'un ni l'autre ne tire (`ai/turn.js`) : il est là pour prendre. Avant que
  l'expédition lointaine ne compte, aucun capteur n'était libre après les têtes : sur
  mondialisation, de 40 tours dans le brouillard, tous menaient une capture, une garde
  ou une destruction.

  En duel contre `opportunist.play` à `false` (72 parties) : **neutre, un peu
  favorable**, 4 victoires contre 5, la plus grosse armée 35 fois contre 26, zones
  1 001 contre 984 (sans brouillard 486 contre 496, dans le brouillard 515 contre 488 ;
  mondialisation 321 contre 290). Sur quatre parties de 40 tours dans le brouillard,
  de 10 à 101 tours de suivi par partie (un capteur pendant un tour), mais peu d'occasions saisies (6 sur pic royal,
  dont 2 zones ennemies prises, 1 sur mondialisation, aucune aux cols ni sur la
  plaine) : le front avance peu, et laisse peu de zones derrière lui.

  Sur huit parties de 40 tours (pic royal, mondialisation, les cols, la plaine), parmi
  ces cinq : **sans brouillard**, une zone ennemie n'est sûre à plus de moitié que
  pour une ruée sur un QG aux tours 2 et 3, quand l'ennemi n'a que des grenadiers ;
  l'IA défend serré, et rien n'est laissé en marge. **Dans le brouillard**, 48
  occasions sur pic royal, 35 sur mondialisation, 36 aux cols, 10 sur la plaine (72,
  48, 41 et 11 au carré des tours, `falloff` 2) : l'ennemi qu'elle ne voit pas ne
  compte pas, c'est bien « sur un malentendu » (un motard vers une base verte, « rien
  ne peut l'intercepter »). Au carré, un aéroport entouré de quatre unités à deux ou trois tours
  passait pour sûr (53 %) : la division simple est retenue. Le calcul, fait à chaque
  tour pour le journal, ne change aucun geste et coûte 7 % de temps.

Chaque sorte d'objectif (capturer, défendre, détruire, assiéger) a un poids (`weights`, 1 par
défaut) par lequel sa note est multipliée : ce que la posture fait varier. L'alerte et
l'alerte rouge n'en ont pas.

Plus tard, pas encore : une **doctrine de composition** choisie dès l'analyse de la carte (part
d'unités terrestres, aériennes, navales, de capture, de ravitaillement, d'attaque
directe ou indirecte), qui dictera recrutement et groupes, entre spécialisation contre
une menace et moyenne globale.

## Les postures

`ai/posture.js`, réglages `ai/tuning.js`/`posture`. L'attitude d'ensemble d'une faction
pour un tour : **équilibrée** (le réglage du fichier, sans rien changer),
**expansion**, **agressive**, **défensive**, ou **acculée**, la défense extrême (venue
de l'ancienne IA). Elle ne joue rien elle-même : chacune est une table de **facteurs**
(`posture.effects`) posés sur les réglages du même chemin le temps du tour, réflexion
et gestes compris (`ai/tuning.js`/`withFactors`), puis retirés. Aucun autre module ne
la connaît ; elle passe par les curseurs qui existent déjà :

| Posture | Objectifs | Formations, abri | Recrutement |
|---|---|---|---|
| expansion | capturer ×1,5, détruire ×0,7 ; territoire ×0,5 (aller loin) | force voulue ×0,75 ; garnisons ×0,5 | capture ×1,6, éclaireurs ×1,5, capteurs voulus ×1,5 |
| agressive | détruire ×1,4, capturer ×1,2, défendre ×0,8 ; territoire ×0,6, opposition ×0,6 | destruction jusqu'à 5 membres ; garnisons ×0,75 | base et indirect ×1,3, capture ×0,8 |
| défensive | défendre ×1,5, capturer ×0,7, détruire ×0,9 ; territoire ×1,6 ; alerte ×1,25 | force voulue ×1,3 ; abri : `slack` ×1,5 ; garnisons ×1,5 | contres (`specialize`) ×1,4 |
| acculée | défendre ×2, capturer ×0,4, détruire ×0,8 ; territoire ×2 (plus rien loin) ; alerte ×1,5 ; alerte rouge à 3 tours, de 5 tours | comme la défensive, garnisons ×2 | contres ×1,4, capteurs voulus ×0,5 |

**Les signaux**, tous dans la perception. L'ennemi y est une faction **moyenne** : ce
qu'ont toutes les factions ennemies en jeu, divisé par leur nombre (`rivals`), comme
l'ancienne IA ; sans cela, à quatre, chacune se comparait à la somme des trois autres
et toutes se mettaient en défense dès le premier tour.

- `forces` : ma part entre ma force et celle des ennemis connus (vus ou retenus) ;
- `zones` : ma part entre la valeur de mes zones et celle des leurs ;
- `standing` : la moyenne des deux, les zones seules si je ne connais aucun ennemi
  (sous le brouillard, ne rien voir n'est pas gagner) ;
- `neutral` : la part de la valeur de toutes les zones qui est neutre et à portée de
  mes unités ;
- `ratio` : la force ennemie connue rapportée à la mienne.

**Le choix**, dans cet ordre : acculée après `cornered.after` tours (8) si `ratio`
atteint 3 ; défensive si `standing` est sous 0,43 ; expansion si `neutral` atteint
0,3 ; agressive si `standing` passe 0,57 ; sinon équilibrée. Chaque seuil a une valeur
pour y entrer et une autre pour en sortir (0,47 pour quitter la défense, 2 pour quitter
l'état acculé, 0,15 pour cesser de s'étendre, 0,53 pour cesser d'attaquer) : l'écart
évite de changer d'avis d'un tour sur l'autre. Une posture tient au moins `hold` tours
(3), sauf pour se mettre en défense ou acculée : le danger n'attend pas. Le carnet la
retient. `posture.force` impose une posture quoi qu'il arrive : pour le duel
(`--new posture.force=expansion`), le journal, un scénario. Les vérifications des
autres couches tournent sous la posture équilibrée ; les postures ont les leurs.

Le journal la dit après les forces, avec ses signaux :

```
Posture : agressive, depuis le tour 8. Ma part : forces 72 %, zones 54 %, ensemble 63 % ; zones neutres à portée 7 % ; force ennemie connue 0,39 fois la mienne.
```

Sur 60 tours, la plaine alterne : quand l'un passe à l'attaque, l'autre se met souvent
en défense. Les cartes à zones neutres s'ouvrent en expansion, cinq tours environ.

Duels (48 parties) contre la même IA tenue en posture équilibrée :

| Nouvelle | Victoires | Plus grosse armée, sans vainqueur |
|---|---|---|
| postures choisies (retenu) | 8 contre 3 | 16 contre 21 |
| expansion imposée toute la partie | 8 contre 5 | 21 contre 14 |
| agressive imposée | 7 contre 7 | 18 contre 16 |
| défensive imposée | 4 contre 4 | 19 contre 21 |

Aucune posture ne gagne seule (l'expansion un peu, qui prend plus de zones) : c'est d'en
changer selon la situation qui conclut plus de parties. La défensive tenue toute la
partie en conclut peu, de part et d'autre, comme on s'y attend.
Sous les postures, le tempérament, tenu toute la partie (`doc/ai.md`/"Le tempérament").

## Les secteurs

Pour une posture par **front** : se défendre chez soi pendant qu'on attaque l'aéroport
d'en face. Les secteurs viennent du core, communs au joueur et à l'IA
(`doc/map-analysis.md`/"Les secteurs", réglages `config/analysis.js`/`sectors`) : la
carte découpée en théâtres autour de ses bases, sans rien annoter dans les cartes. La
perception les calcule une fois par tour (`view.sectors`). Sur les cartes classiques : les deux moitiés de la
plaine rase ; aux cols, les deux pays et les deux aéroports neutres, chacun avec ses
villes ; au carrefour, les quatre pays et les quatre aéroports entre eux ; à
l'archipel, une île par secteur. Les cartes de ce genre sont presque toujours
symétriques : les secteurs aussi, et les postures des deux camps se lisent en miroir.

**La posture d'un secteur** (`ai/posture.js`/`sectorPostures`) suit les règles de celle
d'ensemble (seuils, tenue, `force`), avec ses propres signaux :

- les forces qui **peuvent y venir**, les miennes et celles des ennemis connus, chaque
  unité à sa valeur divisée par ses tours jusqu'à la plus proche de ses zones
  (`horizon` tours au plus) ; `standing` est ma part des deux, ou la situation
  d'ensemble si aucun ennemi connu n'y vient. Pas la part des zones : celles d'un
  secteur sont presque toutes au même camp, elle dirait d'avance qui mène ;
- `neutral` : la part de ses zones qui est neutre et à portée.

Un secteur où je n'ai ni zone ni force qui puisse y venir suit la posture d'ensemble :
je n'y joue rien. Un secteur n'est **acculé** que s'il porte un de mes QG ; ailleurs,
être bien plus faible n'y est qu'une défense, l'état acculé étant la survie de la
faction. Le carnet retient la posture de chaque secteur où elle joue.

Le journal les dit après la posture d'ensemble, quand la carte en a plusieurs :

```
Secteurs :
- Secteur en A - 6 (quartier général rouge, 5 zones) : agressive, depuis le tour 9. Ma part des forces 66 % (6 433 contre 3 283) ; zones neutres à portée 0 %.
- Secteur en W - 8 (base bleue, 5 zones) : défensive, depuis le tour 9. Ma part des forces 16 % (1 233 contre 6 533) ; zones neutres à portée 0 %.
```

**Ce qu'elle joue** (`ai/posture.js`/`sectorObjectives`). Chaque objectif est noté
sous la posture du secteur de sa case : chaque posture de secteur qui diffère de celle
d'ensemble refait la liste des objectifs sous ses facteurs, et en garde ceux de ses
secteurs. Les facteurs qui mènent d'une posture à l'autre (`shiftOf`, le facteur de
l'une divisé par celui de l'autre) se posent par-dessus ceux de la posture d'ensemble ;
l'objectif les garde (`shift`), et les reprennent :

- **sa formation** : sa force voulue et son nombre de membres (`ai/assign.js`), et le
  ralliement de l'alerte rouge ;
- **le déplacement** de ses unités, têtes, escortes et soutiens : l'abri d'une défense
  (`shelter.slack`).

Restent sous la posture d'ensemble ce qui vaut pour toute l'armée : la part des
garnisons et le recrutement, une recrue servant partout. Un objectif d'un secteur où
je ne joue rien suit la posture d'ensemble. `sectors.play` à `false` les met tous sous
la posture d'ensemble, pour le duel. Le journal dit la posture du secteur au bout d'un
objectif, quand elle n'est pas celle d'ensemble :

```
1. Défendre quartier général rouge en A - 6 : 240. Valeur 1 800, pression 0,06 : chasseur bleu 1 à 3 tours ; intercepteur bleu 1 à 3 tours. Secteur en posture agressive.
4. Détruire artillerie bleue 1 en V - 8 : 158. Valeur 600, ma frappe 1 667 (1 unité), sa couverture 4 017 (7 unités). Secteur en posture défensive.
```

Duels (48 parties chacun) contre la même IA dont tous les objectifs suivent la posture
d'ensemble (`--old sectors.play=false`) :

| Revenus de base | Victoires | Plus grosse armée, sans vainqueur |
|---|---|---|
| 50, 100, 200 | 10 contre 5 | 16 contre 17 |
| 150, 250, 300 | 4 contre 5 | 21 contre 18 |
| **ensemble, 96 parties** | **14 contre 10** | **37 contre 35** |

Un léger gain, retenu : la posture par secteur ne fait pas bondir les résultats, mais
elle tient chez elle et pousse là où elle est forte, comme on le lui demande.

## Les fronts

`ai/fronts.js`, **au journal seulement** pour l'instant : le premier pas vers la
PERCÉE (« Ce qu'il lui manque »). Pour chacun de ses secteurs engagés, la faction juge
s'il est **tenu**, d'après les signes qu'un joueur lit avant de pousser son avantage
(idées de l'utilisateur, mesurées par `node tools/ai-fronts.js`). Une supériorité de
force n'en est pas un : entre deux IA, elle n'arrive jamais d'elle-même. Un secteur est
tenu quand :

- elle y a une zone ;
- aucune n'y est **menacée** : ni en alerte, ni dépassée par la force ennemie connue qui
  peut l'atteindre d'ici `horizon` tours (chaque unité à sa valeur, divisée par ses
  tours), comparée à la sienne : une zone couverte par assez de force ne l'est pas.
  Compter toute garde qui a un ennemi à portée, comme d'abord, rendait menacé presque
  tout secteur au contact, même gagnant 3 contre 1 ;
- le **calme** y dure : rien de ce qui est à elle n'y a été frappé depuis `front.calm`
  tours (3) ;
- l'**échange** n'y tourne pas à son désavantage : ce qu'elle inflige sur ce qu'elle
  perd, sur les `front.window` derniers tours (5), au moins `front.exchange` (1). Une
  valeur : le coût de l'unité touchée, aux dégâts sur 100.

Le calme et l'échange viennent de son journal (`core/history.js`), accumulés dans sa
mémoire (« La mémoire », version 5), à jour au début de son tour : la mémoire plus ce
que raconte son journal du moment, les tours des autres depuis le sien.

Dans un secteur tenu, son **surplus** : ses unités qui s'y trouvent sans rien à faire à
portée, en soutien, sans rôle, ou envoyées à plus de `horizon` tours (l'IA donne
toujours un rôle, quitte à envoyer l'unité très loin ; `front.far` à faux les en
retire) ; pas celles qui capturent en douce, guettent une occasion, servent le
réapprovisionnement ou sont déjà engagées dans la poussée. C'est ce qu'elle pourrait
rassembler pour pousser ailleurs.

Le journal en dit une ligne par secteur où elle a une zone, sous « Fronts, sans effet
encore » :

> - Front en R - 1 (base rouge) : tenu ; calme depuis 8 tours, aucun échange, ma part
>   des forces 82 % ; surplus antichar rouge 1, infanterie rouge 18, infanterie rouge
>   22, infanterie rouge 26, infanterie rouge 28 (valeur 1 700).
> - Front en S - 9 (base rouge) : pas tenu, on s'y bat ; calme depuis 2 tours, échange
>   1,46 (1 120 infligés, 768 perdus), ma part des forces 58 %.

Sur huit parties de 40 tours, les secteurs tenus se comptent par dizaines à centaines
(mondialisation 147 tours de secteur sans brouillard, 192 avec ; les cols 88 et 76 ;
pic royal 63 et 79 ; la plaine 10 et 20), surtout faute de combat récent ou à cause
d'une menace. Le surplus est fait sur les grandes cartes : sur mondialisation, 119 des
147 secteurs tenus en ont un, 470 de valeur en moyenne, surtout l'infanterie du
recrutement minimal ; aux cols 78 sur 88. Sur pic royal, dense, presque jamais (2 sur
63). Le calcul ne change aucun geste et ne coûte rien de mesurable.

### L'axe

`ai/fronts.js`/`axisOf`, au journal seulement : la ZONE ennemie où pousser, choisie
depuis les secteurs tenus. Une zone, pas un secteur : la défense d'un secteur
additionne tout ce qui entoure chacune de ses zones, l'armée de la base ennemie
comprise (un secteur de QG l'emportait toujours, à 3 400 de gain, imprenable ou non),
quand un joueur vise le point faible. Les candidates : chaque zone ennemie que le
surplus peut atteindre d'ici `axis.reach` tours (6). Pour chacune :

- ce qu'on y gagne, sa valeur ;
- ce qui la défend : la valeur de la force connue de son propriétaire et de ses alliés
  à `horizon` tours d'elle. Pas celle de ses ennemis : à plusieurs, l'unité jaune près
  d'une ville verte l'attaque, elle ne la défend pas (les compter faisait, sur
  mondialisation, une ville défendue par une demi-armée) ;
- ce que j'y aurais une fois **rassemblé** : la valeur de mes unités déjà à portée, plus
  le surplus qui peut venir ; sans division par les tours, on rassemble avant de
  pousser ;
- un capteur parmi eux, pour la prendre.

Elle est **prête** avec un capteur et `axis.ratio` fois (1,5) sa défense rassemblée ;
sinon elle rassemble, et il manque la différence. Sa note : le gain, à ma part des
forces. L'axe : d'abord une zone prête, puis la mieux notée. Celui du tour précédent,
noté dans la mémoire, reste tant qu'il est aussi prêt que le meilleur et que sa note
en fait `axis.keep` (80 %) : elle ne change pas de cible à chaque tour, et le
rassemblement a le temps de se faire. Le journal le dit sous les fronts, quand un
secteur tenu a un surplus, suivi des deux autres candidates les mieux classées :

> Axe, sans effet encore : base jaune en K - 19, depuis le tour 13 : à gagner 700,
> défense 3 838, rassemblé 3 300, ma part 46 %, je rassemble, il manque 2 457 ; note
> 324. Surplus qui peut y venir : infanterie verte 2, grenadier vert 3.

Ce qu'on y lit, sur huit parties de 40 tours (une ligne d'axe par tour où il y en a
un) :

| Carte | Axes, sans brouillard | dont prêts | part moyenne | Axes, avec | dont prêts |
|---|---|---|---|---|---|
| Mondialisation | 87 | 1 | 42 % | 90 | 81 |
| Les cols | 47 | 0 | 28 % | 40 | 9 |
| Pic royal | 2 | 0 | 50 % | 9 | 9 |
| La plaine | 4 | 0 | 37 % | 10 | 10 |

**Sans brouillard, l'axe n'est presque jamais prêt**, zone ou secteur : rassemblé en
entier, le surplus fait 30 à 50 % des forces autour de la cible ; sur mondialisation,
9 axes sur 86 atteignent la parité (50 %), 41 en approchent (44 %). Et le temps n'y
aide pas : en miroir, la défense grossit aussi vite que le rassemblement (une base
jaune visée par le vert du tour 13 au tour 30 : défense de 2 700 à 6 400, rassemblé
de 2 000 à 4 000). L'ennemi répond là où elle masse. Aux cols, 17 axes sur 47 n'ont
même pas de capteur. **Avec brouillard, il l'est souvent**, parce que la défense ne
se voit pas (ma part 69 à 95 %) : c'est là que la menace fantôme servirait.

### La poussée

`ai/fronts.js`/`pushOf`, **éteinte** (`axis.play: false`) : essayée, elle perd. Jouée,
elle reprend les affectations du surplus de l'axe, et de celles de ses unités qui y
étaient engagées au tour d'avant (la mémoire, objectif `push:x,y`) : sorties de leur
secteur tenu, elles ne sont plus du surplus, et la poussée se déferait sans elles.
Tant que l'axe n'est pas prêt, chacune **rassemble** : elle s'avance vers la zone, sur
sa route, et s'arrête à `axis.stage` tours d'elle (2). Ce qui est déjà à cette
distance compte pour rassemblé ; prêt, à la parité (`axis.ratio` 1) avec un capteur
rassemblé, le capteur le plus proche part à l'**assaut** de la zone, les autres
**poussent** autour d'elle. Une unité en alerte n'en est jamais.

Le duel de 72 parties, poussée jouée contre éteinte :

| Version | Victoires | Plus grosse armée, sans vainqueur | Zones (mondialisation) |
|---|---|---|---|
| Surplus avec les unités envoyées loin | 5 contre 5 | 24 contre 36 | 890 contre 1 097 (225 contre 377) |
| Surplus sans elles (`front.far: false`) | 4 contre 7 | 27 contre 32 | 922 contre 1 073 (238 contre 366) |

Ce que deviennent ses unités, sur une partie de 40 tours de mondialisation (revenu
100) : sans brouillard, 422 tours d'unités à rassembler, 21 unités perdues (5 % par
tour, deux fois le taux d'une garde) et aucune zone prise ; 3 tours d'assaut, rien de
pris. Avec brouillard, l'assaut est un suicide contre une défense qu'elle ne voit pas :
43 tours d'unités, 14 pertes (33 % par tour), aucune zone prise. Éteinte, les mêmes
unités capturent, escortent et frappent. Le surplus garé à deux tours de la cible
s'use sous les coups de la défense, qui grossit à mesure qu'il arrive, sans jamais
atteindre la parité ; et quand il l'atteint, c'est surtout dans le brouillard, à tort.

Le code reste, pour la rejouer avec ce qui lui manque : une menace fantôme dans le
brouillard, une réserve, ou des renforts pris hors du surplus (« Ce qu'il lui
manque »).

## Les formations

`ai/assign.js`, réglages `ai/tuning.js`/`formations`. (« Formation » plutôt que
« groupe » : le mot sert déjà aux groupes observés du core, `doc/map-analysis.md`, et
aux groupes du tableau général du recrutement.)

Une **formation** sert un objectif : une **tête**, et des **escortes** qui la rejoignent
tant qu'elle n'a pas la **force voulue**, `ratio` fois ce qui s'y oppose (l'opposition
au capteur, les ennemis qui menacent la zone, la force autour d'une zone en alerte, de
quoi abattre une cible et sa couverture, ou l'opposition au frappeur d'un siège), et
qu'elle a de la place.

- **Les têtes** : **alerte**, une unité qui peut frapper le capteur ; **capture**, une
  unité qui capture ; **garde**, une unité qui se pose sur la zone (un ennemi ne
  capture pas une zone occupée), à côté d'une zone qui recrute, qu'elle ne doit pas
  bloquer (la recrue de fin de tour l'occupera), de préférence une garde fixe ;
  **destruction**, une unité qui peut
  frapper la cible ; **siège**, une unité dont un tir passe la réparation de la zone
  (plus de 20 : pas un tank léger contre une base, à 15).
- **Les escortes** : des unités armées dont le groupe du tableau général est admis par
  le **modèle** de la sorte d'objectif (`templates` : les groupes admis, du préféré au
  moindre, et la taille au plus) ; une escorte d'alerte ou de destruction doit pouvoir
  blesser la cible. Elles vont là d'où frapper la cible, ou autour de la zone (jamais
  dessus, pour ne pas la barrer à la tête). Au siège, les frappeurs d'abord (tir
  indirect, aérien, naval), puis de quoi les protéger : qui peut blesser la zone va là
  d'où la frapper, les autres autour d'elle.
- **Une seule file** : têtes et escortes se servent ensemble, de la meilleure place
  (unité, formation) à la moindre, la note de l'objectif divisée par les tours de
  l'unité (pour frapper : les tours qu'il lui faut pour le pouvoir). Une formation qui
  manque de force passe donc avant la tête d'un objectif moins bien noté : elle complète
  ce qu'elle a commencé avant d'en commencer d'autres. Une unité qui capture garde à
  moindre prix (`guardByCapturer`), une escorte d'un groupe moins préféré aussi
  (`preference` par rang).
- **Finir une capture commencée** (`keepCapturing`, d'après la façon de jouer de
  l'utilisateur : une infanterie coûte peu, on tente le tout pour le tout). Une unité
  sur une zone dont la jauge a commencé à monter en reste la tête, hors du partage,
  quoi qu'il y ait de mieux noté ailleurs, et sa formation n'attend personne. Seule
  l'alerte rouge l'en retire. Auparavant, une cible mieux notée l'emportait, ou bien le
  ralliement lui ôtait son but et elle partait s'abriter, vidant la jauge. Sur 36
  parties de 40 tours, les zones ennemies prises passent de 35 à 54, les captures
  abandonnées de 28 à 0, les capteurs détruits sur la zone de 92 à 105. En duel (72
  parties, contre le réglage à faux) : 4 victoires contre 6, la plus grosse armée 40
  contre 22, zones 1 044 contre 997 (+47 ±42), armées en somme +107 897 ±58 695, surtout
  sur l'archipel (+90 648 ±30 565). Le gain d'ensemble n'est pas prouvé ; retenu pour
  les prises, sans perte nette.
- **L'avant-garde** (`vanguard`, d'après la façon de jouer de l'utilisateur) : pour
  prendre une zone **ennemie**, les escortes passent devant et se postent au-delà de la
  zone, à un ou deux pas, du côté ennemi. Elles ne devancent pas la tête, qui capture,
  de plus d'un tour de sa marche. La tête joue la dernière et reste un pas derrière la
  plus avancée. Elle **saute** sur la zone quand elle en est à un tour et que rien ne
  peut l'y frapper, ou que les escortes sur place pèsent autant que ce qui le peut
  (`hold`). Attendre n'est pas s'exposer : une escorte à `mend` d'intégrité ou moins se
  retire se faire réparer, à deux tours au plus, et ne compte plus dans la force ; en
  ralliement sous un feu trop fort (`bear`), elle recule à l'abri. Avant, aucune escorte
  ne pouvait finir à plus d'un pas devant le capteur : la force ne pouvait pas tenir
  devant lui. Sur 36 parties de 40 tours, les zones ennemies prises passent de 54 à 68,
  à pertes égales (834 900 contre 838 500 hors capteurs), et les relevés où la force
  tient devant une zone ennemie de 333 à 369 (« Ce qu'il lui manque »). En duel (72
  parties, contre le réglage à faux), neutre : 6 victoires contre 5, zones 1 002 contre
  1 028 (−26 ±35).
- **La réponse à ce qu'elle a vu** (`ai/answer.js`, réglages `ai/tuning.js`/`answer`,
  idée de l'utilisateur) : la force voulue compte des valeurs, et dix tanks face à un
  hélicoptère d'attaque pèsent plus que lui sans rien avoir pour le gérer. Une
  formation de capture, de destruction ou de siège note donc les ennemis connus autour
  de son objectif à qui aucun de ses membres ne **répond** (être dans la liste de
  menaces du type, sérieuse ou critique ; la tête d'une capture ne compte pas, elle
  prend la zone). Une escorte qui répond à ce manque vaut jusqu'au double (`prefer`) ;
  une formation qui a déjà sa force et sa taille en prend encore une (`extra`), mais
  seulement pour répondre ; le recrutement comble ce manque comme un manque de force
  (`recruit`). Dans le brouillard, ce n'est qu'un instantané, gardé le temps de la
  mémoire. Le journal le dit (« rien pour répondre à »).

  Sur 36 parties de 40 tours, les formations avec une force face à un ennemi sans
  réponse passent de 42 % à 27 % pour les captures de zones ennemies, de 56 % à 43 %
  pour les destructions. Les prises ne suivent pas : sur 72 parties, 129 contre 115,
  quand les variantes essayées (`prefer` 3, `extra` 0, `recruit` 0) vont de 102 à 108 ;
  c'est du bruit. En duel (72 parties, contre le réglage à faux), neutre : 6 victoires
  contre 3, la plus grosse armée 28 contre 35, zones 1 025 contre 1 028 (−3 ±46).
  Gardée pour des formations mieux composées, sans perte. **Attendre** d'être au
  complet avant de repartir (`wait`, au ralliement, `patience` tours au plus) existe et
  reste éteint : 109 prises sur les mêmes 72 parties. Si peu d'effet, parce que les
  formations à compléter sont rares (« Ce qu'il lui manque »). Pas encore décliné par
  tempérament (téméraire : l'unité la plus proche ; prudent : deux réponses plutôt
  qu'une).
- **La durée** : une formation se retrouve d'un tour à l'autre par la clé de son
  objectif, gardée dans la mémoire ; reprendre sa place compte un peu plus
  (`memory.stick`).
- **Le ralliement et la marche** (`ready`, `patience`, `leash`, `straggler`) : une
  formation de capture ou de destruction qui n'a pas `ready` fois sa force voulue (les
  deux tiers : autant que l'opposition) se **rallie** : sa tête tient sa position, à
  l'abri, et ses escortes viennent autour d'elle. Elle ne le fait que si elle a de quoi
  attendre : des escortes en route, ou une cible à détruire trop forte pour elle (une
  destruction seule ne va pas au suicide) ; une capture seule y va. Au bout de
  `patience` tours de ralliement, elle part avec ce qu'elle a. Assez forte, elle
  **marche au pas de son plus lent** (le membre le plus loin du but, hors des traînards
  à plus de `straggler` tours derrière les autres) : il joue d'abord, puis les autres,
  dont aucun ne finit plus de `leash` pas plus près du but que lui. Les grenadiers
  arrivent ainsi avec les tanks. L'alerte, la garde et une capture commencée, elles,
  n'attendent jamais.
- **Entrer ensemble à portée** (`together`, `ai/turn.js`) : près de sa cible, une
  formation de destruction en marche dont un membre (hors traînards) est encore à plus
  d'un tour de pouvoir la frapper **attend au bord de sa portée** : ceux qui ne la
  frappent pas ce tour-ci ne finissent pas là où elle les frapperait au tour suivant.
  Quand tous en sont à un tour, ils y entrent ensemble : la cible n'en frappe qu'un, tous
  la frappent ensuite. Face à une cible de même portée, c'est la seule façon d'approcher
  sans s'offrir une unité après l'autre. Une unité qui peut frapper frappe : le premier
  coup vaut le plus (les dégâts suivent l'intégrité). Le journal le dit (« attend au bord
  de sa portée, pour y entrer ensemble »).

  Une première version **retenait les coups** tant que la formation n'avait pas de quoi
  ôter les trois quarts de la cible, et attendait hors de portée : en duel (48 parties),
  6 ou 7 victoires contre 9 quel que soit le seuil, une IA passive ; et face à une cible
  de même portée, se tenir hors de la sienne met hors de la nôtre : l'attente ne
  finissait jamais. La version retenue, contre la même IA sans attente : 8 victoires
  contre 8, 17 contre 15 sans vainqueur, neutre. Elle agit encore peu (une à huit fois
  par partie de 60 tours) : les formations de destruction de plusieurs membres en marche
  près de leur cible sont rares.
- **Les duos** (`TUNING.squads`, `ai/squads.js`, idée de l'utilisateur) : avant le
  partage ordinaire, de petits modèles de base mènent les captures de zones ennemies
  défendues. Un capteur en bon état et deux unités qui se complètent (antichar et tank
  antiaérien d'abord, puis un tank avec un antiaérien, un antichar ou un hélicoptère,
  enfin antichar et éclaireur), à `reach` tours de la zone au plus, les escortes à
  `close` tours du capteur ; le modèle choisi est celui à qui il manque le moins face à
  ce qui est connu. Au plus un pour `per` unités de combat, et seulement où l'opposition
  ne dépasse pas `fit` fois leur force. Un duo lancé va au bout ; débordé, il recule et
  **appelle un renfort** (`trio`), puis renonce après `wait` tours d'appel. Les capteurs
  seuls partent toujours, à côté. Les mesures : « Ce qu'il lui manque, vu en jouant ».
- **Le capteur derrière son escorte, même pour frapper** (`vanguard.behind`) : la tête
  d'une capture de zone ennemie n'attaque que de derrière son escorte la plus avancée,
  sauf pour détruire sa cible.
- **Les soutiens** : chaque unité restante va vers l'objectif au meilleur rapport entre
  sa note et ses tours, sur les cases autour de lui. Une unité qui n'arrive à rien reste
  sans rôle.

Le journal dit chaque formation : son état (ralliement depuis tel tour, en marche, sans
attendre), sa tête, ses escortes, sa force et celle voulue.

Les modèles préfèrent partout la **base** de l'armée (`doc/ai.md`/"Le recrutement" :
les tanks et l'antichar), la garde comprise, pour qu'une formation ne se remplisse pas
que de spécialistes. Le recrutement comble les trous des formations
(`doc/ai.md`/"Le recrutement"), et l'attaque concentre le feu (`doc/ai.md`/"L'attaque"), et une formation de destruction
entre à portée de sa cible d'un bloc.
À trancher :
une capture seule face à une forte opposition marche encore au suicide (une infanterie
vers un QG gardé) ; la faire attendre elle aussi, sauf si elle prend sa zone ce
tour-ci, a donné moins de prises et plus de parties sans vainqueur. La **garde fixe**
et la **garde en patrouille** sont faites (la garnison, `doc/ai.md`/"Les objectifs"), et
le recrutement comble les garnisons vides (`doc/ai.md`/"Le recrutement").

## Le déplacement

Parmi les cases que le core lui ouvre (`core/movement.js`/`reachableCells`), l'unité
cherche à la fois à avancer et à se mettre **à l'abri** (`ai/tuning.js`/`shelter`) :

1. **Abîmée** (`repairBelow` d'intégrité au plus), si une zone libre à sa portée la
   répare (à elle ou à un allié, qui répare sa classe, et sa faction de quoi payer une
   tranche), elle y va : la question ne se pose pas. Jamais sur une zone qui recrute,
   qu'il ne faut pas bloquer. Seule exception : une unité qui capture et peut atteindre
   sa zone ce tour-ci.
   **À court de munitions** (voir « Le réapprovisionnement »), si une source est à sa
   portée ce tour-ci, elle s'y arrête en passant, sous les mêmes exceptions : la moins
   exposée, puis celle qui la laisse le plus près de ses buts.
2. Sinon, parmi les cases d'où il lui reste le moins de chemin jusqu'au plus proche de
   ses buts (`ai/reach.js`/`goalField`, un champ calculé depuis les buts), à `slack`
   points de mouvement près, elle prend la **moins exposée** : ce que les ennemis
   connus (vus ou retenus) pourront y frapper au prochain tour, pesé par ce qu'elle
   craint d'eux, réduit par le couvert du sol, et plus encore (`hidden`) si elle peut
   s'y cacher. Elle préfère donc finir un peu moins loin que sous le feu, et peut rester
   où elle est si avancer l'expose. Une case qui atteint un but ne se troque que contre
   une autre qui l'atteint : une unité qui capture va sur sa zone, même sous le feu.
3. À exposition égale : le moins de chemin, puis le **meilleur couvert** (une case où
   elle peut se cacher compte `hideBonus` de plus), puis la moins chère.

En alerte rouge, elle **fonce** : ni réparation, ni réapprovisionnement, ni abri, le
moins de chemin d'abord.

Elle ne finit jamais sur une zone qui recrute, à elle ou à un allié, même si c'est un
but, et en part si elle y est (« Laisser libres les zones qui recrutent »).

Se cacher, pour l'IA : le brouillard, une unité de surface, un sol qui cache, aucun
ennemi connu ni aucune zone ennemie sur la case ou à côté ; elle ne peut pas savoir ce
que voit l'ennemi, que le core regarde aussi (`core/stealth.js`/`canConceal`). Sans
but, une unité ne bouge que pour être moins exposée. Sur la zone qu'elle doit prendre,
elle capture. Un déplacement interrompu (une unité repérée en chemin) en reste là pour
ce tour. Le journal dit les déplacements « à l'abri » (la case qui avançait le plus
était plus exposée), ceux « pour s'y faire réparer » et ceux « pour s'y
réapprovisionner ».

### Saisir au passage

`ai/snatch.js`, réglages `ai/tuning.js`/`snatch`, idée de l'utilisateur : un objectif se
réévalue souvent. Au moment de jouer, sur l'état du moment (après les attaques du tour,
et non au début comme le plan), un capteur regarde les zones neutres ou ennemies qu'il
peut atteindre ce tour-ci. S'il n'atteint pas celle qu'il vise, et qu'une autre est assez
sûre (`safety`), il fonce sur elle plutôt que d'avancer ou de frapper. Une garde, une
alerte ou une capture commencée ne lâchent rien ; une zone qu'un autre capteur atteint
aussi ce tour-ci lui est laissée. Le journal le dit (« change d'avis »).

La sûreté compare sa valeur à ce qui peut le frapper **le temps de la prendre**, moins
mes unités qui se battent à deux pas de la zone. **La menace fantôme** (autre idée de
l'utilisateur) s'y ajoute dans le brouillard, autour d'une zone ennemie : `phantom` de
valeur, à proportion des cases à `around` pas que la faction ne voit pas. Sans elle,
l'IA croyait faciles des zones où elle ne voyait personne : au carrefour et sur pic
royal, 62 des 76 coups reçus par ces capteurs venaient d'unités qu'elle ne voyait pas, et
aucun hors du brouillard. Sur 36 parties de 40 tours :

| Saisies | Zones neutres prises | Zones ennemies prises | Toutes les zones ennemies prises |
|---|---|---|---|
| sûreté à un tour | 161 sur 171 | 14 sur 55 | 66 |
| et le temps de la prise, et le fantôme | 151 sur 161 | 9 sur 18 | 74 |

(Sans saisie : 68.) En duel (72 parties, contre le réglage à faux), neutre : 6 victoires
contre 7, zones 1 004 contre 1 033 (−29 ±38), armées en somme +36 746 ±43 202.

**La saisie et l'avant-garde ensemble** (« Les formations »), en duel contre l'IA sans
l'une ni l'autre : 6 victoires contre 5, la plus grosse armée 32 fois contre 29, zones
1 044 contre 1 013 (+31 ±33), armées en somme +67 572 ±47 441. Le seul écart net est au
carrefour (zones +27 ±13, armées +30 143 ±12 300) ; sur six cartes, une seule peut l'être
par hasard. Gardées toutes les deux : plus de zones ennemies prises (74 contre 54), sans
perte prouvée, et un jeu plus proche de celui d'un joueur.

### Laisser libres les zones qui recrutent

`ai/clear.js`, réglage `clearZones` (faux : l'ancienne règle, pour le duel). Une unité
posée sur une zone qui recrute l'empêche de recruter. Sur une demande de l'utilisateur,
reprise de l'ancienne IA, aucune n'y finit son tour pour une raison ordinaire : trajet,
garde, soutien, abri, réparation ou réapprovisionnement. Elle peut la traverser. La
règle vaut aussi pour les zones d'un allié.

- **Les buts** : une telle zone n'en est jamais un. Auparavant, elle pouvait l'être :
  garder l'aéroport donne pour buts les quatre cases autour, dont parfois le port.
- **Déjà dessus**, l'unité part, même si elle ne peut pas avancer (« pour libérer la
  zone qui recrute », au journal). Elle ne tire de là sans bouger que si elle n'a de
  coup à porter de nulle part ailleurs : une artillerie, par exemple.
- **À sec, en dernier recours** : une unité qui ne peut plus rien y va si aucune autre
  source n'est à sa portée. Sans cela, un avion sans munitions resterait perdu, seuls
  l'aéroport et quelques unités le réapprovisionnant.
- **Menacée**, quand un ennemi connu peut la frapper ou la capturer à son prochain tour
  (`threatsOn`), la zone recrute au plus vite : à défaut de mieux, le capteur le moins
  cher, sinon l'unité armée la moins chère. Cette recrue la protège, puisque c'est elle
  qu'on vise (`doc/rules.md`/"Les zones"), et les unités fortes vont frapper l'attaquant.
- **Le bouclier** (`shieldsOf`), seul cas où une unité s'y pose exprès : la zone est
  menacée, la faction n'a de quoi payer aucune recrue, et l'unité ne peut frapper aucun
  des attaquants.

Sur 80 tours par carte (revenu 100, avec et sans brouillard), les zones qui recrutent
occupées au moment de recruter passent de 24 % à 2 % sur l'archipel et de 22 % à 2 % aux
cols ; elles restent à 4 % sur pic royal. Ce qui reste est surtout une capture en cours.
L'archipel ne se fige plus, à aucun des six revenus essayés.

En duel (72 parties) contre la même IA sans la règle : 5 victoires partout, la plus
grosse armée 33 fois contre 29, zones 1 042 contre 982. L'écart de zones (+60, marge
d'erreur ±36) ne prouve pas un gain d'ensemble. Il vient de l'archipel (144 contre 96,
+48 ±20) ; ailleurs, les zones sont à égalité. Aux cols, son armée est plus petite (la
plus grosse 3 fois contre 9), sans que l'écart dépasse nettement la marge (−20 155
±16 688). **Retenue** : elle empêche les parties de se figer, et ne coûte rien de
prouvé.

## Le réapprovisionnement

`ai/supply.js`, réglages `ai/tuning.js`/`supply`. Il n'y a pas de carburant : seules
les munitions de l'arme principale s'épuisent, et une unité est réapprovisionnée au
début du tour de sa faction, sur une zone à elle ou alliée qui sert sa classe, ou à côté
(jamais en diagonale) d'une unité de sa faction ou alliée qui la sert
(`doc/rules.md`). L'ancienne IA (le dossier parent) faisait de même, au seuil de 20 %.

Deux besoins, parce qu'ils ne demandent pas la même chose :

- **À court** : la jauge à `low` (20 %) ou moins, ou vide pour une unité qui a une
  arme secondaire, laquelle ne coûte rien : elle se bat encore. Elle se réapprovisionne
  **en passant**, si une source est à sa portée ce tour-ci (« Le déplacement »), sans
  quitter son rôle.
- **À sec, sans arme secondaire** (`stranded`) : elle ne peut plus rien. **Avant toute
  affectation**, elle quitte son rôle (le rôle « réapprovisionnement ») et va à la
  source libre la plus proche, même loin : celle qu'elle atteint au plus tôt, puis la
  moins chère. Une zone qui recrute ne sert qu'en dernier recours (« Laisser libres les
  zones qui recrutent »). Une source **libre** : aucune autre unité connue
  n'y est. Une par unité : deux unités à sec ne visent pas la même. Sans source libre à
  sa portée, elle reste dans le partage, où elle peut encore garder une zone.

`enabled` à faux, elle ignore ses munitions : le duel s'en sert pour mesurer ce que le
réapprovisionnement apporte (`node tools/ai-duel.js --old supply.enabled=false`).
Mesuré sur 24 parties de l'IA contre elle-même (les quatre cartes classiques, avec et
sans brouillard, revenus 50, 100 et 200) : les tours passés à sec par une unité sans
arme secondaire tombent de 473 à 218, ceux des avions de 10 % à 4 %, et un séjour à sec
dure 2 tours en médiane au lieu de 4. En duel (48 parties), 5 victoires de chaque côté,
mais un peu plus d'armée (+4 % en somme) et de zones (398 contre 386) pour l'IA qui se
réapprovisionne. S'arrêter en passant dès 20 % (plutôt qu'à sec seulement) ne coûte
rien.
Avec le génie (environ un par faction et par partie, 45 sur 24 parties) : 127 tours à
sec au lieu de 218, 13 morts à sec au lieu de 37 ; il finit son tour à côté de sa cible
une fois sur deux, en retrait sinon. Mais en duel contre la même IA sans génie, 4
victoires contre 6, un peu moins d'armée (−3 % en somme) et de zones (381 contre 410) :
500 qui ne se battent pas. Contre l'IA qui ignore ses munitions, 3 victoires contre 5,
mais +9 % d'armée et 398 zones contre 393. À revoir quand l'armée ne penchera plus vers
les avions, qui sont ceux qui en profitent le plus (« Ce qu'il lui manque »).

**Les unités de soutien** (`isSupplier` : elles réapprovisionnent, sans arme
principale ; le génie, et plus tard le remorqueur et le porte-avions) vont au-devant
des unités à court :

- **leur cible** (`supplyTarget`), après les unités à sec et avant toute autre
  affectation : une des siennes ou une alliée qu'elle voit, d'une classe qu'elle sert,
  qui a des munitions à manquer et n'est pas déjà sur une zone qui la sert ; la
  meilleure valeur × urgence ÷ tours pour venir à côté d'elle. L'urgence vaut `follow`
  pour une unité pleine (la suivre, pour être là quand il faudra), plus `urgency` × la
  part de sa jauge qui manque : les plus à court, puis les plus chères. Une unité
  servie par un seul soutien. Sans personne à servir, elle reste dans le partage ;
- **elles jouent en dernier**, et visent les cases à côté de leur cible là où
  celle-ci a fini son tour (ce que faisait l'ancienne IA, qui les faisait jouer après
  les autres) ;
- **à l'abri** : une unité de soutien ne finit pas où les ennemis qui peuvent la
  frapper au prochain tour pèsent plus de `exposure` fois sa valeur
  (`ai/attack.js`/`exposureAt`) ; sans case assez sûre, la moins exposée. L'ancienne
  IA les mettait parfois en danger : ici, elle reste en retrait, et les unités à court
  viennent aussi à elle (une case à côté d'elle est une source).

## L'attaque

**Éclairer d'abord, frapper ensuite** (`ai/tuning.js`/`scoutFirst`) : dans le
brouillard, les patrouilles (`doc/ai.md`/"Les objectifs", la garnison) qui n'ont aucune
attaque en vue vont à leur poste AVANT les attaques ; puis la faction regarde à
nouveau ce qu'elle voit, et ce qu'elles ont révélé devient une cible pour toutes (une
artillerie restée en place tire dessus). Seules les cibles changent : le reste du plan
tient. Le journal le dit (« Éclairé avant de frapper : … »).

Duel dans le brouillard seulement (48 parties, six revenus), contre la même IA qui
n'éclaire pas d'abord : 3 victoires contre 1, 23 contre 21 sans vainqueur. Une première
version faisait partir d'abord tous les types qui voient loin, éclaireurs et chasseurs
compris, vers leurs buts : 4 victoires contre 0, mais 18 contre 26 sans vainqueur ;
partis les premiers vers l'inconnu, ils s'exposaient. Une patrouille, elle, reste
près de sa zone, à un poste choisi pour voir.

Pour chaque unité, toutes les cases que le core lui ouvre (la sienne seule pour une
arme qui ne tire pas après un déplacement), et sur chacune, chaque ennemi vu à portée,
par la prévision exacte du core (`core/combat.js`/`forecast`, celle que le joueur
entend) : l'unité y est posée sur une copie de l'état qui ne sert qu'à prévoir. Sa
**valeur**, en part de coût (`ai/tuning.js`/`attack`) : les dégâts infligés rapportés
au coût de la cible, plus un bonus si elle est détruite (`lethal`), moins la riposte
rapportée au coût de l'attaquant (`riposte`). Écartée sous `minDamage` de dégâts ou à
une valeur nulle : un fantassin ne frappe pas un char qui le lui rendrait au double.
Frapper l'unité qui capture une zone en **alerte** vaut en plus une part de la zone
(`alert.strike` × sa valeur × sa proximité de ma base, à proportion des dégâts) :
chaque point de dégâts ôte un point à sa capture, la détruire vide la jauge.
À valeur égale, la case la moins **exposée** (la somme des ennemis qui pourront la
frapper au tour suivant, pesés par ses menaces), puis la moins chère.

**Concentrer le feu** (`attack.focus`). Seule, chaque attaque éparpillerait les coups :
une cible déjà abîmée rapporte moins (les dégâts sont plafonnés par ce qu'il lui reste)
qu'une cible fraîche. Avant chaque attaque, l'IA estime donc, pour chaque cible, les
meilleurs dégâts que chacune de ses unités encore libres peut lui faire ce tour-ci
(`ai/attack.js`/`strikeDamages`, une estimation : deux unités ne frapperont pas
forcément de la même case). Un coup sur une cible que les autres pourront achever vaut
`attack.focus` de plus, en part de ses dégâts ; le coup qui détruit a déjà son bonus
(`lethal`). L'ordre se fait seul : les tirs sans riposte valent le plus, ils frappent
d'abord, et les attaques au contact suivent contre une cible affaiblie, qui riposte
moins. Le journal le dit (« pour l'achever à plusieurs »).

En duel contre une IA qui ne concentre pas (48 parties, `--incomes 50,100,200`), aucun
poids ne se détache : 6 victoires contre 7 à 0,5 (19 contre 16 sans vainqueur), 7
contre 4 à 1 (15 contre 22), 6 contre 9 à 0,25 (18 contre 15). La raison se lit au
journal : sur 60 tours, 13 attaques concentrées sur 123 à la plaine, 22 sur 127 aux
cols, 6 sur 142 au carrefour, et une sur deux environ aboutit (les autres unités
frappent ailleurs, ou d'une case déjà prise). Les unités arrivent encore rarement
ensemble à portée d'une même cible : la concentration comptera quand les formations
marcheront et frapperont ensemble. Gardée à 0,5.

Les rôles décident qui frappe : une unité qui peut **capturer** ce tour-ci capture
plutôt ; une **garde** ne frappe que depuis la zone qu'elle garde, ou l'un des ennemis
qui la menacent, sans quitter son poste pour une proie sans rapport ; une unité
appelée par une **alerte** ne frappe que les ennemis autour de la zone. Une unité dont le
déplacement tourne court (une unité cachée repérée en chemin) ne retente pas sa chance
ce tour-ci.

**Le tir sur zone** (`ai/attack.js`/`bestZoneAttack`, `zoneValue`) : une zone ennemie
vue, sans unité ennemie dessus, se frappe par la prévision du core
(`core/combat.js`/`zoneForecast`), dans la même file que les attaques d'unités, à
valeur comparable, mais seulement dans trois cas, la réparation effaçant sinon les
dégâts (`TUNING.siege`) :

- pour le **siège** de sa formation : `strike` × la valeur de la zone × les dégâts sur
  100 ;
- pour la **raser** ce tour-ci (elle devient neutre), de n'importe quelle unité :
  `raze` × sa valeur ;
- pour **achever une capture** : mon unité qui capture, posée sur la zone et pas
  encore jouée, la prend ce tour-ci grâce au tir, et ne le pouvait pas avant : `open` ×
  sa valeur. Les attaques jouent avant les captures : le tir baisse le seuil, puis
  l'infanterie conclut.

Le journal dit pourquoi (« attaque base rouge en I - 1 depuis K - 2, pour le siège : 45
de dégâts (41 restants) »). Une garde ne frappe une zone que depuis la sienne, une
unité d'alerte jamais.

Pas encore : compter qu'une cible sur une zone alliée sera réparée,
concentrer plusieurs unités sur une même cible exprès (elles s'y retrouvent quand c'est
la meilleure attaque à chaque fois), ni préférer une case d'attaque qui couvre ou
cache.

## Le recrutement

`ai/recruit.js`, à la fin de son tour, une fois ses unités parties, par le geste du
core (`core/turn.js`/`recruitUnit`). Les réglages : `ai/tuning.js`/`recruit`.

**Le tableau général** (`recruit.groups`) range chaque type d'unité dans un groupe, son
rôle dans l'armée : capture, reconnaissance, base, tir indirect, antiaérien, aérien,
naval, soutien (le génie, sans part dans la doctrine). La **base** (`basic`, d'après la catégorie « basic » de l'ancienne IA de
l'utilisateur) : le tank léger, le tank lourd, la machine de guerre et l'antichar. Des
unités qui servent partout, un contre absolu à la capture, jamais un mauvais achat ;
elles ne peuvent rien contre les avions et presque rien contre les navires, mais ce
n'est pas leur rôle. Les tanks lourds tiennent à peu près face à un hélicoptère, et
l'antichar écrase les tanks. L'hélicoptère d'attaque, très polyvalent, n'y est pas :
l'IA apprend d'elle-même à en déployer beaucoup. Les types dont l'IA ne sait pas encore se servir (`recruit.notYet` : les
transports, le remorqueur, le porte-avions) ne sont jamais recrutés. Une vérification veut que
chaque type du contenu soit dans l'un ou dans l'autre : un type ajouté au contenu doit y
trouver sa place. **Un type peut être de plusieurs groupes** (les navires, plus bas) :
il compte pour chacun à parts égales dans la doctrine, son besoin de doctrine est le plus
fort manque de ses groupes (`recruit.bestGroup`), et un modèle de formation l'admet par
le mieux placé de ses groupes. À la moyenne des leurs, l'antichar, alors de la base et
du tir indirect, restait sous zéro dès que le tir indirect tenait sa part, ce qui lui
coupait aussi les formations : une recrue par faction en 60 tours sur pic royal, pour
l'une des meilleures unités terrestres.

**L'antichar est de la base seule**, plus du tir indirect (choix de l'utilisateur,
d'après la mesure). Dans le tir indirect, la qualité ne garde qu'un type, celui qui
coûte le plus près de son budget : à un revenu de 700 environ, l'antichar (1 100), jamais
le lance-roquettes (1 500), aucun en 60 tours sur pic royal ni sur mondialisation, là où
un joueur en veut un ou deux par secteur. Donner plus de part au tir indirect n'ajoutait
que des antichars. Hors du groupe, le lance-roquettes ne concourt qu'avec l'artillerie :
sur pic royal, en fin de partie (tours 26 à 60, par faction et par partie), 0,6
lance-roquettes et 0,8 artillerie au lieu de 0 et 0, l'antichar de 1,4 à 0,8 (il reste
la première valeur de l'armée en vie). En duel contre l'antichar des deux groupes (72
parties, les cinq cartes du banc et mondialisation, revenus 50, 100, 200) : 4 victoires
contre 2, la plus grosse armée 31 fois de chaque côté, 967 zones contre 976 : neutre.

**Les navires servent aussi leur rôle.** Tous sont du groupe naval, et chacun, en plus,
de celui qu'il tient dans l'armée : le croiseur, excellent antiaérien et éclaireur, de
l'antiaérien et de la reconnaissance ; le sous-marin, de la reconnaissance ; le
cuirassé, la terreur des unités terrestres (portée 3 à 5, même après avoir bougé), et
le patrouilleur, du tir indirect. Le destroyer et la corvette, l'anti-navire, restent
du seul naval : le destroyer vient par la riposte, contre le croiseur et le cuirassé
qui le craignent. Avec le seul groupe naval, la marine ne se recrutait presque pas :
une doctrine de 10 % de l'armée, aucun modèle de formation qui l'admette, une riposte
presque nulle, et la qualité, qui la comparait tout entière à un seul rôle, écartait
la corvette bon marché. En fin de partie (`tools/ai-recruits.js`, tours 26 à 60, par
faction et par partie), l'archipel passe de 0,2 croiseur et 0,9 patrouilleur à 2,7 et
2,0 ; mondialisation, dont les ports ne se prennent que tard (0,8 par faction au tour
60), d'aucun navire à 0,4 croiseur, 0,1 sous-marin et 0,1 patrouilleur ; pic royal, sans
mer, ne change pas. Le cuirassé reste presque absent : à 2 000, au-delà du budget de
la qualité. En duel contre le seul groupe naval (72 parties : les cinq cartes du banc
et mondialisation, revenus 50, 100, 200) : 3 victoires partout, la plus grosse armée
dans 30 parties sans vainqueur contre 32, 994 zones contre 979, dont 110 contre 98 sur
l'archipel.

**Le besoin** de chaque type pèse ensemble :

- **la doctrine** (`recruit.doctrine`) : la part de l'armée, en valeur, que vise son
  groupe, ramenée aux groupes que la faction peut recruter (toutes ses zones
  ensemble), moins celle qu'il tient déjà. Une armée moyenne, qui ne se laisse pas
  surprendre. Ramenée autrefois aux seuls groupes de la zone : à un aéroport, qui ne
  propose que des avions, l'aérien visait toute l'armée ;
- **la riposte** : les ennemis connus (vus ou retenus) dont il figure dans les listes
  de menaces (critique plus que sérieuse), chacun à sa part de l'armée ennemie et à ce
  qu'il reste à contrer de lui (sa valeur face à celle de mes unités dans ses listes),
  **rapportée au prix** (`recruit.perPrice` ÷ le coût du type) : à menace égale, le
  moins cher répond mieux. Une armée taillée contre l'ennemi. Sans le prix, le
  bombardier, que presque toutes les unités terrestres craignent critiquement,
  l'emportait sur l'hélicoptère d'attaque, à moins de la moitié de son prix.
  Essayé et écarté : diviser par une puissance du coût plus faible (sa racine, ou
  moins), pour que le grenadier ne réponde plus quatre fois mieux qu'un antichar à un
  tank. Sur pic royal, les grenadiers ne baissent pas : ce qui les porte est le
  groupe capture (sa doctrine et le manque de capteurs, que la fragilité de
  l'infanterie entretient), et la riposte ne choisit qu'entre ses membres. Le motard
  prenait leur place, l'infanterie disparaissait (2 recrues au lieu de 36 en fin de
  partie, sur six parties) et le tank lourd reculait (81 au lieu de 109) ;
- **`recruit.specialize`** tient la balance entre les deux : 0 une armée moyenne, 1
  une armée spécialisée. C'est le cœur du recrutement ;
- **la base** (`recruit.basic`) : un besoin imposé en toute circonstance aux unités
  de la base, quoi que disent la riposte et le reste, qui croît jusqu'au tour
  `basic.turns` (les premiers tours vont aux capteurs), comme le bonus de l'ancienne
  IA ;
- **le manque de capteurs** (`recruit.capture`), tant qu'elle en a moins que de zones
  à prendre (au plus `recruit.capturers`) ;
- **les trous des formations** (`recruit.fill`, `fillKinds`) : à chaque
  formation qui n'a ni sa force voulue ni toute sa taille, sa part
  des notes de ces formations, la part de force qui lui manque, divisée par les tours de
  la recrue pour rejoindre sa tête (rien si elle n'y arrive pas ; en cases autrefois,
  moitié moins à 8 pas : 10 victoires partout sur 96 parties de duel), pour les types que son
  modèle admet en escorte (le préféré d'abord). Seulement pour un groupe qui ne tient pas
  encore sa part de la doctrine : les formations choisissent dans l'armée voulue, sans
  la déformer. Une recrue comble d'autant le trou de sa formation pour la suivante ;
- **les garnisons vides** (`recruit.garrison`, `ai/recruit.js`/`vacanciesOf`) : celles
  qui mériteraient une garnison et n'ont personne ce tour-ci. Pour une garde fixe, ou
  une patrouille dans le brouillard, la mieux notée de celles qu'elle peut tenir, à sa
  note (rapportée à `garrison.value`) divisée par les tours de la recrue pour y
  arriver. Une garde fixe seulement si elle tient dans la part de l'armée permise aux
  garnisons, recrue comprise ; une patrouille, hors de cette part, à proportion du prix
  de la moins chère que la faction peut recruter : on patrouille d'abord avec ce qui
  est abordable, l'éclaireur. Pas plus que les formations, elles ne déforment l'armée :
  rien pour un groupe qui tient déjà sa part de la doctrine. Une recrue tient la
  garnison (le journal : « pour la garnison en … ») plutôt qu'elle ne comble une
  formation quand c'est son plus fort besoin des deux, et la garnison n'est plus vide
  pour la suivante ;
  en duel (48 parties), neutre : 4 victoires contre 5 face à la même IA qui ne comble
  pas ses garnisons, 5 contre 5 au double du poids, 4 contre 6 face à l'IA d'avant (les
  trois patrouilles d'origine). Mais les patrouilles ont lieu : sur 40 tours dans le
  brouillard, 34 aux cols, 49 au carrefour, 25 à l'archipel (dont 10 d'un croiseur),
  contre une poignée avant ;
- **le soutien** (`recruit.supply`), pour une unité de soutien (le génie, « Le
  réapprovisionnement ») : `need` × la part de l'armée, en valeur, qui manque de
  munitions loin d'une source qu'il sert (à `far` tours au moins, ou hors d'atteinte),
  chaque unité comptée à la part vide de sa jauge, divisée par 1 + les génies déjà là
  (l'ancienne IA divisait par deux dès le premier). Sans ce besoin, il ne se recrute
  pas : sinon, un besoin nul passerait devant les besoins négatifs des autres, et il
  deviendrait un achat par défaut ;
- **la qualité** (`recruit.quality`) : dans chaque rôle, la meilleure unité que la
  faction a les moyens d'entretenir (`ai/recruit.js`/`fitOf`). L'adéquation d'un type
  culmine pour un coût de `turns` (1,5) tours de revenu, le budget ; en dessous, à
  proportion de son coût, une unité plus faible que ce qu'elle pourrait s'offrir ;
  au-dessus, au carré (`beyond`) du budget sur son coût, une unité qu'elle n'a pas les
  moyens de renouveler. Un type perd `need` (0,6) fois l'écart entre son adéquation et
  celle du meilleur de son groupe : la qualité choisit QUELLE unité d'un rôle, jamais
  QUEL rôle. L'armée progresse ainsi avec le revenu : dans le tir indirect,
  l'artillerie, puis le lance-roquettes ; dans la base, le tank léger, puis l'antichar
  et le tank lourd, la
  machine de guerre seulement dans l'aisance (un revenu de 1 070). L'ancienne IA
  partait du coût ÷ 200 et n'achetait que ce qu'elle pouvait payer. Ajoutée au besoin
  sans rapport au rôle, proportionnelle au prix, elle gonflait toutes les unités chères :
  la machine de guerre en tête de presque toutes les décisions, l'aéroport épargnant
  sans cesse pour le bombardier ;
- **la vitesse** (`recruit.speed`), pour une unité qui capture, tant qu'il manque des
  capteurs : s'étendre vite, comme un joueur qui lance ses unités rapides vers les
  zones à portée en début de partie. Pour chaque capteur que propose la zone, sa
  meilleure capture **neutre**, la valeur de la zone (moins ce qu'elle perd en
  territoire ennemi) divisée par 1 + `delay` (0,3) fois ses tours de route au-delà de
  `grace` (2) ; il perd `need` (0,5) fois ce qui lui manque pour y arriver aussi vite
  que le plus rapide des capteurs de la zone **sur la même cible**, à proportion du
  manque de capteurs (`scarce`). Un motard plutôt qu'un grenadier quand les zones sont
  loin ; un commando quand l'eau est le plus court chemin. Sans l'opposition :
  s'étendre, c'est prendre le risque. Chaque garde-fou vient d'un essai :
  - comparer la meilleure cible de chacun, et non la même, pénalisait le grenadier qui
    seul passe la montagne vers un aéroport de pic royal, contre un motard qui file
    vers une ville ;
  - les zones ennemies comptées aussi, le motard envahissait la fin de partie de pic
    royal (10,8 par faction au lieu de 1,4) : prendre chez l'ennemi se fait en
    formation, au pas de la plus lente ;
  - sans marge, le motard remplaçait le grenadier, plus solide, même pour les villes à
    un ou deux tours : pic royal perdait en duel (263 zones contre 308) ;
  - sans le manque de capteurs, il le remplaçait jusqu'en fin de partie : les cols
    perdaient (87 contre 105), et la plus grosse armée penchait vers l'IA sans vitesse
    (8 contre 17).

  Sur mondialisation, où chaque zone neutre est à sept ou huit tours de grenadier
  derrière les ponts de mer, le motard passe de 0,7 à 1,8 recrue par faction aux tours
  1 à 10 et prend la plupart des bases et des aéroports ; 15 ports sur 24 tombent en
  40 tours au lieu de 10. Pic royal ne bouge presque pas. En duel contre la même IA
  sans vitesse (72 parties, les cinq cartes du banc et mondialisation, revenus 50,
  100, 200) : 4 victoires contre 3, la plus grosse armée dans 32 parties sans
  vainqueur contre 29, et 322 zones contre 256 sur mondialisation, les autres cartes à
  égalité. À un besoin de 1, le carrefour perdait (158 contre 178) ;
- moins **la part que le type tient déjà** (`recruit.variety`), pour varier dans un
  même groupe.

**Où et quoi** : la faction classe **toutes zones ensemble** (`recruit.together`) ce
que propose chacune de ses zones qui recrutent, du plus fort besoin au moindre (à besoin
égal, le moins cher, puis la zone la plus proche d'un ennemi connu), en laissant les
types qui n'atteindraient rien depuis leur zone (un navire dans un port fermé) et ceux
dont le besoin ne dépasse pas `recruit.minNeed` (0) : sans ce seuil, chaque zone
achetait son meilleur type dès qu'elle en avait les fonds, même quand l'armée n'en
voulait pas, et l'aéroport dépensait tout ce que la base laissait. Elle s'arrête au
premier achat qu'elle peut payer, ou payer bientôt :

- dans ses fonds, elle le recrute, et sa zone sort du classement pour la recrue
  suivante (une zone recrute une fois par tour) ;
- hors de ses fonds, mais à `recruit.saveTurns` tours de revenu au plus, elle
  **épargne** pour lui, et ne recrute plus rien ce tour-ci, mais seulement s'il
  **domine** : un besoin d'au moins `recruit.saveDominance` (2) fois celui de la
  meilleure recrue payable tout de suite, dans n'importe quelle zone. Sinon, elle prend
  celle-ci. Le prix freine ainsi les unités chères, sans renoncer à un tank lourd quand
  il le faut (l'ancienne IA n'épargnait jamais : sans épargne du tout, les unités
  lourdes disparaissent). Mais une unité moins bonne **du même rôle** (un groupe du
  premier choix) ne compte pas comme recrue payable (`recruit.saveForRole`) : elle
  attend son tank lourd plutôt que d'acheter un tank léger, comme un joueur ; la
  dominance ne joue que contre un autre rôle. Sans cette règle, les besoins des unités
  d'un même rôle, presque égaux, ne dominaient jamais du double, et le tank léger,
  toujours payable, passait devant le tank lourd voulu (premier choix 108 fois, pris 12
  fois, au milieu de partie sur pic royal) ;
- trop cher même ainsi, elle passe au suivant.

**La réserve** (`recruit.reserve`, `ai/recruit.js`/`reserveOf`). Toutes zones ensemble,
la zone au plus fort besoin dépense d'abord : la base achetait son tank lourd, et
l'aéroport, dont le premier choix était un bombardier, « épargnait » ensuite des fonds
déjà vides, d'un tour à l'autre. La réserve garde sa part au premier choix d'une **autre
zone** que celle du premier choix de la faction, s'il est payable dans `saveTurns` tours
de revenu et que son besoin vaut au moins `share` (la moitié) de celui du premier : son
prix s'il est dans les fonds (il sera pris ce tour-ci), sinon ce qui manquera après un
tour de revenu, dans la limite des fonds ; les autres zones ne dépensent que ce qui
dépasse. C'est la confiscation de l'ancienne IA de l'utilisateur (une part du revenu
mise de côté au début du tour, rendue ensuite), mais **ciblée** (pour une recrue voulue,
dans une zone) et **mesurée** (ce qu'il faut, quand il le faut) ; elle tombe d'elle-même
si le premier choix de la zone change. En fin de partie (tours 26 à 60, par faction et
par partie), le lance-roquettes passe de 0,6 à 0,8 sur pic royal et de 0,1 à 0,4 sur
mondialisation ; l'archipel, de 3,8 à 5,6 croiseurs et de 2,1 à 2,9 patrouilleurs. En
duel contre la même IA sans réserve (72 parties, les cinq cartes du banc et
mondialisation, revenus 50, 100, 200) : 2 victoires partout, la plus grosse armée dans 39
parties sans vainqueur contre 29, 996 zones contre 967 (mondialisation 300 contre 271).

Le bombardier et le cuirassé restent rares : la réserve ne sert qu'un premier choix, et
la qualité les en écarte (au-dessus du budget, `quality.beyond`). Essayés et écartés
pour eux :

- **le budget de la qualité porté aux fonds en main**, s'ils dépassent 1,5 tour de
  revenu : les grosses unités viennent (1,0 bombardier sur pic royal), mais la machine
  de guerre aussi, de 0,1 à 2,1 sur pic royal et de 0,5 à 2,0 sur mondialisation : le
  prix seul ne distingue pas un cuirassé d'une machine de guerre ;
- **la riposte renforcée contre un ennemi qui ne peut pas blesser la recrue** (19 des 22
  unités qui craignent le bombardier ne le peuvent pas, 11 sur 20 pour le cuirassé, 2
  sur 13 pour la machine de guerre) : la riposte pèse trop peu face à la qualité ; même
  onze fois plus forte, aucun cuirassé, et l'artillerie monte ;
- **la pénalité au-dessus du budget à proportion de la vulnérabilité** (la part de
  l'armée ennemie connue qui peut blesser la recrue : on ne remplace pas ce qu'on ne
  perd pas) : 0,3 bombardier sur pic royal, 0,1 cuirassé sur mondialisation, mais
  l'intercepteur, que l'armée de terre ne touche pas, évince l'hélicoptère d'attaque
  (de 4,0 à 1,5 sur mondialisation), alors qu'il ne peut rien contre elle ; avec la
  réserve, en duel contre la réserve seule : neutre (984 zones partout, mondialisation
  276 contre 309) ;
- **la pénalité au-dessus du budget allégée par l'efficacité** : ce que la recrue fait à
  l'armée ennemie connue (chaque ennemi à sa valeur et aux dégâts de base de la
  meilleure arme, sur 100), fois ce que celle-ci ne peut pas lui faire ; l'intercepteur,
  qui égratigne les tanks, n'en profite plus. Mais les grosses unités ne viennent guère
  plus (0,6 bombardier sur pic royal, 0,3 cuirassé sur l'archipel, 0,2 sur
  mondialisation), et elles coûtent ce qui manque ailleurs : en duel contre la réserve
  seule (72 parties, réserve au quart), 3 victoires partout, la plus grosse armée 29
  contre 37, 928 zones contre 1 032 (pic royal 274 contre 305, mondialisation 256
  contre 317). Les grosses unités rares ne sont donc pas, ou pas seulement, une erreur
  de la qualité : tant que l'IA n'attaque pas les zones ennemies et ne sait pas mener
  une unité précieuse à l'abri, un bombardier vaut moins pour elle que trois
  hélicoptères.

**Le minimum** (`recruit.floor`, idée de l'utilisateur). Après les recrues du tour,
chaque zone qui n'a rien recruté, parce qu'elle épargne ou que rien n'y est assez voulu,
recrute au moins l'unité qui capture la moins chère qu'elle offre (l'infanterie en base,
150) : c'est le geste minimal d'un joueur. Ce surplus bon marché n'est vital nulle part,
et nourrit les captures discrètes. `"always"` : toujours ; `"patient"` : seulement s'il
ne retarde pas d'un tour l'achat épargné (`delaysSaving`) ni n'entame la réserve ;
`null` : jamais. Le journal le dit : « recrute infanterie pour 150, le minimum, faute
d'autre recrue ici ce tour-ci ». Avant lui, les bases épargnaient ou ne recrutaient
rien de 30 % (pic royal, mondialisation) à 50 % (la plaine) des tours.

En duel (72 parties) contre la même IA sans minimum : `patient` 5 victoires contre 4,
la plus grosse armée 39 fois contre 24, zones 1 027 contre 949 ; `always` 6 victoires
contre 4, armées 31 partout, zones 1 099 contre 885 (pic royal 329 contre 253,
mondialisation 343 contre 254). `always` contre `patient` : 5 victoires contre 3,
zones 1 062 contre 956, mais la plus grosse armée 27 fois contre 37. **`always` est
retenu** : les zones et les victoires d'abord ; l'infanterie de plus prend des zones
que l'épargne ne prenait pas. Dans le brouillard, sur quatre parties de 40 tours, de 18
à 84 recrues au minimum par partie, et les captures discrètes passent de 8 à 13 sur
mondialisation.

**Le siège au recrutement** (`recruit.siege`, **éteint** : `need` 0, chantier clos). L'IA n'achète
presque jamais d'unité de siège : sur des parties de 40 tours (revenu 100), 2 à 7
artilleries sur 110 à 280 recrues, ni lance-roquettes, ni cuirassé, ni bombardier ;
ses sièges, menés par des tanks légers sous la réparation, ne tombent pas (sur
mondialisation, 247 relevés de siège sur 1 737 tombent, et 1 490 tomberaient avec un
spécialiste de plus). Le besoin de siège, pour un type dont une recrue ferait tomber
un siège qui ne tombe pas (hors QG), une fois arrivée, avec les frappeurs déjà là : le
meilleur de ces sièges, sa valeur sur celle d'une base (`worth`, 700, au plus 1), au
rapport des forces autour de lui, divisé par 1 + `delay` (0,3) fois sa route au-delà
du premier tour, à `reach` tours au plus (8 : les sièges sont à 6 à 9 tours des bases,
au-delà de l'horizon). Il passe outre la doctrine, et un siège servi par une recrue
sort de la liste pour la suivante ; le journal le dit (« recrute artillerie pour 600,
pour le siège de ville bleue en G - 3 »), et `tools/ai-recruits.js` le compte. Deux
essais d'abord écartés : à l'horizon de 3 tours, aucune recrue n'atteignait un siège ;
la somme des sièges, partagée entre la quarantaine d'une grande carte, ne pesait rien.

Même ainsi, la composition bouge peu (sur mondialisation, au poids 6, 15 artilleries
au lieu de 7, un lance-roquettes, un bombardier), et le duel (72 parties, contre le
poids 0) perd :

| Poids | Victoires | Plus grosse armée, sans vainqueur | Zones |
|---|---|---|---|
| 3 | 4 contre 7 | 24 contre 37 | 956 contre 1 045 |
| 6 | 6 contre 6 | 22 contre 38 | 981 contre 1 044 |

Les spécialistes coûtent l'armée (la plus grosse armée chute) sans que les zones
rasées rapportent : raser ne fait que priver, et la prise qui suivrait le siège reste
rare (« Ce qu'il lui manque »). Le code reste, éteint.

Autrefois, chaque zone décidait seule, de la plus proche d'un ennemi connu à la plus
lointaine (`recruit.together` faux, gardé pour le duel). Sur pic royal, dont les
aéroports neutres sont au centre, l'aéroport passait alors souvent avant la base : sur
790 tours de faction avec un aéroport (six parties de 60 tours), il dépensait le
premier 80 fois, et 96 fois il épargnait pour un avion, comparé à ses seuls avions,
privant la base de toute recrue du tour alors que son besoin était plus fort. En duel
contre elle (60 parties : les quatre cartes du banc et pic royal, revenus 50, 100,
200) : 5 victoires partout, la plus grosse armée dans 34 parties sans vainqueur contre
16, 701 zones contre 664. Sur pic royal, en fin de partie, 2,7 hélicoptères d'attaque
par faction au lieu de 3,4, et l'aérien à 21 % de la valeur des recrues au lieu de 26 %.

**La progression, mesurée** (`node tools/ai-recruits.js`, pic royal, six parties de 60
tours, revenus 50, 100, 200 ; recrues par faction et par partie). Avant la qualité,
l'épargne pour le même rôle et le meilleur groupe :

- tours 11 à 25 : grenadier 3,1, tank léger 2,9, tank antiaérien 2,0, éclaireur 1,0,
  infanterie 1,0, hélicoptère d'attaque 0,8, tank lourd 0,7, artillerie 0,6, antichar
  0,5 ;
- tours 26 à 60 : tank léger 7,3, grenadier 6,9, tank antiaérien 4,9, infanterie 2,9,
  hélicoptère d'attaque 2,7, éclaireur 2,2, tank lourd 2,1, artillerie 0,8, antichar
  0,7.

Avec les trois :

- tours 11 à 25 : grenadier 3,3, tank antiaérien 1,6, tank léger 1,6, antichar 1,1,
  tank lourd 1,0, éclaireur 0,9, hélicoptère d'attaque 0,8, artillerie 0,2 ;
- tours 26 à 60 : grenadier 6,5, tank lourd 4,5, tank léger 2,7, tank antiaérien 2,3,
  intercepteur 2,0, éclaireur 2,0, hélicoptère d'attaque 1,5, lance-missiles 1,3,
  antichar 1,3, machine de guerre 0,4, artillerie 0,0.

L'antichar, qui ne meurt presque pas, fait alors le tiers de la valeur de l'armée en
vie à la fin. En duel contre l'IA d'avant (60 parties, comme plus haut) : 2 victoires
partout, la plus grosse armée dans 26 parties sans vainqueur de chaque côté, 685 zones
de chaque côté ; mieux sur pic royal (296 zones contre 273), moins bien sur l'archipel
(95 contre 113), où la qualité choisit dans des groupes qui mêlent des rôles différents :
le patrouilleur y remplace croiseurs, destroyers et sous-marins, l'hélicoptère
d'attaque les autres avions. Séparément : la qualité et l'épargne pour le même rôle, 4
victoires partout (670 zones contre 707) ; le meilleur groupe en plus, 2 victoires
contre 3 (671 zones contre 708, mais la plus grosse armée 31 fois contre 20) ;
l'épargne limitée à un tour (`saveTurns` 1), 2 victoires contre 4, rien de mieux.

Elle n'achète donc pas une infanterie faute de mieux quand un char est à deux tours.
Le journal dit chaque recrue et chaque épargne, avec les trois plus forts besoins et la
formation qu'elle comble le plus, ou la garnison qu'elle tiendra.

**Combler les formations, en duel** (`node tools/ai-duel.js --old recruit.fill=0`,
`doc/tools.md`). Mesuré en faisant jouer une IA qui comble ses formations contre la même
qui n'en comble aucune, sur les quatre cartes, avec et sans brouillard, chaque camp à
tour de rôle (16 parties de 60 tours ; la même IA des deux côtés sort à égalité
parfaite) :

Chaque case donne la nouvelle contre l'ancienne :

| Réglage | Victoires | Nulles où son armée est la plus grosse |
|---|---|---|
| poids 0,5, toutes les sortes, sans la doctrine | 4 contre 4 | 2 contre 6 |
| poids 0,5, capture et destruction, sans la doctrine | 3 contre 3 | 4 contre 6 |
| poids 1, toutes les sortes, dans la doctrine | 4 contre 4 | 5 contre 3 |
| poids 2, toutes les sortes, dans la doctrine | 2 contre 4 | 6 contre 4 |
| **poids 1, alerte, capture, destruction, dans la doctrine** | **5 contre 4** | **5 contre 2** |

Sans la doctrine, la garde (qui préférait alors le tir indirect, et qui est toujours
incomplète chez soi) faisait acheter artillerie et lance-roquettes, en épargnant un tour
sur deux : une armée statique, avec deux tiers des recrues de l'autre.

**La base, en duel.** Seize parties ne départagent pas des réglages proches : d'un duel
à l'autre, les chiffres se contredisaient. Le jeu n'ayant pas d'aléa, le banc est élargi
en rejouant chaque partie à trois revenus de base (`--incomes 50,100,200`, 48 parties).
Contre l'IA d'avant (assaut sans l'antichar, garde préférant le tir indirect, gardes non
comblées) :

| Variante | Victoires | Nulles où son armée est la plus grosse |
|---|---|---|
| le groupe de base et les modèles | 4 contre 9 | 23 contre 12 |
| et le besoin de base | 7 contre 9 | 18 contre 14 |
| et les gardes comblées, sans le besoin de base | 5 contre 9 | 16 contre 18 |
| **et les gardes comblées, avec le besoin de base** | **8 contre 9** | **18 contre 13** |

Retenue : la dernière, l'idée complète. Le besoin de base rapporte trois victoires dans
les deux cas ; combler les gardes ne nuit plus, maintenant qu'elles préfèrent la base.
Elle ne conclut pas moins pour autant : sur ces 48 parties, elle prend autant de zones
(321 contre 321), plus de QG (9 contre 7) et détruit plus (1 293 unités contre 1 213),
avec un quart d'unités de capture en moins (3,2 en vie en moyenne contre 4,0). L'écart
d'une victoire est du bruit : à ce stade, l'IA manque encore de finesse pour qu'un tel
écart veuille dire grand-chose.

L'antichar dans deux groupes, en duel contre l'antichar dans la base seule : 6 victoires
contre 5, 16 contre 21 sans vainqueur, neutre. Attendu : tous les modèles admettent la
base en premier, la double appartenance ne changeait que la doctrine. Il est depuis de
la base seule, pour laisser le tir indirect au lance-roquettes (plus haut).

Pas encore : une doctrine choisie à l'analyse de la carte (la part navale d'une carte
d'îles, aérienne sans eau…), des groupes du tableau à revoir, des transports, le
déploiement par une unité.

## Le tempérament

`ai/temper.js`, réglages `ai/tuning.js`/`temper` (le tempérament joué) et `tempers`
(les pôles). Le **style** d'une faction, tenu toute la partie : quatre axes à deux
pôles, chacun neutre s'il n'en a pas. Comme une posture, un pôle est une table de
facteurs (`withFactors`), mais posée **sous** les postures, réflexion et gestes
compris : ses facteurs se multiplient à ceux de la posture, et déplacent aussi ses
seuils.

| Axe | Pôle | Ce qu'il change |
|---|---|---|
| le risque (`risk`) | prudent (`cautious`) | abri ×1,5, opposition ×1,15, force voulue ×1,1 ; en défense plus tôt (×1,05), à l'attaque plus tard (×1,03) |
| | téméraire (`bold`) | abri ×0,5, opposition ×0,7, force voulue ×0,8 ; en défense plus tard (×0,9), à l'attaque plus tôt (×0,95) |
| la cible (`target`) | conquérant (`conqueror`) | capturer ×1,3, détruire ×0,8 ; capteurs dans la doctrine ×1,2 |
| | chasseur (`hunter`) | capturer ×0,8, détruire ×1,3 ; capteurs ×0,85 |
| l'assise (`footing`) | gardien (`warden`) | garnisons ×1,25, et plus loin (profondeur ×0,85) ; territoire ×1,15 ; alerte ×1,1, de plus loin (×1,1) |
| | aventurier (`adventurer`) | garnisons ×0,6 ; territoire ×0,7 ; alerte ×0,85 |
| le rythme (`pace`) | méthodique (`methodical`) | patience du ralliement 5 tours au lieu de 3, traînards ×0,5 |
| | impétueux (`impetuous`) | patience 1 tour, traînards ×1,5 ; postures tenues 2 tours |

Deux pôles qui touchent un même réglage multiplient leurs facteurs. Un pôle inconnu
lève une erreur. Jamais un pôle qui mise sur une famille d'unités qu'une carte peut ne
pas avoir (l'air, la mer) : un style doit avoir un sens sur toutes les cartes. Des
doctrines transversales (infanterie, chars, tirs indirects) pourront venir plus tard.

**Les profils.** Une faction a un **profil**, son champ `temper` dans l'état de partie
(`doc/maps.md`), qui réunit des pôles qui vont ensemble (`ai/tuning.js`/`profiles`).
La liste des profils est une donnée de `config/tempers.js`, lue par le core (l'état, la
configuration) et par la vue (le menu) ; ce que fait chacun n'appartient qu'à l'IA, qui
vérifie au chargement que chaque profil a ses pôles.

| Profil | Pôles | Son jeu |
|---|---|---|
| équilibré (`balanced`) | aucun, neutre partout | l'IA telle qu'on l'a réglée |
| conquérant (`conqueror`) | téméraire, conquérant, impétueux | fonce sur les zones, neutres comme ennemies, et les prend vite |
| prédateur (`predator`) | téméraire, chasseur, impétueux | frappe partout, use l'armée adverse sans se ménager |
| stratège (`strategist`) | chasseur, gardien, méthodique | tient ses lignes, laisse l'ennemi s'y briser, contre-attaque en bloc |
| bastion (`bastion`) | prudent, gardien, méthodique | tient tout, avance lentement |

Le joueur le choisit dans le sous-menu de chaque faction, à la configuration de la
partie (`doc/interface.md`/"Commencer une partie") : aléatoire par défaut, un profil tiré
au lancement qu'il ne connaîtra pas, ou l'un des profils.

**Les duels des profils** (48 parties, revenus 50, 100, 200), chacun contre l'IA
équilibrée :

| Profil | Victoires | Plus grosse armée, sans vainqueur |
|---|---|---|
| prédateur | 12 contre 6 | 13 contre 17 |
| conquérant, aventurier | 1 contre 5 | 14 contre 26 |
| conquérant, aventurier sans l'impétuosité | 2 contre 6 | 25 contre 13 |
| conquérant, impétueux seulement | 4 contre 5 | 16 contre 21 |
| **conquérant, téméraire (retenu)** | **8 contre 6** | **18 contre 16** |
| stratège, gardien d'origine | 2 contre 6 | 24 contre 16 |
| **stratège, gardien adouci (retenu)** | **7 contre 5** | **21 contre 15** |
| bastion, gardien d'origine | 2 contre 6 | 18 contre 22 |
| **bastion, gardien adouci (retenu)** | **5 contre 9, puis 2 contre 2 (revenus 150, 250, 300)** | **18 contre 16, puis 24 contre 20** |
| bastion sans le pôle méthodique | 4 contre 7 | 25 contre 12 |

Dans ce genre, les unités tombent vite, souvent d'un seul coup : la violence paie, et
le prédateur gagne le plus. Le conquérant aventurier allait trop loin trop tôt ;
téméraire, il prend vite et tient. Le gardien, trop fort, faisait perdre les deux
profils qui l'ont : il est adouci de moitié. Le bastion reste le moins conclusif (7
victoires contre 11 sur 96 parties), mais garde la plus grosse armée : c'est son
style, celui du plus défensif.

`TUNING.temper` l'emporte sur le profil de la faction, pour un essai ou le duel :
`profile` un autre profil, et chaque axe un pôle (`--new temper.profile=bastion`,
`--new temper.risk=bold`). Le journal dit le profil et ses pôles avant la posture :
« Tempérament : prédateur (téméraire, chasseur, impétueux). ».

**Les duels** (48 parties, revenus 50, 100, 200), chaque pôle seul contre l'IA neutre.
Un pôle est un style, pas une force : il ne doit pas perdre nettement.

| Pôle | Victoires | Plus grosse armée, sans vainqueur |
|---|---|---|
| prudent, première version | 3 contre 8 | 24 contre 13 |
| **prudent, adouci (retenu)** | **4 contre 6, puis 3 contre 4 (revenus 150, 250, 300)** | **16 contre 21, puis 23 contre 16** |
| téméraire | 8 contre 6 | 12 contre 22 |
| conquérant | 5 contre 5 | 16 contre 20 |
| chasseur | 3 contre 5 | 23 contre 17 |
| gardien, avant d'être adouci pour les profils | 2 contre 5 | 21 contre 20 |
| aventurier | 11 contre 3, puis 2 contre 4 (revenus 150, 250, 300) | 15 contre 17, puis 16 contre 24 |
| méthodique, postures tenues 4 tours | 2 contre 7 | 20 contre 17 |
| méthodique, patience 4 tours | 2 contre 6, puis 3 contre 5 sans traînards réduits | 19 contre 19, puis 16 contre 22 |
| **méthodique, postures inchangées (retenu)** | **5 contre 4** | **15 contre 22** |
| impétueux | 2 contre 3 | 18 contre 23 |

Les styles se lisent : le prudent garde une plus grosse armée et conclut moins, le
téméraire conclut plus et la paie ; le chasseur use l'ennemi sans prendre ses zones.
Seuls deux pôles perdaient nettement, corrigés : le prudent, trop prudent (adouci de
moitié), et le méthodique, dont les postures tenues plus longtemps manquaient
l'occasion d'attaquer.

## Ce qu'il lui manque, vu en jouant

Ce que montrent les parties jouées au terminal (`node tools/ai-journal.js --turns`) :

- **La mémoire a réglé le plus gros** : au carrefour dans le brouillard, les QG ne
  tombent plus en chaîne vers le tour 9, les quatre factions tiennent jusqu'au tour 40.
  Elle ne voit toujours rien de ce qui se passe hors de sa vue pendant les tours
  ennemis : plus tard, elle pourra relire le journal de sa faction (ce qu'elle a vu
  bouger), comme un joueur relit son historique.
- **Les formations groupent** : aux cols, au tour 40, rouge a 16 unités en 6 groupes,
  dont un de 11 (17 en 9 groupes au tour 30 avant les formations), et la partie a un
  vainqueur au tour 47. Au carrefour, à quatre factions, alertes et gardes dominent
  (557 formations sans attendre sur 841) : les unités y restent dispersées.
- **L'alerte sauve des QG** : au carrefour dans le brouillard, au tour 9, trois
  factions sur quatre reprennent leur QG au capteur ennemi, à deux ou trois unités.
  Celle qui le perd n'avait sous la main qu'un éclaireur, trop faible contre une
  infanterie : appeler assez de force pour abattre le capteur, et non une unité par
  ennemi, viendra avec les groupes.
- **Elle ne revoit pas son plan** après chaque geste : une unité qui en découvre une
  autre en chemin n'en tient compte qu'au tour suivant. Seule exception, ses
  patrouilles éclairent d'abord dans le brouillard, et ce qu'elles révèlent devient une cible
  (`doc/ai.md`/"L'attaque").
- **Le recrutement a relancé les parties** : la plaine rase se gagne vers le tour 40,
  l'archipel au tour 33 (une armée de commandos amphibies), là où tout s'enlisait au
  tour 40 faute de recrues. Les cartes plus grandes restent à l'équilibre au tour 60 :
  ses unités se battent seules, sans se grouper. L'armée penche vers ce qui est bon
  marché (beaucoup de capteurs et de grenadiers), et sur les cartes à aéroport, elle
  recrutait énormément d'avions (167 chasseurs et 126 intercepteurs sur 1 263 recrues,
  en 24 parties) : la doctrine se ramenait aux groupes de la zone, et chaque zone
  achetait son meilleur type sans seuil. Les deux corrigés (« Le recrutement »), en
  duel (48 parties) contre l'IA d'avant : 4 victoires partout, mais la plus grosse
  armée dans 32 parties sans vainqueur contre 8, +45 % d'armée en somme, 418 zones
  contre 365. Puis la riposte rapportée au prix et l'épargne pour un premier choix qui
  domine, en duel contre cela : 7 victoires contre 1, 415 zones contre 388. Sur 24
  parties, 401 hélicoptères d'attaque (49 avant), 35 chasseurs (160), 22 bombardiers
  (100) ; en valeur, l'aérien fait 40 % des recrues, la base 29 %, la capture 11 %,
  le naval 7 %, l'antiaérien 5 %, le tir indirect 4 %.
- **Elle ne prend presque jamais une zone ennemie** : sur huit parties de 40 tours
  (pic royal, mondialisation, les cols, la plaine), aucune capture de zone ennemie
  n'était même commencée, quand une vingtaine de capteurs y meurent ; elle ne prenait
  que des zones neutres. Le diagnostic : ses captures ennemies sont des expéditions de
  8 à 16 tours, dont la cible change presque à chaque tour, et le capteur, au contact, est happé
  par la destruction ou la garde ; aucune zone ennemie n'est laissée sans défense, le
  front tient et rien ne passe derrière. La capture discrète en prend quelques-unes
  dans le brouillard, en marge ; percer le front reste à faire. Le siège ne peut donc que priver : la prise qui le suit (la branche
  `siege-take`, neutre en duel pour cette raison) attend que ce soit compris.
- **L'abri ne voit qu'un tour** : il compte ce qui pourra frapper la case au prochain
  tour ennemi, pas ce qui arrivera au suivant ; une unité peut camper au bord d'une
  zone de feu, faute d'oser y entrer seule.
- **Le front tient parce que les forces s'équilibrent partout** : la PERCÉE se prépare
  (`node tools/ai-fronts.js`, les signes qu'un joueur lit avant de pousser son
  avantage, idées de l'utilisateur). Sur huit parties de 40 tours (pic royal,
  mondialisation, les cols, la plaine, revenu 100), sans brouillard, sa part des forces
  autour d'un secteur disputé n'atteint 60 % que dans 0 à 1 % des relevés : nulle part
  elle n'a la supériorité locale, l'IA en face (la même) répond partout à force égale.
  La dispersion dépend de la carte : à portée du secteur le plus disputé, 71 % de
  l'armée sur pic royal, 88 % sur la plaine, mais 36 % sur mondialisation et 40 % aux
  cols. Le calme (au moins 3 tours sans coup reçu) est fréquent (25 à 83 %), l'échange
  à 2 pour 1 rare (4 à 26 %), la saturation presque nulle (l'IA donne toujours un rôle,
  quitte à envoyer l'unité très loin, sauf aux cols : 23 %), et un ennemi engagé
  ailleurs ne se voit qu'à plusieurs (1 à 10 %). Une zone menacée bloque 17 à 54 % des
  relevés. Dans le brouillard, la couverture paraît au vert dans 30 à 41 % des relevés :
  l'ennemi qu'elle ne voit pas ne compte pas. Aucun mélange de signes n'annonce une
  prise : les zones ennemies prises sont trop rares (deux ou trois par partie). La
  supériorité locale ne viendra donc pas d'elle-même : il faudra la CRÉER, en
  rassemblant le surplus des secteurs tenus sur un axe. Les fronts et l'axe, au
  journal (« Les fronts »), montrent que ce surplus seul n'y suffit pas : rassemblé
  en entier, il fait 30 à 50 % de la force autour de la cible, zone ou secteur, et
  la défense grossit aussi vite que lui. Viser une zone plutôt qu'un secteur, et
  attendre en rassemblant, n'y suffisent pas ; pousser à la parité, essayé, perd (« La
  poussée ») : le surplus s'use au point de rassemblement sans rien prendre. Reste à
  prendre aussi sur ce qui n'est pas du surplus (des gardes de secteurs tenus, des
  unités d'un front calme), ou à chercher la percée ailleurs que dans la masse.
  **Mise de côté** : l'avis de l'utilisateur est qu'elle ne viendra pas d'un code à
  part, mais découlera en bonne partie des autres mécaniques de l'IA. Les fronts et
  l'axe restent au journal pour le voir venir.
- **Dominante, elle conclut sur terre, pas sur l'archipel.** La plupart des duels
  finissent sans vainqueur parce que les camps se valent : sur les 62 nulles du duel de
  la poussée, 49 sont serrées, 13 seulement voient une armée valoir le double de
  l'autre. Pour juger la conclusion à part, un camp reçoit deux ou trois fois son
  revenu (100 tours au plus, revenu 100, avec et sans brouillard) : il gagne 16 parties
  sur 16 à la plaine et aux cols, une vingtaine de tours en général après avoir eu le
  double d'armée ; 5 sur 12 sur les cartes à quatre factions, seul contre trois ; 0 sur
  8 sur l'archipel. Réserve : l'IA règle la qualité de ses achats sur son revenu normal,
  sans voir ce supplément, et en laisse une bonne part en caisse.
- **L'archipel se figeait, port bouché** (corrigé, « Laisser libres les zones qui
  recrutent ») : sans brouillard, à trois revenus sur six (50, 300 et 400), plus aucun
  geste des deux camps dès les tours 8 à 14. Une unité gardait l'aéroport depuis le port,
  seule sortie de l'île, et une voisine y revenait dès qu'on l'en retirait.
- **Près de leur zone, les capteurs restaient à l'abri** (corrigé, `shelter.seize`) : à
  un ou deux points de mouvement de sa ville sous le feu (`shelter.slack`), une
  infanterie n'y allait pas ; de plus loin, si. Sur 12 parties de 40 tours, les capteurs
  immobiles à un tour de leur but passent de 226 à 65, les tours de capture sur des zones
  ennemies de 65 à 84, les zones ennemies prises de 7 à 9, les capteurs perdus de 622 à
  643. En duel (72 parties, contre le réglage à faux), neutre : 5 victoires contre 3, la
  plus grosse armée 29 contre 35, zones 1 011 contre 1 023 (−12 ±22). Gardé parce que
  c'est la règle voulue (« Le déplacement »), non pour un gain mesuré.
- **Ses capteurs meurent sur la zone** (mesuré avant `keepCapturing`, « Les
  formations ») : sur 36 parties de 40 tours (les six cartes, avec
  et sans brouillard, revenus 50, 100 et 200), 164 captures de zones ennemies commencées,
  35 réussies ; 92 fois le capteur est détruit avant la fin, 28 fois il s'en va (14
  pour détruire une cible, 13 toujours en capture, 1 en garde), 9 courent encore à la fin.
  Il arrive affaibli, à 70 % d'intégrité environ, ce qui demande trois tours au lieu de
  deux, et presque seul : 0,8 unité amie à deux cases ou moins, en moyenne. Aux cols,
  aucune capture ennemie ne commence.
- **Sa force ne tient pas devant la zone** : l'utilisateur avance sa force, la poste
  au-delà de la zone, puis envoie l'infanterie qui suivait juste derrière ; elle capture
  pendant que la force tient, puis la force recule un peu s'y réparer. Chez l'IA, sur 36
  parties de 40 tours, 69 772 relevés (une zone ennemie, un tour de faction) : une unité
  de combat est à trois cases ou moins dans 3 798, aussi profonde que la zone ou plus
  dans 1 263, et avec une force au moins égale à l'ennemi connu à quatre cases dans 333.
  Dans ces 333, un capteur est à deux tours ou moins 70 % du temps, mais la zone n'est
  visée que dans 44 % : le plus souvent, il en vise une autre. L'infanterie suit donc ;
  c'est la force qui manque. La marche
  interdisait aux escortes de passer devant le capteur : l'avant-garde l'a levé (« Les
  formations »), mais ces relevés ne montent qu'à 369. La force manque donc surtout
  avant, pour arriver jusque-là.
- **Sa force est en garde, ses capteurs partent seuls** : sur 36 parties de 40 tours,
  12 413 de ses 21 819 tours d'unité de combat (57 %) vont à la garde, 784 (4 %) à
  l'escorte d'une capture ennemie. Sur 7 947 captures de zones ennemies, 7 361 (93 %)
  n'ont que leur capteur, et 6 359 (80 %) marchent seules alors que l'IA les sait trop
  faibles. Ce ne sont pas les garnisons : 516 de ces unités en tiennent une, les autres
  répondent à un ennemi à `horizon` tours au plus. Une même unité ennemie menace toutes
  les zones à sa portée, et chacune appelle son gardien. Peser trois fois moins la garde
  (`weights.defend` à 0,35) donne, sur 72 parties, 177 zones ennemies prises contre 115,
  pour 7 % de pertes en plus ; en duel (72 parties), 8 victoires contre 3, zones 1 057
  contre 987 (+70 ±78) : mieux à la plaine (+22 ±10) et sur pic royal (+84 ±47), moins
  bien sur mondialisation (armées −50 269 ±25 330). Mesuré avant la réponse (« Les
  formations ») ; avec elle, 122 prises seulement, inexpliqué. Non retenu tel quel : un
  facteur sur toutes les gardes affaiblit aussi celles qui servent.
- **La garde partagée** (essayée, éteinte : `sharedGuard.play`) : une zone n'appelle pas
  son gardien quand les gardes voisines ont déjà affaire aux mêmes ennemis, peuvent y
  être aussi vite qu'eux et pèsent autant ; les gardes en trop rendent leurs unités au
  partage. La garde ne passe que de 53 % à 48 % de la force, les zones ennemies prises
  (72 parties) de 129 à 105. En duel (72 parties, contre le réglage à faux) : 4
  victoires contre 7, zones 1 037 contre 1 014 (+23 ±54), armées en somme −52 439
  ±55 487. Non retenue.
- **Les duos** (en jeu, « Les formations ») : de petits modèles
  de base qui répondent à presque tout, pour les captures de zones ennemies. L'antichar
  et le tank antiaérien (1 800 à deux) répondent ensemble aux 20 types terrestres et
  aériens ; tank léger et antiaérien (1 400) à 16, artillerie et antiaérien (1 300) à
  18. Ce qu'on en a appris :
  - **interdire à un capteur de partir seul coûte cher** : 52 zones ennemies prises
    contre 130 (72 parties). Seul, il échoue presque toujours, mais ils sont nombreux ;
  - une faction lance 3,2 captures ennemies à la fois pour 5,6 unités de combat : elle
    ne peut pas toutes les escorter ;
  - un duo lancé vers la zone la mieux notée y trouve trop fort pour lui : il attend
    63 % du temps et prend 18 zones en 1 298 départs. Lancé seulement où l'opposition
    ne dépasse pas sa force, et engagé jusqu'au bout, il marche
    73 % du temps et en prend 28 en 719 ; son capteur meurt encore en route une fois sur
    trois.

  En duel (au plus 0,6 fois sa force en face, contre le réglage à faux), une première
  série de 72 parties donnait zones
  +105 ±74 ; la même à d'autres revenus (150, 300, 400), −10 ±38. Ensemble, 11 victoires
  contre 11, zones +95 ±83 : pas de gain prouvé avant les corrections qui
  suivent.

  **Pourquoi leur capteur mourait en route** (72 parties de 40 tours, 218 morts sous une
  attaque adverse) : la moitié venaient d'attaquer, 57 % étaient devant leur escorte,
  la moitié à 50 % d'intégrité ou moins, et 55 % des tueurs sont de l'infanterie. La
  phase d'attaque passe avant la marche et ignore sa laisse : elle tirait le capteur de
  derrière son escorte. D'où trois règles : il ne frappe que de derrière son
  escorte la plus avancée, sauf pour détruire (`vanguard.behind`) ; un capteur abîmé ne
  mène pas de duo (`sound`) ; l'escorte part à deux tours de lui au plus (`close`). Les
  capteurs de duo tués en route passent de 234 à 75, mais les duos ne prennent pas plus
  de zones (17 contre 19), et le duel reste neutre (144 parties, contre l'IA sans duos
  ni ces règles) : 10 victoires contre 10, zones 2 064 contre 2 048 (+16 ±72), armées en
  somme +28 577 ±48 089. `vanguard.behind` vaudrait aussi pour l'avant-garde ordinaire ;
  seul, il ne montre rien (122 prises contre 129).

  Ce qui les arrête maintenant : sur 303 duos défaits, 219 (72 %) le sont pour une
  opposition devenue trop forte ou une escorte perdue, et 285 à plus de trois cases de
  la zone. D'où l'appel de renfort.

  **Du duo au trio** (`squads.trio`) : quand l'opposition pèse plus que ses escortes sur
  place, le duo recule à l'abri et appelle l'unité libre, à `help` tours au plus, qui
  répond le mieux à ce qu'il a vu. Il repart dès que ses escortes sur place font le
  poids. Sans renfort, il attend quand même, et ne renonce qu'après `wait` tours d'appel
  (demande de l'utilisateur : pas tout de suite) ; un capteur abîmé ou une escorte perdue
  le défont toujours aussitôt. Le journal le dit (« appelle un renfort depuis »).

  **En duel, les duos sont neutres** (contre l'IA sans duos ni `vanguard.behind`). Une
  première série de 240 parties (revenus de 50 à 500, par 50) donnait zones +160 ±71, et
  nous l'avions prise pour un gain ; 240 parties neuves (revenus de 25 à 475, par 50)
  donnent −132 ±72. Sur les 480 : 31 victoires contre 23, zones +28 ±102, armées en somme
  +238 014 ±130 055, zones prises à l'ennemi 499 contre 500. Les duos occupent 12 % des
  tours d'unités de combat, pris à la garde, à la destruction et aux escortes
  ordinaires, et l'armée inflige autant de dégâts avec ou sans eux (+0,6 %, dans la
  marge) : les mêmes unités font le même travail sous un autre nom. Gardés parce qu'ils
  ne coûtent rien et jouent plus près de l'utilisateur, pas parce qu'ils gagnent.

  Pourquoi c'est si dur à voir : un camp prend en moyenne une seule zone ennemie par
  partie de 60 tours, aucune sur les cols (80 parties), contre neuf neutres ; et 426
  parties sur 480 finissent sans vainqueur, 53 des 54 autres à la plaine. Prendre mieux
  les zones ennemies a peu de place pour peser tant que les parties se figent.

  La distance décide de tout : partis à un tour de la zone, 5 duos sur 22 la prennent ;
  à deux tours, 8 sur 65 ; à trois tours ou plus, 5 sur 477. Interdire les départs
  lointains (`reach` à 2) ne donne pourtant rien (129 prises contre 145, toutes
  formations) : cela ne crée pas de départs proches.
- **D'où viennent les coups en approche** : dans le brouillard, 58 % de ce que perd la
  force d'une formation en marche vient d'ennemis qu'elle ne connaissait pas au moment
  de décider (35 % jamais vus, 23 % vus seulement en avançant). C'est là que servirait
  la menace fantôme.
- **Sa masse n'entre pas** : sur l'archipel, à revenu double, elle finit à 72 474
  d'armée contre 717 sans avoir gagné. Cinq tours plus tôt, sur 111 commandos, 89
  étaient en simple soutien et 6 en capture ; quatre étaient à deux tours du QG ennemi,
  et un seul était chargé de le prendre.
- **Une menace fantôme dans le brouillard** (idée de l'utilisateur, si besoin) :
  l'ennemi qu'elle ne voit pas ne compte pas, et elle se croit seule (la couverture
  paraît au vert dans 30 à 41 % des relevés, contre 1 % sans brouillard). Une menace
  moyenne, supposée là où elle ne voit pas, l'empêcherait de s'y croire en sûreté. Essayée à un seul endroit, avec succès : les
  saisies de zones ennemies (« Saisir au passage »).
- **Une réserve** (idée de l'utilisateur, pour après la percée) : garder une part des
  unités hors des formations, en surplus, étalée de la base vers le front, selon la
  posture (aucune en expansion, peu en attaque, un peu plus en défense) ; de quoi
  boucher un trou ou nourrir une poussée sans dégarnir un front.

## Le journal

Ce que pense l'IA, en texte, pour la regarder réfléchir et régler ses poids : sa base
et celle de l'ennemi, ses forces et celles qu'elle voit (valeur par famille), ce que
craint chacune de ses unités (de la pire menace à la moindre, avec son niveau et ses
tours), ses objectifs du mieux noté au moins bien noté, chacun avec le détail de sa
note, les sièges qu'elle voit (pas encore des objectifs), puis ses affectations, dans l'ordre où elles jouent. Après un tour joué
(`ai/index.js`/`playComputerTurns`, ses `reports`), ses gestes : déplacements,
attaques (dégâts, riposte, ce qui reste à chacun), captures, et tout geste que le core
aurait refusé ; un déplacement dit s'il s'est fait à l'abri, pour se faire réparer ou
pour se réapprovisionner, une unité à sec la source où elle va, un génie l'unité qu'il
soutient. Un instrument de développement, pas un texte du jeu : **en français
seulement**, écrit dans `ai/journal.js`, hors de `data/i18n` ; les noms (unités, zones,
cases, factions) lui sont fournis par qui l'affiche. Entrées : `ai/index.js`/
`aiJournal` (ce qu'elle penserait dans un état) et `reportLines` (un tour joué).

- Au terminal : `node tools/ai-journal.js` (`doc/tools.md`), et `--turns 20` pour une
  partie entière, toutes les factions jouées par l'IA, tour après tour.
- Pour juger un réglage : `node tools/ai-duel.js` (`doc/tools.md`), une IA contre une
  autre qui ne diffère que par ce réglage.
- Pour voir l'armée que donne le recrutement : `node tools/ai-recruits.js`
  (`doc/tools.md`), ses recrues par phase de partie, et avec `--needs`, terme par terme,
  pourquoi un type est pris ou non.
- En jeu : en mode debug (Ctrl+D), la touche J (`doc/interface.md`/"Le mode debug").

## Où en est-elle

Elle perçoit, pèse les forces, note ses objectifs, y affecte ses unités, attaque, les
déplace à l'abri et capture, se fait réparer et se réapprovisionne (le génie va
au-devant des unités à court), accourt quand on lui prend une zone, et se
souvient d'un tour à l'autre, recrute (en comblant ses formations et ses garnisons), forme des
formations qui se rallient et marchent au pas du plus lent, lance de petits duos sur les
zones ennemies, concentre son feu, et
assiège les zones ennemies qu'elle peut raser ; son
journal dit tout cela, et le duel (`tools/ai-duel.js`) juge chaque réglage. Ses
formations de destruction entrent ensemble à portée de leur cible, toutes ses unités
accourent quand son QG peut tomber (l'alerte rouge), et elle prend une posture
(expansion, agressive, défensive, acculée) d'après la situation. Elle tient ses zones
en garnison, de la base vers le front, et patrouille autour dans le brouillard. Elle
découpe la carte en secteurs, et chaque objectif se joue sous la posture du sien. Un
tempérament (prudent ou téméraire, conquérant ou chasseur, gardien ou aventurier,
méthodique ou impétueux) peut lui donner un style.
Prochains pas : choisir le tempérament en partie ; les officiers.
Les cartes
classiques l'éprouvent, de la plus simple à la plus exigeante (`doc/maps.md`/"Le format
des cartes") : la plaine rase d'abord.
