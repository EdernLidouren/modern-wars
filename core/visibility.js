// LA VUE DE FACTION — ce qu'une faction voit de la partie. Headless.
//
// L'interface et l'IA lisent cette vue, jamais l'état complet : aucune
// annonce ni aucune décision ne doit trahir une unité cachée
// (doc/rules.md/"Notes pour le code"). Elle existe dès maintenant, même sans
// brouillard de guerre, pour que tout le code passe déjà par elle : le
// brouillard et la furtivité ne changeront que CE fichier.

// Les unités que `factionId` voit. Sans brouillard, chaque faction voit toute
// la carte (doc/rules.md/"Visibilité") : toutes les unités.
export function visibleUnits(state, factionId) {
  return state.units;
}
