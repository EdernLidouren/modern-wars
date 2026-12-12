// LA VUE D'ENSEMBLE — ce qu'un joueur voyant saisit d'un coup d'œil en ouvrant
// une carte (doc/map-analysis.md/"La vue d'ensemble") : sa forme, sa
// symétrie, ce qui s'y recrute, et ses secteurs, qui est où. Des FAITS, pas
// des phrases : la vue les dit (view/overview.js), l'IA pourra les lire.
//
// Pour situer sans coordonnées, la carte se découpe en NEUF RÉGIONS, trois
// colonnes sur trois lignes : nord-ouest, nord, nord-est, ouest, centre,
// est, sud-ouest, sud, sud-est. Les mêmes directions que le scanner, et ce
// que dirait un voyant (« en haut à gauche »). Jamais relatives au joueur
// (« devant », « derrière ») : elles changeraient de sens d'une faction à
// l'autre.
//
// Puis les ZONES NEUTRES : combien, de quels types, et la course pour les
// prendre, de quel QG chacune est la plus proche. Par la course et non par
// les secteurs : une ville au milieu, à égale distance de deux bases, irait
// au premier secteur venu ; la course, elle, dit l'égalité.
//
// Puis le PAYSAGE : la part de chaque terrain, et ses grandes masses (une
// chaîne de montagnes, une rivière, un lac, le réseau des routes), situées
// parmi les neuf régions.
//
// Puis les DISTANCES : de son quartier général à chaque autre secteur, en
// cases (la mesure des portées), puis en tours pour quelques modèles
// d'unité (ANALYSIS.models), avec les passages qu'ils empruntent.
//
// La géographie seule, plus ce que sait la faction qui regarde du
// propriétaire des zones (core/visibility.js/knownFaction) : rien du
// brouillard ne fuit, et les tours ignorent les unités, comme l'itinéraire
// géographique (core/routes.js, known: false).

import { ANALYSIS } from "../config/analysis.js";
import { accessRegions } from "./regions.js";
import { sectorsOf } from "./sectors.js";
import { knownFaction } from "./visibility.js";
import { FAMILIES } from "./content.js";
import { turnsTo, turnsField } from "./routes.js";
import { passages } from "./passages.js";
import { distance } from "./combat.js";

// Les neuf régions, dans l'ordre de lecture : ligne par ligne du nord au
// sud, d'ouest en est. Leur index va au pavé numérique, un jour : 7-8-9 au
// nord, 1-2-3 au sud.
export const AREAS = ["northwest", "north", "northeast", "west", "center", "east", "southwest", "south", "southeast"];

// La région de la case (x, y) sur une carte de `width` sur `height`. Les
// tiers sont arrondis vers le bas : sur 14 colonnes, 5, 5 et 4.
export function areaOf(x, y, width, height) {
  const column = Math.min(2, Math.floor((x * 3) / width));
  const row = Math.min(2, Math.floor((y * 3) / height));
  return AREAS[row * 3 + column];
}

// Les symétries cherchées, de la plus forte à la plus faible : où va la case
// (x, y) d'une carte de `width` sur `height`. Celles marquées `square` ne se
// cherchent que sur une carte carrée.
//   quarter     : un quart de tour (quatre positions qui se répondent) ;
//   mirrors     : les deux miroirs à la fois (est-ouest ET nord-sud) ;
//   half        : un demi-tour (deux positions face à face, en diagonale) ;
//   westEast    : un miroir d'ouest en est (l'axe est vertical) ;
//   northSouth  : un miroir du nord au sud (l'axe est horizontal) ;
//   diagonal    : un miroir par la diagonale nord-ouest, sud-est ;
//   antidiagonal: un miroir par la diagonale nord-est, sud-ouest.
const SYMMETRIES = [
  { kind: "quarter", square: true, images: [(x, y, w) => ({ x: w - 1 - y, y: x })] },
  { kind: "mirrors", images: [(x, y, w) => ({ x: w - 1 - x, y }), (x, y, w, h) => ({ x, y: h - 1 - y })] },
  { kind: "half", images: [(x, y, w, h) => ({ x: w - 1 - x, y: h - 1 - y })] },
  { kind: "westEast", images: [(x, y, w) => ({ x: w - 1 - x, y })] },
  { kind: "northSouth", images: [(x, y, w, h) => ({ x, y: h - 1 - y })] },
  { kind: "diagonal", square: true, images: [(x, y) => ({ x: y, y: x })] },
  { kind: "antidiagonal", square: true, images: [(x, y, w, h) => ({ x: w - 1 - y, y: h - 1 - x })] },
];

// La symétrie de la carte : la plus forte de SYMMETRIES qui est exacte,
// sinon la plus forte dont chaque image garde au moins `ANALYSIS.symmetry`
// des cases (le terrain et le type de
// zone, jamais les propriétaires ni les unités : la forme du terrain de
// jeu). -> { kind, exact } (`exact` : toutes les cases se répondent), ou
// null sans symétrie.
export function symmetryOf(state, { near = ANALYSIS.symmetry } = {}) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const zoneTypes = new Map(state.zones.map((zone) => [zone.y * width + zone.x, zone.type]));
  const signature = (x, y) => `${state.terrain[y][x]}|${zoneTypes.get(y * width + x) ?? ""}`;
  // La part des cases dont l'image a la même signature.
  const share = (image) => {
    let same = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const to = image(x, y, width, height);
        if (signature(x, y) === signature(to.x, to.y)) same += 1;
      }
    }
    return same / (width * height);
  };
  // Une symétrie exacte d'abord, même plus faible : une carte qui est
  // exactement un demi-tour et presque un double miroir se dit « par
  // demi-tour », ce qui est vrai à la case près.
  const found = SYMMETRIES.filter(({ square }) => !square || width === height).map(({ kind, images }) => ({ kind, worst: Math.min(...images.map(share)) }));
  const exact = found.find((symmetry) => symmetry.worst === 1);
  if (exact) return { kind: exact.kind, exact: true };
  const close = found.find((symmetry) => symmetry.worst >= near);
  return close ? { kind: close.kind, exact: false } : null;
}

// La vue d'ensemble de la carte de `state`, telle que la sait `viewer` (une
// faction : les propriétaires qu'elle connaît ; null : les vrais, pour une
// carte qu'on choisit avant la partie). `analysis` : les régions d'accès
// (core/regions.js/accessRegions), recalculées si absentes.
// -> { width, height, factions, symmetry, recruiting, sectors } :
//   factions   : le nombre de factions encore en jeu ;
//   symmetry   : symmetryOf ;
//   recruiting : [{ type, count }], chaque type de zone du contenu qui
//                recrute, avec son nombre sur la carte (0 compris : « aucun
//                port » est une information), rangés par la famille de ce
//                qu'ils recrutent (FAMILIES : terre, air, mer), puis dans
//                l'ordre du contenu ;
//   sectors    : [{ key, area, owners, anchors, seat, distance }], dans
//                l'ordre des secteurs (core/sectors.js) : `area` la région
//                de son QG, sinon du centre de ses ancres ; `owners` les
//                propriétaires connus de ses ancres, distincts, dans leur
//                ordre (null : neutre) ; `anchors` [{ x, y, type, owner }],
//                ses QG et zones qui recrutent, ou ses zones pour une île
//                sans base ; `seat` { x, y } la case d'où il se mesure, son
//                QG, sinon sa première ancre ; `distance` celle qui le
//                sépare du QG de `from` (sectorDistance), null pour le
//                secteur de ce QG, ou sans ce QG ;
//   from       : la faction d'où se mesurent les distances : `viewer`, ou
//                sans lui (avant la partie) la première encore en jeu ;
//                null si elle n'a pas de QG ;
//   neutral    : { counts, zones } les zones que `viewer` sait neutres
//                (toutes celles sans propriétaire, sans `viewer`) :
//                `counts` [{ type, count }] par type dans l'ordre du
//                contenu, les types absents omis ; `zones`
//                [{ x, y, type, turns, nearest }] dans l'ordre de lecture,
//                `turns`
//                { faction: tours } en combien de tours `capturer` la
//                rejoint du QG de chaque faction encore en jeu (null : il ne
//                l'atteint pas ; une faction sans QG absente), `nearest` les
//                factions où ce nombre est le plus petit (vide : aucune ne
//                l'atteint).
// `models` : les types d'unité des distances (ANALYSIS.models) ;
// `capturer` : celui de la course (ANALYSIS.capturer) ; `found` :
// les passages (core/passages.js/passages) déjà calculés, le plus long de
// l'analyse, calculés ici sinon.
export function mapOverview(state, content, { viewer = null, analysis = accessRegions(state, content), models = ANALYSIS.models, capturer = ANALYSIS.capturer, found = null } = {}) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const ownerOf = (zone) => (viewer === null ? zone.faction : knownFaction(zone, viewer));
  // La famille d'un type de zone : celle de la locomotion du premier type
  // qu'il recrute (une base recrute sur terre, un port sur mer).
  const familyRank = (zone) => FAMILIES.indexOf(content.locomotions[content.units[zone.recruits[0]].locomotion].family);
  const recruiting = Object.entries(content.zones)
    .filter(([, zone]) => zone.recruits.length > 0)
    .map(([type, zone], order) => ({ type, order, rank: familyRank(zone) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ type }) => ({ type, count: state.zones.filter((zone) => zone.type === type).length }));
  // Le QG d'où se mesurent les distances : celui de `viewer`, qui connaît
  // toujours le sien ; avant la partie, celui de la première faction, la
  // question de qui choisit une carte (« à combien est l'adversaire ? »).
  const measurer = viewer ?? state.factions.find((faction) => !faction.defeated)?.id ?? null;
  const origin = measurer === null ? null : (state.zones.find((zone) => zone.faction === measurer && content.zones[zone.type].headquarters) ?? null);
  // Les modèles se vérifient quand ils servent : un contenu de
  // vérification n'a pas ceux du jeu.
  for (const type of origin === null ? [] : models) {
    if (!(type in content.units)) throw new Error(`Vue d'ensemble : modèle « ${type} » inconnu du contenu.`);
  }
  const crossings = origin === null ? null : (found ?? passages(state, content, analysis));
  const sectorMap = sectorsOf(state, content, analysis);
  const neutral = neutralZones(state, content, viewer, capturer);
  const sectors = sectorMap.sectors.map((sector) => {
    const anchors = sector.anchors.map((zone) => ({ x: zone.x, y: zone.y, type: zone.type, owner: ownerOf(zone) }));
    const { x, y } = anchors.find((anchor) => content.zones[anchor.type].headquarters) ?? anchors[0];
    const seat = { x, y };
    const home = origin !== null && sector.anchors.some((zone) => zone.x === origin.x && zone.y === origin.y);
    return {
      key: sector.key,
      area: sectorArea(content, anchors, width, height),
      owners: [...new Set(anchors.map((anchor) => anchor.owner))],
      anchors,
      seat,
      distance: origin === null || home ? null : sectorDistance(state, content, origin, seat, models, analysis, crossings),
    };
  });
  return {
    width,
    height,
    factions: state.factions.filter((faction) => !faction.defeated).length,
    symmetry: symmetryOf(state),
    recruiting,
    sectors,
    from: origin === null ? null : measurer,
    neutral: { counts: countByType(content, neutral), zones: neutral },
    landscape: landscapeOf(state),
  };
}

// Le paysage de la carte de `state` : le terrain seul, sous les zones.
// `options` : ANALYSIS.landscape.
// -> { terrains, masses } :
//   terrains : [{ terrain, cells }], chaque terrain présent et son nombre de
//              cases, du plus répandu au moins répandu (à égalité, dans
//              l'ordre de lecture de sa première case) ;
//   masses   : [{ terrain, cells, areas, span }], les masses qui comptent
//              (voir ANALYSIS.landscape), sauf celles du terrain le plus
//              répandu, le fond de la carte : de la plus grande à la plus
//              petite (à égalité, dans l'ordre de lecture). `areas` les
//              régions où elle est, dans l'ordre de AREAS ; `span`
//              "northSouth" si elle traverse la carte du nord au sud (sur
//              au moins `span` de sa hauteur, plus haute que large),
//              "westEast" d'ouest en est, null sinon.
export function landscapeOf(state, { gap, min, share, span, area, count } = ANALYSIS.landscape) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const terrainAt = (index) => state.terrain[Math.floor(index / width)][index % width];
  // Les masses : les cases d'un même terrain à `gap` cases ou moins, de
  // proche en proche, par un parcours en largeur depuis chaque case pas
  // encore prise, dans l'ordre de lecture.
  const mass = new Int32Array(width * height).fill(-1);
  const found = [];
  for (let start = 0; start < width * height; start += 1) {
    if (mass[start] !== -1) continue;
    const terrain = terrainAt(start);
    const cells = [start];
    mass[start] = found.length;
    for (let head = 0; head < cells.length; head += 1) {
      const x0 = cells[head] % width;
      const y0 = Math.floor(cells[head] / width);
      for (let y = Math.max(0, y0 - gap); y <= Math.min(height - 1, y0 + gap); y += 1) {
        for (let x = Math.max(0, x0 - gap); x <= Math.min(width - 1, x0 + gap); x += 1) {
          const index = y * width + x;
          if (mass[index] === -1 && terrainAt(index) === terrain) {
            mass[index] = found.length;
            cells.push(index);
          }
        }
      }
    }
    found.push({ terrain, cells: cells.sort((a, b) => a - b) });
  }
  const totals = new Map();
  for (const { terrain, cells } of found) totals.set(terrain, (totals.get(terrain) ?? 0) + cells.length);
  const terrains = [...totals].map(([terrain, cells]) => ({ terrain, cells })).sort((a, b) => b.cells - a.cells);
  const background = terrains[0].terrain;
  const masses = found
    .map(({ terrain, cells }) => {
      const xs = cells.map((index) => index % width);
      const ys = cells.map((index) => Math.floor(index / width));
      const columns = Math.max(...xs) - Math.min(...xs) + 1;
      const rows = Math.max(...ys) - Math.min(...ys) + 1;
      const crossing = rows >= span * height && rows > columns ? "northSouth" : columns >= span * width && columns > rows ? "westEast" : null;
      const big = cells.length >= min && (cells.length >= share * width * height || rows >= span * height || columns >= span * width);
      const tally = new Map();
      for (const index of cells) {
        const where = areaOf(index % width, Math.floor(index / width), width, height);
        tally.set(where, (tally.get(where) ?? 0) + 1);
      }
      const areas = AREAS.filter((where) => (tally.get(where) ?? 0) >= area * cells.length);
      return { terrain, cells: cells.length, areas, span: crossing, big };
    })
    .filter((candidate) => candidate.terrain !== background && candidate.big)
    .sort((a, b) => b.cells - a.cells)
    .slice(0, count)
    .map(({ terrain, cells, areas, span: crossing }) => ({ terrain, cells, areas, span: crossing }));
  return { terrains, masses };
}

// Les zones que `viewer` sait neutres (sans `viewer` : sans propriétaire),
// et la course depuis chaque QG (mapOverview, `neutral.zones`).
function neutralZones(state, content, viewer, capturer) {
  const list = state.zones.filter((zone) => (viewer === null ? zone.faction : knownFaction(zone, viewer)) === null).sort((a, b) => a.y - b.y || a.x - b.x);
  if (list.length > 0 && !(capturer in content.units)) throw new Error(`Vue d'ensemble : type « ${capturer} » inconnu du contenu.`);
  const width = state.terrain[0].length;
  // Un champ de tours par QG d'une faction encore en jeu : une recherche
  // chacun, pour toutes les zones d'un coup.
  const fields = list.length === 0 ? [] : state.factions
    .filter((faction) => !faction.defeated)
    .map((faction) => ({ faction: faction.id, home: state.zones.find((zone) => zone.faction === faction.id && content.zones[zone.type].headquarters) }))
    .filter(({ home }) => home !== undefined)
    .map(({ faction, home }) => ({ faction, field: turnsField(state, content, { id: null, type: capturer, faction: null, x: home.x, y: home.y }) }));
  const zones = list.map((zone) => {
    const turns = Object.fromEntries(fields.map(({ faction, field }) => [faction, field.get(zone.y * width + zone.x) ?? null]));
    const reached = Object.values(turns).filter((value) => value !== null);
    const best = Math.min(...reached);
    return {
      x: zone.x,
      y: zone.y,
      type: zone.type,
      turns,
      nearest: reached.length === 0 ? [] : Object.keys(turns).filter((faction) => turns[faction] === best),
    };
  });
  return zones;
}

// Des zones comptées par type, dans l'ordre du contenu, les types absents
// omis. -> [{ type, count }].
function countByType(content, zones) {
  return Object.keys(content.zones)
    .map((type) => ({ type, count: zones.filter((zone) => zone.type === type).length }))
    .filter(({ count }) => count > 0);
}

// La distance de `from` à `to` : { cells, models }.
//   cells  : en cases, la mesure des portées, à vol d'oiseau ;
//   models : [{ type, turns, reason, passages }], dans l'ordre de `models` :
//            `turns` et `reason` ceux d'une unité de ce type posée sur
//            `from`, avec tout son mouvement, par la géographie seule
//            (core/routes.js/turnsTo) ; `passages` [{ x, y }] ceux que son
//            chemin emprunte (core/passages.js), dans l'ordre où il les
//            prend, chacun par la case où il y entre ; ni celui du départ ni
//            celui de l'arrivée, d'où l'on ne passe pas : on y est.
// `found` : les passages déjà calculés.
export function sectorDistance(state, content, from, to, models, analysis, found) {
  const width = state.terrain[0].length;
  const list = models.map((type) => {
    // Une unité imaginée, d'aucune faction : tout son mouvement dès le
    // premier tour (core/movement.js/movementLeft).
    const unit = { id: null, type, faction: null, x: from.x, y: from.y };
    const { turns, reason, path } = turnsTo(state, content, unit, to, { analysis });
    const locomotion = content.units[type].locomotion;
    const ends = [from.y * width + from.x, to.y * width + to.x];
    const crossed = [];
    for (const cell of path ?? []) {
      const index = cell.y * width + cell.x;
      const passage = found.byLocomotion[locomotion].find((candidate) => candidate.cells.includes(index));
      if (!passage || ends.some((end) => passage.cells.includes(end)) || crossed.some((seen) => seen.passage === passage)) continue;
      crossed.push({ passage, x: cell.x, y: cell.y });
    }
    return { type, turns, reason, passages: crossed.map(({ x, y }) => ({ x, y })) };
  });
  return { cells: distance(from, to), models: list };
}

// La région d'un secteur : celle de son QG, s'il en a un (ce que retient un
// joueur : « bleu est au nord-est »), sinon celle du centre de ses ancres,
// arrondi à la case.
function sectorArea(content, anchors, width, height) {
  const headquarters = anchors.find((anchor) => content.zones[anchor.type].headquarters);
  if (headquarters) return areaOf(headquarters.x, headquarters.y, width, height);
  const mean = (axis) => Math.round(anchors.reduce((sum, anchor) => sum + anchor[axis], 0) / anchors.length);
  return areaOf(mean("x"), mean("y"), width, height);
}
