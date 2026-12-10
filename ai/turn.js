// LE TOUR D'UNE FACTION DE L'ORDINATEUR — ce que l'IA joue, avant que
// ai/index.js ne finisse son tour. C'est ICI que l'IA décide, par les gestes
// du core (core/turn.js), comme un joueur, et jamais en écrivant l'état
// elle-même (doc/ai.md).
//
// Elle pense une fois, au début du tour (ai/journal.js/thinkOf : perception,
// craintes, objectifs, affectations), puis joue ses unités dans l'ordre des
// affectations : chacune se déplace vers ses buts (ai/move.js), puis capture
// si elle est sur la zone qu'elle doit prendre. Pas encore d'attaque.

import { unitById } from "../core/game.js";
import { moveUnit, captureZone } from "../core/turn.js";
import { captureForecast } from "../core/capture.js";
import { thinkOf } from "./journal.js";
import { destinationOf } from "./move.js";

// Les gestes de la faction qui joue (`state.currentFaction`), à partir de
// `state`. `rules` : les valeurs des règles (config/rules.js).
// -> { state, thought, actions, defeated } : l'état après ses gestes, son
// tour pas encore fini ; ce qu'elle a pensé (thinkOf) ; les factions que
// ses gestes ont éliminées, dans l'ordre ; ses gestes, dans l'ordre :
//   { kind: "move", unit, to, stop }    : `unit` telle qu'avant, `stop`
//                                         comme moveUnit le dit ;
//   { kind: "capture", unit, zone, progress, threshold, complete } ;
//   { kind: "refused", unit, gesture, status } : un geste que le core a
//                                         refusé, une décision à revoir.
export function playFactionTurn(state, content, rules) {
  const thought = thinkOf(state, content, state.currentFaction, rules);
  const actions = [];
  const defeated = [];
  let current = state;
  for (const { unit: planned, role, goals } of thought.assignments) {
    const unit = unitById(current, planned.id);
    if (!unit || unit.status === "done") continue;
    const to = destinationOf(current, content, unit, goals, rules);
    if (to !== null) {
      const result = moveUnit(current, content, unit.id, to.x, to.y, rules);
      if (result.status !== "ok") {
        actions.push({ kind: "refused", unit, gesture: "move", status: result.status });
        continue;
      }
      current = result.state;
      actions.push({ kind: "move", unit, to, stop: result.stop });
      defeated.push(...result.defeated);
      if (result.winner !== null) break;
    }
    const moved = unitById(current, unit.id);
    if (role === "capture" && moved && moved.status !== "done" && captureForecast(current, content, unit.id) !== null) {
      const result = captureZone(current, content, unit.id);
      if (result.status !== "ok") {
        actions.push({ kind: "refused", unit: moved, gesture: "capture", status: result.status });
        continue;
      }
      current = result.state;
      const { zone, progress, threshold, complete } = result;
      actions.push({ kind: "capture", unit: moved, zone, progress, threshold, complete });
      defeated.push(...result.defeated);
      if (result.winner !== null) break;
    }
  }
  return { state: current, thought, actions, defeated };
}
