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
| Une voix continue en boucle qui suit une source (une unité qui se signale) | `createPositionedSound` (poignée : `update(pan, volume)`, `setCutoff`, `pause`, `resume`, `stop`) | les présences (`view/presences.js`) |
| Une musique (séquence ou boucle, fondus) | `setMusicLayer`, `clearMusicLayers`, `preloadMusic` | |
| Une ambiance (couches base, prioritaire, surcouche, fondus croisés) | `setAmbienceLayer`, `declareAmbienceLayers`, `setAmbienceOverlay`, `clearAmbienceLayers` | |
| Une réverbération partagée | `createReverbBus` | |
| Le volume principal, celui d'un canal global | `setMasterVolume`, `setGlobalVolume("music", …)` | Options > Audio |
| Libérer la mémoire en changeant de lieu | `enterAudioScope`, `releaseStaleAudio` | |

Une musique ou une ambiance demande sa catégorie de volume (une préférence, un slider
dans `view/menus/audio-menu.js`, un facteur dans `view/audio-volumes.js`) et son
application dans `applyVolumePreferences` : ce sont des sons déjà en cours, que le
réglage doit suivre. Des voix que la vue tient elle-même s'y inscrivent par
`followVolumes`, comme les présences.

## Spatialisation : stéréo et volume, jamais HRTF

La position d'une source se traduit en pan (`stereo`, de -1 à gauche à 1 à droite) et
en volume, dérivés de sa position par rapport au joueur : explicite, réglable, lisible
au casque comme aux haut-parleurs. Jamais `Howler.pos()` ni le panner HRTF. Le calcul
(quelle distance donne quel volume, quel pan) appartient à la vue du jeu, avec ses
valeurs de réglage dans `config/` ; Templeton le fait dans son `view/audio/spatial.js`.
Sur une grille, un premier jet simple : pan selon l'écart de colonnes, volume selon la
distance en cases.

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

- **Portée et volume** : selon la distance en cases, comptée comme un déplacement ; plein
  sur la case du curseur, la moitié à une case, le quart à deux, rien au-delà.
- **Côté** : selon l'écart de colonnes, en stéréo.
- **Profondeur** : le nord et le sud, que la stéréo ne sait pas dire, s'entendent au
  timbre. Au sud, comme derrière soi, le son est étouffé (passe-bas) ; au nord, comme au
  loin devant, il est aminci, sans ses graves (passe-haut) ; sur la rangée du curseur, il
  est intact. Les deux filtres, parce qu'un seul ne suffirait pas : les moteurs les plus
  graves (chars lourds, hélicoptères) n'ont pas d'aigus à étouffer.
- **L'écoute glisse** vers le curseur, au lieu d'y sauter : les sons passent autour du
  joueur comme s'il avançait, en volume, en côté et en timbre à la fois. Vite d'abord,
  puis de plus en plus doucement. Un trajet plus long qu'un saut de Ctrl+flèche ne glisse
  pas : l'écoute se pose à l'arrivée, en un fondu très court.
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
- **Elles suivent l'état et le curseur d'elles-mêmes**, à chaque frame
  (`main.js` appelle `animateSound` de l'écran de partie) : aucun geste n'a à les
  prévenir. Une boucle qui revient reprend où elle en était.
- **Sous un menu**, elles continuent. Elles se taisent à l'écran de
  passage entre deux joueurs, où elles diraient au suivant ce qui entourait le curseur du
  précédent.
- **Volume** : Options > Audio, « Volume des présences », qui s'entend pendant qu'on le
  règle ; à 0, elles se taisent.

Portée, volumes, filtres, glissement, dérive, nombre de voix et durées : `config/sounds.js`/`presences`.

**Quelle unité a quelle boucle** : le tableau `units` de `config/sounds.js`, avec deux
usages indépendants, `presence` et `move` (le déplacement, pas encore joué). Un usage
absent est un silence voulu : l'infanterie n'a pas de bruit continu, et les navires ne
s'entendront qu'en se déplaçant. Chaque type d'unité doit y avoir sa ligne, même vide ;
les vérifications le réclament (domaine `presences`).

**Ajouter une boucle** : `assets/sounds/units/loops/<nom>_1.ogg`, en mono, puis
`build_audio_manifest.bat`, et son nom dans le tableau. La fin doit se raccorder au début
sans clic ni trou : pas de fondu aux extrémités, et quelques secondes suffisent.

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

`assets/sounds/units/loops/` : les boucles des unités. `light_ship`, `heavy_ship` et
`submarine` attendent les déplacements, rien ne les joue pour l'instant.

## Sons à fournir

Les icônes des zones (`assets/sounds/zones/icons/`), muettes en attendant. Le déplacement
de l'infanterie, du grenadier et du commando.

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
