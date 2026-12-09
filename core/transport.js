// LE TRANSPORT — dans quel transport une unité peut embarquer, et où un
// transport peut débarquer chacune des unités à son bord, sans le faire
// (doc/rules.md/"Transport d'unités"). Headless, et sans geste : les
// transactions sont core/turn.js/embarkUnit et unloadUnit, avec les autres
// gestes du tour ; ce fichier ne fait que CALCULER, comme core/capture.js
// pour la capture.
//
// Tout se calcule d'après ce que voit la faction qui joue : une case où se
// cache une unité ennemie lui paraît libre. Le débarquement s'en arrange
// (unloadUnit, « Débarquement d'un transport interrompu »).

import { unitById, zoneAt, groundAt, areAllied, winningTeam } from "./game.js";
import { moveCost } from "./content.js";
import { visibleUnits, knownFaction } from "./visibility.js";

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

// Où le transport `transportId` peut débarquer chaque unité à son bord.
// -> [{ unitId, cells: [{ x, y }] }], une entrée par unité à bord qui a au
// moins une case, dans l'ordre du chargement ; [] si le transport ne peut
// pas débarquer (partie gagnée, unité inconnue, d'une autre faction que
// celle qui joue, au tour fini, ou naval hors d'un sol de débarquement
// maritime). Les cases, dans l'ordre nord, est, sud, ouest : celles où
// l'unité pourrait finir un déplacement, d'après ce que voit sa faction —
// un sol praticable pour sa locomotion, sans unité qu'elle voie, et pas une
// zone qu'elle sait ennemie, sauf pour une unité qui capture
// (doc/rules.md/"Empilement et traversée").
export function unloadOptions(state, content, transportId) {
  const transport = unitById(state, transportId);
  if (winningTeam(state) !== null || !transport || transport.faction !== state.currentFaction || transport.status === "done") return [];
  if (transport.cargo.length === 0 || !canLoadHere(state, content, transport)) return [];
  const seen = visibleUnits(state, content, transport.faction);
  const free = (cell) => !seen.some((other) => other.x === cell.x && other.y === cell.y);
  const options = transport.cargo.map((carried) => {
    const stops = (cell) => {
      if (moveCost(content, carried.type, groundAt(state, content, cell.x, cell.y)) === null) return false;
      const zone = zoneAt(state, cell.x, cell.y);
      const owner = zone ? knownFaction(zone, transport.faction) : null;
      const enemyZone = owner !== null && !areAllied(state, owner, transport.faction);
      return !enemyZone || content.units[carried.type].capture;
    };
    return { unitId: carried.id, cells: neighbors(state, transport).filter((cell) => free(cell) && stops(cell)) };
  });
  return options.filter((option) => option.cells.length > 0);
}
