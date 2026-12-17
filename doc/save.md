# Préférences et sauvegarde

Deux magasins distincts, sur le même patron : une donnée versionnée, gardée dans le
stockage local du navigateur, exportable et importable dans un fichier, et relue comme
une donnée SUSPECTE (validée avant d'être crue). Ils ne partagent ni clé ni format : les
préférences sont les choix de l'utilisateur, la sauvegarde est une partie.

## Préférences

Mécanisme : `lib/preferences.js`/`createPreferenceStore`. Branché dans
`config/preferences.js`, qui déclare les CONTRAINTES de chaque préférence
(`PREF_CONSTRAINTS`) :

| Type | Contrainte | Exemple |
|---|---|---|
| `number` | `min`, `max`, `default` | `masterVolume`, 0 à 100, 20 par défaut |
| `boolean` | `default` | `menuCycling`, non par défaut |
| `string` | `values`, `default` | `locale`, `auto`, `fr` ou `en` |

Ces contraintes sont la SOURCE UNIQUE : la validation de ce qui est relu et les menus
qui règlent la préférence (bornes et défaut d'un slider) les lisent, jamais une seconde
définition.

- Lecture : `getPref(clé, PREF_CONSTRAINTS.clé.default)`, relue à chaque usage.
- Écriture : `setPref(clé, valeur)`, persistée aussitôt. Les menus d'options le font
  d'eux-mêmes (`prefKey`, `lib/menu.js`).
- Remise aux défauts : `resetAllPrefs()` (Options, avec confirmation), ou clé par clé
  pour un sous-menu (Options > Audio, sans confirmation).
- Fichier : `exportPreferences()` et `importPreferences(file)` (Options > Sauvegarde).
- Relecture : format `{ version, prefs }` ; une version inconnue repart des défauts ;
  chaque valeur hors type, hors bornes ou inconnue est ignorée en silence ; un stockage
  absent ou illisible donne les défauts, jamais une exception : le jeu démarre toujours.

Les préférences du kit : la langue, six volumes (principal, effets, icônes sonores, présences,
déplacements, interface), les trois comportements des menus (cyclage, étoile de limite, position) et le son de
sauvegarde. Celles du jeu, toutes dans Options > Partie
(`view/menus/game-options-menu.js`) : le déroulé d'une partie, ce que disent la carte
(intégrité des unités indemnes) et l'historique (le sol après chaque coordonnée) et le sens de numérotation des lignes. Ajouter une préférence : `doc/getting-started.md`/"Ajouter une préférence".

## Sauvegarde de la partie

Mécanisme : `lib/save-store.js`/`createSaveStore`. Branché dans `view/save-storage.js`,
avec la validation du core (`core/game.js`/`validateGameState`, qui reçoit le contenu du
jeu).

L'état de la partie EST la sauvegarde : un objet plat et sérialisable, écrit tel quel
dans une enveloppe `{ version, data }`. Rien n'est recalculé à l'écriture, rien de
vivant n'est caché ailleurs (dans le DOM, dans une variable d'un écran).

### Quand la partie est sauvegardée

Pour l'instant : à la demande, « Sauvegarder » dans le menu pause, ou Maj+S sur la
carte. Le résultat est dit par un écran-message depuis le menu pause, par une annonce
sur la carte (« Partie sauvegardée. », ou l'échec si le stockage est indisponible) et le son de sauvegarde le confirme, s'il n'a pas été coupé dans les
options. Le son seul ne suffit jamais : il est désactivable. Une sauvegarde
automatique (à chaque tour, à la fin d'une bataille) appelle le même `saveGame`, sans
son si elle ne doit pas se faire remarquer (`{ playSound: false }`).

### Reprendre

Le menu principal relit la sauvegarde à chaque affichage : « Continuer » n'apparaît que
si elle est CHARGEABLE (lue, désobscurcie, migrée et validée). « Commencer la partie »
(`doc/interface.md`/"Commencer une partie") demande confirmation dès qu'une sauvegarde
est PRÉSENTE, même illisible, puisque la prochaine sauvegarde l'écrasera. Rien n'est effacé tant que la nouvelle partie n'est
pas sauvegardée.

### Relecture

Une donnée lue passe, dans l'ordre (`lib/save-store.js`, en-tête) :

1. le désobscurcissement si elle porte le préfixe `OBF1:` ;
2. le JSON ;
3. l'enveloppe `{ version, data }` ;
4. les migrations, une version à la fois ;
5. la validation du jeu.

Chaque échec rend `{ success: false, reason }` (`absent`, `storage`, `read`,
`obfuscation`, `parse`, `format`, `version`, ou la raison de la validation) : jamais une
exception, jamais une lecture approximative.

L'obscurcissement (`lib/obfuscate.js`) décourage l'édition à la main d'un fichier de
partie ; il ne protège rien (la clé est livrée avec le jeu). Un texte en clair reste
lisible.

### Export et import de fichier

Options > Sauvegarde. L'export (partie ou préférences) ouvre la fenêtre « Enregistrer
sous » native quand le navigateur la propose (Chrome, Edge) ; sinon (Firefox), le
fichier est téléchargé. Mécanisme : `lib/download.js`/`saveTextFile`. La description de
l'entrée dit à l'avance lequel des deux s'applique ; une annonce confirme le résultat
après la fermeture de la fenêtre.

L'import d'une partie valide le fichier AVANT toute confirmation, puis :

- en partie : confirmation, et la partie importée remplace la partie en cours ;
- depuis le menu principal : la partie importée démarre (`main.js`/`adoptImportedGame`),
  après confirmation seulement si une sauvegarde locale existe.

### Changer la forme de l'état

Une partie déjà sauvegardée par un joueur garde la forme de sa version. Changer cette
forme (un champ renommé, ajouté, restructuré) :

1. monter `STATE_VERSION` dans `core/game.js`, à côté de la forme de l'état ;
2. ajouter la migration de l'ancienne version vers la nouvelle dans
   `stateMigrations(content)` (`core/migrations.js`) : sa clé 2 lit un état de la version 2 et rend un état
   de la version 3 (chaque unité reçoit `passed: false`). Le contenu est fourni,
   comme partout dans le core : la migration 3 -> 4 y lit la réserve de munitions de
   chaque type d'unité. Elle reçoit une donnée pas encore validée : elle ne suppose
   rien de sa forme ;
3. adapter la validation du core à la nouvelle forme ;
4. une vérification qui migre un état de l'ancienne version et le valide
   (`core/checks/game.check.js`, section « migrations de la sauvegarde »).

`view/save-storage.js` branche cette version et ces migrations sur le magasin.

Versions : 1, le plateau de démonstration du kit ; 2, la partie ; 3, la marque de tour
passé (`passed`) ; 4, l'intégrité et les munitions des unités, la défaite des factions ;
5, les zones ; 6, les fonds des factions (à 0 pour une partie reprise : le revenu du
tour en cours n'a jamais été versé, il le sera au tour suivant) ; 7, la marque de
capture des unités (`captured`) ; 8, le numéro des unités (`number`, attribué dans
l'ordre des ids) ; 9, l'historique (`history`, vide pour une partie reprise) ; 10, le niveau et
l'expérience des unités ; 11, le brouillard (`fog`, faux pour une partie reprise) et ce
que savent les factions des zones (`known`) ; 12, un journal par faction (`journals`,
copié de l'historique commun pour chaque faction encore en jeu, vide pour une
éliminée) ; 13, la furtivité des unités (`hidden`, faux pour une partie reprise) ; 14, le mouvement
dépensé et la marque d'interruption (`spent` à 0, `halted` faux pour une partie
reprise) ; 15, le chargement des transports (`cargo`, vide pour une partie reprise) ;
16, la zone des entrées d'embarquement et de débarquement des journaux (`ground`, celle
de la case du transport ou du débarquement, telle qu'elle est à la reprise) ; 17, le
sol de chaque case citée par une entrée de journal (`grounds`, qui remplace `ground` :
la zone gardée quand l'entrée en avait une, sinon celle de la reprise) ; 18, les fusées
éclairantes allumées (`flares`, aucune pour une partie reprise) ; 19, les matériaux des
unités (`materials`, réserve pleine pour une partie reprise, à bord comme sur la carte) ;
20, le revenu de base de la partie (`baseIncome`, 100 pour une partie reprise) ; 21, le
carnet de chaque faction (`notes`, vide pour une partie reprise : l'IA y repart de
rien) ; 22, le tempérament de chaque faction (`temper`, équilibré pour une partie
reprise : l'ordinateur y jouait sans style) ; 23, les zones de recrutement qui ont
passé leur tour (`passedZones`, aucune pour une partie reprise).

Jamais une étape sautée : une sauvegarde de la version 2 passe par 3 puis 4. Une
migration manquante, ou une sauvegarde plus récente que le jeu, est refusée.

Pendant le développement, avant toute version publiée, il suffit de lancer une nouvelle
partie : pas de migration à écrire pour ses propres sauvegardes de test. La version 2
(la partie) a ainsi remplacé la version 1 (le plateau de démonstration du kit) sans
migration : une sauvegarde de la version 1 est refusée. Une migration qui tient en
une ligne s'écrit quand même : elle garde les parties de test en cours.

Renommer un contenu (un id d'unité, une clé de texte) cité dans l'état sauvegardé est
aussi un changement de forme : sans migration, une ancienne partie citerait un contenu
qui n'existe plus. Templeton tient pour cela une table de renommages, appliquée à la
relecture (`config/save-renames.js` dans Templeton) : à reprendre quand le jeu aura du
contenu nommé dans son état.
