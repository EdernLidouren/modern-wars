// SAISIR AU PASSAGE — un capteur qui vise une zone au loin, et à qui une
// autre s'offre tout de suite, fonce sur celle-ci (doc/ai.md/"Saisir au
// passage"). Son objectif n'est jamais qu'un projet : il se réévalue au
// moment de jouer, sur l'état du moment (les ennemis que les attaques du
// tour viennent de détruire, les unités qui ont avancé), et non sur celui
// du début du tour, où le plan s'est fait (ai/assign.js).

import { reachableCells } from "../core/movement.js";
import { distance } from "../core/combat.js";
import { visibleCells, cellIndex } from "../core/visibility.js";
import { unitById, captureThreshold } from "../core/game.js";
import { strikeTurns } from "./reach.js";
import { zoneWorth } from "./objectives.js";
import { unitValue, threatFactor } from "./forces.js";
import { TUNING } from "./tuning.js";

// Les rôles qui prennent une zone, et ceux qui peuvent tout lâcher pour en
// saisir une : ni une garde, ni une alerte, ni un QG à bloquer.
const TAKERS = ["capture", "sneak", "seize", "assault"];
const OPEN = [...TAKERS, "follow", "support", "idle"];

// La zone que l'unité `unit` saisirait maintenant, au lieu de ce que prévoit
// son affectation `assignment`, ou null. Neutre ou ennemie, de quelque
// valeur, sur une case que le core lui ouvre ce tour-ci, qu'aucun autre
// capteur du plan (`plan`, les affectations) n'atteint aussi ce tour-ci, et
// assez sûre : `safety`, la valeur de l'unité rapportée à elle plus ce qui
// pourra l'y frapper le temps de la prendre (threatOver : deux tours pour un
// capteur intact, trois s'il est abîmé), plus ce qu'elle ne voit pas
// (phantomAt), moins la valeur de mes unités qui
// se battent, à deux pas au plus de la zone. Rien
// si elle atteint déjà la zone qu'elle vise, ou si elle est en train de
// capturer. La meilleure : valeur de la zone × sûreté, puis l'ordre de
// lecture. -> { zone, safety }.
export function snatchOf(state, content, view, unit, assignment, plan, rules) {
  const type = content.units[unit.type];
  if (!TUNING.snatch.play || !type.capture || unit.status !== "ready" || assignment.block || !OPEN.includes(assignment.role)) return null;
  if (state.zones.some((zone) => zone.x === unit.x && zone.y === unit.y && zone.capture > 0)) return null;
  const sides = new Map(view.zones.map(({ zone, side }) => [`${zone.x},${zone.y}`, side]));
  const near = view.zones
    .map(({ zone }) => state.zones.find((now) => now.x === zone.x && now.y === zone.y))
    .filter((zone) => ["neutral", "enemy"].includes(sides.get(`${zone.x},${zone.y}`)) && zone.faction !== unit.faction && zoneWorth(content, zone) > 0 && distance(unit, zone) <= type.movement);
  if (near.length === 0) return null;
  const cells = new Set(reachableCells(state, content, unit.id, rules).map((cell) => `${cell.x},${cell.y}`));
  const reaches = (cell) => cells.has(`${cell.x},${cell.y}`);
  if (TAKERS.includes(assignment.role) && assignment.goals.some(reaches)) return null;
  const claimed = (zone) =>
    plan.some((other) => other.unit.id !== unit.id && TAKERS.includes(other.role) && other.turns <= 1 && other.goals.some((goal) => goal.x === zone.x && goal.y === zone.y) && unitById(state, other.unit.id) !== null);
  const value = unitValue(content, unit);
  let best = null;
  for (const zone of near) {
    if (!reaches(zone) || claimed(zone)) continue;
    const cover = state.units
      .filter((other) => other.faction === unit.faction && other.id !== unit.id && !content.units[other.type].capture && distance(other, zone) <= 2)
      .reduce((sum, other) => sum + unitValue(content, other), 0);
    const exposed = Math.max(0, threatOver(state, content, view, unit, zone) + phantomAt(state, content, view, zone) - cover);
    const safety = value + exposed === 0 ? 1 : value / (value + exposed);
    if (safety < TUNING.snatch.safety) continue;
    const score = zoneWorth(content, zone) * safety;
    if (best === null || score > best.score || (score === best.score && (zone.y < best.zone.y || (zone.y === best.zone.y && zone.x < best.zone.x)))) best = { zone, safety, score };
  }
  return best === null ? null : { zone: best.zone, safety: best.safety };
}

// Ce qui pourra frapper `unit` sur `zone` avant qu'elle ne l'ait prise : les
// ennemis connus, encore en vie, qui le peuvent en autant de leurs tours
// qu'il lui en reste à tenir, chacun à sa valeur pesée par ce qu'elle craint
// de lui, divisée par ses tours. Prise dès ce tour-ci, elle ne craint que le
// prochain.
function threatOver(state, content, view, unit, zone) {
  const turns = Math.max(1, Math.ceil(captureThreshold(zone) / unit.integrity) - 1);
  let threat = 0;
  for (const enemy of view.known) {
    const alive = enemy.remembered ? enemy : unitById(state, enemy.id);
    if (alive === null) continue;
    const reach = strikeTurns(content, view.fields.get(enemy.id), zone.x, zone.y, unit.type, view.factionId);
    if (reach <= turns) threat += (unitValue(content, alive) * threatFactor(content, alive.type, unit.type)) / Math.max(1, reach);
  }
  return threat;
}

// LA MENACE FANTÔME (idée de l'utilisateur) : dans le brouillard, autour
// d'une zone ENNEMIE, ne voir personne ne dit pas qu'il n'y a personne.
// TUNING.snatch.phantom, en valeur, pour la part des cases à
// TUNING.snatch.around pas au plus que la faction ne voit pas maintenant ; 0
// sans brouillard, ou pour une zone neutre.
function phantomAt(state, content, view, zone) {
  const { phantom, around } = TUNING.snatch;
  if (!state.fog || zone.faction === null || phantom === 0) return 0;
  const seen = visibleCells(state, content, view.factionId);
  let cells = 0;
  let unseen = 0;
  for (let y = Math.max(0, zone.y - around); y <= Math.min(view.height - 1, zone.y + around); y += 1) {
    for (let x = Math.max(0, zone.x - around); x <= Math.min(view.width - 1, zone.x + around); x += 1) {
      if (distance(zone, { x, y }) > around) continue;
      cells += 1;
      if (!seen.has(cellIndex(state, x, y))) unseen += 1;
    }
  }
  return (phantom * unseen) / cells;
}
