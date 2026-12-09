# L'analyse de la carte

Ce que le core reconnaît de la carte au-delà d'une case : sa géographie, et plus tard
ses groupes d'unités et ses passages. Ce qu'un joueur voyant saisit d'un coup d'œil,
et ce que l'IA doit savoir pour décider : les deux posent les mêmes questions, le core
y répond une fois pour les deux. La carte des menaces, de la même famille, est décrite
avec la vision tactique (`doc/interface.md`/"Les menaces").

Tout est calculé, jamais sauvegardé : une analyse se refait à partir de l'état, et
reste DÉTERMINISTE (mêmes cases, mêmes numéros, dans l'ordre de lecture).

## Les outils de grille

`core/grid.js` : le graphe d'une grille, sans rien savoir du jeu. Des cases repérées
par leur index (`y * width + x`), voisines quand elles se touchent par un côté, comme
pour un déplacement, et une fonction qui dit si l'on peut s'y tenir. Il porte les
algorithmes classiques dont l'analyse a besoin, écrits ici plutôt que pris dans une
bibliothèque, pour garder la maîtrise de l'ordre des résultats :

- `gridNeighbors` : les voisines d'une case ;
- `gridComponents` : les composantes connexes (de proche en proche, sans passer par
  une case interdite).

Viendront, à leur étape : les points d'articulation (les passages), le regroupement de
proche en proche (les groupes d'unités).

## Les régions d'accès

`core/regions.js`. Une région d'accès, ce sont les cases qu'une **locomotion** rejoint
de proche en proche, chacune lui étant praticable (son coût de mouvement existe sur le
sol de la case, zone ou terrain). Une vallée fermée de montagnes est une région à elle
seule pour les chenilles, pas pour l'infanterie qui franchit les montagnes ; la mer
d'un port est une région pour les navires ; les airs n'en font souvent qu'une.

- **Par locomotion**, pas par famille : deux locomotions terrestres n'ont pas les
  mêmes régions dès qu'un sol praticable à l'une ne l'est pas à l'autre. Une
  locomotion amphibie, qui passe sur terre et sur mer, a simplement de plus grandes
  régions, sans cas particulier.
- **La géographie pure** : le terrain et les zones (leur type et leur place), jamais
  les unités ni les propriétaires. Elle ne change que si un quartier général tombe et
  devient un type de zone aux coûts différents (`fallback`, `doc/content.md`).
- Chaque région : ses cases, le rectangle qui la contient, ses zones (type et place).
- `regionsAt` regroupe les locomotions dont la région d'une case est exactement la
  même : sur une plaine ouverte, infanterie, chenilles et roues n'en font qu'une.

Ce qu'on en tirera : une île au sens du jeu (des zones qu'une locomotion n'atteint
pas depuis ses bases, qu'il faudra donc prendre par la mer ou les airs), et pour l'IA,
l'estimation de ses besoins en transport.

Voir ce que le core reconnaît sur une carte : `node tools/analyze-map.js`
(`doc/tools.md`).
