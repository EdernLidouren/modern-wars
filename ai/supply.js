// LE RÉAPPROVISIONNEMENT — quand une unité manque de munitions, et où elle
// en retrouve (doc/ai.md/"Le réapprovisionnement"). Les règles : au début
// du tour de sa faction, une unité est réapprovisionnée sur une zone à elle
// ou alliée qui sert sa classe, ou à côté d'une unité de sa faction ou
// alliée qui la sert (doc/rules.md/"Réparation et réapprovisionnement").
//
// Deux besoins (TUNING.supply) :
//   low      : sa jauge est à `low` ou moins, sans être vide (un dernier
//              tir) : elle se réapprovisionne si une source est à sa portée
//              ce tour-ci, en passant (ai/move.js) ;
//   critical : sa jauge est vide. Sans arme secondaire, qui ne coûte rien,
//              elle ne peut plus rien (STRANDED) : elle quitte son rôle et va
//              vers une source, même loin (ai/assign.js, le rôle
//              "resupply"). Avec une arme secondaire, elle se bat encore, et
//              se réapprovisionne en passant, comme `low`.
// Les unités de SOUTIEN (isSupplier : le génie...) vont au-devant de
// celles qu'elles servent, les plus à court et les plus chères d'abord
// (supplyTarget, le rôle "supply"), et jouent en dernier, pour se poser à
// côté de là où elles ont fini, à l'abri (ai/move.js).
// L'ancienne IA de l'utilisateur (le dossier parent) faisait de même, au
// seuil de 20 %.

import { TUNING } from "./tuning.js";
import { gridNeighbors } from "../core/grid.js";
import { turnsAt, turnsNear } from "./reach.js";

// Le besoin de munitions de `unit` : null (aucun, une unité sans munitions
// à manquer, ou TUNING.supply.enabled faux), "low" ou "critical".
export function supplyNeed(content, unit) {
  const max = content.units[unit.type].ammo;
  if (max === 0 || !TUNING.supply.enabled) return null;
  if (unit.ammo === 0) return "critical";
  return unit.ammo <= TUNING.supply.low * max ? "low" : null;
}

// `unit` ne peut-elle plus rien ? Sa jauge vide, et aucune arme qui tire
// sans munitions : seule l'arme secondaire n'en coûte pas (doc/rules.md).
export function stranded(content, unit) {
  return supplyNeed(content, unit) === "critical" && !content.units[unit.type].weapons.secondary;
}

// Les cases où `unit` serait réapprovisionnée au début d'un prochain tour,
// d'après la perception `view` (ai/perception.js), libres (aucune autre
// unité qu'elle connaisse n'y est : elle ne pourrait pas y finir) :
//   une zone à elle ou alliée qui sert sa classe (`recruits` vrai si elle
//   recrute : l'occuper l'en empêche) ;
//   une case à côté (jamais en diagonale) d'une unité de sa faction ou
//   alliée qui la sert.
// `units` : les unités de sa faction où elles sont maintenant (celles de la
// perception par défaut ; ai/move.js donne celles du tour en cours, qui
// ont peut-être bougé).
// -> [{ x, y, recruits }], dans l'ordre de lecture, sans doublon.
export function supplyCells(content, view, unit, units = view.units) {
  const unitClass = content.units[unit.type].class;
  const friends = [...units, ...view.allies].filter((other) => other.id !== unit.id);
  const occupied = new Set([...friends, ...view.known].map((other) => other.y * view.width + other.x));
  const cells = new Map();
  const add = (x, y, recruits) => {
    const key = y * view.width + x;
    if (!occupied.has(key) && !cells.has(key)) cells.set(key, { x, y, recruits });
  };
  for (const { zone, side } of view.zones) {
    if ((side === "mine" || side === "allied") && content.zones[zone.type].resupplies.includes(unitClass)) {
      add(zone.x, zone.y, content.zones[zone.type].recruits.length > 0);
    }
  }
  for (const supplier of friends) {
    if (!content.units[supplier.type].resupplies.includes(unitClass)) continue;
    for (const next of gridNeighbors(supplier.y * view.width + supplier.x, view.width, view.height)) {
      add(next % view.width, Math.floor(next / view.width), false);
    }
  }
  return [...cells.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

// La source vers laquelle va une unité à court (le rôle "resupply") : celle
// qu'elle atteint au plus tôt, une zone qui recrute en DERNIER RECOURS
// seulement (ai/clear.js ; TUNING.clearZones faux : elle compte
// TUNING.supply.recruitDelay tours de plus) ; puis la moins chère en mouvement, puis l'ordre de
// lecture. Une seule, pour que deux unités à court ne visent pas la même :
// `taken`, les cases (y * largeur + x) déjà prises par d'autres.
// -> { goal: { x, y }, turns }, ou null : aucune source libre à sa portée.
export function supplyGoal(content, view, unit, taken = new Set()) {
  const field = view.fields.get(unit.id);
  const ranked = supplyCells(content, view, unit)
    .filter((cell) => !taken.has(cell.y * view.width + cell.x))
    .map((cell) => ({ cell, turns: turnsAt(field, cell.x, cell.y), points: field.points[cell.y * field.width + cell.x] }))
    .filter(({ turns }) => turns !== Infinity)
    .map((entry) => ({ ...entry, rank: entry.turns + (entry.cell.recruits ? TUNING.supply.recruitDelay : 0) }))
    .sort((a, b) => (TUNING.clearZones ? a.cell.recruits - b.cell.recruits : 0) || a.rank - b.rank || a.points - b.points);
  if (ranked.length === 0) return null;
  const { cell, turns } = ranked[0];
  return { goal: { x: cell.x, y: cell.y }, turns };
}

// `type` est-il une unité de SOUTIEN : elle réapprovisionne d'autres
// classes, et n'a pas d'arme principale (le génie, le remorqueur, le
// porte-avions) ? Son rôle est d'aller au-devant des unités à court (le
// rôle "supply", ai/assign.js). Un croiseur, qui réapprovisionne les
// hélicoptères, se bat d'abord.
export function isSupplier(content, type) {
  const unitType = content.units[type];
  return unitType.resupplies.length > 0 && !unitType.weapons.primary;
}

// L'unité que va servir l'unité de soutien `supplier`, d'après la
// perception `view` : une des siennes ou une alliée qu'elle voit, qui a des
// munitions à manquer d'une classe qu'elle sert, et n'est pas déjà sur une
// zone qui la sert ; ni une que sert déjà une autre (`served`, des ids).
// La meilleure valeur (ai/forces.js) × urgence ÷ tours pour venir à côté
// d'elle, l'urgence valant TUNING.supply.follow (pleine : la suivre, pour
// être là quand il faudra) plus TUNING.supply.urgency × la part de sa
// jauge qui manque. `value(unit)` : la valeur d'une unité. -> { unit,
// turns }, ou null : personne à servir à sa portée.
export function supplyTarget(content, view, supplier, value, served = new Set()) {
  const serves = content.units[supplier.type].resupplies;
  const field = view.fields.get(supplier.id);
  const onSource = (unit) =>
    view.zones.some(
      ({ zone, side }) => (side === "mine" || side === "allied") && zone.x === unit.x && zone.y === unit.y && content.zones[zone.type].resupplies.includes(content.units[unit.type].class)
    );
  let best = null;
  for (const unit of [...view.units, ...view.allies]) {
    const type = content.units[unit.type];
    if (unit.id === supplier.id || served.has(unit.id) || type.ammo === 0 || !serves.includes(type.class) || onSource(unit)) continue;
    const turns = turnsNear(field, unit.x, unit.y);
    if (turns === Infinity) continue;
    const urgency = TUNING.supply.follow + TUNING.supply.urgency * (1 - unit.ammo / type.ammo);
    const score = (value(unit) * urgency) / Math.max(1, turns);
    if (best === null || score > best.score) best = { unit, turns, score };
  }
  return best === null ? null : { unit: best.unit, turns: best.turns };
}
