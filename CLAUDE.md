# CLAUDE.md

**Modern Wars** (nom de code) : jeu de tactique au tour par tour, générique, jouable
**entièrement au lecteur d'écran et au clavier**, dans le navigateur. Bâti sur le kit de
jeu accessible (provenance : `README.md`). Vanilla JS, pas de build. Code public, sous
licence MIT (`LICENSE`).

Ce fichier porte les PRINCIPES et la façon de travailler. Le détail de chaque domaine
vit dans `doc/` (index et convention « où va quoi » : `doc/README.md`).

## Le projet

- **Référence** : le dossier parent (`../client/`) contient l'ancien portage Python
  dont ce jeu est la refonte. On peut le lire pour retrouver une règle ou une idée
  (combat, commandants, IA), mais on ne le modifie pas, et on n'en reprend aucun
  contenu propre au jeu d'origine : noms, personnages, campagne, musiques.
- **`dev/`** est ignoré par git : notes, todo et fichiers temporaires de
  l'utilisateur. On peut y lire, on n'y range rien sans le demander.
- **Publication** prévue sur GitHub Pages depuis `main`, sans Action. Deux règles dès
  maintenant, parce que l'erreur ne se voit qu'en ligne :
  - chemins toujours relatifs (`main.js`, jamais `/main.js`) : le site vit sous
    `/modern-wars/` ;
  - noms de fichiers en minuscules et référencés avec la même casse : Windows ignore
    la casse, Pages non.

  Le jour où Pages est activé, ajouter un fichier `.nojekyll` vide à la racine.
- **Sons et licences** : gérés par l'utilisateur (`licences/`). Aucun asset
  propriétaire dans le dépôt.

## Contraintes non négociables

- **L'accessibilité est une exigence de premier ordre, pas une couche.** Tout doit être
  opérable et intelligible via NVDA + Firefox ou Chrome, au clavier seul. Si une
  fonctionnalité n'est pas accessible, elle n'est pas finie. Les règles apprises :
  `doc/accessibility.md`, à relire avant d'écrire un écran, une annonce ou un son.
- **Pas de canvas.** Le rendu visuel se fait en DOM. L'information passe par les
  **annonces au lecteur d'écran** et par l'**audio** (Web Audio via Howler).
- **Spatialisation en stéréo + volume, pas en HRTF.** La position d'une source se
  traduit en pan (`stereo`) et en volume, explicites et réglables, jamais
  `Howler.pos()` ni HRTF (`doc/audio.md`).
- **Déterminisme.** PRNG seedé (`lib/rng.js`), transactions pures, aucune source
  d'aléa non maîtrisée dans le core. Même graine + même suite de gestes = même état.
- **L'état est sérialisable** et *constitue* le format de sauvegarde. Pas d'état
  vivant planqué dans le DOM ou des variables de closure de la vue.

## Architecture

Deux axes de séparation, orthogonaux, qui ne se mélangent jamais.

**Core vs vue** — la simulation d'un côté, la présentation de l'autre :

- **`core/` — les règles du jeu, headless.** Aucun accès au DOM, à l'audio ni à une API
  navigateur. L'état est la seule source de vérité, et il ne change que par des
  fonctions PURES du core : une **transaction** par geste du joueur
  (`(état, ...) -> résultat`), avec ses REFUS (le même état, et un statut) ; pour un
  jeu en temps réel, un réducteur appelé à chaque tick. Le core peut lire une DONNÉE
  de `config/` (valeurs, tables), jamais une logique ni un registre de contenu, qui lui
  est INJECTÉ en paramètre. Exemple : `core/turn.js`.
- **`view/` — la présentation.** Traduit l'état en DOM + parole + audio, sans aucune
  règle de jeu. Elle ORCHESTRE : elle appelle la transaction d'un geste, pose l'état
  rendu, et annonce d'après ce que la transaction a FAIT, jamais d'après ce qu'elle a
  demandé. Exemple : `view/game-screen.js`.
- **Effets de bord** : pas de bus d'évènements (un seul consommateur : la vue appelle
  directement `announce()` et le son). S'il en apparaît un second, introduire alors un
  bus, réservé aux effets de bord, jamais à la logique. Pas d'introduction par
  anticipation.

**`lib/` vs le reste — mécanisme générique vs contenu du jeu** (portabilité) : `lib/` ne
connaît rien du jeu et se dépose tel quel dans un autre projet ; tout le reste est
spécifique. Test pour chaque fichier : *pourrais-je le déposer tel quel dans un jeu
différent ?*

- **Annonces (`lib/announce.js`)** : seule porte vers le lecteur d'écran. Double région,
  `assertive` pour la réponse à un geste, `polite` pour le reste. Contrat HTML
  (`index.html`) : un conteneur focusable `#game` (`role="application"`,
  `tabindex="-1"`) et deux régions `#announce-polite` / `#announce-assertive` en
  `.sr-only`.
- **Pile d'écrans (`lib/screens.js`)** : menus et jeu sont des écrans empilés ; seul le
  sommet reçoit tick, frame et clavier — un menu ouvert fige le jeu par construction.
  `lib/menu.js` fait d'un menu littéral un écran.
- **Entrée clavier** : `lib/input.js` est le SEUL attacheur d'écouteurs clavier. Un
  binding `{ keys, mods }` n'active que si les modificateurs actifs correspondent
  EXACTEMENT. Chaque écran résout SA table via `resolveAction`, jamais en comparant
  `event.key`. Chaque table se déclare par `defineBindings(id, table)` et chaque action
  a sa phrase `help.<id>.<action>` : l'aide des touches (F1, Maj+H) en est GÉNÉRÉE
  (`doc/help.md`).
- **Audio (`lib/audio.js`)** : `Howl`/`Howler` sont des globales chargées avant le
  module. L'audio ne démarre qu'après un geste de l'utilisateur.
- **Préférences et sauvegarde** : `lib/preferences.js` et `lib/save-store.js`, toute
  donnée relue est suspecte et validée (`doc/save.md`).
- **`session`** : l'état de partie en cours, possédé par `main.js` (`null` hors partie),
  lu et écrit par des accesseurs (`getSession`/`setSession`) — jamais une copie détenue
  ailleurs.

Flux : `input clavier -> transaction du core -> nouvel état (ou refus) -> la vue
annonce/sonne ce qu'elle a fait`. Pour le temps : `boucle -> tick -> nouvel état -> la
vue compare l'avant et l'après et annonce`.

```
index.html, main.js     # main.js : câblage core <-> vue, point de composition unique
verify.bat              # vérification générale (tools/verify.js)
serve.bat, dev-server.py
build_audio_manifest.bat
vendor/howler.min.js
assets/                 # sons et leur manifeste (assets/manifest.json)
licences/               # crédits et licences des sons et musiques
tools/                  # outils de dev, jamais chargés par le jeu (doc/tools.md)
dev/                    # notes de l'utilisateur, ignoré par git
doc/                    # doc de RÉFÉRENCE par domaine (index : doc/README.md)
lib/                    # portable : écrans, boucle, annonces, audio, entrée, menus,
                        # aide, i18n, préférences, sauvegarde, PRNG, vérifications
  checks/
core/                   # règles du jeu, headless
  checks/               # vérifications du core, et point d'entrée de TOUTES (index.js)
config/                 # valeurs pures, préférences et règles réglables
data/i18n/              # fr/ et en/ : un JSON par domaine, MÊMES noms des deux côtés
view/                   # présentation : écrans, menus/, sons d'interface et de la carte, sauvegarde
ai/                     # l'IA, retravaillée librement : seule entrée ai/index.js
  checks/
```

## Conventions de code

- Modules ES natifs. Pas de bundler, pas de framework, pas de dépendance npm. Les libs
  (Howler) sont vendues en dur dans `vendor/`.
- Petites fonctions pures partout où c'est possible. **Rendre les états illégaux
  non-représentables** plutôt que les valider après coup. La donnée est la source unique
  de vérité.
- Boucle : `requestAnimationFrame`, mais **pas de simulation** dans le rAF ; le core
  avance par ticks à pas fixe (`lib/loop.js`).
- **Réglages hors du code** : toute constante de *feeling* (durées, distances, volumes
  de référence) vit dans un fichier de valeurs de `config/` (objet pur, aucun import),
  jamais en dur chez son consommateur. `lib/tuning.js` porte la cascade si elle devient
  utile. Les invariants structurels restent en dur dans leur fichier.
- **Échouer au chargement, jamais en silence.** Une donnée de contenu invalide lève une
  erreur claire à la validation.
- **Casse des textes** : les NOMS en minuscules, les descriptions en phrases
  (`doc/i18n.md`).

## Domaines — à consulter AVANT d'y toucher

- **Règles du jeu** — `doc/rules.md`. La référence du core et de ses vérifications ;
  une règle qui change en code change dans ce document, DANS LA MÊME tâche. Les points
  encore à trancher se posent à moi, jamais tranchés en silence.
- **Contenu du jeu** (terrains, locomotions, unités : données et validation) —
  `doc/content.md`. **Cartes et état de partie** — `doc/maps.md`.
- **Analyse de la carte** (régions d'accès, plus tard groupes et passages, communes au
  joueur et à l'IA) — `doc/map-analysis.md`.
- **L'IA** — `doc/ai.md`. Un répertoire à part, `ai/`, qui lit le core sans que le core
  le connaisse ; ses réglages vivent chez elle, pas dans `config/`.
- **Accessibilité** — `doc/accessibility.md`. **L'écran de partie** (modes, annonces,
  menus d'actions) — `doc/interface.md`.
- **Raccourcis et aide** — `doc/help.md`.
- **Textes** — `doc/i18n.md`. Parité fr/en vérifiée par
  `python tools/check_i18n_parity.py` (`--sort` pour trier) ; textes écrits dans les
  deux langues d'un coup par `python tools/i18n_set.py`. Gabarits en sous-ensemble
  d'ICU MessageFormat (pluriel, ordinaux, choix) plus formes de nom et listes. Un nom
  glissé dans une phrase passe par `nameRef`, jamais par un texte déjà traduit, dès que
  le gabarit en choisit la forme.
- **Préférences et sauvegarde** — `doc/save.md`. **Changer la forme de l'état
  sauvegardé impose, dans LA MÊME tâche, une montée de version et sa migration.**
- **Son** — `doc/audio.md`.

## Anti-patterns à refuser (ne pas les introduire sans me demander)

- **Pas d'ECS.** Sur-ingénierie pour ce genre de jeu.
- **Pas de canvas**, pas de moteur de rendu pixel.
- **Pas de framework ni de bundler** ajouté en douce (React, Vite, etc.).
- Pas d'abstraction prématurée : on n'abstrait qu'après avoir vu le motif se répéter.
- Pas de logique métier dans la vue, ni dans un futur bus d'évènements.

## Lancer / tester

- Dev : `serve.bat` (ou `python dev-server.py`), ouvrir `http://localhost:8000`
  (`file://` casse les modules ES et le chargement audio).
- **Tout vérifier d'un coup** — `node tools/verify.js` (ou `verify.bat`) : syntaxe,
  vérifications, parité des textes, audit de la doc, rapport des exports sans usage. À
  lancer après chaque session, code ou contenu.
- **Core** — testable sans navigateur : `node tools/run-checks.js` (`node
  tools/run-checks.js turn` pour un domaine, `--verbose`, `--warnings`), ou
  `runChecks()` dans la console du jeu. Un nouveau test va dans le fichier de SON
  domaine (`core/checks/`, `lib/checks/` pour un mécanisme de `lib/`) ; un domaine reste
  autonome. Outils (`lib/check.js`) : `run`, `run.same`, `run.section`, `throws`,
  `fail`.
- **Dans le navigateur** — lire les annonces en observant les deux régions d'annonce,
  avec l'enregistreur `tools/browser/announce-recorder.js` (`doc/tools.md`).
  Après un test, arrêter le son, fermer l'onglet et arrêter le serveur. Un test trop
  long ou qui demande surtout l'oreille se passe à l'utilisateur.

## Comment travailler avec moi

- Avance par **petites étapes vérifiables**. Explique avant toute modif large.
- **Les textes que je te fournis sont à RELIRE avant de les intégrer** : fautes
  d'orthographe et d'accord, guillemets typographiques (« » en français, “ ” en anglais,
  jamais ceux du clavier), casse des noms, noms sans article, et traduction anglaise à
  écrire. Conventions : `doc/i18n.md`. Corrige sans demander, mais liste chaque
  correction dans ton compte rendu.
- **Git : tu commites, je pousse.** Après chaque tâche qui produit un changement
  cohérent et vérifié (`node tools/verify.js` vert), crée le commit toi-même, et des
  branches si besoin. Message dans mon style (`feat: ...`, `fix: ...`, `refacto: ...`,
  `chore: ...`, en anglais), **jamais de guillemets doubles `"` dedans** : des
  apostrophes `'` à la place. **Tu ne pousses jamais**, en aucune circonstance : le
  push reste à moi.
- Quand tu touches au core, ajoute ou mets à jour un moyen de le vérifier au terminal.
- Si une demande te pousse vers un anti-pattern ci-dessus, dis-le et propose
  l'alternative simple plutôt que de l'implémenter en silence.
- En cas de doute d'archi, préfère la solution la plus documentée et la plus lisible à
  la plus « maligne ».
- Commente généreusement ton code en français : le POURQUOI, pas l'historique. Les
  identifiants (variables, fonctions, clés) restent en anglais.
- **La doc fait partie du travail, pas une case à cocher après coup.** Avant de toucher
  à un domaine, consulte sa doc dans `doc/` ; après, mets-la à jour dans LA MÊME tâche
  si le comportement, le format ou la liste de cas qu'elle décrit a changé.
