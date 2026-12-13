// LA PERCEPTION — ce que sait une faction au début de son tour, rassemblé
// une fois pour toutes ses décisions (doc/ai.md/"Le tour, couche par
// couche"). Rien de plus que ce qu'elle voit, sait et se rappelle : ses
// unités, celles qu'elle voit, les ennemis qu'elle a vus et ne voit plus
// (ai/memory.js), les zones sous le propriétaire qu'elle leur connaît
// (core/visibility.js), les régions d'accès (core/regions.js) et, pour
// chaque unité qu'elle connaît, sa portée en tours (ai/reach.js), calculées
// ici une fois.

import { areAllied } from "../core/game.js";
import { visibleUnits, knownFaction } from "../core/visibility.js";
import { accessRegions } from "../core/regions.js";
import { sectorsOf } from "../core/sectors.js";
import { RULES } from "../config/rules.js";
import { distance } from "../core/combat.js";
import { reachField } from "./reach.js";
import { emptyMemory, updateMemory, ghostsOf } from "./memory.js";

// Ce que sait `factionId` de `state`. `rules` : les valeurs des règles
// (config/rules.js), dont le blocage par les zones ennemies. `memory` : sa
// mémoire relue (ai/memory.js/readMemory), vide par défaut.
// -> { factionId, turn, width, height, units, allies, enemies, remembered,
//      known, memory, zones, home, enemyHome, fields, regions, sectors, rivals, fog,
//      allied } :
//   units     : ses unités sur la carte (une unité à bord n'y est pas) ;
//   allies    : celles de ses alliés qu'elle voit, toutes ;
//   enemies   : les unités ennemies qu'elle VOIT, les seules qu'elle peut
//               viser ;
//   remembered: les ennemis qu'elle a vus et ne voit plus, des fantômes
//               tels qu'au dernier regard (ai/memory.js/ghostsOf) ;
//   known     : les deux, ce qu'elle craint et ce qui s'oppose à elle ;
//   memory    : sa mémoire, mise à jour de ce qu'elle voit ;
//   zones     : chaque zone, { zone, owner, side } : `owner` le propriétaire
//               qu'elle lui connaît, `side` "mine", "allied", "neutral" ou
//               "enemy" ;
//   home      : sa base, { zones, center } : son quartier général et ses
//               zones qui recrutent, le QG d'abord ; `center` la case qui la
//               résume (le QG, sinon la première zone qui recrute, sinon le
//               centre de ses unités), ou null ;
//   enemyHome : la même chose pour l'ennemi, d'après ce qu'elle en sait :
//               { zones, center } (les QG ennemis connus, sinon leurs zones
//               qui recrutent, sinon le centre des ennemis connus) ;
//   fields    : la portée en tours de chacune de ces unités, par id
//               (ai/reach.js/reachField), d'après ce qu'elle sait ;
//   regions   : les régions d'accès (core/regions.js) ;
//   sectors   : les secteurs de la carte (core/sectors.js/sectorsOf) ;
//   rivals    : le nombre de factions ennemies encore en jeu (au moins 1),
//               ce que tout le monde sait ;
//   fog       : la partie se joue-t-elle dans le brouillard ?
//   allied    : (a, b) -> deux factions sont-elles de la même équipe
//               (core/game.js/areAllied) ? Ce que tout le monde sait : entre
//               ses ennemis, qui défend qui.
export function perceive(state, content, factionId, rules = RULES, memory = emptyMemory()) {
  const seen = visibleUnits(state, content, factionId);
  const units = state.units.filter((unit) => unit.faction === factionId);
  const allies = seen.filter((unit) => unit.faction !== factionId && areAllied(state, unit.faction, factionId));
  const enemies = seen.filter((unit) => !areAllied(state, unit.faction, factionId));
  const remembered = updateMemory(state, content, factionId, memory);
  const ghosts = ghostsOf(remembered, new Set(enemies.map((unit) => unit.id)));
  const known = [...enemies, ...ghosts];
  const zones = state.zones.map((zone) => {
    const owner = knownFaction(zone, factionId);
    const side = owner === factionId ? "mine" : owner === null ? "neutral" : areAllied(state, owner, factionId) ? "allied" : "enemy";
    return { zone, owner, side };
  });
  const fields = new Map([...units, ...allies, ...known].map((unit) => [unit.id, reachField(state, content, unit, factionId, rules)]));
  const regions = accessRegions(state, content);
  return {
    factionId,
    turn: state.turn,
    width: state.terrain[0].length,
    height: state.terrain.length,
    units,
    allies,
    enemies,
    remembered: ghosts,
    known,
    memory: remembered,
    zones,
    home: homeOf(content, zones, "mine", units),
    enemyHome: homeOf(content, zones, "enemy", known),
    fields,
    regions,
    sectors: sectorsOf(state, content, regions),
    fog: state.fog,
    rivals: Math.max(1, state.factions.filter((faction) => !faction.defeated && !areAllied(state, faction.id, factionId)).length),
    allied: (a, b) => areAllied(state, a, b),
  };
}

// La base d'un camp (`side`) : ses QG, puis ses zones qui recrutent, dans
// l'ordre de lecture ; son centre, ou celui de ses unités `units` faute de
// zone.
function homeOf(content, zones, side, units) {
  const own = zones.filter((entry) => entry.side === side);
  const hqs = own.filter((entry) => content.zones[entry.zone.type].headquarters);
  const recruiting = own.filter((entry) => !content.zones[entry.zone.type].headquarters && content.zones[entry.zone.type].recruits.length > 0);
  const base = [...hqs, ...recruiting].map((entry) => entry.zone);
  if (base.length > 0) return { zones: base, center: { x: base[0].x, y: base[0].y } };
  if (units.length === 0) return { zones: [], center: null };
  const mean = (axis) => Math.round(units.reduce((sum, unit) => sum + unit[axis], 0) / units.length);
  return { zones: [], center: { x: mean("x"), y: mean("y") } };
}

// LE FRONT : la PROFONDEUR d'une case, sa place entre ma base et celle de
// l'ennemi, 0 sur la mienne, 1 sur la sienne. Une mesure RELATIVE : la même
// zone à six pas de ma base est au cœur de mon territoire sur une grande
// carte, sur le front d'une petite. Sa base inconnue, ma distance rapportée
// à la mesure de la carte (sa largeur plus sa hauteur) ; la mienne aussi,
// 0.5. La capture et la garnison la lisent (ai/objectives.js).
export function depthOf(view, cell) {
  const mine = view.home.center;
  const theirs = view.enemyHome.center;
  if (mine === null) return 0.5;
  const fromMine = distance(mine, cell);
  if (theirs === null) return Math.min(1, fromMine / (view.width + view.height));
  const fromTheirs = distance(theirs, cell);
  return fromMine + fromTheirs === 0 ? 0 : fromMine / (fromMine + fromTheirs);
}
