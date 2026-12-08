// LES GESTES DU TOUR — déplacer une unité, lui faire passer son tour,
// attaquer, finir le tour ;
// et ce qu'une unité peut encore faire (availableActions), que l'interface et
// l'IA proposent sans en refaire les règles.
// Des TRANSACTIONS pures (CLAUDE.md/"Architecture") : chacune prend l'état et
// rend { state, status, ... }. `status` vaut "ok" quand le geste a eu lieu ;
// sinon c'est la raison du REFUS, et `state` est l'état reçu, inchangé (le
// même objet). La vue annonce d'après ce qui a été FAIT, jamais d'après ce
// qu'elle a demandé.
//
// Codes de refus :
//   game_over     : la partie est gagnée (core/game.js/winningTeam), plus
//                   aucun geste n'est joué ;
//   unknown_unit  : aucune unité de cet id ;
//   not_your_turn : l'unité n'est pas de la faction qui joue ;
//   cannot_move   : l'unité s'est déjà déplacée ou a fini son tour ;
//   already_done  : l'unité a déjà fini son tour ;
//   already_passed: l'unité a déjà passé son tour ;
//   same_cell     : la destination est la case de départ (rester sur place
//                   n'est pas un déplacement : la vue passe directement à
//                   l'action, et l'unité garde ses armes « hors
//                   déplacement ») ;
//   unreachable   : la case n'est pas parmi les cases accessibles ;
//   cannot_attack : la cible n'est pas parmi celles que l'unité peut
//                   attaquer de sa case (core/combat.js/attackTargets).

import { unitById, winningTeam, collectIncome } from "./game.js";
import { RULES } from "../config/rules.js";
import { reachableCells } from "./movement.js";
import { forecast, attackTargets } from "./combat.js";

// Déplace l'unité `unitId` jusqu'en (x, y), par le chemin départagé
// (core/movement.js). -> { state, status: "ok", path, stop, revealed } |
// { state, status: <refus> }.
//   path     : les cases traversées, destination comprise, départ exclu ;
//   stop     : pourquoi l'unité s'est arrêtée. Toujours "arrived" tant qu'il
//              n'y a ni brouillard ni furtivité ; viendront "uncovered"
//              (dévoilement), "spotted" (repérage) et "ambushed" (embuscade),
//              qui arrêtent l'unité AVANT sa destination
//              (doc/rules.md/"Événements pendant un déplacement") ;
//   revealed : les ids des unités ennemies révélées en chemin (aucune pour
//              l'instant).
// Le résultat a déjà sa forme finale, pour que la vue n'ait rien à changer
// le jour où ces événements arrivent.
export function moveUnit(state, content, unitId, x, y) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status !== "ready") return { state, status: "cannot_move" };
  if (unit.x === x && unit.y === y) return { state, status: "same_cell" };
  const destination = reachableCells(state, content, unitId).find((cell) => cell.x === x && cell.y === y);
  if (!destination) return { state, status: "unreachable" };

  // Déplacer une unité qui avait passé son tour, c'est changer d'avis : la
  // marque s'efface.
  const next = updateUnit(state, unitId, { x, y, status: "moved", passed: false });
  return { state: next, status: "ok", path: destination.path, stop: "arrived", revealed: [] };
}

// L'unité `unitId` passe son tour (doc/rules.md/"Plateau, actions et
// déplacements") : avant
// ou après un déplacement, tant qu'elle n'a pas fini son tour. Ce n'est PAS
// une action : elle garde ce que son statut lui permet (se déplacer si elle
// ne l'a pas fait, agir), mais ne compte plus parmi les unités qui peuvent
// agir (unitsAbleToAct). Son prochain geste efface la marque.
// -> { state, status }.
export function passUnit(state, unitId) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status === "done") return { state, status: "already_done" };
  if (unit.passed) return { state, status: "already_passed" };
  return { state: updateUnit(state, unitId, { passed: true }), status: "ok" };
}

// L'unité `attackerId` attaque l'unité `targetId` (doc/rules.md/"Combat") :
// elle tire avec sa meilleure arme, puis la cible, si elle survit et le peut,
// riposte. Tout se joue comme la prévision l'a dit (core/combat.js/forecast).
// -> { state, status: "ok", attack, riposte, defeated, winner, turnEnded } |
// { state, status: <refus> }.
//   attack   : { slot, damage, before, after } — l'arme, les dégâts, et
//              l'intégrité de la cible avant et après (0 : neutralisée,
//              retirée de la partie) ;
//   riposte  : la même chose pour la riposte (la cible de la riposte est
//              l'attaquant), ou null ;
//   defeated : les factions qui viennent de perdre, dans l'ordre de jeu ;
//   winner   : l'équipe qui vient de gagner, ou null ;
//   turnEnded: null, ou { newRound } quand la faction qui joue vient de
//              perdre (son attaquant, sa dernière unité, est tombé à la
//              riposte) : son tour s'est fini de lui-même, comme par endTurn.
// Chaque tir coûte ses munitions, riposte comprise. L'attaquant a fini son
// tour, sans marque de tour passé.
export function attackUnit(state, content, attackerId, targetId) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const attacker = unitById(state, attackerId);
  if (!attacker) return { state, status: "unknown_unit" };
  if (attacker.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (attacker.status === "done") return { state, status: "already_done" };
  const plan = forecast(state, content, attackerId, targetId);
  if (!plan) return { state, status: "cannot_attack" };

  const target = unitById(state, targetId);
  const fire = (shooter, slot) => shooter.ammo - content.units[shooter.type].weapons[slot].ammoCost;
  const targetAfter = Math.max(0, target.integrity - plan.damage);
  const attack = { slot: plan.slot, damage: plan.damage, before: target.integrity, after: targetAfter };
  let riposte = null;
  let attackerAfter = attacker.integrity;
  let targetAmmo = target.ammo;
  if (plan.riposte) {
    attackerAfter = Math.max(0, attacker.integrity - plan.riposte.damage);
    riposte = { slot: plan.riposte.slot, damage: plan.riposte.damage, before: attacker.integrity, after: attackerAfter };
    targetAmmo = fire(target, plan.riposte.slot);
  }
  // Les deux unités changées ; une unité à 0 d'intégrité est retirée.
  const units = state.units
    .map((unit) => {
      if (unit.id === attackerId) return { ...unit, status: "done", passed: false, integrity: attackerAfter, ammo: fire(attacker, plan.slot) };
      if (unit.id === targetId) return { ...unit, integrity: targetAfter, ammo: targetAmmo };
      return unit;
    })
    .filter((unit) => unit.integrity > 0);

  // La défaite se vérifie après chaque action (doc/rules.md/"Victoire et
  // défaite") : sans zone de recrutement, une faction sans unité a perdu.
  const defeated = state.factions.filter((faction) => !faction.defeated && !units.some((unit) => unit.faction === faction.id)).map((faction) => faction.id);
  const factions = defeated.length === 0 ? state.factions : state.factions.map((faction) => (defeated.includes(faction.id) ? { ...faction, defeated: true } : faction));
  let next = { ...state, units, factions };
  const winner = winningTeam(next);
  // Une faction qui a perdu ne joue plus : si c'est celle qui joue, son tour
  // passe à la suivante encore en jeu (même quand la partie est finie, pour
  // que la faction courante ne soit jamais une faction vaincue).
  let turnEnded = null;
  if (defeated.includes(state.currentFaction)) {
    const passed = passTurn(next, content, RULES);
    next = passed.state;
    turnEnded = { newRound: passed.newRound };
  }
  return { state: next, status: "ok", attack, riposte, defeated, winner, turnEnded };
}

// La faction qui joue finit son tour : la suivante dans l'ordre de jeu, en
// sautant les factions qui ont perdu, prend la main ; ses unités
// redeviennent prêtes, sans marque de tour passé, et elle touche son revenu
// (core/game.js/collectIncome). Quand l'ordre de jeu
// repart du début, un nouveau tour global commence. Toujours accepté tant
// que la partie continue, même s'il reste des unités prêtes : c'est au joueur
// de décider (la vue peut demander confirmation).
// -> { state, status: "ok", newRound } | { state, status: "game_over" }
// (newRound : un nouveau tour global vient de commencer).
// `rules` : les valeurs des règles (config/rules.js), celles du jeu par
// défaut.
// Viendront ici, dans l'ordre des règles (doc/rules.md/"Déroulement d'un
// tour") : la jauge de capture vidée en fin de tour, puis en début de tour la
// vérification de la défaite (une zone de recrutement prise entre-temps), et,
// après les fonds, les réparations et le réapprovisionnement. Tant qu'une faction ne
// perd que ses unités, et seulement par une attaque, la vérification après
// chaque attaque suffit (une carte qui donnerait une faction sans unité,
// comme celles des vérifications, la laisse simplement jouer des tours
// vides).
export function endTurn(state, content, rules = RULES) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  return { ...passTurn(state, content, rules), status: "ok" };
}

// Le passage de la main, sans condition : partagé par endTurn et par la
// défaite de la faction qui joue. -> { state, newRound }. Suppose qu'au
// moins une faction n'a pas perdu (la validation de l'état le garantit : la
// faction courante n'a jamais perdu, et elle vient d'être marquée si c'est le
// cas, mais une autre reste toujours, puisque l'adversaire de l'attaque a
// survécu ou que sa faction a encore des unités).
function passTurn(state, content, rules) {
  const count = state.factions.length;
  const index = state.factions.findIndex((faction) => faction.id === state.currentFaction);
  let step = 1;
  while (state.factions[(index + step) % count].defeated) step += 1;
  const newRound = index + step >= count;
  const currentFaction = state.factions[(index + step) % count].id;
  const units = state.units.map((unit) =>
    unit.faction === currentFaction && (unit.status !== "ready" || unit.passed) ? { ...unit, status: "ready", passed: false } : unit
  );
  const next = { ...state, units, currentFaction, turn: newRound ? state.turn + 1 : state.turn };
  return { state: collectIncome(next, content, currentFaction, rules), newRound };
}

// Les actions que l'unité `unitId` peut faire MAINTENANT, dans l'ordre où les
// proposer : -> ["move", "attack", "pass"], ou une partie de cette liste, ou
// [] (partie gagnée, unité inconnue, d'une autre faction que celle qui joue,
// ou qui a fini son tour).
//   move   : se déplacer, si l'unité est prête et qu'au moins une case autre
//            que la sienne lui est accessible ;
//   attack : attaquer, si au moins une unité est attaquable de sa case
//            (core/combat.js/attackTargets) ;
//   pass : passer son tour, si elle ne l'a pas déjà passé. Toujours en
//          dernier : c'est le choix de ne rien faire.
// Une unité qui a passé son tour garde ses autres actions : le joueur peut
// changer d'avis.
// Chaque action ajoutée par une étape (attaquer, capturer...) prend sa place
// ici, avec sa condition. La vue en fait un menu ; une action proposée ici
// doit toujours être acceptée par sa transaction.
export function availableActions(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (winningTeam(state) !== null || !unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  const actions = [];
  // La case de départ est toujours accessible (coût 0) : il faut en trouver
  // une SECONDE pour qu'il y ait un déplacement possible.
  if (unit.status === "ready" && reachableCells(state, content, unitId).length > 1) actions.push("move");
  if (attackTargets(state, content, unitId).length > 0) actions.push("attack");
  if (!unit.passed) actions.push("pass");
  return actions;
}

// Les unités de la faction qui joue qui n'ont ni fini ni passé leur tour,
// dans l'ordre des ids : ce qui reste à jouer avant de finir le tour.
export function unitsAbleToAct(state) {
  return state.units.filter((unit) => unit.faction === state.currentFaction && unit.status !== "done" && !unit.passed);
}

// Un nouvel état où l'unité `unitId` a reçu les champs de `changes` ; les
// autres unités sont partagées telles quelles (l'état n'est jamais modifié
// en place, une copie superficielle suffit).
function updateUnit(state, unitId, changes) {
  return { ...state, units: state.units.map((unit) => (unit.id === unitId ? { ...unit, ...changes } : unit)) };
}
