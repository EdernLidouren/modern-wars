// VALEURS DES SONS DU JEU : ce qui se règle à l'oreille (doc/audio.md), changé
// ici sans toucher au code. Un objet pur, sans import (CLAUDE.md/"Conventions
// de code", réglages hors du code). Les volumes s'appliquent par-dessus ceux
// que le joueur a choisis (Options > Audio).

export const SOUNDS = {
  // Les icônes sonores de la case du curseur (view/cell-icons.js).
  icons: {
    // Le fondu qui coupe l'icône précédente quand le curseur change de case,
    // en ms : assez long pour ne pas claquer, assez court pour ne pas baver
    // sur la suivante.
    fadeOutMs: 30,
    // Une case dans le brouillard s'entend à travers un mur : moins fort
    // (facteur de volume) et sans ses aigus (passe-bas, en Hz ; plus bas,
    // plus étouffé, jamais sous 300).
    fog: { volume: 0.6, lowpassHz: 700 },
  },
};
