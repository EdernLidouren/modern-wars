// LES PASSAGES — les goulots de la carte (doc/map-analysis.md/"Les
// passages") : les cases d'une région d'accès dont la perte la couperait en
// deux côtés qui comptent. Un pont, un col, une langue de terre, un couloir
// entre la mer et la montagne : faciles à tenir, impossibles à forcer de
// front. Par locomotion, comme les régions : un goulot pour les chenilles
// n'en est pas un pour l'hélicoptère.
//
// Deux largeurs :
//   1 case  : une case dont la perte coupe la région (un point
//             d'articulation, au sens des graphes) ;
//   2 cases : deux cases proches (à 2 cases au plus) qui la coupent ensemble,
//             quand aucune ne la coupe seule.
// Les cases de passage qui se touchent (coins compris) forment UN passage :
// une langue de terre de quatre cases de long est un seul passage. Ses deux
// ENTRÉES en font partie : la case de chaque bout, côté terre, coupe aussi
// la région (le passage n'y tient plus qu'à elle), et c'est là qu'on le
// tient.
//
// Un côté compte quand il a au moins `minSide` cases : sinon, couper un
// recoin de trois cases ferait de son entrée un passage, et la case devant
// chaque port en serait un (le port, seul, serait un côté). La
// géographie pure, comme les régions d'accès : elle se calcule une fois par
// carte, et seulement de nouveau si un quartier général tombe.

import { gridNeighbors, gridNeighborsWithCorners } from "./grid.js";
import { accessRegions } from "./regions.js";
import { distance } from "./combat.js";
import { ANALYSIS } from "../config/analysis.js";

// Les passages de chaque locomotion. `analysis` : les régions d'accès déjà
// calculées (core/regions.js/accessRegions), calculées ici sinon.
// -> { width, byLocomotion } : `byLocomotion[locomotion]` vaut
//   [{ id, locomotion, region, cells, width, sides }] :
//     region : le numéro de la région d'accès qu'il coupe ;
//     cells  : ses cases (index y * width + x), dans l'ordre de lecture ;
//     width  : 1 si l'une de ses cases coupe seule la région, 2 sinon ;
//     sides  : les côtés qu'il sépare et qui comptent, du plus grand au plus
//              petit, [{ cells, zones }] (leur nombre de cases et de zones),
//              une fois TOUTES ses cases retirées.
//   Les passages dans l'ordre de lecture de leur première case.
export function passages(state, content, analysis = null, { minSide = ANALYSIS.passageMinSide } = {}) {
  const regions = analysis ?? accessRegions(state, content);
  const { width, height } = regions;
  const zoneCells = new Set(state.zones.map((zone) => zone.y * width + zone.x));
  const byLocomotion = {};
  for (const [locomotion, { regions: list }] of Object.entries(regions.byLocomotion)) {
    byLocomotion[locomotion] = [];
    for (const region of list) {
      // Deux côtés qui comptent et le passage entre eux : trop petit sinon.
      if (region.cells.length < 2 * minSide + 1) continue;
      for (const found of regionPassages(region, width, height, zoneCells, minSide)) {
        byLocomotion[locomotion].push({ id: byLocomotion[locomotion].length, locomotion, region: region.id, ...found });
      }
    }
  }
  return { width, byLocomotion };
}

// Les passages qui contiennent (x, y), REGROUPÉS comme les régions
// (core/regions.js/regionsAt) : les locomotions dont le passage a les mêmes
// cases n'en font qu'un, le même goulot. Leurs côtés peuvent différer
// (l'infanterie, qui franchit les montagnes, relie souvent de plus grands
// côtés que les chenilles par la même langue de terre) : chaque passage
// garde les siens dans `byLocomotion`.
// -> [{ locomotions, passage }], dans l'ordre des locomotions du contenu ;
//   `passage` est celui de la première locomotion du groupe.
export function passagesAt(found, x, y) {
  const cell = y * found.width + x;
  const groups = [];
  for (const [locomotion, list] of Object.entries(found.byLocomotion)) {
    const passage = list.find((candidate) => candidate.cells.includes(cell));
    if (!passage) continue;
    const same = groups.find((group) => group.passage.cells.join(",") === passage.cells.join(","));
    if (same) same.locomotions.push(locomotion);
    else groups.push({ locomotions: [locomotion], passage });
  }
  return groups;
}

// Les passages d'une région d'accès. -> [{ cells, width, sides }].
function regionPassages(region, width, height, zoneCells, minSide) {
  const inside = new Set(region.cells);
  // Les côtés qui comptent une fois `removed` retiré de la région.
  const sidesWithout = (removed) => {
    const seen = new Set(removed);
    const sides = [];
    for (const start of region.cells) {
      if (seen.has(start)) continue;
      seen.add(start);
      const part = [start];
      for (let head = 0; head < part.length; head += 1) {
        for (const next of gridNeighbors(part[head], width, height)) {
          if (inside.has(next) && !seen.has(next)) {
            seen.add(next);
            part.push(next);
          }
        }
      }
      if (part.length >= minSide) sides.push({ cells: part.length, zones: part.filter((cell) => zoneCells.has(cell)).length });
    }
    return sides;
  };
  const cuts = (removed) => sidesWithout(removed).length >= 2;

  // Les cases qui coupent seules, puis les paires proches qui coupent
  // ensemble, chacune sans couper seule.
  const single = new Set(region.cells.filter((cell) => cuts([cell])));
  const paired = new Set();
  const position = (cell) => ({ x: cell % width, y: Math.floor(cell / width) });
  for (const a of region.cells) {
    if (single.has(a)) continue;
    for (const b of region.cells) {
      if (b <= a || single.has(b) || distance(position(a), position(b)) > 2) continue;
      if (cuts([a, b])) {
        paired.add(a);
        paired.add(b);
      }
    }
  }

  // Les cases de passage qui se touchent, coins compris, en un passage.
  const marked = new Set([...single, ...paired]);
  const done = new Set();
  const found = [];
  for (const start of [...marked].sort((a, b) => a - b)) {
    if (done.has(start)) continue;
    done.add(start);
    const cells = [start];
    for (let head = 0; head < cells.length; head += 1) {
      for (const next of gridNeighborsWithCorners(cells[head], width, height)) {
        if (marked.has(next) && !done.has(next)) {
          done.add(next);
          cells.push(next);
        }
      }
    }
    cells.sort((a, b) => a - b);
    const sides = sidesWithout(cells).sort((a, b) => b.cells - a.cells || b.zones - a.zones);
    found.push({ cells, width: cells.some((cell) => single.has(cell)) ? 1 : 2, sides });
  }
  return found;
}
