// L'ATTAQUE — la meilleure attaque d'une unité ce tour-ci (doc/ai.md/
// "L'attaque") : quelle cible, depuis quelle case, et ce qu'elle vaut.
// Chaque essai passe par la prévision exacte du core (core/combat.js/
// forecast), celle que le joueur entend avant de frapper : l'IA n'en sait
// pas plus que lui. L'unité y est posée sur une copie de l'état, qui ne sert
// qu'à prévoir : le geste, lui, passe par moveUnit et attackUnit.
//
// La valeur d'une attaque, en part de coût (TUNING.attack) : les dégâts
// infligés rapportés au coût de la cible (un bonus si elle est détruite),
// moins la riposte rapportée au coût de l'attaquant. Frapper l'unité qui
// capture une zone en alerte vaut en plus une part de la zone
// (alertBonus). À valeur égale, la case la moins exposée aux ennemis qui
// pourront la frapper au tour suivant.

import { TUNING } from "./tuning.js";
import { threatFactor } from "./forces.js";
import { strikeTurns } from "./reach.js";
import { forecast, distance } from "../core/combat.js";
import { unitById } from "../core/game.js";

// La meilleure attaque de `unit` (à la faction qui joue) depuis l'une des
// cases `cells` ([{ x, y, cost }], sa propre case comprise, à coût 0), sur
// les ennemis que voit sa faction (`view`, ai/perception.js), ou null s'il
// n'y en a aucune qui vaille. `allow(target, cell)` : un filtre, pour un
// rôle qui n'autorise pas toutes les attaques (ai/turn.js) ; `bonus(target,
// plan)` : ce qu'une attaque vaut en plus (alertBonus).
// -> { to, target, forecast, gain, loss, value, exposure } : `to` la case
// d'où frapper, `target` l'unité visée (telle qu'avant), `forecast` la
// prévision du core.
export function bestAttack(state, content, unit, cells, view, allow = () => true, bonus = () => 0) {
  const weapons = Object.values(content.units[unit.type].weapons);
  if (weapons.length === 0) return null;
  const reach = Math.max(...weapons.map((weapon) => weapon.maxRange));
  const targets = view.enemies.map((enemy) => unitById(state, enemy.id)).filter((enemy) => enemy !== null);
  let best = null;
  for (const cell of cells) {
    const near = targets.filter((target) => distance(cell, target) <= reach);
    if (near.length === 0) continue;
    const moved = cell.x !== unit.x || cell.y !== unit.y;
    const placed = moved ? { ...unit, x: cell.x, y: cell.y, status: "moved", spent: unit.spent + cell.cost } : unit;
    const virtual = moved ? { ...state, units: state.units.map((other) => (other.id === unit.id ? placed : other)) } : state;
    let exposure = null;
    for (const target of near) {
      if (!allow(target, cell)) continue;
      const plan = forecast(virtual, content, unit.id, target.id);
      if (!plan || plan.damage < TUNING.attack.minDamage) continue;
      const targetCost = content.units[target.type].cost ?? 0;
      const ownCost = content.units[unit.type].cost ?? 0;
      const gain =
        (targetCost * Math.min(plan.damage, target.integrity)) / 100 + (plan.lethal ? (TUNING.attack.lethal * targetCost * target.integrity) / 100 : 0) + bonus(target, plan);
      const loss = plan.riposte ? (ownCost * Math.min(plan.riposte.damage, unit.integrity)) / 100 : 0;
      const value = gain - TUNING.attack.riposte * loss;
      if (value <= 0) continue;
      exposure ??= exposureAt(content, view, state, cell, unit.type);
      const option = { to: { x: cell.x, y: cell.y }, cost: cell.cost, target, forecast: plan, gain, loss, value, exposure };
      if (best === null || better(option, best)) best = option;
    }
  }
  return best;
}

// Ce que vaut en plus une attaque sur l'unité qui capture une zone en
// alerte (ai/objectives.js) : chaque point de dégâts lui ôte un point de
// capture, la détruire vide la jauge. TUNING.alert.strike × la valeur de
// la zone × sa proximité de ma base, à proportion des dégâts.
// `objectives` : les objectifs de la faction. -> bonus(target, plan).
export function alertBonus(objectives) {
  const alerts = new Map(objectives.filter((objective) => objective.kind === "alert").map((alert) => [alert.capturer.id, alert]));
  return (target, plan) => {
    const alert = alerts.get(target.id);
    if (alert === undefined) return 0;
    return (TUNING.alert.strike * alert.worth * alert.proximity * Math.min(plan.damage, target.integrity)) / 100;
  };
}

// L'ordre des attaques : la valeur, puis la case la moins exposée, la moins
// chère à atteindre, la cible d'id le plus petit, l'ordre de lecture.
function better(a, b) {
  if (a.value !== b.value) return a.value > b.value;
  if (a.exposure !== b.exposure) return a.exposure < b.exposure;
  if (a.cost !== b.cost) return a.cost < b.cost;
  if (a.target.id !== b.target.id) return a.target.id < b.target.id;
  return a.to.y * 1000 + a.to.x < b.to.y * 1000 + b.to.x;
}

// Ce qui pourra frapper une unité de type `unitType` posée en `cell` au
// prochain tour ennemi : la somme des valeurs des ennemis connus qui le
// peuvent, pesées par ce qu'elle craint d'eux (ai/forces.js). Un ennemi vu,
// tel qu'il est maintenant (encore en vie, peut-être abîmé ce tour) ; un
// fantôme, tel qu'au dernier regard.
export function exposureAt(content, view, state, cell, unitType) {
  let exposure = 0;
  for (const enemy of view.known) {
    const alive = enemy.remembered ? enemy : unitById(state, enemy.id);
    if (alive === null) continue;
    if (strikeTurns(content, view.fields.get(enemy.id), cell.x, cell.y, unitType, view.factionId) > 1) continue;
    exposure += ((content.units[alive.type].cost ?? 0) * alive.integrity * threatFactor(content, alive.type, unitType)) / 100;
  }
  return exposure;
}
