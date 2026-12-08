# L'écran de partie

Ce que le joueur entend et fait pendant une partie : `view/game-screen.js`. Les règles
qu'il applique viennent du core (`doc/rules.md`) ; les règles générales des annonces et
des sons, de `doc/accessibility.md`. Les touches de chaque mode sont dans leurs tables
(`view/input.js`), et l'aide (F1) les lit : `doc/help.md`.

Premier jet, posé pour être ajusté à l'oreille.

## Explorer la carte

Le mode par défaut, table `map`.

- **Les flèches** déplacent le curseur d'une case. Chaque case se dit ainsi : l'unité
  s'il y en a une, puis le terrain, puis la coordonnée (« tank léger vert, forêt,
  C - 4 », ou « forêt, C - 4 »). Une unité de la faction qui joue qui a déjà servi dit
  aussi où elle en est : « infanterie rouge, déplacement fait », « infanterie rouge,
  tour passé », « infanterie rouge, tour fini ». Seules comptent les unités que la
  faction qui joue voit (`core/visibility.js`).
- **Une de ses unités qui ne peut plus agir** (tour fini ou passé) : en passant dessus,
  le son de refus double l'annonce. L'information arrive même en parcourant vite la
  carte sans écouter.
- **Le bord** de la carte : son `block`, et la case redite précédée d'une étoile.
- **Entrée** (ou Espace) :
  - sur une unité de la faction qui joue : le menu de ses actions ;
  - sur une unité de cette faction qui n'a plus rien à faire : « Infanterie rouge a
    fini son tour. » (ou « a passé son tour. » si elle s'est déplacée avant de le
    passer), avec le son de refus ;
  - ailleurs (case vide, unité adverse ou alliée) : rien, son `block` et case redite
    étoilée.
- **Virgule et deux-points** : l'unité en attente précédente ou suivante (ni finie ni
  passée), dans l'ordre de lecture (ligne par ligne du nord au sud, d'ouest en est), à
  partir de la case du curseur. Le curseur y va et dit sa case. Au bout de la liste, il
  repart de l'autre bout, avec le son `wrap` et l'étoile. Sans unité en attente :
  « Aucune unité ne peut encore agir. », son de refus. Touches provisoires, choisies
  sur un clavier AZERTY : en QWERTY, les deux-points demandent Maj et ne répondent pas.
- **Retour arrière** : la case.
- **T** : le tour et la faction qui joue.
- **Maj+F** : finir le tour (voir « Tours et factions »).
- **Échap** : le menu pause.

Une information tient sur une touche seule (T) ; un geste qui engage la partie demande
un modificateur (Maj+F), pour qu'une touche frappée par erreur ne joue rien. Jamais
Ctrl : le navigateur en garde la plupart (Ctrl+F cherche dans la page).

## Le menu d'actions

Un menu ordinaire (`lib/menu.js`), titré du nom de l'unité, qui liste les actions que le
core propose maintenant, dans son ordre (`core/turn.js`/`availableActions`) :
« Déplacer » si une case autre que la sienne lui est accessible, puis « Passer le
tour », avant comme après le déplacement. Choisir une action la joue, et le menu se
referme sur son résultat (« Infanterie rouge passe son tour. », puis la case). Échap le
referme sans rien faire.

Une unité qui a passé son tour ne compte plus parmi celles qui peuvent agir, mais
Entrée sur elle rouvre son menu, sans « Passer le tour » : le joueur peut changer
d'avis, et la déplacer efface la marque.

## Viser une case

Table `target`. Pour l'instant, la destination d'un déplacement ; plus tard la cible
d'une attaque, d'un débarquement, qui reprendront ce même mode avec leurs propres
annonces.

- Le curseur part de l'unité, sur « Choisissez une destination. », et parcourt toute la
  carte. Chaque case accessible ajoute son coût (« route, D - 2, 2 points ») ; la case
  de départ, « sur place » ; toute autre case, « hors de portée », avec le son de
  refus.
- **Entrée** sur une case accessible : l'unité s'y rend (« Arrivée en D - 2. »), puis le
  menu de ce qui lui reste s'ouvre. Pas d'annulation (`doc/rules.md`) : fermer ce menu
  laisse l'unité déplacée, et Entrée sur elle le rouvre.
- **Entrée sur la case de départ** : agir sans se déplacer. Le menu s'ouvre, sur
  « Sur place. », sans « Déplacer ».
- **Entrée hors de portée** : « Hors de portée. », son de refus.
- **Échap** : « Déplacement annulé. », le curseur revient sur l'unité, en exploration.

## Tours et factions

Les factions se passent le même clavier. Chaque tour qui commence se dit par son numéro,
la faction et son pilote, puis la case du curseur : « Tour 2, faction verte, joueur.
Hélicoptère vert, plaine, J - 6 ». Même annonce à l'entrée en partie, à la reprise
d'une sauvegarde et après un import.

Le curseur reste où il était d'un tour à l'autre ; à l'entrée en partie, il part du coin
A - 1. Avec l'option « Curseur sur la première unité en début de tour » (Options >
Partie, `turnStartCursor`, désactivée par défaut), il va sur la première unité en
attente, dans l'ordre de lecture.

**Finir le tour** : Maj+F, ou « Finir le tour » dans le menu pause. S'il reste des
unités en attente, le menu de fin de tour s'ouvre :

- titre « Fin du tour », le curseur sur une première ligne en lecture seule : « Finir
  votre tour ? 3 unités peuvent encore agir. » Un Entrée trop rapide n'y fait rien ;
- une entrée par unité en attente, dans l'ordre de lecture : « Infanterie en A - 1,
  plaine », suivie de « déplacement fait » si elle a bougé. Sans la couleur : toutes
  sont de la faction qui joue. Entrée referme tout
  (et le menu pause s'il était ouvert) et amène le curseur sur l'unité ;
- « Confirmer la fin de tour », tout en bas.

Sans unité en attente, ou avec l'option « Menu de fin de tour » désactivée (Options >
Partie, `endTurnReview`, activée par défaut), le tour se finit tout de suite.

## Ce qui n'est pas sauvegardé

La position du curseur, le mode et l'unité en cours de déplacement sont de la
présentation : ils se recalculent depuis l'état de partie, et ne font pas partie de la
sauvegarde (`doc/save.md`). Une partie reprise repart en exploration, le curseur placé
comme à l'entrée en partie.
