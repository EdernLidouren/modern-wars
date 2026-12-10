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
   en tours de chaque unité connue.
2. **Les forces** (`ai/forces.js`) : la valeur d'une unité (son coût à son intégrité),
   le poids d'une menace d'après ses listes (`ai/tuning.js`/`threat` : critique,
   sérieuse, ordinaire si elle peut la blesser sans être dans ses listes, aucune), et
   ce que craint chacune de ses unités.
3. **Les objectifs** (`ai/objectives.js`), notés.
4. **L'affectation** (`ai/assign.js`) : à chaque unité son objectif et ses buts.
5. **Le tour joué** (`ai/turn.js`), par les gestes du core, en deux temps : les
   **attaques** (`ai/attack.js`), à chaque fois la meilleure de toutes ses unités, puis
   on recommence ; puis le **déplacement** (`ai/move.js`) et la capture des autres,
   dans l'ordre des affectations. Elle pense une fois, au début de son tour : ses
   affectations ne changent pas en cours de tour. Au bout de ses gestes, elle écrit sa
   mémoire dans son carnet.
6. Plus tard : des groupes taillés sur des modèles par objectif, puis le recrutement.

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

## Les objectifs

Chacun part de ce que vaut sa cible, puis la pèse par les forces en présence, jamais
au-delà de `ai/tuning.js`/`horizon` tours. Les poids vivent dans `ai/tuning.js`, à
régler en lisant le journal.

- **Capturer** une zone neutre ou ennemie : sa valeur (QG, recrutement, production :
  `worth`), moins ce qu'elle perd en territoire ennemi (`territory` : sa place entre
  les deux bases), divisée par la route de son unité qui capture la plus proche
  (`delay`), réduite selon le rapport entre l'opposition (les ennemis qui peuvent
  frapper ce capteur sur la zone, pesés par ses menaces) et le soutien (mes unités qui
  peuvent venir sur elle ou à côté), au plus de `opposition`. Note 0 si aucune unité
  qui capture n'y arrive : il faudra un transport.
- **Défendre** une de mes zones qu'un ennemi peut atteindre, elle ou une voisine : sa
  valeur, à proportion de la pression, la somme des poids des ennemis (`pressure`, plus
  pour une unité qui capture) divisés par le carré de leurs tours.
- **Détruire** une unité ennemie vue que mes unités peuvent frapper : sa valeur, à
  proportion de ma frappe (pesée par ce qu'elle craint de chacune) rapportée à ce qu'il
  faut pour l'abattre (`killStrike` fois sa valeur), puis du rapport entre ma frappe et
  sa couverture (les ennemis qui peuvent venir à son aide). Une unité isolée, à portée
  de ce qu'elle craint, est une proie.

Plus tard, pas encore : une **posture** (défensive, d'expansion, agressive…), le cadre
où retomber quand les objectifs sont flous, qui module leurs poids et la forme des
groupes ; une **doctrine de composition** choisie dès l'analyse de la carte (part
d'unités terrestres, aériennes, navales, de capture, de ravitaillement, d'attaque
directe ou indirecte), qui dictera recrutement et groupes, entre spécialisation contre
une menace et moyenne globale ; la mémoire de ce qu'elle a vu sous le brouillard (sans
elle, ce qu'elle ne voit plus ne s'oppose à rien).

## L'affectation

Trois rôles. **Capturer** : une unité qui capture par zone à prendre. **Garder** : une
unité par zone menacée, qui s'y pose (un ennemi ne capture pas une zone occupée).
Captures et gardes se servent ensemble, de la meilleure paire (unité, objectif) à la
moindre, la note de l'objectif divisée par les tours de l'unité ; une unité qui capture
ne garde qu'à moitié prix (`guardByCapturer`), mais un QG sur le point d'être pris
passe avant une zone lointaine. **Soutenir** : chaque unité restante va vers l'objectif
au meilleur rapport entre sa note et ses tours, sur les cases autour de lui (jamais sur
la zone même, pour ne pas la barrer à un capteur). Une unité qui n'arrive à rien reste
sans rôle.

## Le déplacement

Parmi les cases que le core lui ouvre (`core/movement.js`/`reachableCells`), l'unité
prend celle d'où il lui reste le moins de chemin jusqu'au plus proche de ses buts
(`ai/reach.js`/`goalField`, un champ calculé depuis les buts) ; à égalité, la moins
chère à atteindre. Sur la zone qu'elle doit prendre, elle capture. Un déplacement
interrompu (une unité repérée en chemin) en reste là pour ce tour. Aucune prudence
encore : elle avance sans regarder ce qui la menace.

## L'attaque

Pour chaque unité, toutes les cases que le core lui ouvre (la sienne seule pour une
arme qui ne tire pas après un déplacement), et sur chacune, chaque ennemi vu à portée,
par la prévision exacte du core (`core/combat.js`/`forecast`, celle que le joueur
entend) : l'unité y est posée sur une copie de l'état qui ne sert qu'à prévoir. Sa
**valeur**, en part de coût (`ai/tuning.js`/`attack`) : les dégâts infligés rapportés
au coût de la cible, plus un bonus si elle est détruite (`lethal`), moins la riposte
rapportée au coût de l'attaquant (`riposte`). Écartée sous `minDamage` de dégâts ou à
une valeur nulle : un fantassin ne frappe pas un char qui le lui rendrait au double.
À valeur égale, la case la moins **exposée** (la somme des ennemis qui pourront la
frapper au tour suivant, pesés par ses menaces), puis la moins chère.

Les rôles décident qui frappe : une unité qui peut **capturer** ce tour-ci capture
plutôt ; une **garde** ne frappe que depuis la zone qu'elle garde, ou l'un des ennemis
qui la menacent, sans quitter son poste pour une proie sans rapport. Une unité dont le
déplacement tourne court (une unité cachée repérée en chemin) ne retente pas sa chance
ce tour-ci.

Pas encore : attaquer les zones, compter qu'une cible sur une zone alliée sera réparée,
concentrer plusieurs unités sur une même cible exprès (elles s'y retrouvent quand c'est
la meilleure attaque à chaque fois), ni la prudence d'un déplacement sans attaque.

## Ce qu'il lui manque, vu en jouant

Ce que montrent les parties jouées au terminal (`node tools/ai-journal.js --turns`) :

- **La mémoire a réglé le plus gros** : au carrefour dans le brouillard, les QG ne
  tombent plus en chaîne vers le tour 9, les quatre factions tiennent jusqu'au tour 40.
  Elle ne voit toujours rien de ce qui se passe hors de sa vue pendant les tours
  ennemis : plus tard, elle pourra relire le journal de sa faction (ce qu'elle a vu
  bouger), comme un joueur relit son historique.
- **Un capteur sur sa zone** : quand une unité ennemie capture déjà une de ses zones,
  la garde ne peut pas s'y poser ; elle frappe le capteur s'il est à sa portée, mais
  l'objectif de le détruire ne vaut que la valeur de l'unité, pas celle de la zone.
- **Elle ne revoit pas son plan** après chaque geste : une unité qui en découvre une
  autre en chemin n'en tient compte qu'au tour suivant.
- **Aucun recrutement** encore : une fois ses unités de départ perdues, une faction
  garde ses zones sans plus rien jouer, et la partie s'enlise.
- **Aucune prudence** hors des attaques : une unité qui avance ne regarde pas ce qui la
  menace sur la case où elle s'arrête.

## Le journal

Ce que pense l'IA, en texte, pour la regarder réfléchir et régler ses poids : sa base
et celle de l'ennemi, ses forces et celles qu'elle voit (valeur par famille), ce que
craint chacune de ses unités (de la pire menace à la moindre, avec son niveau et ses
tours), ses objectifs du mieux noté au moins bien noté, chacun avec le détail de sa
note, puis ses affectations, dans l'ordre où elles jouent. Après un tour joué
(`ai/index.js`/`playComputerTurns`, ses `reports`), ses gestes : déplacements,
attaques (dégâts, riposte, ce qui reste à chacun), captures, et tout geste que le core
aurait refusé. Un instrument de développement, pas un texte du jeu : **en français
seulement**, écrit dans `ai/journal.js`, hors de `data/i18n` ; les noms (unités, zones,
cases, factions) lui sont fournis par qui l'affiche. Entrées : `ai/index.js`/
`aiJournal` (ce qu'elle penserait dans un état) et `reportLines` (un tour joué).

- Au terminal : `node tools/ai-journal.js` (`doc/tools.md`), et `--turns 20` pour une
  partie entière, toutes les factions jouées par l'IA, tour après tour.
- En jeu : en mode debug (Ctrl+D), la touche J (`doc/interface.md`/"Le mode debug").

## Où en est-elle

Elle perçoit, pèse les forces, note ses objectifs, y affecte ses unités, attaque, les
déplace et capture, et se souvient d'un tour à l'autre ; son journal dit tout cela.
Prochains pas : se mettre à l'abri en se déplaçant (éviter de finir sous le feu, le
couvert, se cacher, aller se faire réparer), puis le recrutement, des groupes, et les
comportements (dont l'alerte rouge, quand toutes les unités convergent vers un QG
menacé). Les cartes
classiques l'éprouvent, de la plus simple à la plus exigeante (`doc/maps.md`/"Le format
des cartes") : la plaine rase d'abord.
