# Modern Wars

Nom de code provisoire. Un jeu de tactique au tour par tour, générique, jouable
entièrement au lecteur d'écran et au clavier, dans le navigateur. Vanilla JS, modules
ES, aucun build, aucune dépendance npm.

Le jeu est en tout début de construction : une carte de test, deux factions jouées sur
le même clavier, qui déplacent leurs unités et finissent leur tour ; avec le socle du
kit sur lequel il est bâti (menus, options, sauvegarde, aide des touches).

## Démarrer

1. `serve.bat` (ou `python dev-server.py`), puis `http://localhost:8000`.
2. `verify.bat` (ou `node tools/verify.js`) : tout doit être vert.
3. Lire `CLAUDE.md` (les principes), puis `doc/getting-started.md` (les recettes) et
   `doc/accessibility.md`.

## Organisation

```
index.html, main.js     # page et point de composition unique
lib/                    # le socle portable : ne connaît rien du jeu
  checks/               # ses vérifications
core/                   # les règles du jeu, sans DOM ni audio
  checks/               # point d'entrée de TOUTES les vérifications
config/                 # valeurs : préférences, réglages du jeu
data/i18n/              # textes, un fichier par domaine, fr/ et en/
view/                   # la présentation : écrans, menus, sons d'interface, sauvegarde
assets/                 # sons et leur manifeste
vendor/                 # Howler
licences/               # crédits et licences des sons et musiques
tools/                  # outils de dev, jamais chargés par le jeu
doc/                    # doc de référence par domaine (index : doc/README.md)
```

## Provenance

Bâti sur le kit de jeu accessible, version 0.1.0, lui-même extrait de Templeton (un jeu
d'exploration audio du même auteur) au commit `399fcc4`. Une amélioration de `lib/`
faite d'un côté se reporte à la main de l'autre, en comparant les deux dossiers.

Écarts de `lib/` avec le kit, à reporter dans Templeton :

- **Les touches propres à un menu** (2026-12-09) : `menu.keys = { id, onAction }` dans
  `lib/menu.js`, une table résolue avant celle des menus (ici, Espace qui ouvre une fiche
  au lieu de valider) ; la section d'aide `without` dans `lib/help.js`, qui tait les
  touches qu'une autre table prend ; `withoutClaimedKeys` dans `lib/input.js`. Avec leurs
  vérifications (`lib/checks/menu.check.js`, `help.check.js`, `input.check.js`).
- **Les valeurs hors des préférences** (2026-12-10) : un toggle et un choix acceptent,
  comme un slider, `getValue`/`setValue` à la place de `prefKey` (`lib/menu.js`), pour
  régler autre chose qu'une préférence (la configuration d'une partie).
- **La ligne d'une entrée à valeur** (2026-12-10) : « libellé : valeur. Explication. »
  au lieu de « libellé, valeur : explication », l'explication en dernier ;
  `formatValueLine` dans `lib/menu.js`, gabarits `menu.value` et `menu.value_described`,
  et sa vérification (`lib/checks/menu.check.js`).
- **L'explication propre d'une valeur de choix** (2026-12-10) : `descriptionKey` dans
  les `choices` d'un choix remplace l'explication de l'entrée et suit le nom de la
  valeur quand on y passe (`lib/menu.js`/`choiceDescriptionKey`), avec sa vérification.
- **Les entrées indisponibles** (2026-12-12) : `unavailable` sur une entrée d'un menu
  (`lib/menu.js`) fait jouer le son de refus quand le curseur y arrive (un achat trop
  cher), avant d'entendre la ligne.
- **La borne basse du passe-haut** (2026-12-17) : `setHighpass` d'un son positionné
  (`lib/audio/positioned.js`) descend à 20 Hz (`MIN_HIGHPASS_FREQ_HZ`,
  `lib/audio/levels.js`), où il ne retire rien, au lieu des 300 Hz du passe-bas : on peut
  l'ouvrir et le fermer en continu.
- **`mix(from, to, share)`** (2026-12-17) dans `lib/math.js` : l'interpolation linéaire.

## Licence

Le code est sous licence MIT (`LICENSE`). Les sons et musiques ont chacun leur licence,
listée dans `licences/`.
