# Prise en main : les recettes

Chaque recette dit quels fichiers toucher, dans quel ordre, avec un exemple réel tiré
du jeu. Les principes sont dans `CLAUDE.md`, les règles d'accessibilité dans
`doc/accessibility.md`.

## Lancer le jeu

1. Double-cliquer `serve.bat` (ou `python dev-server.py`), puis ouvrir
   `http://localhost:8000`. Jamais `file://` : les modules ES et le chargement des sons
   y sont refusés. `python -m http.server` marche souvent, mais Windows peut y servir
   les `.js` en `text/plain`, ce qui casse les modules : `dev-server.py` force les bons
   types.
2. Appuyer sur une touche : l'audio démarre au premier geste.
3. Le parcours : menu principal, « Mode classique », une carte, sa configuration
   (« Commencer la partie », en dernier), l'écran de passage (la carte de test se joue
   sous le brouillard : Entrée sur « Commencer le tour »), la carte
   (flèches, Entrée sur une de ses unités pour ses actions, Retour arrière pour « où
   suis-je », F1 pour l'aide), Échap pour la pause (finir le tour, sauvegarder,
   options, retour au menu principal). Le détail : `doc/interface.md`.

Vérifier tout le projet : `verify.bat` (ou `node tools/verify.js`), voir `doc/tools.md`.

## Partir du kit pour un nouveau projet

Copier le dossier entier, puis changer ce qui porte le nom du kit. Chacun de ces noms
est lu par le navigateur ou écrit sur le disque du joueur : à fixer une fois, au début.

- `config/preferences.js` : `storageKey`, `fileName`, `fileDescription` ;
- `view/save-storage.js` : `storageKey`, `obfuscationKey`, `fileName` ;
- les textes qui citent ces noms de fichiers : `menu.save.exported_download` et
  `save.exported_download` (`data/i18n/<langue>/save.json`) ;
- le nom du jeu : `menu.main.title`, `menu.page.title`, `menu.page.game_area`
  (`data/i18n/<langue>/menus.json`) et les valeurs du premier affichage dans
  `index.html` ;
- `CLAUDE.md` : le nom et le but du projet, en tête ;
- `README.md`, `CHANGELOG.md` : ceux du projet.

Puis remplacer la démo du kit par le jeu. Ici, c'est fait : le plateau de
démonstration a laissé la place à `core/game.js`, `core/turn.js` et
`view/game-screen.js`. Le reste (menus, options, sauvegarde, aide) est resté tel quel.

## Où mettre les règles du jeu

Dans `core/`, jamais dans la vue. `core/turn.js` montre la forme :

- l'état est un objet PLAT et sérialisable, qui EST la sauvegarde ;
- chaque geste du joueur est une TRANSACTION pure, `(état, ...) -> résultat` : le
  nouvel état, ou un REFUS (le même état, et un statut qui dit pourquoi) ;
  `passUnit` rend `{ state, status }`, `status: "already_passed"` pour une unité qui
  a déjà passé son tour ;
- le core ne touche ni au DOM, ni à l'audio, ni au navigateur : il se vérifie au
  terminal (`core/checks/turn.check.js`) ;
- l'aléa passe par un PRNG seedé (`lib/rng.js`), dont la graine fait partie de l'état :
  même graine et mêmes gestes donnent la même partie ;
- les valeurs de réglage vivent dans `config/`, un fichier de valeurs par domaine (un
  objet pur sans import), créé au premier besoin.

La vue (`view/game-screen.js`) appelle la transaction, pose l'état rendu par
`setSession`, et annonce d'après ce que la transaction a FAIT, jamais d'après ce
qu'elle a demandé. Pour un jeu en temps réel, le temps passe par un réducteur appelé à
chaque tick (`onTick` de l'écran), et la vue annonce d'après la différence entre deux
états.

## Ajouter un menu

Un menu est un objet littéral ; `makeMenuScreen(menu, t)` (`lib/menu.js`) en fait un
écran. Exemple : `view/menus/navigation-menu.js`.

```js
pushScreen(makeMenuScreen({
  title: "menu.example.title",          // une CLÉ, jamais un texte traduit
  closable: true,                        // Échap le ferme
  entries: [
    { label: "menu.example.go", onActivate: () => doIt() },                    // action
    { label: "menu.example.info" },                                            // lecture seule
    { kind: "toggle", labelKey: "menu.example.flag", descriptionKey: "menu.example.flag.description",
      prefKey: "someFlag", default: PREF_CONSTRAINTS.someFlag.default },       // oui/non
    { kind: "slider", labelKey: "menu.example.level", prefKey: "level", min: 0, max: 10,
      step: 1, bigStep: 5, default: 5, onChange: (value) => apply(value) },    // valeur bornée
    { kind: "choice", labelKey: "menu.example.mode", prefKey: "mode", default: "a",
      choices: [{ value: "a", labelKey: "menu.example.mode.a" }, { value: "b", labelKey: "menu.example.mode.b" }] },
    { label: "menu.options.back", onActivate: () => popScreen() },
  ],
}, t));
```

Le modèle complet (`placeholder`, `closesMenu`, `labelParams`, `titleParams`, `notice`,
valeur transitoire `getValue`/`setValue`, `format`) est dans l'en-tête de `lib/menu.js`.
Un résultat important s'annonce par un écran-message,
`pushScreen(makeMessageScreen("cle.du.message", t))`. Une action destructive passe
par `openConfirmation` (`view/menus/confirmation.js`).

## Ajouter un écran qui n'est pas un menu

Un objet aux champs facultatifs, empilé par `pushScreen` (`lib/screens.js`). Exemple :
`view/game-screen.js`.

- `onEnter()` : il devient le sommet (empilé, ou révélé par la fermeture d'un menu) :
  il dit où l'on est ;
- `onExit()` : il est retiré ;
- `onKeyDown(event)` : `resolveAction(SA_TABLE, event.key, event.mods)`, puis
  `event.preventDefault()` si l'action est la sienne ;
- `onTick()` : à pas fixe (60 par seconde), seulement au sommet ; `onFrame(deltaMs)` :
  au rythme réel de l'affichage ;
- `helpSections()` : les tables de touches que montre l'aide F1 sur cet écran.

Retour arrière dit « où suis-je » ; Échap ouvre la pause ou ferme l'écran.

## Ajouter une table de touches

1. Dans `view/input.js` (ou le module de l'écran) :
   `export const MY_BINDINGS = defineBindings("myScreen", { act: { keys: ["a"], mods: [] } })`.
   Plusieurs touches peuvent porter la même action (`keys: ["Enter", " "]`).
2. Une phrase par action, dans chaque langue : `help.myScreen.act`
   (`data/i18n/<langue>/help.json`).
3. Une touche qui n'est pas une lettre a son nom, `key.<Touche>` (les flèches, Entrée,
   Échap, Espace... existent déjà).
4. L'écran la déclare dans `helpSections: () => [{ id: "myScreen" }]`.
5. Si la table vit dans un nouveau module : son import en tête de
   `core/checks/i18n-content.check.js`, qui vérifie alors chaque phrase et chaque nom.

Détail : `doc/help.md`.

## Ajouter un texte

Dans les deux langues d'un coup, avec `tools/i18n_set.py` :

```json
{ "fr": { "board.unit.name": "unité" }, "en": { "board.unit.name": "unit" } }
```

`python tools/i18n_set.py changements.json` (fichier à créer) range chaque clé, trie,
pose les espaces insécables du français et vérifie la parité. Conventions (casse,
guillemets « » et “ ”, gabarits avec pluriel, choix, listes, formes de nom) :
`doc/i18n.md`. Un nouveau domaine (un nouveau fichier `.json`) s'ajoute dans chaque
langue ET dans `DOMAINS` (`data/i18n/index.js`).

## Ajouter une préférence

1. Sa contrainte dans `config/preferences.js`/`PREF_CONSTRAINTS` : type, défaut,
   bornes ou valeurs.
2. Son entrée dans un menu d'options (toggle, slider ou choice), qui lit `min`, `max`
   et `default` dans `PREF_CONSTRAINTS`.
3. Sa lecture là où elle sert : `getPref(clé, PREF_CONSTRAINTS.clé.default)`.

Rien d'autre : persistance, validation à la relecture, export, import et remise aux
défauts la couvrent d'elles-mêmes. Détail : `doc/save.md`.

## Ajouter un son

1. Déposer le fichier dans `assets/sounds/<dossier>/`, nommé avec un suffixe
   numérique : `hit_1.mp3`. Ajouter `hit_2.mp3` plus tard fait alterner les deux au
   hasard, sans toucher au code.
2. Régénérer le manifeste : `build_audio_manifest.bat`.
3. Le jouer par sa clé de pool, `assets/sounds/<dossier>/hit` :
   - un son d'interface : `playInterfaceSound(clé, "description")`
     (`view/menu-sounds.js`) ;
   - un son du jeu : `playOneShot(resolveAsset(clé), { volume: effectsVolumeFactor() })`
     (`lib/audio.js`, `lib/assets.js`, `view/audio-volumes.js`), et `stereo` pour le
     placer à gauche ou à droite.
4. Sa licence dans `licences/`.

Un son positionné qui suit une unité, une musique, une ambiance : `doc/audio.md`.

## Sauvegarder l'état et changer sa forme

Le jeu sauvegarde la session telle quelle (`view/save-storage.js`), relue et validée
par `core/game.js`/`validateGameState`. Changer la forme de l'état d'une version
publiée : `doc/save.md`/"Changer la forme de l'état".

## Vérifier

- `node tools/verify.js` (ou `verify.bat`) : tout, à lancer après chaque session.
- Un test du core va dans `core/checks/<domaine>.check.js`, inscrit dans
  `core/checks/index.js` ; un test d'un mécanisme de `lib/` dans
  `lib/checks/<domaine>.check.js`. Outils : `run`, `run.same`, `run.section`, `throws`
  (`lib/check.js`).
- Dans le navigateur : `runChecks()` dans la console.

## Rajouter un mode debug

Le kit n'en a pas, mais Templeton s'en sert tous les jours : un drapeau non persisté,
basculé par Ctrl+D, qui ouvre des touches et des menus réservés au développement, et
un journal des avertissements lisible au lecteur d'écran. Pour le remettre :

1. `config/debug.js`, à créer : le drapeau, jamais une préférence (il ne doit survivre ni à un
   rechargement ni à une sauvegarde).

   ```js
   let debugEnabled = false;
   export const isDebugEnabled = () => debugEnabled;
   export function setDebugEnabled(value) { debugEnabled = Boolean(value); }
   ```

2. `view/input.js` : l'action dans la table globale,
   `toggleDebug: { keys: ["d"], mods: ["ctrl"] }` (Ctrl, jamais Alt), et ses phrases
   `help.global.toggleDebug` (« Activer ou désactiver le mode debug » / « Turn debug
   mode on or off »).
3. `main.js` : la bascule, et l'aide qui ne la montre qu'en mode debug.

   ```js
   function toggleDebug() {
     setDebugEnabled(!isDebugEnabled());
     announce(t(isDebugEnabled() ? "debug.on" : "debug.off"), { assertive: true });
   }
   window.toggleDebug = toggleDebug; // aussi depuis la console
   const GLOBAL_HELP_SECTIONS = [{ id: "global", include: (action) => action !== "toggleDebug" || isDebugEnabled() }];
   onGlobalPress(GLOBAL_BINDINGS, (action) => {
     if (action === "toggleDebug") toggleDebug();
     if (action === "openHelp" || action === "openHelpAlt") openHelp(t, { globalSections: GLOBAL_HELP_SECTIONS });
   });
   ```

4. Les touches de debug d'un écran : dans sa table, filtrées de l'aide par
   `helpSections: () => [{ id: "map", include: (action) => !action.startsWith("debug") || isDebugEnabled() }]`,
   et ignorées dans `onKeyDown` hors mode debug.
5. Le journal (facultatif) : `lib/warning-log.js`/`createWarningLog()` dans un module
   à créer, `view/debug-warnings.js` ; `setI18nWarningHandler` (`data/i18n/index.js`) y envoie
   les textes de travers. Un menu le lit : une entrée par avertissement (lecture seule,
   `label` + `labelParams`), puis « Vider le journal » ; textes `debug.warnings.title`
   (« Avertissements : {count} »), `debug.warnings.empty`, `debug.warnings.clear`,
   `debug.warnings.i18n` (« Texte : {message} »). Modèle complet :
   `view/debug-warnings.js` et `view/menus/debug-warnings-menu.js` de Templeton.
