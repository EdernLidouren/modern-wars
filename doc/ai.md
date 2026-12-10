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

## Où en est-elle

Elle ne joue encore aucun geste : chaque faction de l'ordinateur passe son tour.
Premiers pas prévus : déplacer ses unités, puis attaquer. Les cartes classiques
l'éprouvent, de la plus simple à la plus exigeante (`doc/maps.md`/"Le format des
cartes") : la plaine rase d'abord.
