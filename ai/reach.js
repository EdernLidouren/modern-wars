// LES PORTÉES EN TOURS — en combien de tours une unité arrive sur une case,
// ou peut frapper une case : les distances de la stratégie (doc/ai.md/"Les
// distances"). Une ESTIMATION, faite une fois par unité pour toute la carte,
// là où core/routes.js/turnsTo répond exactement pour une seule case :
//   - le chemin compte le sol et les zones ennemies que connaît la faction
//     qui réfléchit (core/movement.js/knownObstacles), mais pas les unités,
//     qui auront bougé d'ici là ;
//   - les points de mouvement se répartissent en tours sans regarder où un
//     tour peut finir : un tour de plus, au pire, dans un défilé encombré.
// Assez juste pour peser des forces, jamais pour jouer un déplacement : la
// tactique passera par les gestes du core.

import { WEAPON_SLOTS, moveCost } from "../core/content.js";
import { groundAt } from "../core/game.js";
import { movementLeft, knownObstacles } from "../core/movement.js";
import { gridNeighbors } from "../core/grid.js";
import { distance } from "../core/combat.js";

// Le champ de `unit` : pour chaque case (y * width + x), les points de
// mouvement qu'il lui faut pour y entrer depuis sa case (Infinity si elle
// n'y arrive pas), d'après ce que sait `viewer`.
// -> { unit, width, points, movement, left }
export function reachField(state, content, unit, viewer, rules) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const { enemyZones } = knownObstacles(state, content, unit, viewer, rules);
  const points = new Array(width * height).fill(Infinity);
  const start = unit.y * width + unit.x;
  points[start] = 0;
  // Dijkstra sur une file triée à la main : les cartes sont petites (moins
  // d'un millier de cases), un tas n'apporterait rien de lisible.
  const open = [start];
  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i += 1) if (points[open[i]] < points[open[best]] || (points[open[i]] === points[open[best]] && open[i] < open[best])) best = i;
    const cell = open.splice(best, 1)[0];
    for (const next of gridNeighbors(cell, width, height)) {
      if (enemyZones.get(next) === "block") continue;
      const step = moveCost(content, unit.type, groundAt(state, content, next % width, Math.floor(next / width)));
      if (step === null) continue;
      const total = points[cell] + step;
      if (total < points[next]) {
        if (points[next] === Infinity) open.push(next);
        points[next] = total;
      }
    }
  }
  return { unit, width, points, movement: content.units[unit.type].movement, left: movementLeft(state, content, unit) };
}

// Les tours qu'il faut à l'unité du champ pour arriver en (x, y) : 0 si elle
// y est, 1 si elle y arrive ce tour-ci (avec ce qui lui reste de mouvement),
// 2 au suivant... ; Infinity si elle n'y arrive pas.
export function turnsAt(field, x, y) {
  return turnsFor(field, field.points[y * field.width + x]);
}

// Les tours qu'il faut à l'unité du champ pour arriver SUR (x, y) ou à
// côté : le moins des deux. Ce qui compte pour venir soutenir une zone, ou
// la menacer, sans pouvoir y entrer (une zone ennemie barre la route d'une
// unité de surface qui ne capture pas).
export function turnsNear(field, x, y) {
  const height = field.points.length / field.width;
  let best = turnsAt(field, x, y);
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < field.width && ny < height) best = Math.min(best, turnsAt(field, nx, ny));
  }
  return best;
}

// Un chemin de l'unité du champ jusqu'en (x, y) : les cases, de la
// première après la sienne jusqu'à (x, y) comprise, chacune { x, y, turns }
// (ses tours pour y arriver, turnsAt) ; [] si elle n'y arrive pas, ou si
// elle y est. Remonté depuis l'arrivée, de voisine en voisine, par celle
// qui coûte le moins (à égalité, la première dans l'ordre de lecture) : un
// des chemins les moins chers, celui que l'unité suivrait à peu près.
export function pathTo(field, x, y) {
  const height = field.points.length / field.width;
  let cell = y * field.width + x;
  if (field.points[cell] === Infinity || field.points[cell] === 0) return [];
  const cells = [];
  while (field.points[cell] > 0) {
    const cx = cell % field.width;
    const cy = Math.floor(cell / field.width);
    cells.push({ x: cx, y: cy, turns: turnsFor(field, field.points[cell]) });
    let next = null;
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= field.width || ny >= height) continue;
      const index = ny * field.width + nx;
      if (field.points[index] < field.points[cell] && (next === null || field.points[index] < field.points[next] || (field.points[index] === field.points[next] && index < next))) next = index;
    }
    if (next === null) return [];
    cell = next;
  }
  return cells.reverse();
}

function turnsFor(field, points) {
  if (points === 0) return 0;
  if (points === Infinity) return Infinity;
  if (points <= field.left) return 1;
  return 1 + Math.ceil((points - field.left) / field.movement);
}

// Les tours qu'il faut à l'unité du champ pour FRAPPER une unité de type
// `victimType` posée en (x, y) : 1 si elle le peut ce tour-ci. Une arme
// qui tire après un déplacement frappe le tour où l'unité arrive à portée ;
// une arme qui ne le peut pas, le tour d'après (sauf déjà à portée). Seules
// comptent les armes qui blessent la classe de la victime ; les munitions,
// pour une unité de la faction `viewer` seulement (celles de l'ennemi, elle
// ne les connaît pas). -> Infinity si elle ne le peut pas.
export function strikeTurns(content, field, x, y, victimType, viewer) {
  return strikeClassTurns(content, field, x, y, content.units[victimType].class, viewer);
}

// La même chose contre une cible de classe `victimClass`, unité ou zone
// (une zone a sa classe : structure légère ou fortifiée).
export function strikeClassTurns(content, field, x, y, victimClass, viewer) {
  const { unit } = field;
  const height = field.points.length / field.width;
  let best = Infinity;
  for (const slot of WEAPON_SLOTS) {
    const weapon = content.units[unit.type].weapons[slot];
    if (!weapon || !((weapon.damage[victimClass] ?? 0) > 0)) continue;
    if (unit.faction === viewer && unit.ammo < weapon.ammoCost) continue;
    const here = distance(unit, { x, y });
    if (here >= weapon.minRange && here <= weapon.maxRange) return 1;
    for (let dy = -weapon.maxRange; dy <= weapon.maxRange; dy += 1) {
      for (let dx = -weapon.maxRange; dx <= weapon.maxRange; dx += 1) {
        const steps = Math.abs(dx) + Math.abs(dy);
        const cx = x + dx;
        const cy = y + dy;
        if (steps < weapon.minRange || steps > weapon.maxRange || cx < 0 || cy < 0 || cx >= field.width || cy >= height) continue;
        const turns = turnsFor(field, field.points[cy * field.width + cx]);
        if (turns === Infinity) continue;
        best = Math.min(best, weapon.afterMove ? Math.max(1, turns) : turns + 1);
      }
    }
  }
  return best;
}

// Le champ INVERSE : pour chaque case, les points de mouvement qu'il faut à
// `unit` pour aller de là jusqu'au plus proche de ses buts `goals` ([{ x, y
// }]), d'après ce que sait `viewer` ; Infinity d'où elle n'y arrive pas.
// Les mêmes règles que reachField (le sol, les zones ennemies connues, pas
// les unités), parcourues depuis les buts : entrer dans une case coûte ce
// que coûte son sol, la case de départ ne coûte rien.
// -> { width, points }
export function goalField(state, content, unit, goals, viewer, rules) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const { enemyZones } = knownObstacles(state, content, unit, viewer, rules);
  const costAt = (cell) => (enemyZones.get(cell) === "block" ? null : moveCost(content, unit.type, groundAt(state, content, cell % width, Math.floor(cell / width))));
  const points = new Array(width * height).fill(Infinity);
  const open = [];
  for (const goal of goals) {
    const cell = goal.y * width + goal.x;
    if (costAt(cell) === null || points[cell] === 0) continue;
    points[cell] = 0;
    open.push(cell);
  }
  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i += 1) if (points[open[i]] < points[open[best]] || (points[open[i]] === points[open[best]] && open[i] < open[best])) best = i;
    const cell = open.splice(best, 1)[0];
    // Venir de `next` dans `cell` coûte le sol de `cell`.
    const step = costAt(cell);
    for (const next of gridNeighbors(cell, width, height)) {
      if (costAt(next) === null) continue;
      const total = points[cell] + step;
      if (total < points[next]) {
        if (points[next] === Infinity) open.push(next);
        points[next] = total;
      }
    }
  }
  return { width, points };
}
