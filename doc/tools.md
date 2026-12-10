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
   échouer.

## Vérifications : `node tools/run-checks.js`

Les vérifications du core, du contenu des textes et des mécanismes de `lib/`, sans
navigateur. `node tools/run-checks.js turn menu` pour certains domaines, `--verbose`
pour voir aussi les réussites, `--warnings` pour les avertissements attendus. Point
d'entrée et liste des domaines : `core/checks/index.js`. Dans le navigateur, la même
chose : `runChecks()` dans la console.

Où va un nouveau test : `core/checks/<domaine>.check.js` pour une règle du jeu,
`lib/checks/<domaine>.check.js` pour un mécanisme portable de `lib/` ; un domaine reste
autonome (il construit ses propres données) ; chaque nouveau domaine a sa ligne dans
`SUITES`.

## Analyser une carte : `node tools/analyze-map.js`

Ce que le core reconnaît de la géographie d'une carte (`doc/map-analysis.md`), en
texte : ses régions d'accès, les locomotions qui partagent la même regroupées, leur
taille, leur étendue et leurs zones avec leur propriétaire au départ ; puis ses régions
de terrain, par terrain, de la plus grande à la plus petite ; ses passages ; ses groupes
d'unités au départ, vus par la première faction.
`node tools/analyze-map.js test` pour certaines cartes seulement.

## Le journal de l'IA : `node tools/ai-journal.js`

Ce que chaque faction verrait, craindrait et viserait au début d'une partie, d'après
l'IA (`doc/ai.md`/"Le journal") : pour régler ses poids (`ai/tuning.js`) sans le
navigateur. La plaine rase par défaut ; `node tools/ai-journal.js passes archipelago`
pour d'autres cartes, `--fog` pour le brouillard. Les noms sont ceux du jeu, en
français.

`--turns 20` fait jouer une partie entière à l'IA, toutes les factions à l'ordinateur,
jusqu'au tour 20 ou à la victoire : pour chaque tour de chaque faction, son journal puis
ses gestes (`--brief` : les gestes seulement), puis le bilan (vainqueur, unités, zones
et fonds de chacune).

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
