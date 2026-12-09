// LES DÉPLACEMENTS — cases accessibles à une unité, et le chemin qu'elle
// suit pour s'y rendre. Headless, et calculé d'après la VUE de sa faction
// (core/visibility.js), jamais d'après l'état complet : une unité cachée ne
// doit rien trahir (doc/rules.md/"Plateau, actions et déplacements").
//
// Règles appliquées (doc/rules.md) :
//   - quatre voisines par case, jamais en diagonale ;
//   - entrer sur une case coûte le coût de son sol (sa zone s'il y en a une,
//     sinon son terrain) pour la locomotion de l'unité ; un sol sans coût est
//     impraticable ; la case de départ ne compte pas ;
//   - une unité de sa faction ou alliée se traverse, sans s'y arrêter ;
//   - une unité ennemie bloque la traversée pour les unités de SA couche
//     seulement ; aucune case occupée ne peut être une destination ;
//   - une zone ennemie (d'après ce que la faction SAIT de son propriétaire,
//     core/visibility.js/knownFaction) : l'unité qui capture la traverse et
//     s'y arrête ;
//     l'unité aérienne la survole sans s'y arrêter ; l'unité de surface ne la
//     traverse pas (règle réglable enemyZonesBlock, config/rules.js : si elle
//     est désactivée, elle la traverse sans s'y arrêter) ;
//   - le chemin suivi est le moins coûteux ; à coût égal, celui qui change le
//     moins souvent de direction ; à égalité encore, le premier dans l'ordre
//     nord, est, sud, ouest, comparé pas à pas.
//
// Le même calcul sert au joueur et à l'IA.

import { layerOf, moveCost } from "./content.js";
import { unitById, areAllied, groundAt } from "./game.js";
import { visibleUnits, knownFaction } from "./visibility.js";
import { RULES } from "../config/rules.js";

// Les directions, DANS L'ORDRE DU DÉPARTAGE : leur index est leur rang
// (nord 0, est 1, sud 2, ouest 3). y croît vers le sud.
const DIRECTIONS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

// Les points de mouvement qui RESTENT à une unité, sur son maximum (son type,
// doc/content.md) : ce que le joueur entend sur la touche D
// (doc/interface.md). Une unité prête a son mouvement moins ce qu'une
// interruption lui a déjà fait dépenser (`spent`) ; après un arrêt, plus
// rien. Une unité d'une autre faction que celle qui joue compte pour tout
// son mouvement, celui qu'elle aura à son prochain tour : son statut est
// celui de la fin de son propre tour, il n'apprend rien. Le seul endroit à
// changer quand un effet réduira le mouvement.
export function movementLeft(state, content, unit) {
  const movement = content.units[unit.type].movement;
  if (unit.faction !== state.currentFaction) return movement;
  return unit.status === "ready" ? movement - unit.spent : 0;
}

// Les cases où l'unité `unitId` peut se rendre ce tour-ci, vues par sa
// faction. -> [{ x, y, cost, path }], triées dans l'ordre de lecture de la
// grille (ligne par ligne du nord au sud, d'ouest en est), où `path` est la
// suite des cases traversées, destination comprise, départ exclu.
// La case de départ en fait partie, à coût 0 et chemin vide : la choisir,
// c'est ne pas bouger.
// N'examine pas si l'unité a encore le droit de bouger : c'est l'affaire de
// la transaction de déplacement.
// `rules` : les règles réglables, celles du jeu par défaut ; les
// vérifications passent les leurs.
// `viewer` : la faction d'après le savoir de laquelle calculer, celle de
// l'unité par défaut. Une autre, pour prévoir où ira une unité qui n'est pas
// à elle (core/threats.js) : sans rien apprendre de ce qu'elle ne sait pas.
// Une unité furtive cachée ne compte jamais pour une unité qui n'est pas de
// son camp : elle ne la voit pas.
// `fullMovement` : tout le mouvement du type, ce qu'aura l'unité à son
// prochain tour, même si elle a déjà servi dans celui-ci.
export function reachableCells(state, content, unitId, rules = RULES, { viewer = null, fullMovement = false } = {}) {
  const unit = unitById(state, unitId);
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const knower = viewer ?? unit.faction;
  // Ce qui reste après une interruption, pour une unité de la faction qui
  // joue ; tout son mouvement pour une autre (voir movementLeft).
  const spent = unit.faction === state.currentFaction && !fullMovement ? unit.spent : 0;
  const budget = content.units[unit.type].movement - spent;
  const { occupants, enemyZones } = knownObstacles(state, content, unit, knower, rules);

  // Dijkstra sur les ÉTATS (case, dernière direction) : le nombre de
  // changements de direction dépend de la direction d'arrivée, donc deux
  // arrivées sur une même case par deux directions sont deux états distincts.
  // Chaque état garde son meilleur ÉTIQUETTE { cost, turns, dirs, cells }.
  // L'ordre des étiquettes (coût, puis virages, puis directions pas à pas)
  // se conserve quand on prolonge deux chemins du même pas depuis le même
  // état : le meilleur chemin vers un état prolonge donc le meilleur chemin
  // vers l'état d'avant, et Dijkstra donne bien le chemin départagé.
  // Taille : quelques centaines de cases au plus, d'où une simple recherche
  // du minimum plutôt qu'un tas.
  const NO_DIRECTION = 4;
  const keyOf = (cell, direction) => cell * 5 + direction;
  const start = unit.y * width + unit.x;
  const best = new Map([[keyOf(start, NO_DIRECTION), { cell: start, direction: NO_DIRECTION, cost: 0, turns: 0, dirs: [], cells: [] }]]);
  const open = new Set(best.keys());
  const done = new Set();

  while (open.size > 0) {
    let currentKey = null;
    for (const key of open) {
      if (currentKey === null || compareLabels(best.get(key), best.get(currentKey)) < 0) currentKey = key;
    }
    open.delete(currentKey);
    done.add(currentKey);
    const current = best.get(currentKey);
    const x = current.cell % width;
    const y = Math.floor(current.cell / width);

    DIRECTIONS.forEach(({ dx, dy }, direction) => {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) return;
      const cell = ny * width + nx;
      if (occupants.get(cell) === "block" || enemyZones.get(cell) === "block") return;
      const step = moveCost(content, unit.type, groundAt(state, content, nx, ny));
      if (step === null || current.cost + step > budget) return;
      const label = {
        cell,
        direction,
        cost: current.cost + step,
        turns: current.turns + (current.direction !== NO_DIRECTION && current.direction !== direction ? 1 : 0),
        dirs: [...current.dirs, direction],
        cells: [...current.cells, { x: nx, y: ny }],
      };
      const key = keyOf(cell, direction);
      if (done.has(key)) return;
      const known = best.get(key);
      if (known === undefined || compareLabels(label, known) < 0) {
        best.set(key, label);
        open.add(key);
      }
    });
  }

  // Par case : le meilleur des états qui y arrivent. Une case occupée (par
  // qui que ce soit d'autre), ou une zone ennemie, se traverse peut-être,
  // mais n'est jamais une destination.
  const byCell = new Map();
  for (const label of best.values()) {
    if (occupants.has(label.cell) || enemyZones.has(label.cell)) continue;
    const known = byCell.get(label.cell);
    if (known === undefined || compareLabels(label, known) < 0) byCell.set(label.cell, label);
  }
  return [...byCell.values()]
    .sort((a, b) => a.cell - b.cell)
    .map((label) => ({ x: label.cell % width, y: Math.floor(label.cell / width), cost: label.cost, path: label.cells }));
}

// Ce qui gêne `unit` sur la carte, d'après ce que sait la faction `knower`
// (doc/rules.md/"Empilement et traversée"). Partagé par les déplacements et
// les itinéraires (core/routes.js).
// -> { occupants, enemyZones }, deux Map indexées par case (y * width + x) :
//   occupants  : les unités vues, « pass » (on traverse sans s'arrêter) ou
//                « block » (un ennemi de sa couche) ; ni l'unité elle-même,
//                ni une unité furtive cachée hors de son camp, qu'elle ne
//                voit pas ;
//   enemyZones : les zones ennemies connues, « pass » (on survole sans
//                s'arrêter) ou « block » (une unité de surface, si la règle
//                le veut) ; aucune pour une unité qui capture.
// Une case de l'une ou l'autre n'est jamais une destination.
export function knownObstacles(state, content, unit, knower, rules = RULES) {
  const width = state.terrain[0].length;
  const layer = layerOf(content, unit.type);
  const occupants = new Map();
  for (const other of visibleUnits(state, content, knower)) {
    if (other.id === unit.id) continue;
    if (other.hidden && !areAllied(state, unit.faction, other.faction)) continue;
    const blocks = !areAllied(state, unit.faction, other.faction) && layerOf(content, other.type) === layer;
    occupants.set(other.y * width + other.x, blocks ? "block" : "pass");
  }
  const capturer = content.units[unit.type].capture;
  const enemyZones = new Map();
  for (const zone of state.zones) {
    const owner = knownFaction(zone, knower);
    if (capturer || owner === null || areAllied(state, unit.faction, owner)) continue;
    const blocks = layer === "surface" && rules.enemyZonesBlock;
    enemyZones.set(zone.y * width + zone.x, blocks ? "block" : "pass");
  }
  return { occupants, enemyZones };
}

// Ordre des chemins : coût, puis nombre de changements de direction, puis
// directions comparées pas à pas (la plus petite au rang le plus tôt
// l'emporte). Deux chemins distincts vers une même case ne sont jamais
// préfixes l'un de l'autre (un coût est toujours >= 1), la comparaison pas à
// pas tranche donc toujours.
function compareLabels(a, b) {
  if (a.cost !== b.cost) return a.cost - b.cost;
  if (a.turns !== b.turns) return a.turns - b.turns;
  const length = Math.min(a.dirs.length, b.dirs.length);
  for (let i = 0; i < length; i += 1) {
    if (a.dirs[i] !== b.dirs[i]) return a.dirs[i] - b.dirs[i];
  }
  return a.dirs.length - b.dirs.length;
}
