# Journal des versions

## 0.1.0 — en cours

Le socle du jeu, posé sur le kit de jeu accessible 0.1.0.

- Le kit entier sert de base : `lib/` y est identique, pour que les échanges avec
  Templeton restent une simple comparaison de dossiers. Les écarts, quand il en faut,
  sont listés dans `README.md`/"Provenance", pour être reportés.
- Noms propres au projet : titre du jeu, clés de stockage des préférences et de la
  sauvegarde, noms des fichiers exportés.
- Grille : l'origine est en haut à gauche, la ligne du haut est la 1, et le curseur du
  plateau de démo démarre dans ce coin. Nouvelle option oui/non, « Lignes comptées
  depuis le bas » (Options > Partie), pour numéroter comme aux échecs.
- Contenu du jeu en données (`data/content/`), validé au chargement : locomotions,
  terrains et unités, avec un jeu d'entités de test (plaine, forêt, route, montagne,
  mer ; infanterie, tank léger, hélicoptère, corvette).
- Cartes en données (`data/maps/`), validées au chargement, et état de partie créé
  depuis une carte (factions, équipes, unités, tour), avec sa validation à la
  relecture. Une carte de test de 12 sur 8.
- Factions nommées par leur couleur, comme tout ce qui leur appartient : « faction
  verte », « infanterie verte », « tank léger vert ». La couleur s'accorde au genre du
  nom en français.
- Cases accessibles et chemin suivi : coûts de terrain, traversée des unités amies,
  alliées et ennemies selon la couche, départage déterministe des chemins à coût égal.
  Calculés d'après la vue de faction, qui voit tout tant qu'il n'y a pas de brouillard.
- Gestes du tour : déplacer une unité, lui faire passer son tour, finir le tour (faction
  suivante, nouveau tour global après la dernière, unités remises prêtes). Chaque
  refus est nommé.
- L'écran de partie remplace le plateau de démonstration : la carte de test, jouée à
  deux sur le même clavier. Le curseur dit l'unité, le terrain et la coordonnée ;
  Entrée sur une de ses unités ouvre ses actions (déplacer, passer le tour) ; le choix de
  la destination dit le coût de chaque case, ou « hors de portée » avec le son de
  refus. Chaque tour s'annonce avec son numéro, la faction et son pilote. « Finir le
  tour » est dans le menu pause, avec confirmation s'il reste des unités qui peuvent
  agir.
- La sauvegarde porte désormais la partie (version 2) ; une sauvegarde du plateau de
  démonstration est refusée.
- « Passer le tour » remplace « Attendre » : avant ou après un déplacement, l'unité est
  mise de côté (elle ne compte plus parmi celles qui peuvent agir), mais Entrée sur
  elle permet de changer d'avis. Sauvegarde en version 3, avec sa migration.
- Raccourcis de la carte : virgule et deux-points désignent l'unité en attente
  précédente ou suivante sans bouger le curseur, point-virgule y amène le curseur
  (« Plus aucune unité en mesure d'agir ce tour. » s'il n'y en a plus), T dit le tour
  et la faction, Retour arrière la case seule, Maj+F finit
  le tour. Passer sur une de ses unités qui ne peut plus agir joue le son de refus.
- Menu de fin de tour : s'il reste des unités en attente, il les liste (chacune y mène
  le curseur), avec « Confirmer la fin de tour » en bas.
- Options > Partie : « Curseur sur la première unité en début de tour » (non par
  défaut ; sinon le curseur reste où il était) et « Menu de fin de tour » (oui par
  défaut).
- Contenu de combat : classes d'unité, armes (portée, coût en munitions, tir après un
  déplacement, dégâts par classe), réserve de munitions, bonus d'attaque et de défense,
  couverture des terrains. Valeurs provisoires, pour essayer le combat.
- Combat : « Attaquer » dans le menu d'actions, quand un ennemi est à portée. Le
  curseur reste sur l'unité ; chaque cible valide dit la prévision exacte (« tank léger
  vert en C - 4, forêt : 45 dégâts, riposte 12 », « (fatal) », « aucune riposte ») ;
  toute autre case, vide ou non, dit « hors de portée » ou « cible invalide », avec le
  son de refus. Tab liste les cibles valides, et Entrée y attaque. Option « Curseur sur
  la première cible en attaque » (Options > Partie, non par défaut). Après l'attaque,
  le curseur revient sur l'unité, le compte rendu dit l'intégrité de chaque unité avant
  et après, et les unités hors de combat sont retirées. Calcul en entiers, meilleure arme choisie seule,
  riposte si la cible survit.
- Annonce des cases sur un seul modèle, partout : ce qui occupe la case, « en » et la
  coordonnée, le terrain, puis où en est l'unité (« forêt en C - 4 », « infanterie
  rouge en A - 1, plaine, tour fini »).
- Intégrité : dite entre parenthèses après le nom de l'unité, sans pause au lecteur
  d'écran (« tank léger vert (70 %) en C - 4, forêt »). Celle d'une
  unité ou d'une zone indemne se tait, sauf si l'option « Taire l'intégrité des unités et
  des zones indemnes »
  (Options > Partie, oui par défaut) est désactivée.
- Zones : ville, base, port, aéroport, quartier général (valeurs provisoires). Elles
  remplacent le terrain de leur case pour les coûts de mouvement et la couverture. Une
  zone ennemie bloque la traversée des unités de surface (règle réglable,
  `config/rules.js`) ; l'infanterie, qui capture, la traverse et s'y arrête ; les
  unités aériennes la survolent sans s'y arrêter. Chaque case dit sa zone à la place
  du terrain : « ville rouge (60 %) en C - 4 », avec la jauge d'une capture en cours.
  La carte de test reçoit dix zones. Sauvegarde en version 5, avec sa migration.
- Fonds de guerre : au début de son tour, une faction touche 100, plus la production
  de ses zones (valeurs provisoires), plafonnés à 3000. La touche R les dit, avec
  l'estimation du prochain revenu : « Fonds de guerre 1200 sur 3000 : +250 en début
  de tour. » Sauvegarde en version 6, avec sa migration.
- Capture : l'infanterie capture une zone neutre ou ennemie depuis le menu d'actions
  (« Capturer : 100 sur 200 », « Capturer : prise »). La jauge se vide si l'unité part,
  tombe, ou passe son tour sans capturer. Une zone prise passe à la faction de l'unité
  (« Ville verte en J - 6 appartient désormais à la faction rouge ! ») ; le quartier
  général pris devient une ville du preneur et élimine sa faction. Une faction vaincue
  perd ses unités, et ses zones deviennent neutres (son quartier général, une ville).
  Sauvegarde en version 7, avec sa migration.
- Recrutement : Entrée sur sa base, son port ou son aéroport libre ouvre le menu de
  recrutement, titré des fonds (« Recruter, fonds de guerre 300 »), chaque type avec
  son coût (prix provisoires : infanterie 150, tank léger 600, hélicoptère 800,
  corvette 1000). Une zone occupée, par une unité ennemie, alliée ou sienne, ne recrute
  pas. L'unité recrutée attend le tour suivant.
- Maj+S sauvegarde la partie depuis la carte.
- Numéro des unités, par faction et par type, toujours dit après la couleur :
  « tank léger vert 3 ». Une recrue prend le plus petit numéro libre. Sauvegarde en
  version 8, avec sa migration.
- Défaite par épuisement : une faction sans unité perd si elle ne contrôle plus aucune
  zone de recrutement libre d'ennemi, vérifié après chaque déplacement, attaque ou
  capture, et à chaque passage de tour. Une faction sans unité qui garde une base libre
  reste en jeu, et peut recruter.
- Historique : H ouvre le menu de ce qui s'est passé depuis son dernier tour
  (déplacements, attaques et ripostes, captures, zones prises, recrutements,
  éliminations), avec des en-têtes de tour que Tab et Maj+Tab parcourent ; Entrée sur
  un évènement y amène le curseur. Option « Historique en début de tour », activée par
  défaut. Sauvegarde en version 9, avec sa migration.
- Ctrl+flèche fait sauter le curseur de cinq cases, arrêté au bord, en explorant comme
  en visant. Entrée sur une case sans rien à faire ne joue plus que le son de refus,
  sans annonce. Après un déplacement, plus de menu d'actions : l'arrivée, puis la case ;
  Entrée sur l'unité ouvre ce qui lui reste.
- Armes nommées, dans leur propre table (`data/content/weapons.json`) et citées par les
  unités. Leur coût en munitions vient de l'emplacement : 1 pour l'arme principale, 0
  pour la secondaire. Champ de vision des unités et des zones dans les données.
- Touches d'information sur la case du curseur, en explorant comme en visant : F
  (faction et relation), V (intégrité et classe), A (munitions), S (vision), D
  (mouvement restant, locomotion, statut), W (armes et portées), avec Retour arrière, T
  et R, dans une section d'aide à part.
- Maj+W ouvre le détail des armes de l'unité : portée, tir après déplacement, dégâts
  contre chaque classe et classes hors d'atteinte, une arme par en-tête, que Tab et
  Maj+Tab parcourent comme dans l'historique.
- Réparations et réapprovisionnement en début de tour : les unités d'une faction posées
  sur ses zones ou celles d'un allié qui acceptent leur classe regagnent 20 % (par
  tranches de 10, payées par elle), puis ses zones abîmées se réparent ; munitions
  pleines sur ces zones ou à côté d'une unité qui réapprovisionne. L'annonce du tour le
  résume (« 1 réparation, coût 120. 2 réapprovisionnements. »), l'historique le
  détaille. Nouvelle unité de test : le génie, véhicule sans arme qui réapprovisionne
  ses voisines.
- Niveaux et expérience : chaque unité ennemie neutralisée, en attaque ou en riposte,
  rapporte un point ; il en faut le niveau plus 1 pour monter, jusqu'au niveau 3. Les
  bonus de niveau s'ajoutent aux bonus intrinsèques (valeurs dans `config/rules.js`).
  Le compte rendu de l'attaque annonce la montée (« Tank léger rouge 1 passe au niveau
  1 ! »), l'historique la garde, et L dit le niveau et l'expérience de l'unité.
  Sauvegarde en version 10, avec sa migration.
- Bonus : une seule liste de sources par unité (formation, vétérance, couverture),
  additionnée par le combat et dite au joueur. B donne le total de chaque catégorie
  (« Offensif : global +10 %, tank +20 %. Défensif : global +5 %. »), Maj+B ouvre leur
  détail, source par source. Une unité et une zone sur la case : un menu de choix
  d'abord. Un malus prend le vrai signe moins.
- Vision et brouillard de guerre, au choix de la carte (`fog`) : chaque faction voit ce
  qui est à portée de ses unités, de ses zones et de celles de ses alliés, en pas, sans
  ligne de vue. Une case dans le brouillard se dit suivie de « brouillard », avec le
  son de refus en explorant ; on n'y voit pas les unités, et une zone s'y dit par la
  dernière faction qu'on lui a vue. Chaque faction retrouve son propre curseur.
  Sauvegarde en version 11, avec sa migration.
- Un journal par faction : l'historique (H) raconte ce que la faction qui joue a vu,
  au moment des faits. Sous le brouillard, un déplacement ennemi se dit de la première
  à la dernière case vue (« … quitte A - 3 et disparaît dans le brouillard. »), un
  tireur non vu par son seul type (« Tank léger invisible attaque … »), une cible non
  vue sans case ni dégâts ; captures, prises, recrutements et montées de niveau
  seulement sur une case vue ; réparations seulement les siennes et celles des alliés.
  Sauvegarde en version 12, avec sa migration.
- Écran de passage sous le brouillard entre joueurs au clavier : chaque tour commence
  par « Au tour de la faction verte », et rien ne se dit de ce qu'elle voit avant
  qu'Entrée sur « Commencer le tour » le referme. Aussi à l'entrée en partie.
- Furtivité : une unité de surface qui finit son déplacement en forêt (`conceals`),
  hors de vue de l'ennemi, sans unité ennemie à côté ni zone ennemie sur sa case ou à
  côté, devient furtive ; de même, à la fin du tour de sa faction, toute unité qui
  remplit ces conditions, qu'elle ait bougé ou non. L'ennemi ne la voit plus, même sur une case qu'il voit : il ne
  peut ni la viser ni lui riposter, et ce qu'elle fait sans bouger se raconte comme
  d'une unité invisible. Elle cesse de l'être en se déplaçant, ou quand une unité
  ennemie s'arrête à côté : « Débusquage : infanterie verte 1 en D - 3. » Sa case
  le dit (« …, forêt, furtivité »). Sauvegarde en version 13, avec sa migration.
- Lexique du brouillard dans les règles : arrêt, repérage, interruption, débusquage,
  embuscade, blocage, dernière case libre.
- Déplacement case par case sous le brouillard : repérer une unité ennemie interrompt
  l'unité (« Repérage : tank léger vert 2 en C - 9. Interruption en C - 8. »), qui
  garde ses points restants et son action, et peut être interrompue plusieurs fois.
  Une zone apprise ennemie qui barre le chemin l'interrompt aussi : les cases
  accessibles suivent ce que la faction sait des zones. Une interruption sur une case
  occupée recule jusqu'à la dernière case libre, payée jusque-là. Une unité
  interrompue ne débusque pas ; restée sur place, elle débusque au début du prochain
  tour de sa faction. Une unité furtive qui attaque au contact est débusquée.
  Sauvegarde en version 14, avec sa migration.
- Embuscade et blocage : vouloir traverser ou s'arrêter sur une case où se cache une
  unité ennemie de sa couche arrête l'unité sur la dernière case libre, et lui fait
  finir son tour (« Embuscade : infanterie verte 1 en C - 9. Arrêt en C - 8. ») ;
  vouloir s'arrêter sur une unité cachée de l'autre couche l'arrête de même, mais lui
  laisse son action (« Blocage : … »). L'unité heurtée est repérée et débusquée ; le
  survol d'une unité cachée ne révèle rien. Chacun a son entrée d'historique, et son
  son emprunté en attendant le sien.
- La carte de test se joue sous le brouillard.
- Transport, première étape : le contenu dit quelles unités en transportent d'autres
  (`transport` : places, locomotions acceptées, transport naval) et quels sols
  permettent le débarquement maritime (`landing`). Une unité à bord est rangée dans son
  transport, sans case ; elle compte pour les ids et les numéros, disparaît avec son
  transport neutralisé, et se réapprovisionne avec lui. Une carte peut déclarer un
  chargement. Contenu de test : le génie transporte une infanterie, un nouveau chaland
  en porte deux, une plage. La carte de test a deux plages, un génie et un chaland
  chargé d'une infanterie par faction. Sauvegarde en version 15, avec sa migration.
- Transport, deuxième étape (le core) : embarquer, action de l'unité, dans un transport
  adjacent de sa faction qui l'accepte et a de la place ; le transport a alors fini
  son tour. Débarquer, action du transport, sur une case adjacente où l'unité pourrait
  finir un déplacement ; l'unité débarquée et le transport ont fini leur tour. Un
  transport naval ne le fait que sur un sol de débarquement maritime. Débarquer est un
  arrêt : un transport interrompu débusque d'abord ses voisines furtives, et si la case
  choisie en cachait une, l'unité reste à bord. Chaque geste a son entrée de journal :
  l'ennemi voit une unité embarquer ou apparaître sur une case qu'il voit, jamais ce
  que porte un transport.
- Transport, troisième étape (l'écran de partie) : « Embarquer » et « Débarquer » dans le
  menu d'actions. Embarquer monte dans le seul transport possible, ou dans celui choisi
  dans une liste. Débarquer choisit l'unité à bord s'il y en a plusieurs, puis vise sa
  case, Tab listant les cases de débarquement. La case d'un transport de son camp dit
  ce qu'il porte, avec l'intégrité ; l'historique raconte embarquements et
  débarquements, à moitié pour l'ennemi.
- Transport, retouches après essai : « Embarquer » ouvre toujours la liste des
  transports, même pour un seul ; après un débarquement, le curseur va sur l'unité
  débarquée ; les entrées d'historique d'embarquement et de débarquement disent le sol
  après leur dernière coordonnée (« …, plage. »). Sauvegarde en version 16, avec sa
  migration.
- Historique : chaque coordonnée est suivie du sol de sa case, zone telle qu'elle était
  ou terrain (« Infanterie rouge 1 en B - 1, forêt, attaque tank léger vert 2 en C - 1,
  plaine : … »), dans toutes les entrées qui ne nomment pas déjà leur zone. Chaque
  entrée garde le sol des cases qu'elle cite (`grounds`). Sauvegarde en version 17,
  avec sa migration.
- Option « Terrain après chaque coordonnée dans l'historique » (Options > Partie,
  activée par défaut) : désactivée, le sol ne suit que la case où une unité arrive.
- Refacto, sans changement de comportement : les textes de l'écran de partie sortent
  dans trois modules (`view/game-texts.js`, `view/info-texts.js`,
  `view/history-text.js`) ; une table de touches `cursor` partagée par tous les modes,
  avec sa section d'aide ; une entrée par mode de visée (`AIMS`) ; les refus communs
  des gestes d'une unité dans le core (`actingUnit`) ; les migrations de l'état dans
  `core/migrations.js`.
- Classes de zone : structure légère (ville) et structure fortifiée (base, port,
  aéroport, quartier général), dans la même table que les classes d'unité. Chaque arme
  dit ses dégâts contre elles (valeurs provisoires, rien pour les armes légères), et le
  menu des armes (Maj+W) les liste. Une zone a ses fortifications, des bonus de
  défense (+20 % pour le quartier général), que disent B et Maj+B ; V dit sa classe.
- Une zone peut faire son propre prix au recrutement (`prices`).
- Attaquer une zone ennemie qu'on voit : elle s'ajoute aux cibles de la visée
  d'attaque et à la liste Tab, avec sa prévision (« 25 dégâts (devient neutre) »). Pas
  de riposte, pas d'expérience ; une zone laissée à 0 devient neutre, sauf le quartier
  général, qui reste à sa faction et se capture alors en un tour. Une unité ennemie
  visible sur la zone la protège, une unité furtive cachée non. La jauge d'une capture
  en cours est gardée, même au-delà du seuil abaissé : la prochaine capture conclut.
  L'historique raconte l'attaque ; son propriétaire la sait toujours.
- Le scanner : repérer au clavier ce que sa faction connaît de la carte, dans tous les
  modes de la carte. Catégories (Ctrl+Maj+Page précédente / suivante), sous-catégories
  (Maj), éléments, un type d'une faction (Page précédente / suivante seules), et leurs
  exemplaires (Alt), rangés depuis le curseur. Fin dit la distance en cases et la
  direction, Maj+Fin la distance à vol d'oiseau et la direction, Origine y amène le curseur, Maj+Origine l'y ramène.
  Chaque locomotion a sa famille (terrestre, aérienne, navale). Le relevé vient du core
  (`core/survey.js`), que l'IA lira aussi.
- Tab et Maj+Tab : le curseur sur l'unité en attente suivante ou précédente, qui
  devient la désignée.
- Les fiches : Espace informe, Entrée agit. Espace ouvre la fiche de la case, une
  information par ligne, celle du sol tout de suite sur une case sans unité, sinon après
  un choix entre l'unité, ce qu'elle transporte et le sol. Dans le menu de recrutement,
  la fiche du type sélectionné, et l'aide (F1) de ce menu ne propose plus Espace pour
  valider. Premier écart de `lib/` avec le kit : un menu peut avoir ses touches propres.
- Le radar : ce qui entoure le curseur, dans un rayon en cases (5 au départ, de 1 à 10,
  Z et Maj+Z), parmi des cibles choisies une à la fois (Q : unités ennemies, les siennes
  et alliées, zones ennemies, les siennes et alliées, zones neutres). E le dit, Maj+E
  en fait un menu où Entrée amène le curseur et Espace ouvre la fiche.
- La vision tactique : la carte des menaces du core (`core/threats.js`), pour tous les
  camps, d'après ce que sait la faction. C change de mode (désactivées, ennemies,
  ciblées, alliées), qui ajoute la menace à l'annonce des cases (« 3 menaces »,
  « menace 68 % » contre l'unité qui vise ou celle désignée, « 2 alliés à portée »,
  « 80 % possible » sur un ennemi). X dit les menaces de la case, Maj+X en fait un menu.
  Maj+C cherche la case sûre la plus proche (et couverte par les siens en mode allié) :
  dite sur la carte, le curseur y saute en choisissant une case.
- L'analyse de la carte, commune au joueur et à l'IA (`doc/map-analysis.md`) : les outils
  de grille (`core/grid.js`) et les régions d'accès par locomotion (`core/regions.js`),
  lisibles au terminal par `node tools/analyze-map.js`.
- Une carte d'analyse (`data/maps/regions.json`) : une île, une vallée fermée aux
  chenilles, trois mers séparées et une langue de terre.
- G dit les régions d'accès de la case du curseur : la taille et les zones de la région de
  chaque locomotion, de la plus petite à la plus grande.
- Les îles : une région avec des zones, mais aucune zone de la faction qui recrute sa
  locomotion ; G le dit (« 4 cases, 2 zones, île »).
- Les itinéraires (`core/routes.js`) : en combien de tours une unité rejoint une case, ou ce
  qui l'en empêche (sol, autre région, case occupée, zone ennemie, ennemis connus). I le
  dit par la géographie seule, Maj+I avec ce que sait la faction, pour l'unité qui vise
  ou l'unité désignée.
- Entrée sur une unité adverse ou alliée la désigne, pour son itinéraire (I, Maj+I, d'après
  ce que sait la faction qui joue) et point-virgule.
- Une case inaccessible : l'itinéraire dit aussi la case la plus proche où finir, en combien
  de tours, et combien d'autres sont à égale distance.
- Les régions de terrain (`core/regions.js`/`terrainRegions`) : le paysage, les cases voisines
  du même terrain, coins compris. Maj+G dit celle de la case, sa taille, son étendue et sa
  forme ; `tools/analyze-map.js` les liste.
- Les groupes d'unités (`core/groups.js`) : les unités d'une faction à 2 cases au plus les
  unes des autres, de proche en proche, d'après ce que voit la faction. U dit le groupe de
  l'unité de la case, Maj+U les liste dans un menu pour y amener le curseur. Les noms
  d'unités ont leur pluriel.
- Les passages (`core/passages.js`) : les goulots d'une ou deux cases de large qui coupent une
  région d'accès en deux côtés d'au moins 6 cases, entrées comprises. G les dit sur la case.
- Scanner : une catégorie géographie, en dernier, avec le paysage (sans le terrain de fond),
  les passages et les îles ; chacun se situe et se rejoint par sa case la plus proche.
- Option « Confirmer les choix en visant » (Options > Partie, désactivée par défaut) : une
  destination, une cible ou une case de débarquement demande d'abord confirmation.
- Mode classique : « Nouvelle partie » devient « Mode classique », la liste des cartes
  (`data/maps/classic/`), puis la configuration de la partie : pour chaque faction sa
  couleur, son statut (joueur ou ordinateur, qui passe son tour en attendant l'IA) et
  son équipe ; le brouillard. Palette de dix couleurs, noms d'équipe (or, argent,
  bronze, fer). Les cartes numérotent leurs factions et ne proposent que des valeurs
  par défaut. Les entrées à valeur des menus se disent « libellé : valeur. Explication. »
- Terrains et zones définitifs : 17 terrains (falaise, rivière, marécage, lande, terre
  brûlée, ruines, houle, récif, brume, ponts...) et neuf zones (tour de communication,
  radar, aéroport et port temporaires en plus), avec leur description ; locomotions
  avion, sous-marin et amphibie.
- Tour de communication : +5 % en attaque et en défense à toutes les unités de sa
  faction, une nouvelle source de bonus, « zones contrôlées » (B, Maj+B).
- Armes définitives : les 26 armes des unités, de la mitrailleuse au canon démesuré,
  avec leurs dégâts contre les zones.
- Unités définitives : 29 unités, de l'infanterie au porte-avions, avec leur
  description, recrutées par la base, l'aéroport et le port. Une unité réapprovisionne
  désormais certaines classes seulement (le remorqueur, les navires).
- Les fiches (Espace) commencent par la description de l'unité, de la zone ou du
  terrain.
- Décollage : le porte-avions fait décoller un de ses avions ou hélicoptères, qui part
  de sa case avec tout son mouvement et agit ensuite ; le porte-avions a fini son
  tour.
- Plongée : le sous-marin se rend furtif de lui-même, brouillard ou non, sauf à côté
  d'une unité ou d'une zone ennemie, en finissant son déplacement et à la fin du tour.
- Fusées éclairantes : l'éclaireur (trois munitions) tire une fusée à 6 cases au plus,
  qui éclaire 2 cases autour jusqu'à son tour suivant, débusque les unités furtives et
  les empêche de s'y cacher. Sauvegarde en version 18, avec sa migration.
- Le porte-avions et le remorqueur réparent les unités à leur bord en début de tour,
  comme une zone.
- Matériaux et déploiement : une réserve de matériaux par unité, pleine à la création,
  jamais regagnée. Le porte-avions en a 4, et déploie un hydravion sur une case
  adjacente pour son prix, un matériau et son action. Sauvegarde en version 19, avec sa
  migration.
- Chaque unité déclare les unités qui la menacent, sérieusement ou critiquement, écrites
  à la main (`threats`) ; ses fiches les disent, et l'IA s'en servira pour peser les
  forces.
- Quatre cartes classiques, symétriques : plaine rase (presque vide, pour les premiers
  pas de l'IA), deux cols (une crête et deux ponts à tenir), archipel (rien sans
  transport) et carrefour (quatre factions).
- Premiers pas de l'IA, sans aucun geste encore : elle perçoit ce que sait sa faction
  (sa base, celle de l'ennemi, les forces vues), estime en tours où chaque unité arrive
  et peut frapper, dit ce que craint chacune de ses unités d'après les listes de
  menaces, et note ses objectifs (capturer, défendre, détruire). Son journal se lit au
  terminal (`node tools/ai-journal.js`) et en jeu : un mode debug (Ctrl+D) ouvre la
  touche J, le journal de chaque faction.
- L'IA joue : elle affecte ses unités aux objectifs (capturer, garder, soutenir, de la
  meilleure paire unité-objectif à la moindre), les déplace vers leurs buts et capture.
  Son journal dit ses affectations et ses gestes ; `node tools/ai-journal.js --turns 20`
  lui fait jouer une partie entière contre elle-même.
- L'IA attaque : pour chaque unité, la meilleure cible depuis la meilleure case, d'après
  la prévision du core, valeur des dégâts en part du coût de la cible moins la riposte ;
  elle écarte les coups trop faibles ou trop chers, préfère la case la moins exposée,
  capture plutôt quand elle le peut, et une garde ne frappe que depuis sa zone ou l'un
  des ennemis qui la menacent.
- L'IA se souvient : chaque faction a un carnet dans l'état (`notes`), écrit par un
  geste du core et dont l'IA seule connaît le format. Elle y retient les ennemis vus,
  qui comptent encore hors de vue sans jamais être visés, et ses affectations, qu'elle
  maintient d'un tour à l'autre. Sauvegarde en version 21, avec sa migration.
- L'IA accourt quand on lui prend une zone : une alerte de haute priorité, réduite par
  la distance à sa base, appelle des unités qui frappent le capteur, et le frapper vaut
  plus. Elle se met à l'abri en se déplaçant (hors du feu ennemi si elle le peut, au
  couvert, cachée dans le brouillard) et va se faire réparer sur une zone libre qui ne
  recrute pas. La tour de communication et le radar valent plus à ses yeux.
- L'IA recrute, en fin de tour : chaque type a un besoin, entre une doctrine (la part
  de l'armée visée par groupe du tableau général) et la riposte aux ennemis connus
  (leurs listes de menaces), plus le manque de capteurs ; elle épargne pour une unité
  qu'elle pourra payer dans deux tours plutôt que d'acheter faute de mieux. Ses unités
  ne bloquent plus ses zones qui recrutent.
- L'IA forme des formations : autour de la tête de chaque objectif servi, des escortes
  admises par le modèle de sa sorte la rejoignent tant qu'elle n'a pas la force voulue
  face à l'opposition, et une formation incomplète passe avant un objectif moins bien
  noté. Le journal les dit.
- Les formations de l'IA se rallient avant d'attaquer : trop faible, une formation de
  capture ou de destruction attend ses escortes autour de sa tête, quelques tours au
  plus ; prête, elle marche au pas de son membre le plus lent, que les autres ne
  distancent pas. Le carnet de l'IA passe en version 2.
- L'IA recrute pour combler ses formations d'alerte, de capture et de destruction : les
  types que leur modèle admet en escorte, d'autant plus que la zone est près de leur
  tête, sans dépasser la part de la doctrine. Le journal dit la formation que comble
  chaque recrue.
- Outil `node tools/ai-duel.js` : une IA contre une autre qui ne diffère que par des
  réglages, chaque partie jouée deux fois camps échangés, pour juger un réglage de l'IA
  (`doc/tools.md`). `--incomes` rejoue chaque partie à plusieurs revenus de base.
- Le tableau général de l'IA a un groupe de base (tanks et antichar), préféré par tous
  ses modèles de formation, la garde comprise, et recruté en toute circonstance par un
  besoin imposé ; le recrutement comble aussi ses gardes.
- Un type d'unité peut être de plusieurs groupes du tableau général de l'IA : il compte
  pour chacun à parts égales dans la doctrine, et une formation l'admet par le mieux
  placé. L'antichar est de la base et du tir indirect.
- L'IA concentre son feu : un coup sur une cible que ses autres unités encore libres
  pourront achever ce tour-ci vaut plus, et le journal le dit (« pour l'achever à
  plusieurs »).
- Les formations de destruction de l'IA entrent ensemble à portée de leur cible : tant
  qu'un membre est encore loin, ceux qui arrivent attendent au bord de sa portée.
- L'alerte rouge de l'IA : quand un capteur ennemi peut prendre son QG d'ici deux tours,
  toutes ses unités proches accourent, l'une se pose sur le QG pour le bloquer, les
  autres frappent la menace.
- L'IA prend une posture à chaque tour, d'après la situation : expansion au début,
  agressive quand elle mène, défensive quand elle est derrière, acculée quand l'ennemi
  est trois fois plus fort. Chacune change ses priorités, ses formations et son
  recrutement ; le journal la dit.
- L'IA tient ses zones en garnison, même sans ennemi en vue : le QG et la base
  militaire d'abord, puis le port et l'aéroport, les villes, les tours de
  communication et les radars, les zones temporaires en dernier ; près de sa base
  avant le front, avec une part limitée de son armée, et de préférence des unités
  faites pour tenir sans bouger (antichar, artillerie, lance-roquettes, patrouilleur).
- Dans le brouillard, le chasseur, l'éclaireur et le sous-marin de l'IA gardent en
  patrouille : ils tournent autour de leur zone, là d'où ils voient ce que rien
  d'autre ne voit, le côté ennemi d'abord.
- L'IA recrute pour ses garnisons vides : une garde fixe quand son armée a la place, une
  patrouille dans le brouillard, l'éclaireur d'abord parce qu'il est abordable. Le
  croiseur, l'hydravion et le porte-avions patrouillent aussi.
- Dans le brouillard, l'IA éclaire d'abord et frappe ensuite : ses patrouilles sans
  attaque en vue vont à leur poste avant les tirs, et ce qu'elles révèlent devient une
  cible pour toute l'armée.
- L'alerte de l'IA mesure son pré carré en profondeur, entre sa base et celle de
  l'ennemi, plutôt qu'en cases : la même urgence sur une petite carte et sur une grande.
- L'IA découpe la carte en secteurs autour des bases (QG et zones qui recrutent, une
  île sans base à part) et prend une posture par secteur, d'après les forces qui
  peuvent y venir. Chaque objectif se note, se forme et se joue sous la posture de son
  secteur : se défendre chez soi pendant qu'on attaque l'aéroport d'en face.
- L'IA a un tempérament, son style tenu toute la partie, sur quatre axes : prudente ou
  téméraire, conquérante ou chasseuse, gardienne ou aventurière, méthodique ou
  impétueuse.
- Configuration de partie : chaque faction a un tempérament, le style de l'ordinateur
  qui la joue, aléatoire par défaut (tiré au lancement, sans le dire) ou l'un des
  profils : équilibré, conquérant, prédateur, stratège, bastion. Chaque valeur dit ce
  qu'elle fait. Sauvegarde en version 22, avec sa migration.
- Configuration de partie : le statut « ordinateur » ne dit plus qu'il passe son tour,
  l'IA le joue.
- Menu d'actions : « Capturer » passe en tête, et chaque action se dit avec ce qu'elle
  fait. Recrutement et déploiement : chaque unité se dit avec sa description, et une
  unité trop chère fait entendre le son de refus dès qu'on y arrive.
- Radar (E) et menaces (X) : chaque résultat dit sa case ; X tait les armes, que le
  menu de Maj+X garde.
- Une unité qui n'a plus que « Passer le tour » à faire sort d'elle-même du cycle des
  unités et du menu de fin de tour, et sa case dit « rien à faire » ; elle y revient
  dès qu'une action s'offre à elle.
- Nouvelle carte classique, pic royal, à quatre factions, importée de l'ancien portage
  par un nouvel outil, `tools/import-awcm.js`, qui convertit ses cartes à notre format.
- Le recrutement de l'IA : la doctrine se ramène aux groupes que la faction peut
  recruter, et plus à ceux de la zone ; une zone ne recrute plus un type dont l'armée
  n'a pas besoin. L'aéroport n'achète plus un avion à chaque fonds disponible. La
  riposte se rapporte au prix, et l'IA n'épargne plus que pour un premier choix qui
  domine : l'hélicoptère d'attaque revient, chasseurs et bombardiers se font rares.
- L'IA se réapprovisionne : à court de munitions (20 % ou moins), une unité s'arrête
  sur une source à sa portée en passant ; à sec et sans arme secondaire, elle quitte
  son rôle pour la source libre la plus proche, une par unité, même loin. Elle recrute
  le génie quand son armée manque de munitions loin d'une source : il va au-devant de
  l'unité la plus à court, joue en dernier pour finir à côté d'elle, et reste à l'abri.
- La vue d'ensemble s'ouvre aussi avant la partie, en premier dans la configuration
  d'une carte, sans « vous », les distances depuis le QG de la première faction.
- La vue d'ensemble dit le paysage : la part des terrains les plus répandus, puis les
  grandes masses, chaîne de montagnes, rivière, lac, réseau de routes, chacune située
  parmi les neuf régions et dite quand elle traverse la carte.
- La vue d'ensemble dit les zones neutres : leurs types, puis la course à pied depuis
  chaque QG, combien sont plus près du sien, de chaque QG adverse, à égalité (chacune
  avec sa case) ou hors d'atteinte. L'analyse de la carte se calcule dès l'entrée en
  partie, et non plus à la première ouverture du menu.
- La vue d'ensemble dit la distance de son QG à chaque autre secteur : en cases dans son
  en-tête, puis en tours pour l'infanterie, le tank léger et le chasseur, avec les
  passages que chacun emprunte, ou le transport qu'il lui faut. L'itinéraire rend son
  chemin.
- Vue d'ensemble de la carte (M), un menu à en-têtes : la taille et les factions, la
  symétrie, ce qui se recrute (« aucun port » compris), puis chaque secteur, situé
  parmi neuf régions (nord-ouest… centre… sud-est), avec ses QG et zones qui recrutent.
  Les secteurs passent de l'IA au core, communs aux deux. `tools/map-overview.js` la dit
  au terminal pour chaque carte.
- Les zones de recrutement qui peuvent recruter entrent dans le cycle des unités (Tab,
  virgule, deux-points) et le menu de fin de tour, mêlées aux unités dans l'ordre de
  lecture. Le menu de recrutement finit par « Passer le tour », qui les en sort jusqu'à
  la fin du tour. Sauvegarde en version 23, avec sa migration.
- Scanner : chaque faction garde sa sélection d'un tour à l'autre, et ce qui disparaît
  laisse la place au plus proche : le même élément, sinon la même sous-catégorie, sinon
  la même catégorie.
- L'IA a son répertoire, `ai/`, à retravailler librement : le reste du jeu n'en
  importe que `ai/index.js`, et le core ne le connaît pas (`doc/ai.md`).
- Tranchés avant l'IA : après un blocage, l'unité garde son action ; l'embarquement
  est une action de l'unité transportée ; les zones ennemies restent infranchissables.
- La corvette devient l'escorte anti-sous-marine bon marché : +30 % de défense contre
  les sous-marins, vision 3, deux munitions.
- Le revenu de base se règle à la configuration de la partie, de 0 à 500 par pas de 50,
  et la partie le garde dans son état. Sauvegarde en version 20, avec sa migration.
- L'infanterie voit 2 cases plus loin depuis une montagne, par un bonus de vision par
  classe que tout terrain ou zone peut donner ; la fiche du terrain et l'information de
  vision le disent.
- Victoire par élimination : une faction sans unité est éliminée, et sautée dans
  l'ordre de jeu ; quand une seule équipe reste, un menu annonce la victoire et ramène
  au menu principal. Sauvegarde en version 4 (intégrité, munitions, défaite), avec sa
  migration.
