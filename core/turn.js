// LES GESTES DU TOUR — déplacer une unité, lui faire passer son tour, finir
// le tour ;
// et ce qu'une unité peut encore faire (availableActions), que l'interface et
// l'IA proposent sans en refaire les règles.
// Des TRANSACTIONS pures (CLAUDE.md/"Architecture") : chacune prend l'état et
// rend { state, status, ... }. `status` vaut "ok" quand le geste a eu lieu ;
// sinon c'est la raison du REFUS, et `state` est l'état reçu, inchangé (le
// même objet). La vue annonce d'après ce qui a été FAIT, jamais d'après ce
// qu'elle a demandé.
//
// Codes de refus :
//   unknown_unit  : aucune unité de cet id ;
//   not_your_turn : l'unité n'est pas de la faction qui joue ;
//   cannot_move   : l'unité s'est déjà déplacée ou a fini son tour ;
//   already_done  : l'unité a déjà fini son tour ;
//   already_passed: l'unité a déjà passé son tour ;
//   same_cell     : la destination est la case de départ (rester sur place
//                   n'est pas un déplacement : la vue passe directement à
//                   l'action, et l'unité garde ses armes « hors
//                   déplacement ») ;
//   unreachable   : la case n'est pas parmi les cases accessibles.

import { unitById } from "./game.js";
import { reachableCells } from "./movement.js";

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
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status === "done") return { state, status: "already_done" };
  if (unit.passed) return { state, status: "already_passed" };
  return { state: updateUnit(state, unitId, { passed: true }), status: "ok" };
}

// La faction qui joue finit son tour : la suivante dans l'ordre de jeu prend
// la main, et ses unités redeviennent prêtes, sans marque de tour passé. Après la dernière faction, un
// nouveau tour global commence. Toujours accepté, même s'il reste des unités
// prêtes : c'est au joueur de décider (la vue peut demander confirmation).
// -> { state, status: "ok", newRound } (newRound : un nouveau tour global
// vient de commencer).
// Viendront ici, dans l'ordre des règles (doc/rules.md/"Déroulement d'un
// tour") : la jauge de capture vidée en fin de tour, les factions vaincues
// sautées, puis en début de tour les fonds, les réparations et le
// réapprovisionnement.
export function endTurn(state) {
  const index = state.factions.findIndex((faction) => faction.id === state.currentFaction);
  const nextIndex = (index + 1) % state.factions.length;
  const newRound = nextIndex === 0;
  const currentFaction = state.factions[nextIndex].id;
  const units = state.units.map((unit) =>
    unit.faction === currentFaction && (unit.status !== "ready" || unit.passed) ? { ...unit, status: "ready", passed: false } : unit
  );
  return {
    state: { ...state, units, currentFaction, turn: newRound ? state.turn + 1 : state.turn },
    status: "ok",
    newRound,
  };
}

// Les actions que l'unité `unitId` peut faire MAINTENANT, dans l'ordre où les
// proposer : -> ["move", "pass"], ou une partie de cette liste, ou [] (unité
// inconnue, d'une autre faction que celle qui joue, ou qui a fini son tour).
//   move : se déplacer, si l'unité est prête et qu'au moins une case autre
//          que la sienne lui est accessible ;
//   pass : passer son tour, si elle ne l'a pas déjà passé. Toujours en
//          dernier : c'est le choix de ne rien faire.
// Une unité qui a passé son tour garde ses autres actions : le joueur peut
// changer d'avis.
// Chaque action ajoutée par une étape (attaquer, capturer...) prend sa place
// ici, avec sa condition. La vue en fait un menu ; une action proposée ici
// doit toujours être acceptée par sa transaction.
export function availableActions(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (!unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  const actions = [];
  // La case de départ est toujours accessible (coût 0) : il faut en trouver
  // une SECONDE pour qu'il y ait un déplacement possible.
  if (unit.status === "ready" && reachableCells(state, content, unitId).length > 1) actions.push("move");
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
