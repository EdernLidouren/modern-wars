// LAISSER LIBRES LES ZONES QUI RECRUTENT — une zone à la faction ou à un
// allié qui recrute ne recrute plus dès qu'une unité y est posée
// (doc/ai.md/"Laisser libres les zones qui recrutent"). Aucune unité n'y
// finit donc son tour, pour aucune raison ordinaire : ni un trajet, ni une
// garde, ni l'abri, ni la réparation, ni un tir. On la traverse, c'est tout.
//
// Deux exceptions, rares :
//   - une unité à sec, que rien d'autre ne peut réapprovisionner
//     (ai/supply.js/supplyGoal) ;
//   - LE BOUCLIER (shieldsOf) : la zone est menacée au prochain tour ennemi,
//     et sa faction n'a pas de quoi y recruter. Une unité posée dessus la
//     protège : c'est elle qu'on vise (doc/rules.md/"Les zones"). Tant
//     qu'elle peut recruter, la recrue, même faible, fait ce bouclier
//     (ai/recruit.js), et l'unité forte va frapper l'attaquant.

import { recruitOptions } from "../core/recruit.js";
import { reachableCells } from "../core/movement.js";
import { unitById } from "../core/game.js";
import { strikeClassTurns, strikeTurns, turnsAt } from "./reach.js";
import { siegeDamage } from "./objectives.js";
import { unitValue } from "./forces.js";
import { TUNING } from "./tuning.js";

// Les cases où ne pas finir son tour (y * largeur + x) : les zones qui
// recrutent, à la faction de `view` (ai/perception.js) ou à un allié.
// TUNING.clearZones faux : les siennes seulement (et un but y mène encore,
// ai/move.js), comme avant, pour le duel.
export function clearCells(content, view) {
  return new Set(
    view.zones
      .filter(({ zone, side }) => (side === "mine" || (TUNING.clearZones && side === "allied")) && content.zones[zone.type].recruits.length > 0)
      .map(({ zone }) => zone.y * view.width + zone.x)
  );
}

// Les ennemis connus qui, dès leur prochain tour, peuvent frapper `zone` ou
// venir la capturer.
export function threatsOn(content, view, zone) {
  return view.known.filter((enemy) => {
    const field = view.fields.get(enemy.id);
    if (content.units[enemy.type].capture && turnsAt(field, zone.x, zone.y) <= 1) return true;
    return siegeDamage(content, enemy, zone) > 0 && strikeClassTurns(content, field, zone.x, zone.y, content.zones[zone.type].class, view.factionId) <= 1;
  });
}

// Les boucliers du tour, d'après les affectations (ai/assign.js) : pour
// chaque zone à la faction qui recrute, menacée (threatsOn), et où elle n'a
// de quoi payer aucune recrue, une unité qui peut s'y poser ce tour-ci et
// ne peut frapper aucune des menaces (sinon, elle frappe : cela vaut mieux).
// Seulement parmi celles qui gardent ou soutiennent : on ne retire personne
// d'une alerte ni d'une capture. La plus solide, puis l'id. Map id d'unité
// -> la case de la zone.
export function shieldsOf(state, content, view, assignments, rules) {
  const shields = new Map();
  if (!TUNING.clearZones) return shields;
  const funds = state.factions.find((faction) => faction.id === view.factionId).funds;
  for (const { zone, side } of view.zones) {
    if (side !== "mine" || content.zones[zone.type].recruits.length === 0) continue;
    const threats = threatsOn(content, view, zone);
    if (threats.length === 0 || cheapestAt(state, content, view, zone) <= funds) continue;
    const able = assignments
      .filter(({ unit, role, objective }) => !shields.has(unit.id) && (role === "defend" || role === "support" || role === "idle" || (role === "escort" && objective.kind === "defend")))
      .map(({ unit }) => unitById(state, unit.id))
      .filter((unit) => unit !== null && unit.status === "ready")
      .filter((unit) => threats.every((threat) => strikeTurns(content, view.fields.get(unit.id), threat.x, threat.y, threat.type, view.factionId) > 1))
      .filter((unit) => reachableCells(state, content, unit.id, rules).some((cell) => cell.x === zone.x && cell.y === zone.y))
      .sort((a, b) => unitValue(content, b) - unitValue(content, a) || a.id - b.id);
    if (able.length > 0) shields.set(able[0].id, { x: zone.x, y: zone.y });
  }
  return shields;
}

// Le prix de la recrue la moins chère de `zone`, sans l'unité qui l'occupe
// peut-être (elle en partira : la question est ce que la faction pourrait
// payer), ou Infinity.
function cheapestAt(state, content, view, zone) {
  const empty = { ...state, units: state.units.filter((unit) => !(unit.faction === view.factionId && unit.x === zone.x && unit.y === zone.y)) };
  const offer = recruitOptions(empty, content, zone.x, zone.y);
  return offer.status === "ok" ? Math.min(...offer.options.map(({ cost }) => cost)) : Infinity;
}
