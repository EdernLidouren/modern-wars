// LES MENACES — les cases que chaque unité peut frapper à son prochain tour,
// et ce qu'elle y ferait (doc/interface.md/"Les menaces"). Headless et pur :
// la vue en fait la vision tactique du joueur, l'IA y lira où elle risque
// quoi et ce qu'elle peut infliger, avec les mêmes yeux qu'un joueur.
//
// Une estimation, jamais une promesse. Chaque unité est prise seule, avec
// tout son mouvement et son intégrité actuelle : la carte ignore que deux
// unités ne peuvent pas finir sur la même case, qu'une unité qui riposte ou
// qui tombe n'attaque plus, et que le terrain change d'ici là.
//
// Tout se calcule d'après le SAVOIR d'une faction, `viewer` : seules les
// unités qu'elle voit menacent (jamais une unité furtive cachée, ni une unité
// dans le brouillard), et leurs trajets passent par ce qu'elle sait de la
// carte (core/movement.js/reachableCells, option `viewer`).
//
// Une arme menace :
//   - si l'unité a les munitions de son tir ;
//   - les cases à sa portée (de minRange à maxRange pas) depuis chaque case
//     où l'unité peut aller, la sienne comprise, si elle tire après un
//     déplacement ; depuis sa seule case, sinon ;
//   - une unité seulement si elle peut viser sa classe (dégâts de base > 0).
//
// La carte se calcule une fois pour un état et un savoir (threatMap) ; on
// l'interroge ensuite case par case (threatsAt), autant qu'on veut.

import { WEAPON_SLOTS, moveCost } from "./content.js";
import { unitById, areAllied, groundAt } from "./game.js";
import { visibleUnits } from "./visibility.js";
import { reachableCells } from "./movement.js";
import { damageOf, classOf, distance } from "./combat.js";
import { straightDistance } from "./survey.js";
import { RULES } from "../config/rules.js";

// La carte des menaces que connaît `viewer` : pour chaque case, les armes
// qui peuvent la frapper au prochain tour de leur unité, de tous les camps.
// -> { viewer, width, cells }, où `cells[y * width + x]` est la liste des
// { unitId, slot }, rangée par id d'unité puis dans l'ordre de WEAPON_SLOTS.
export function threatMap(state, content, viewer) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const cells = Array.from({ length: width * height }, () => []);
  const units = [...visibleUnits(state, content, viewer)].sort((a, b) => a.id - b.id);
  for (const unit of units) {
    const weapons = content.units[unit.type].weapons;
    // Les cases d'où l'unité pourrait tirer après s'être déplacée : calculées
    // une fois, et seulement si une de ses armes le permet.
    let moved = null;
    for (const slot of WEAPON_SLOTS) {
      const weapon = weapons[slot];
      if (!weapon || unit.ammo < weapon.ammoCost) continue;
      if (weapon.afterMove && moved === null) moved = reachableCells(state, content, unit.id, RULES, { viewer, fullMovement: true });
      const origins = weapon.afterMove ? moved : [{ x: unit.x, y: unit.y }];
      const struck = new Set();
      for (const origin of origins) {
        for (const cell of ringCells(origin, weapon.minRange, weapon.maxRange, width, height)) struck.add(cell);
      }
      for (const cell of struck) cells[cell].push({ unitId: unit.id, slot });
    }
  }
  return { viewer, width, cells };
}

// Les menaces sur la case (x, y), lues dans `map` : une entrée par unité,
//   { unitId, slots, slot, damage }
// `slots` : ses armes qui atteignent la case. `side` : "enemy" (les unités
// ennemies du savoir de la carte, par défaut) ou "allied" (les siennes et
// celles de ses alliés). `subject` : l'unité menacée, supposée posée sur
// (x, y), sa couverture comprise ; alors seules restent les unités qui
// peuvent viser sa classe, avec leur meilleure arme (`slot`) et les dégâts
// estimés (`damage`), rangées des plus forts aux plus faibles, puis par id ;
// sans sujet, `slot` et `damage` valent null, et l'ordre est celui des ids.
export function threatsAt(state, content, map, x, y, { side = "enemy", subject = null } = {}) {
  const wanted = (faction) => (side === "allied") === areAllied(state, map.viewer, faction);
  const byUnit = new Map();
  for (const { unitId, slot } of map.cells[y * map.width + x]) {
    const unit = unitById(state, unitId);
    if (!wanted(unit.faction)) continue;
    if (!byUnit.has(unitId)) byUnit.set(unitId, { unitId, slots: [], slot: null, damage: null });
    byUnit.get(unitId).slots.push(slot);
  }
  const threats = [...byUnit.values()];
  if (subject === null) return threats;
  const placed = { ...subject, x, y };
  const targetClass = classOf(content, placed);
  return threats
    .map((threat) => {
      const attacker = unitById(state, threat.unitId);
      let best = null;
      for (const slot of threat.slots) {
        const weapon = content.units[attacker.type].weapons[slot];
        if (!((weapon.damage[targetClass] ?? 0) > 0)) continue;
        const damage = damageOf(state, content, attacker, placed, weapon);
        if (best === null || damage > best.damage) best = { slot, damage };
      }
      return best && { ...threat, ...best };
    })
    .filter((threat) => threat !== null && threat.unitId !== subject.id)
    .sort((a, b) => b.damage - a.damage || a.unitId - b.unitId);
}

// La case sûre la plus proche de `from`, lue dans `map` : celle qu'aucune
// arme ennemie ne peut frapper (doc/interface.md/"Les menaces").
//   subject : l'unité à mettre à l'abri, ou null. Avec elle, seules comptent
//             les armes qui peuvent la viser, et seules les cases où elle
//             peut se tenir (un sol praticable, libre de toute unité qu'on
//             voit) ; sans elle, toute menace ennemie compte, partout ;
//   cells   : les cases parmi lesquelles chercher ([{ x, y }], ex. les
//             destinations d'un déplacement), au lieu de toute la carte ;
//   covered : ne retenir que les cases qu'au moins une de ses unités ou
//             d'un allié (autre que le sujet) peut frapper : à l'abri, et
//             sous la protection des siens.
// -> null s'il n'y a aucune case candidate (aucune couverte), sinon
//   { x, y, steps, safe, level, count } : `safe` si rien ne la menace ;
//   sinon, faute de case sûre, la MOINS menacée, `level` étant le plus gros
//   dégât estimé contre le sujet (le nombre de menaces sans sujet) et
//   `count` le nombre d'unités ennemies qui la menacent. À égalité, la plus
//   proche en pas, puis à vol d'oiseau, puis dans l'ordre de lecture.
export function safestCell(state, content, map, from, { subject = null, cells = null, covered = false } = {}) {
  const width = map.width;
  const height = state.terrain.length;
  const occupied = new Set(
    visibleUnits(state, content, map.viewer)
      .filter((unit) => subject === null || unit.id !== subject.id)
      .map((unit) => unit.y * width + unit.x)
  );
  const standable = (x, y) => subject === null || (moveCost(content, subject.type, groundAt(state, content, x, y)) !== null && !occupied.has(y * width + x));
  const candidates = cells ?? Array.from({ length: width * height }, (_, i) => ({ x: i % width, y: Math.floor(i / width) })).filter(({ x, y }) => standable(x, y));
  const rated = [];
  for (const { x, y } of candidates) {
    if (covered) {
      const allies = threatsAt(state, content, map, x, y, { side: "allied" }).filter((threat) => subject === null || threat.unitId !== subject.id);
      if (allies.length === 0) continue;
    }
    const enemies = threatsAt(state, content, map, x, y, { side: "enemy", subject });
    const level = subject === null ? enemies.length : enemies[0]?.damage ?? 0;
    rated.push({ x, y, steps: distance(from, { x, y }), safe: enemies.length === 0, level, count: enemies.length });
  }
  if (rated.length === 0) return null;
  rated.sort(
    (a, b) =>
      Number(b.safe) - Number(a.safe) ||
      a.level - b.level ||
      a.count - b.count ||
      a.steps - b.steps ||
      straightDistance(from, a) - straightDistance(from, b) ||
      a.y - b.y ||
      a.x - b.x
  );
  return rated[0];
}

// Les cases à `min` à `max` pas de `origin`, dans la carte (index de case).
function ringCells(origin, min, max, width, height) {
  const cells = [];
  for (let dy = -max; dy <= max; dy += 1) {
    const reach = max - Math.abs(dy);
    for (let dx = -reach; dx <= reach; dx += 1) {
      const steps = Math.abs(dx) + Math.abs(dy);
      const x = origin.x + dx;
      const y = origin.y + dy;
      if (steps < min || x < 0 || y < 0 || x >= width || y >= height) continue;
      cells.push(y * width + x);
    }
  }
  return cells;
}
