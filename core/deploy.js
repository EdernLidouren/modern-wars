// LE DÉPLOIEMENT — ce qu'une unité peut déployer, et où, sans le faire
// (doc/rules.md/"Matériaux et déploiement"). Headless, et sans geste : la
// transaction est core/turn.js/deployUnit ; ce fichier ne fait que
// CALCULER, comme core/recruit.js pour le recrutement par une zone.
//
// Déployer, c'est recruter par une unité : une unité qui en a l'aptitude
// (`deploys`, core/content.js) pose une nouvelle unité sur une case
// adjacente, contre son coût en fonds et DEPLOY_MATERIAL_COST matériau de sa
// réserve, qui ne se regagne jamais.

import { unitById, winningTeam } from "./game.js";
import { DEPLOY_MATERIAL_COST } from "./content.js";
import { placementCells } from "./transport.js";

// Ce que l'unité `unitId` peut déployer maintenant.
// -> [{ type, cost, affordable, cells: [{ x, y }] }], dans l'ordre du
// contenu : chaque type qu'elle déploie, son coût (celui de l'unité : pas
// de prix de zone ici), s'il est dans les fonds de la faction, et les cases
// où il peut être posé (core/transport.js/placementCells) ; un type sans
// case n'y est pas. [] si elle ne déploie rien maintenant (partie gagnée,
// unité inconnue, d'une autre faction que celle qui joue, au tour fini, ou
// sans matériau).
export function deployOptions(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (winningTeam(state) !== null || !unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  if (unit.materials < DEPLOY_MATERIAL_COST) return [];
  const { funds } = state.factions.find((faction) => faction.id === unit.faction);
  return content.units[unit.type].deploys
    .map((type) => {
      const cost = content.units[type].cost;
      return { type, cost, affordable: cost <= funds, cells: placementCells(state, content, unit, type, unit.faction) };
    })
    .filter((option) => option.cells.length > 0);
}
