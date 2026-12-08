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
- **Le bord** de la carte : son `block`, et la case redite précédée d'une étoile.
- **Entrée** (ou Espace) :
  - sur une unité de la faction qui joue : le menu de ses actions ;
  - sur une unité de cette faction qui n'a plus rien à faire : « Infanterie rouge a
    fini son tour. » (ou « a passé son tour. » si elle s'est déplacée avant de le
    passer), avec le son de refus ;
  - ailleurs (case vide, unité adverse ou alliée) : rien, son `block` et case redite
    étoilée.
- **Retour arrière** : le tour, la faction, puis la case.
- **Échap** : le menu pause.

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
Hélicoptère vert, plaine, J - 6 ». Le curseur se place sur la première unité de la
faction, dans l'ordre de lecture (ligne par ligne du nord au sud, d'ouest en est). Même
annonce à l'entrée en partie, à la reprise d'une sauvegarde et après un import.

« Finir le tour » est dans le menu pause. S'il reste des unités qui peuvent agir (ni
fini ni passé leur tour), une confirmation le dit d'abord (« 3 unités peuvent encore
agir. Finir le tour ? »).

## Ce qui n'est pas sauvegardé

La position du curseur, le mode et l'unité en cours de déplacement sont de la
présentation : ils se recalculent depuis l'état de partie, et ne font pas partie de la
sauvegarde (`doc/save.md`). Une partie reprise repart en exploration, le curseur sur la
première unité de la faction qui joue.
