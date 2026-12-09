# Raccourcis clavier et aide des touches

Contrat de référence pour les tables de raccourcis (`lib/input.js`/`defineBindings`)
et l'aide des touches, générée (`lib/help.js`).

## Principe : aucune aide écrite à la main

L'aide des touches n'est JAMAIS un écran tenu à jour : elle se construit à l'ouverture
à partir de deux choses seulement.

- Les tables de raccourcis, déclarées une fois chacune par `defineBindings(id, table)`
  (`lib/input.js`). Ce sont les mêmes tables que chaque écran résout par
  `resolveAction` : l'aide lit exactement ce que le jeu écoute.
- Une phrase par action, à la clé i18n `help.<id>.<action>`
  (`data/i18n/<langue>/help.json`), par exemple `help.map.act` = « Ouvrir les actions
  de son unité ».

Ajouter un raccourci = sa ligne dans sa table + sa phrase `help.<id>.<action>` dans
chaque langue. Rien d'autre : l'aide le montre d'elle-même. La vérification du contenu
des textes (`core/checks/i18n-content.check.js`, donc `node tools/verify.js`) signale
une action sans sa phrase, une touche sans son nom, et une phrase restée sans raccourci
après un renommage.

Tables actuelles : `global`, `cursor`, `map`, `target`, `attack`, `unload`, `scanner`, `radar`, `threats`, `info`, `recruit`, `radarResults`, `threatList` et `headings`
(`view/input.js`), `menu` (`lib/menu.js`). Une
table déclarée dans un nouveau module ajoute l'import de ce module en tête de
`core/checks/i18n-content.check.js`, pour que la vérification la voie.

## Ouverture

F1, ou Maj+H en secours (`view/input.js`/`GLOBAL_BINDINGS`) : raccourcis GLOBAUX,
interceptés avant tout écran (`lib/input.js`/`onGlobalPress`), donc disponibles depuis
le jeu comme depuis n'importe quel menu, et jamais utilisables par un écran. Le
comportement du navigateur pour F1 (sa propre aide) est neutralisé, comme pour tout
raccourci global.

## Contextuelle

L'aide montre les raccourcis de l'écran au SOMMET de la pile, et lui seul, suivis des
raccourcis globaux. Un écran le déclare par un champ facultatif :

```js
helpSections: () => [{ id: "map" }, { id: "debug", include: (action) => isDebugEnabled() }],
```

- `id` : une table déclarée par `defineBindings` ; l'ordre des sections est l'ordre de
  lecture, puis celui des actions dans chaque table.
- `include(action)` (facultatif) : filtre de pertinence.
- `without` (facultatif) : l'id d'une table résolue AVANT celle-ci, qui l'emporte : les
  touches qu'elle prend avec les mêmes modificateurs ne se disent pas dans cette
  section, et une action qui n'en garde aucune disparaît (`lib/input.js`/
  `withoutClaimedKeys`).

| Écran | Sections |
|---|---|
| L'écran de partie (`view/game-screen.js`) | `map` en explorant, `target` en visant une destination, `attack` en visant une cible, `unload` en visant où débarquer ; puis, dans tous les modes, `cursor` (les flèches), `scanner`, `radar`, `threats` et `info` |
| Tout menu (`lib/menu.js`) | `menu`, sans ce qui ne sert à rien dans CE menu : gauche et droite sans entrée réglable, Ctrl+gauche et droite sans curseur gradué, Ctrl+haut et bas sans entrée vide, Échap dans un menu qu'on ne ferme pas ainsi ; puis, si le menu a ses touches propres (`menu.keys`), leur table, et `menu` tait les touches qu'elle prend |
| Le menu de recrutement | `menu` sans Espace, puis `recruit` (Espace : la fiche du type) |
| Le menu des résultats du radar | `menu` sans Espace, puis `radarResults` (Espace : la fiche du résultat) |
| Le menu des menaces d'une case | `menu` sans Espace, puis `threatList` (Espace : la fiche de l'unité) |
| Toujours, à la suite | `global` (`main.js`) |

Un écran SANS `helpSections` n'ouvre pas d'aide : c'est voulu pour un écran vide posé
le temps d'un chargement (il gèle le jeu et sera retiré à la fin du chargement, qui
retirerait l'aide à sa place). L'aide ne s'ouvre pas non plus sur elle-même.

Un écran peut aussi fournir `wrapOverlay(screen)`, appliqué à l'écran d'aide avant de
l'empiler : un jeu s'en sert pour faire taire ses sons continus pendant la lecture,
comme sous tout menu.

## L'écran d'aide

Un MENU ordinaire (`lib/menu.js`), en LECTURE SEULE : une entrée par action,
« <action> : <touches> » (gabarit `help.entry`, l'action d'abord), les touches d'une
même action lues en alternative (« Marquer ou démarquer la case : Entrée ou Espace »,
`{keys, list, or}`). Entrée ne fait rien : jamais une action exécutée depuis l'aide. Il
hérite de tout ce qu'a un menu (position, étoile de limite, Début et Fin, cyclage) ;
Échap le referme et l'écran couvert se réannonce. Liste plate, sans sous-titres.

## Noms des touches

`lib/input.js`/`describeBinding` : une lettre ou un chiffre s'écrit tel quel en
majuscule, une touche de fonction aussi (F1) ; toute autre touche a un nom fourni par
la langue, `key.<Touche>` (`key.ArrowUp` = « Flèche haut », `key.Space` pour l'espace),
et chaque modificateur `key.mod.<mod>` (« Maj », « Ctrl »), dans l'ordre Ctrl, Alt,
Maj, joints par « + » (« Ctrl+Flèche haut », « Maj+H »).
