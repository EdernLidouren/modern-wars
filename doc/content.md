# Le contenu du jeu

Les entités du jeu (terrains, locomotions, unités, plus tard zones et armes) sont des
DONNÉES, jamais du code : on ajoute une unité ou on change un coût de mouvement sans
toucher aux règles. Les règles qui s'en servent : `doc/rules.md`.

## Où il vit, comment il est chargé

```
data/content/
  locomotions.json   # une table par fichier : { id: entrée }
  terrains.json
  units.json
  index.js           # charge les tables (fetch), les fait valider, exporte CONTENT
core/content.js      # validateContent : la validation et le registre
```

- Du JSON pur, comme les textes (`doc/i18n.md`) : aucune logique possible, lisible par
  n'importe quel outil.
- `data/content/index.js` est le point d'accès unique. Le registre est passé au core en
  paramètre par `main.js`, le point de composition, dès que la partie s'en sert ; le
  core ne l'importe jamais, ce qui lui permet de se vérifier sur de petits contenus
  construits à la main.
- **Échec au chargement** : `core/content.js`/`validateContent` lève une erreur à la
  première faute, qui nomme la table, l'entrée et le champ (« Contenu : units.scout :
  champ(s) inconnu(s) "movment". »). Le jeu ne démarre pas sur un contenu faux.
- Le registre rendu est gelé en profondeur : aucune règle ne peut le modifier.

## Identifiants

Minuscules ASCII, chiffres et soulignés, une lettre en tête : `light_tank`. Un
identifiant sert de valeur dans les sauvegardes et de morceau de clé de texte : le
renommer casse les deux.

## Les tables

Seuls existent les champs dont une règle a déjà besoin. Chaque étape du jeu ajoute les
siens, avec leur validation et une ligne ici. Tout champ inconnu est refusé, pour
qu'une faute de frappe ne passe jamais en silence.

| Table | Champ | Valeur |
|---|---|---|
| `locomotions` | `layer` | `surface` ou `air` : la couche (traversée, embuscade) |
| `terrains` | `moveCosts` | `{ <locomotion>: coût }`, coût entier d'au moins 1 ; une locomotion absente ne peut ni traverser ni occuper le terrain |
| `units` | `locomotion` | une locomotion de la table `locomotions` |
| `units` | `movement` | points de mouvement par tour, entier d'au moins 1 |

Exemple réel (`data/content/terrains.json`) : la forêt coûte 1 à l'infanterie et à
l'hélicoptère, 2 au tank, et ne figure pas dans les coûts du navire, qui ne peut donc
pas y entrer.

```json
"forest": { "moveCosts": { "helicopter": 1, "infantry": 1, "tank": 2 } }
```

## Noms traduits

Le contenu ne porte que des identifiants. Les noms vivent dans les textes, avec **un
fichier de textes par table de contenu, sous le même nom** : la table
`data/content/units.json` a ses textes dans `data/i18n/<langue>/units.json`. Ainsi aucun
fichier de textes ne grossit avec tout le contenu à la fois, et l'on sait toujours où
chercher. Une table nouvelle (zones, armes...) amène son fichier de textes dans chaque
langue, et son nom dans `DOMAINS` (`data/i18n/index.js`).

Chaque entrée a son nom sous `<préfixe>.<id>.name`, le préfixe étant le nom de la
table au singulier : `locomotion.`, `terrain.`, `unit.`. Ses autres textes (une
description...) viendront sous le même `<préfixe>.<id>.`. Un nom s'écrit en minuscules
(`doc/i18n.md`/"Casse : noms en minuscules, phrases normales") ; ses formes (`def`,
genre...) s'ajoutent quand un gabarit en a besoin. Le domaine `content` des
vérifications signale tout nom manquant dans une langue.

## Ajouter une entrée

1. Son entrée dans la table, sous un identifiant neuf.
2. Son nom dans chaque langue, dans le fichier de textes de sa table
   (`python tools/i18n_set.py`, `doc/i18n.md`).
3. `node tools/verify.js` : la validation et les noms sont vérifiés par le domaine
   `content` (`core/checks/content.check.js`).

## Le contenu de test

En attendant les fiches définitives, un petit jeu d'entités sert aux premiers tests :
plaine, forêt, route, montagne, mer ; infanterie, tank léger, hélicoptère, corvette.
Ses valeurs sont provisoires.
