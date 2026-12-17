# L'écran de partie

Ce que le joueur entend et fait pendant une partie : `view/game-screen.js`, qui
s'appuie sur trois modules de textes, des fonctions pures de l'état : les noms et la
ligne de case (`view/game-texts.js`), les touches d'information (`view/info-texts.js`)
et les entrées de l'historique (`view/history-text.js`). Les règles
qu'il applique viennent du core (`doc/rules.md`) ; les règles générales des annonces et
des sons, de `doc/accessibility.md`. Les touches de chaque mode sont dans leurs tables
(`view/input.js`), et l'aide (F1) les lit : `doc/help.md`.

Premier jet, posé pour être ajusté à l'oreille.

## Commencer une partie

Depuis le menu principal, « Mode classique » liste ses cartes
(`view/menus/classic-menu.js`), chacune avec son nombre de factions et ses dimensions :
« Plaine rase, 2 factions, 14 sur 10. » Entrée sur une carte ouvre la configuration de
la partie (`doc/maps.md`/"La configuration"), titrée par son nom :

- **« Vue d'ensemble de la carte »**, en premier : la même que M en partie ("La vue
  d'ensemble"), sans « vous » : les secteurs de la faction 1 d'abord, les distances
  depuis son QG, dites avec lui (« Secteur bleu, est, à 26 cases du QG rouge »), la
  course aux zones neutres QG par QG, aux couleurs choisies. L'analyse de la carte se
  calcule en la choisissant (une demi-seconde sur le carrefour), pas en ouvrant sa vue
  d'ensemble ;
- **une entrée par faction**, qui résume ses réglages : « Faction 1 : rouge, joueur,
  seule. » Entrée ouvre son sous-menu, réglé avec gauche et droite :
  - **couleur** : les couleurs de la palette, sans celles des autres factions (deux
    factions n'en partagent jamais une, et changer la sienne ne touche jamais une
    autre faction) ; une couleur imposée par la carte se lit sans se changer ;
  - **statut** : joueur, au clavier, ou ordinateur, que l'IA joue (`ai/index.js`) ;
  - **équipe** : seule, ou un nom d'équipe (or, argent, bronze, fer) ; les factions
    d'une même équipe sont alliées ;
  - **tempérament** : aléatoire par défaut, puis équilibré, conquérant, prédateur,
    stratège, bastion (`doc/ai.md`/"Le tempérament"). Chaque valeur dit ce qu'elle
    fait, à la place d'une explication commune : « Tempérament : bastion. Tient chacune
    de ses zones et n'avance qu'à coup sûr. », et en y passant, « Bastion. Tient… ».
    Aléatoire tire un profil au lancement, que le joueur ne connaîtra pas (seul le
    journal du mode debug le montre). Le choix ne compte que pour l'ordinateur ;
  - « Retour » : le résumé de la faction suit ses réglages ;
- **« Brouillard de guerre »**, oui ou non, celui de la carte par défaut ;
- **« Revenu de base »**, un curseur de 0 à 500 par pas de 50 (Ctrl+flèches : 100),
  100 par défaut : « Revenu de base : 100. Les fonds de guerre que chaque faction
  touche… » ;
- **« Annuler »**, en avant-dernier ;
- **« Commencer la partie »**, en dernier. Refusé, avec le son de refus et la raison,
  sans faction au clavier ou avec une seule équipe ; sinon, si une sauvegarde existe, sa
  confirmation d'abord (`doc/save.md`/"Reprendre").

Chaque réglage se dit « libellé : valeur. », suivi de son explication
(`doc/accessibility.md`/"Les menus"). La configuration n'est jamais gardée : elle repart
des valeurs par défaut de la carte à chaque ouverture.

## Explorer la carte

Le mode par défaut, table `map`.

- **Les flèches** déplacent le curseur d'une case. Chaque case se dit sur un seul
  modèle : d'abord ce qui l'occupe, puis « en » et la coordonnée, puis le terrain s'il
  reste à dire, et enfin où en est l'unité :
  - case vide : « forêt en C - 4 » ; dans le brouillard (`doc/rules.md`/"Visibilité"),
    suivie du mot : « forêt en C - 4, brouillard ». Une case où l'on voit une unité est
    toujours en vue ;
  - une zone remplace le terrain dans l'annonce, nommée par la couleur de sa faction ou
    neutre, avec son intégrité si elle est abîmée et la jauge d'une capture en cours :
    « ville rouge (60 %) en C - 4 », « port neutre en K - 4 », « infanterie verte en
    C - 4, ville rouge, capture 100 sur 200 ». Dans le brouillard, une zone se dit par
    son seul nom, avec la dernière faction qu'on lui a vue, sans intégrité ni jauge, qui
    changent sans qu'on le voie : « ville verte en C - 4, brouillard » ;
  - unité : « tank léger vert 3 en C - 4, forêt ». Son numéro suit sa couleur : il
    compte les unités de sa faction et de son type, et se dit toujours, même pour une
    unité seule de son type, pour que son nom ne change jamais ;
  - unité abîmée : son intégrité entre parenthèses, que le lecteur d'écran lit d'un
    trait, sans pause : « tank léger vert 3 (70 %) en C - 4, forêt ». Celle d'une unité
    ou d'une zone indemne se tait, sauf si l'option « Taire l'intégrité des unités et
    des zones indemnes » (Options > Partie, `omitFullIntegrity`, activée par défaut)
    est désactivée ;
  - unité furtive de son camp (`doc/rules.md`/"Visibilité") : « furtivité » après le
    terrain (« infanterie rouge 1 en D - 3, forêt, furtivité, déplacement fait ») ;
    une unité ennemie furtive ne se voit pas, la case se dit vide ;
  - transport chargé de sa faction ou d'une faction alliée : ce qu'il porte, après le
    terrain et la furtivité, chaque unité avec son intégrité (même option) :
    « chaland rouge 1 en K - 2, plage, transporte infanterie rouge 2 (70 %) ».
    L'ennemi voit le transport, jamais son chargement (`doc/rules.md`/"Transport
    d'unités") ; un transport vide ne dit rien de plus ;
  - unité de la faction qui joue qui a déjà servi : où elle en est, en dernier
    (« infanterie rouge 1 en A - 1, plaine, déplacement fait », « ..., déplacement
    interrompu » (`doc/rules.md`/"Vocabulaire"), « ..., tour passé »,
    « ..., tour fini »). Le son de refus signale déjà, dès l'arrivée sur la case, une
    unité qui ne peut plus agir. « ..., rien à faire » : une unité qui n'a plus que
    « Passer le tour » à son menu, déplacée ou non (`core/turn.js`/`hasSomethingToDo`) ;
    elle n'est plus en attente (voir plus bas), sans avoir passé son tour.

  Ce qui occupe la case vient en premier : en parcourant vite la carte, c'est ce qui
  s'entend avant d'être coupé. Le même modèle sert partout, en visant une case, dans
  la liste des cibles et dans le menu de fin de tour. Seules comptent les unités que la
  faction qui joue voit (`core/visibility.js`).
- **Une de ses unités qui ne peut plus agir** (tour fini ou passé), ou **une case dans
  le brouillard** : en passant dessus, le son de refus double l'annonce. L'information
  arrive même en parcourant vite la carte sans écouter. (Le brouillard aura son propre
  son : `doc/audio.md`.) En visant, le son de refus garde son seul sens : hors de
  portée.
- **L'icône sonore** de l'unité ou de la zone de la case joue dès l'arrivée du curseur,
  en même temps que l'annonce, étouffée dans le brouillard : `doc/audio.md`/"Les icônes
  sonores".
- **Ctrl+flèche** : un saut de cinq cases dans ce sens (`config/interface.js`/
  `cursorJump`), arrêté au bord de la carte s'il est plus près. La case d'arrivée se
  dit comme après une flèche. Aussi en visant une case.
- **Le bord** de la carte : son `block`, et la case redite précédée d'une étoile.
- **Entrée** :
  - sur une unité de la faction qui joue : le menu de ses actions ;
  - sur une unité de cette faction qui n'a plus rien à faire : « Infanterie rouge 1 a
    fini son tour. » (ou « a passé son tour. » si elle s'est déplacée avant de le
    passer), avec le son de refus ;
  - sur une de ses zones de recrutement libre : le menu de recrutement (voir
    « Recruter ») ;
  - sur une unité adverse ou alliée (qu'on voit) : elle devient l'unité désignée,
    « Unité désignée : tank léger vert 1. », pour l'itinéraire (I, voir « La
    géographie ») et point-virgule. Aucune action possible sur elle : c'est de la
    présentation pure. Sur une de ses zones de recrutement, la phrase suit : « Zone
    occupée : recrutement impossible. », avec le son de refus ;
  - ailleurs (case vide) : rien, le son de refus seul, sans annonce. La case vient
    d'être dite en y arrivant (Retour arrière la redit).
- **En attente** : ce qui attend un ordre de la faction qui joue, unités et zones
  mêlées. Une unité ni finie ni passée, avec autre chose à faire que passer son tour
  (`core/turn.js`/`unitsWithSomethingToDo`) ; une zone de recrutement libre, qui peut
  payer au moins un type, et qui n'a pas passé son tour (`zonesWithSomethingToDo`, voir
  « Recruter »). Ci-dessous, « l'unité » vaut pour l'une comme pour l'autre ; une zone
  se dit comme sa case vide (« Base rouge en B - 5 »).
- **Virgule et deux-points** : désignent l'unité en attente précédente ou suivante,
  dans l'ordre de lecture (ligne par ligne du nord au sud, d'ouest en
  est), à partir de l'unité déjà désignée, ou de la case du curseur s'il n'y en a pas
  encore ce tour. Elles disent sa case, SANS bouger le curseur. Au bout de la liste, on
  repart de l'autre bout, avec le son `wrap` et l'étoile.
- **Point-virgule** : le curseur va sur l'unité désignée, et dit sa case. Si elle ne
  peut plus agir, ou qu'aucune n'a encore été désignée, il va sur l'unité en attente
  suivante, qui devient la désignée. Une unité adverse ou alliée désignée (Entrée) :
  le curseur y va tant qu'on la voit.
- **Tab et Maj+Tab** : les deux d'un coup, désigner l'unité en attente suivante ou
  précédente (dans le même ordre, à partir du même repère) ET y amener le curseur, qui
  dit sa case. Au bout de la liste, l'autre bout, avec le son `wrap` et l'étoile.
  Ctrl+Tab et Ctrl+Maj+Tab restent au navigateur.
- Sans rien en attente, ces cinq touches disent « Plus aucune unité ni zone en attente
  ce tour. », avec le son de refus. Touches provisoires, choisies sur un clavier
  AZERTY, où elles se suivent : en QWERTY, les deux-points demandent Maj et ne
  répondent pas.
- **Rien à faire** : une unité qui n'a plus que « Passer le tour » à son menu sort du
  cycle et du menu de fin de tour, d'elle-même : la faire passer à la main ne serait
  qu'une corvée. Rien ne s'en écrit dans l'état : la liste se recalcule à chaque
  touche, et l'unité y revient dès qu'un geste lui ouvre une action (un ennemi à
  portée, un transport à côté). Entrée sur elle ouvre toujours son menu.
- **Les touches d'information** (Retour arrière, F, V, A, S, D, L, W, B, T, R) : voir
  « Informations ». **Espace** : la fiche de la case, voir « Les fiches ».
- **Espace informe, Entrée agit**, partout : sur la carte, en visant, et dans le menu de
  recrutement. Espace ne double donc plus Entrée, sauf dans les autres menus (`lib/menu.js`).
- **H** : l'historique de ce qui s'est passé depuis son dernier tour (voir
  « L'historique »). Maj+H reste l'aide des touches.
- **Maj+F** : finir le tour (voir « Tours et factions »).
- **Maj+S** : sauvegarder la partie, comme « Sauvegarder » du menu pause, sans quitter
  la carte : « Partie sauvegardée. », ou l'échec, avec le son de refus.
- **Échap** : le menu pause.

Une information tient sur une touche seule (T, R, F...) ; un geste qui engage la partie demande
un modificateur (Maj+F), pour qu'une touche frappée par erreur ne joue rien. Jamais
Ctrl pour un geste : le navigateur garde la plupart des Ctrl+lettre (Ctrl+F cherche
dans la page). Ctrl+flèches ne lui sert que dans un champ de texte : il est libre pour
les sauts du curseur.

## Informations

Table `info`, résolue avant celle du mode : les mêmes touches en explorant et en visant
une case, et une section à part dans l'aide (F1). Elles parlent de la case du curseur :
l'unité que la faction qui joue y voit, et la zone. Les plus fréquentes sont sous la
main gauche, pour que la droite ne quitte pas les flèches. Une information qui n'a pas
de sens sur la case (les munitions d'une zone, une case vide) : le son de refus seul,
sans annonce, comme Entrée.

- **Retour arrière** : la case.
- **F** : la faction et sa relation à celle qui joue : « Faction verte, ennemie. »,
  « Faction bleue, alliée. », « Faction rouge, à vos ordres. », « Sans faction. » pour
  une zone neutre. Une unité sur une zone d'une autre faction : l'unité, puis la zone
  nommée par son type : « Faction rouge, à vos ordres. Ville : sans faction. » Une zone
  dans le brouillard : sa dernière faction connue.
- **V** : l'intégrité, et la classe, qui décide des dégâts reçus :
  « 77 % d'intégrité, classe tank. » ; une zone seule, « 100 % d'intégrité, classe
  structure légère. » ; les deux, l'unité nommée par son seul type (la case l'a déjà
  nommée), la zone par sa couleur : « Infanterie 77 % d'intégrité, classe infanterie,
  port rouge 100 % d'intégrité, classe structure fortifiée. » Une zone dans le brouillard n'a pas d'intégrité connue : seule, le son
  de refus.
- **A** : les munitions de l'unité, « 2 sur 3 munitions. », ou « Aucune munition
  particulière. » pour une unité sans réserve : « aucune munition » laisserait croire à
  une réserve vide.
- **S** : le champ de vision, « Vision 3. », « Vision 4, dont 2 du terrain. » pour une
  unité que son sol fait voir plus loin, ou « Infanterie vision 2, ville vision 1. »
- **D** : le mouvement restant sur son maximum, la locomotion et, pour une unité de la
  faction qui joue, le statut : « 6 sur 6 mouvement, hélicoptère, déplacement
  possible. », « 0 sur 6 mouvement, tank, déplacement fait. », « 2 sur 6 mouvement,
  infanterie, déplacement interrompu. ». Le mouvement restant vient du core
  (`core/movement.js`/`movementLeft`) : tout avant de bouger, ce qui reste après une
  interruption, rien après un arrêt.
- **L** : le niveau de l'unité, puis son expérience sur ce qu'il faut pour monter :
  « Niveau 1, 1 sur 2 expérience. » ; au niveau maximum, le niveau seul, « Niveau 3. »,
  puisque l'expérience ne s'y accumule plus (`doc/rules.md`/"Niveaux et
  expérience"). Il ne se dit pas sur la case, pour la garder courte.
- **W** : l'arme principale puis la secondaire, chacune avec sa portée, ou son absence :
  « Canon léger, portée 1. Mitrailleuse légère, portée 1. », « Aucune arme principale.
  Fusil, portée 1. », « Canon naval, portée 2 à 4. Aucune arme secondaire. », « Aucun
  armement. ». Une portée minimale de 1 se tait ; une portée minimale égale à la
  maximale se dit « portée 2 exactement ».
- **Maj+W** : le détail des armes de l'unité, un menu à en-têtes (voir « Menus à
  en-têtes »), titré « Armement : hélicoptère rouge 1 ». Pour chaque arme, la
  principale puis la secondaire : son en-tête (« Arme principale : missiles air-sol »),
  sa portée (« Portée 2 à 4 »), « Tire après un déplacement » ou « Ne tire pas après un
  déplacement », ses dégâts de base contre chaque classe qu'elle peut viser, dans
  l'ordre du contenu (« Dégâts contre tank : 60 »), puis « Ne peut pas viser :
  hélicoptère ». Ce qu'elle coûte en munitions ne se dit pas : l'en-tête dit déjà son
  emplacement (`doc/rules.md`/"Les unités"). Des lignes en lecture seule ; Échap
  referme. Sans unité : le son de refus ; sans arme : le refus et « Aucun armement. ».
- **B** : le total de chaque catégorie de bonus (`doc/rules.md`/"Les unités"),
  offensif puis défensif, global d'abord puis par classe, sans celles qui font 0 :
  « Offensif : global +10 %, tank +20 %. Défensif : global +5 %. » Le point sépare les
  deux sens, la virgule les totaux d'un sens. Un malus prend le vrai signe moins
  (U+2212), collé au nombre : « −10 % » se lit « moins » au lecteur d'écran comme en
  braille. Sans bonus : « Aucun bonus. » Une zone n'a que ses fortifications, des
  bonus défensifs : « Défensif : global +20 %. » pour le quartier général.
- **Maj+B** : le détail des bonus, un menu à en-têtes titré « Bonus : tank léger
  rouge 1 ». Un en-tête par catégorie, avec son total (« Offensif, global : +5 % »),
  suivi de chacune de ses sources, formation, vétérance, zones de sa faction puis
  couverture (« Vétérance : +5 % », « Zones contrôlées : +5 % ») ; pour une zone, ses fortifications (« Fortifications :
  +20 % »). Une catégorie dont les sources s'annulent y reste, à 0.
  Sans bonus : le son de refus et « Aucun bonus. ».
- **Une unité et une zone sur la case** : B comme Maj+B ouvrent d'abord un menu de
  choix, « Bonus de la case », qui liste l'unité puis la zone. Entrée sur l'une le
  referme, puis fait ce que la touche aurait fait sur elle seule : dire ses bonus (B),
  ou ouvrir leur détail (Maj+B). Échap referme sans rien faire, et la case se redit.
  Une case vide : le son de refus.
- **T** : le tour et la faction qui joue.
- **R** : les fonds de guerre de la faction qui joue, sur le plafond, puis ce que ses
  zones actuelles lui rapporteront au début de son prochain tour, base comprise :
  « Fonds de guerre 1200 sur 3000 : +250 en début de tour. »


## La géographie

**G** dit les régions d'accès de la case du curseur (`view/geography.js`) : pour chaque
locomotion, la taille de la région qu'elle rejoint de proche en proche depuis la case,
et combien de zones elle contient (`doc/map-analysis.md`/"Les régions d'accès"). Les
locomotions qui partagent exactement la même région sont dites ensemble ; une région
qui couvre toute la carte se dit « toute la carte ». De la plus petite région à la plus
grande : la plus petite est la plus contraignante (une vallée, une île), donc dite
d'abord. Dans la vallée de la carte d'analyse :

« Tank et véhicule : 2 cases, 1 zone, île. Infanterie : 120 cases, 9 zones.
Hélicoptère : toute la carte. »

« île » suit une région qui en est une pour la faction qui joue
(`doc/map-analysis.md`/"Les îles") : pour des locomotions dites ensemble, quand c'en est
une pour au moins l'une d'elles, et pour aucune ce n'est pas le cas.

Sur un goulot, G dit ensuite ses passages (`doc/map-analysis.md`/"Les passages") : sa
largeur, les locomotions qu'il concerne et son étendue, sans ses côtés, pour rester
bref (l'outil d'analyse les donne). Sur la langue de terre de la carte d'analyse :
« Passage d'une case de large pour infanterie, tank et véhicule, 6 cases, de F - 8 à
K - 8. »

Les locomotions qui ne peuvent pas se tenir sur la case ne sont pas citées. La
géographie ne regarde ni les unités ni les propriétaires des zones ; elle se garde en
cache et ne se recalcule que si le type d'une zone change (la chute d'un quartier
général).

**Maj+G** dit la région de terrain de la case (`doc/map-analysis.md`/"Les régions de
terrain") : son terrain, sa taille, le rectangle qui la contient (de son coin nord-ouest
à son coin sud-est), et sa forme quand elle est nettement allongée, au moins deux fois
plus haute que large ou l'inverse : « Montagne, 10 cases, de B - 1 à E - 3. », « Route,
8 cases, de L - 2 à N - 7, en long du nord au sud. », « Forêt, 1 case seule. »

**U** dit le groupe de l'unité de la case (`doc/map-analysis.md`/"Les groupes
d'unités") : sa faction, sa taille, son centre et sa composition, du type le plus
nombreux au moins nombreux : « Groupe vert, 5 unités autour de H - 7 : 2 tanks légers,
2 infanteries et 1 hélicoptère. » Une unité seule : « Unité isolée : tank léger vert 1,
en L - 7. » Sans unité sur la case : « Aucune unité ici. »

**Maj+U** ouvre « Groupes d'unités en vue » : tous les groupes, les siens, ceux des
alliés et des ennemis, du centre le plus proche du curseur au plus lointain, chacun avec
sa distance et sa direction (« groupe rouge, 4 unités, 3 cases nord-ouest : … »).
Entrée referme le menu et amène le curseur au centre du groupe ; Maj+Origine le
ramène, avec la case de retour du scanner.

**I** et **Maj+I** : l'itinéraire jusqu'à la case du curseur, en tours, de l'unité qui
vise (celle qui se déplace, qui attaque, le transport qui débarque), sinon de l'unité
désignée : une des siennes (Tab, virgule, deux-points) encore sur la carte, ou une unité
adverse ou alliée (Entrée) encore en vue (`doc/map-analysis.md`/"Les itinéraires"). I
par la géographie seule, valable même dans le brouillard ; Maj+I avec les unités et les
zones que la faction QUI JOUE connaît, jamais ce que sait l'autre. Pour une unité
adverse, 1 tour, c'est son prochain tour : « ce tank ennemi peut-il atteindre mon
quartier général en 2 tours ? »

- « Tank léger rouge 1 : 3 tours. » ; 1 tour, c'est ce tour-ci ; « déjà sur place. »
  sur sa propre case.
- Sinon, ce qui l'en empêche : « inaccessible, terrain impraticable », « une autre
  région, transport nécessaire », puis avec Maj+I « case occupée », « zone ennemie »,
  « bloqué par les unités ou les zones ennemies connues ».
- Inaccessible, la phrase suit avec la case où finir la plus proche de la cible, la plus
  vite atteinte, et combien d'autres sont à la même distance : « Tank léger rouge 1 :
  inaccessible, une autre région, transport nécessaire. Au plus près : G - 3, à 1 case,
  2 tours, et 1 autre case à égale distance. » (« sur place » si elle y est déjà).
- Sans unité : « Aucune unité désignée. » ; une unité adverse désignée qu'on ne voit
  plus : « Unité désignée hors de vue. »

## La vue d'ensemble

**M** ouvre « Vue d'ensemble » (`view/overview.js`), un menu à en-têtes, aussi
ouvert avant la partie depuis sa configuration ("Commencer une partie") : ce qu'un
joueur voyant saisit d'un coup d'œil en ouvrant la carte (`doc/map-analysis.md`/"La vue
d'ensemble"). Une ligne, un fait, deux ou trois chiffres au plus : Tab et Maj+Tab
sautent d'en-tête en en-tête pour l'essentiel, les flèches descendent dans le détail.

- **Forme** (en-tête) : la taille et les factions, « 24 sur 24 cases, 4 factions. » ;
  la symétrie, « Symétrique par quart de tour. » ; ce qui se recrute, « Recrutement :
  4 bases et 4 aéroports. Aucun port. »
- **Paysage** (en-tête) : la part des terrains qui couvrent au moins 5 % de la carte,
  une ligne chacun, « Plaine : 50 % des cases. », « Route : 21 %. » ; les autres
  nommés ensemble, « Aussi : falaise et pont de rivière. » ; puis ses grandes masses,
  une ligne chacune : « Montagne, 36 cases, au centre, du nord au sud. », « Rivière,
  13 cases, à l'ouest, du nord au sud. », « Mer, 16 cases, au centre. », « Route,
  76 cases, partout. » (dans sept régions ou plus).
- **Zones neutres** (en-tête) : « 16 zones neutres », puis leurs types, « 12 villes et
  4 aéroports. », puis la course à pied depuis chaque QG : « Plus près de votre QG :
  2 villes et 1 aéroport. » (toujours, « aucune » compris), « Plus près du QG bleu :
  … » (chaque QG qui en a), « À égalité : 4 villes. » suivi de chacune, celles qu'on
  se disputera, « Ville en M - 8, à 5 tours de votre QG et du QG bleu » (Entrée y
  amène le curseur), et « Hors d'atteinte à pied : … » pour les îles. Les types vont
  du plus nombreux au moins nombreux. « Aucune zone neutre » sinon, seul.
- **Secteurs** (en-tête) : « 8 secteurs, autour des quartiers généraux et des zones qui
  recrutent », puis chaque secteur, un en-tête lui aussi, les siens d'abord : « Votre
  secteur, nord-ouest », « Secteur bleu, nord-est », « Secteur neutre, nord »,
  « Secteur partagé, ouest » (ses ancres ont plusieurs propriétaires et aucun QG). Deux
  secteurs du même nom se distinguent par leur première case (« Secteur rouge, ouest,
  en F - 5 »). L'en-tête d'un autre secteur dit sa distance en cases à son QG :
  « Secteur bleu, nord-est, à 21 cases ». Sous lui, dans la suite de l'en-tête, cette
  distance en tours, une ligne par modèle : « Infanterie : 7 tours. », « Tank léger :
  6 tours, par les passages en F - 8 et Q - 7. », « Chasseur : 3 tours. » ;
  « Infanterie : il lui faut un transport. » quand l'eau ou la montagne l'arrête.
  Puis ses ancres, le QG d'abord : « Quartier général en B - 4 », avec la couleur
  seulement quand elle n'est pas celle du secteur (« Base neutre en B - 7 »).

Entrée sur une ancre ou une zone à égalité referme le menu et y amène le curseur ; Maj+Origine le ramène,
avec la case de retour du scanner. Les propriétaires sont ceux que connaît la faction
qui joue : rien du brouillard ne fuit.

## Le scanner

Repérer ce que la faction qui joue connaît de la carte, et y amener le curseur : une
télécommande, sans aucune action de jeu (`view/scanner.js`). Table `scanner`, résolue
avant celle du mode : il sert en explorant comme en visant (sauter sur l'ennemi le plus
proche, puis Entrée l'attaque), pas dans les menus, où Origine et Fin vont au bout de la
liste. Ce qu'il parcourt vient du relevé du core (`core/survey.js`), que l'IA lira aussi :
une unité ennemie seulement si la faction la voit, jamais une unité furtive cachée ; une
zone sous le propriétaire que la faction lui connaît. Il ne trahit donc rien du
brouillard.

Quatre niveaux, chacun bouclant, avec le son et l'étoile du bouclage des menus :

| Touches | Niveau | Ce qu'il dit |
|---|---|---|
| Ctrl+Maj+Page précédente / suivante | catégorie | « Vos unités, 13 éléments, 3 sous-catégories. », puis le premier élément |
| Maj+Page précédente / suivante | sous-catégorie | « Unités ennemies, aériennes, 4 éléments. », puis le premier élément |
| Page précédente / suivante | élément | « Chasseur vert 1 en A - 2, forêt, 3,2 nord-est, 1 sur 2. » |
| Alt+Page précédente / suivante | exemplaire de l'élément | « Chasseur vert 2 (32 %) en D - 8, mer, 12,5 sud, 2 sur 2. » |

- **Catégories** : vos unités, unités alliées, unités ennemies, vos zones, zones
  alliées, zones ennemies, zones neutres, géographie ; une catégorie vide n'existe pas. Ctrl+Maj,
  parce que Ctrl+Page précédente / suivante change d'onglet dans le navigateur, qui ne
  les laisse pas à la page.
- **Sous-catégories** : d'abord la globale, qui mêle toutes les autres et ne se nomme
  pas, puis les seules non vides. Unités : terrestres, aériennes, navales (la famille de
  leur locomotion, `doc/content.md`). Zones : bases (elles recrutent), stratégiques (le
  quartier général), économiques (les autres, qui ne font que rapporter). Géographie
  (`doc/map-analysis.md`) : paysage, passages, îles (voir plus bas).
- **Élément** : un type d'une seule faction (« chasseur vert ») ; les factions ne se
  mêlent jamais. Il se dit sur son exemplaire le plus proche, suivi de la place de
  l'exemplaire ; celle de l'élément ne se dit pas, elle chargeait l'annonce pour peu
  d'usage. Une unité se dit comme sur sa case, une zone comme sa case vide, même si une
  unité l'occupe.
- **Ordre** : les éléments par leur exemplaire le plus proche du curseur, les
  exemplaires du plus proche au plus loin (à vol d'oiseau, puis en cases, puis dans
  l'ordre de lecture). Il se calcule en entrant dans une catégorie ou une
  sous-catégorie, puis reste FIGÉ tant qu'on y est : après un saut, tout se rangerait
  sinon autour de la nouvelle case, et les index changeraient sous les doigts. Les
  distances, elles, partent toujours du curseur.
- **Distance dans l'annonce** : à vol d'oiseau, une décimale, et la direction parmi huit
  (le nord en haut de la carte), ou « ici ». Un ordre d'idée pour situer d'un coup,
  jamais une portée.

**La géographie** range ce que l'analyse de la carte reconnaît
(`core/survey.js`/`geographyOf`) :

- **paysage** : un élément par terrain, un exemplaire par région de terrain (chaque
  forêt, chaque mer), sans le terrain de fond, le plus répandu de la carte (la plaine,
  d'habitude) : une ou deux immenses régions, presque toujours « ici » ;
- **passages** : un élément par locomotions concernées, un exemplaire par goulot ;
- **îles** : un élément par locomotions concernées, un exemplaire par île de la
  faction qui joue.

Un exemplaire y est un ensemble de cases : il se dit par sa taille et le rectangle qui
le contient (« Forêt, 6 cases, de C - 3 à D - 5, 3,2 nord-est, 1 sur 4. », « Passage
d'une case de large pour infanterie, tank et véhicule, 6 cases, de F - 8 à K - 8… »,
« Île pour infanterie, tank et véhicule, 4 cases, de H - 3 à I - 4, 2 zones… »), et
se situe par sa case la plus proche : la distance, la direction, et la case où Origine
amène le curseur (là où l'on y entre). « Ici » quand le curseur est dedans.

Les autres touches, sur l'exemplaire sélectionné :

- **Fin** : la distance en cases, celle des portées et du déplacement, et la direction
  (« 4 cases, nord-est. »), ou « ici ». **Maj+Fin** : la distance à vol d'oiseau et la direction.
- **Origine** : le curseur saute sur l'exemplaire et dit la case, comme une flèche (le
  son de refus compris, hors de portée en visant). **Maj+Origine** : il revient où il
  était avant ce saut ; une seule case est gardée.

La première touche du scanner ouvre la première catégorie (la dernière en reculant).
Le relevé se relit à chaque touche : une unité tombée ou une zone perdue n'est jamais
dite, et la sélection reste au plus près de ce qu'elle était : le même exemplaire,
sinon le même élément (son exemplaire le plus proche), sinon un élément voisin de la
même sous-catégorie, sinon la même catégorie, sur sa globale. Une catégorie vidée
renvoie à la première. Rien à repérer, ou Origine et Fin sans sélection, ou
Maj+Origine sans saut : le son de refus et une phrase qui le dit.

Chaque faction garde sa sélection et sa case de retour d'un tour à l'autre : le joueur
retrouve ce qu'il regardait, et sous le brouillard, ce que repérait l'une ne passe
jamais à l'autre. Elles s'oublient avec la partie.

## Le radar

Ce qui entoure le curseur : dans un rayon, parmi les cibles choisies, du plus proche au
plus loin (`view/radar.js`). Le scanner parcourt toute la carte ; le radar répond à
« qu'y a-t-il autour d'ici ? ». Table `radar`, résolue avant celle du mode : il sert en
explorant comme en visant (ce qui entoure une destination envisagée). Il balaie le
relevé du core (`core/survey.js`/`surveyAround`), comme le scanner : rien du
brouillard ni de la furtivité.

| Touche | Effet |
|---|---|
| E | balayage, dit : « Rayon 5, unités ennemies : tank léger vert 1 (70 %) en G - 4, 2 cases nord-est ; infanterie verte 2 en E - 8, 3 cases sud. », ou « … : rien. » |
| Maj+E | le même balayage dans un menu, une ligne par résultat ; sans résultat, la même annonce que E |
| Z, Maj+Z | rayon d'une case de plus, de moins, et ce qu'il contient : « Rayon 6 : 2 résultats. » ; à une borne, son de butée et ligne étoilée |
| Q | le menu des cibles, le curseur sur l'actuelle ; le choix referme le menu et se dit : « Cibles du radar : zones neutres. » |

- **Rayon** : en pas, comme le déplacement et les portées (un losange autour du
  curseur), la case du curseur comprise (« ici »). 5 au départ, de 1 à 10
  (`config/interface.js`/`radarRange`).
- **Cibles**, une à la fois : unités ennemies (au départ), vos unités et alliées, zones
  ennemies, vos zones et alliées, zones neutres.
- **Ordre** : en pas, puis à vol d'oiseau, puis dans l'ordre de lecture. Chaque
  résultat se dit par son nom (une unité avec son intégrité, une zone comme son sol),
  sa case, sa distance en cases et sa direction depuis le curseur.
- **Le menu des résultats** (Maj+E) : Entrée referme le menu et amène le curseur sur
  la case du résultat, qu'il dit ; Maj+Origine l'y ramène, avec la case de retour du
  scanner. Espace ouvre la fiche du résultat, directement (table `radarResults`, les
  touches propres du menu) : celle de l'unité, ou celle du sol pour une zone.
- Le rayon et les cibles sont de la présentation : jamais sauvegardés, ils repartent de
  leurs valeurs de départ au chargement du jeu, et passent d'un tour et d'une faction à
  l'autre.

## Les menaces

La vision tactique : ce qu'un joueur voyant lirait dans des zones colorées qui se
chevauchent, résumé case par case (`view/threats.js`). Table `threats`, résolue avant
celle du mode : elle sert en explorant comme en visant, et c'est en choisissant une
destination qu'elle prend tout son sens.

**La carte des menaces** vient du core (`core/threats.js`), pour tous les camps, et l'IA
la lira aussi. Pour chaque unité et chaque arme, les cases qu'elle peut frapper à son
prochain tour :

- une arme qui tire après un déplacement : la portée (de son minimum à son maximum)
  depuis chaque case où l'unité peut aller avec tout son mouvement, la sienne comprise ;
- une arme qui ne tire pas après un déplacement : la portée depuis sa seule case ;
- une arme principale sans munitions : rien.

Une **estimation**, jamais une promesse : chaque unité est prise seule, avec son
intégrité actuelle, sans les autres qui lui prendraient sa case ni la riposte qui la
blesserait. Elle se calcule d'après ce que sait la faction qui joue : seules menacent
les unités qu'elle voit (ni unité furtive cachée, ni unité dans le brouillard), et
leurs trajets passent par ce qu'elle sait de la carte. Ses propres unités barrent le
passage à l'ennemi, sauf une unité furtive cachée, que l'ennemi ne voit pas. Le niveau
d'une menace contre une unité, ce sont les dégâts estimés de la meilleure arme contre
elle posée sur la case, la couverture de la case comprise ; une arme qui ne peut pas
viser sa classe ne la menace pas.

**C** passe d'un mode à l'autre et le dit (« Menaces : ciblées. »). Le mode ajoute la
menace à la fin de l'annonce de chaque case, et se tait quand il n'y a rien :

| Mode | Ajout à l'annonce d'une case |
|---|---|
| désactivées | rien (au départ) |
| ennemies | « 3 menaces » : les unités ennemies qui peuvent frapper la case |
| ciblées | « menace 68 %, 3 menaces » : le plus gros dégât estimé contre le SUJET posé sur la case, puis combien d'unités ennemies peuvent l'y atteindre ; sans sujet, comme « ennemies » |
| alliées | sur un ennemi visible, « 80 % possible, 2 alliés à portée » : le plus gros dégât qu'on peut lui infliger, puis combien des siens le peuvent ; ailleurs, « 2 alliés à portée » |

Le sujet : l'unité qui vise (une destination, une cible, un débarquement), sinon l'unité
désignée (Tab, virgule, deux-points) si elle est encore là.

- **X** : les menaces de la case du curseur selon le mode (les alliées en mode allié,
  les ennemies sinon) : « Menaces sur G - 5 : tank léger vert 1 en G - 9, 68 %, 4
  cases sud-est ; … ». Chaque unité se dit avec sa case ; avec un sujet, les dégâts de
  sa meilleure arme, de la plus forte à la plus faible. Les armes ne s'y disent pas :
  elles allongeaient beaucoup l'annonce. « Aucune menace. », « Aucun allié à portée. »
  sinon.
- **Maj+X** : la même liste dans un menu, une ligne par unité, cette fois avec ses
  armes (« Tank léger vert 1 en G - 9, canon léger, 68 %, 4 cases sud-est ») : avec un
  sujet, la meilleure contre lui ; sans sujet, toutes celles qui atteignent la case.
  Entrée referme le menu et amène le curseur
  sur l'unité (Maj+Origine le ramène, avec la case de retour du scanner), Espace ouvre
  sa fiche (table `threatList`, les touches propres du menu). Sans menace, la même
  phrase que X.

- **Maj+C** : la case sûre la plus proche du curseur, celle qu'aucune arme ennemie ne
  peut frapper (`core/threats.js`/`safestCell`), selon le mode : avec le sujet (seules
  les armes qui le visent, seules les cases où il peut se tenir), sauf en mode
  « ennemies », qui compte toutes les menaces, partout ; en mode allié, sûre ET couverte
  par au moins une de ses unités ou d'un allié, autre que le sujet. Faute de case sûre,
  la moins menacée (le plus petit dégât estimé, puis le moins de menaces), dite comme
  telle. À égalité, la plus proche en cases, puis à vol d'oiseau, puis dans l'ordre de
  lecture.
  - Sur la carte : elle se dit seulement, sa distance, sa direction et sa coordonnée
    (« Case sûre la plus proche : 3 cases est, E - 2. »).
  - En choisissant une case (une destination, où débarquer) : on la cherche parmi les
    cases permises, et le curseur y saute, précédé de l'annonce (« Case sûre la plus
    proche, 3 cases est. Route en E - 2, 3 points »). Maj+Origine le ramène, avec la case
    de retour du scanner.
  - Aucune case couverte en mode allié : « Aucune case couverte par les vôtres. », avec
    le son de refus.

Le mode est de la présentation : jamais sauvegardé, désactivé au chargement du jeu.

## Le menu d'actions

Un menu ordinaire (`lib/menu.js`), titré du nom de l'unité, qui liste les actions que le
core propose maintenant, dans son ordre (`core/turn.js`/`availableActions`) :
« Capturer » si elle capture et se tient sur une zone neutre ou ennemie, « Déplacer »
si une case autre que la sienne lui est accessible, « Attaquer » si un ennemi est à
portée d'une de ses armes utilisables, « Fusée éclairante » si elle en tire et qu'il
lui reste une munition, « Déployer » si elle déploie une unité qu'elle peut payer, avec
un matériau et une case où la poser, « Faire décoller » si c'est un transport qui
fait décoller (le porte-avions) une des unités à son bord, « Débarquer » si c'est un
transport qui peut poser une des unités à son bord, « Embarquer » si un transport adjacent peut la prendre,
puis « Passer le tour », avant comme après le déplacement. Chaque entrée se dit avec ce
que fait l'action (`game.action.<action>.description`) : « Déplacer : Indiquez une case
de destination à cette unité. Elle s'y rend par le chemin le plus court. » ; « Faire
décoller » précise ce qui la distingue d'un débarquement, l'appareil agit aussitôt.
Choisir une action la joue, et le menu se
referme sur son résultat (« Infanterie rouge 1 passe son tour. », puis la case). Échap le
referme sans rien faire.

« Capturer » dit ce que la capture donnera (`core/capture.js`/`captureForecast`) : la
jauge atteinte, « Capturer, 100 sur 200 », ou « Capturer, prise » quand elle achève
la zone. Le compte rendu, suivi de la case, reprend la jauge (« Capture : 100 sur
200. ») ou nomme la zone prise d'après son ancien propriétaire, ce que le joueur vient
de lui prendre : « Ville verte en J - 6 appartient désormais à la faction rouge ! »
L'unité a fini son tour.

« Embarquer » (`core/transport.js`/`embarkTargets`) ouvre toujours un menu
« Transports », même pour un seul : chaque transport possible, dit par sa case, et Échap
revient au menu d'actions. Entrée y fait monter l'unité. Le compte rendu,
« Infanterie rouge 1 embarque dans chaland rouge 1. », est suivi de la case du
transport, où le curseur est parti : l'unité n'a plus de case. Le transport a fini son
tour.

« Débarquer » : avec une seule unité à bord qui peut descendre, l'écran passe tout de
suite à « Où débarquer » (voir « Viser une case ») ; avec plusieurs, un menu
« Débarquer » les liste, chacune avec son intégrité, et Échap revient au menu
d'actions.

« Faire décoller » fait de même : une seule unité qui peut partir, et l'écran passe à
« Où décoller » ; plusieurs, et un menu « Faire décoller » les liste.

« Déployer » ouvre toujours un menu « Déployer, fonds de guerre 3000 », comme celui
d'une zone (voir « Recruter ») : chaque type avec son coût et sa description,
« fonds insuffisants » et le son de refus s'il ne peut pas le payer, et Espace pour sa
fiche. Entrée sur un type passe à « Où
déployer » ; sur un type trop cher, « Fonds insuffisants. » et le son de refus.

Une unité qui a passé son tour ne compte plus parmi celles qui peuvent agir, mais
Entrée sur elle rouvre son menu, sans « Passer le tour » : le joueur peut changer
d'avis, et la déplacer efface la marque.

## Recruter

Le menu de recrutement est titré des fonds de la faction : « Recruter, fonds de guerre
300 ». Il liste les types que la zone recrute (`core/recruit.js`/`recruitOptions`),
chacun avec son coût et sa description : « Infanterie, 150 : Une troupe légère et
mobile, capable de capturer les points stratégiques. » Un type trop cher reste dans la
liste, pour que le joueur sache ce que la zone propose, suivi de « fonds
insuffisants » ; le son de refus joue dès que le curseur y arrive, avant la ligne
(`unavailable`, `lib/menu.js`), et Entrée y répond « Fonds insuffisants. », avec le son de refus, et le menu reste
ouvert. Entrée sur un type abordable le recrute et referme le menu sur le compte
rendu, puis la case : « Recrutement : infanterie rouge 2. Fonds de guerre : 150.
Infanterie rouge 2 en C - 1, base rouge, tour fini ». L'unité recrutée a fini son tour.
Échap referme le menu sans rien faire. **Espace** ouvre la fiche du type sélectionné,
sans le recruter (table `recruit`, les touches propres du menu, `lib/menu.js`/`menu.keys`) : son
prix dans cette zone, sa classe, son mouvement, sa vision, ses munitions, ses armes et
ce qu'il sait faire.

En dernier, **« Passer le tour »** : « La zone ne recrute pas ce tour, et quitte la
liste des zones en attente. Elle peut toujours recruter. » Le menu se referme sur
« Base rouge passe son tour. », puis la case, qui le dit désormais : « Base rouge en
B - 5, tour passé ». La zone sort du cycle et du menu de fin de tour
(`core/turn.js`/`passZone`) ; Entrée sur elle rouvre son menu, sans « Passer le
tour ». La marque s'efface à la fin du tour. Espace n'a pas de fiche à y ouvrir : le
son de refus.

## Les fiches

Espace (table `info`, dans tous les modes) : tout ce qu'on peut savoir d'une chose de la
case, une information par ligne, dans un menu simple, en lecture seule, titré du nom de
la chose (`view/sheets.js`). Échap le referme.

- **Case sans unité** : la fiche de son sol s'ouvre tout de suite.
- **Case occupée** : d'abord un menu de choix, « Consulter » : l'unité, ce qu'elle
  transporte (à sa faction et à ses alliés seulement, comme sur la case), puis le sol.
  La fiche s'ouvre par-dessus : Échap revient au choix.

Contenu, toujours précédé de la description du type, en première ligne (« Une troupe
légère et mobile, capable de capturer les points stratégiques. ») : ce qu'est la chose
avant ce qu'elle vaut, qu'un joueur qui la connaît passe d'une flèche.

- **Unité** : faction, intégrité et classe, mouvement (restant, locomotion, état du
  tour), vision, munitions, niveau, chaque arme, bonus, ce qu'elle sait faire (capturer,
  tirer des fusées éclairantes, plonger, déployer, réapprovisionner, transporter, faire
  décoller, réparer son chargement), ses menaces (« Menaces sérieuses : … », « Menaces
  critiques : … »), ses matériaux, son chargement, sa furtivité. Une unité à bord dit son
  transport (« À bord de chaland rouge 1. ») et son mouvement sans ce qu'il en reste ; ses
  bonus sans couverture, qu'elle ne prend d'aucun sol.
- **Zone** : faction, intégrité et classe, jauge de capture en cours, quartier général,
  revenu, unités recrutées avec leur prix ici, classes réparées et réapprovisionnées,
  coût de sa réparation, vision, bonus (fortifications), puis ce que fait son sol.
- **Terrain**, et le sol d'une zone : couverture, furtivité, débarquement maritime,
  vision en plus par classe (« Vision en plus : infanterie +2. »), coût
  de déplacement par locomotion, locomotions qui ne peuvent pas y entrer.
- **Type recrutable** (depuis le menu de recrutement) : voir « Recruter ».

Les mêmes règles que les touches d'information : une zone dans le brouillard dit
« Hors de vue : intégrité et capture inconnues. » au lieu de ces valeurs.

## Viser une case

Table `target` pour la destination d'un déplacement ou d'un décollage et la case d'une
fusée éclairante ou d'un déploiement, `attack` pour la cible d'une attaque, `unload`
pour la case d'un débarquement.

### Une destination

- Le curseur part de l'unité, sur « Choisissez une destination. », et parcourt toute la
  carte. Chaque case accessible ajoute son coût (« route en D - 2, 2 points ») ; la case
  de départ, « sur place » ; toute autre case, « hors de portée », avec le son de
  refus.
- **Entrée** sur une case accessible : l'unité s'y rend, et l'écran revient en
  exploration, le curseur sur elle (le bruit de son trajet suit, sans faire attendre :
  `doc/audio.md`/"Les déplacements") : l'arrivée, puis sa case (« Arrivée en D - 2. Tank
  léger rouge 1 en D - 2, route, déplacement fait »). Aucun menu ne s'ouvre : Entrée sur
  elle ouvre celui de ce qui lui reste. Pas d'annulation (`doc/rules.md`). Si elle s'y
  dissimule, sa case le dit (« …, forêt, furtivité, déplacement fait »). Ce qui arrive
  en chemin (`doc/rules.md`/"Événements pendant un déplacement") se dit avant la case,
  chaque message commençant par le nom de l'événement :
  - un repérage l'interrompt : « Repérage : tank léger vert 2 en C - 9. Interruption en
    C - 8. », avec le son de butée (`block`) au lieu de celui de validation ; une zone
    apprise ennemie qui barre le chemin aussi : « Zone ennemie sur le chemin : ville
    verte en D - 4. Interruption en D - 3. ». La case dit alors « déplacement
    interrompu », et Entrée sur l'unité propose de se déplacer encore, avec ce qui
    reste ;
  - une embuscade, avec le son de refus (`refusal`) : « Embuscade : infanterie verte 1
    en C - 9. Arrêt en C - 8. ». L'unité a fini son tour ;
  - un blocage, avec le son d'annulation (`cancel`) : « Blocage : tank léger vert 2 en
    C - 9. Arrêt en C - 8. ». L'unité garde son action : Entrée sur elle propose
    d'attaquer l'unité qu'elle vient de heurter ;
  - une unité repérée sur la case d'arrivée se dit après l'arrivée : « Arrivée en
    D - 2. Repérage : tank léger vert 2 en E - 2. » ;
  - chaque unité ennemie furtive débusquée par l'arrêt : « Arrivée en D - 2.
    Débusquage : infanterie verte 1 en D - 3. ».
- **Entrée sur la case de départ** : agir sans se déplacer. Le menu s'ouvre, sur
  « Sur place. », sans « Déplacer ».
- **Entrée hors de portée** : « Hors de portée. », son de refus.
- **Échap** : « Déplacement annulé. », le curseur revient sur l'unité, en exploration.

### Une cible

- Le curseur reste sur l'unité qui attaque, sur « Choisissez une cible. », et parcourt
  toute la carte. Avec l'option « Curseur sur la première cible en attaque » (Options >
  Partie, `attackCursorOnTarget`, désactivée par défaut), il part de la première cible
  valide, dans l'ordre de lecture.
- Chaque case dit l'une de trois choses après sa propre annonce :
  - une **cible valide**, la prévision du combat : « tank léger vert 3 en C - 4, forêt :
    45 dégâts, riposte 12 », « 45 dégâts (fatal), aucune riposte », ou « aucune
    riposte » quand la cible ne peut pas répondre. La prévision est exacte
    (`core/combat.js`/`forecast`) : l'attaque fera ce qu'elle dit. Une **zone
    attaquable** se dit par elle-même, même sous une unité de son camp, puisque c'est
    elle que le tir touche : « Ville verte (60 %) en I - 6 : 25 dégâts », « 25 dégâts
    (devient neutre) » quand elle tombera à 0 (`zoneForecast`). Une zone ne riposte
    pas : rien n'en est dit. Une unité ennemie visible sur une zone est la cible, et
    la case ne propose qu'elle (`doc/rules.md`/"Les zones") ;
  - **« hors de portée »** : la case est hors de la portée de toutes les armes de
    l'unité (`core/combat.js`/`inWeaponRange`, la géométrie seule), qu'elle porte une
    unité ou non ;
  - **« cible invalide »** : la case est à portée, mais rien n'y est attaquable (case
    vide, unité amie ou alliée, zone neutre, alliée ou hors de vue, aucune arme
    adéquate : classe, munitions, tir après un déplacement).

  Les deux dernières jouent le son de refus. Le joueur mesure ainsi sa zone d'action
  en promenant le curseur, cases vides comprises.
- **Tab** : la liste des cibles valides, unités et zones mêlées, titrée « Cibles »,
  dans l'ordre de lecture.
  Chaque entrée se dit comme au survol (« Infanterie verte 1 en C - 2, plaine : 63 dégâts,
  riposte 5 ») ; Entrée attaque directement, Échap revient à la carte, toujours en
  visant.
- **Entrée** sur une cible valide : l'attaque est jouée. Le compte rendu dit
  l'intégrité de la cible avant et après, puis celle de l'attaquant s'il y a eu
  riposte, puis la montée de niveau de celle qui a neutralisé l'autre, puis les
  factions éliminées : « Infanterie verte 1 : 100 % à 37 %. Riposte : tank léger rouge
  1, 100 % à 95 %. », ou « Infanterie verte 1 : 30 % à 0 %, hors de combat. Tank léger
  rouge 1 passe au niveau 1 ! », suivi de la case du curseur, revenu sur l'unité qui a
  attaqué. Une unité à 0 est « hors de combat », et retirée de la carte. Sur une
  zone, l'intégrité de la zone avant et après, nommée par sa faction d'alors, puis
  les factions éliminées : « Ville verte : 20 % à 0 %, devient neutre. ».
  L'attaquant a fini son tour.
- **Entrée ailleurs** : « Hors de portée. » ou « Cible invalide. », son de refus.
- **Échap** : « Attaque annulée. », le curseur revient sur l'unité, en exploration ;
  Entrée sur elle rouvre son menu.

### Où débarquer

- Le curseur reste sur le transport, sur « Choisissez où débarquer infanterie rouge
  2. », et parcourt toute la carte. Une case de débarquement (`core/transport.js`/
  `unloadOptions` : adjacente, où l'unité pourrait finir un déplacement, d'après ce que
  voit sa faction) se dit comme en explorant ; toute autre case ajoute « débarquement
  impossible », avec le son de refus.
- **Tab** : la liste des cases de débarquement, titrée « Cases de débarquement », dans
  l'ordre de lecture, chacune dite comme au survol ; Entrée y débarque, Échap revient à
  la carte, toujours en visant.
- **Entrée** sur une case de débarquement : l'unité y est posée, au tour fini, et le
  transport a fini son tour. Le compte rendu, puis la case du curseur, parti sur
  l'unité débarquée : « Infanterie rouge 2 débarque en J - 2. », suivi des unités furtives
  débusquées par l'arrêt du transport ou par elle (« Débusquage : … »). Si la case
  cachait une unité ennemie, ce qui n'arrive qu'à un transport interrompu
  (`doc/rules.md`/"Transport d'unités") : son débusquage, puis l'échec, avec le son de
  refus : « Débusquage : infanterie verte 1 en C - 9. Débarquement impossible. »
  L'unité reste à bord, et le curseur revient sur le transport.
- **Entrée ailleurs** : « Impossible de débarquer ici. », son de refus.
- **Échap** : « Débarquement annulé. », le curseur revient sur le transport, en
  exploration.

### Où déployer

- Le curseur reste sur l'unité, sur « Choisissez où déployer : hydravion. », et
  parcourt toute la carte. Une case possible (`core/deploy.js`/`deployOptions` :
  adjacente, où la nouvelle unité pourrait finir un déplacement) se dit comme en
  explorant ; toute autre ajoute « déploiement impossible », avec le son de refus. Pas
  de Tab : quatre cases au plus.
- **Entrée** sur une case possible : la nouvelle unité y apparaît, au tour fini, et
  l'unité qui déploie a fini son tour. Le compte rendu, puis la case de la nouvelle
  unité, où le curseur est parti : « Déploiement : hydravion rouge 1 en J - 2. Fonds de
  guerre : 1000. », suivi des unités furtives débusquées. Si la case cachait une unité
  ennemie : son débusquage, puis « Déploiement impossible. », le son de refus, rien de
  payé, et le curseur reste sur l'unité.
- **Entrée ailleurs** : « Impossible de déployer ici. », son de refus.
- **Échap** : « Déploiement annulé. », le curseur revient sur l'unité, en exploration.

### Où tirer une fusée éclairante

- Le curseur reste sur l'unité, sur « Choisissez où tirer la fusée éclairante. », et
  parcourt toute la carte. Une case à portée (`core/flares.js`/`flareTargets`) se dit
  comme en explorant ; toute autre ajoute « hors de portée », avec le son de refus. Pas
  de Tab : presque toute la zone est valide.
- **Entrée** sur une case à portée : la fusée est tirée, l'unité a fini son tour. Le
  compte rendu, puis la case visée, où le curseur est parti : « Fusée éclairante en
  F - 4. », suivi des unités furtives débusquées (« Débusquage : … »). Les cases
  éclairées se disent ensuite comme toute case vue.
- **Entrée ailleurs** : « Hors de portée. », son de refus.
- **Échap** : « Fusée annulée. », le curseur revient sur l'unité, en exploration.

### Où décoller

- Comme « Une destination », depuis la case du transport, où reste le
  curseur : « Choisissez où envoyer chasseur rouge 2. ». Chaque case accessible
  (`core/transport.js`/`launchOptions`) dit son coût ; la case du transport n'en fait
  pas partie. Pas de Tab.
- **Entrée** sur une case accessible : le décollage, puis le compte rendu d'un
  déplacement, et la case : « Chasseur rouge 2 décolle. Arrivée en J - 2. ». Le
  curseur part sur l'unité, en exploration ; Entrée sur elle ouvre ce qui lui reste à
  faire. Le transport a fini son tour. Si l'arrêt du transport découvre de quoi barrer
  la route : « Chasseur rouge 2 décolle. Débusquage : … Décollage manqué, retour à
  bord. », avec le son de refus, et le curseur reste sur le transport.
- **Échap** : « Décollage annulé. », l'unité reste à bord, le curseur revient sur le
  transport, en exploration.

### Confirmer les choix

Avec l'option « Confirmer les choix en visant » (Options > Partie, `confirmTargets`,
désactivée par défaut), un choix valide, sur la carte comme dans la liste de Tab, ouvre
d'abord le menu de confirmation du kit (`view/menus/confirmation.js`), « Annuler » en
premier :

- une destination : « Se déplacer en C - 4, pour 3 points ? » ; rester sur place, sans
  rien d'irréversible, ne demande rien ;
- une cible : « Attaquer ? Tank léger vert 3 en C - 4, forêt : 45 dégâts, riposte
  12. », la prévision redite ;
- où débarquer : « Débarquer infanterie rouge 2 en J - 2 ? ».

« Confirmer » joue le geste. « Annuler » ou Échap reviennent où l'on visait : sur la
carte, la case du curseur se redit ; dans la liste, on y retrouve son entrée. La
question ne dit rien de plus que le survol : aucune information cachée.

## Victoire

Une faction dont le quartier général est pris, ou qui n'a plus d'unité ni de zone de
recrutement libre d'ennemi, est éliminée, et sautée dans l'ordre de jeu ; ses unités
disparaissent et ses zones deviennent neutres. L'élimination se dit à la suite du
compte rendu du geste qui l'a causée (« Arrivée en I - 8. Faction verte éliminée. »),
ou, vérifiée au passage du tour, avant l'annonce du nouveau tour. Si c'est la faction qui joue (son
attaquant tombé à la riposte), son tour se finit, et le suivant s'annonce. Quand une
seule équipe reste, un menu qui ne se ferme pas l'annonce, après le compte rendu :
« Victoire : faction rouge. », et sa seule entrée, « Retour au menu principal », y
ramène. Il s'ouvre aussi bien après une attaque, une capture, un déplacement, que
pendant une fin de tour.

## Tours et factions

Les factions se passent le même clavier. Chaque tour qui commence se dit par son numéro,
la faction et son pilote, puis ce que son début a réparé et réapprovisionné
(`core/upkeep.js`), s'il y a eu quelque chose, puis la case du curseur : « Tour 2,
faction rouge, joueur. 1 réparation, coût 120. 2 réapprovisionnements. Tank léger
rouge 1 (70 %) en A - 2, quartier général rouge ». Le détail se lit dans l'historique
(voir « L'historique »), qui s'ouvre justement en début de tour. Même annonce à
l'entrée en partie, à la reprise d'une sauvegarde et après un import.

**L'écran de passage** : sous le brouillard, quand plusieurs factions encore en jeu se
jouent au clavier, chaque tour commence par un menu qui ne se ferme pas, « Au tour de
la faction verte », et sa seule entrée, « Commencer le tour ». Rien de ce que voit la
faction ne se dit avant qu'Entrée le referme : le joueur précédent a le temps de passer
la main. Le compte rendu du geste qui a fini le tour précédent (une élimination, par
exemple) se dit avant le titre : il est pour celui qui passe la main. Puis l'annonce du
tour, et l'historique s'il s'ouvre en début de tour. L'écran s'ouvre aussi à l'entrée
en partie, nouvelle ou reprise : on ne sait pas qui est au clavier. Contre
l'ordinateur, ou sans brouillard, pas d'écran de passage.

Chaque faction retrouve le curseur là où elle l'avait laissé à la fin de son tour
précédent ; à son premier tour, il part du coin A - 1. Sous le brouillard, le curseur
laissé par l'une trahirait à l'autre où était son unité. Avec l'option « Curseur sur la première unité en début de tour » (Options >
Partie, `turnStartCursor`, désactivée par défaut), il va sur la première unité en
attente, dans l'ordre de lecture.

**Finir le tour** : Maj+F, ou « Finir le tour » dans le menu pause. S'il reste des
unités ou des zones en attente (voir « Explorer la carte »), le menu de fin de tour
s'ouvre :

- titre « Fin du tour », le curseur sur une première ligne en lecture seule : « Finir
  votre tour ? 3 unités peuvent encore agir. Une zone peut recruter. », chaque phrase
  seulement s'il y a de quoi la dire. Un Entrée trop rapide n'y fait rien ;
- une entrée par unité ou zone en attente, mêlées dans l'ordre de lecture, sur le
  modèle des cases : « Infanterie 1 en A - 1, plaine », « Infanterie 2 (40 %) en A - 1,
  plaine », suivie de « déplacement fait » si elle a bougé, ou « déplacement
  interrompu » ; « Base en B - 5, peut recruter ». Sans la couleur : toutes sont de la
  faction qui joue. Entrée referme tout (et le menu pause s'il était ouvert) et amène
  le curseur sur l'unité ou la zone ;
- « Confirmer la fin de tour », tout en bas.

Sans rien en attente, ou avec l'option « Menu de fin de tour » désactivée (Options >
Partie, `endTurnReview`, activée par défaut), le tour se finit tout de suite.

## L'historique

Ce qui s'est passé depuis son dernier tour, à relire : H ouvre le menu « Historique »,
une entrée par évènement, dans l'ordre chronologique, sans doublon. Chaque faction a
son propre journal, avec ce qu'elle a vu au moment des faits (`doc/rules.md`/"Visibilité") :
H lit celui de la faction qui joue. Les évènements sont gardés dans l'état de partie
(`core/history.js`, champ `journals` : `doc/maps.md`), en données ; le texte s'écrit à l'affichage, dans la langue et avec les coordonnées du
moment. Les unités et les zones y sont nommées telles qu'elles étaient : une unité
détruite depuis reste nommable.

Chaque coordonnée est suivie du sol de sa case, la zone telle qu'elle était au moment
des faits ou le terrain : sans plateau à regarder, « plage » situe mieux que « J - 4 ».
Seules la capture, la zone prise, le recrutement et la réparation d'une zone n'en
ajoutent pas : ils nomment déjà la zone de leur case. L'option « Terrain après chaque
coordonnée dans l'historique » (Options > Partie, `historyGrounds`, activée par défaut)
le règle : désactivée, le sol ne suit que la case où une unité arrive, la fin d'un
déplacement vu, la case du transport d'un embarquement et celle d'un débarquement
(« Tank léger vert 2 en A - 3 se déplace en C - 2, plage. », « Infanterie rouge 1 en
B - 1 attaque tank léger vert 2 en C - 1 : 100 % à 40 %. »).

- **Les entrées** :
  - un déplacement : « Tank léger vert 2 en A - 3, route, se déplace en C - 2,
    plage. » ; sous le brouillard, un déplacement ennemi vu en partie se dit d'après ce
    qu'on en a vu :
    - vu partir : « … quitte A - 3, route, et disparaît dans le brouillard après
      B - 3, forêt. », ou « … quitte A - 3, route, et disparaît dans le brouillard. »
      sans autre case vue ;
    - vu arriver : « … sort du brouillard en B - 2, plaine, et s'arrête en C - 2,
      plage. », ou « … sort du brouillard et s'arrête en C - 2, plage. » vu seulement à
      l'arrivée ;
    - vu passer : « … passe de B - 2, plaine, à B - 4, forêt. », ou « … passe en B - 2,
      plaine. » ;
  - une attaque, puis sa riposte, chacune son entrée : « Infanterie rouge 1 en B - 1,
    forêt, attaque tank léger vert 2 en C - 1, plaine : 100 % à 40 %. », « Tank léger
    vert 2 en C - 1, plaine, riposte contre infanterie rouge 1 en B - 1, forêt : 100 % à
    70 %. », suivi de « , hors de combat » pour une unité neutralisée. Sous le
    brouillard, un tireur qu'on ne voit pas est nommé par son seul type : « Tank léger
    invisible attaque infanterie rouge 1 en B - 1, forêt : 100 % à 40 %. » ; une cible
    qu'on ne voit pas, sans case ni dégâts : « Infanterie rouge 1 en B - 1, forêt,
    attaque une unité invisible. » ;
  - l'attaque d'une zone, sur le même modèle, la zone nommée par sa faction d'alors :
    « Tank léger rouge 1 en I - 5, route, attaque ville verte en I - 6 : 20 % à 0 %,
    devient neutre. », « Artillerie invisible attaque ville verte en I - 6 : … », ou
    « … attaque une zone hors de vue. » Le propriétaire de la zone la sait toujours
    touchée ;
  - une capture en cours : « Infanterie rouge 1 en E - 4 capture ville neutre : 100
    sur 200. » ; une zone prise, sur le modèle du compte rendu de capture : « Ville
    verte en J - 6 appartient désormais à la faction rouge ! » ;
  - un recrutement : « Port jaune en D - 12 recrute corvette. » (les zones n'ont pas
    de numéro) ;
  - une montée de niveau, après l'attaque qui l'a donnée : « Tank léger rouge 1 en
    B - 1, plaine, passe au niveau 1 ! » ;
  - une unité furtive débusquée : « Débusquage : infanterie verte 1 en D - 3, forêt. » ;
  - une embuscade ou un blocage, racontés à la faction qui se déplaçait, à celle de
    l'unité heurtée et à qui voit l'une des deux cases : « Embuscade : infanterie
    rouge 1 en C - 8, plaine, tombe sur infanterie verte 1 en C - 9, forêt. »,
    « Blocage : hélicoptère rouge 1 en C - 8, mer, ne peut pas s'arrêter sur tank léger
    vert 2 en C - 9, plaine. » ;
  - un embarquement : « Infanterie rouge 1 en J - 2, plaine, embarque dans chaland
    rouge 1 en K - 2, plage. » ; un débarquement : « Chaland rouge 1 en K - 2, plage,
    débarque infanterie rouge 2 en J - 2, plaine. ». L'ennemi n'en sait que ce qu'il
    voit : une unité qui embarque sur une case qu'il voit, une unité qui apparaît sur
    une case qu'il voit, et le transport s'il le voit aussi ; sinon « … embarque dans
    un transport hors de vue. », « Infanterie rouge 2 débarque en J - 2, plaine, d'un
    transport hors de vue. ». Entrée amène le curseur sur le transport, ou sur la case
    du débarquement ;
  - une élimination : « Faction verte éliminée. » ;
  - en début de tour, une réparation, d'une unité ou d'une zone : « Réparation : tank
    léger rouge 1 en A - 2, ville rouge, 50 % à 70 %, coût 120. », « Réparation : ville
    rouge en A - 2, 50 % à 70 %, coût 60. » ; un réapprovisionnement :
    « Réapprovisionnement : hélicoptère rouge 1 en C - 2, aéroport rouge. »
- **Les en-têtes** : « Tour 2 » à chaque nouveau tour global, « Tour de la faction
  verte » au début du tour de chaque faction. Des intercalaires en lecture seule :
  Entrée les redit.
- **Tab et Maj+Tab** : le curseur va à l'en-tête suivant ou précédent (voir « Menus à
  en-têtes »).
- **Entrée sur un évènement** : le menu se referme et le curseur va sur sa case
  (la dernière case vue d'un déplacement, la case de l'unité qui attaque ou riposte, ou
  celle de sa cible, unité ou zone, si le tireur n'a pas été vu, la zone capturée ou
  qui recrute), qui
  se dit. Une élimination n'a pas de case : Entrée la
  redit.
- **Ouvert par H**, le curseur part de l'entrée la plus récente ; Échap referme.
- **Ce qui est gardé** : au début du tour d'une faction, tout ce qui précède la fin de
  son propre tour précédent s'efface de son journal. Elle relit donc les tours des autres factions
  depuis le sien, puis le sien en cours ; la taille reste bornée.
- **En début de tour** : avec l'option « Historique en début de tour » (Options >
  Partie, `historyAtTurnStart`, activée par défaut), le menu s'ouvre de lui-même quand
  un tour commence et qu'il y a autre chose que des en-têtes à lire, le curseur sur la
  première entrée. L'annonce du tour le précède : « Tour 2, faction verte, joueur.
  Historique. Tour 2. 1 sur 4 ». Échap le referme sur la carte.

Plus tard, pas encore : un son par entrée au survol.

## Menus à en-têtes

L'historique, le menu des armes (Maj+W) et celui des bonus (Maj+B) ont des en-têtes : des lignes en lecture seule, qui
découpent le menu (un tour, une arme). **Tab et Maj+Tab** (table `headings`) amènent le
curseur à l'en-tête suivant ou précédent, et le disent. Sans en-tête dans ce sens, il
ne bouge pas : son `block` et ligne redite étoilée, comme au bout d'un menu.
`lib/menu.js` n'a pas cette navigation : `view/heading-menu.js` enveloppe l'écran du
menu, sans toucher au kit.

## Le mode debug

Un drapeau, jamais une préférence (`config/debug.js`) : **Ctrl+D** le bascule et le
dit (« Mode debug activé. »), un rechargement l'éteint. Il ouvre des touches réservées
au développement, que l'aide (F1) tait sans lui :

- **J**, sur la carte : le journal de l'IA (`doc/ai.md`/"Le journal"), un menu à
  en-têtes, un en-tête par faction (la première ligne de son journal), puis ses lignes
  en lecture seule. Chaque faction d'après ce qu'elle sait, dans l'état présent : il
  montre donc l'ennemi. Les lignes sont en français, les noms ceux du jeu.

## Ce qui n'est pas sauvegardé

La position du curseur, le mode, l'unité qui vise, la sélection du scanner, les réglages du radar et le mode des menaces sont de la présentation : ils se recalculent depuis l'état de partie, et ne font pas partie de la
sauvegarde (`doc/save.md`). Une partie reprise repart en exploration, le curseur placé
comme à l'entrée en partie.
