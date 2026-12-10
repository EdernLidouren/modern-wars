// LE RECRUTEMENT — ce que recrute une faction de l'ordinateur, à la fin de
// son tour, une fois ses unités parties (doc/ai.md/"Le recrutement").
//
// Chaque type recrutable a un BESOIN, qui pèse ensemble :
//   - la doctrine : la part de l'armée (en valeur) que vise son groupe
//     (TUNING.recruit.groups, le tableau général), moins celle qu'il tient
//     déjà : une armée moyenne, qui ne se laisse pas surprendre ;
//   - la riposte : les ennemis connus (vus ou retenus) dont il figure dans
//     les listes de menaces, chacun à sa part de l'armée ennemie et à ce
//     qu'il reste à contrer de lui : une armée taillée contre l'ennemi ;
//   - TUNING.recruit.specialize tient la balance entre les deux ;
//   - le manque de capteurs, s'il y a des zones à prendre ;
//   - moins la part que le type tient déjà (TUNING.recruit.variety), pour
//     varier dans un même groupe.
// Chaque zone qui recrute, de la plus proche de l'ennemi à la plus
// lointaine, parcourt les types qu'elle propose (et qui peuvent atteindre
// quelque chose depuis elle) du plus fort besoin au moindre, et s'arrête au
// premier qu'elle peut payer, ou payer bientôt : dans ses fonds, elle le
// recrute ; hors de ses fonds mais à TUNING.recruit.saveTurns tours de
// revenu au plus, elle ÉPARGNE pour lui et la faction ne recrute plus rien
// ce tour-ci ; trop cher même ainsi, elle passe au suivant. Elle n'achète
// donc pas une infanterie faute de mieux quand un char est à deux tours.

import { TUNING } from "./tuning.js";
import { unitValue } from "./forces.js";
import { reachField, turnsNear } from "./reach.js";
import { recruitOptions } from "../core/recruit.js";
import { incomeOf } from "../core/game.js";
import { distance } from "../core/combat.js";

const LEVELS = ["critical", "serious"];

// Le groupe de chaque type, d'après TUNING.recruit.groups.
const GROUP_OF = new Map(Object.entries(TUNING.recruit.groups).flatMap(([group, types]) => types.map((type) => [type, group])));

// Le groupe d'un type d'unité, ou null s'il n'en a pas (jamais recruté).
export function groupOf(type) {
  return GROUP_OF.get(type) ?? null;
}

// Les zones où `view.factionId` peut recruter, dans l'ordre où recruter :
// la plus proche d'un ennemi connu (ou de la base ennemie, sans ennemi
// connu), puis l'ordre de lecture.
export function recruitingZones(content, view) {
  const fronts = view.known.length > 0 ? view.known : view.enemyHome.center !== null ? [view.enemyHome.center] : [];
  const front = (zone) => (fronts.length === 0 ? 0 : Math.min(...fronts.map((enemy) => distance(enemy, zone))));
  return view.zones
    .filter(({ zone, side }) => side === "mine" && content.zones[zone.type].recruits.length > 0)
    .map(({ zone }) => zone)
    .sort((a, b) => front(a) - front(b) || a.y - b.y || a.x - b.x);
}

// Le besoin de chaque type de `types`, d'après mes unités `mine` (celles de
// la carte, recrues du tour comprises), la perception `view` et les
// objectifs. -> Map type -> { need, doctrine, counter, capture, variety }.
export function needsOf(content, view, objectives, mine, types) {
  const { recruit } = TUNING;
  const army = mine.filter((unit) => groupOf(unit.type) !== null);
  const total = army.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const shareOf = (keep) => (total === 0 ? 0 : army.filter(keep).reduce((sum, unit) => sum + unitValue(content, unit), 0) / total);

  // La doctrine, ramenée aux groupes recrutables.
  const groups = new Set(types.map(groupOf));
  const weight = [...groups].reduce((sum, group) => sum + recruit.doctrine[group], 0);
  const doctrine = (group) => (weight === 0 ? 0 : recruit.doctrine[group] / weight) - shareOf((unit) => groupOf(unit.type) === group);

  // La riposte : pour chaque ennemi connu, sa part de l'armée ennemie, et ce
  // qui reste à contrer de lui (sa valeur face à celle de mes unités dans
  // ses listes de menaces).
  const enemyTotal = view.known.reduce((sum, enemy) => sum + unitValue(content, enemy), 0);
  const counter = (type) => {
    let score = 0;
    for (const enemy of view.known) {
      const lists = content.units[enemy.type].threats ?? {};
      const level = LEVELS.find((name) => (lists[name] ?? []).includes(type));
      if (level === undefined || enemyTotal === 0) continue;
      const value = unitValue(content, enemy);
      const answered = mine.filter((unit) => LEVELS.some((name) => (lists[name] ?? []).includes(unit.type))).reduce((sum, unit) => sum + unitValue(content, unit), 0);
      score += (TUNING.threat[level] / TUNING.threat.critical) * (value / enemyTotal) * (value / (value + answered));
    }
    return score;
  };

  // Le manque de capteurs.
  const zonesToTake = objectives.filter((objective) => objective.kind === "capture").length;
  const wanted = Math.min(recruit.capturers, zonesToTake);
  const capturers = mine.filter((unit) => content.units[unit.type].capture).length;
  const missing = wanted === 0 ? 0 : Math.max(0, wanted - capturers) / wanted;

  const needs = new Map();
  for (const type of types) {
    const entry = {
      doctrine: doctrine(groupOf(type)),
      counter: counter(type),
      capture: content.units[type].capture ? recruit.capture * missing : 0,
      variety: recruit.variety * shareOf((unit) => unit.type === type),
    };
    entry.need = (1 - recruit.specialize) * entry.doctrine + recruit.specialize * entry.counter + entry.capture - entry.variety;
    needs.set(type, entry);
  }
  return needs;
}

// Ce que recrute la faction qui joue (`view.factionId`) dans `state`, sans
// le faire : la suite des recrues, et l'épargne s'il y en a une.
// `recruitAt(state, zone, type)` : le geste (core/turn.js/recruitUnit),
// rendu par l'appelant -> { state, status, unitId }.
// -> { state, actions } : actions [{ kind: "recruit", zone, type, cost,
//    need, needs }] ou [{ kind: "save", zone, type, cost, funds, income }],
//    `needs` les trois plus forts besoins de la zone, [{ type, need }].
export function recruitTurn(state, content, view, objectives, rules, recruitAt) {
  let current = state;
  const actions = [];
  const income = incomeOf(state, content, view.factionId);
  const reaches = new Map();
  for (const zone of recruitingZones(content, view)) {
    const offer = recruitOptions(current, content, zone.x, zone.y);
    if (offer.status !== "ok") continue;
    const options = offer.options.filter(({ type }) => groupOf(type) !== null && reachesSomething(current, content, view, zone, type, rules, reaches));
    if (options.length === 0) continue;
    const mine = current.units.filter((unit) => unit.faction === view.factionId);
    const needs = needsOf(content, view, objectives, mine, options.map(({ type }) => type));
    // Le plus fort besoin, puis le moins cher, puis l'ordre du contenu.
    const ranked = options.map((option, rank) => ({ ...option, rank, need: needs.get(option.type).need })).sort((a, b) => b.need - a.need || a.cost - b.cost || a.rank - b.rank);
    const top = ranked.slice(0, 3).map(({ type, need }) => ({ type, need }));
    const funds = current.factions.find((faction) => faction.id === view.factionId).funds;
    const soon = (option) => option.cost - funds <= income * TUNING.recruit.saveTurns;
    const chosen = ranked.find((option) => option.affordable || soon(option));
    if (chosen === undefined) continue;
    if (!chosen.affordable) {
      actions.push({ kind: "save", zone, type: chosen.type, cost: chosen.cost, funds, income, needs: top });
      break;
    }
    const result = recruitAt(current, zone, chosen.type);
    if (result.status !== "ok") {
      actions.push({ kind: "refused", gesture: "recruit", zone, type: chosen.type, status: result.status });
      continue;
    }
    current = result.state;
    actions.push({ kind: "recruit", zone, type: chosen.type, cost: chosen.cost, need: chosen.need, needs: top, unitId: result.unitId });
  }
  return { state: current, actions };
}

// Une recrue de type `type` en `zone` peut-elle atteindre quelque chose :
// un ennemi connu, ou une zone qui n'est pas à sa faction, sur elle ou à
// côté ? (Un navire dans un port fermé, non.) `cache` : par type et zone.
function reachesSomething(state, content, view, zone, type, rules, cache) {
  const key = `${type}@${zone.x},${zone.y}`;
  if (!cache.has(key)) {
    const recruit = { id: -1, type, faction: view.factionId, number: 0, x: zone.x, y: zone.y, status: "ready", spent: 0, hidden: false, cargo: [], integrity: 100 };
    const field = reachField(state, content, recruit, view.factionId, rules);
    const targets = [...view.known, ...view.zones.filter(({ side }) => side !== "mine" && side !== "allied").map(({ zone: other }) => other)];
    cache.set(key, targets.some((target) => turnsNear(field, target.x, target.y) !== Infinity));
  }
  return cache.get(key);
}
