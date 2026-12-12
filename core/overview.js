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
// La géographie seule, plus ce que sait la faction qui regarde du
// propriétaire des zones (core/visibility.js/knownFaction) : rien du
// brouillard ne fuit.

import { ANALYSIS } from "../config/analysis.js";
import { accessRegions } from "./regions.js";
import { sectorsOf } from "./sectors.js";
import { knownFaction } from "./visibility.js";
import { FAMILIES } from "./content.js";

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
//   sectors    : [{ key, area, owners, anchors }], dans l'ordre des secteurs
//                (core/sectors.js) : `area` la région de son QG, sinon du
//                centre de ses ancres ; `owners` les propriétaires connus de
//                ses ancres, distincts, dans leur ordre (null : neutre) ;
//                `anchors` [{ x, y, type, owner }], ses QG et zones qui
//                recrutent, ou ses zones pour une île sans base.
export function mapOverview(state, content, { viewer = null, analysis = accessRegions(state, content) } = {}) {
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
  const sectors = sectorsOf(state, content, analysis).sectors.map((sector) => {
    const anchors = sector.anchors.map((zone) => ({ x: zone.x, y: zone.y, type: zone.type, owner: ownerOf(zone) }));
    return { key: sector.key, area: sectorArea(content, anchors, width, height), owners: [...new Set(anchors.map((anchor) => anchor.owner))], anchors };
  });
  return {
    width,
    height,
    factions: state.factions.filter((faction) => !faction.defeated).length,
    symmetry: symmetryOf(state),
    recruiting,
    sectors,
  };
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
