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
  // Les SECTEURS (doc/map-analysis.md/"Les secteurs", core/sectors.js) :
  //   locomotion : celle dont les régions d'accès séparent les secteurs
  //                (l'infanterie : celle qui capture, et qui passe presque
  //                partout) ;
  //   merge      : deux ancres (QG, zones qui recrutent) à tant de pas ou
  //                moins l'une de l'autre, dans une même région, ancrent un
  //                même secteur : un QG et sa base.
  sectors: { locomotion: "infantry", merge: 3 },
  // Une carte est dite symétrique (doc/map-analysis.md/"La vue d'ensemble")
  // quand au moins cette part de ses cases répond à son image ; en dessous
  // de toutes, « presque » quand une seule case diffère suffirait à le
  // taire.
  symmetry: 0.9,
  // Les MODÈLES de la vue d'ensemble : les types d'unité dont elle dit en
  // combien de tours chaque secteur se rejoint, après la distance en cases.
  // L'infanterie, le pas courant ; le tank léger, le plus mobile des
  // tous-terrains, que les montagnes et les rivières arrêtent ; le
  // chasseur, que rien ne ralentit : l'écart entre eux dit la géographie.
  models: ["infantry", "light_tank", "fighter"],
  // La COURSE aux zones neutres de la vue d'ensemble : une zone neutre est
  // plus près du QG d'où ce type d'unité l'atteint en moins de tours. Celui
  // qui capture, et à son pas : l'infanterie.
  capturer: "infantry",
};
