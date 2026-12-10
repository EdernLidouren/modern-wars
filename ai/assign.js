// L'AFFECTATION — à chaque unité son objectif (doc/ai.md/"L'affectation"),
// d'après les objectifs notés (ai/objectives.js). Trois rôles :
//   capture : une unité qui capture par zone à prendre ;
//   defend  : une unité par zone à garder, qui s'y pose (un ennemi ne
//             capture pas une zone occupée) ;
//   support : chaque unité restante va vers l'objectif au meilleur rapport
//             entre sa note et les tours qu'il lui faut pour s'en approcher.
// Toute paire qui reprend l'objectif d'une unité au tour précédent (sa
// mémoire, ai/memory.js) compte un peu plus (TUNING.memory.stick).
// Captures et gardes se servent ENSEMBLE, de la meilleure paire (unité,
// objectif) à la moindre : la note de l'objectif divisée par les tours de
// l'unité. Une unité qui capture garde à moindre prix (TUNING.guardByCapturer) :
// on la préfère à capturer, mais un QG sur le point d'être pris passe avant
// une zone lointaine.
// Une unité qui n'arrive à rien reste sans rôle (idle). Plus tard : des
// groupes taillés sur des modèles par objectif, au lieu d'unités seules.

import { TUNING } from "./tuning.js";
import { turnsAt, turnsNear } from "./reach.js";
import { objectiveKey } from "./memory.js";

// Les affectations de la faction, d'après sa perception et ses objectifs
// (triés, ai/objectives.js/objectivesOf).
// -> [{ unit, role, objective, goals, turns }], dans l'ordre où jouer : les
// captures et les gardes (de la meilleure paire à la moindre), les soutiens,
// puis les unités sans rôle (role "idle", objective null, goals []).
//   goals : les cases où l'unité veut aller (ai/move.js) : la zone à prendre
//           ou à garder ; pour un soutien, les cases autour de son objectif,
//           sa case exclue (ne pas barrer la zone à un capteur) ;
//   turns : les tours qu'il lui faut pour y arriver, estimés.
export function assignmentsOf(content, view, objectives) {
  const field = (unit) => view.fields.get(unit.id);
  // L'objectif d'une unité au tour précédent compte un peu plus
  // (TUNING.memory.stick) : elle ne change pas d'avis au moindre écart.
  const previous = view.memory.assignments;
  const stick = (unit, objective) => (previous[unit.id] === objectiveKey(objective) ? TUNING.memory.stick : 1);
  const free = new Set(view.units);
  const assignments = [];

  // Toutes les paires (unité, objectif) possibles, la meilleure d'abord
  // (puis l'objectif le mieux classé, puis l'id) ; une unité et un objectif
  // servent une fois.
  const pairs = [];
  objectives.forEach((objective, rank) => {
    if ((objective.kind !== "capture" && objective.kind !== "defend") || objective.score === 0) return;
    for (const unit of view.units) {
      const capturer = content.units[unit.type].capture;
      if (objective.kind === "capture" && !capturer) continue;
      const turns = turnsAt(field(unit), objective.x, objective.y);
      if (turns === Infinity) continue;
      const weight = objective.kind === "defend" && capturer ? TUNING.guardByCapturer : 1;
      pairs.push({ unit, objective, rank, turns, value: (objective.score * weight * stick(unit, objective)) / Math.max(1, turns) });
    }
  });
  pairs.sort((a, b) => b.value - a.value || a.rank - b.rank || a.unit.id - b.unit.id);
  const taken = new Set();
  for (const pair of pairs) {
    if (!free.has(pair.unit) || taken.has(pair.objective)) continue;
    free.delete(pair.unit);
    taken.add(pair.objective);
    assignments.push({ unit: pair.unit, role: pair.objective.kind, objective: pair.objective, goals: [{ x: pair.objective.x, y: pair.objective.y }], turns: pair.turns });
  }

  // Les soutiens, puis les unités qui n'arrivent à rien, dans l'ordre des ids.
  const rest = [...free].sort((a, b) => a.id - b.id);
  const idle = [];
  for (const unit of rest) {
    let best = null;
    for (const objective of objectives) {
      if (objective.score === 0) continue;
      const turns = turnsNear(field(unit), objective.x, objective.y);
      if (turns === Infinity) continue;
      const value = (objective.score * stick(unit, objective)) / Math.max(1, turns);
      if (best === null || value > best.value) best = { objective, turns, value };
    }
    if (best === null) idle.push({ unit, role: "idle", objective: null, goals: [], turns: null });
    else assignments.push({ unit, role: "support", objective: best.objective, goals: around(view, best.objective), turns: best.turns });
  }
  return [...assignments, ...idle];
}

// Les cases voisines d'un objectif, sur la carte : où le soutenir.
function around(view, { x, y }) {
  return [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter((cell) => cell.x >= 0 && cell.y >= 0 && cell.x < view.width && cell.y < view.height);
}
