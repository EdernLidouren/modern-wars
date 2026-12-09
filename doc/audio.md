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
| Un son ponctuel à suivre pendant qu'il joue | `playTrackedOneShot` (rend une poignée : pan, volume, fin) | |
| Une voix continue en boucle qui suit une source (une unité qui se signale) | `createPositionedSound` (poignée : `update(pan, volume)`, `setCutoff`, `pause`, `resume`, `stop`) | |
| Une musique (séquence ou boucle, fondus) | `setMusicLayer`, `clearMusicLayers`, `preloadMusic` | |
| Une ambiance (couches base, prioritaire, surcouche, fondus croisés) | `setAmbienceLayer`, `declareAmbienceLayers`, `setAmbienceOverlay`, `clearAmbienceLayers` | |
| Une réverbération partagée | `createReverbBus` | |
| Le volume principal, celui d'un canal global | `setMasterVolume`, `setGlobalVolume("music", …)` | Options > Audio |
| Libérer la mémoire en changeant de lieu | `enterAudioScope`, `releaseStaleAudio` | |

Une musique ou une ambiance demande sa catégorie de volume (une préférence, un slider
dans `view/menus/audio-menu.js`, un facteur dans `view/audio-volumes.js`) et son
application dans `applyVolumePreferences` : ce sont des sons déjà en cours, que le
réglage doit suivre.

## Spatialisation : stéréo et volume, jamais HRTF

La position d'une source se traduit en pan (`stereo`, de -1 à gauche à 1 à droite) et
en volume, dérivés de sa position par rapport au joueur : explicite, réglable, lisible
au casque comme aux haut-parleurs. Jamais `Howler.pos()` ni le panner HRTF. Le calcul
(quelle distance donne quel volume, quel pan) appartient à la vue du jeu, avec ses
valeurs de réglage dans `config/` ; Templeton le fait dans son `view/audio/spatial.js`.
Sur une grille, un premier jet simple : pan selon l'écart de colonnes, volume selon la
distance en cases.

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

## Sons à fournir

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
