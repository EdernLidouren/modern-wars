// L'ORDINATEUR — ce que fait une faction pilotée par l'ordinateur
// (`controller: "computer"`, core/setup.js). En attendant l'IA
// (doc/rules.md/"Extensions prévues"), elle passe son tour : de quoi déjà
// jouer seul contre une faction immobile, et tester. L'IA remplacera ce
// module : elle jouera des gestes du core (core/turn.js), comme un joueur.

import { endTurn } from "./turn.js";
import { RULES } from "../config/rules.js";

// Les tours des factions de l'ordinateur, à partir de `state`, jusqu'à celui
// d'une faction au clavier ou à la fin de la partie.
// -> { state, defeated, winner, played } :
//   defeated : les factions éliminées au passage, dans l'ordre ;
//   winner   : l'équipe gagnante, ou null ;
//   played   : le nombre de tours passés (0 : c'était déjà à un joueur).
// Au plus un tour par faction de la partie : si aucune faction au clavier ne
// reste en jeu, la main s'arrête sur l'ordinateur au lieu de tourner sans fin.
export function playComputerTurns(state, content, rules = RULES) {
  let current = state;
  const defeated = [];
  let winner = null;
  let played = 0;
  const controllerOf = (next) => next.factions.find((faction) => faction.id === next.currentFaction).controller;
  while (winner === null && controllerOf(current) === "computer" && played < current.factions.length) {
    const result = endTurn(current, content, rules);
    if (result.status !== "ok") break;
    current = result.state;
    defeated.push(...result.defeated);
    winner = result.winner;
    played += 1;
  }
  return { state: current, defeated, winner, played };
}
