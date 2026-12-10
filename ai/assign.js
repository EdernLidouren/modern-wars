// L'AFFECTATION — à chaque unité son objectif (doc/ai.md/"L'affectation"),
// d'après les objectifs notés (ai/objectives.js). Quatre rôles :
//   alert   : les unités appelées au secours d'une zone qu'un ennemi
//             capture, autant qu'elle en appelle (`slots`), parmi celles
//             qui peuvent frapper le capteur ; elles vont là d'où le
//             frapper ;
//   capture : une unité qui capture par zone à prendre ;
//   defend  : une unité par zone à garder, qui s'y pose (un ennemi ne
//             capture pas une zone occupée) ; à côté d'une zone qui
//             recrute, qu'elle ne doit pas bloquer (la recrue de fin de
//             tour l'occupera) ;
//   support : chaque unité restante va vers l'objectif au meilleur rapport
//             entre sa note et les tours qu'il lui faut pour s'en approcher.
// Toute paire qui reprend l'objectif d'une unité au tour précédent (sa
// mémoire, ai/memory.js) compte un peu plus (TUNING.memory.stick).
// Alertes, captures et gardes se servent ENSEMBLE, de la meilleure paire
// (unité, objectif) à la moindre : la note de l'objectif divisée par les
// tours de l'unité (pour une alerte, les tours qu'il lui faut pour frapper
// le capteur). Une unité qui capture garde à moindre prix (TUNING.guardByCapturer) :
// on la préfère à capturer, mais un QG sur le point d'être pris passe avant
// une zone lointaine.
// Une unité qui n'arrive à rien reste sans rôle (idle). Plus tard : des
// groupes taillés sur des modèles par objectif, au lieu d'unités seules.

import { TUNING } from "./tuning.js";
import { turnsAt, turnsNear, strikeTurns } from "./reach.js";
import { distance } from "../core/combat.js";
import { WEAPON_SLOTS } from "../core/content.js";
import { objectiveKey } from "./memory.js";

// Les affectations de la faction, d'après sa perception et ses objectifs
// (triés, ai/objectives.js/objectivesOf).
// -> [{ unit, role, objective, goals, turns }], dans l'ordre où jouer : les
// alertes, captures et gardes (de la meilleure paire à la moindre), les
// soutiens,
// puis les unités sans rôle (role "idle", objective null, goals []).
//   goals : les cases où l'unité veut aller (ai/move.js) : la zone à prendre
//           ou à garder ; pour une alerte, les cases d'où ses armes
//           atteignent le capteur ; pour un soutien, les cases autour de son objectif,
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
  // (puis l'objectif le mieux classé, puis l'id) ; une unité sert une fois,
  // un objectif autant de fois qu'il appelle d'unités (une, sauf l'alerte).
  const pairs = [];
  const JOINT = ["alert", "capture", "defend"];
  objectives.forEach((objective, rank) => {
    if (!JOINT.includes(objective.kind) || objective.score === 0) return;
    for (const unit of view.units) {
      const capturer = content.units[unit.type].capture;
      if (objective.kind === "capture" && !capturer) continue;
      const turns =
        objective.kind === "alert"
          ? strikeTurns(content, field(unit), objective.x, objective.y, objective.capturer.type, view.factionId)
          : turnsAt(field(unit), objective.x, objective.y);
      if (turns === Infinity) continue;
      const weight = objective.kind === "defend" && capturer ? TUNING.guardByCapturer : 1;
      pairs.push({ unit, objective, rank, turns, value: (objective.score * weight * stick(unit, objective)) / Math.max(1, turns) });
    }
  });
  pairs.sort((a, b) => b.value - a.value || a.rank - b.rank || a.unit.id - b.unit.id);
  const taken = new Map();
  for (const pair of pairs) {
    const count = taken.get(pair.objective) ?? 0;
    if (!free.has(pair.unit) || count >= (pair.objective.slots ?? 1)) continue;
    free.delete(pair.unit);
    taken.set(pair.objective, count + 1);
    const goals = goalsOf(content, view, pair.unit, pair.objective);
    assignments.push({ unit: pair.unit, role: pair.objective.kind, objective: pair.objective, goals, turns: pair.turns });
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

// Les buts d'une alerte, d'une capture ou d'une garde : les cases d'où
// frapper le capteur ; la zone à prendre ; la zone à garder, ou ses
// voisines si elle recrute.
function goalsOf(content, view, unit, objective) {
  if (objective.kind === "alert") return strikeCells(content, view, unit, objective);
  if (objective.kind === "defend" && content.zones[objective.zone.type].recruits.length > 0) return around(view, objective);
  return [{ x: objective.x, y: objective.y }];
}

// Les cases d'où les armes de `unit` qui blessent le capteur d'une alerte
// l'atteignent (à la portée de chacune), sur la carte, la zone exclue.
function strikeCells(content, view, unit, { x, y, capturer }) {
  const victimClass = content.units[capturer.type].class;
  const seen = new Set();
  const cells = [];
  for (const slot of WEAPON_SLOTS) {
    const weapon = content.units[unit.type].weapons[slot];
    if (!weapon || !((weapon.damage[victimClass] ?? 0) > 0)) continue;
    for (let cy = y - weapon.maxRange; cy <= y + weapon.maxRange; cy += 1) {
      for (let cx = x - weapon.maxRange; cx <= x + weapon.maxRange; cx += 1) {
        const steps = distance({ x, y }, { x: cx, y: cy });
        if (steps < Math.max(1, weapon.minRange) || steps > weapon.maxRange || cx < 0 || cy < 0 || cx >= view.width || cy >= view.height) continue;
        if (seen.has(cy * view.width + cx)) continue;
        seen.add(cy * view.width + cx);
        cells.push({ x: cx, y: cy });
      }
    }
  }
  return cells.sort((a, b) => a.y - b.y || a.x - b.x);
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
