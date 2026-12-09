// LES RÉGIONS D'ACCÈS — la géographie de la carte vue par chaque locomotion
// (doc/map-analysis.md/"Les régions d'accès") ; et LES RÉGIONS DE TERRAIN, son
// paysage (doc/map-analysis.md/"Les régions de terrain"), à la fin. Une région d'accès, ce sont
// les cases qu'une locomotion peut rejoindre de proche en proche, chacune lui
// étant praticable : une vallée fermée de montagnes est une région à elle
// seule pour les chenilles, pas pour l'infanterie qui franchit les montagnes.
// Ce qu'un joueur voyant devine d'un coup d'œil (« cette île ne s'atteint que
// par la mer ou les airs »), et ce dont l'IA aura besoin pour estimer ses
// besoins en transport.
//
// La géographie PURE : le terrain et les zones (leur type et leur place),
// jamais les unités ni les propriétaires des zones. Elle ne change donc
// presque jamais : seulement si un quartier général tombe et devient un type
// de zone aux coûts de mouvement différents (son `fallback`,
// doc/content.md). Qui la garde en cache la recalcule alors.
// Chaque locomotion a ses régions : une locomotion amphibie, qui passe sur
// terre et sur mer, en a simplement de plus grandes, sans cas particulier.

import { groundAt } from "./game.js";
import { gridComponents, gridRegions } from "./grid.js";

// Les régions d'accès de toutes les locomotions du contenu.
// -> { width, height, byLocomotion } : `byLocomotion[locomotion]` vaut
//   { labels, regions } ; `labels` (Int32Array, une entrée par case
//   y * width + x) donne le numéro de la région de chaque case, -1 si la
//   locomotion ne peut pas s'y tenir ; `regions` : [{ id, locomotion, cells,
//   box, zones }], `cells` les index de ses cases dans l'ordre de lecture,
//   `box` le rectangle qui la contient ({ minX, minY, maxX, maxY }), `zones`
//   les zones qu'elle contient ([{ x, y, type }], dans l'ordre de lecture).
// Les numéros suivent l'ordre de lecture de la première case de chaque région.
export function accessRegions(state, content) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const byLocomotion = {};
  for (const locomotion of Object.keys(content.locomotions)) {
    const { labels, components } = gridComponents(width, height, (x, y) => {
      // Un coût absent : le sol est impraticable à cette locomotion
      // (core/content.js/moveCost, ici par locomotion et non par unité).
      const cost = groundAt(state, content, x, y).moveCosts[locomotion];
      return cost !== undefined && cost !== null;
    });
    const regions = components.map(({ id, cells }) => ({
      id,
      locomotion,
      cells,
      box: boxOf(cells, width),
      zones: state.zones
        .filter((zone) => labels[zone.y * width + zone.x] === id)
        .map(({ x, y, type }) => ({ x, y, type }))
        .sort((a, b) => a.y - b.y || a.x - b.x),
    }));
    byLocomotion[locomotion] = { labels, regions };
  }
  return { width, height, byLocomotion };
}

// La région d'accès de `locomotion` qui contient (x, y), ou null si la
// locomotion ne peut pas s'y tenir.
export function regionOf(analysis, locomotion, x, y) {
  const { labels, regions } = analysis.byLocomotion[locomotion];
  const id = labels[y * analysis.width + x];
  return id === -1 ? null : regions[id];
}

// Les régions d'accès qui contiennent (x, y), REGROUPÉES : les locomotions
// dont la région est exactement la même (les mêmes cases) n'en font qu'une.
// Sur une plaine ouverte, l'infanterie, les chenilles et les roues partagent
// souvent la même ; une montagne ou un fleuve les séparent.
// -> [{ locomotions, region }], dans l'ordre des locomotions du contenu ;
//   `region` est celle de la première locomotion du groupe.
export function regionsAt(analysis, x, y) {
  const groups = [];
  for (const locomotion of Object.keys(analysis.byLocomotion)) {
    const region = regionOf(analysis, locomotion, x, y);
    if (region === null) continue;
    const same = groups.find((group) => sameCells(group.region.cells, region.cells));
    if (same) same.locomotions.push(locomotion);
    else groups.push({ locomotions: [locomotion], region });
  }
  return groups;
}

// Les régions où la faction `factionId` fait naître ses unités : pour chaque
// locomotion qu'au moins une de ses zones recrute, les numéros des régions
// qui contiennent une telle zone. Ses zones telles qu'elles SONT : une
// faction sait toujours ce qui lui appartient.
// -> { [locomotion]: Set de numéros de région } ; une locomotion qu'aucune
//   de ses zones ne recrute n'y figure pas.
export function recruitRegions(state, content, analysis, factionId) {
  const byLocomotion = {};
  for (const zone of state.zones) {
    if (zone.faction !== factionId) continue;
    for (const unitType of content.zones[zone.type].recruits) {
      const locomotion = content.units[unitType].locomotion;
      const region = regionOf(analysis, locomotion, zone.x, zone.y);
      // Une zone recrute toujours des unités qui peuvent s'y tenir
      // (doc/content.md) : la région existe. Par prudence, rien sinon.
      if (region === null) continue;
      (byLocomotion[locomotion] ??= new Set()).add(region.id);
    }
  }
  return byLocomotion;
}

// La région `region` (d'une locomotion) est-elle une ÎLE pour la faction
// dont `recruits` dit où elle recrute (recruitRegions) ? Une île : une
// région qui contient des zones, mais aucune de ses zones qui recrutent
// cette locomotion. Ses unités de cette locomotion n'y arrivent donc qu'en
// transport, et n'en partent pas sans lui (doc/map-analysis.md/"Les îles").
// -> null quand la question ne se pose pas (la faction ne recrute cette
//   locomotion nulle part), sinon vrai ou faux.
export function isIsland(recruits, region) {
  const home = recruits[region.locomotion];
  if (home === undefined) return null;
  return region.zones.length > 0 && !home.has(region.id);
}

// Les mêmes cases, dans le même ordre (celui de lecture, pour toutes).
function sameCells(a, b) {
  return a.length === b.length && a.every((cell, i) => cell === b[i]);
}

// Le rectangle qui contient les cases `cells` (index de case).
function boxOf(cells, width) {
  const xs = cells.map((index) => index % width);
  const ys = cells.map((index) => Math.floor(index / width));
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

// Les régions de terrain : les cases voisines du même terrain, par un côté
// ou par un coin (deux bois qui se touchent par un coin font une seule
// forêt). Le paysage de la carte : ses forêts, ses chaînes de montagnes, ses
// mers, son réseau de routes. Le terrain SOUS les zones (une ville bâtie en
// forêt reste dans la forêt), jamais les unités : il ne change jamais.
// -> { width, height, labels, regions } : `labels` (Int32Array) donne le
//   numéro de la région de chaque case ; `regions` : [{ id, terrain, cells,
//   box }], `cells` dans l'ordre de lecture, `box` le rectangle qui la
//   contient. Les numéros suivent l'ordre de lecture de la première case.
export function terrainRegions(state) {
  const height = state.terrain.length;
  const width = state.terrain[0].length;
  const { labels, regions } = gridRegions(width, height, (x, y) => state.terrain[y][x], { diagonals: true });
  return {
    width,
    height,
    labels,
    regions: regions.map(({ id, key, cells }) => ({ id, terrain: key, cells, box: boxOf(cells, width) })),
  };
}

// La région de terrain qui contient (x, y).
export function terrainRegionAt(landscape, x, y) {
  return landscape.regions[landscape.labels[y * landscape.width + x]];
}
