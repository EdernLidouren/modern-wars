// LES SECTEURS — la carte découpée en théâtres, autour de ses bases
// (doc/map-analysis.md/"Les secteurs"). Communs au joueur et à l'IA : la
// description de la carte s'en sert pour dire qui est où
// (core/overview.js), une faction de l'ordinateur pour prendre une posture
// par FRONT, se défendre chez elle pendant qu'elle attaque l'aéroport d'en
// face (ai/posture.js/sectorPostures).
//
// La géographie seule, comme les régions d'accès (core/regions.js) : les
// zones, leur type et leur place, jamais leurs propriétaires ni les unités.
// Les secteurs changent donc rarement (un QG qui tombe et devient une ville,
// son `fallback`), et restent les mêmes pour toutes les factions.
//   - Les ANCRES : les QG et les zones qui recrutent, quel qu'en soit le
//     propriétaire ; deux ancres d'une même région d'accès
//     (config/analysis.js/sectors.locomotion) à `sectors.merge` pas au plus
//     l'une de l'autre, de proche en proche, ancrent un même secteur (un QG
//     et sa base).
//   - Une région qui a des zones mais aucune ancre (une île sans base)
//     fait son propre secteur, ancré sur toutes ses zones.
//   - Chaque case va au secteur de l'ancre la plus proche dans sa région ;
//     une case hors de toute région (la mer, pour l'infanterie), ou d'une
//     région sans zone, à l'ancre la plus proche tout court. À égalité, le
//     premier secteur.
// Les secteurs suivent l'ordre de lecture de leur première ancre, qui donne
// aussi leur clé ("x,y") : celle du carnet de l'IA (ai/memory.js).

import { ANALYSIS } from "../config/analysis.js";
import { distance } from "./combat.js";
import { accessRegions } from "./regions.js";

// Les secteurs de la carte de `state`. `analysis` : ses régions d'accès
// (core/regions.js/accessRegions), recalculées si absentes ; `options` :
// { locomotion, merge }, ceux de config/analysis.js par défaut.
// -> { sectors, at } : `sectors` [{ key, index, anchors, zones }], `anchors`
//    et `zones` des zones de l'état (les objets mêmes), dans l'ordre de
//    lecture ; `at(x, y)` le secteur d'une case, null sans aucun secteur.
export function sectorsOf(state, content, analysis = accessRegions(state, content), { locomotion = ANALYSIS.sectors.locomotion, merge = ANALYSIS.sectors.merge } = {}) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const labels = analysis.byLocomotion[locomotion]?.labels ?? null;
  const regionOf = (cell) => (labels === null ? -1 : labels[cell.y * width + cell.x]);
  const reading = (a, b) => a.y - b.y || a.x - b.x;
  const zones = [...state.zones].sort(reading);
  const isAnchor = (zone) => content.zones[zone.type].headquarters || content.zones[zone.type].recruits.length > 0;

  // Les ancres, réunies de proche en proche.
  const groups = [];
  for (const anchor of zones.filter(isAnchor)) {
    const near = groups.filter((group) => group.some((other) => regionOf(other) === regionOf(anchor) && distance(other, anchor) <= merge));
    const merged = [...near.flat(), anchor].sort(reading);
    for (const group of near) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  // Les régions qui ont des zones et aucune ancre.
  const anchored = new Set(groups.flat().map(regionOf));
  const islands = new Map();
  for (const zone of zones) {
    const region = regionOf(zone);
    if (region < 0 || anchored.has(region)) continue;
    if (!islands.has(region)) islands.set(region, []);
    islands.get(region).push(zone);
  }
  groups.push(...islands.values());
  groups.sort((a, b) => reading(a[0], b[0]));
  if (groups.length === 0) return { sectors: [], at: () => null };

  // Le secteur de chaque case.
  const index = new Int32Array(width * height);
  const regionsWithAnchor = new Set(groups.flat().map(regionOf));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = { x, y };
      const region = regionOf(cell);
      const local = region >= 0 && regionsWithAnchor.has(region);
      let best = -1;
      let closest = Infinity;
      groups.forEach((group, i) => {
        for (const anchor of group) {
          if (local && regionOf(anchor) !== region) continue;
          const steps = distance(anchor, cell);
          if (steps < closest) {
            closest = steps;
            best = i;
          }
        }
      });
      index[y * width + x] = best;
    }
  }
  const sectors = groups.map((anchors, i) => ({ key: `${anchors[0].x},${anchors[0].y}`, index: i, anchors, zones: [] }));
  for (const zone of zones) sectors[index[zone.y * width + zone.x]].zones.push(zone);
  return { sectors, at: (x, y) => sectors[index[y * width + x]] };
}
