// LE TOUR D'UNE FACTION DE L'ORDINATEUR — ce que l'IA joue, avant que
// ai/index.js ne finisse son tour. C'est ICI que l'IA décide : bouger,
// attaquer, capturer, recruter... par les gestes du core (core/turn.js),
// comme un joueur, et jamais en écrivant l'état elle-même (doc/ai.md).
//
// Pour l'instant, elle ne joue rien : la faction passe.

// Les gestes de la faction qui joue (`state.currentFaction`), à partir de
// `state`. -> { state } : l'état après ses gestes, son tour pas encore fini.
// `rules` : les valeurs des règles (config/rules.js), à passer aux gestes
// qui en prennent.
export function playFactionTurn(state, content, rules) {
  return { state };
}
