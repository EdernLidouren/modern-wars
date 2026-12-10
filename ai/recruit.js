// LE RECRUTEMENT — ce que recrute une faction de l'ordinateur, à la fin de
// son tour, une fois ses unités parties (doc/ai.md/"Le recrutement").
//
// Chaque type recrutable a un BESOIN, qui pèse ensemble :
//   - la doctrine : la part de l'armée (en valeur) que vise son groupe
//     (TUNING.recruit.groups, le tableau général), moins celle qu'il tient
//     déjà : une armée moyenne, qui ne se laisse pas surprendre. Un type de
//     plusieurs groupes compte pour chacun à parts égales, et son besoin est
//     la moyenne des leurs ;
//   - la riposte : les ennemis connus (vus ou retenus) dont il figure dans
//     les listes de menaces, chacun à sa part de l'armée ennemie et à ce
//     qu'il reste à contrer de lui : une armée taillée contre l'ennemi ;
//   - TUNING.recruit.specialize tient la balance entre les deux ;
//   - le manque de capteurs, s'il y a des zones à prendre ;
//   - la base (TUNING.recruit.basic) : un besoin imposé en toute
//     circonstance aux unités du groupe `basic`, qui servent partout ;
//   - les trous des formations (ai/assign.js) : ce qui manque de force à
//     chacune, pour les types que son modèle admet en escorte (le préféré
//     d'abord), d'autant plus que la zone est près de sa tête ;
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
import { unitValue, groupsOf } from "./forces.js";
import { escortRank } from "./assign.js";
import { reachField, turnsNear } from "./reach.js";
import { recruitOptions } from "../core/recruit.js";
import { incomeOf } from "../core/game.js";
import { distance } from "../core/combat.js";

const LEVELS = ["critical", "serious"];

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

// Les trous des formations (ai/assign.js/planOf) : celles qui n'ont ni la
// force voulue ni toute leur taille. -> [{ objective, at, wanted, gap,
// weight }] : `at` la case de sa tête, `gap` la part de force qui lui manque
// (de 0 à 1), `weight` sa part des notes de ces formations.
export function gapsOf(formations) {
  const open = formations.filter(
    (formation) => TUNING.recruit.fillKinds.includes(formation.kind) && formation.force < formation.wanted && formation.members.length < TUNING.formations.templates[formation.kind].max
  );
  const total = open.reduce((sum, formation) => sum + formation.objective.score, 0);
  return open.map((formation) => ({
    objective: formation.objective,
    at: { x: formation.members[0].unit.x, y: formation.members[0].unit.y },
    wanted: formation.wanted,
    gap: (formation.wanted - formation.force) / formation.wanted,
    weight: total === 0 ? 0 : formation.objective.score / total,
  }));
}

// Le besoin de chaque type de `types`, d'après mes unités `mine` (celles de
// la carte, recrues du tour comprises), la perception `view`, les
// objectifs, les trous des formations (gapsOf, ce qu'il en reste) et la
// zone où recruter (`zone`, ou null : sans proximité).
// -> Map type -> { need, doctrine, counter, capture, basic, fill, fills,
//    variety } :
//    `fill` ce qu'il comble des formations, `fills` le trou qu'il comble le
//    plus (une entrée de `gaps`, ou null).
export function needsOf(content, view, objectives, mine, types, gaps = [], zone = null) {
  const { recruit } = TUNING;
  const army = mine.filter((unit) => groupsOf(unit.type).length > 0);
  const total = army.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  // La part de l'armée que tiennent les unités `keep`, chacune à `portion`
  // de sa valeur.
  const shareOf = (keep, portion = () => 1) =>
    total === 0 ? 0 : army.filter(keep).reduce((sum, unit) => sum + unitValue(content, unit) * portion(unit), 0) / total;
  const groupShare = (group) => shareOf((unit) => groupsOf(unit.type).includes(group), (unit) => 1 / groupsOf(unit.type).length);

  // La doctrine, ramenée aux groupes recrutables.
  const groups = new Set(types.flatMap(groupsOf));
  const weight = [...groups].reduce((sum, group) => sum + recruit.doctrine[group], 0);
  const gapOf = (group) => (weight === 0 ? 0 : recruit.doctrine[group] / weight) - groupShare(group);
  const doctrine = (type) => groupsOf(type).reduce((sum, group) => sum + gapOf(group), 0) / groupsOf(type).length;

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

  // Les trous des formations : chacun à sa part des notes, à ce qui lui
  // manque, à la proximité de la zone et au rang du type dans son modèle.
  const fill = (type) => {
    let sum = 0;
    let best = null;
    for (const hole of gaps) {
      const rank = escortRank(content, hole.objective, type);
      if (rank < 0 || hole.gap <= 0) continue;
      const near = zone === null ? 1 : 1 / (1 + distance(zone, hole.at) / recruit.fillDistance);
      const part = (hole.weight * hole.gap * near) / (1 + TUNING.formations.preference * rank);
      sum += part;
      if (best === null || part > best.part) best = { hole, part };
    }
    return { fill: recruit.fill * sum, fills: best?.hole ?? null };
  };

  const needs = new Map();
  for (const type of types) {
    const entry = {
      doctrine: doctrine(type),
      counter: counter(type),
      capture: content.units[type].capture ? recruit.capture * missing : 0,
      basic: groupsOf(type).includes("basic") ? recruit.basic.need * Math.min(1, view.turn / recruit.basic.turns) : 0,
      ...fill(type),
      variety: recruit.variety * shareOf((unit) => unit.type === type),
    };
    // Un groupe qui tient déjà sa part de la doctrine ne comble plus rien :
    // les formations choisissent dans l'armée voulue, sans la déformer.
    if (entry.doctrine <= 0) entry.fill = 0;
    entry.need = (1 - recruit.specialize) * entry.doctrine + recruit.specialize * entry.counter + entry.capture + entry.basic + entry.fill - entry.variety;
    needs.set(type, entry);
  }
  return needs;
}

// Ce que recrute la faction qui joue (`view.factionId`) dans `state`, sans
// le faire : la suite des recrues, et l'épargne s'il y en a une.
// `formations` : celles du tour (ai/assign.js/planOf), dont une recrue
// comble le trou (il en reste d'autant moins pour la suivante).
// `recruitAt(state, zone, type)` : le geste (core/turn.js/recruitUnit),
// rendu par l'appelant -> { state, status, unitId }.
// -> { state, actions } : actions [{ kind: "recruit", zone, type, cost,
//    need, needs, fills }] ou [{ kind: "save", zone, type, cost, funds,
//    income, needs, fills }], `needs` les trois plus forts besoins de la
//    zone, [{ type, need }], `fills` l'objectif de la formation qu'elle
//    comble le plus, ou null.
export function recruitTurn(state, content, view, objectives, rules, recruitAt, formations = []) {
  const gaps = gapsOf(formations);
  let current = state;
  const actions = [];
  const income = incomeOf(state, content, view.factionId);
  const reaches = new Map();
  for (const zone of recruitingZones(content, view)) {
    const offer = recruitOptions(current, content, zone.x, zone.y);
    if (offer.status !== "ok") continue;
    const options = offer.options.filter(({ type }) => groupsOf(type).length > 0 && reachesSomething(current, content, view, zone, type, rules, reaches));
    if (options.length === 0) continue;
    const mine = current.units.filter((unit) => unit.faction === view.factionId);
    const needs = needsOf(content, view, objectives, mine, options.map(({ type }) => type), gaps, zone);
    // Le plus fort besoin, puis le moins cher, puis l'ordre du contenu.
    const ranked = options.map((option, rank) => ({ ...option, rank, need: needs.get(option.type).need })).sort((a, b) => b.need - a.need || a.cost - b.cost || a.rank - b.rank);
    const top = ranked.slice(0, 3).map(({ type, need }) => ({ type, need }));
    const funds = current.factions.find((faction) => faction.id === view.factionId).funds;
    const soon = (option) => option.cost - funds <= income * TUNING.recruit.saveTurns;
    const chosen = ranked.find((option) => option.affordable || soon(option));
    if (chosen === undefined) continue;
    const hole = needs.get(chosen.type).fills;
    const fills = hole === null ? null : hole.objective;
    if (!chosen.affordable) {
      actions.push({ kind: "save", zone, type: chosen.type, cost: chosen.cost, funds, income, needs: top, fills });
      break;
    }
    const result = recruitAt(current, zone, chosen.type);
    if (result.status !== "ok") {
      actions.push({ kind: "refused", gesture: "recruit", zone, type: chosen.type, status: result.status });
      continue;
    }
    current = result.state;
    if (hole !== null) hole.gap -= content.units[chosen.type].cost / hole.wanted;
    actions.push({ kind: "recruit", zone, type: chosen.type, cost: chosen.cost, need: chosen.need, needs: top, fills, unitId: result.unitId });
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
