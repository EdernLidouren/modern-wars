// LES ITINÉRAIRES — en combien de tours une unité peut-elle rejoindre une
// case, et sinon, qu'est-ce qui l'en empêche (doc/map-analysis.md/"Les
// itinéraires"). La question que se pose le joueur avant chaque plan, et
// celle de l'IA pour planifier : savoir ce qui bloque (de l'eau, une
// montagne, des ennemis) lui dira quelles options lui restent (un transport
// naval ou aérien, un détour).
//
// Deux savoirs :
//   géographique (known: false) : le terrain et les zones, jamais les unités
//                ni les propriétaires des zones ; valable partout, même dans
//                le brouillard, puisque le terrain est toujours connu ;
//   connu (known: true) : en plus, ce que la faction `viewer` sait de la
//                carte (core/movement.js/knownObstacles) : les ennemis vus
//                de sa couche barrent la route, ses unités et celles de ses
//                alliés se traversent, les zones ennemies connues bloquent ou
//                ne se survolent que sans s'y arrêter. Une photographie :
//                les unités bougeront d'ici là.
//
// Les tours se comptent honnêtement : le coût d'une case ne se coupe pas
// entre deux tours, et un tour finit sur une case où l'unité peut s'arrêter.

import { moveCost } from "./content.js";
import { groundAt } from "./game.js";
import { movementLeft, knownObstacles } from "./movement.js";
import { gridNeighbors } from "./grid.js";
import { distance } from "./combat.js";
import { accessRegions, regionOf } from "./regions.js";
import { RULES } from "../config/rules.js";

// En combien de tours `unit`, une unité SUR LA CARTE, rejoint (to.x, to.y)
// depuis sa case. Le premier tour est celui qui lui reste : ce que son
// mouvement lui laisse si elle est à la faction qui joue (core/movement.js/
// movementLeft), tout son mouvement sinon. `viewer` : la faction d'après le
// savoir de laquelle compter les obstacles (avec `known`), celle de l'unité
// par défaut ; celle qui joue, pour l'itinéraire d'une unité ennemie, sans
// rien apprendre de ce que l'ennemi sait. `analysis` : les régions d'accès
// déjà calculées (core/regions.js/accessRegions), pour qui en pose beaucoup
// de suite ; calculées ici sinon.
// -> { turns, reason, nearest, path } :
//   turns  : 0 (elle y est), 1 (ce tour-ci), 2 (au suivant)..., ou null ;
//   reason : null si elle y arrive ; sinon, ce qui l'en empêche, la première
//            raison qui vaut, dans cet ordre :
//              "ground"   : le sol de la case lui est impraticable ;
//              "region"   : la case est dans une autre de ses régions
//                           d'accès, il faut un transport ;
//              "occupied" : (connu) une unité qu'on voit occupe la case ;
//              "zone"     : (connu) une zone ennemie où elle ne peut pas
//                           s'arrêter ;
//              "blocked"  : (connu) les ennemis ou zones ennemies connus
//                           barrent tous les chemins ;
//              "movement" : (géographie) aucun chemin, faute d'un mouvement
//                           assez grand pour entrer dans une case qui le
//                           sépare de la cible (rare) ;
//   nearest : null si elle y arrive ; sinon, les cases où elle peut finir
//            son déplacement les PLUS PROCHES de la cible (en cases, la
//            mesure des portées), [{ x, y, steps, turns }] : `steps` leur
//            distance à la cible, `turns` les tours pour y arriver ; toutes
//            à la même distance, de la plus vite atteinte à la plus lente,
//            puis dans l'ordre de lecture. Sa propre case en fait partie (0
//            tour) : elle y est peut-être déjà au plus près. La côte d'en
//            face d'une île, la case devant un ennemi qui barre la route :
//            où l'attendre, où le transport viendra la chercher ;
//   path   : si elle y arrive, les cases d'un chemin qui y arrive en
//            `turns` tours, [{ x, y }], départ exclu, cible comprise (vide
//            si elle y est) ; null sinon. Un des plus rapides, pas le seul :
//            les passages qu'il emprunte (core/overview.js) se lisent
//            dessus.
export function turnsTo(state, content, unit, to, { known = false, viewer = null, rules = RULES, analysis = null } = {}) {
  const width = state.terrain[0].length;
  const start = unit.y * width + unit.x;
  const target = to.y * width + to.x;
  if (start === target) return { turns: 0, reason: null, nearest: null, path: [] };

  const locomotion = content.units[unit.type].locomotion;
  const cost = (index) => moveCost(content, unit.type, groundAt(state, content, index % width, Math.floor(index / width)));
  const obstacles = known ? knownObstacles(state, content, unit, viewer ?? unit.faction, rules) : null;
  // Ce qui rend la cible inaccessible avant même de chercher un chemin. On
  // cherche quand même : pour les cases les plus proches.
  const regions = analysis ?? accessRegions(state, content);
  let reason = null;
  if (cost(target) === null) reason = "ground";
  else if (regionOf(regions, locomotion, unit.x, unit.y).id !== regionOf(regions, locomotion, to.x, to.y).id) reason = "region";
  else if (known && obstacles.occupants.has(target)) reason = "occupied";
  else if (known && obstacles.enemyZones.has(target)) reason = "zone";
  const passable = (index) => !known || (obstacles.occupants.get(index) !== "block" && obstacles.enemyZones.get(index) !== "block");
  // Où un tour peut finir : le départ, ou une case libre de toute unité
  // vue et de toute zone ennemie (connu) ; partout en géographie.
  const stoppable = (index) => index === start || !known || (!obstacles.occupants.has(index) && !obstacles.enemyZones.has(index));

  const { reached, firstTurn } = search(state, content, unit, { cost, passable, stoppable, target: reason === null ? target : null });
  if (reached) return { turns: reached.turn, reason: null, nearest: null, path: reached.path };
  // Inaccessible : les cases où finir le plus près de la cible. Celle de
  // départ compte pour 0 tour, l'unité y est déjà.
  const places = [...firstTurn]
    .filter(([cell]) => cell !== target && stoppable(cell))
    .map(([cell, turn]) => ({ x: cell % width, y: Math.floor(cell / width), turns: cell === start ? 0 : turn }))
    .map((place) => ({ ...place, steps: distance(place, to) }));
  const closest = Math.min(...places.map((place) => place.steps));
  const nearest = places
    .filter((place) => place.steps === closest)
    .sort((a, b) => a.turns - b.turns || a.y - b.y || a.x - b.x)
    .map(({ x, y, steps, turns }) => ({ x, y, steps, turns }));
  return { turns: null, reason: reason ?? (known ? "blocked" : "movement"), nearest, path: null };
}

// En combien de tours `unit` (sur la carte, ou imaginée : { type, faction,
// x, y }, d'aucune faction pour tout son mouvement dès le premier tour)
// rejoint CHAQUE case, par la géographie seule (comme turnsTo, known:
// false) : le champ entier d'un coup, pour qui pose la question pour
// beaucoup de cases depuis un même départ (core/overview.js, la course aux
// zones neutres).
// -> Map(index y * largeur + x -> tours) : 0 pour son départ ; absente, une
//    case qu'elle n'atteint pas.
export function turnsField(state, content, unit) {
  const width = state.terrain[0].length;
  const start = unit.y * width + unit.x;
  const cost = (index) => moveCost(content, unit.type, groundAt(state, content, index % width, Math.floor(index / width)));
  const { firstTurn } = search(state, content, unit, { cost, passable: () => true, stoppable: () => true, target: null });
  firstTurn.set(start, 0);
  return firstTurn;
}

// La recherche commune à turnsTo et turnsField. `cost(index)` le coût
// d'entrée d'une case (null : impraticable) ; `passable(index)` si l'on
// peut la traverser ; `stoppable(index)` si un tour peut y finir ; `target`
// la case où s'arrêter, ou null pour tout explorer.
// -> { reached, firstTurn } : `reached` { turn, path } si `target` est
//    atteinte, null sinon ; `firstTurn` Map(case -> premier tour où l'unité
//    y est), pour les cases sorties de la recherche.
function search(state, content, unit, { cost, passable, stoppable, target }) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const start = unit.y * width + unit.x;
  const movement = content.units[unit.type].movement;
  const left = movementLeft(state, content, unit);

  // Dijkstra sur les ÉTATS (case, tour) : à chacun, les points déjà dépensés
  // dans ce tour, le moins possible. Ordre : le tour, puis les points. Deux
  // gestes depuis un état : entrer dans une voisine si les points du tour
  // suffisent, ou FINIR LE TOUR sur sa case, si l'on peut s'y arrêter, pour
  // repartir au tour suivant avec tout son mouvement. Deux tours différents
  // sur une même case restent deux états : on ne peut pas toujours s'arrêter
  // là où l'on passe, un tour plus tôt n'est donc pas toujours meilleur.
  // Finir un tour sur une case ne sert qu'une fois, au plus tôt (les états
  // sortent dans l'ordre des tours) : la recherche reste finie, même quand
  // la cible ne s'atteint pas.
  // Chaque état retient celui d'où il vient (`from`, sa clé), pour refaire
  // le chemin à l'arrivée.
  const keyOf = (cell, turn) => `${cell}:${turn}`;
  const first = { cell: start, turn: 1, used: movement - left, from: null };
  const open = new Map([[keyOf(start, 1), first]]);
  const done = new Map();
  const pathTo = (last) => {
    const cells = [];
    for (let at = last; at.from !== null; at = done.get(at.from)) {
      if (at.cell !== done.get(at.from).cell) cells.push({ x: at.cell % width, y: Math.floor(at.cell / width) });
    }
    return cells.reverse();
  };
  const rested = new Set();
  // Le premier tour où chaque case sort de la recherche : le plus tôt où
  // l'unité y est (les états sortent dans l'ordre des tours).
  const firstTurn = new Map();
  const offer = (reached) => {
    const key = keyOf(reached.cell, reached.turn);
    if (done.has(key)) return;
    const queued = open.get(key);
    if (queued === undefined || reached.used < queued.used) open.set(key, reached);
  };
  while (open.size > 0) {
    let current = null;
    for (const candidate of open.values()) {
      if (current === null || candidate.turn < current.turn || (candidate.turn === current.turn && candidate.used < current.used)) current = candidate;
    }
    const currentKey = keyOf(current.cell, current.turn);
    open.delete(currentKey);
    done.set(currentKey, current);
    if (!firstTurn.has(current.cell)) firstTurn.set(current.cell, current.turn);
    if (current.cell === target) return { reached: { turn: current.turn, path: pathTo(current) }, firstTurn };
    if (stoppable(current.cell) && !rested.has(current.cell)) {
      rested.add(current.cell);
      offer({ cell: current.cell, turn: current.turn + 1, used: 0, from: currentKey });
    }
    for (const next of gridNeighbors(current.cell, width, height)) {
      const step = cost(next);
      if (step === null || !passable(next) || current.used + step > movement) continue;
      offer({ cell: next, turn: current.turn, used: current.used + step, from: currentKey });
    }
  }
  return { reached: null, firstTurn };
}
