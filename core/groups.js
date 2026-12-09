// LES GROUPES D'UNITÉS — les forces telles qu'on les voit sur la carte
// (doc/map-analysis.md/"Les groupes d'unités") : des unités d'une même
// faction proches les unes des autres, de proche en proche. Où l'ennemi masse
// ses forces, où il est dispersé, quelle unité est isolée, donc vulnérable.
//
// Des groupes OBSERVÉS : un constat, recalculé à chaque état, d'après ce que
// sait la faction qui regarde (brouillard, furtivité). Pas les FORMATIONS
// qu'une IA décidera de constituer, qui seront des intentions gardées dans
// l'état : un tank qui attend son hélicoptère et son artillerie forme déjà
// un groupe d'attaque sans être encore à côté d'eux.

import { visibleUnits } from "./visibility.js";
import { distance } from "./combat.js";
import { ANALYSIS } from "../config/analysis.js";

// Les groupes des unités que la faction `viewer` voit sur la carte (une
// unité à bord n'y est pas). Deux unités d'une même faction sont du même
// groupe quand on passe de l'une à l'autre par des unités de cette faction
// distantes chacune de `link` cases au plus.
// -> [{ id, faction, units, center, box }] :
//   units  : les ids de ses unités, par id croissant ;
//   center : la case de son unité la plus proche du centre du groupe (la
//            moyenne des positions), une case réelle donc, où amener le
//            curseur ; à égalité, la première dans l'ordre de lecture ;
//   box    : le rectangle qui contient ses unités.
// Les groupes dans l'ordre de lecture de leur première unité ; une unité
// isolée est un groupe d'une seule.
export function unitGroups(state, content, viewer, { link = ANALYSIS.groupLink } = {}) {
  const width = state.terrain[0].length;
  const units = [...visibleUnits(state, content, viewer)].sort((a, b) => a.y * width + a.x - (b.y * width + b.x));
  // Union-find : chaque unité pointe vers la représentante de son groupe.
  const parent = units.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < units.length; i += 1) {
    for (let j = i + 1; j < units.length; j += 1) {
      if (units[i].faction === units[j].faction && distance(units[i], units[j]) <= link) {
        const [a, b] = [root(i), root(j)];
        // La plus petite représentante gagne : l'ordre ne dépend que des
        // positions, jamais de l'ordre des fusions.
        parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }
  const members = new Map();
  units.forEach((unit, i) => {
    const key = root(i);
    if (!members.has(key)) members.set(key, []);
    members.get(key).push(unit);
  });
  return [...members.keys()]
    .sort((a, b) => a - b)
    .map((key, id) => {
      const group = members.get(key);
      const meanX = group.reduce((sum, unit) => sum + unit.x, 0) / group.length;
      const meanY = group.reduce((sum, unit) => sum + unit.y, 0) / group.length;
      // La première unité dans l'ordre de lecture parmi les plus proches du
      // centre (`group` est déjà dans cet ordre).
      const offset = (unit) => Math.abs(unit.x - meanX) + Math.abs(unit.y - meanY);
      const middle = group.reduce((best, unit) => (offset(unit) < offset(best) ? unit : best));
      return {
        id,
        faction: group[0].faction,
        units: group.map((unit) => unit.id).sort((a, b) => a - b),
        center: { x: middle.x, y: middle.y },
        box: {
          minX: Math.min(...group.map((unit) => unit.x)),
          minY: Math.min(...group.map((unit) => unit.y)),
          maxX: Math.max(...group.map((unit) => unit.x)),
          maxY: Math.max(...group.map((unit) => unit.y)),
        },
      };
    });
}

// Le groupe de l'unité `unitId` parmi `groups`, ou null (une unité qu'on ne
// voit pas, ou à bord).
export function groupOf(groups, unitId) {
  return groups.find((group) => group.units.includes(unitId)) ?? null;
}
