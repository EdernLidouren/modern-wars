// LE RELEVÉ — ce qu'une faction connaît de la carte, rangé pour s'y repérer :
// ses unités, celles de ses alliés et de ses ennemis, les zones de chacun et
// les zones neutres (doc/interface.md/"Le scanner"). Headless et pur : la vue
// en fait le scanner, et l'IA y lira la même chose, avec les mêmes yeux qu'un
// joueur.
//
// Rien de ce qu'une faction ignore n'y entre : une unité ennemie seulement
// si elle la voit (jamais une unité furtive cachée), une zone sous le
// propriétaire qu'elle lui connaît (core/visibility.js). Le relevé ne peut
// donc rien trahir du brouillard ni de la furtivité.
//
// Le relevé se range en trois niveaux :
//   catégorie     : à qui est la chose, unité ou zone (CATEGORIES) ;
//   sous-catégorie : sa famille pour une unité (terrestre, aérienne,
//                   navale : `family` de sa locomotion), sa fonction pour
//                   une zone (ZONE_GROUPS) ;
//   élément       : un TYPE d'une seule faction (« tank léger vert »), qui
//                   regroupe ses exemplaires.
// Et la géométrie pour s'y retrouver : la distance en pas (celle du jeu),
// la distance à vol d'oiseau, la direction. Autour d'une case, pour le
// radar : surveyAround.

import { areAllied } from "./game.js";
import { FAMILIES } from "./content.js";
import { visibleUnits, knownFaction } from "./visibility.js";
import { distance } from "./combat.js";

// Les catégories, dans l'ordre où le joueur les parcourt.
export const CATEGORIES = ["ownUnits", "alliedUnits", "enemyUnits", "ownZones", "alliedZones", "enemyZones", "neutralZones"];

// La fonction d'une zone, déduite de ses données, dans l'ordre d'écoute :
//   strategic : un quartier général (plus tard, les zones spéciales) ;
//   base      : une zone qui recrute ;
//   economic  : toute autre, qui ne fait que rapporter (une ville).
export const ZONE_GROUPS = ["base", "strategic", "economic"];

// Les sous-catégories d'une catégorie, dans l'ordre, sans la globale.
export function subcategoriesOf(category) {
  return category.endsWith("Units") ? FAMILIES : ZONE_GROUPS;
}

// Ce que connaît `factionId`, une entrée par chose repérable, dans l'ordre
// de l'état (unités par id, zones dans l'ordre de lecture) :
//   { kind: "unit", category, subcategory, element, faction, type, x, y, unitId }
//   { kind: "zone", category, subcategory, element, faction, type, x, y }
// `faction` : celle qui la tient, telle que `factionId` la connaît (null :
// neutre) ; `element` : la clé de son élément, son type et sa faction. Les
// unités à bord d'un transport n'y sont pas : elles n'ont pas de case.
export function surveyOf(state, content, factionId) {
  const side = (owner) => (owner === factionId ? "own" : areAllied(state, owner, factionId) ? "allied" : "enemy");
  const units = visibleUnits(state, content, factionId).map((unit) => ({
    kind: "unit",
    category: `${side(unit.faction)}Units`,
    subcategory: content.locomotions[content.units[unit.type].locomotion].family,
    element: `unit:${unit.faction}:${unit.type}`,
    faction: unit.faction,
    type: unit.type,
    x: unit.x,
    y: unit.y,
    unitId: unit.id,
  }));
  const zones = state.zones.map((zone) => {
    const owner = knownFaction(zone, factionId);
    return {
      kind: "zone",
      category: owner === null ? "neutralZones" : `${side(owner)}Zones`,
      subcategory: zoneGroup(content, zone.type),
      element: `zone:${owner}:${zone.type}`,
      faction: owner,
      type: zone.type,
      x: zone.x,
      y: zone.y,
    };
  });
  return [...units, ...zones];
}

// Le relevé de `factionId` rangé depuis la case `from` : -> les catégories
// non vides, dans l'ordre de CATEGORIES,
//   [{ category, subcategories: [{ subcategory, elements }] }]
// où la première sous-catégorie est toujours la globale (`subcategory` :
// null), qui mêle toutes les autres, suivie des seules non vides, dans
// l'ordre ; `elements` : [{ element, faction, type, kind, entries }], rangés
// par leur exemplaire le plus proche de `from`, et `entries`, ses
// exemplaires (les entrées de surveyOf), du plus proche au plus loin.
// Le plus proche : à vol d'oiseau, puis en pas, puis dans l'ordre de lecture,
// pour que deux relevés du même état depuis la même case soient identiques.
export function surveyTree(state, content, factionId, from) {
  const entries = surveyOf(state, content, factionId);
  const closer = (a, b) => straightDistance(from, a) - straightDistance(from, b) || distance(from, a) - distance(from, b) || a.y - b.y || a.x - b.x;
  const group = (items) => {
    const elements = new Map();
    for (const item of [...items].sort(closer)) {
      if (!elements.has(item.element)) elements.set(item.element, { element: item.element, faction: item.faction, type: item.type, kind: item.kind, entries: [] });
      elements.get(item.element).entries.push(item);
    }
    // Les exemplaires sont déjà rangés : le premier de chaque élément est son
    // plus proche, et l'ordre d'insertion est celui des plus proches.
    return [...elements.values()];
  };
  return CATEGORIES.flatMap((category) => {
    const own = entries.filter((item) => item.category === category);
    if (own.length === 0) return [];
    const specific = subcategoriesOf(category)
      .map((subcategory) => ({ subcategory, elements: group(own.filter((item) => item.subcategory === subcategory)) }))
      .filter(({ elements }) => elements.length > 0);
    return [{ category, subcategories: [{ subcategory: null, elements: group(own) }, ...specific] }];
  });
}

// Ce que connaît `factionId` à `range` pas ou moins de la case `center`,
// parmi les catégories `categories` (toutes par défaut) : les entrées de
// surveyOf, chacune avec `steps`, sa distance en pas, rangées de la plus
// proche à la plus loin (en pas, puis à vol d'oiseau, puis dans l'ordre de
// lecture). Ce que balaie le radar (doc/interface.md/"Le radar"), et ce que
// l'IA demandera autour d'une case.
export function surveyAround(state, content, factionId, center, range, categories = CATEGORIES) {
  return surveyOf(state, content, factionId)
    .filter((item) => categories.includes(item.category))
    .map((item) => ({ ...item, steps: distance(center, item) }))
    .filter((item) => item.steps <= range)
    .sort((a, b) => a.steps - b.steps || straightDistance(center, a) - straightDistance(center, b) || a.y - b.y || a.x - b.x);
}

// La fonction d'un type de zone (voir ZONE_GROUPS).
export function zoneGroup(content, zoneType) {
  const zone = content.zones[zoneType];
  if (zone.headquarters) return "strategic";
  return zone.recruits.length > 0 ? "base" : "economic";
}

// --- Géométrie ---------------------------------------------------------------

// La distance en PAS entre deux cases : celle du jeu, des portées et du
// déplacement (orthogonale, sans diagonale).
export { distance as stepDistance };

// La distance à vol d'oiseau entre deux cases, en cases : un ordre d'idée,
// jamais une portée.
export function straightDistance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Les huit directions, dans le sens inverse des aiguilles d'une montre depuis
// l'est (l'ordre des angles).
export const DIRECTIONS = ["east", "northEast", "north", "northWest", "west", "southWest", "south", "southEast"];

// La direction de `to` vu de `from`, parmi les huit, ou null sur la même
// case. Le nord est en haut de la carte (y décroissant). Chaque direction
// couvre 45 degrés, centrés sur elle.
export function directionOf(from, to) {
  const east = to.x - from.x;
  const north = from.y - to.y;
  if (east === 0 && north === 0) return null;
  const octant = Math.round(Math.atan2(north, east) / (Math.PI / 4));
  return DIRECTIONS[(octant + 8) % 8];
}
