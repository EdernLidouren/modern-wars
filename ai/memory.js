// LA MÉMOIRE DE L'IA — ce qu'une faction de l'ordinateur retient d'un tour à
// l'autre (doc/ai.md/"La mémoire"), dans son carnet (`notes` de l'état,
// écrit par le geste core/turn.js/writeNotes). Le core n'en lit jamais
// l'intérieur : son format n'appartient qu'à l'IA, versionné ICI
// (MEMORY_VERSION), sans migration. Un carnet d'une autre version, ou
// abîmé, est oublié : l'IA repart de rien, naïve un tour, sans que rien ne
// casse. Ce qu'il retient :
//   enemies     : les unités ennemies vues, telles qu'au dernier regard,
//                 { <id>: { type, faction, number, x, y, integrity, seen } },
//                 `seen` le tour où elle les a vues ;
//   assignments : l'objectif de chacune de ses unités au tour précédent,
//                 { <id d'unité>: clé d'objectif (objectiveKey) } ;
//   formations  : depuis quand chacune de ses formations se rallie,
//                 { <clé d'objectif>: tour } (ai/assign.js : sa patience) ;
//   calls       : depuis quand chacun de ses duos appelle un renfort, de
//                 même (ai/squads.js : le moment de renoncer) ;
//   posture     : sa posture au tour précédent et depuis quand elle la
//                 tient, { name, since }, ou null (ai/posture.js) ;
//   sectors     : la posture de chaque secteur où elle joue, de même,
//                 { <clé de secteur>: { name, since } } (core/sectors.js) ;
//   fronts      : le calme et l'échange de chaque secteur, tirés de son
//                 journal (ai/fronts.js/frontsOf), { <clé de secteur>: {
//                 hit, log: [{ turn, dealt, taken }] } } ;
//   axis        : son axe au tour précédent et depuis quand elle le tient,
//                 { key, since } (la case de sa zone cible, "x,y"), ou
//                 null (ai/fronts.js/axisOf).
// Rien que ce que la faction a vu : la mémoire ne lit jamais une unité
// qu'elle ne voit pas.

import { TUNING } from "./tuning.js";
import { POSTURES } from "./posture.js";
import { frontsOf } from "./fronts.js";
import { visibleUnits, canSee } from "../core/visibility.js";
import { areAllied, isPlainObject } from "../core/game.js";

// La version du format du carnet : à monter à chaque changement de forme.
//   1 : ennemis vus, affectations ;
//   2 : le ralliement des formations ;
//   3 : la posture ;
//   4 : la posture de chaque secteur ;
//   5 : les fronts ;
//   6 : l'axe, un secteur ;
//   7 : l'axe, une zone ;
//   8 : les appels de renfort des duos.
export const MEMORY_VERSION = 8;

// Une mémoire vide.
export function emptyMemory() {
  return { version: MEMORY_VERSION, enemies: {}, assignments: {}, formations: {}, calls: {}, posture: null, sectors: {}, fronts: {}, axis: null };
}

// La mémoire de `factionId` dans `state`, relue de son carnet : vide s'il
// n'y en a pas, s'il est d'une autre version, ou s'il ne tient pas debout
// (toute donnée relue est suspecte).
export function readMemory(state, content, factionId) {
  const notes = state.notes?.[factionId];
  return isValidMemory(state, content, notes) ? structuredClone(notes) : emptyMemory();
}

function isValidMemory(state, content, notes) {
  if (!isPlainObject(notes) || notes.version !== MEMORY_VERSION) return false;
  if (!isPlainObject(notes.enemies) || !isPlainObject(notes.assignments) || !isPlainObject(notes.formations) || !isPlainObject(notes.calls) || !isPlainObject(notes.sectors) || !isPlainObject(notes.fronts)) return false;
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const factions = new Set(state.factions.map((faction) => faction.id));
  const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  for (const [id, enemy] of Object.entries(notes.enemies)) {
    if (!/^\d+$/.test(id) || !isPlainObject(enemy)) return false;
    if (!Object.hasOwn(content.units, enemy.type) || !factions.has(enemy.faction)) return false;
    if (!integer(enemy.number, 1, Infinity) || !integer(enemy.x, 0, width - 1) || !integer(enemy.y, 0, height - 1)) return false;
    if (!integer(enemy.integrity, 1, 100) || !integer(enemy.seen, 1, state.turn)) return false;
  }
  if (!Object.values(notes.calls).every((since) => integer(since, 1, state.turn))) return false;
  if (!Object.values(notes.formations).every((since) => integer(since, 1, state.turn))) return false;
  const isStance = (stance) => isPlainObject(stance) && POSTURES.includes(stance.name) && integer(stance.since, 1, state.turn);
  if (notes.posture !== null && !isStance(notes.posture)) return false;
  if (!Object.entries(notes.sectors).every(([key, stance]) => /^\d+,\d+$/.test(key) && isStance(stance))) return false;
  const amount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  const isEntry = (entry) => isPlainObject(entry) && integer(entry.turn, 1, state.turn) && amount(entry.dealt) && amount(entry.taken);
  const isFront = (front) => isPlainObject(front) && (front.hit === null || integer(front.hit, 1, state.turn)) && Array.isArray(front.log) && front.log.every(isEntry);
  if (!Object.entries(notes.fronts).every(([key, front]) => /^\d+,\d+$/.test(key) && isFront(front))) return false;
  if (notes.axis !== null && !(isPlainObject(notes.axis) && typeof notes.axis.key === "string" && /^\d+,\d+$/.test(notes.axis.key) && integer(notes.axis.since, 1, state.turn))) return false;
  return Object.entries(notes.assignments).every(([id, key]) => /^\d+$/.test(id) && typeof key === "string");
}

// La mémoire mise à jour d'après ce que voit `factionId` dans `state` :
// chaque ennemi vu est noté tel qu'il est ; un ennemi noté mais plus vu est
// oublié si sa case est en vue (il n'y est plus, ou s'y cache : elle ne
// peut pas le savoir), si elle a été vue trop longtemps avant
// (TUNING.memory.forget tours), ou si sa faction a perdu ; il reste sinon,
// tel qu'au dernier regard. `assignments` : les affectations à retenir
// ([{ unit, objective }], ai/assign.js), null pour garder celles notées ;
// `formations` : celles du tour (ai/assign.js/planOf), dont on retient le
// début du ralliement et celui de l'appel, null pour garder ce qui est noté ; `posture` celle
// du tour (ai/posture.js/postureOf), null pour garder celle notée ;
// `sectors` les postures des secteurs (sectorPostures), dont on retient
// celles où elle joue, null pour garder celles notées ; `at(x, y)` le
// secteur d'une case (core/sectors.js), pour tirer les fronts de son
// journal (ai/fronts.js/frontsOf), null pour garder ceux notés. Appelée en
// fin de tour : son journal raconte alors les tours des autres depuis le
// sien, puis le sien, chaque évènement une seule fois d'un tour à l'autre.
// `axis` : celui du tour (ai/fronts.js/axisOf, son `axis`) ; null (aucun
// ce tour-ci, faute de surplus) ou undefined gardent celui noté, qui ne
// revient que s'il est encore candidat.
export function updateMemory(state, content, factionId, memory, assignments = null, formations = null, posture = null, sectors = null, at = null, axis = undefined) {
  const enemies = {};
  const seen = visibleUnits(state, content, factionId).filter((unit) => !areAllied(state, unit.faction, factionId));
  const seenIds = new Set(seen.map((unit) => String(unit.id)));
  const defeated = new Set(state.factions.filter((faction) => faction.defeated).map((faction) => faction.id));
  for (const [id, enemy] of Object.entries(memory.enemies)) {
    if (seenIds.has(id) || defeated.has(enemy.faction)) continue;
    if (state.turn - enemy.seen > TUNING.memory.forget) continue;
    if (canSee(state, content, factionId, enemy.x, enemy.y)) continue;
    enemies[id] = enemy;
  }
  for (const unit of seen) {
    enemies[unit.id] = { type: unit.type, faction: unit.faction, number: unit.number, x: unit.x, y: unit.y, integrity: unit.integrity, seen: state.turn };
  }
  const kept =
    assignments === null
      ? memory.assignments
      : Object.fromEntries(assignments.filter(({ objective }) => objective !== null).map(({ unit, objective }) => [unit.id, objectiveKey(objective)]));
  const rallies =
    formations === null ? memory.formations : Object.fromEntries(formations.filter((formation) => formation.state === "gather").map((formation) => [formation.key, formation.since]));
  const calls = formations === null ? memory.calls : Object.fromEntries(formations.filter((formation) => formation.calling).map((formation) => [formation.key, formation.since]));
  const stance = posture === null ? memory.posture : { name: posture.name, since: posture.since };
  const fronts =
    sectors === null
      ? memory.sectors
      : Object.fromEntries(sectors.filter((entry) => !entry.inherited).map((entry) => [entry.sector.key, { name: entry.name, since: entry.since }]));
  const battles = at === null ? memory.fronts : frontsOf(content, memory.fronts, state.journals?.[factionId] ?? [], factionId, at, state.turn);
  const push = axis === undefined || axis === null ? memory.axis : { key: axis.key, since: axis.since };
  return { version: MEMORY_VERSION, enemies: sortedById(enemies), assignments: kept, formations: rallies, calls, posture: stance, sectors: fronts, fronts: battles, axis: push };
}

// Les ennemis retenus sans être vus : des unités FANTÔMES, telles qu'au
// dernier regard, pour la perception (ai/perception.js) ; dans l'ordre des
// ids. Chacune porte `remembered: true` et `seen`. Leurs munitions sont
// inconnues : on les suppose armées.
export function ghostsOf(memory, visibleIds) {
  return Object.entries(memory.enemies)
    .filter(([id]) => !visibleIds.has(Number(id)))
    .map(([id, enemy]) => ({ id: Number(id), ...enemy, status: "ready", spent: 0, hidden: false, cargo: [], remembered: true }))
    .sort((a, b) => a.id - b.id);
}

// La clé d'un objectif, stable d'un tour à l'autre : sa sorte et sa case,
// ou l'unité visée.
export function objectiveKey(objective) {
  return objective.kind === "destroy" ? `destroy:${objective.unit.id}` : `${objective.kind}:${objective.x},${objective.y}`;
}

function sortedById(table) {
  return Object.fromEntries(Object.entries(table).sort(([a], [b]) => Number(a) - Number(b)));
}
