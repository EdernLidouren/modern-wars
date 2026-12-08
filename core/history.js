// L'HISTORIQUE — les évènements marquants de la partie, dans l'ordre
// chronologique, sans doublon : ce qu'un joueur relit pour savoir ce qui
// s'est passé depuis son dernier tour (doc/interface.md/"L'historique").
// Il fait partie de l'état de partie (`state.history`), donc de la
// sauvegarde : une partie reprise en plein tour garde le sien.
//
// Des ÉVÈNEMENTS, jamais des phrases : chaque transaction du tour
// (core/turn.js) ajoute ce qu'elle a FAIT, en données ; la vue en fait du
// texte à l'affichage, dans la langue et avec les préférences du moment. Les
// unités et les zones y sont PHOTOGRAPHIÉES (unitRef, zoneRef) : une unité
// disparue reste nommable, et un numéro réemployé plus tard ne trompe pas.
//
// Un évènement, selon `kind` (les cases : { x, y }) :
//   round   : { turn }                  un nouveau tour global (en-tête) ;
//   turn    : { faction }               le tour d'une faction commence (en-tête) ;
//   move    : { unit, from, to, ground } un déplacement ; `ground` : la zone
//             d'arrivée (zoneRef), ou null pour un terrain ;
//   attack  : { unit, from, target, to, before, after } une attaque : l'unité
//             qui tire, de sa case, sur la cible, en sa case ; l'intégrité de
//             la cible avant et après (0 : hors de combat) ;
//   riposte : même forme : l'unité qui riposte, et l'attaquant qu'elle touche ;
//   capture : { unit, at, zone, progress, threshold } une capture en cours ;
//   taken   : { at, zone, faction }     une zone prise : la zone d'AVANT, et
//             la faction qui la possède désormais ;
//   recruit : { at, zone, unit }        un recrutement ;
//   defeat  : { faction }               une faction éliminée ;
//   repair  : { unit, at, before, after, cost } une unité réparée en début
//             de tour (core/upkeep.js), son intégrité avant et après, ce
//             que sa faction a payé ;
//   zoneRepair : { at, zone, before, after, cost } une zone réparée ;
//   resupply : { unit, at }             une unité réapprovisionnée ;
//   levelUp : { unit, at, level }       une unité qui monte de niveau, après
//             la neutralisation qui l'y a menée, et son nouveau niveau.
//
// Ce qui est gardé (pruneHistory) : au début du tour d'une faction, tout ce
// qui précède la fin de son propre tour précédent s'efface. Elle relit donc
// les tours des autres depuis le sien, puis le sien en cours ; la taille
// reste bornée.

import { RULES } from "../config/rules.js";

// Une unité telle qu'on la nomme : sa faction, son type, son numéro.
export function unitRef(unit) {
  return { faction: unit.faction, type: unit.type, number: unit.number };
}

// Une zone telle qu'on la nomme : son type et sa faction (null : neutre).
export function zoneRef(zone) {
  return { type: zone.type, faction: zone.faction };
}

// Une case.
export function cellOf({ x, y }) {
  return { x, y };
}

// L'état avec `events` ajoutés au bout de son historique.
export function record(state, ...events) {
  if (events.length === 0) return state;
  return { ...state, history: [...state.history, ...events] };
}

// L'historique tel qu'au début d'un tour de `factionId` : sans son tour
// précédent ni rien d'avant. On coupe à le premier en-tête qui suit
// l'en-tête de son tour précédent (le tour suivant, ou un nouveau tour
// global). Sans tour précédent, rien ne change.
export function pruneHistory(history, factionId) {
  let start = -1;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i].kind === "turn" && history[i].faction === factionId) {
      start = i;
      break;
    }
  }
  if (start < 0) return history;
  const next = history.findIndex((event, i) => i > start && HEADER_KINDS.includes(event.kind));
  return next < 0 ? [] : history.slice(next);
}

// Les en-têtes : des intercalaires, qui ne racontent rien.
export const HEADER_KINDS = ["round", "turn"];

// --- Validation ----------------------------------------------------------------

// La forme de chaque sorte d'évènement : ses champs, et ce que chacun doit
// être (voir CHECKS).
const SHAPES = {
  round: { turn: "turn" },
  turn: { faction: "faction" },
  move: { unit: "unit", from: "cell", to: "cell", ground: "groundZone" },
  attack: { unit: "unit", from: "cell", target: "unit", to: "cell", before: "liveIntegrity", after: "integrity" },
  riposte: { unit: "unit", from: "cell", target: "unit", to: "cell", before: "liveIntegrity", after: "integrity" },
  capture: { unit: "unit", at: "cell", zone: "zone", progress: "count", threshold: "count" },
  taken: { at: "cell", zone: "zone", faction: "faction" },
  recruit: { at: "cell", zone: "zone", unit: "unit" },
  defeat: { faction: "faction" },
  repair: { unit: "unit", at: "cell", before: "liveIntegrity", after: "liveIntegrity", cost: "count" },
  zoneRepair: { at: "cell", zone: "zone", before: "integrity", after: "liveIntegrity", cost: "count" },
  resupply: { unit: "unit", at: "cell" },
  levelUp: { unit: "unit", at: "cell", level: "level" },
};

// La première faute d'un historique relu, ou null. `context` :
// { content, factionIds, width, height }, d'un état déjà validé par
// ailleurs (core/game.js). Les factions citées peuvent avoir perdu depuis :
// seule leur existence compte.
export function findHistoryProblem(history, context) {
  if (!Array.isArray(history)) return "history : ce doit être une liste.";
  for (const [i, event] of history.entries()) {
    const where = `history[${i}]`;
    if (!isPlainObject(event)) return `${where} n'est pas un objet.`;
    const shape = SHAPES[event.kind];
    if (!shape) return `${where} : sorte « ${event.kind} » inconnue.`;
    const fields = ["kind", ...Object.keys(shape)];
    const extra = Object.keys(event).filter((field) => !fields.includes(field));
    if (extra.length > 0) return `${where} : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    for (const [field, check] of Object.entries(shape)) {
      if (!CHECKS[check](event[field], context)) return `${where} (${event.kind}) : ${field} invalide.`;
    }
  }
  return null;
}

// Chaque sorte de champ : vrai si la valeur convient.
const CHECKS = {
  turn: (value) => Number.isInteger(value) && value >= 1,
  level: (value) => Number.isInteger(value) && value >= 1 && value < RULES.levels.length,
  count: (value) => Number.isInteger(value) && value >= 0,
  integrity: (value) => Number.isInteger(value) && value >= 0 && value <= 100,
  liveIntegrity: (value) => Number.isInteger(value) && value >= 1 && value <= 100,
  faction: (value, { factionIds }) => factionIds.has(value),
  cell: (value, { width, height }) =>
    isPlainObject(value) &&
    Object.keys(value).length === 2 &&
    Number.isInteger(value.x) &&
    Number.isInteger(value.y) &&
    value.x >= 0 &&
    value.y >= 0 &&
    value.x < width &&
    value.y < height,
  unit: (value, { content, factionIds }) =>
    isPlainObject(value) &&
    Object.keys(value).length === 3 &&
    factionIds.has(value.faction) &&
    typeof value.type === "string" &&
    Object.hasOwn(content.units, value.type) &&
    Number.isInteger(value.number) &&
    value.number >= 1,
  zone: (value, { content, factionIds }) =>
    isPlainObject(value) &&
    Object.keys(value).length === 2 &&
    typeof value.type === "string" &&
    Object.hasOwn(content.zones, value.type) &&
    (value.faction === null || factionIds.has(value.faction)),
  groundZone: (value, context) => value === null || CHECKS.zone(value, context),
};

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
