// LES RÉGIONS D'ACCÈS — la géographie de la carte vue par chaque locomotion
// (doc/map-analysis.md/"Les régions d'accès"). Une région d'accès, ce sont
// les cases qu'une locomotion peut rejoindre de proche en proche, chacune lui
// étant praticable : une vallée fermée de montagnes est une région à elle
// seule pour les chenilles, pas pour l'infanterie qui franchit les montagnes.
// Ce qu'un joueur voyant devine d'un coup d'œil (« cette île ne s'atteint que
// par la mer ou les airs »), et ce dont l'IA aura besoin pour estimer ses
// besoins en transport.
//
// La géographie PURE : le terrain et les zones (leur type et leur place),
// jamais les unités ni les propriétaires des zones. Elle ne change donc
// presque jamais : seulement si un quartier général tombe et devient un type
// de zone aux coûts de mouvement différents (son `fallback`,
// doc/content.md). Qui la garde en cache la recalcule alors.
// Chaque locomotion a ses régions : une locomotion amphibie, qui passe sur
// terre et sur mer, en a simplement de plus grandes, sans cas particulier.

import { groundAt } from "./game.js";
import { gridComponents } from "./grid.js";

// Les régions d'accès de toutes les locomotions du contenu.
// -> { width, height, byLocomotion } : `byLocomotion[locomotion]` vaut
//   { labels, regions } ; `labels` (Int32Array, une entrée par case
//   y * width + x) donne le numéro de la région de chaque case, -1 si la
//   locomotion ne peut pas s'y tenir ; `regions` : [{ id, locomotion, cells,
//   box, zones }], `cells` les index de ses cases dans l'ordre de lecture,
//   `box` le rectangle qui la contient ({ minX, minY, maxX, maxY }), `zones`
//   les zones qu'elle contient ([{ x, y, type }], dans l'ordre de lecture).
// Les numéros suivent l'ordre de lecture de la première case de chaque région.
export function accessRegions(state, content) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const byLocomotion = {};
  for (const locomotion of Object.keys(content.locomotions)) {
    const { labels, components } = gridComponents(width, height, (x, y) => {
      // Un coût absent : le sol est impraticable à cette locomotion
      // (core/content.js/moveCost, ici par locomotion et non par unité).
      const cost = groundAt(state, content, x, y).moveCosts[locomotion];
      return cost !== undefined && cost !== null;
    });
    const regions = components.map(({ id, cells }) => ({
      id,
      locomotion,
      cells,
      box: boxOf(cells, width),
      zones: state.zones
        .filter((zone) => labels[zone.y * width + zone.x] === id)
        .map(({ x, y, type }) => ({ x, y, type }))
        .sort((a, b) => a.y - b.y || a.x - b.x),
    }));
    byLocomotion[locomotion] = { labels, regions };
  }
  return { width, height, byLocomotion };
}

// La région d'accès de `locomotion` qui contient (x, y), ou null si la
// locomotion ne peut pas s'y tenir.
export function regionOf(analysis, locomotion, x, y) {
  const { labels, regions } = analysis.byLocomotion[locomotion];
  const id = labels[y * analysis.width + x];
  return id === -1 ? null : regions[id];
}

// Les régions d'accès qui contiennent (x, y), REGROUPÉES : les locomotions
// dont la région est exactement la même (les mêmes cases) n'en font qu'une.
// Sur une plaine ouverte, l'infanterie, les chenilles et les roues partagent
// souvent la même ; une montagne ou un fleuve les séparent.
// -> [{ locomotions, region }], dans l'ordre des locomotions du contenu ;
//   `region` est celle de la première locomotion du groupe.
export function regionsAt(analysis, x, y) {
  const groups = [];
  for (const locomotion of Object.keys(analysis.byLocomotion)) {
    const region = regionOf(analysis, locomotion, x, y);
    if (region === null) continue;
    const same = groups.find((group) => sameCells(group.region.cells, region.cells));
    if (same) same.locomotions.push(locomotion);
    else groups.push({ locomotions: [locomotion], region });
  }
  return groups;
}

// Les mêmes cases, dans le même ordre (celui de lecture, pour toutes).
function sameCells(a, b) {
  return a.length === b.length && a.every((cell, i) => cell === b[i]);
}

// Le rectangle qui contient les cases `cells` (index de case).
function boxOf(cells, width) {
  const xs = cells.map((index) => index % width);
  const ys = cells.map((index) => Math.floor(index / width));
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}
