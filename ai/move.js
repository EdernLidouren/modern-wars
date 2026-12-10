// LE DÉPLACEMENT — où va une unité ce tour-ci, vers ses buts (ai/assign.js),
// parmi les cases que le core lui ouvre (core/movement.js/reachableCells) :
// celle d'où il lui reste le moins de chemin jusqu'au plus proche de ses
// buts (ai/reach.js/goalField). Aucune prudence encore : elle avance sans
// regarder ce qui la menace (doc/ai.md/"Le déplacement").

import { reachableCells } from "../core/movement.js";
import { goalField } from "./reach.js";

// La case où `unit` (à la faction qui joue) devrait aller vers `goals`, ou
// null : déjà au mieux, aucun but, ou aucune case qui la rapproche. À
// égalité de chemin restant : la moins chère à atteindre (garder du
// mouvement ne coûte rien), puis l'ordre de lecture.
export function destinationOf(state, content, unit, goals, rules) {
  if (goals.length === 0) return null;
  const field = goalField(state, content, unit, goals, unit.faction, rules);
  const remaining = (cell) => field.points[cell.y * field.width + cell.x];
  let best = null;
  for (const cell of reachableCells(state, content, unit.id, rules)) {
    if (remaining(cell) === Infinity) continue;
    if (best === null || remaining(cell) < remaining(best) || (remaining(cell) === remaining(best) && cell.cost < best.cost)) best = cell;
  }
  if (best === null || (best.x === unit.x && best.y === unit.y)) return null;
  return { x: best.x, y: best.y };
}
