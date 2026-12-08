# Journal des versions

## 0.1.0 — en cours

Le socle du jeu, posé sur le kit de jeu accessible 0.1.0.

- Le kit entier sert de base : `lib/` y est identique, pour que les échanges avec
  Templeton restent une simple comparaison de dossiers.
- Noms propres au projet : titre du jeu, clés de stockage des préférences et de la
  sauvegarde, noms des fichiers exportés.
- Grille : l'origine est en haut à gauche, la ligne du haut est la 1, et le curseur du
  plateau de démo démarre dans ce coin. Nouvelle option oui/non, « Lignes comptées
  depuis le bas » (Options > Navigation), pour numéroter comme aux échecs.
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
- Raccourcis de la carte : virgule et deux-points vont à l'unité en attente précédente
  ou suivante, T dit le tour et la faction, Retour arrière la case seule, Maj+F finit
  le tour. Passer sur une de ses unités qui ne peut plus agir joue le son de refus.
- Menu de fin de tour : s'il reste des unités en attente, il les liste (chacune y mène
  le curseur), avec « Confirmer la fin de tour » en bas.
- Options > Partie : « Curseur sur la première unité en début de tour » (non par
  défaut ; sinon le curseur reste où il était) et « Menu de fin de tour » (oui par
  défaut).
