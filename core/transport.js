// LE TRANSPORT — dans quel transport une unité peut embarquer, et où un
// transport peut débarquer chacune des unités à son bord, ou la faire
// décoller, sans le faire (doc/rules.md/"Transport d'unités"). Headless, et
// sans geste : les transactions sont core/turn.js/embarkUnit, unloadUnit et
// launchUnit, avec les autres
// gestes du tour ; ce fichier ne fait que CALCULER, comme core/capture.js
// pour la capture.
//
// Tout se calcule d'après ce que voit la faction qui joue : une case où se
// cache une unité ennemie lui paraît libre. Le débarquement s'en arrange
// (unloadUnit, « Débarquement d'un transport interrompu »).

import { unitById, zoneAt, groundAt, areAllied, winningTeam } from "./game.js";
import { moveCost } from "./content.js";
import { visibleUnits, knownFaction } from "./visibility.js";
import { reachableCells } from "./movement.js";
import { RULES } from "../config/rules.js";

// Les quatre voisines d'une case, dans l'ordre nord, est, sud, ouest (celui
// des chemins, core/movement.js), sans celles hors du plateau.
function neighbors(state, { x, y }) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  return [
    { x, y: y - 1 },
    { x: x + 1, y },
    { x, y: y + 1 },
    { x: x - 1, y },
  ].filter((cell) => cell.x >= 0 && cell.y >= 0 && cell.x < width && cell.y < height);
}

// Un transport naval n'embarque et ne débarque que sur un sol de
// débarquement maritime ; les autres, partout.
function canLoadHere(state, content, transport) {
  return !content.units[transport.type].transport.naval || groundAt(state, content, transport.x, transport.y).landing;
}

// Les ids des transports dans lesquels l'unité `unitId` peut embarquer, dans
// l'ordre des ids ; [] si elle ne le peut pas (partie gagnée, unité inconnue,
// d'une autre faction que celle qui joue, au tour fini, ou qui transporte
// elle-même quelque chose : rien ne s'imbrique). Un transport convient s'il
// est sur une case adjacente, de sa faction, qu'il accepte sa locomotion,
// qu'il lui reste une place, et, s'il est naval, qu'il est sur un sol de
// débarquement maritime. Son statut n'importe pas : embarquer ne lui demande
// rien, mais finit son tour.
export function embarkTargets(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (winningTeam(state) !== null || !unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  if (unit.cargo.length > 0) return [];
  const locomotion = content.units[unit.type].locomotion;
  const adjacent = (other) => Math.abs(other.x - unit.x) + Math.abs(other.y - unit.y) === 1;
  return state.units
    .filter((other) => {
      const transport = content.units[other.type].transport;
      return (
        transport !== null &&
        other.faction === unit.faction &&
        adjacent(other) &&
        transport.locomotions.includes(locomotion) &&
        other.cargo.length < transport.capacity &&
        canLoadHere(state, content, other)
      );
    })
    .map((other) => other.id);
}

// Les cases voisines de `origin` (nord, est, sud, ouest) où une unité de
// type `unitType` de la faction `factionId` peut être posée : celles où elle
// pourrait finir un déplacement, d'après ce que voit sa faction — un sol
// praticable pour sa locomotion, sans unité qu'elle voie, et pas une zone
// qu'elle sait ennemie, sauf pour une unité qui capture
// (doc/rules.md/"Empilement et traversée"). Partagé par le débarquement et
// le déploiement (core/deploy.js).
export function placementCells(state, content, origin, unitType, factionId) {
  const seen = visibleUnits(state, content, factionId);
  const free = (cell) => !seen.some((other) => other.x === cell.x && other.y === cell.y);
  const stops = (cell) => {
    if (moveCost(content, unitType, groundAt(state, content, cell.x, cell.y)) === null) return false;
    const zone = zoneAt(state, cell.x, cell.y);
    const owner = zone ? knownFaction(zone, factionId) : null;
    const enemyZone = owner !== null && !areAllied(state, owner, factionId);
    return !enemyZone || content.units[unitType].capture;
  };
  return neighbors(state, origin).filter((cell) => free(cell) && stops(cell));
}

// Où le transport `transportId` peut débarquer chaque unité à son bord.
// -> [{ unitId, cells: [{ x, y }] }], une entrée par unité à bord qui a au
// moins une case, dans l'ordre du chargement ; [] si le transport ne peut
// pas débarquer (partie gagnée, unité inconnue, d'une autre faction que
// celle qui joue, au tour fini, ou naval hors d'un sol de débarquement
// maritime). Les cases : placementCells, autour du transport.
// Un transport qui fait décoller ses unités ne les débarque pas : décoller
// fait tout ce que ferait un débarquement, et plus (launchOptions).
export function unloadOptions(state, content, transportId) {
  const transport = unitById(state, transportId);
  if (winningTeam(state) !== null || !transport || transport.faction !== state.currentFaction || transport.status === "done") return [];
  if (transport.cargo.length === 0 || content.units[transport.type].transport.launch || !canLoadHere(state, content, transport)) return [];
  const options = transport.cargo.map((carried) => ({ unitId: carried.id, cells: placementCells(state, content, transport, carried.type, transport.faction) }));
  return options.filter((option) => option.cells.length > 0);
}

// L'état où l'unité `unitId`, à bord du transport `transportId`, vient de
// décoller : posée sur la case du transport (qu'elle partage, le temps de
// la quitter), prête, tout son mouvement devant elle, visible. Le transport
// la porte encore : c'est à la transaction de l'en retirer. Un état
// intermédiaire, jamais rendu tel quel : launchOptions y calcule les cases
// accessibles, core/turn.js/launchUnit y joue le déplacement.
export function takeOff(state, transportId, unitId) {
  const transport = unitById(state, transportId);
  const carried = transport.cargo.find((unit) => unit.id === unitId);
  const airborne = { ...carried, x: transport.x, y: transport.y, status: "ready", passed: false, captured: false, hidden: false, spent: 0, halted: false, cargo: [] };
  return { ...state, units: [...state.units, airborne].sort((a, b) => a.id - b.id) };
}

// Où le transport `transportId` peut faire décoller chaque unité à son bord
// (doc/rules.md/"Transport d'unités", le décollage) : les cases où elle
// pourrait se déplacer en partant de la case du transport, avec tout son
// mouvement (core/movement.js/reachableCells, sans la case de départ).
// -> [{ unitId, cells: [{ x, y, cost, path }] }], une entrée par unité à
// bord qui a au moins une case, dans l'ordre du chargement ; [] si le
// transport ne fait pas décoller (partie gagnée, unité inconnue, d'une autre
// faction que celle qui joue, au tour fini, ou un transport sans décollage).
export function launchOptions(state, content, transportId, rules = RULES) {
  const transport = unitById(state, transportId);
  if (winningTeam(state) !== null || !transport || transport.faction !== state.currentFaction || transport.status === "done") return [];
  if (transport.cargo.length === 0 || !content.units[transport.type].transport?.launch) return [];
  return transport.cargo
    .map((carried) => ({
      unitId: carried.id,
      cells: reachableCells(takeOff(state, transportId, carried.id), content, carried.id, rules).filter((cell) => cell.path.length > 0),
    }))
    .filter((option) => option.cells.length > 0);
}
