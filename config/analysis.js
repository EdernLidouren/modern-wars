// VALEURS DE L'ANALYSE DE LA CARTE (doc/map-analysis.md) : ce qui se règle à
// l'usage, sans toucher au calcul. Un objet pur, sans import : le core le LIT
// comme une donnée (CLAUDE.md/"Architecture"), et ses vérifications passent
// leurs propres valeurs.

export const ANALYSIS = {
  // Deux unités d'une même faction font partie du même groupe quand elles
  // sont à cette distance ou moins, en cases (la mesure des portées) : à 2,
  // une case vide au plus entre elles. Un groupe se forme de proche en
  // proche (doc/map-analysis.md/"Les groupes d'unités").
  groupLink: 2,
  // Un passage (doc/map-analysis.md/"Les passages") sépare au moins deux
  // côtés qui comptent : d'au moins tant de cases. En dessous, ce n'est
  // qu'un recoin.
  passageMinSide: 6,
};
