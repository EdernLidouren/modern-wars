// LES TEMPÉRAMENTS de l'ordinateur (doc/ai.md/"Le tempérament") : les
// profils qu'une faction de l'ordinateur peut prendre, et que l'état de
// partie garde pour chaque faction (core/game.js). Une donnée pure, sans
// import : le core la LIT pour valider l'état et la configuration, la vue
// pour le menu ; ce que fait chaque profil n'appartient qu'à l'IA
// (ai/tuning.js/profiles), qui vérifie au chargement que chacun a le sien.
//   profiles : les profils, dans l'ordre du menu ; le premier, équilibré,
//              est l'IA telle qu'elle est réglée, sans style ;
//   fallback : celui d'une faction qui n'en a pas choisi (une
//              configuration sans tempérament, une sauvegarde d'avant).

export const TEMPERS = {
  profiles: ["balanced", "conqueror", "predator", "strategist", "bastion"],
  fallback: "balanced",
};
