# Le son

Le moteur audio est `lib/audio.js` et ses modules (`lib/audio/`), sur Howler
(`vendor/howler.min.js`). Il ne connaît rien du jeu : que des chemins de fichiers et des
nombres. Sa documentation détaillée vit dans l'en-tête de chaque module de
`lib/audio/` : elle voyage avec lui. Cette page dit quoi utiliser pour quoi.

## Mise en place (déjà faite dans le kit)

- Howler est chargé en `<script>` classique AVANT le module `main.js` (`index.html`) :
  `Howl` et `Howler` sont des globales, jamais importées.
- L'audio ne démarre qu'après un geste de l'utilisateur : `main.js` branche
  `ensureAudioUnlocked` sur le premier appui (`lib/input.js`/`initInput`).
- Les volumes des préférences sont appliqués au démarrage (`view/audio-volumes.js`/
  `applyVolumePreferences`) : sans cela, Howler jouerait à 100 %.
- Les fichiers sont désignés par une clé de pool, résolue par `lib/assets.js`/
  `resolveAsset` d'après `assets/manifest.json` (généré par
  `build_audio_manifest.bat`). `assets/sounds/ui/select` désigne `select_1.mp3`, ou
  tire au hasard entre `select_1.mp3`, `select_2.mp3`... s'il y en a plusieurs.

## Quoi utiliser

| Besoin | API (`lib/audio.js`) | Exemple dans le kit |
|---|---|---|
| Un son d'interface (menus, confirmation) | `playInterfaceSound`, `playMenuSound` (`view/menu-sounds.js`) | les sons des menus, le son de sauvegarde |
| Un son ponctuel du jeu (un coup, un pas) | `playOneShot(chemin, { volume, stereo, rate })` | aucun : `volume: effectsVolumeFactor()` (`view/audio-volumes.js`) |
| Un son ponctuel à suivre ou à couper pendant qu'il joue | `playTrackedOneShot` (rend une poignée : pan, volume, fin, arrêt) | les icônes sonores (`view/cell-icons.js`) |
| Une voix continue en boucle qui suit une source (une unité qui se signale) | `createPositionedSound` (poignée : `update(pan, volume)`, `setCutoff`, `pause`, `resume`, `stop`) | les présences et les déplacements (`view/spatial-voice.js`) |
| Une musique (séquence ou boucle, fondus) | `setMusicLayer`, `clearMusicLayers`, `preloadMusic` | |
| Une ambiance (couches base, prioritaire, surcouche, fondus croisés) | `setAmbienceLayer`, `declareAmbienceLayers`, `setAmbienceOverlay`, `clearAmbienceLayers` | |
| Une réverbération partagée | `createReverbBus` | |
| Le volume principal, celui d'un canal global | `setMasterVolume`, `setGlobalVolume("music", …)` | Options > Audio |
| Libérer la mémoire en changeant de lieu | `enterAudioScope`, `releaseStaleAudio` | |

Une musique ou une ambiance demande sa catégorie de volume (une préférence, un slider
dans `view/menus/audio-menu.js`, un facteur dans `view/audio-volumes.js`) et son
application dans `applyVolumePreferences` : ce sont des sons déjà en cours, que le
réglage doit suivre. Les boucles de la carte (présences, déplacements) n'en ont pas
besoin : elles relisent leur préférence à chaque frame.

## Spatialisation : stéréo et volume, jamais HRTF

La position d'une source se traduit en pan (`stereo`, de -1 à gauche à 1 à droite) et
en volume, dérivés de sa position par rapport au joueur : explicite, réglable, lisible
au casque comme aux haut-parleurs. Jamais `Howler.pos()` ni le panner HRTF. Le calcul
(quelle distance donne quel volume, quel pan) appartient à la vue du jeu, avec ses
valeurs de réglage dans `config/` ; Templeton le fait dans son `view/audio/spatial.js`.
Templeton n'a qu'un axe, gauche et droite ; ici, la carte en a deux.

Ce qui dure sur la carte, présences et déplacements, forme le PAYSAGE SONORE
(`view/soundscape.js`), soumis aux mêmes règles (`view/spatial.js`, réglées par
`config/sounds.js`/`space`) :

- **Côté** : selon l'écart de colonnes, en stéréo.
- **Profondeur** : le nord et le sud, que la stéréo ne sait pas dire, s'entendent au
  timbre. Au sud, comme derrière soi, le son est étouffé (passe-bas) ; au nord, comme au
  loin devant, il est aminci, sans ses graves (passe-haut) ; sur la rangée du curseur, il
  est intact. Les deux filtres, parce qu'un seul ne suffirait pas : les moteurs les plus
  graves (chars lourds, hélicoptères) n'ont pas d'aigus à étouffer. Sans excès : trop
  forts, ils font disparaître les unités au lieu de les situer.
- **Volume** : selon la distance en cases, comptée comme un déplacement, chacun sa
  portée.
- **L'écoute glisse** vers le curseur, au lieu d'y sauter : les sons passent autour du
  joueur comme s'il avançait, en volume, en côté et en timbre à la fois. Vite d'abord,
  puis de plus en plus doucement. Un trajet plus long qu'un saut de Ctrl+flèche ne glisse
  pas : l'écoute se pose à l'arrivée, en un fondu très court.
- **À chaque frame, même sous un menu** (`main.js` appelle `animateSound` de l'écran de
  partie). Tout se tait à l'écran de passage entre deux joueurs, où la carte dirait au
  suivant ce qui entourait le curseur du précédent.

## Les icônes sonores

Le son bref qui dit QUI occupe la case où le joueur vient d'amener le curseur
(`view/cell-icons.js`), pour lire la carte plus vite que le nom ne se dit. Il double
l'annonce, jamais ne la remplace.

- **Quand** : le joueur amène le curseur sur une case, en explorant comme en visant :
  flèches, sauts, Tab, point-virgule, scanner, radar, choix d'une case dans un menu. Pas
  quand un geste de jeu déplace le curseur (une arrivée, un combat, un débarquement :
  ce geste a son propre son), ni quand l'écran redit la case en revenant d'un menu, ni au
  bord de la carte.
- **Quoi** : l'unité qu'on voit sur la case, sinon la zone. Une unité cache sa zone MÊME
  si son type n'a pas d'icône : entendre la ville sous un chasseur la ferait croire libre.
- **Pas d'icône pour les terrains** : un son veut dire « il y a quelque chose ici », et
  le silence, « rien ». Chaque case de plaine ou de route qui sonnerait noierait les
  unités. Le terrain s'entendra par des boucles d'ambiance.
- **Pas d'icône pour les appareils aériens**, par choix : aucun son bref ne se
  distinguait de la boucle de leur moteur, qui les signalera.
- **Dans le brouillard** : étouffée (moins forte, sans ses aigus), comme à travers un mur
  (`config/sounds.js`/`icons`). Seules les zones sont concernées : une unité ennemie dans
  le brouillard ne se voit pas, la faire entendre la trahirait, et celles de son camp
  éclairent toujours leur case.
- **Une seule à la fois** : changer de case coupe la précédente, en un fondu très court.
- **Volume** : Options > Audio, « Volume des icônes sonores » ; à 0, elles se taisent.

**Ajouter une icône** : `assets/sounds/units/icons/<type>_1.ogg` ou
`assets/sounds/zones/icons/<type>_1.ogg`, où `<type>` est l'identifiant du type dans
`data/content/`, puis `build_audio_manifest.bat`. Rien à déclarer dans le code. Avec un
`_2`, `_3`..., le jeu en tire un au hasard.

**Un son qui manque ne gêne jamais le jeu** : le type se tait, sans avertissement.
`node tools/missing-sounds.js` dit lesquels manquent, et repère les noms de fichiers
qu'aucun type ne porte (`doc/tools.md`).

## Les présences

Les boucles des unités qui entourent le curseur, un moteur ou un rotor
(`view/presences.js`) : ce qui se trouve sur la case et tout près, sans y aller. Comme
les icônes, elles doublent le texte, jamais ne le remplacent.

- **Portée** : plein volume sur la case du curseur, la moitié à une case, le quart à deux,
  rien au-delà.
- **Les appareils aériens dérivent** : leur son vient d'un point qui tourne autour de leur
  case, en cercles irréguliers pour un avion, à peine pour un hélicoptère, et sa hauteur
  varie un peu. Volume, côté et timbre en découlent. Toujours à moins d'une demi-case,
  pour ne jamais paraître sur une autre, et jamais hors de portée. Le trajet se calcule
  d'après l'heure et le numéro de l'unité, sans tirage au sort (`driftAt`).
- **Une voix par unité**, même quand plusieurs ont la même boucle : réunies en une seule,
  deux unités de part et d'autre s'entendaient au centre, comme s'il n'y en avait qu'une
  (essayé, écarté à l'oreille). Chacune a une hauteur à peine différente (`detune`), pour
  que deux copies ne se fondent pas en une.
- **Un nombre de voix limité**, les plus fortes d'abord, assez haut pour ne presque jamais
  jouer ; à baisser si c'est confus.
- **Ce que voit la faction qui joue, rien d'autre** : une unité cachée qu'on entendrait
  serait trahie.
- **Elles suivent l'état et le curseur d'elles-mêmes** : aucun geste n'a à les prévenir.
  Une boucle qui revient reprend où elle en était.
- **Volume** : Options > Audio, « Volume des présences », qui s'entend pendant qu'on le
  règle ; à 0, elles se taisent.

Portée et nombre de voix : `config/sounds.js`/`presences` ; hauteur et dérive, communes
aux déplacements : `loops`.

**Quelle unité a quelles boucles** : le tableau `units` de `config/sounds.js`. Deux boucles
possibles :

- `engine`, son moteur (`assets/sounds/units/loops/`) : sa présence, et ce qu'on entend
  d'elle en route ;
- `wake`, le sillage d'un navire (`assets/sounds/units/moves/`) : l'eau, par-dessus le
  moteur, en route seulement.

Les unités à pied n'ont pas de boucle, mais des pas (`steps`, voir « Les pas »). Une
boucle absente est un silence voulu. Chaque
type d'unité doit y avoir sa ligne, même vide ; les vérifications le réclament (domaine
`soundscape`).

**Ajouter une boucle** : `<nom>_1.ogg` dans le bon dossier, en mono, puis
`build_audio_manifest.bat`, et son nom dans le tableau. La fin doit se raccorder au début
sans clic ni trou : pas de fondu aux extrémités, et quelques secondes suffisent.

## Les déplacements

L'animation sonore d'une unité qui se déplace (`view/movements.js`) : son moteur part de
sa case, traverse la carte autour du joueur et s'arrête à l'arrivée. Une ANIMATION : l'état
dit déjà l'unité arrivée, et l'annonce est faite. Rien ne l'attend : le joueur bouge son
curseur, ouvre un menu, en déplace une autre, et les entend se croiser.

- **Quand** : après un geste du joueur qui change une unité de case : un déplacement, un
  décollage, un embarquement, un débarquement. L'écran donne le trajet que la transaction
  a fait (`soundscape.move`), pas celui qu'il a demandé : une unité interrompue s'arrête où
  elle s'est arrêtée. Les déplacements des autres factions ne s'animent pas encore.
- **Une seule courbe de vitesse** (`motionAt`) commande la place de l'unité, la hauteur de
  son moteur et son volume : elle accélère, tient son allure, ralentit. Les rampes en
  découlent.
- **Les vitesses** viennent des points de mouvement : un déplacement complet prend le même
  temps à toutes (`fullMoveMs`), donc un chasseur file et une machine de guerre se traîne.
  Une seule case ne laisse pas le temps d'atteindre la pleine vitesse. Les navires, plus
  lourds, ont leur propre allure, presque deux fois plus lente.
- **Le moteur** : la même boucle que la présence, jouée plus vite, donc plus aiguë, à
  mesure qu'elle accélère. Chaque locomotion a son profil (`movements.profiles`) : un
  véhicule monte en régime, un avion à peine, un navire laisse un peu la place à l'eau.
- **De la présence au déplacement et retour** : une seule voix par unité passe de l'un à
  l'autre. À l'arrêt, elle a exactement le volume et la hauteur de la présence, quels que
  soient la distance et les réglages du joueur : deux voix qui se relaieraient en fondu
  laisseraient un creux. Un appareil aérien garde sa dérive en route.
- **Le sillage des navires** (`wakeLevelAt`), par-dessus leur moteur : il monte avec la
  vitesse, mais ne baisse pas avec elle. Quand le navire ralentit, l'eau garde son élan :
  un petit pic à l'arrêt, puis elle s'éteint sur place. (Un creux avant le pic a été
  essayé, écarté à l'oreille.) Moins fort après un trajet d'une case. Réglages :
  `SHIP_WAKE`.
- **De plus loin qu'une présence** : huit cases, pour l'entendre venir.
- **Une unité encore en route qui repart** (après une interruption) finit d'abord son
  chemin, de là où elle en est.
- **Volume** : Options > Audio, « Volume des déplacements » ; à 0, pas d'animation, les
  présences sont aussitôt à l'arrivée.

## Les pas

Une unité à pied (infanterie, grenadier, commando) n'a pas de moteur : on entend ses pas
(`view/footsteps.js`), des sons brefs, un pas par fichier, qui tombent le long de son
chemin.

- **Quand** : tous les tiers de case parcouru (`perCell`), le premier au départ, un
  dernier à l'arrêt. Ils suivent la courbe de vitesse du déplacement : espacés au départ
  et à l'arrivée, serrés en route. Plus lents que les véhicules, et le grenadier comme
  le commando (2 points) plus que l'infanterie. Pas de réalisme visé : c'est une
  représentation.
- **Quel son** : celui du sol de la case où tombe le pas, d'après le tableau de
  `config/sounds.js`/`footsteps` : la zone d'abord, sinon le terrain, sinon le jeu par
  défaut, `boots_walk`. Une zone sans entrée ne laisse pas passer le terrain dessous.
  Une unité qui passe de la route à l'herbe change de pas en chemin. Dans un jeu, un
  fichier au hasard, jamais deux fois le même de suite, et une hauteur et un volume qui
  varient un peu d'un pas à l'autre.
- **Où** : à la place exacte de l'unité à cet instant, entendue depuis l'écoute comme
  tout le reste (« Spatialisation »).
- **La nage du commando** : en mer, dans la brume et sur les récifs, des brasses (jeu
  `swim`), deux fois plus espacées que des pas. Tant que ce jeu n'a pas de fichier, les
  pas dans l'eau peu profonde, plus graves, le remplacent (`gaits`).
- **Volume** : celui des déplacements, multiplié par `footsteps.gain`.

**Ajouter des pas** : `assets/sounds/units/footsteps/<jeu>_1.ogg`, `_2`..., puis
`build_audio_manifest.bat` ; un nouveau jeu se nomme dans le tableau. En ajouter à un jeu
existant ne demande rien d'autre.

## Vocabulaire des en-têtes de `lib/audio/`

Le moteur vient de Templeton, un jeu d'exploration ; ses commentaires en gardent les
mots. Leur sens générique :

| Mot | Sens |
|---|---|
| balise | une voix continue en boucle qui signale une source (`createPositionedSound`) |
| entité | une source sonore du jeu (une unité, un objet) |
| scène, monde | un lieu dont le jeu monte puis démonte les sons (une carte, un champ de bataille) |
| couche entités | le groupe de tous les sons du lieu, que l'on peut faire taire en fondu lors d'un changement de lieu (`rampEntityLayerGain`) ; un son d'interface n'en fait pas partie |
| portée | une clé opaque, en général l'id du lieu courant : les sons des lieux trop anciens sont déchargés (`lib/audio/retention.js`) |

## Sons fournis

`assets/sounds/ui/` : `select`, `block`, `wrap`, `cancel`, `toggle`, `reset`, `refusal`,
`save`. Leur rôle : `doc/accessibility.md`/"Les sons d'interface". Leurs crédits :
`licences/sounds.md`.

`assets/sounds/units/icons/` : les icônes sonores des unités, sauf les appareils aériens.

`assets/sounds/units/loops/` : les moteurs des unités ; `assets/sounds/units/moves/` : les
sillages des navires ; `assets/sounds/units/footsteps/` : les pas des unités à pied.

## Sons à fournir

Les icônes des zones (`assets/sounds/zones/icons/`), muettes en attendant. Les brasses du
commando (`assets/sounds/units/footsteps/swim_1.ogg`...), remplacées en attendant.

Des sons du jeu qui en empruntent un autre pour l'instant, en attendant le leur :

- **case dans le brouillard**, au passage du curseur en explorant : `refusal` pour
  l'instant (`doc/interface.md`/"Explorer la carte").
- **interruption** d'un déplacement par un repérage ou une zone ennemie sur le chemin :
  `block` pour l'instant (`doc/interface.md`/"Une destination").
- **embuscade** : `refusal` pour l'instant ; **blocage** : `cancel` pour l'instant
  (`doc/interface.md`/"Une destination").
- **débarquement impossible** (la case cachait une unité ennemie) : `refusal` pour
  l'instant ; embarquer et débarquer jouent le son de validation, `select`
  (`doc/interface.md`/"Où débarquer").
- **débusquage** d'une unité furtive : aucun son pour l'instant, seulement le message.
