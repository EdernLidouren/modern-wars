// LES JOURNAUX — ce que chaque faction a vu de la partie, dans l'ordre
// chronologique : ce qu'un joueur relit pour savoir ce qui s'est passé
// depuis son dernier tour (doc/interface.md/"L'historique"). Ils font partie
// de l'état de partie (`state.journals`, une liste par faction), donc de la
// sauvegarde.
//
// Un journal PAR FACTION, écrit au moment des faits avec ce qu'elle en a vu
// (doc/rules.md/"Visibilité", ce que raconte le journal) : sous le
// brouillard, la vision change sans cesse, et ce qu'une faction a vu ne se
// retrouve plus après coup. Chaque geste du tour (core/turn.js) passe ses
// évènements COMPLETS à record, qui en écrit dans chaque journal la version
// témoin (witness) : entière, partielle, ou rien.
//
// Des ÉVÈNEMENTS, jamais des phrases : la vue en fait du texte à
// l'affichage, dans la langue et avec les préférences du moment. Les unités
// et les zones y sont PHOTOGRAPHIÉES (unitRef, zoneRef) : une unité
// disparue reste nommable, et un numéro réemployé plus tard ne trompe pas.
//
// Un évènement, tel qu'un journal le garde, selon `kind` (les cases :
// { x, y }) :
//   round   : { turn }                  un nouveau tour global (en-tête) ;
//   turn    : { faction }               le tour d'une faction commence (en-tête) ;
//   move    : { unit, from, to, start, end } un déplacement, de la
//             première case où la faction a vu l'unité (`from`) à la
//             dernière (`to`). `start` : `from` est la case de départ ;
//             `end` : `to` est l'arrivée ;
//   attack  : { unit, from, target, to, before, after } une attaque : l'unité
//             qui tire, de sa case, sur la cible, en sa case ; l'intégrité de
//             la cible avant et après (0 : hors de combat). Un tireur non vu
//             est réduit à son type (`unit` : { type }, `from` : null) ; une
//             cible non vue, à rien (`target`, `to`, `before`, `after` :
//             null) ;
//   riposte : même forme : l'unité qui riposte, et l'attaquant qu'elle touche ;
//   zoneAttack : { unit, from, zone, at, before, after, neutralized } une
//             attaque de zone : l'unité qui tire, de sa case, sur la zone
//             d'AVANT, en sa case ; l'intégrité de la zone avant et après ;
//             `neutralized` : la zone est devenue neutre. Un tireur non vu
//             est réduit à son type (`from` : null) ; une zone non vue, à
//             rien (`zone`, `at`, `before`, `after`, `neutralized` : null).
//             Le propriétaire de la zone sait toujours qu'elle est touchée ;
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
//             la neutralisation qui l'y a menée, et son nouveau niveau ;
//   reveal  : { unit, at }              une unité furtive découverte
//             (core/stealth.js) ;
//   ambush  : { unit, at, enemy, enemyAt } une embuscade : l'unité qui se
//             déplaçait, arrêtée en `at`, et l'unité ennemie cachée qu'elle
//             a heurtée, en `enemyAt`, désormais repérée (core/turn.js/
//             moveUnit) ;
//   block   : même forme : un blocage ;
//   embark  : { unit, at, transport, transportAt } une unité qui embarque,
//             de sa case, dans un transport, en sa case ; un transport non
//             vu, à rien (`transport`, `transportAt` : null) ;
//   unload  : { unit, at, cargo, to } un transport, en sa case, qui débarque
//             une unité en `to` ; un transport non vu, à rien (`unit`,
//             `at` : null) ;
//   deploy  : { unit, at, recruit, to } une unité, en sa case, qui déploie
//             une nouvelle unité en `to` (core/turn.js/deployUnit) ; vue
//             comme un débarquement : de qui voit `to`, l'unité qui déploie
//             seulement si on la voit (`unit`, `at` : null) ;
//   flare   : { unit, at, to } une unité, en sa case, qui tire une fusée
//             éclairante sur la case `to`. Publique : tout le monde voit la
//             fusée ; le tireur et sa case, seulement qui le voit (`unit`,
//             `at` : null) ;
//   launch  : { unit, at, cargo } un transport, en sa case, qui fait
//             décoller une unité ; son trajet suit, en `move`. Vu de qui voit
//             le transport, ou de son camp.
//
// Le sol des cases citées : les sortes de GROUND_FIELDS portent en plus
// `grounds`, { <champ>: zoneRef | null }, la zone de chacune de ces cases
// telle qu'elle était au moment des faits, ou null pour un terrain (qui ne
// change pas : il se relit sur la carte). Une clé par champ de case non
// null : une case non vue n'a pas de sol. Les autres sortes nomment déjà la
// zone de leur case (une capture, une zone prise, un recrutement, la
// réparation d'une zone), ou n'ont pas de case.
//
// Une unité furtive ennemie ne se voit pas, même sur une case vue : ce
// qu'elle fait sans se déplacer (tirer, capturer, monter de niveau) se
// raconte comme d'une unité qu'on ne voit pas. Un déplacement, lui, met fin
// à sa furtivité : il se voit sur les cases vues.
//
// Ce qui est gardé (pruneHistory) : au début du tour d'une faction, tout ce
// qui précède la fin de son propre tour précédent s'efface de SON journal.
// Elle relit donc les tours des autres depuis le sien, puis le sien en
// cours ; la taille reste bornée. Une faction vaincue ne joue plus : son
// journal reste vide.

import { RULES } from "../config/rules.js";
import { visibleCells, cellIndex } from "./visibility.js";

// Une unité telle qu'on la nomme : sa faction, son type, son numéro.
export function unitRef(unit) {
  return { faction: unit.faction, type: unit.type, number: unit.number };
}

// Une zone telle qu'on la nomme : son type et sa faction (null : neutre).
// Les champs de case dont chaque sorte garde le sol (`grounds`, voir
// l'en-tête).
export const GROUND_FIELDS = {
  move: ["from", "to"],
  attack: ["from", "to"],
  riposte: ["from", "to"],
  zoneAttack: ["from"],
  repair: ["at"],
  resupply: ["at"],
  levelUp: ["at"],
  reveal: ["at"],
  ambush: ["at", "enemyAt"],
  block: ["at", "enemyAt"],
  embark: ["at", "transportAt"],
  unload: ["at", "to"],
  launch: ["at"],
  flare: ["at", "to"],
  deploy: ["at", "to"],
};

export function zoneRef(zone) {
  return { type: zone.type, faction: zone.faction };
}

// Une case.
export function cellOf({ x, y }) {
  return { x, y };
}

// L'état où `events`, des évènements COMPLETS, sont racontés : chaque faction
// encore en jeu en garde ce qu'elle a vu (witness), d'après sa vision dans
// `state`. L'appelant passe donc l'état d'AVANT le geste : ce qu'on voyait
// au moment où il a eu lieu. Un déplacement complet porte en plus `path`,
// les cases traversées après le départ, arrivée comprise, que le journal ne
// garde pas.
export function record(state, content, ...events) {
  if (events.length === 0) return state;
  const journals = { ...state.journals };
  for (const faction of state.factions) {
    if (faction.defeated) continue;
    const cells = visibleCells(state, content, faction.id);
    const ownSide = (factionId) => factionId !== null && sameTeam(state, factionId, faction.id);
    // Les cases des unités ennemies furtives : on n'y voit pas l'unité.
    const hidden = new Set(state.units.filter((unit) => unit.hidden && !ownSide(unit.faction)).map((unit) => cellIndex(state, unit.x, unit.y)));
    const sees = (cell) => cells.has(cellIndex(state, cell.x, cell.y));
    const sight = { sees, seesUnit: (cell) => sees(cell) && !hidden.has(cellIndex(state, cell.x, cell.y)), ownSide };
    const seen = events
      .map((event) => witness(event, sight))
      .filter((event) => event !== null)
      .map((event) => withGrounds(state, event));
    if (seen.length > 0) journals[faction.id] = [...journals[faction.id], ...seen];
  }
  return { ...state, journals };
}

// Ce qu'une faction voit d'un évènement complet, ou null si elle n'en voit
// rien. `sight` : { sees(case), seesUnit(case), ownSide(faction) }, sa
// vision au moment des faits (une case ; l'unité qui s'y trouve, que la
// furtivité peut cacher sur une case vue), et son équipe. Ce qui touche son
// équipe, elle le sait toujours ; ailleurs, elle voit ce qui se passe sur
// une case qu'elle voit.
function witness(event, { sees, seesUnit, ownSide }) {
  switch (event.kind) {
    case "round":
    case "turn":
    case "defeat":
      // Publics : le tour qui avance, une faction qui tombe.
      return event;
    case "move":
      return witnessMove(event, sees, ownSide);
    case "attack":
    case "riposte": {
      const shooter = ownSide(event.unit.faction) || seesUnit(event.from);
      const hit = ownSide(event.target.faction) || seesUnit(event.to);
      if (!shooter && !hit) return null;
      return {
        kind: event.kind,
        unit: shooter ? event.unit : { type: event.unit.type },
        from: shooter ? event.from : null,
        target: hit ? event.target : null,
        to: hit ? event.to : null,
        before: hit ? event.before : null,
        after: hit ? event.after : null,
      };
    }
    case "zoneAttack": {
      // La zone se voit sur sa case (pas d'unité à y cacher) ; son
      // propriétaire la sait touchée même sans voir la case ni le tireur.
      const shooter = ownSide(event.unit.faction) || seesUnit(event.from);
      const hit = ownSide(event.zone.faction) || sees(event.at);
      if (!shooter && !hit) return null;
      return {
        ...event,
        unit: shooter ? event.unit : { type: event.unit.type },
        from: shooter ? event.from : null,
        ...(hit ? {} : { zone: null, at: null, before: null, after: null, neutralized: null }),
      };
    }
    case "capture":
      return ownSide(event.unit.faction) || ownSide(event.zone.faction) || seesUnit(event.at) ? event : null;
    case "taken":
      return ownSide(event.faction) || ownSide(event.zone.faction) || sees(event.at) ? event : null;
    case "embark": {
      // Vue de qui voit la case de l'unité, le transport s'il le voit aussi.
      if (ownSide(event.unit.faction)) return event;
      if (!seesUnit(event.at)) return null;
      const carrier = seesUnit(event.transportAt);
      return carrier ? event : { ...event, transport: null, transportAt: null };
    }
    case "unload": {
      // Vue de qui voit la case où l'unité apparaît, le transport s'il le
      // voit aussi : ce qu'il porte ne se voit qu'en sortant.
      if (ownSide(event.cargo.faction)) return event;
      if (!sees(event.to)) return null;
      const carrier = seesUnit(event.at);
      return { ...event, unit: carrier ? event.unit : null, at: carrier ? event.at : null };
    }
    case "launch":
      return ownSide(event.unit.faction) || seesUnit(event.at) ? event : null;
    case "flare":
      return ownSide(event.unit.faction) || seesUnit(event.at) ? event : { ...event, unit: null, at: null };
    case "deploy": {
      if (ownSide(event.recruit.faction)) return event;
      if (!sees(event.to)) return null;
      const source = seesUnit(event.at);
      return { ...event, unit: source ? event.unit : null, at: source ? event.at : null };
    }
    case "ambush":
    case "block":
      return ownSide(event.unit.faction) || ownSide(event.enemy.faction) || sees(event.at) || sees(event.enemyAt) ? event : null;
    case "recruit":
    case "reveal":
      return ownSide(event.unit.faction) || sees(event.at) ? event : null;
    case "levelUp":
      return ownSide(event.unit.faction) || seesUnit(event.at) ? event : null;
    case "repair":
    case "resupply":
      // Le début de tour d'une faction ne regarde qu'elle et ses alliés.
      return ownSide(event.unit.faction) ? event : null;
    case "zoneRepair":
      return ownSide(event.zone.faction) ? event : null;
    default:
      throw new Error(`history : évènement « ${event.kind} » sans témoin.`);
  }
}

// L'évènement `event`, tel qu'une faction l'a vu, avec le sol de ses cases
// (GROUND_FIELDS) dans `state`, l'état au moment des faits : la vraie zone,
// sur une case que la faction voyait ou tenait.
function withGrounds(state, event) {
  const fields = GROUND_FIELDS[event.kind];
  if (!fields) return event;
  const zoneOf = (cell) => {
    const zone = state.zones.find((other) => other.x === cell.x && other.y === cell.y);
    return zone ? zoneRef(zone) : null;
  };
  const grounds = Object.fromEntries(fields.filter((field) => event[field] !== null).map((field) => [field, zoneOf(event[field])]));
  return { ...event, grounds };
}

// Ce qu'une faction voit d'un déplacement : tout, si l'unité est de son
// équipe ; sinon, de la première à la dernière case du trajet qu'elle voit
// (départ compris), ou rien si elle n'en voit aucune. Un trajet qui entre
// et sort plusieurs fois de sa vue garde les deux bouts : le trou du milieu
// se tait.
function witnessMove({ unit, from, to, path }, sees, ownSide) {
  if (ownSide(unit.faction)) return { kind: "move", unit, from, to, start: true, end: true };
  const cells = [from, ...path];
  const first = cells.findIndex(sees);
  if (first < 0) return null;
  const last = cells.findLastIndex(sees);
  const end = last === cells.length - 1;
  return { kind: "move", unit, from: cells[first], to: cells[last], start: first === 0, end };
}

// Le journal tel qu'au début d'un tour de `factionId` : sans son tour
// précédent ni rien d'avant. On coupe au premier en-tête qui suit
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
// être (voir CHECKS). Puis COHERENCE : ce qui lie les champs entre eux.
const SHAPES = {
  round: { turn: "turn" },
  turn: { faction: "faction" },
  move: { unit: "unit", from: "cell", to: "cell", start: "boolean", end: "boolean" },
  attack: { unit: "seenUnit", from: "cellOrNull", target: "unitOrNull", to: "cellOrNull", before: "liveIntegrityOrNull", after: "integrityOrNull" },
  riposte: { unit: "seenUnit", from: "cellOrNull", target: "unitOrNull", to: "cellOrNull", before: "liveIntegrityOrNull", after: "integrityOrNull" },
  zoneAttack: { unit: "seenUnit", from: "cellOrNull", zone: "zoneOrNull", at: "cellOrNull", before: "integrityOrNull", after: "integrityOrNull", neutralized: "booleanOrNull" },
  capture: { unit: "unit", at: "cell", zone: "zone", progress: "count", threshold: "count" },
  taken: { at: "cell", zone: "zone", faction: "faction" },
  recruit: { at: "cell", zone: "zone", unit: "unit" },
  defeat: { faction: "faction" },
  repair: { unit: "unit", at: "cell", before: "liveIntegrity", after: "liveIntegrity", cost: "count" },
  zoneRepair: { at: "cell", zone: "zone", before: "integrity", after: "liveIntegrity", cost: "count" },
  resupply: { unit: "unit", at: "cell" },
  levelUp: { unit: "unit", at: "cell", level: "level" },
  reveal: { unit: "unit", at: "cell" },
  ambush: { unit: "unit", at: "cell", enemy: "unit", enemyAt: "cell" },
  block: { unit: "unit", at: "cell", enemy: "unit", enemyAt: "cell" },
  embark: { unit: "unit", at: "cell", transport: "unitOrNull", transportAt: "cellOrNull" },
  unload: { unit: "unitOrNull", at: "cellOrNull", cargo: "unit", to: "cell" },
  launch: { unit: "unit", at: "cell", cargo: "unit" },
  flare: { unit: "unitOrNull", at: "cellOrNull", to: "cell" },
  deploy: { unit: "unitOrNull", at: "cellOrNull", recruit: "unit", to: "cell" },
};

// Un tir vu à moitié : le tireur non vu n'a pas de case, la cible non vue
// rien du tout. Au moins l'un des deux est vu, sinon rien n'est écrit.
const shotCoherence = (event) => {
  const shooterSeen = Object.hasOwn(event.unit, "faction");
  if (shooterSeen !== (event.from !== null)) return "tireur et case vus ensemble";
  const parts = [event.target, event.to, event.before, event.after];
  if (!parts.every((part) => part === null) && !parts.every((part) => part !== null)) return "cible, case et intégrités vues ensemble";
  if (!shooterSeen && event.target === null) return "ni tireur ni cible vus";
  return null;
};
const COHERENCE = {
  // Une zone d'arrivée ne se dit que pour une arrivée vue.
  attack: shotCoherence,
  riposte: shotCoherence,
  zoneAttack: (event) => {
    const shooterSeen = Object.hasOwn(event.unit, "faction");
    if (shooterSeen !== (event.from !== null)) return "tireur et case vus ensemble";
    const parts = [event.zone, event.at, event.before, event.after, event.neutralized];
    if (!parts.every((part) => part === null) && !parts.every((part) => part !== null)) return "zone, case et intégrités vues ensemble";
    if (!shooterSeen && event.zone === null) return "ni tireur ni zone vus";
    // Une zone neutre ne s'attaque pas ; rendue neutre, elle est à 0.
    if (event.zone !== null && event.zone.faction === null) return "une zone neutre ne s'attaque pas";
    if (event.neutralized && event.after !== 0) return "une zone rendue neutre est à 0";
    return null;
  },
  embark: (event) => ((event.transport === null) !== (event.transportAt === null) ? "transport et case vus ensemble" : null),
  unload: (event) => ((event.unit === null) !== (event.at === null) ? "transport et case vus ensemble" : null),
  flare: (event) => ((event.unit === null) !== (event.at === null) ? "tireur et case vus ensemble" : null),
  deploy: (event) => ((event.unit === null) !== (event.at === null) ? "unité et case vues ensemble" : null),
};

// La première faute des journaux relus, ou null. `context` :
// { content, factions, width, height }, d'un état déjà validé par ailleurs
// (core/game.js). Une entrée par faction de la partie ; vide pour une
// faction vaincue.
export function findJournalsProblem(journals, context) {
  if (!isPlainObject(journals)) return "journals : doit être un objet.";
  const ids = Object.keys(journals);
  const { factions } = context;
  if (ids.length !== factions.length || !factions.every((faction) => Object.hasOwn(journals, faction.id))) {
    return "journals : une entrée par faction de la partie, et rien d'autre.";
  }
  const factionIds = new Set(ids);
  for (const faction of factions) {
    const journal = journals[faction.id];
    if (faction.defeated && Array.isArray(journal) && journal.length > 0) return `journals.${faction.id} : une faction vaincue n'a plus de journal.`;
    const problem = findHistoryProblem(journal, { ...context, factionIds }, `journals.${faction.id}`);
    if (problem) return problem;
  }
  return null;
}

// La première faute d'un journal, ou null.
function findHistoryProblem(history, context, name) {
  if (!Array.isArray(history)) return `${name} : ce doit être une liste.`;
  for (const [i, event] of history.entries()) {
    const where = `${name}[${i}]`;
    if (!isPlainObject(event)) return `${where} n'est pas un objet.`;
    const shape = SHAPES[event.kind];
    if (!shape) return `${where} : sorte « ${event.kind} » inconnue.`;
    const grounded = GROUND_FIELDS[event.kind];
    const fields = ["kind", ...Object.keys(shape), ...(grounded ? ["grounds"] : [])];
    const extra = Object.keys(event).filter((field) => !fields.includes(field));
    if (extra.length > 0) return `${where} : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    for (const [field, check] of Object.entries(shape)) {
      if (!CHECKS[check](event[field], context)) return `${where} (${event.kind}) : ${field} invalide.`;
    }
    if (grounded && !CHECKS.grounds(event.grounds, context, grounded.filter((field) => event[field] !== null))) {
      return `${where} (${event.kind}) : grounds invalide.`;
    }
    const incoherent = COHERENCE[event.kind]?.(event);
    if (incoherent) return `${where} (${event.kind}) : ${incoherent}.`;
  }
  return null;
}

// Chaque sorte de champ : vrai si la valeur convient.
const CHECKS = {
  turn: (value) => Number.isInteger(value) && value >= 1,
  level: (value) => Number.isInteger(value) && value >= 1 && value < RULES.levels.length,
  count: (value) => Number.isInteger(value) && value >= 0,
  boolean: (value) => typeof value === "boolean",
  booleanOrNull: (value) => value === null || typeof value === "boolean",
  integrity: (value) => Number.isInteger(value) && value >= 0 && value <= 100,
  liveIntegrity: (value) => Number.isInteger(value) && value >= 1 && value <= 100,
  integrityOrNull: (value) => value === null || CHECKS.integrity(value),
  liveIntegrityOrNull: (value) => value === null || CHECKS.liveIntegrity(value),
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
  cellOrNull: (value, context) => value === null || CHECKS.cell(value, context),
  unit: (value, { content, factionIds }) =>
    isPlainObject(value) &&
    Object.keys(value).length === 3 &&
    factionIds.has(value.faction) &&
    typeof value.type === "string" &&
    Object.hasOwn(content.units, value.type) &&
    Number.isInteger(value.number) &&
    value.number >= 1,
  unitOrNull: (value, context) => value === null || CHECKS.unit(value, context),
  // Une unité vue, ou réduite à son type (un tireur qu'on n'a pas vu).
  seenUnit: (value, context) =>
    CHECKS.unit(value, context) ||
    (isPlainObject(value) && Object.keys(value).length === 1 && typeof value.type === "string" && Object.hasOwn(context.content.units, value.type)),
  zone: (value, { content, factionIds }) =>
    isPlainObject(value) &&
    Object.keys(value).length === 2 &&
    typeof value.type === "string" &&
    Object.hasOwn(content.zones, value.type) &&
    (value.faction === null || factionIds.has(value.faction)),
  zoneOrNull: (value, context) => value === null || CHECKS.zone(value, context),
  groundZone: (value, context) => value === null || CHECKS.zone(value, context),
  // Le sol de chaque case citée : une clé par champ de `fields`, pas une de
  // plus.
  grounds: (value, context, fields) =>
    isPlainObject(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field) && CHECKS.groundZone(value[field], context)),
};

// Deux factions de la même équipe (comme core/visibility.js).
function sameTeam(state, factionA, factionB) {
  const teamOf = (id) => state.factions.find((faction) => faction.id === id)?.team;
  return teamOf(factionA) === teamOf(factionB);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
