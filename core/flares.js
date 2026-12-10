// LES FUSÉES ÉCLAIRANTES — où une unité peut en tirer une, et ce qu'éclairent
// celles qui sont allumées (doc/rules.md/"Fusées éclairantes"). Headless, et
// sans geste : la transaction est core/turn.js/fireFlare ; ce fichier ne fait
// que CALCULER, comme core/capture.js pour la capture.
//
// Une fusée allumée (`state.flares`, core/game.js) éclaire les cases à son
// rayon ou moins de la case visée : sa faction et ses alliés les voient
// (core/visibility.js/visibleCells), et aucune unité ennemie ne peut s'y
// rendre furtive (core/stealth.js/canConceal).

import { unitById, areAllied, winningTeam } from "./game.js";
import { FLARE_AMMO_COST } from "./content.js";

// La distance en pas entre deux cases : jamais de diagonale
// (doc/rules.md/"Géométrie").
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Les cases où l'unité `unitId` peut tirer une fusée, dans l'ordre de
// lecture : à 1 pas ou plus, et à la portée de ses fusées ou moins, sur le
// plateau. [] si elle ne le peut pas (partie gagnée, unité inconnue, d'une
// autre faction que celle qui joue, au tour fini, sans fusée ou sans
// munition pour en tirer).
export function flareTargets(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (winningTeam(state) !== null || !unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  const flare = content.units[unit.type].flare;
  if (!flare || unit.ammo < FLARE_AMMO_COST) return [];
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const cells = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const reach = distance(unit, { x, y });
      if (reach >= 1 && reach <= flare.range) cells.push({ x, y });
    }
  }
  return cells;
}

// L'unité `unit` est-elle sur une case qu'éclaire une fusée d'une faction
// ennemie ?
export function litByEnemy(state, unit) {
  return state.flares.some((flare) => !areAllied(state, flare.faction, unit.faction) && distance(flare, unit) <= flare.radius);
}

// La case (x, y) est-elle à `radius` pas ou moins de la case `center` ?
export function inFlare(center, radius, cell) {
  return distance(center, cell) <= radius;
}
