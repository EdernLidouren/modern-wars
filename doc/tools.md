# Les outils

Tous dans `tools/`, jamais chargés par le jeu. Node et Python (bibliothèque standard
seulement), aucune dépendance à installer, plus quelques modules à charger depuis la
console du navigateur (`tools/browser/`). Chaque outil a son mode d'emploi en tête de
fichier.

## Tout vérifier : `node tools/verify.js`

Ou double-cliquer `verify.bat`. À lancer après chaque session de travail, code ou
textes. Enchaîne, et dit en une ligne par étape ce qui va ou ne va pas :

1. la syntaxe de chaque fichier `.js` (`node --check`) ;
2. les vérifications (`tools/run-checks.js`) ;
3. la parité des textes fr/en (`tools/check_i18n_parity.py`) ;
4. l'audit de la doc (`tools/doc-audit.js`) ;
5. le rapport des exports sans usage (`tools/dead-exports.js`), qui ne fait jamais
   échouer ;
6. celui des sons manquants (`tools/missing-sounds.js`), qui ne fait jamais échouer non
   plus.

## Vérifications : `node tools/run-checks.js`

Les vérifications du core, du contenu des textes, des sons de la carte et des mécanismes de `lib/`, sans
navigateur. `node tools/run-checks.js turn menu` pour certains domaines, `--verbose`
pour voir aussi les réussites, `--warnings` pour les avertissements attendus. Point
d'entrée et liste des domaines : `core/checks/index.js`. Dans le navigateur, la même
chose : `runChecks()` dans la console.

Où va un nouveau test : `core/checks/<domaine>.check.js` pour une règle du jeu,
`lib/checks/<domaine>.check.js` pour un mécanisme portable de `lib/` ; un domaine reste
autonome (il construit ses propres données) ; chaque nouveau domaine a sa ligne dans
`SUITES`.

## Les sons manquants : `node tools/missing-sounds.js`

Un son absent se tait sans avertir (`doc/audio.md`/"Les icônes sonores") ; cet outil dit
lesquels : les types d'unités et de zones sans icône sonore (sauf les appareils aériens,
qui n'en ont pas par choix), les fichiers d'icône dont le nom n'est celui d'aucun type
(une faute de frappe), les boucles d'unité et les jeux de pas que `config/sounds.js` nomme sans
fichier ou qu'il n'utilise pas, et les écarts entre `assets/manifest.json` et les fichiers (un son
ajouté sans relancer `build_audio_manifest.bat`).

## Analyser une carte : `node tools/analyze-map.js`

Ce que le core reconnaît de la géographie d'une carte (`doc/map-analysis.md`), en
texte : ses régions d'accès, les locomotions qui partagent la même regroupées, leur
taille, leur étendue et leurs zones avec leur propriétaire au départ ; puis ses régions
de terrain, par terrain, de la plus grande à la plus petite ; ses passages ; ses groupes
d'unités au départ, vus par la première faction.
`node tools/analyze-map.js test` pour certaines cartes seulement.

## La vue d'ensemble des cartes : `node tools/map-overview.js`

Ce que dit le menu de la vue d'ensemble (M, `doc/interface.md`/"La vue d'ensemble") pour
chaque carte, au terminal, les en-têtes précédés de « ## » : pour juger à l'oreille ce
qu'elle apprend sans ouvrir le navigateur. Sans « vous » par défaut, comme avant la
partie, les distances depuis le QG de la première faction ; `--as red` la dit vue par
la faction rouge, depuis son QG. `node tools/map-overview.js
crossroads` pour certaines cartes seulement.

## Importer une ancienne carte : `node tools/import-awcm.js`

Les cartes de l'ancien portage (`.awcm`, le YAML de son éditeur, rangées par
l'utilisateur dans `dev/content/maps/`) se convertissent à notre format :
`node tools/import-awcm.js dev/content/maps/pic_royal.awcm royal_peak` écrit
`data/maps/classic/royal_peak.json` (`--print` l'affiche sans l'écrire). L'outil lit
la grille (une case absente est une plaine, comme dans l'ancien moteur), les zones et
leur faction (0 : neutre), les unités de départ, le nombre de factions, les alliances
(une alliance d'au moins deux factions devient une équipe, `gold`, `silver`..., dans
l'ordre) et le brouillard ; il laisse les commandants, la météo et les fonds, qui ne
sont pas à notre échelle. Les identifiants gardent leur nom, sauf ceux de
`RENAMED_TILES` (la base militaire devient `base`, les hauts-fonds `beach`) et de
`RENAMED_UNITS` ; un identifiant sans correspondance arrête l'import en le nommant,
plutôt que d'être deviné. La carte écrite est validée comme au chargement du jeu. Il
reste à ajouter son identifiant à `data/maps/classic/index.json` et son nom aux textes
(`doc/maps.md`), ce que l'outil rappelle. Les seize cartes rangées passent toutes.

## Le journal de l'IA : `node tools/ai-journal.js`

Ce que chaque faction verrait, craindrait et viserait au début d'une partie, d'après
l'IA (`doc/ai.md`/"Le journal") : pour régler ses poids (`ai/tuning.js`) sans le
navigateur. La plaine rase par défaut ; `node tools/ai-journal.js passes archipelago`
pour d'autres cartes, `--fog` pour le brouillard. Les noms sont ceux du jeu, en
français.

Toutes les factions y sont équilibrées, sans tirage (`doc/ai.md`/"Le tempérament") :
le même journal d'une fois sur l'autre.

`--turns 20` fait jouer une partie entière à l'IA, toutes les factions à l'ordinateur,
jusqu'au tour 20 ou à la victoire : pour chaque tour de chaque faction, son journal puis
ses gestes (`--brief` : les gestes seulement), puis le bilan (vainqueur, unités, zones
et fonds de chacune).

`--set chemin=valeur` pose un réglage de l'IA le temps du journal, comme pour le duel
(répétable ; `--set weights.siege=2`) : pour lire ce que change un réglage, geste par
geste.

## Le duel de l'IA : `node tools/ai-duel.js`

Pour juger un réglage de l'IA (`ai/tuning.js`). Dans une partie où la même IA joue tous
les camps, un réglage meilleur profite à tous et ne se voit pas. Le duel fait jouer une
IA « nouvelle » contre une IA « ancienne », qui ne diffèrent que par les réglages donnés :

- `--old recruit.fill=0` : un réglage de l'ancienne ; la nouvelle garde ceux du
  fichier. `--new chemin=valeur` pour la nouvelle. Répétables, un seul réglage par
  option. La valeur se lit en JSON
  (`0.5`, `true`, `'["capture","destroy"]'`), sinon comme un texte. Un chemin qui
  n'existe pas dans `TUNING` est refusé, comme une valeur d'un autre type que celle du
  fichier (vrai ou faux, nombre) ;
- `--maps flatland,passes` : les cartes (par défaut la plaine, les cols, l'archipel et
  le carrefour) ; `--fog on`, `off` ou `both` (par défaut : chaque carte avec et sans) ;
  `--turns 60` : la limite de tours ; `--verbose` : une ligne par partie (vainqueur,
  armées, zones) ;
- `--incomes 50,100,200` : rejouer chaque partie avec ces revenus de base (dans la plage
  des règles). Le jeu n'a pas d'aléa : seize parties ne départagent pas des réglages
  proches, ce qui élargit le banc (48 parties, cinq minutes environ).

Toutes les factions y sont équilibrées : un tempérament ne vient que d'un réglage,
`--new temper.profile=bastion` pour un profil, `--new temper.risk=bold` pour un pôle.

Chaque partie se joue deux fois, les camps échangés : la nouvelle IA prend les factions
de rang pair, puis celles de rang impair. Sur le carrefour, à quatre factions sans
équipes, les deux factions d'une même IA se battent aussi entre elles. Le bilan : les
victoires de chaque IA, et pour les parties sans vainqueur, celle dont l'armée (en
valeur) est la plus grosse à la fin.

**Lire un écart avec méfiance.** Un réglage sans importance (un facteur changé d'un
millième) déplace déjà les zones de jusqu'à une fois et demie la marge sur 240 parties.
Deux fois la marge, trouvé après plusieurs essais, peut encore être du hasard : les duos
donnaient +160 ±71, puis −132 ±72 sur des parties neuves (`doc/ai.md`/"Ce qu'il lui
manque, vu en jouant"). Un gain ne se retient qu'après s'être retrouvé sur des parties
qui n'ont pas servi à le trouver.

Sans réglage, `node tools/ai-duel.js` est le **banc témoin** : la même IA des deux côtés
doit sortir à égalité parfaite, preuve que le duel ne favorise aucun camp. Seize parties
de 60 tours prennent une à deux minutes.

La lecture des réglages surchargés (`chemin=valeur`) et leur pose dans `TUNING` le temps
d'un tour sont communes au duel et aux recrues : `tools/tuning-overrides.js`.

## Les recrues de l'IA : `node tools/ai-recruits.js`

Pour régler le recrutement (`doc/ai.md`/"Le recrutement") d'après l'armée qu'il donne,
là où le duel dit seulement si l'IA gagne. L'IA joue toutes les factions de la carte,
équilibrées, et l'outil fait le bilan par phase de partie :

- les **recrues** de chaque type, par faction et par partie (une faction battue compte
  jusqu'au bout), du plus recruté au moins recruté ;
- les **épargnes** : le type pour lequel elle a gardé ses fonds, et combien de fois ;
- la **part de chaque groupe** (`ai/tuning.js`/`recruit.groups`) dans la valeur des
  recrues, un type de plusieurs groupes partagé entre eux à parts égales ;
- les **unités en vie** à la fin de la phase, et leur part de la valeur de l'armée : ce
  qui survit, à lire avec ce qui se recrute (une unité qui ne meurt pas se rachète peu) ;
- les **zones qui recrutent tenues** à la fin de la phase, par sorte : une marine absente
  peut venir de ports jamais pris, et non du recrutement ;
- le **revenu** moyen d'un tour et les **fonds** qui restent après le recrutement.

Les options :

- `--maps royal_peak,passes` : les cartes, chacune son bilan (par défaut pic royal, qui
  part sans unités, avec une base par faction et des aéroports neutres) ;
- `--fog on`, `off` ou `both` (par défaut), `--incomes 50,100,200` (par défaut le revenu
  de base des règles), `--turns 60` : comme le duel ;
- `--phases 10,25` : les derniers tours des phases (par défaut : tours 1 à 10, 11 à 25,
  26 à la fin) ;
- `--set recruit.perPrice=null` : un réglage de l'IA, répétable, lu comme dans le duel ;
- `--needs` : et pour chaque phase et chaque sorte de zone, les **besoins moyens** de
  chaque type au moment où la zone recrute ou épargne, terme par terme tels qu'ils
  entrent dans la somme (la doctrine et la riposte à leur part de `specialize`, la
  variété en moins), puis combien de fois il était premier choix, payable, pris ou
  épargné. Ce qui dit pourquoi un type n'est pas pris : jamais payable, ou toujours
  devancé. Les besoins viennent des actions de recrutement (`breakdown`, `ai/recruit.js`/
  `recruitTurn`) : une zone qui ne décide rien n'y compte pas.

Le jeu n'a pas d'aléa : une même commande redonne les mêmes chiffres, et l'écart entre
deux réglages est leur effet. Les six parties de pic royal (brouillard des deux sortes,
trois revenus) prennent une vingtaine de secondes. Ensuite, le duel dit si le
changement n'a pas rendu l'IA plus faible.

## Les fronts de l'IA : `node tools/ai-fronts.js`

Pour préparer la percée (`doc/ai.md`/« Ce qu'il lui manque ») : ce que chaque faction
voit de ses secteurs disputés, tour par tour, quand l'IA joue toutes les factions d'une
carte. Un secteur est disputé pour une faction quand elle y est engagée et qu'une force
ennemie connue s'y trouve. Pour chacun, au début de son tour, d'après sa perception
(brouillard compris), les signes qu'un joueur lit avant de pousser son avantage :

- la **couverture**, sa part des forces autour du secteur (`forces` de sa posture) ;
- ses zones **menacées** (une alerte, ou une garde avec des attaquants), qui bloquent
  tout ;
- la **saturation**, la part de ses unités du secteur sans rien à faire à portée : en
  soutien, sans rôle, ou envoyées à plus de `horizon` tours ;
- le **calme**, les tours depuis le dernier coup ennemi reçu dans le secteur ;
- l'**échange**, la valeur infligée sur la valeur perdue dans le secteur, sur les cinq
  derniers tours (le coût de la cible, aux dégâts sur 100) ;
- l'**engagement** de son principal ennemi du secteur : la part de sa force connue qui
  s'y trouve (sous la moitié, il a un autre front).

Le calme et l'échange, l'outil les tire de toute la partie ; l'IA ne garde que son
journal depuis son tour précédent. Et la **dispersion** : la part de son armée à portée
de son secteur le plus disputé.

- `--maps royal_peak,passes` : les cartes (par défaut pic royal, mondialisation, les
  cols et la plaine) ; `--fog on`, `off` ou `both` (par défaut), `--incomes 50,100,200`
  (par défaut le revenu de base des règles), `--turns 40` : comme le duel ;
- `--set chemin=valeur` : un réglage de l'IA, répétable ;
- `--verbose` : et une ligne par faction, secteur disputé et tour.

Le bilan de chaque partie : la dispersion moyenne ; la part des relevés où chaque signe
est au vert (couverture 60 %, saturation 30 %, calme 3 tours, échange 2 pour 1,
engagement 50 % au plus) ; combien de signes à la fois, et la part suivie d'une zone
ennemie prise dans le secteur d'ici cinq tours ; puis chaque zone ennemie prise, avec
les signes de son secteur au tour où sa capture a commencé. Les huit parties par
défaut prennent environ une minute.

## Textes

- `python tools/check_i18n_parity.py` : parité fr/en, clés triées, typographie
  (guillemets droits signalés, espaces insécables du français). `--sort` trie et pose
  les espaces insécables. Écrit un rapport dans `tools/i18n_parity_report.txt`.
- `python tools/i18n_set.py changements.json` (fichier à créer) : ajoute, modifie ou supprime des textes
  dans toutes les langues d'un coup, puis lance la parité. `--dry-run` pour un essai.

Détail : `doc/i18n.md`.

## Sons

`build_audio_manifest.bat` (ou `python tools/build_audio_manifest.py assets
assets/manifest.json`) : regroupe les fichiers de `assets/` en pools d'après leur nom
(`hit_1.mp3`, `hit_2.mp3` forment le pool `assets/.../hit`) et écrit le manifeste que
lit le jeu. À relancer après chaque ajout, retrait ou renommage d'un son.

## Doc et code mort

- `node tools/doc-audit.js` : chaque fichier, identifiant et section cités par la doc,
  `CLAUDE.md`, `README.md` et les commentaires existe encore.
- `node tools/dead-exports.js` : les exports que personne n'importe. Un rapport à trier
  à la main : un export gardé exprès s'inscrit dans `KEPT_ON_PURPOSE`, avec sa raison
  (c'est le cas des API de `lib/` que la démo n'utilise pas encore).

## Dans le navigateur : l'enregistreur d'annonces

`tools/browser/announce-recorder.js` note tout ce qui s'écrit dans les deux régions
d'annonce, pour lire au texte près ce que reçoit le lecteur d'écran. Il observe le DOM
de l'extérieur, sans rien changer au jeu. Dans la console, page du jeu ouverte :

```js
await import(new URL("tools/browser/announce-recorder.js", location.href))
announceLog.clear()       // avant une séquence de touches
announceLog.lines()       // ["A: Tour 1, faction rouge, joueur. Infanterie rouge en A - 1, plaine", ...] (A assertive, P polite)
announceLog.overwrites()  // les assertives coupées par une suivante du même appui de touche
```

Il ne remplace pas l'écoute avec NVDA : il repère les annonces manquantes, en double ou
fausses avant qu'on aille écouter.

## Serveur de dev

`serve.bat` (ou `python dev-server.py [port]`) sert le dossier sur
`http://localhost:8000`, avec les bons types MIME (Windows sert parfois les `.js` en
texte brut, ce qui casse les modules) et sans cache. Penser à l'arrêter après usage.
