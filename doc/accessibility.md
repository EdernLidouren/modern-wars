# Accessibilité : ce qu'il faut faire, ce qu'il ne faut pas faire

Les règles apprises en construisant Templeton, un jeu joué entièrement au lecteur
d'écran (NVDA) et au clavier. Chacune a une raison vécue ; le code du kit les applique
déjà. Avant d'écrire un écran, une annonce ou un son : relire cette page.

Le détail du mécanisme vit dans l'en-tête de chaque module (`lib/announce.js`,
`lib/menu.js`, `lib/input.js`, `lib/screens.js`).

## La page

- La zone de jeu est un conteneur `#game` en `role="application"` avec
  `tabindex="-1"` (`index.html`), qui reçoit le focus au démarrage (`main.js`).
  Raison : en mode application, les flèches et les autres touches arrivent au jeu au
  lieu d'être captées par le lecteur d'écran pour sa propre navigation. Contrepartie :
  c'est le jeu qui annonce tout.
- Deux régions d'annonce, `#announce-assertive` et `#announce-polite`, masquées par la
  classe `.sr-only`. Jamais `display:none` ni `visibility:hidden` : ils retirent
  l'élément de l'arbre d'accessibilité, et le lecteur ne lit plus rien.
- L'attribut `lang` de la page suit la langue choisie (`view/locale.js`). Le lecteur
  d'écran en tire sa voix et sa prononciation : un texte anglais sous `lang="fr"` est
  lu avec la voix française.
- Pas de `<canvas>` : rien de ce qu'il dessine n'existe pour un lecteur d'écran.

## Parler

- Une seule porte : `lib/announce.js`/`announce(texte, { assertive })`. Aucun autre
  module n'écrit dans les régions d'annonce.
- Jamais de `speechSynthesis`. Le lecteur d'écran de l'utilisateur parle, avec SA voix,
  SON débit, SES réglages ; une seconde voix par-dessus serait insupportable. Les canaux
  `ariaNotify` et `speech` de `lib/announce.js` sont DORMANTS, réservés à une future
  coque native.
- Assertive pour la réponse directe à un geste (déplacement, entrée de menu, résultat
  d'une action) : elle coupe la parole en cours, et c'est voulu. Polite pour ce qui
  arrive de lui-même et peut attendre une pause.
- Deux annonces assertives coup sur coup : la seconde écrase la première, qui n'est
  jamais entendue. C'est le piège le plus fréquent. Trois réponses, selon le cas :
  - un résultat important (sauvegarde faite, import réussi, remise aux défauts) :
    un écran-message (`lib/menu.js`/`makeMessageScreen`), qui attend un « OK » ;
  - le résultat d'un sous-écran qui se referme : `menu.notice` (ou `setNotice` de
    l'écran de partie), dit une fois avant la réannonce de l'écran révélé ;
  - deux informations à dire ensemble : une seule annonce, les deux phrases jointes par
    `joinSentences`.
- Réannoncer le même texte : une région dont le contenu ne change pas ne se relit pas.
  `lib/announce.js` la vide puis la réécrit au tour suivant, par `setTimeout` (une
  macrotâche). Jamais une microtâche (`Promise.then`, `queueMicrotask`) ni
  `requestAnimationFrame` : l'état vide n'atteindrait pas l'arbre d'accessibilité, et la
  relecture échouerait en silence.
- Ponctuation entre deux morceaux : `joinSentences`, jamais une concaténation à la
  main. Jamais « ?. » (le lecteur perd l'intonation de la question) ni « .. ».
- Les noms s'écrivent en minuscules dans les textes ; la majuscule de début de phrase
  est remise à la sortie par `announce` (`doc/i18n.md`/"Casse : noms en minuscules,
  phrases normales").
- Une annonce courte d'abord, le détail à la demande. Tout dire en bloc pousse à
  réécouter. Pour un élément à plusieurs champs : `lib/detail-card.js`.

## Ne jamais dire une chose par le son seul

- Toute information portée par un son l'est aussi par le texte : un utilisateur braille
  ou sans le son doit pouvoir jouer. Exemple : à une limite de menu ou au bord du
  plateau, le son « block » ET une ligne préfixée d'une étoile (« * A - 1 »,
  préférence `menuStarPrefix`, `lib/menu.js`/`announceMenuLine`).
- Le son de sauvegarde ne remplace pas la phrase « Partie sauvegardée » : il est
  désactivable.

## Les sons d'interface

Des noms abstraits, branchés sur des fichiers par `view/menu-sounds.js` :

| Son | Quand |
|---|---|
| `select` | une action qui s'exécute (Entrée, Espace) |
| `toggle` | une valeur qui change (bascule, slider, choix, case marquée) |
| `block` | une tentative SANS effet et sans message : borne d'un slider, bord d'une liste sans cyclage, bord du plateau, Entrée sur une ligne en lecture seule |
| `wrap` | le curseur boucle d'un bout à l'autre (cyclage activé) |
| `cancel` | un menu se ferme par Échap |
| `reset` | des réglages reviennent à leurs défauts |
| `refusal` | une validation REFUSÉE avec un message (fonds insuffisants, cible hors de portée) |

`block` et `refusal` ne se confondent jamais : l'un dit « rien ne se passe », l'autre
« non, et voici pourquoi ». Les sons d'interface sont centrés, au volume
« interface », et gardés en mémoire en permanence : jamais en retard sur la touche.

## Les menus

- Une entrée à valeur (curseur, bascule, choix) : « Brouillard de guerre : oui. Les
  cases hors du champ de vision de vos zones et unités sont masquées. » L'explication
  vient EN DERNIER : un débutant l'entend, un joueur qui la connaît passe à la suite
  avant. Une action décrite : « libellé : description. 2 sur 5 ». La ponctuation
  appartient à la langue (`menu.value`, `menu.value_described`, `menu.described`).
- Ouvrir un menu annonce son titre puis l'entrée courante. Retour arrière les redit.
- Échap ferme un menu fermable ; l'écran révélé se réannonce de lui-même
  (`lib/screens.js`/`popScreen`). Le menu principal n'est pas fermable.
- Début et Fin vont aux extrémités ; Ctrl+flèches haut et bas sautent les entrées
  vides (`placeholder`) ; Ctrl+gauche et droite font un grand pas sur un slider.
- Cyclage désactivé par défaut : un curseur qui boucle sans prévenir désoriente. Quand
  il est activé, le son `wrap` et l'étoile le signalent.
- Une confirmation met « Annuler » en premier et le curseur dessus : un Entrée rapide
  ou accidentel ne détruit rien (`view/menus/confirmation.js`). On valide AVANT de
  demander confirmation (un fichier importé invalide est refusé tout de suite).
- Un menu ouvert fige tout ce qui est dessous : seul le sommet de la pile reçoit le
  clavier et le tick (`lib/screens.js`). Rien à geler à la main.

## Le clavier

- Un seul attacheur d'écouteurs : `lib/input.js`. Un écran résout SA table de
  raccourcis par `resolveAction`, jamais en comparant `event.key`.
- Les modificateurs d'un raccourci doivent correspondre EXACTEMENT : `mods: []` exige
  qu'aucun modificateur ne soit tenu. Sans cette règle, Ctrl+D déclencherait aussi D.
- L'auto-répétition du système n'est jamais un nouvel appui. Une action qui dure tant
  qu'une touche est tenue lit son état à chaque tick (`isHeld`, `isActionActive`) ; la
  répétition d'un slider attend un délai initial, comme celle du système.
- Perte du focus de la fenêtre (Alt+Tab) : toutes les touches sont relâchées, sinon
  une touche resterait « tenue » pour toujours.
- Tab et Maj+Tab sont neutralisés : sinon le focus quitte la zone de jeu.
- Alt seul n'est jamais un raccourci : il ouvre la barre de menus du navigateur et sert
  au lecteur d'écran. Ctrl et Maj seulement.
- L'aide des touches (F1, Maj+H en secours) est générée des tables, jamais écrite à la
  main (`doc/help.md`).

## Le son

- L'audio ne démarre qu'après un geste de l'utilisateur (règle des navigateurs) :
  `main.js` branche `ensureAudioUnlocked` sur le premier appui.
- Le volume principal démarre BAS (20 %). Un jeu qui démarre fort couvre le lecteur
  d'écran, et l'utilisateur ne l'entend plus assez pour aller baisser le son.
- Spatialisation en stéréo et en volume, jamais en HRTF : explicite, réglable, et
  lisible au casque comme aux haut-parleurs (`doc/audio.md`).
- Les volumes sont des préférences par catégorie, appliquées par-dessus le volume
  propre de chaque son, relues à chaque son.

## Limite connue : NVDA et la touche tenue

En pur navigateur, NVDA peut s'interrompre lui-même quand une touche de déplacement
est tenue : chaque répétition de la touche relance sa lecture. Aucun correctif web
fiable n'a été trouvé. Déjà essayé sans effet : le canal `ariaNotify` (l'interruption
ne vient donc pas des régions d'annonce, mais du flux de touches lui-même), et
d'autres touches de déplacement que les flèches. Piste réaliste : une coque native.
Dans un jeu au tour par tour, où l'on appuie plutôt qu'on ne tient, la gêne est
faible.

## Tester

- Les annonces se lisent dans le navigateur sans lecteur d'écran : observer les deux
  régions (un `MutationObserver` sur `#announce-assertive` et `#announce-polite`) et
  noter chaque texte écrit.
- Le vrai test reste NVDA avec Firefox ou Chrome, au clavier seul. Une fonctionnalité
  qui n'y est pas jouable n'est pas finie.
