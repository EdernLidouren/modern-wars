// LE TOUR D'UNE FACTION DE L'ORDINATEUR — ce que l'IA joue, avant que
// ai/index.js ne finisse son tour. C'est ICI que l'IA décide, par les gestes
// du core (core/turn.js), comme un joueur, et jamais en écrivant l'état
// elle-même (doc/ai.md).
//
// Elle pense une fois, au début du tour (ai/journal.js/thinkOf : perception,
// craintes, objectifs, affectations), puis joue en trois temps. D'abord,
// chaque formation de destruction en marche décide si elle ATTEND au bord
// de la portée de sa cible (holdsOf) : tant qu'un de ses membres est à plus
// d'un tour de pouvoir la frapper, ceux qui ne la frappent pas ce tour-ci
// ne finissent pas à sa portée. Quand tous en sont à un tour, ils y entrent
// ensemble : la cible n'en frappe qu'un, tous la frappent ensuite. Une
// unité qui peut frapper frappe : le premier coup vaut le plus.
//   0. ÉCLAIRER (TUNING.scoutFirst) : dans le brouillard, les patrouilles
//      (ai/assign.js : une garnison gardée par un type qui voit loin) qui
//      n'ont aucune attaque en vue vont d'abord à leur poste ; puis la faction regarde à
//      nouveau ce qu'elle voit, et ce qu'elles ont révélé devient une cible
//      pour les attaques. Seules les cibles changent : le reste du plan
//      tient (un joueur fait pareil : il éclaire, puis tire) ;
//   1. les attaques : à chaque fois la meilleure de toutes ses unités
//      (ai/attack.js), puis on recommence, la cible ayant changé ; une unité
//      qui peut capturer ce tour-ci capture plutôt, une garde ne frappe que
//      depuis la zone qu'elle garde, ou l'un des ennemis qui la menacent, une
//      unité appelée par une alerte, que les ennemis autour de la zone ;
//      frapper le capteur d'une zone en alerte vaut plus ; une zone ennemie
//      ne se frappe que pour un siège de sa formation, pour la raser ce
//      tour-ci ou pour achever une capture (ai/attack.js/zoneValue) ;
//   2. les autres unités, dans l'ordre des affectations : chacune se déplace
//      vers ses buts à l'abri, ou va se faire réparer ou se réapprovisionner
//      (ai/move.js), puis capture ; les unités de soutien en dernier, à côté
//      de là où ont fini celles qu'elles servent ; une formation en marche au pas de son plus lent, qui joue
//      d'abord : les autres ne finissent pas plus de TUNING.formations.leash
//      pas plus près du but que lui si elle est sur la zone
//      qu'elle doit prendre.
//   3. le recrutement, sur ses zones libérées (ai/recruit.js).
// Enfin, elle note dans son carnet ce qu'elle voit au bout de ses gestes et
// ses affectations (ai/memory.js), par le geste core/turn.js/writeNotes.

import { unitById, areAllied } from "../core/game.js";
import { visibleUnits } from "../core/visibility.js";
import { distance } from "../core/combat.js";
import { TUNING, withFactors } from "./tuning.js";
import { effectsOf } from "./posture.js";
import { temperFactors } from "./temper.js";
import { moveUnit, captureZone, attackUnit, attackZone, recruitUnit, writeNotes } from "../core/turn.js";
import { captureForecast } from "../core/capture.js";
import { reachableCells } from "../core/movement.js";
import { strikeTurns } from "./reach.js";
import { unitValue } from "./forces.js";
import { thinkOf } from "./journal.js";
import { destinationOf } from "./move.js";
import { bestAttack, bestZoneAttack, zoneValue, alertBonus, strikeDamages, focusBonus } from "./attack.js";
import { zoneWorth } from "./objectives.js";
import { updateMemory } from "./memory.js";
import { recruitTurn } from "./recruit.js";
import { around } from "./assign.js";
import { clearCells, shieldsOf } from "./clear.js";
import { snatchOf } from "./snatch.js";

// Les gestes de la faction qui joue (`state.currentFaction`), à partir de
// `state`. `rules` : les valeurs des règles (config/rules.js).
// -> { state, thought, actions, defeated } : l'état après ses gestes, son
// tour pas encore fini (ou fini de lui-même, si elle a perdu) ; ce qu'elle a
// pensé (thinkOf) ; les factions que ses gestes ont éliminées, dans l'ordre ;
// ses gestes, dans l'ordre :
//   { kind: "move", unit, to, stop, reason } : `unit` telle qu'avant,
//                                         `stop` comme moveUnit le dit,
//                                         `reason` pourquoi là : "attack",
//                                         ou celle de ai/move.js ;
//   { kind: "attack", unit, target, attack, riposte, focus } : `unit` et
//                                         `target` telles qu'avant le tir,
//                                         `attack` et `riposte` comme
//                                         attackUnit les dit, `focus` vrai
//                                         si elle frappe pour achever la
//                                         cible à plusieurs ;
//   { kind: "zoneAttack", unit, zone, attack, why } : `unit` et `zone`
//                                         telles qu'avant le tir, `attack`
//                                         comme attackZone le dit, `why`
//                                         le cas qui l'a permis
//                                         (ai/attack.js/zoneValue) ;
//   { kind: "capture", unit, zone, progress, threshold, complete } ;
//   { kind: "snatch", unit, zone, safety } : elle renonce à ce qu'elle
//                                         visait pour `zone`, qui s'offre
//                                         maintenant (ai/snatch.js) ;
//   { kind: "recruit", zone, type, cost, need, needs, breakdown, unitId } et
//   { kind: "save", zone, type, cost, funds, income, needs, breakdown } :
//                                         ai/recruit.js ;
//   { kind: "refused", unit, gesture, status } : un geste que le core a
//                                         refusé, une décision à revoir (un
//                                         recrutement refusé porte `zone` et
//                                         `type` au lieu de `unit`).
export function playFactionTurn(state, content, rules) {
  const thought = thinkOf(state, content, state.currentFaction, rules);
  // Ses gestes se jouent sous son tempérament et sa posture, comme sa
  // réflexion.
  return withFactors(temperFactors(thought.temper), () => withFactors(effectsOf(thought.posture), () => playThought(state, content, rules, thought)));
}

// Les gestes d'un tour, d'après ce que la faction a pensé (`thought`).
function playThought(state, content, rules, thought) {
  const factionId = state.currentFaction;
  const actions = [];
  const defeated = [];
  let current = state;
  // La partie est finie, ou la faction a perdu (son tour s'est fini de
  // lui-même) : plus aucun geste.
  let over = false;
  const after = (result) => {
    defeated.push(...(result.defeated ?? []));
    if (result.winner || result.turnEnded) over = true;
  };

  // Déplacer `unit` en `to` : vrai si elle y est arrivée.
  const move = (unit, to, reason = "attack") => {
    const result = moveUnit(current, content, unit.id, to.x, to.y, rules);
    if (result.status !== "ok") {
      actions.push({ kind: "refused", unit, gesture: "move", status: result.status });
      return false;
    }
    current = result.state;
    actions.push({ kind: "move", unit, to: { x: to.x, y: to.y }, stop: result.stop, reason });
    after(result);
    const moved = unitById(current, unit.id);
    return moved !== null && moved.x === to.x && moved.y === to.y;
  };

  // 0. Qui bloque un QG en alerte rouge, qui fait bouclier à une zone qui
  // recrute, menacée et sans de quoi recruter (ai/clear.js), et les
  // formations qui attendent au bord de la portée de leur cible.
  const blockers = new Map([...shieldsOf(current, content, thought.view, thought.assignments, rules), ...blockersOf(current, content, thought, rules)]);
  const plan = thought.assignments.map((assignment) =>
    blockers.has(assignment.unit.id) ? { ...assignment, block: true, goals: [blockers.get(assignment.unit.id)] } : assignment
  );
  const holds = holdsOf(current, content, thought);
  for (const hold of holds.values()) actions.push({ kind: "hold", objective: hold.objective, waiting: hold.waiting });
  const heldBy = new Map(plan.filter(({ formation }) => holds.has(formation)).map(({ unit, formation }) => [unit.id, holds.get(formation)]));

  // Le déplacement d'une unité vers ses buts, au mieux (ai/move.js).
  // Sous la posture du secteur de son objectif (ses facteurs `shift`,
  // ai/posture.js/sectorObjectives) : l'abri d'une défense, ou d'une attaque.
  const moveOn = (unit, { role, goals: planned, formation, objective, target, block }) => withFactors(objective?.shift ?? {}, () => {
    const hold = heldBy.get(unit.id);
    // Une unité de soutien joue en dernier : elle vise les cases à côté de
    // l'unité qu'elle sert, là où celle-ci a fini (ou plus rien, détruite).
    const served = role === "supply" ? unitById(current, target) : undefined;
    const goals = served === undefined ? planned : served === null ? [] : around(thought.view, served);
    // Attendre hors de portée de la cible : les cases d'où elle frapperait
    // l'unité au tour suivant.
    const avoid = hold === undefined ? null : (cell) => strikeTurns(content, hold.field, cell.x, cell.y, unit.type, factionId) <= 1;
    const to = unit.status === "ready" ? destinationOf(current, content, unit, goals, thought.view, rules, role, block ? null : leashOf(unit, formation), avoid, block === true) : null;
    if (to !== null) move(unit, to, to.reason);
  });
  const paces = new Map(thought.formations.filter((formation) => formation.pace !== null).map((formation) => [formation.key, formation.pace]));
  const vanguards = new Map(thought.formations.filter((formation) => formation.vanguard).map((formation) => [formation.key, formation.vanguard]));
  // La laisse d'un membre d'une formation en marche, d'après où est son plus
  // lent maintenant (il a joué avant lui), ou null.
  const leashOf = (unit, formationKey) => {
    const pace = paces.get(formationKey);
    const van = vanguards.get(formationKey);
    if (pace !== undefined && van !== undefined) return vanLeashOf(unit, pace, van);
    if (pace === undefined || pace.tail === unit.id) return null;
    const tail = unitById(current, pace.tail);
    return tail === null ? null : { to: pace.to, min: distance(tail, pace.to) - TUNING.formations.leash };
  };

  // La tête d'une capture de zone ennemie ne se bat pas devant ses escortes
  // (TUNING.vanguard.behind) : sans cela, l'attaque, qui vient avant la
  // marche, l'en tirait, et elle y mourait. Sauf pour détruire. Les cases d'où elle peut
  // frapper : pas plus près de la zone qu'un pas derrière la plus avancée.
  const trailing = new Map(
    thought.formations
      .filter((formation) => TUNING.vanguard.play && TUNING.vanguard.behind && formation.kind === "capture" && formation.objective.side === "enemy" && formation.members.length > 1)
      .map((formation) => [formation.members[0].unit.id, formation])
  );
  const rear = (unit, cells) => {
    const formation = trailing.get(unit.id);
    if (formation === undefined) return cells;
    const escorts = formation.members.slice(1).map((member) => unitById(current, member.unit.id)).filter((escort) => escort !== null);
    if (escorts.length === 0) return cells;
    const front = Math.min(...escorts.map((escort) => distance(escort, formation.objective)));
    return cells.filter((cell) => distance(cell, formation.objective) > front);
  };

  // La laisse dans une avant-garde (ai/assign.js/vanguardOf) : la tête ne
  // finit pas plus près de la zone que l'escorte la plus avancée, d'un pas
  // au moins, sauf si elle saute dessus ; une escorte ne devance pas la
  // tête de plus de `ahead` pas, ni la plus lente de plus de la laisse
  // ordinaire. Une escorte qui se retire n'en a pas.
  const vanLeashOf = (unit, { tail, to }, { lead, escorts, mending, jump, ahead }) => {
    if (mending.some((other) => other.id === unit.id)) return null;
    const steps = (id) => {
      const other = unitById(current, id);
      return other === null ? null : distance(other, to);
    };
    if (unit.id === lead) {
      if (jump) return null;
      const front = escorts.map((other) => steps(other.id)).filter((count) => count !== null);
      return front.length === 0 ? null : { to, min: Math.min(...front) + 1 };
    }
    const slowest = unit.id === tail ? null : steps(tail);
    const behind = steps(lead);
    const min = Math.max(slowest === null ? 0 : slowest - TUNING.formations.leash, jump || behind === null ? 0 : behind - ahead);
    return { to, min };
  };

  // 0. Éclairer : les patrouilles sans attaque en vue bougent d'abord, puis
  // les cibles sont ce que la faction voit maintenant.
  let sight = thought.view;
  if (TUNING.scoutFirst && state.fog) {
    const before = new Set(thought.view.enemies.map((enemy) => enemy.id));
    let scouted = false;
    for (const assignment of plan) {
      if (over) break;
      const unit = unitById(current, assignment.unit.id);
      if (!unit || unit.status !== "ready" || !assignment.patrol || assignment.block) continue;
      const cells = attackCells(current, content, unit, assignment, rules, thought.view);
      if (cells.length > 0 && bestAttack(current, content, unit, cells, thought.view, allowedBy(assignment)) !== null) continue;
      moveOn(unit, assignment);
      scouted = true;
    }
    if (scouted && !over) {
      const enemies = visibleUnits(current, content, factionId).filter((unit) => !areAllied(current, unit.faction, factionId));
      const revealed = enemies.filter((enemy) => !before.has(enemy.id));
      if (revealed.length > 0) actions.push({ kind: "spotted", revealed });
      sight = { ...thought.view, enemies };
    }
  }

  // 1. Les attaques. Une unité dont le déplacement a tourné court ne
  // retente pas sa chance ce tour-ci.
  const tried = new Set();
  const bonus = alertBonus(thought.objectives);
  // Les unités d'une formation de siège (sa tête et ses escortes), et
  // l'objectif qu'elles servent.
  const sieges = new Map(plan.filter(({ objective, role }) => objective?.kind === "siege" && role !== "support").map(({ unit, objective }) => [unit.id, objective]));
  const worthOf = (zone) => zoneWorth(content, zone);
  while (!over) {
    // Qui peut encore frapper, d'où, et quels dégâts sur chaque cible : de
    // quoi savoir quelles cibles s'achèvent à plusieurs (focusBonus).
    const strikers = [];
    for (const assignment of plan) {
      const unit = unitById(current, assignment.unit.id);
      if (!unit || unit.status === "done" || tried.has(unit.id)) continue;
      // Une zone à saisir vaut mieux qu'un coup : elle la prendra (2.).
      if (snatchOf(current, content, thought.view, unit, assignment, plan, rules) !== null) continue;
      const cells = attackCells(current, content, unit, assignment, rules, sight);
      if (cells.length === 0) continue;
      strikers.push({ unit, assignment, cells });
    }
    const damages = new Map(
      strikers.map(({ unit, assignment, cells }) => [unit.id, strikeDamages(current, content, unit, cells, sight, allowedBy(assignment))])
    );
    let chosen = null;
    const valueZone = zoneValue(current, content, sieges, worthOf);
    for (const { unit, assignment, cells } of strikers) {
      const best = (from) => (from.length === 0 ? null : bestAttack(current, content, unit, from, sight, allowedBy(assignment), bonus, focusBonus(content, unit.id, damages)));
      let option = best(cells);
      // Passer devant pour achever, oui : un ennemi détruit ne frappe plus.
      if (option !== null && trailing.has(unit.id) && !option.forecast.lethal) option = best(rear(unit, cells));
      if (option !== null && (chosen === null || option.value > chosen.option.value)) chosen = { unit, option };
      if (!TUNING.siege.play) continue;
      const shot = bestZoneAttack(current, content, unit, cells, sight, valueZone, allowedBy(assignment));
      if (shot !== null && (chosen === null || shot.value > chosen.option.value)) chosen = { unit, option: shot };
    }
    if (chosen === null) break;
    const { unit, option } = chosen;
    tried.add(unit.id);
    if ((option.to.x !== unit.x || option.to.y !== unit.y) && !move(unit, option.to)) continue;
    if (over) break;
    const shooter = unitById(current, unit.id);
    if (option.zone !== undefined) {
      const result = attackZone(current, content, unit.id, option.zone.x, option.zone.y);
      if (result.status !== "ok") {
        actions.push({ kind: "refused", unit: shooter, gesture: "attackZone", status: result.status });
        continue;
      }
      current = result.state;
      actions.push({ kind: "zoneAttack", unit: shooter, zone: result.zone, attack: result.attack, why: option.why });
      after(result);
      continue;
    }
    const result = attackUnit(current, content, unit.id, option.target.id);
    if (result.status !== "ok") {
      actions.push({ kind: "refused", unit: shooter, gesture: "attack", status: result.status });
      continue;
    }
    current = result.state;
    actions.push({ kind: "attack", unit: shooter, target: option.target, attack: result.attack, riposte: result.riposte, focus: option.focus > 0 });
    after(result);
  }

  // 2. Les déplacements et les captures.
  for (const intended of plan) {
    if (over) break;
    const unit = unitById(current, intended.unit.id);
    if (!unit || unit.status === "done") continue;
    // Une autre zone s'offre maintenant (ai/snatch.js) : elle y fonce.
    const prize = snatchOf(current, content, thought.view, unit, intended, plan, rules);
    if (prize !== null) actions.push({ kind: "snatch", unit, zone: prize.zone, safety: prize.safety });
    const assignment = prize === null ? intended : { ...intended, role: "capture", goals: [{ x: prize.zone.x, y: prize.zone.y }], formation: null, objective: null, block: true };
    const { role } = assignment;
    moveOn(unit, assignment);
    if (over) break;
    const moved = unitById(current, unit.id);
    if ((role === "capture" || role === "sneak" || role === "seize" || role === "assault") && moved && moved.status !== "done" && captureForecast(current, content, unit.id) !== null) {
      const result = captureZone(current, content, unit.id);
      if (result.status !== "ok") {
        actions.push({ kind: "refused", unit: moved, gesture: "capture", status: result.status });
        continue;
      }
      current = result.state;
      const { zone, progress, threshold, complete } = result;
      actions.push({ kind: "capture", unit: moved, zone, progress, threshold, complete });
      after(result);
    }
  }
  // 3. Le recrutement.
  if (!over) {
    const recruiting = recruitTurn(current, content, thought.view, thought.objectives, rules, (state, zone, type) => recruitUnit(state, content, zone.x, zone.y, type), thought.formations);
    current = recruiting.state;
    actions.push(...recruiting.actions);
  }

  // Le carnet : ce qu'elle a vu, ses affectations. Seulement si son tour
  // continue (une partie finie, ou une faction qui a perdu, n'écrit plus).
  if (!over && current.currentFaction === factionId) {
    const memory = updateMemory(current, content, factionId, thought.view.memory, thought.assignments, thought.formations, thought.posture, thought.sectors, thought.view.sectors.at, thought.axis?.axis);
    const result = writeNotes(current, memory);
    if (result.status === "ok") current = result.state;
  }
  return { state: current, thought, actions, defeated };
}

// Celles qui bloquent un QG en alerte rouge : pour chacun, parmi les
// unités de sa formation, celle déjà dessus, sinon une qui peut s'y poser
// ce tour-ci, d'après les cases exactes du core (un ennemi ne capture pas
// une zone occupée) ; d'abord une qui ne peut frapper aucune menace (son
// coup serait perdu de toute façon), puis la plus solide (sa valeur), puis
// l'id. Personne si un ennemi s'y tient. Map id d'unité -> la case du QG.
function blockersOf(state, content, thought, rules) {
  const blockers = new Map();
  for (const formation of thought.formations) {
    if (formation.kind !== "red") continue;
    const { x, y } = formation.objective;
    const standing = state.units.find((unit) => unit.x === x && unit.y === y);
    const members = thought.assignments.filter((assignment) => assignment.formation === formation.key);
    if (standing !== undefined) {
      if (members.some((assignment) => assignment.unit.id === standing.id)) blockers.set(standing.id, { x, y });
      continue;
    }
    const able = members
      .map((assignment) => ({ assignment, unit: unitById(state, assignment.unit.id) }))
      .filter(({ unit }) => unit !== null && unit.status === "ready" && reachableCells(state, content, unit.id, rules).some((cell) => cell.x === x && cell.y === y))
      .sort((a, b) => a.assignment.striking - b.assignment.striking || unitValue(content, b.unit) - unitValue(content, a.unit) || a.unit.id - b.unit.id);
    if (able.length > 0) blockers.set(able[0].unit.id, { x, y });
  }
  return blockers;
}

// Les formations de destruction en marche qui attendent au bord de la
// portée de leur cible ce tour-ci. Map clé de formation -> { objective,
// waiting, field } : `waiting` ses membres à plus d'un tour de pouvoir la
// frapper (ses tours pour frapper, au-delà de 2), hors des traînards
// (TUNING.formations.straggler : ils rejoindront en route) ; `field` le
// champ de la cible (où elle frappera au tour suivant). Une cible hors de
// vue, ou personne à attendre : pas d'attente.
function holdsOf(state, content, thought) {
  const holds = new Map();
  if (!TUNING.formations.together) return holds;
  for (const formation of thought.formations) {
    if (formation.kind !== "destroy" || formation.state !== "march") continue;
    const target = unitById(state, formation.objective.unit.id);
    const field = thought.view.fields.get(formation.objective.unit.id);
    if (target === null || field === undefined || !thought.view.enemies.some((enemy) => enemy.id === target.id)) continue;
    const turns = thought.assignments.filter((assignment) => assignment.formation === formation.key).map((assignment) => assignment.turns);
    const fastest = Math.min(...turns);
    const waiting = turns.filter((count) => count > 2 && count <= fastest + TUNING.formations.straggler).length;
    if (waiting > 0 && fastest <= 2) holds.set(formation.key, { objective: formation.objective, waiting, field });
  }
  return holds;
}

// Les cases d'où `unit` peut attaquer, toutes celles que le core lui ouvre
// (la sienne comprise) ; [] si elle ne doit pas attaquer : une unité qui
// peut capturer ce tour-ci capture.
function attackCells(state, content, unit, { role, goals, block, objective }, rules, view) {
  const open = unit.status === "ready" ? reachableCells(state, content, unit.id, rules) : [{ x: unit.x, y: unit.y, cost: 0 }];
  const isGoal = (cell) => goals.some((goal) => goal.x === cell.x && goal.y === cell.y);
  // Celle qui bloque un QG en alerte rouge ne frappe que depuis le QG ; un
  // bouclier, que depuis sa zone.
  if (block) return open.filter(isGoal);
  // Jamais frapper depuis une zone à laisser libre (ai/clear.js) : elle y
  // resterait, et la zone ne recruterait plus ce tour-ci. Déjà dessus, elle
  // n'en tire sans bouger que si elle n'a de coup à porter de nulle part
  // ailleurs (une artillerie, qui ne tire pas après avoir bougé).
  const clear = clearCells(content, view);
  const isHere = (cell) => cell.x === unit.x && cell.y === unit.y;
  const away = open.filter((cell) => !clear.has(cell.y * view.width + cell.x));
  const here = open.filter(isHere);
  const onClear = here.length > 0 && clear.has(unit.y * view.width + unit.x);
  const stays = onClear && (!TUNING.clearZones || bestAttack(state, content, unit, away, view, allowedBy({ role, goals, objective })) === null);
  const reachable = stays ? [...away, ...here] : away;
  if ((role === "capture" || role === "assault") && (captureForecast(state, content, unit.id) !== null || reachable.some(isGoal))) return [];
  // Le capteur discret ne se bat pas : tirer le ferait voir, et le
  // retiendrait ; l'opportuniste non plus, qu'il suive ou saisisse : il est
  // là pour prendre.
  if (role === "sneak" || role === "seize" || role === "follow") return [];
  return reachable;
}

// Les attaques que permet un rôle : toutes, sauf
//   - à une garde, qui ne frappe que depuis la zone qu'elle garde, ou l'un
//     des ennemis qui la menacent (ai/objectives.js, `attackers` de son
//     objectif) : elle ne quitte pas son poste pour une proie sans rapport ;
//   - à une unité de la formation d'une alerte (sa tête ou ses escortes),
//     qui ne frappe que les ennemis autour de la zone : elle vient pour eux.
function allowedBy({ role, goals, objective }) {
  if ((objective?.kind === "alert" || objective?.kind === "red") && role !== "support") {
    const threats = new Set(objective.attackers.map(({ unit }) => unit.id));
    return (target) => threats.has(target.id);
  }
  if (role !== "defend") return () => true;
  const threats = new Set(objective.attackers.map(({ unit }) => unit.id));
  return (target, cell) => threats.has(target.id) || goals.some((goal) => goal.x === cell.x && goal.y === cell.y);
}
