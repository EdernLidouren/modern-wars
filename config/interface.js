// VALEURS DE L'INTERFACE : ce qui se règle à l'oreille dans l'écran de partie
// (doc/interface.md), changé ici sans toucher au code. Un objet pur, sans
// import (CLAUDE.md/"Conventions de code", réglages hors du code).

export const INTERFACE = {
  // Le nombre de cases d'un saut du curseur, Ctrl+flèche
  // (doc/interface.md/"Explorer la carte"). Les phrases d'aide des sauts
  // (help.<table>.jump*) le disent en toutes lettres : les changer avec lui.
  cursorJump: 5,
  // Le rayon du radar, en pas (doc/interface.md/"Le radar") : celui de
  // chaque partie au départ, et ses bornes, que Z et Maj+Z ne dépassent pas.
  radarRange: { initial: 5, min: 1, max: 10 },
};
