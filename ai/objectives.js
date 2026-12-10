// LES OBJECTIFS — ce que la faction pourrait viser ce tour-ci, chacun noté
// (doc/ai.md/"Les objectifs"). Rien n'est encore joué : ces notes sont ce
// que l'affectation des unités lira, et ce que dit le journal. Trois sortes :
//   capture : prendre une zone neutre ou ennemie ;
//   defend  : garder une de ses zones qu'un ennemi peut atteindre ;
//   destroy : détruire une unité ennemie qu'elle voit et peut frapper.
// Toute note part de ce que vaut la cible (une zone : ai/objectives.js/
// zoneWorth ; une unité : ai/forces.js/unitValue), puis la pèse par les
// forces en présence, en tours (ai/reach.js), jamais au-delà de
// TUNING.horizon.

import { TUNING } from "./tuning.js";
import { unitValue, canDamage, threatFactor } from "./forces.js";
import { turnsAt, turnsNear, strikeTurns } from "./reach.js";
import { distance } from "../core/combat.js";

// Ce que vaut une zone : son quartier général, son recrutement, sa
// production (TUNING.worth).
export function zoneWorth(content, zone) {
  const type = content.zones[zone.type];
  const { worth } = TUNING;
  return (type.headquarters ? worth.headquarters : 0) + (type.recruits.length > 0 ? worth.recruiting : 0) + type.production * worth.perProduction;
}

// La part d'une force A face à une force B : 1 sans B, 0 sans A.
export function balance(mine, theirs) {
  return theirs === 0 ? 1 : mine / (mine + theirs);
}

// Les objectifs de la faction, d'après sa perception (ai/perception.js),
// des mieux notés aux moins bien notés (à égalité : la sorte, dans l'ordre
// capture, defend, destroy, puis l'ordre de lecture de la cible). Chacun :
//   { kind, x, y, score, worth, ...ses détails }, ceux de chaque sorte
//   ci-dessous. Une note de 0 reste dans la liste : le journal dit pourquoi.
export function objectivesOf(content, view) {
  const all = [...captureObjectives(content, view), ...defendObjectives(content, view), ...destroyObjectives(content, view)];
  const kinds = ["capture", "defend", "destroy"];
  return all.sort((a, b) => b.score - a.score || kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.y - b.y || a.x - b.x);
}

// La force d'unités autour de (x, y) : leur valeur, divisée par les tours
// qu'il leur faut (au moins 1), pour celles qui y sont en TUNING.horizon
// tours au plus. `turnsOf(unit)` : ces tours ; `weightOf(unit)` : un
// facteur de plus (1 par défaut). -> { force, units: [{ unit, turns }] }.
function forceAround(content, units, turnsOf, weightOf = () => 1) {
  let force = 0;
  const counted = [];
  for (const unit of units) {
    const turns = turnsOf(unit);
    const weight = weightOf(unit);
    if (turns > TUNING.horizon || weight === 0) continue;
    force += (unitValue(content, unit) * weight) / Math.max(1, turns);
    counted.push({ unit, turns });
  }
  return { force, units: counted };
}

// Capturer : chaque zone neutre ou ennemie qui vaut quelque chose.
//   territory : sa place entre les deux bases, 0 sur la mienne, 1 sur celle
//               de l'ennemi (en pas, sa base inconnue : à la mesure de la
//               carte) ; elle coûte jusqu'à TUNING.territory de sa valeur ;
//   capturer  : mon unité qui capture la plus proche, { unit, turns }, ou
//               null (aucune n'y arrive : il faudra un transport) ;
//   opposition: la force ennemie qui peut frapper ce capteur sur la zone,
//               pesée par ses menaces ; support : ma force qui peut venir
//               sur elle ou à côté ;
//   score     : valeur × territoire, réduite par la route du capteur
//               (TUNING.delay) et selon le rapport des forces
//               (TUNING.opposition) ; 0 sans capteur.
function captureObjectives(content, view) {
  const objectives = [];
  for (const { zone, side } of view.zones) {
    if (side !== "neutral" && side !== "enemy") continue;
    const worth = zoneWorth(content, zone);
    if (worth === 0) continue;
    const territory = territoryOf(view, zone);
    const base = worth * (1 - TUNING.territory * territory);
    const turnsTo = (unit) => turnsAt(view.fields.get(unit.id), zone.x, zone.y);
    let capturer = null;
    for (const unit of view.units) {
      if (!content.units[unit.type].capture) continue;
      const turns = turnsTo(unit);
      if (turns !== Infinity && (capturer === null || turns < capturer.turns)) capturer = { unit, turns };
    }
    const objective = { kind: "capture", x: zone.x, y: zone.y, zone, side, worth, territory, capturer, opposition: null, support: null, score: 0 };
    if (capturer !== null) {
      const subject = capturer.unit.type;
      const opposition = forceAround(content, view.known, (enemy) => strikeTurns(content, view.fields.get(enemy.id), zone.x, zone.y, subject, view.factionId), (enemy) => threatFactor(content, enemy.type, subject));
      const support = forceAround(content, view.units.filter((unit) => unit !== capturer.unit), (unit) => turnsNear(view.fields.get(unit.id), zone.x, zone.y));
      objective.opposition = opposition;
      objective.support = support;
      const route = 1 / (1 + TUNING.delay * Math.max(0, capturer.turns - 1));
      objective.score = base * route * (1 - TUNING.opposition * (1 - balance(support.force, opposition.force)));
    }
    objectives.push(objective);
  }
  return objectives;
}

// La place d'une case entre ma base et celle de l'ennemi : 0 sur la mienne,
// 1 sur la sienne. Sa base inconnue, ma distance rapportée à la mesure de
// la carte ; la mienne aussi, 0.5.
function territoryOf(view, cell) {
  const mine = view.home.center;
  const theirs = view.enemyHome.center;
  if (mine === null) return 0.5;
  const fromMine = distance(mine, cell);
  if (theirs === null) return Math.min(1, fromMine / (view.width + view.height));
  const fromTheirs = distance(theirs, cell);
  return fromMine + fromTheirs === 0 ? 0 : fromMine / (fromMine + fromTheirs);
}

// Défendre : chaque zone à moi qu'une unité ennemie peut atteindre, elle
// ou une case voisine.
//   pressure : la somme, sur ces ennemis, de leur poids (TUNING.pressure :
//              une unité qui capture pèse plus) divisé par le carré de
//              leurs tours ;
//   score    : la valeur de la zone, à proportion de la pression (au plus
//              la valeur entière).
function defendObjectives(content, view) {
  const objectives = [];
  for (const { zone, side } of view.zones) {
    if (side !== "mine") continue;
    const worth = zoneWorth(content, zone);
    let pressure = 0;
    const attackers = [];
    for (const enemy of view.known) {
      const turns = turnsNear(view.fields.get(enemy.id), zone.x, zone.y);
      if (turns > TUNING.horizon) continue;
      const capturer = content.units[enemy.type].capture;
      pressure += (capturer ? TUNING.pressure.capturer : TUNING.pressure.other) / Math.max(1, turns) ** 2;
      attackers.push({ unit: enemy, turns, capturer });
    }
    if (attackers.length === 0) continue;
    objectives.push({ kind: "defend", x: zone.x, y: zone.y, zone, worth, pressure, attackers, score: worth * Math.min(1, pressure) });
  }
  return objectives;
}

// Détruire : chaque unité ennemie VUE que mes unités peuvent frapper (un
// fantôme de la mémoire ne se vise pas ; il compte dans la couverture).
//   strike : ma force qui peut la frapper, pesée par ce qu'elle craint de
//            chacune (ses menaces) ;
//   cover  : la force ennemie qui peut venir à son aide ;
//   score  : sa valeur, à proportion de ma frappe rapportée à ce qu'il
//            faut pour l'abattre (TUNING.killStrike fois sa valeur ; au
//            plus sa valeur entière), puis du rapport des forces : une
//            unité isolée, à portée de ce qu'elle craint, est une proie.
function destroyObjectives(content, view) {
  const objectives = [];
  for (const enemy of view.enemies) {
    const strike = forceAround(
      content,
      view.units.filter((unit) => canDamage(content, unit.type, enemy.type)),
      (unit) => strikeTurns(content, view.fields.get(unit.id), enemy.x, enemy.y, enemy.type, view.factionId),
      (unit) => threatFactor(content, unit.type, enemy.type)
    );
    if (strike.units.length === 0) continue;
    const cover = forceAround(content, view.known.filter((other) => other !== enemy), (other) => turnsAt(view.fields.get(other.id), enemy.x, enemy.y));
    const worth = unitValue(content, enemy);
    const score = worth === 0 ? 0 : worth * Math.min(1, strike.force / (TUNING.killStrike * worth)) * balance(strike.force, cover.force);
    objectives.push({ kind: "destroy", x: enemy.x, y: enemy.y, unit: enemy, worth, strike, cover, score });
  }
  return objectives;
}
