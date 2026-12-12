# Les règles du jeu de base

La référence du gameplay : ce que le core doit faire, et donc ce que ses vérifications
testent. Tirée du cahier des charges du 7 décembre 2026, avec les points tranchés
depuis. Les extensions et ce qui reste à valider en jeu sont regroupés à la fin.

Les valeurs chiffrées citées ici (revenu de base, pourcentage de réparation, bonus de
niveau...) sont des valeurs par défaut : elles vivent dans les données ou dans
`config/`, jamais en dur dans le code. Les règles marquées **réglable** se changent de
la même façon (voir « Règles réglables »).


## Gameplay global

Modern Wars est un jeu de tactique classique dans ses mécaniques, qui met l'accent sur
la stratégie en supprimant le hasard : une attaque touche toujours et inflige des
dégâts fixes, connus à l'avance. Le but d'une partie est de vaincre les factions
adverses en capturant leur quartier général, ou en les privant de toute unité et de
tout moyen d'en recruter. Pour ce faire, une faction recrute des unités pour s'en
prendre aux zones adverses, en les attaquant ou en les capturant. Certaines unités sont
faites pour défendre, d'autres pour combattre une classe précise, d'autres encore pour
soutenir les troupes. Selon la géographie de la carte, il faut trouver un équilibre
entre unités terrestres, aériennes et maritimes, tout en gérant ses fonds de guerre.


## Vocabulaire

- **Faction** : un camp jouable. Plusieurs factions peuvent être alliées et former une
  équipe.
- **Unité** : un contingent de véhicules ou de combattants qui se déplace sur la carte.
- **Zone** : un bâtiment ou un ensemble de bâtiments d'intérêt stratégique, qui peut
  être contrôlé par une faction.
- **Classe** : la catégorie d'une unité ou d'une zone. Elle sert au calcul des dégâts
  et, pour les unités, au ciblage des effets (réparation, réapprovisionnement). Classes
  d'unité provisoires : infanterie, véhicule, tank, hélicoptère, avion, navire,
  sous-marin. Classes de zone provisoires : structure légère, structure fortifiée.
- **Locomotion** : la façon dont une unité se déplace, qui fixe ses coûts de mouvement
  selon le terrain. Une seule par unité. Liste provisoire : infanterie, véhicule, tank,
  hélicoptère, avion, navire, sous-marin, amphibie.
- **Couche** : surface ou air. Elle se déduit de la locomotion (hélicoptère et avion
  sont en air, toutes les autres en surface) et sert aux règles de traversée et
  d'embuscade.
- **Intégrité** : l'état d'une unité ou d'une zone, un entier de 0 à 100 (%).

Le lexique du brouillard et de la furtivité (voir « Visibilité » et « Événements
pendant un déplacement »), le même dans les règles, le code et les textes :

- **Arrêt** : la fin d'un déplacement, sur la case choisie ou plus tôt (embuscade,
  blocage). Un arrêt débusque les unités furtives adjacentes. Après un arrêt, l'unité
  ne se déplace plus ce tour.
- **Repérer, repérage** : voir une unité jusque-là cachée par le brouillard.
- **Interruption** : l'arrêt d'une unité qui vient de repérer une unité ennemie, ou
  d'apprendre qu'une zone ennemie lui barre le chemin. Contrairement à l'arrêt, elle
  laisse repartir l'unité avec ses points de mouvement restants, et ne débusque pas.
  Une unité peut être interrompue plusieurs fois de suite.
- **Débusquer, débusquage** : retirer à une unité ennemie sa furtivité, par n'importe
  quel moyen, en général en s'arrêtant sur une case adjacente.
- **Embuscade** : vouloir traverser, ou s'arrêter sur, une case occupée par une unité
  ennemie cachée de sa couche.
- **Blocage** : vouloir s'arrêter sur une case occupée par une unité ennemie cachée de
  l'autre couche.
- **Dernière case libre** : la case du trajet où l'unité recule quand celle où elle
  devait s'arrêter est occupée (voir « Événements pendant un déplacement »).

Les libellés des classes et des locomotions passent par les textes traduits, pour
pouvoir les renommer facilement. Classes et locomotions portent pour l'instant les
mêmes noms ; ce point sera réévalué pendant les tests.


## Déroulement d'un tour

- **Ordre de jeu** : les factions jouent dans un ordre fixe, qui ne change pas en cours
  de partie.
- **Début du tour, fonds** : la faction touche le revenu de base de la partie (100 par
  défaut, de 0 à 500 par pas de 50 à la configuration de la partie), plus la
  production des zones qu'elle contrôle. Ses fonds sont plafonnés (3000 par défaut) :
  le surplus est perdu. Chaque faction commence la partie à 0, et la première touche
  son revenu dès la création : son premier tour commence.
- **Début du tour, réparations** : les effets de réparation sont ensuite déclenchés,
  tant que les fonds suffisent. Les unités passent avant les zones, et chacune dans
  l'ordre de lecture de la grille : ligne par ligne du nord au sud, et d'ouest en est
  sur chaque ligne. Cet ordre fixe rend le résultat prévisible quand les fonds ne
  couvrent pas tout.
- **Début du tour, réapprovisionnement** : déclenché en dernier.
- **Tour de jeu** : la faction déplace et fait agir ses unités, et en recrute de
  nouvelles, dans l'ordre qu'elle veut.
- **Fin de tour** : la jauge de capture d'une zone est vidée si l'unité qui s'y trouve
  n'a pas utilisé l'action capturer pendant ce tour. La faction suivante joue. Quand
  toutes ont joué, un nouveau tour global commence.


## Victoire et défaite

- Une faction joue tant qu'elle n'a pas perdu. Une faction, ou son équipe entière,
  gagne quand toutes les factions adverses ont perdu.
- **Défaite par capture** : une faction dont le quartier général est capturé perd
  immédiatement.
- **Défaite par épuisement** : une faction perd si elle n'a plus aucune unité et ne
  contrôle aucune zone de recrutement viable.
- **Zone de recrutement viable** : une zone de recrutement sur laquelle ne se trouve
  aucune unité ennemie.
- **Moment de la vérification** : après chaque action de n'importe quelle faction, et
  au début du tour de chaque faction.
- Une carte ne comporte pas forcément de quartier général ni de zone de recrutement
  (mode histoire, par exemple). Les règles ci-dessus couvrent tous les cas : sans
  quartier général, seule la défaite par épuisement s'applique ; sans zone de
  recrutement, la faction perd dès qu'elle n'a plus d'unité.
- **Défaite pendant son propre tour** : une faction peut perdre alors qu'elle joue (sa
  dernière unité tombe à la riposte). Son tour s'arrête là, et la faction suivante
  encore en jeu prend la main.
- **Faction vaincue** : ses unités restantes sont retirées de la partie, ses zones
  redeviennent neutres en gardant leur intégrité, et son éventuel quartier général
  devient une zone par défaut (une ville), neutre.
- **Quartier général capturé** : il devient une ville qui appartient à la faction qui
  l'a capturé.
- Une carte pourra déclarer ses propres conditions de victoire (mode histoire) ; les
  règles de cette section sont celles par défaut.


## Plateau, actions et déplacements

- **Plateau** : une grille en deux dimensions. Une case porte un terrain, et peut
  porter une zone et une unité.
- **Géométrie** : deux cases sont adjacentes quand elles partagent un côté, jamais en
  diagonale : une case a donc au plus quatre voisines. Une distance (portée, vision)
  se compte en pas d'une case à une voisine : l'écart de colonnes plus l'écart de
  lignes.
- **Un déplacement puis une action** : pendant le tour de sa faction, une unité peut se
  déplacer puis agir. Une seule action par tour et par unité ; elle met fin au tour de
  l'unité.
- **Déplacement** : le joueur choisit une case parmi celles accessibles, et l'unité s'y
  rend d'elle-même. Ensuite elle peut encore agir, mais plus se déplacer, même s'il lui
  reste des points de mouvement (sauf après une interruption, voir plus bas).
- **Chemin suivi** : toujours le moins coûteux en points de mouvement. À coût égal, le
  chemin qui change le moins souvent de direction l'emporte, parce qu'il est le plus
  facile à suivre à l'oreille. À égalité encore, on compare les deux trajets pas à pas,
  dans l'ordre nord, est, sud, ouest : au premier pas qui diffère, celui qui va le plus
  tôt dans cet ordre l'emporte. Une même situation donne donc toujours le même trajet.
  Le même calcul sert au joueur et à l'IA.
- **Cases accessibles** : calculées d'après ce que la faction voit. Une unité ennemie
  cachée ne rend aucune case inaccessible ; ce sont les événements de déplacement qui
  la révèlent. La case de départ en fait partie, à coût nul : la choisir, c'est agir
  sans se déplacer.
- **Pas d'annulation** : un déplacement ne s'annule pas. Le trajet automatique et
  l'absence d'annulation empêchent tout abus du brouillard et des embuscades.
- **Passer le tour** : tant qu'une unité n'a pas fait d'action qui met fin à son tour
  (attaque, capacité spéciale, embuscade subie...), son joueur peut lui faire passer
  son tour, avant ou après son déplacement. Ce n'est pas une action et cela n'a aucun
  effet sur les règles : l'unité ne compte simplement plus parmi celles qui peuvent
  encore agir. Le joueur peut changer d'avis : elle garde tout ce qui lui restait
  (se déplacer si elle ne l'a pas fait, agir), et son prochain geste efface la marque.
  Toutes les marques s'effacent au début du tour de sa faction.
- **Confirmation** : une option du joueur, désactivée par défaut, ajoute une étape qui
  annonce le choix avant de le valider : la destination et son coût, la cible et la
  prévision, la case du débarquement (`doc/interface.md`/"Confirmer les choix"). Aucune
  information cachée n'est révélée avant la validation.
- **Coûts de mouvement** : chaque terrain impose, pour chaque locomotion, un coût en
  points de mouvement (en général de 1 à 3), ou interdit le passage. Une unité n'entre
  sur une case adjacente que s'il lui reste assez de points pour ce coût. Le terrain de
  la case de départ ne compte pas.
- **Zones et terrains** : une zone remplace le terrain de sa case pour les coûts de
  mouvement et la couverture. Le terrain d'origine est conservé, au cas où la zone
  disparaîtrait.


## Empilement et traversée

- **Empilement** : deux unités ne peuvent jamais finir un déplacement sur la même case,
  quelles que soient leurs couches.
- **Unités alliées** : une unité peut traverser une case occupée par une unité alliée
  ou de sa faction, sans s'y arrêter.
- **Unités ennemies** : une unité ennemie ne bloque la traversée que pour les unités de
  sa couche. Un avion survole un tank ennemi, un tank passe sous un hélicoptère ennemi.
- **Zones ennemies** (**réglable**) : une zone ennemie bloque la traversée et l'arrêt
  des unités de surface. Les unités capables de capturer font exception : elles peuvent
  traverser une zone ennemie et s'y arrêter. Les unités aériennes peuvent la survoler,
  mais pas s'y arrêter, pour qu'un avion ne bloque pas le recrutement d'une base.
- **Zones neutres, alliées ou de la faction** : toute unité peut les traverser et s'y
  arrêter, si sa locomotion le permet.
- **Terrain** : une unité ne peut ni traverser ni occuper une case dont le terrain (ou
  la zone) est impraticable pour sa locomotion.


## Visibilité

- **Champ de vision** : chaque unité et chaque zone a une vision, qui dit quelles cases
  elle voit. Une unité a toujours au moins 1 de vision ; une zone peut avoir 0.
- **Vision donnée par le sol** : un terrain ou une zone peut ajouter de la vision aux
  unités d'une classe posées dessus (`visionBonus`, `doc/content.md`). La montagne
  donne +2 à l'infanterie : un poste d'observation bon marché, qui ne remplace pas un
  éclaireur ou un avion. Seules l'infanterie, le grenadier et le commando y montent ;
  le motard, de classe infanterie lui aussi, ne s'y déplace pas. Une zone remplace le
  terrain de sa case, son bonus compris.
- **Brouillard de guerre** (option de partie, donnée par la carte pour l'instant) :
  pour chaque faction, il masque les cases hors du champ de vision de ses zones et
  unités. Une case masquée laisse voir son terrain et sa zone, mais pas l'unité qui s'y
  trouverait. Les factions alliées partagent leur vision. Plus tard, d'autres effets
  pourront s'y superposer (météo passagère, scénario).
- **Portée** : une source voit les cases à sa vision ou moins, comptée en pas, sans
  ligne de vue : rien ne masque une case à portée. Une zone ne voit que pour la faction
  qui la contrôle et ses alliés ; une zone neutre ne voit pour personne.
- **Propriétaire d'une zone dans le brouillard** : chaque faction retient le dernier
  propriétaire qu'elle a vu à chaque zone, et c'est lui qu'elle entend. Elle apprend le
  vrai quand elle voit la case, et toujours pour une zone de son équipe, ou qu'elle
  croyait de son équipe : une faction sait ce qu'elle possède, et ce qu'elle vient de
  perdre (ses revenus le trahiraient de toute façon). Au départ, toutes connaissent la
  carte, propriétaires compris.
- **Ce que raconte le journal** : chaque faction tient son propre journal de la partie
  (ce qu'elle relit, `doc/interface.md`/"L'historique"), écrit au moment des faits avec
  ce qu'elle voyait alors. Ce qui touche son équipe, elle le sait toujours ; ailleurs :
  - un déplacement ennemi ne s'y écrit que si elle a vu au moins une case de son
    trajet, départ compris, et seulement de la première à la dernière case vue ;
  - une attaque ou une riposte dont elle ne voit pas le tireur le réduit à son type
    d'unité, sans faction, case ni numéro : la nature de l'arme le trahirait ; une
    cible qu'elle ne voit pas, ni sa case ni ses dégâts ; ni l'un ni l'autre, rien.
    L'attaque d'une zone de même : son propriétaire la sait toujours touchée, avec son
    intégrité, même sans voir la case ni le tireur ;
  - une capture, une zone prise, un recrutement ou une montée de niveau, seulement sur
    une case vue ;
  - une élimination, toujours ; les réparations et réapprovisionnements d'un début de
    tour, seulement les siens et ceux de ses alliés.

  Sans brouillard, elle voit tout, et tous les journaux racontent la même chose. Une
  faction éliminée ne tient plus de journal.
- **Sans brouillard** : chaque faction voit toute la carte, et il n'y a pas de
  furtivité par le biais normal ; seule la plongée en donne.
- **Devenir furtive** (la dissimulation naturelle) : une unité de surface qui termine
  son déplacement sur un sol qui le permet (une forêt, par exemple : `conceals`,
  `doc/content.md`), hors du champ de vision de toute faction ennemie, sans unité
  ennemie adjacente ni zone ennemie sur sa case ou adjacente, devient furtive. Elle le
  devient aussi à la fin du tour de sa faction, qu'elle ait bougé ou non, si ces
  conditions sont remplies : une unité vue en arrivant, ou débusquée, se cache de
  nouveau quand l'ennemi s'éloigne. Une unité aérienne ne se dissimule jamais
  naturellement. D'autres sources rendent furtive sans ces conditions : ces conditions
  ne valent que pour la dissimulation naturelle.
- **Plonger** (le sous-marin : `dives`, `doc/content.md`) : aux mêmes moments, en
  finissant son déplacement et à la fin du tour de sa faction, une unité qui plonge
  devient furtive dès qu'aucune unité ennemie n'est adjacente, même interrompue, ni
  aucune zone ennemie sur sa case ou adjacente. Ni le brouillard, ni le sol, ni la vue
  de l'ennemi n'y font rien, seule une fusée éclairante l'empêche (voir « Fusées
  éclairantes ») : c'est la seule furtivité d'une partie sans brouillard. Elle prend fin
  comme toute furtivité (ci-dessous).
- **Fin de la furtivité** : elle cesse si l'unité se déplace, et dès qu'une unité
  ennemie s'arrête sur une case adjacente, ou qu'une zone adjacente ou sous elle
  devient ennemie, quelle qu'en soit la cause (déplacement de l'une ou de l'autre,
  débarquement, zone prise). Passer par une case adjacente sans s'y arrêter ne la
  révèle pas. Une zone neutre ne révèle personne : une unité furtive peut en capturer
  une sans se découvrir ; une zone ennemie, jamais, puisqu'elle la révèle. Une unité
  furtive n'a donc pas d'ennemi adjacent, et attaquer au contact lui est impossible
  sans se dévoiler (sauf l'interruption d'un déplacement, voir « Événements pendant un
  déplacement »). Attaquer à distance ne met pas fin à la furtivité.
- Une unité furtive ne peut pas être ciblée, et une unité qui ne voit pas son
  attaquant ne riposte pas : même sur une case qu'il voit, l'ennemi ne la voit pas.
  Elle reste toujours visible pour ses alliés. Ce qu'elle fait sans se déplacer (tirer,
  capturer, monter de niveau) se raconte aux autres comme d'une unité qu'ils ne voient
  pas. Son débusquage, lui, s'écrit dans le journal de son camp et de ceux qui voient
  sa case.


## Fusées éclairantes

- **Fonctionnement** : certaines unités (l'éclaireur : `flare`, `doc/content.md`) tirent
  des fusées éclairantes. C'est une action, avant ou après le déplacement, qui coûte une
  munition et termine le tour de l'unité.
- **Où** : sur une case à 1 pas ou plus, et à la portée des fusées ou moins (6 pour
  l'éclaireur), vue ou non.
- **Ce qu'elle éclaire** : les cases à son rayon ou moins de la case visée (2 pour
  l'éclaireur). Sa faction et ses alliés les voient comme avec une vision, et les unités
  ennemies furtives qui s'y trouvent sont débusquées sur-le-champ.
- **La lumière interdit la furtivité** : aucune unité ennemie ne peut devenir furtive
  sur une case éclairée, ni naturellement, ni en plongeant.
- **Durée** : la fusée reste allumée jusqu'au début du tour suivant de sa faction :
  pendant les tours ennemis, sa faction voit ce qui traverse la zone éclairée. Les fusées
  d'une faction éliminée s'éteignent.
- **Ce qu'en voit l'ennemi** : tout le monde voit la fusée et la case qu'elle éclaire ;
  le tireur, seulement qui le voit.
- **Valeurs** : la portée et le rayon sont dans les données de l'unité ; le coût, une
  munition, est fixe.


## Événements pendant un déplacement

L'unité avance case par case, et la vision de sa faction est recalculée à chaque case
du trajet (vocabulaire : « Vocabulaire »). Chaque événement a son message et son son,
pour que le joueur les distingue tout de suite ; le message commence par le nom de
l'événement.

- **Repérage** : si une case du trajet fait repérer une unité ennemie (non furtive :
  une unité furtive n'est jamais repérée par le simple champ de vision), l'unité est
  interrompue sur cette case. Elle peut repartir avec les points de mouvement qui lui
  restent, et garde son action. Repérer une zone ne fait rien : seules les unités
  interrompent. Une unité repérée sur la case d'arrivée ne change rien : l'unité
  s'arrête, et le repérage est annoncé.
- **Zone ennemie sur le chemin** : les cases accessibles se calculent d'après ce que la
  faction sait des zones. Si une case du trajet lui apprend qu'une zone plus loin est
  ennemie et lui barre le chemin (elle ne peut pas la traverser, ou pas s'y arrêter si
  c'est sa destination), l'unité est interrompue sur cette case.
- **Embuscade** : si l'unité veut traverser une case occupée par une unité ennemie
  cachée de sa couche, ou s'y arrêter, elle tombe dans une embuscade. Elle s'arrête sur
  la dernière case libre de son chemin, l'unité ennemie est repérée, et débusquée si
  elle était furtive. L'unité embusquée ne peut plus ni se déplacer ni agir ce tour.
- **Blocage** : si l'unité veut s'arrêter sur une case occupée par une unité ennemie
  cachée de l'autre couche, elle s'arrête sur la dernière case libre de son chemin, et
  l'unité ennemie est repérée, et débusquée si elle était furtive. L'unité garde son
  action, mais ne peut plus se déplacer. Le simple survol d'une unité cachée ne révèle
  rien.
- **Dernière case libre** : si la case où l'unité devrait s'arrêter, ou être
  interrompue, est occupée (par une unité alliée qu'elle traversait, ou une unité
  ennemie qu'elle survolait), ou est une zone ennemie où elle ne peut pas s'arrêter,
  elle recule jusqu'à la dernière case libre de son chemin (au pire, sa case de départ).
  Elle ne paie que le trajet jusqu'à cette case.
- Exemples d'annonce : repérage, « Repérage : tank léger vert 2 en C - 9.
  Interruption en C - 8. » ; embuscade, « Embuscade : infanterie verte 1 en C - 9.
  Arrêt en C - 8. » ; blocage, « Blocage : tank léger vert 2 en C - 9. Arrêt en
  C - 8. »
- **Ce que l'unité heurte** : est cachée toute unité ennemie que sa faction ne voit
  pas. Une unité cachée par le seul brouillard est toujours repérée une case avant
  d'être heurtée (une vision vaut au moins 1), ce qui interrompt l'unité : en pratique,
  embuscade et blocage viennent d'unités furtives. Heurter une unité dès le premier pas
  est un arrêt sur la case de départ, et met fin à la furtivité de l'unité qui voulait
  partir.
- **Débusquage et interruption** : seul un arrêt débusque les unités furtives
  adjacentes. Une interruption n'en est pas un : une unité ennemie furtive peut donc
  avoir à côté d'elle une unité interrompue. Si l'unité interrompue repart, son arrêt
  débusque comme tout arrêt ; si elle finit son tour sur place, elle débusque les
  unités furtives adjacentes au début du prochain tour de sa faction. Une unité furtive
  qui attaque au contact est débusquée.


## Les unités

- **Intégrité** : 100 au maximum. Elle baisse quand l'unité subit une attaque. À 0,
  l'unité est neutralisée et retirée de la partie. L'intégrité module aussi la
  puissance d'attaque et la capacité de capture (voir Combat et Capture).
- **Classe** : décide des dégâts reçus de chaque arme, et sert à cibler la réparation
  et le réapprovisionnement.
- **Locomotion** : une seule par unité ; la couche s'en déduit.
- **Mouvement** : les points de mouvement disponibles par tour.
- **Vision** : le champ de vision, au moins 1.
- **Niveau et expérience** : voir la section dédiée.
- **Bonus et malus** : offensifs (d'attaque) ou défensifs, globaux ou propres à une
  classe adverse. Par exemple, le tank antiaérien a un bonus de défense de 60 % contre
  les hélicoptères. Ils viennent de plusieurs **sources**, toutes additionnées :
  - la **formation** : les bonus propres au type d'unité, dans ses données ;
  - la **vétérance** : le bonus de son niveau (voir « Niveaux et expérience ») ;
  - les **zones** de sa faction : les bonus que certaines zones donnent à toutes les
    unités de la faction qui les contrôle, additionnés zone par zone (voir « Les
    zones ») ;
  - la **couverture** : celle de sa case, zone ou terrain, toujours défensive et
    globale, pour une unité de surface seulement (voir « Combat »).

  Une catégorie, c'est un sens (offensif ou défensif) et une cible (globale ou une
  classe) ; son total est la somme de ses sources, entiers positifs ou négatifs. Plus
  tard, d'autres sources s'y ajouteront (commandement, effets...). La liste des
  sources est celle que le combat additionne et celle que le joueur entend :
  `core/bonuses.js`.
- **Munitions** : une seule jauge par unité, comme une réserve de mana. Chaque tir de
  l'arme principale en prélève 1, l'arme secondaire n'en prélève aucune : c'est
  l'emplacement qui décide, jamais l'arme elle-même. Le joueur sait ainsi, sans rien
  lire de plus, ce qu'une arme principale consomme. Une unité qui a une arme principale
  a donc au moins une munition. Sans munitions, l'unité se rabat sur une autre arme
  utilisable, s'il y en a une.
- **Matériaux** : certaines unités ont une réserve de matériaux, qui ne se restaure
  jamais ; elle paie le déploiement (voir « Matériaux et déploiement »).
- **Armes** : une unité peut avoir une arme principale, une arme secondaire, les deux ou
  aucune. Son armement ne change jamais.
- **Coût de recrutement** : les fonds de guerre à débourser pour la recruter.
- **Numéro** : chaque unité porte un numéro, compté par faction et par type
  (« tank léger vert 3 »), qui la nomme dans les annonces. Les unités d'une carte sont
  numérotées dans son ordre ; une recrue prend le plus petit numéro libre, celui d'une
  unité disparue compris, pour que les numéros restent courts.
- **Aptitudes de base** : capture, transport, réapprovisionnement. Ce sont des
  propriétés déclarées dans les données de l'unité, pas des capacités spéciales.
- **Actions** : elles découlent des armes et des aptitudes (attaquer, capturer,
  embarquer, débarquer une unité transportée).


## Les zones

- **Description** : une zone peut être attaquée ou capturée, et apporte en général un ou
  plusieurs avantages à la faction qui la contrôle.
- **Fonctions** : ce que la zone apporte (production, recrutement, réparation,
  réapprovisionnement, bonus). Ville, base militaire, port, aéroport et quartier
  général ; tour de communication, qui donne +5 % en attaque et en défense, contre
  toute classe, à toutes les unités de sa faction (deux tours, +10 % : pas encore de
  plafond) ; radar, qui voit plus loin que toute autre zone ; aéroport et port
  temporaires, des villes pour l'air et pour la mer, sans production. Les fonctions ne dépendent pas de l'intégrité : une zone
  endommagée produit, recrute et répare comme une zone intacte.
- **Classe** : même mécanisme que les unités. La table de dégâts de chaque arme a une
  entrée par classe de zone, et le calcul n'a qu'une recherche (arme, classe de la
  cible), que la cible soit une unité ou une zone. Deux classes pour commencer :
  structure légère (villes) et structure fortifiée (bases militaires, ports, aéroports,
  quartier général).
- **Rôle des classes de zone** : rendre certaines armes plus aptes que d'autres à
  endommager les zones. Les unités fragiles qui tirent de loin et les bombardiers sont
  les spécialistes du siège. Les armes légères, comme les mitrailleuses, infligent 0 aux
  structures : l'infanterie capture, mais ne rase pas.
- **Bonus et malus** : comme une unité, une zone peut avoir des bonus et malus de
  défense, ses fortifications. Elle peut aussi donner des bonus à sa faction (la tour
  de communication), qui comptent pour ses unités, jamais pour elle-même. Le quartier général n'a pas de classe propre : un bonus de défense le rend
  plus résistant.
- **Vision** : 1 pour la plupart des zones, 0 possible.
- **Faction** : une zone est neutre ou appartient à une faction, dès le début de la
  partie ou après une capture.
- **Intégrité** : l'état de ses défenses. Elle baisse quand une unité ennemie attaque
  la zone. Une zone contrôlée devient neutre quand une attaque la laisse à 0. Une zone
  capturée alors qu'elle était à 0 reste donc contrôlée pendant qu'elle se répare,
  jusqu'à la prochaine attaque qui la laisse à 0.
- **Quartier général à 0** : une attaque ne le rend jamais neutre. Il reste à sa
  faction, à 0, et l'infanterie le capture alors en un seul tour : on ne gagne par le
  quartier général qu'en le capturant.
- **Attaquer une zone** : la zone est ennemie (une zone neutre ne s'attaque pas), et sa
  case est VUE de la faction de l'attaquant : ce qu'elle se rappelle d'une zone dans le
  brouillard ne suffit pas, ce qui donne leur prix aux unités qui voient loin. Une
  unité ennemie visible sur la zone la protège : c'est elle qu'on vise. Une unité
  furtive cachée sur la zone ne la protège pas : le tir touche la zone, et l'unité
  n'est ni touchée ni révélée. Les dégâts suivent la formule du combat (voir
  « Combat »), sans couverture : seuls comptent les bonus de défense de la zone. Une
  zone ne riposte pas, et la rendre neutre ne rapporte aucune expérience : l'attaque
  serait sans risque, donc exploitable. Le tir coûte ses munitions et finit le tour de
  l'unité, comme une attaque d'unité. Une faction sans unité dont la dernière zone de
  recrutement devient neutre perd par épuisement.
- **Intégrité de départ** : 100 pour toutes les zones d'une carte, neutres comprises.
- **Zones neutres** : elles ne peuvent pas être attaquées et ne se réparent pas. Elles
  gardent leur intégrité : 100 pour une zone neutre d'origine, 0 pour une zone rasée.
- **Réparation** : une zone contrôlée se répare au début de chaque tour de sa faction,
  contre des fonds de guerre (voir Réparation et réapprovisionnement). Chaque zone a
  son propre coût de réparation.
- **Coûts de mouvement et couverture** : ceux de la zone remplacent ceux du terrain.
- **Production** : ajoutée aux fonds de la faction qui contrôle la zone, à chaque début
  de tour.
- **Réapprovisionnement** : les classes d'unité réapprovisionnées sur la zone en début
  de tour.
- **Réparation d'unités** : les classes d'unité réparées sur la zone en début de tour.
- **Recrutement** : la liste des unités recrutables, avec ou sans prix modifié.
- **Débarquement maritime** : une propriété du terrain ou de la zone dit si les
  transports maritimes peuvent y embarquer et débarquer des unités (plage, port,
  quartier général, par exemple). C'est une donnée, pas une liste en dur.
- **Jauge de capture** : voir Capture.


## Réparation et réapprovisionnement

- **Réparation** : elle rend des points d'intégrité à une unité ou à une zone. Sauf
  mention contraire, elle rend 20 points, par tranches de 10.
- **Coût pour une unité** : chaque tranche, même incomplète, coûte 10 % du coût de
  recrutement par défaut de l'unité.
- **Coût pour une zone** : chaque tranche, même incomplète, coûte le coût de réparation
  propre à la zone.
- **Fonds insuffisants** : sans assez de fonds pour deux tranches, une seule est faite ;
  sans assez pour une tranche, rien n'est réparé.
- **Réapprovisionnement** : il remet les munitions d'une unité au maximum. Il est en
  général gratuit.
- **Qui en profite** : au début du tour d'une faction, seules ses unités et ses zones
  sont réparées et réapprovisionnées, et c'est elle qui paie toutes ses réparations.
  Une unité alliée posée sur l'une de ses zones attend le début du tour de sa propre
  faction.
- **Sources, zones** : en début de tour, chaque unité posée sur une zone de sa faction
  ou alliée est réparée et réapprovisionnée, si la zone accepte sa classe : chaque
  zone dit les classes qu'elle répare, et celles qu'elle réapprovisionne. Une zone
  neutre ou ennemie ne fait rien.
- **Zone alliée** : une unité posée sur la zone d'une faction alliée est réparée au
  début du tour de sa propre faction, qui paie.
- **Ordre** : d'abord les unités, dans l'ordre de lecture, puis les zones de la
  faction, dans l'ordre de lecture, tant que les fonds suffisent : une unité ou une
  zone trop chère n'arrête pas les suivantes, peut-être moins chères. Le
  réapprovisionnement vient ensuite.
- **Sources, unités** : en début de tour, chaque unité qui a l'aptitude de
  réapprovisionnement l'applique aux unités compatibles adjacentes (jamais en
  diagonale) et à celles qu'elle transporte (voir « Transport d'unités »). La compatibilité englobe les
  unités de sa faction et alliées, des classes que l'unité réapprovisionne : toutes
  pour le génie, les navires et sous-marins pour le remorqueur.
- **Réparation par un transport** : un transport qui répare son chargement (le
  porte-avions, le remorqueur : `repairs`, `doc/content.md`) répare les unités à son
  bord en début de tour, juste après lui-même, dans l'ordre des ids, comme une zone :
  même montant, même prix, payé par sa faction. Il ne répare pas les unités
  adjacentes.
- **Valeurs** : `config/rules.js` (`repairAmount`, `repairStep`,
  `repairStepCostPercent`) ; le coût de réparation d'une zone et ses classes sont
  dans les données (`doc/content.md`). Vérifications : le domaine `upkeep`
  (`core/checks/upkeep.check.js`).


## Recrutement

- Une zone de recrutement (base militaire, port, aéroport) crée une unité contre des
  fonds de guerre. Il faut que la faction ait les fonds, et qu'aucune unité ne se trouve
  sur la zone.
- L'unité recrutée apparaît sur la zone. Elle ne peut ni se déplacer ni agir ce tour.
- **Passer le tour** : une zone de recrutement de la faction qui joue, libre, peut passer
  son tour, comme une unité. Ce n'est pas une action et rien n'en change sur la partie :
  elle peut toujours recruter, mais ne compte plus parmi ce qui attend un ordre jusqu'à la
  fin du tour (`core/turn.js`/`passZone`). La marque s'efface à chaque fin de tour.


## Matériaux et déploiement

- **Matériaux** : une jauge, comme les munitions. Une unité qui en a (le porte-avions :
  4, `materials`, `doc/content.md`) commence avec sa jauge pleine. Rien ne les rend : une
  fois dépensés, ils le sont pour toute la partie. Pour en avoir plus, il faut une autre
  unité.
- **Déployer** : le recrutement par une unité. Une unité qui en a l'aptitude
  (`deploys` : l'hydravion pour le porte-avions) pose une nouvelle unité sur une case
  adjacente, avant ou après son déplacement. Il en coûte le prix de la nouvelle unité en
  fonds de guerre (le sien : aucune zone n'y met de prix), un matériau, et l'action de
  l'unité qui déploie, qui a fini son tour.
- **La case** : adjacente, là où la nouvelle unité pourrait finir un déplacement,
  comme pour un débarquement (voir « Transport d'unités »).
- **La nouvelle unité** : comme une recrue, indemne, jauges pleines, et elle ne peut ni
  se déplacer ni agir ce tour. Elle débusque les unités furtives à côté d'elle.
- **Un arrêt** : déployer met fin au déplacement de l'unité, qui débusque d'abord les
  unités furtives à côté d'elle. Si la case choisie en cachait une, ce qui n'arrive
  qu'à une unité interrompue, le déploiement n'a pas lieu : rien n'est payé, et l'unité
  a fini son tour.
- **Ce qu'en voit l'ennemi** : comme un débarquement, la nouvelle unité de qui voit sa
  case, et l'unité qui déploie seulement si on la voit.
- **Valeurs** : la réserve et les types déployés sont dans les données de l'unité ; le
  coût d'un déploiement, un matériau, est fixe. Plus tard, les matériaux serviront aussi
  au génie, pour construire.


## Niveaux et expérience

- Une unité commence au niveau 0, avec 0 point d'expérience.
- Chaque unité ennemie qu'elle neutralise, en attaque ou en riposte, lui rapporte 1
  point. Neutraliser un transport chargé ne rapporte pas davantage, et réduire une zone
  à 0 ne rapporte rien.
- Quand son expérience atteint son niveau actuel plus 1, l'unité monte d'un niveau et
  son expérience revient à 0 : 1 neutralisation pour le niveau 1, puis 2 pour le niveau
  2, puis 3 pour le niveau 3.
- Le niveau maximum est 3.
- Au niveau maximum, l'expérience ne s'accumule plus : elle reste à 0.
- Le gain se compte après l'attaque et sa riposte : celle des deux unités qui a
  neutralisé l'autre gagne son point, et monte de niveau sur-le-champ si elle l'atteint.
- **Bonus par niveau**, qui se remplacent sans se cumuler : niveau 1, 5 % d'attaque
  globale ; niveau 2, 10 % d'attaque globale ; niveau 3, 20 % d'attaque globale et 20 %
  de défense globale. Ils s'ajoutent aux bonus de formation de l'unité : tous les bonus
  et malus d'une même catégorie se somment (voir « Combat »).
- **Valeurs** : `config/rules.js` (`levels` : les bonus de chaque niveau, de 0 au
  maximum ; leur nombre fixe le niveau maximum).


## Capture

- **Fonctionnement** : une unité qui a l'aptitude de capture, comme l'infanterie, peut
  utiliser l'action capturer sur une zone neutre ou ennemie.
- **Remplissage** : l'action ajoute à la jauge de capture de la zone l'intégrité
  actuelle de l'unité.
- **Seuil** : la zone est capturée quand la jauge atteint 100 plus l'intégrité actuelle
  de la zone. Le seuil suit l'intégrité de la zone à chaque instant. Une zone intacte,
  neutre ou ennemie, demande donc 200 : deux tours de suite pour une unité indemne. Une
  zone endommagée se capture plus vite : si d'autres unités retirent 100 d'intégrité à
  une zone ennemie dans le tour, l'infanterie la capture en un seul tour, même si la
  zone est devenue neutre entre-temps. Les autres unités préparent, l'infanterie
  conclut.
- **Seuil atteint par une attaque** : une attaque qui fait baisser l'intégrité fait
  baisser le seuil, parfois jusqu'à la jauge ou en dessous. La jauge reste telle
  quelle, et la zone n'est pas prise pour autant : la prochaine action capturer de
  l'unité conclut, quelle que soit son intégrité. La zone devenue neutre entre-temps
  garde aussi sa jauge.
- **Résultat** : la zone passe à la faction de l'unité, sa jauge revient à 0, et elle
  garde l'intégrité qu'elle avait. Elle se répare ensuite au rythme normal.
- **Jauge vidée** : immédiatement si l'unité de capture quitte la case ou est
  neutralisée, et en fin de tour si elle n'a pas utilisé l'action capturer.
- Capturer le quartier général d'une faction entraîne sa défaite immédiate.


## Combat

- **Déroulement** : un combat commence quand une unité utilise l'action attaquer sur
  une unité ou une zone ennemie. L'attaquant utilise sa meilleure arme et inflige des
  dégâts fixes. Ensuite, si la cible a survécu et le peut, elle riposte. Deux unités ne
  peuvent donc jamais se neutraliser mutuellement.
- **Cible sur une case occupée** : si une unité ennemie se trouve sur une zone ennemie,
  c'est forcément l'unité qui est ciblée, sauf mention contraire. Une unité posée sur sa
  propre zone la protège donc. Une zone ennemie occupée par une unité amie ou alliée
  (une infanterie en train de la capturer, par exemple) peut, elle, être attaquée.
- **Conditions de l'attaque** : l'attaquant a au moins une arme utilisable contre la
  cible, et la cible est ennemie, visible et non furtive.
- **Armes** : chaque arme a une portée minimale et maximale, un coût en munitions, des
  dégâts de base pour chaque classe d'unité et chaque classe de zone, et une propriété
  « utilisable après un déplacement » (oui ou non). Des dégâts de 0, ou absents, veulent
  dire que l'arme ne peut pas cibler cette classe.
- **Arme utilisable** : la cible est à portée, l'arme peut cibler sa classe, l'unité a
  assez de munitions et, si elle s'est déplacée ce tour, l'arme est utilisable après un
  déplacement.
- **Tir à distance** : la plupart des armes à distance ne sont pas utilisables après un
  déplacement. Les exceptions sont une simple donnée de l'arme.
- **Exemple d'armement** : l'arme principale d'un hélicoptère de combat a une portée
  minimale de 1 (à ne pas annoncer quand elle vaut 1), une portée maximale de 1, un coût
  de 1 munition, 45 de dégâts contre les tanks et 0 contre les avions. Il peut attaquer
  un tank lourd adjacent, mais pas un chasseur adjacent. Sans arme secondaire adaptée,
  il ne peut plus cibler le tank lourd une fois à court de munitions.
- **Choix de l'arme** : en attaque comme en prévisualisation, l'unité prend, parmi ses
  armes utilisables, celle qui inflige le plus de dégâts, sans regarder le coût en
  munitions. Seulement en cas d'égalité stricte, elle prend celle qui ne consomme pas
  de munitions. La prévisualisation tient donc compte du fait que l'unité s'est
  déplacée ou non.
- **Couverture** : la couverture du terrain ou de la zone de l'unité ciblée réduit les
  dégâts subis, en général de 0 à 50 %. Sauf mention contraire, les unités aériennes
  n'en profitent jamais. Une zone ciblée n'a pas de couverture : seuls ses propres
  bonus de défense s'appliquent.
- **Formule** : dégâts = dégâts de base de l'arme × intégrité de l'attaquant ×
  (1 + attaque) × (1 − défense).
- **Attaque** : la somme des bonus et malus d'attaque de l'attaquant qui s'appliquent
  (globaux et contre la classe de la cible, de formation et de vétérance). Le facteur (1 + attaque) est borné à 0 au
  minimum : un malus ne soigne jamais la cible.
- **Défense** : la couverture de la cible, plus ses bonus et malus de défense qui
  s'appliquent (de formation et de vétérance). Le total est borné entre 0 et 100 %.
- **Arrondi** : aucun arrondi intermédiaire. Le résultat est arrondi une seule fois, à
  la fin, à l'entier le plus proche (0,5 vers le haut).
- **Dégâts nuls** : une défense de 100 % donne 0 dégât. L'attaque reste permise, et
  l'attaquant s'expose à la riposte.
- **Riposte** : si la cible est une unité et qu'elle survit, elle attaque à son tour, à
  condition de voir l'attaquant et d'avoir une arme utilisable contre lui. Une unité
  attaquée à distance par un ennemi qu'elle ne voit pas (furtif ou caché par le
  brouillard) ne riposte donc pas. La propriété « utilisable après un déplacement » est
  ignorée pour la riposte. La riposte consomme des munitions comme une attaque. Une
  zone ne riposte pas.
- **Exemple** : un tank antiaérien indemne se place à côté d'un hélicoptère ennemi de
  niveau 3. Son canon antiaérien a une portée de 1, coûte une munition, est utilisable
  après un déplacement, et inflige 65 aux avions et 75 aux hélicoptères. Il lui reste 2
  munitions : toutes les conditions sont remplies. Dégâts de base 75 ; intégrité 100,
  facteur 1 ; bonus intrinsèque de 10 % contre les hélicoptères, facteur 1,10 ;
  l'hélicoptère n'a pas de couverture, mais son niveau 3 lui donne 20 % de défense,
  facteur 0,80. 75 × 1 × 1,10 × 0,80 = 66 : l'hélicoptère tombe à 34. Il a survécu, il
  lui reste une munition et son arme peut cibler le tank : il riposte, avec le même
  calcul et un facteur d'intégrité de 0,34.
- **Pour plus tard** : le combat doit pouvoir, un jour, faire agir la cible avant
  l'attaquant, ou appliquer des modificateurs de circonstance à l'attaque ou à la
  riposte.


## Transport d'unités

- **Fonctionnement** : certaines unités en transportent d'autres, pour les déplacer
  plus vite ou les protéger. Un transport a deux caractéristiques de plus : le nombre
  maximum d'unités transportées et les locomotions acceptées.
- **Éligibilité** : l'unité a une locomotion acceptée par le transport, et il reste de
  la place.
- **Pas d'imbrication** : seule une unité qui ne transporte rien peut embarquer. Un
  transport vide peut monter dans un autre ; un transport chargé, jamais.
- **Embarquement** : c'est une action de l'unité transportée, avant ou après son
  déplacement. Elle doit être sur une case adjacente au transport, qui doit être de sa
  faction. L'unité quitte sa case et la carte, et son tour est terminé. Le transport
  aussi a fini son tour : il ne peut plus ni se déplacer ni agir. Sans cela, une
  unité pourrait se déplacer, embarquer, être emportée puis débarquée loin en un seul
  tour. Un transport furtif le reste : il n'a pas bougé.
- **Débarquement** : c'est une action du transport, avant ou après son déplacement. Si
  plusieurs unités sont transportées, le joueur choisit laquelle débarquer. Elle est
  placée sur une case adjacente où elle pourrait finir un déplacement : un sol
  praticable pour sa locomotion, libre d'après ce que voit sa faction, et pas une zone
  ennemie, sauf pour une unité qui capture. Le débarquement met fin au tour du
  transport, et l'unité débarquée ne peut ni se déplacer ni agir ce tour. Elle part
  visible, et débusque les unités furtives à côté d'elle comme tout arrêt.
- **Débarquement d'un transport interrompu** : débarquer met fin au déplacement, c'est
  donc un arrêt. Un transport interrompu (voir « Événements pendant un déplacement »)
  débusque d'abord les unités furtives à côté de lui. Si la case choisie en cachait
  une, le débarquement n'a pas lieu : l'unité reste à bord, et le transport a fini son
  tour, comme après une embuscade (« Débusquage : infanterie verte 1 en C - 9.
  Débarquement impossible. »). Ailleurs, une case adjacente au transport n'a jamais
  d'unité furtive : l'arrêt du transport l'aurait débusquée.
- **Décollage** : un transport qui fait décoller (le porte-avions, `launch` dans ses
  données) ne débarque pas ; il fait décoller une unité à son bord, au choix, avant ou
  après son déplacement. C'est d'abord l'arrêt du transport, qui débusque les unités
  furtives à côté de lui. Puis l'unité part de la case du transport, avec tout son
  mouvement, et se déplace comme toute unité (repérages, interruption, embuscade,
  blocage) ; elle ne peut pas rester sur la case du transport. Arrivée, elle agit
  normalement : attaquer, capturer, passer, ou remonter à bord, même dans le
  transport qu'elle vient de quitter. Le transport a fini son tour : une seule unité
  décolle par tour. Le décollage est manqué, et l'unité reste à bord, si l'arrêt du
  transport découvre de quoi lui barrer la route. Qui voit le transport voit l'unité
  en partir.
- **Transports maritimes** : ils n'embarquent et ne débarquent que sur un terrain ou une
  zone qui autorise le débarquement maritime, la case où se trouve le transport.
- **Ce qu'on voit du chargement** : sa faction et ses alliés voient ce qu'un transport
  porte, chaque unité avec son intégrité ; l'ennemi voit le transport, jamais son
  chargement, brouillard ou non. Une unité à bord ne voit rien : seul son transport
  voit.
- **Neutralisation** : si un transport est neutralisé, les unités qu'il transporte le
  sont aussi. Le neutraliser ne rapporte qu'un point d'expérience.
- **Réparation et réapprovisionnement** : quand un transport est réapprovisionné, les
  unités qu'il transporte le sont aussi si elles sont compatibles : une zone qui
  réapprovisionne la classe du transport ET celle de l'unité à bord, ou une unité qui
  réapprovisionne, à côté du transport ou le transport lui-même. Elles ne profitent pas
  de la réparation de leur transport par une zone ; un transport qui répare son
  chargement les répare lui-même (voir « Réparation et réapprovisionnement »).


## Règles réglables

Certaines règles ne se confirmeront qu'en jouant. Elles se changent par une valeur de
`config/`, sans toucher au code des règles, et chacune a sa vérification dans les deux
sens.

- **Zones ennemies infranchissables** pour les unités de surface qui ne capturent pas
  (voir Empilement et traversée). Désactivée, une zone ennemie se traverse comme une
  zone neutre ; l'arrêt dessus reste réservé aux unités qui capturent.


## Extensions prévues, hors du jeu de base

Elles sont listées pour que l'architecture ne les empêche pas plus tard.

- Officiers, avec leurs passifs et leurs capacités.
- Capacités spéciales d'unité : unités qui interdisent le passage à certaines classes,
  etc.
- Sous-marin en plongée : une troisième couche, qui passerait sous les unités de
  surface (aujourd'hui, la plongée n'est qu'une furtivité, voir « Visibilité »).
- Règles additionnelles et météo.
- Intelligence artificielle : elle viendra une fois le jeu jouable et solide. Le moteur
  expose une interface à laquelle une IA peut se brancher, et que l'agent de code peut
  utiliser pour ses tests.
- Équilibrage de l'avantage du premier joueur (par exemple, des fonds de départ réglables
  par faction).


## Hors de ce document

- Les données : terrains, zones, unités et armes, avec leurs valeurs. Leur format et
  leur validation : `doc/content.md`. Un jeu d'entités de test sert en attendant les
  fiches définitives.
- L'interface audio, les menus, les annonces, les sauvegardes et les options : ils
  s'appuient sur le kit (voir les autres documents de `doc/`).
- Le format des cartes et de l'état de partie : `doc/maps.md`.


## À valider en jeu

Rien pour l'instant. Tranchés le 2026-12-10, avant l'IA, qui les appliquera :

- **Blocage** : l'unité garde son action, et peut donc attaquer l'unité qu'elle vient
  de repérer.
- **Embarquement** : une action de l'unité transportée.
- **Zones ennemies infranchissables** : la règle réglable reste active par défaut
  (voir Règles réglables).


## Notes pour le code

Ce que ces règles imposent à l'architecture du core (principes généraux : `CLAUDE.md`).

- **Vue de faction** : le core calcule ce qu'une faction voit et sait (cases visibles,
  unités visibles, cases accessibles). L'interface et l'IA lisent cette vue, jamais
  l'état complet : aucune annonce ni aucune décision ne trahit une unité cachée. Elle
  existe dès la première étape, même sans brouillard, où elle voit tout.
- **Calculs entiers** : intégrité, fonds, dégâts de base, bonus et défense sont des
  entiers (des pourcentages entiers). Les dégâts se calculent en entiers jusqu'à
  l'arrondi final, pour que la règle d'arrondi tienne exactement : en virgule
  flottante, un 12,5 peut sortir 12,4999 et s'arrondir du mauvais côté.
- **Unités transportées** : rangées dans leur transport, sans position propre. Une
  unité n'existe qu'à un seul endroit de l'état.
- **Résultat d'un déplacement** : la transaction rend le chemin parcouru, la raison de
  l'arrêt (arrivée, interruption, embuscade, blocage), les unités repérées et les
  unités débusquées. La vue annonce d'après ce résultat.
- **Furtivité** : « pas d'ennemi adjacent qui s'est arrêté » est un invariant, vérifié
  après chaque transaction, quelle que soit la façon dont l'adjacence est apparue ;
  seule une unité interrompue (marquée dans l'état) peut être à côté d'une unité
  furtive.
- **Règles réglables** : lues dans `config/rules.js`, une valeur par règle. Le calcul
  qui en dépend la reçoit en paramètre, la valeur du jeu par défaut : ses
  vérifications passent les leurs, pour éprouver la règle dans les deux sens
  (`core/movement.js`/`reachableCells`).
- **Fonds** : `core/game.js`/`incomeOf` dit le revenu d'une faction (base plus
  production de ses zones, d'après l'état reçu), que l'interface annonce comme
  estimation ; `collectIncome` le verse, plafond appliqué, au début de chaque tour
  (`core/turn.js`/`endTurn`) et à la création. La base est celle de la partie, dans son
  état (`baseIncome`), choisie à sa configuration : `config/rules.js` n'en donne que la
  valeur par défaut et l'intervalle (`baseIncome`, `baseIncomeRange`). Le plafond est
  une valeur de `config/rules.js` (`maxFunds`), reçue en paramètre comme les règles
  réglables.
- **Recrutement** : `core/recruit.js`/`recruitOptions` dit ce qu'une case permet de
  recruter, et `core/turn.js`/`recruitUnit` le fait. La zone doit être à la faction qui
  joue, pas seulement alliée. L'unité recrutée reçoit le prochain id et le statut
  « tour fini ».
- **Capture** : `core/capture.js`/`captureForecast` dit ce que donnerait l'action, que
  le menu d'actions annonce, et `core/turn.js`/`captureZone` la joue. Un quartier
  général est une donnée du contenu (`headquarters`, avec le type qu'il devient,
  `fallback`), jamais un type en dur. Savoir si l'unité a capturé pendant son tour
  demande une marque (`captured`) : le statut « tour fini » ne distingue pas une
  capture d'une attaque faite depuis la zone. La jauge se vide dès que l'unité qui
  capture n'est plus sur la case (déplacée, neutralisée, retirée par une défaite), dans
  chaque transaction qui peut le provoquer.
- **Sol d'une case** : `core/game.js`/`groundAt` rend la zone de la case s'il y en a
  une, sinon son terrain. Coûts de mouvement et couverture se lisent toujours sur
  lui.
- **Gestes du tour** : `core/turn.js` (`moveUnit`, `passUnit`, `attackUnit`,
  `endTurn`), des transactions qui rendent le nouvel état ou un refus nommé. Une
  partie gagnée (`core/game.js`/`winningTeam`) les refuse toutes.
- **Calcul du combat** : `core/combat.js` (`forecast`, `attackTargets`). La prévision
  est exacte : `attackUnit` joue exactement ce qu'elle a annoncé, et la vue l'annonce
  avant le geste.
- **Défaite** : `core/turn.js`/`settleDefeats` vérifie l'épuisement de toutes les
  factions encore en jeu après chaque geste qui peut le provoquer (déplacement,
  attaque, capture) et au passage d'un tour à l'autre (`passTurn`). Une zone de
  recrutement est une zone qui recrute (`recruits` du contenu) ; une unité alliée posée
  dessus la laisse viable. La prise d'un quartier général élimine sa faction
  (`captureZone`). Dans tous les cas, `defeatFactions` applique ce qu'une défaite
  entraîne (unités retirées, zones neutres, quartier général changé en son type de
  repli). Une partie neuve n'est pas vérifiée : une carte de test peut donner une
  faction sans unité ni zone, qui perd au premier passage de tour. `availableActions` dit
  ce qu'une unité peut faire maintenant, dans l'ordre où le proposer : l'interface en
  fait son menu, l'IA s'en servira ; une action proposée est toujours acceptée par sa
  transaction. Rester sur place n'est pas
  un déplacement : la vue passe directement à l'action, sans appeler `moveUnit`, et
  l'unité compte comme ne s'étant pas déplacée (armes à distance comprises).
- **Cases accessibles et chemin** : `core/movement.js`/`reachableCells`, qui rend pour
  chaque destination son coût et le chemin départagé, d'après la vue de faction
  (`core/visibility.js`/`visibleUnits`).
