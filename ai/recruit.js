// LE RECRUTEMENT — ce que recrute une faction de l'ordinateur, à la fin de
// son tour, une fois ses unités parties (doc/ai.md/"Le recrutement").
//
// Chaque type recrutable a un BESOIN, qui pèse ensemble :
//   - la doctrine : la part de l'armée (en valeur) que vise son groupe
//     (TUNING.recruit.groups, le tableau général), moins celle qu'il tient
//     déjà : une armée moyenne, qui ne se laisse pas surprendre. Un type de
//     plusieurs groupes compte pour chacun à parts égales, et son besoin est
//     le plus fort manque des leurs ;
//   - la riposte : les ennemis connus (vus ou retenus) dont il figure dans
//     les listes de menaces, chacun à sa part de l'armée ennemie et à ce
//     qu'il reste à contrer de lui : une armée taillée contre l'ennemi ;
//   - TUNING.recruit.specialize tient la balance entre les deux ;
//   - le manque de capteurs, s'il y a des zones à prendre ;
//   - la base (TUNING.recruit.basic) : un besoin imposé en toute
//     circonstance aux unités du groupe `basic`, qui servent partout ;
//   - les trous des formations (ai/assign.js) : ce qui manque de force à
//     chacune, pour les types que son modèle admet en escorte (le préféré
//     d'abord), divisé par les tours de la recrue pour rejoindre sa tête ;
//   - les garnisons vides (vacanciesOf) : pour une garde fixe, ou une
//     patrouille dans le brouillard (TUNING.garrison), la mieux notée de
//     celles qu'elle peut tenir, à sa note divisée par ses tours pour y
//     arriver depuis la zone (TUNING.recruit.garrison) ; une garde fixe
//     seulement si elle tient dans la part de l'armée permise aux
//     garnisons, recrue comprise ; une patrouille, hors de cette part, à
//     proportion du prix de la moins chère que la faction peut recruter (on
//     patrouille d'abord avec ce qui est abordable : l'éclaireur) ;
//   - le soutien (TUNING.recruit.supply), pour une unité de soutien (le
//     génie) : la part de l'armée qui manque de munitions loin d'une source
//     qu'elle sert, divisée par 1 + celles de son type déjà là ;
//   - la qualité (TUNING.recruit.quality) : la meilleure unité que la
//     faction a les moyens d'entretenir, au plus fort pour un type qui
//     coûte quelques tours de son revenu, moins en dessous comme au-dessus :
//     l'armée progresse avec la richesse (l'ancienne IA partait du coût ÷
//     200, et n'achetait que ce qu'elle pouvait payer) ;
//   - la vitesse (TUNING.recruit.speed), pour une unité qui capture, tant
//     qu'il manque des capteurs : sa meilleure capture neutre depuis sa
//     zone, sa valeur réduite par ses tours pour y arriver, comparée à
//     celle du plus rapide des capteurs de la zone sur la même cible : un
//     motard plutôt qu'un grenadier quand les zones à prendre sont loin, un
//     commando quand l'eau est le plus court chemin ;
//   - le siège (TUNING.recruit.siege) : les sièges que la faction voit et
//     qui ne tombent pas (ai/objectives.js/siegeObjectives, hors QG), pour
//     un type dont une recrue en ferait tomber un, une fois arrivée, avec
//     les frappeurs déjà là : le meilleur, à sa valeur rapportée à celle
//     d'une base (`worth`), au rapport des forces autour de la zone, et
//     réduit par sa route (une recrue est
//     un placement : les sièges sont à 6 à 9 tours des bases, au-delà de
//     l'horizon de la recrue elle-même ; `reach` tours au plus). Sans
//     lui, l'IA n'achetait presque jamais d'unité de siège (2 à 7
//     artilleries sur 110 à 280 recrues en 40 tours, ni lance-roquettes, ni
//     cuirassé, ni bombardier), et ses sièges, menés par des tanks légers
//     sous la réparation, ne tombaient pas ;
//   - moins la part que le type tient déjà (TUNING.recruit.variety), pour
//     varier dans un même groupe.
// La faction classe ensemble ce que proposent toutes ses zones qui
// recrutent (les types qui peuvent atteindre quelque chose depuis elles),
// du plus fort besoin au moindre, et s'arrête au premier achat qu'elle peut
// payer, ou payer bientôt, parmi ceux dont le besoin dépasse
// TUNING.recruit.minNeed : dans ses fonds, elle le recrute, et sa zone sort
// du classement pour la recrue suivante ; hors de ses fonds mais à
// TUNING.recruit.saveTurns tours de revenu au plus, elle ÉPARGNE pour lui et
// ne recrute plus rien ce tour-ci ; trop cher même ainsi, elle passe au
// suivant. Elle n'achète donc pas une infanterie faute de mieux quand un
// char est à deux tours.

import { answerShare, lackWith, wantsAnswer } from "./answer.js";
import { TUNING } from "./tuning.js";
import { unitValue, groupsOf } from "./forces.js";
import { escortRank, isGarrison, patrols } from "./assign.js";
import { reachField, turnsNear, turnsAt, strikeClassTurns } from "./reach.js";
import { recruitOptions } from "../core/recruit.js";
import { incomeOf } from "../core/game.js";
import { objectiveKey } from "./memory.js";
import { distance } from "../core/combat.js";
import { isSupplier, supplyGoal } from "./supply.js";
import { threatsOn } from "./clear.js";
import { siegeObjectives, siegeDamage, siegeFall, balance } from "./objectives.js";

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
// force voulue ni toute leur taille, et celles à qui il manque de quoi
// répondre à ce qu'elles ont vu (ai/answer.js). -> [{ objective, at, wanted,
// gap, lack, weight }] : `lack` ce manque (lackOf), `at` la case de sa tête, `gap` la part de force qui lui manque
// (de 0 à 1), `weight` sa part des notes de ces formations.
export function gapsOf(formations) {
  const open = formations.filter(
    (formation) => TUNING.recruit.fillKinds.includes(formation.kind) && ((formation.force < formation.wanted && formation.members.length < formation.max) || wantsAnswer(formation))
  );
  const total = open.reduce((sum, formation) => sum + formation.objective.score, 0);
  return open.map((formation) => ({
    objective: formation.objective,
    at: { x: formation.members[0].unit.x, y: formation.members[0].unit.y },
    wanted: formation.wanted,
    gap: formation.wanted === 0 ? 0 : Math.max(0, (formation.wanted - formation.force) / formation.wanted),
    lack: formation.lack,
    weight: total === 0 ? 0 : formation.objective.score / total,
  }));
}

// Les garnisons vides : celles qui mériteraient une garnison
// (ai/objectives.js, une garde sans ennemi autour) et n'ont personne ce
// tour-ci (ai/assign.js/planOf, ses `formations`). -> { room, vacant } :
// `room` la valeur qu'on peut encore mettre en garnison
// (TUNING.garrison.share de l'armée, moins les garnisons tenues hors des
// patrouilles) ; `vacant` [{ objective, worth }], `worth` sa note rapportée
// à TUNING.garrison.value (1 : un QG sur ma base) ; `cheapest` le prix de
// la patrouille la moins chère que la faction peut recruter (Infinity :
// aucune), que l'appelant pose (recruitTurn).
export function vacanciesOf(content, view, objectives, formations) {
  const held = new Set(formations.map((formation) => formation.key));
  const army = view.units.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const used = formations
    .filter((formation) => isGarrison(formation.objective) && !patrols(view, formation.members[0].unit, formation.objective))
    .reduce((sum, formation) => sum + unitValue(content, formation.members[0].unit), 0);
  const vacant = objectives
    .filter((objective) => isGarrison(objective) && objective.score > 0 && !held.has(objectiveKey(objective)))
    .map((objective) => ({ objective, worth: objective.score / TUNING.garrison.value }));
  return { room: TUNING.garrison.share * army - used, vacant, cheapest: Infinity };
}

// Le besoin de chaque type de `types`, d'après mes unités `mine` (celles de
// la carte, recrues du tour comprises), la perception `view`, les
// objectifs, les trous des formations (gapsOf, ce qu'il en reste) et la
// zone où recruter (`zone`, ou null : sans proximité). `vacancies` : les
// garnisons vides (vacanciesOf), ou null ; `turnsTo(type, cell, near)` : les
// tours d'une recrue de ce type, de la zone jusqu'à `cell` (ou à côté, si
// `near`), ou null : sans proximité ; `recruitable` : les types que la
// faction peut recruter, toutes zones ensemble (ceux de `types` par
// défaut), auxquels se ramène la doctrine ; `income` : le revenu d'un tour
// de la faction, pour la qualité (null : sans qualité) ; `sieges` : les
// sièges qui ne tombent pas (siegesOpen), ce qu'il en reste, ou null ;
// `strikeTo(type, zone)` : le tour où une recrue de ce type, partie de la
// zone, frapperait `zone` (son premier tour de jeu est le suivant), ou
// null : sans siège.
// -> Map type -> { need, doctrine, counter, capture, basic, fill, fills,
//    garrison, holds, supply, quality, speed, siege, besieges, variety } :
//    `fill` ce qu'il comble des formations, `fills` le trou qu'il comble le
//    plus (une entrée de `gaps`, ou null) ; `siege` ce qu'il fait tomber
//    des sièges, `besieges` celui qu'il sert le plus (une entrée de
//    `sieges`, ou null) ; `garrison` ce qu'il comble des
//    garnisons, `holds` celle qu'il tiendrait (une entrée de `vacant`, ou
//    null).
export function needsOf(content, view, objectives, mine, types, gaps = [], vacancies = null, turnsTo = null, recruitable = types, income = null, sieges = null, strikeTo = null) {
  const { recruit } = TUNING;
  const army = mine.filter((unit) => groupsOf(unit.type).length > 0);
  const total = army.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  // La part de l'armée que tiennent les unités `keep`, chacune à `portion`
  // de sa valeur.
  const shareOf = (keep, portion = () => 1) =>
    total === 0 ? 0 : army.filter(keep).reduce((sum, unit) => sum + unitValue(content, unit) * portion(unit), 0) / total;
  const groupShare = (group) => shareOf((unit) => groupsOf(unit.type).includes(group), (unit) => 1 / groupsOf(unit.type).length);

  // La doctrine, ramenée aux groupes que la FACTION peut recruter
  // (`recruitable`), pas à ceux de la zone : à un aéroport, qui ne propose
  // que des avions, l'aérien viserait sinon toute l'armée.
  const groups = new Set(recruitable.flatMap(groupsOf));
  const weight = [...groups].reduce((sum, group) => sum + recruit.doctrine[group], 0);
  const gapOf = (group) => (weight === 0 ? 0 : recruit.doctrine[group] / weight) - groupShare(group);
  // Un type de plusieurs groupes (le cuirassé, du naval et du tir indirect)
  // prend le plus fort manque de ses groupes (TUNING.recruit.bestGroup) :
  // il sert l'un ou l'autre, et la moyenne le laissait sous zéro dès que
  // l'un des deux tenait sa part, ce qui lui coupait aussi les formations
  // et les garnisons. Sinon, la moyenne des leurs.
  const doctrine = (type) =>
    recruit.bestGroup ? Math.max(...groupsOf(type).map(gapOf)) : groupsOf(type).reduce((sum, group) => sum + gapOf(group), 0) / groupsOf(type).length;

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
    // Rapportée au prix (TUNING.recruit.perPrice, un prix de référence) : à
    // menace égale, le moins cher répond mieux. Le bombardier, que presque
    // toutes les unités terrestres craignent, ne l'emporte plus sur
    // l'hélicoptère d'attaque, à moins de la moitié de son prix.
    return TUNING.recruit.perPrice === null ? score : (score * TUNING.recruit.perPrice) / content.units[type].cost;
  };

  // Le soutien : la part de l'armée qui manque de munitions loin d'une
  // source, pour un type qui la sert (ai/supply.js). D'après la perception
  // (le début du tour) : une recrue du tour, pleine, n'y compte pas.
  const supply = (type) => {
    if (!TUNING.supply.enabled || !isSupplier(content, type) || total === 0) return 0;
    const serves = content.units[type].resupplies;
    let lacking = 0;
    for (const unit of mine) {
      const unitType = content.units[unit.type];
      if (unitType.ammo === 0 || unit.ammo === unitType.ammo || !serves.includes(unitType.class) || !view.fields.has(unit.id)) continue;
      const source = supplyGoal(content, view, unit);
      if (source !== null && source.turns < recruit.supply.far) continue;
      lacking += unitValue(content, unit) * (1 - unit.ammo / unitType.ammo);
    }
    const already = mine.filter((unit) => unit.type === type).length;
    return (recruit.supply.need * lacking) / total / (1 + already);
  };

  // Le manque de capteurs.
  const zonesToTake = objectives.filter((objective) => objective.kind === "capture").length;
  const wanted = Math.min(recruit.capturers, zonesToTake);
  const capturers = mine.filter((unit) => content.units[unit.type].capture).length;
  const missing = wanted === 0 ? 0 : Math.max(0, wanted - capturers) / wanted;

  // Les trous des formations : chacun à sa part des notes, à ce qui lui
  // manque, aux tours de la recrue pour rejoindre sa tête et au rang du
  // type dans son modèle.
  const fill = (type) => {
    let sum = 0;
    let best = null;
    for (const hole of gaps) {
      const rank = escortRank(content, hole.objective, type);
      // Ce qu'il apporte : de la force, et une réponse à ce qui manque.
      const brings = Math.max(0, hole.gap) + TUNING.answer.recruit * answerShare(content, hole.lack, type);
      if (rank < 0 || brings <= 0) continue;
      const turns = turnsTo === null ? 1 : turnsTo(type, hole.at, true);
      if (turns === Infinity) continue;
      const near = 1 / Math.max(1, turns);
      const part = (hole.weight * brings * near) / (1 + TUNING.formations.preference * rank);
      sum += part;
      if (best === null || part > best.part) best = { hole, part };
    }
    return { fill: recruit.fill * sum, fills: best?.hole ?? null };
  };

  // Les garnisons vides : la mieux notée qu'il peut tenir, divisée par ses
  // tours pour y arriver.
  const garrison = (type) => {
    const none = { garrison: 0, holds: null };
    if (vacancies === null || turnsTo === null) return none;
    const { keepers, patrols: patrolling, share } = TUNING.garrison;
    const patrol = view.fog && patrolling.includes(type);
    if (!patrol && !keepers.includes(type)) return none;
    const cost = content.units[type].cost;
    if (!patrol && cost * (1 - share) > vacancies.room) return none;
    const price = patrol ? Math.min(1, vacancies.cheapest / cost) : 1;
    let best = null;
    for (const entry of vacancies.vacant) {
      const turns = turnsTo(type, entry.objective);
      if (turns === Infinity) continue;
      const value = entry.worth / Math.max(1, turns);
      if (best === null || value > best.value) best = { entry, value };
    }
    return best === null ? none : { garrison: recruit.garrison * price * best.value, holds: best.entry };
  };

  // La qualité : dans chaque rôle, la meilleure unité que la faction a les
  // moyens d'entretenir. L'adéquation d'un type à ses moyens (fitOf)
  // culmine pour un type qui coûte son budget, `turns` tours de revenu ; en
  // dessous, à proportion de son coût (une unité plus faible que ce qu'elle
  // pourrait s'offrir) ; au-dessus, à la puissance `beyond` du budget sur
  // son coût (une unité qu'elle n'a pas les moyens de renouveler). Un type
  // perd `need` fois l'écart entre son adéquation et celle du meilleur type
  // de son groupe parmi ceux que la faction peut recruter (le mieux placé
  // de ses groupes) : la qualité choisit QUELLE unité d'un rôle, jamais
  // QUEL rôle, qui reste à la doctrine, à la riposte et aux formations.
  // L'armée progresse ainsi avec le revenu (artillerie, puis
  // lance-roquettes ; tank léger, puis antichar et tank lourd), et les
  // unités les plus chères ne viennent que dans l'aisance. Sans revenu
  // donné : aucune.
  const fit = (type) => fitOf(content, type, income);
  const bestFit = new Map([...groups].map((group) => [group, Math.max(...recruitable.filter((type) => groupsOf(type).includes(group)).map(fit))]));
  const quality = (type) => (income === null || income <= 0 ? 0 : recruit.quality.need * Math.max(...groupsOf(type).map((group) => fit(type) - bestFit.get(group))));

  // La vitesse : pour chaque capteur de la zone, sa meilleure capture
  // NEUTRE, la valeur de la zone (moins ce qu'elle perd en territoire
  // ennemi, comme sa note de capture) divisée par 1 + `delay` fois ses
  // tours de route au-delà de `grace` ; il perd `need` fois ce qui lui
  // manque pour y arriver aussi vite que le plus rapide des capteurs de la
  // zone, et seulement à proportion du manque de capteurs (`scarce`).
  // Sur SA cible : un grenadier qui seul passe la montagne vers un
  // aéroport ne perd rien contre un motard qui file vers une ville. La
  // marge : une zone à deux tours est à portée de tous, et le grenadier,
  // plus solide, y vaut le motard. Le manque de capteurs : une fois assez
  // de capteurs, la vitesse ne compte plus, et le motard prenait la place
  // du grenadier jusqu'en fin de partie (en duel, aux cols, 87 zones contre
  // 105). Les zones neutres seulement : s'étendre vite, au début ; prendre
  // chez l'ennemi se fait en formation, au pas de la plus lente. Sans
  // l'opposition : s'étendre, c'est prendre le risque. Le prix et la force
  // restent à la riposte, à la doctrine et au nombre de capteurs voulus.
  // Sans proximité (turnsTo nul) : aucune.
  const captures = objectives.filter((objective) => objective.kind === "capture" && objective.side === "neutral");
  const runners = turnsTo === null || recruit.speed.need === 0 ? [] : types.filter((type) => content.units[type].capture);
  const prospect = (type, objective) => {
    const turns = turnsTo(type, objective.zone);
    if (turns === Infinity) return 0;
    return (objective.worth * (1 - TUNING.territory * objective.territory)) / (1 + recruit.speed.delay * Math.max(0, turns - recruit.speed.grace));
  };
  const speed = (type) => {
    if (!runners.includes(type)) return 0;
    let target = null;
    let best = 0;
    for (const objective of captures) {
      const value = prospect(type, objective);
      if (value > best) [target, best] = [objective, value];
    }
    if (target === null) return 0;
    const fastest = Math.max(...runners.map((other) => prospect(other, target)));
    const scale = (recruit.speed.scarce ? missing : 1) * recruit.speed.need;
    return scale === 0 || best === fastest ? 0 : scale * (best / fastest - 1);
  };

  // Le siège : le meilleur siège qui ne tombe pas et tomberait avec une
  // recrue de ce type, pleine, frappant dès son arrivée : sa valeur
  // rapportée à `worth` (au plus 1), au rapport des forces autour de lui
  // (comme sa note), divisé par 1 + `delay` fois sa route au-delà du
  // premier tour. Le meilleur, pas la somme : partagée entre la
  // quarantaine de sièges d'une grande carte, la part de chacun ne pesait
  // rien.
  const siege = (type) => {
    const none = { siege: 0, besieges: null };
    if (sieges === null || strikeTo === null || recruit.siege.need === 0) return none;
    let best = null;
    for (const entry of sieges) {
      const damage = siegeDamage(content, { type, integrity: 100, ammo: content.units[type].ammo }, entry.zone);
      if (damage === 0) continue;
      const turns = strikeTo(type, entry.zone);
      if (turns > recruit.siege.reach) continue;
      const strikers = [...entry.strikers, { turns: 1, damage }];
      if (siegeFall(entry.integrity, strikers, entry.guard === null ? 0 : 1, entry.repair) === null) continue;
      const odds = 1 - TUNING.opposition * (1 - balance(entry.support.force, entry.opposition.force));
      const route = 1 / (1 + recruit.siege.delay * Math.max(0, turns - 1));
      const part = Math.min(1, entry.worth / recruit.siege.worth) * odds * route;
      if (best === null || part > best.part) best = { entry, part };
    }
    return best === null ? none : { siege: recruit.siege.need * best.part, besieges: best.entry };
  };

  const needs = new Map();
  for (const type of types) {
    const entry = {
      doctrine: doctrine(type),
      counter: counter(type),
      capture: content.units[type].capture ? recruit.capture * missing : 0,
      basic: groupsOf(type).includes("basic") ? recruit.basic.need * Math.min(1, view.turn / recruit.basic.turns) : 0,
      ...fill(type),
      ...garrison(type),
      supply: supply(type),
      quality: quality(type),
      speed: speed(type),
      ...siege(type),
      variety: recruit.variety * shareOf((unit) => unit.type === type),
    };
    // Un groupe qui tient déjà sa part de la doctrine ne comble plus rien :
    // les formations et les garnisons choisissent dans l'armée voulue, sans
    // la déformer.
    if (entry.doctrine <= 0) {
      entry.fill = 0;
      entry.garrison = 0;
      entry.holds = null;
    }
    // Le siège, lui, passe outre la doctrine : il vaut ce qu'il fait
    // tomber, et un siège servi sort de la liste (recruitTurn).
    entry.need =
      (1 - recruit.specialize) * entry.doctrine + recruit.specialize * entry.counter + entry.capture + entry.basic + entry.fill + entry.garrison + entry.supply + entry.quality + entry.speed + entry.siege - entry.variety;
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
//    need, needs, fills, holds }] ou [{ kind: "save", zone, type, cost,
//    funds, income, needs, fills, holds }], `needs` les trois plus forts
//    besoins, toutes zones ensemble, chaque type une fois, [{ type, need
//    }], `fills` l'objectif de la formation qu'elle comble le plus, ou
//    null ; `holds` celui de la garnison qu'elle tiendra, ou null (une
//    recrue tient une garnison plutôt qu'elle ne comble une formation : le
//    plus fort des deux) ;
//    `breakdown` les besoins de tous les types de sa zone, en détail
//    (needsOf), pour qui veut savoir pourquoi un type n'est pas pris
//    (tools/ai-recruits.js).
export function recruitTurn(state, content, view, objectives, rules, recruitAt, formations = []) {
  const gaps = gapsOf(formations);
  const sieges = siegesOpen(content, view);
  const vacancies = vacanciesOf(content, view, objectives, formations);
  if (view.fog) {
    for (const zone of recruitingZones(content, view)) {
      const offer = recruitOptions(state, content, zone.x, zone.y);
      if (offer.status !== "ok") continue;
      for (const { type, cost } of offer.options) if (TUNING.garrison.patrols.includes(type)) vacancies.cheapest = Math.min(vacancies.cheapest, cost);
    }
  }
  const recruitable = [
    ...new Set(
      recruitingZones(content, view).flatMap((zone) => {
        const offer = recruitOptions(state, content, zone.x, zone.y);
        return offer.status === "ok" ? offer.options.map(({ type }) => type).filter((type) => groupsOf(type).length > 0) : [];
      })
    ),
  ];
  const fields = new Map();
  let current = state;
  const actions = [];
  const income = incomeOf(state, content, view.factionId);
  const reaches = new Map();
  // TOUTES ZONES ENSEMBLE : à chaque recrue, la faction classe ce que
  // proposent toutes les zones qui n'ont pas encore recruté ce tour-ci, et
  // prend le meilleur achat, où qu'il soit. Zone par zone, dans l'ordre de
  // proximité de l'ennemi, un aéroport neutre au centre de la carte
  // dépensait avant la base, et son épargne pour un bombardier, comparée à
  // ses seuls avions, privait la base de son tank tout le tour.
  // (TUNING.recruit.together faux : zone par zone, comme avant, pour le
  // duel.)
  let open = recruitingZones(content, view);
  // La réserve du tour (reserveOf), décidée au premier classement : null
  // sans réserve, undefined pas encore décidée.
  let wish;
  while (open.length > 0) {
    const mine = current.units.filter((unit) => unit.faction === view.factionId);
    const candidates = [];
    const needsAt = new Map();
    (TUNING.recruit.together ? open : open.slice(0, 1)).forEach((zone, order) => {
      const offer = recruitOptions(current, content, zone.x, zone.y);
      if (offer.status !== "ok") return;
      const options = offer.options.filter(({ type }) => groupsOf(type).length > 0 && reachesSomething(current, content, view, zone, type, rules, reaches));
      if (options.length === 0) return;
      const turnsTo = (type, cell, near = false) => {
        const key = `${type}@${zone.x},${zone.y}`;
        if (!fields.has(key)) fields.set(key, reachField(current, content, recruitOf(view, zone, type), view.factionId, rules));
        return (near ? turnsNear : turnsAt)(fields.get(key), cell.x, cell.y);
      };
      const strikeTo = (type, target) => {
        const key = `${type}@${zone.x},${zone.y}`;
        if (!fields.has(key)) fields.set(key, reachField(current, content, recruitOf(view, zone, type), view.factionId, rules));
        return 1 + strikeClassTurns(content, fields.get(key), target.x, target.y, content.zones[target.type].class, view.factionId);
      };
      const needs = needsOf(content, view, objectives, mine, options.map(({ type }) => type), gaps, vacancies, turnsTo, recruitable, income, sieges, strikeTo);
      needsAt.set(zone, needs);
      options
        // Une unité de soutien ne se recrute que pour le soutien : sans
        // besoin, elle n'est pas un achat par défaut quand tous les autres
        // besoins sont négatifs.
        .filter(({ type }) => !isSupplier(content, type) || needs.get(type).supply > 0)
        // Et rien dont le besoin ne dépasse TUNING.recruit.minNeed : sinon une
        // zone achète le meilleur de ce qu'elle propose même quand l'armée n'en
        // veut pas (l'aéroport dépensait ainsi tout ce que la base laissait).
        .filter(({ type }) => TUNING.recruit.minNeed === null || needs.get(type).need > TUNING.recruit.minNeed)
        .forEach((option, rank) => candidates.push({ ...option, zone, order, rank, need: needs.get(option.type).need }));
    });
    // Le plus fort besoin, puis le moins cher, puis la zone la plus proche
    // de l'ennemi, puis l'ordre du contenu.
    const ranked = candidates.sort((a, b) => b.need - a.need || a.cost - b.cost || a.order - b.order || a.rank - b.rank);
    // Les trois plus forts besoins, chaque type une fois (à sa meilleure
    // zone), pour le journal.
    const top = [...new Map(ranked.map(({ type, need }) => [type, need])).entries()].slice(0, 3).map(([type, need]) => ({ type, need }));
    const funds = current.factions.find((faction) => faction.id === view.factionId).funds;
    const soon = (option) => option.cost - funds <= income * TUNING.recruit.saveTurns;
    // LA RÉSERVE : le premier choix d'une zone, que les autres zones, au
    // besoin plus fort, privaient de fonds (un bombardier à l'aéroport quand
    // la base achète son tank lourd), garde sa part : les autres ne
    // dépensent que ce qui dépasse.
    if (wish === undefined) wish = reserveOf(ranked, funds, income);
    const isWish = (option) => wish !== null && option.zone === wish.zone && option.type === wish.type;
    const usable = ranked.filter((option) => isWish(option) || wish === null || option.cost <= funds - wish.amount);
    // Épargner ne se fait que pour un premier choix qui DOMINE : un besoin
    // d'au moins TUNING.recruit.saveDominance fois celui de la meilleure
    // recrue payable tout de suite, dans n'importe quelle zone ; sinon, elle
    // prend celle-ci. Le prix freine ainsi les unités chères, comme dans
    // l'ancienne IA, qui n'épargnait jamais, sans renoncer à un tank lourd
    // quand il le faut.
    const wanted = usable.find((option) => option.affordable || soon(option));
    if (wanted === undefined && !TUNING.recruit.together) {
      open = open.slice(1);
      continue;
    }
    if (wanted === undefined) break;
    // Pour le même rôle, elle attend : une unité moins bonne d'un groupe du
    // premier choix (un tank léger quand elle veut un tank lourd) ne
    // compte pas comme recrue payable (TUNING.recruit.saveForRole). Un
    // joueur attend un tour pour son tank lourd plutôt que d'acheter un
    // tank léger ; la dominance ne joue que contre un autre rôle.
    const sameRole = (option) => TUNING.recruit.saveForRole && groupsOf(option.type).some((group) => groupsOf(wanted.type).includes(group));
    const payable = usable.find((option) => option.affordable && (option === wanted || !sameRole(option)));
    const { saveDominance } = TUNING.recruit;
    const chosen =
      wanted.affordable || payable === undefined || saveDominance === null || wanted.need >= saveDominance * payable.need ? wanted : payable;
    const { zone } = chosen;
    const needs = needsAt.get(zone);
    const { fills: hole, fill, holds: post, garrison, besieges: target, siege } = needs.get(chosen.type);
    // Ce que sert la recrue : le plus fort de la garnison, de la formation
    // et du siège.
    const besieging = target !== null && siege > fill && siege > garrison;
    const holding = !besieging && post !== null && garrison >= fill;
    const fills = hole === null || holding || besieging ? null : hole.objective;
    const holds = holding ? post.objective : null;
    const besieges = besieging ? target.objective : null;
    if (!chosen.affordable) {
      actions.push({ kind: "save", zone, type: chosen.type, cost: chosen.cost, funds, income, needs: top, fills, holds, besieges, breakdown: needs });
      break;
    }
    // Une zone recrute une fois par tour : elle sort du classement.
    open = open.filter((other) => other !== zone);
    const result = recruitAt(current, zone, chosen.type);
    if (result.status !== "ok") {
      actions.push({ kind: "refused", gesture: "recruit", zone, type: chosen.type, status: result.status });
      continue;
    }
    current = result.state;
    if (isWish(chosen)) wish = null;
    if (besieging) sieges.splice(sieges.indexOf(target), 1);
    else if (holding) {
      // Cette garnison est tenue ; une garde fixe prend sa place dans la part
      // permise (ce que la recrue y ajoute déduit).
      vacancies.vacant.splice(vacancies.vacant.indexOf(post), 1);
      if (!TUNING.garrison.patrols.includes(chosen.type) || !view.fog) vacancies.room -= chosen.cost * (1 - TUNING.garrison.share);
    } else if (hole !== null) {
      if (hole.wanted > 0) hole.gap -= content.units[chosen.type].cost / hole.wanted;
      if (hole.lack !== undefined) hole.lack = lackWith(content, hole.lack, chosen.type);
    }
    actions.push({ kind: "recruit", zone, type: chosen.type, cost: chosen.cost, need: chosen.need, needs: top, fills, holds, besieges, breakdown: needs, unitId: result.unitId });
  }
  // LE MINIMUM (TUNING.recruit.floor) : une zone qui n'a rien recruté ce
  // tour-ci, qu'elle épargne ou que rien n'y soit assez voulu, recrute au
  // moins l'unité qui capture la moins chère (l'infanterie en base). Ce
  // surplus, bon marché, n'est vital nulle part : il nourrit les captures
  // discrètes (ai/objectives.js/sneakObjectives), et ce qu'un joueur ferait
  // toujours. "patient" : seulement s'il ne retarde pas l'épargne du tour ni
  // n'entame la réserve ; "always" : même alors ; null : jamais.
  // LE BOUCLIER : une zone menacée au prochain tour ennemi (ai/clear.js/
  // threatsOn) recrute de toute façon, à défaut d'un capteur l'unité armée
  // la moins chère, où qu'elle puisse aller : posée sur la zone, elle la
  // protège, et libère les unités plus fortes pour frapper l'attaquant.
  const { floor } = TUNING.recruit;
  const exposed = new Set(TUNING.clearZones ? open.filter((zone) => threatsOn(content, view, zone).length > 0) : []);
  if (floor !== null || exposed.size > 0) {
    const saving = actions.find((action) => action.kind === "save") ?? null;
    for (const zone of open) {
      const shield = exposed.has(zone);
      if (floor === null && !shield) continue;
      const offer = recruitOptions(current, content, zone.x, zone.y);
      if (offer.status !== "ok") continue;
      const armed = ({ type, affordable }) => affordable && groupsOf(type).length > 0 && !isSupplier(content, type);
      const capturer = offer.options
        .filter(({ type, affordable }) => affordable && content.units[type].capture && reachesSomething(current, content, view, zone, type, rules, reaches))
        .sort((a, b) => a.cost - b.cost)[0];
      const cheapest = capturer ?? (shield ? offer.options.filter(armed).sort((a, b) => a.cost - b.cost)[0] : undefined);
      if (cheapest === undefined) continue;
      const funds = current.factions.find((faction) => faction.id === view.factionId).funds;
      if (floor === "patient" && !shield) {
        if (saving !== null && delaysSaving(saving.cost, funds, cheapest.cost, income)) continue;
        if (wish !== null && wish !== undefined && funds - cheapest.cost < wish.amount) continue;
      }
      const result = recruitAt(current, zone, cheapest.type);
      if (result.status !== "ok") {
        actions.push({ kind: "refused", gesture: "recruit", zone, type: cheapest.type, status: result.status });
        continue;
      }
      current = result.state;
      actions.push({ kind: "recruit", floor: true, shield, zone, type: cheapest.type, cost: cheapest.cost, need: null, needs: [], fills: null, holds: null, breakdown: null, unitId: result.unitId });
    }
  }
  return { state: current, actions };
}

// Dépenser `cost` sur `funds` retarde-t-il l'achat épargné, à `target`,
// d'un tour de revenu `income` au moins ? (Le minimum patient,
// TUNING.recruit.floor.)
export function delaysSaving(target, funds, cost, income) {
  // Sans revenu, toute dépense qui fait manquer de quoi l'acheter le retarde.
  if (income <= 0) return cost > 0 && target - funds + cost > 0;
  const turnsFor = (missing) => (missing <= 0 ? 0 : Math.ceil(missing / income));
  return turnsFor(target - funds + cost) > turnsFor(target - funds);
}

// La réserve d'un tour (TUNING.recruit.reserve), d'après le premier
// classement `ranked` (recruitTurn), les fonds et le revenu d'un tour : le
// premier choix d'une zone autre que celle du premier choix de la faction,
// payable dans TUNING.recruit.saveTurns tours de revenu, au besoin d'au
// moins `share` fois le premier ; le plus fort besoin d'abord. Elle garde
// son prix s'il est dans les fonds (il sera pris ce tour-ci), sinon ce qui
// manquera après un tour de revenu, dans la limite des fonds : il sera
// payable au tour suivant, ou au plus tard dans `saveTurns` tours. Une
// confiscation, mais ciblée (pour une recrue voulue, dans une zone), et
// mesurée (ce qu'il faut, quand il le faut) ; elle tombe d'elle-même si le
// premier choix de la zone change.
// -> { zone, type, amount } ou null.
export function reserveOf(ranked, funds, income) {
  const { reserve, saveTurns } = TUNING.recruit;
  if (reserve === null || ranked.length === 0) return null;
  const firsts = new Map();
  for (const option of ranked) if (!firsts.has(option.zone)) firsts.set(option.zone, option);
  const best = ranked[0];
  const wish = [...firsts.values()].find(
    (option) => option.zone !== best.zone && option.cost - funds <= income * saveTurns && option.need >= reserve.share * best.need
  );
  if (wish === undefined) return null;
  const amount = wish.affordable ? wish.cost : Math.min(funds, Math.max(0, wish.cost - income));
  return { zone: wish.zone, type: wish.type, amount };
}

// L'adéquation du type `type` à un revenu d'un tour `income`, de 0 à 1 :
// 1 pour un type qui coûte le budget (TUNING.recruit.quality.turns tours de
// revenu), à proportion de son coût en dessous, à la puissance `beyond` du
// budget sur son coût au-dessus (needsOf, la qualité).
export function fitOf(content, type, income) {
  if (income === null || income <= 0) return 0;
  const { turns, beyond } = TUNING.recruit.quality;
  const budget = income * turns;
  const cost = content.units[type].cost;
  return cost <= budget ? cost / budget : (budget / cost) ** beyond;
}

// Une recrue de type `type` en `zone` peut-elle atteindre quelque chose :
// un ennemi connu, ou une zone qui n'est pas à sa faction, sur elle ou à
// côté ? (Un navire dans un port fermé, non.) `cache` : par type et zone.
function reachesSomething(state, content, view, zone, type, rules, cache) {
  const key = `${type}@${zone.x},${zone.y}`;
  if (!cache.has(key)) {
    const field = reachField(state, content, recruitOf(view, zone, type), view.factionId, rules);
    const targets = [...view.known, ...view.zones.filter(({ side }) => side !== "mine" && side !== "allied").map(({ zone: other }) => other)];
    cache.set(key, targets.some((target) => turnsNear(field, target.x, target.y) !== Infinity));
  }
  return cache.get(key);
}

// Une recrue de type `type` en `zone`, telle qu'elle sortira : de quoi
// calculer sa portée (ai/reach.js).
// Les sièges qui ne tombent pas (ai/objectives.js/siegeObjectives), hors
// QG (le raser ne sert qu'à le prendre), pour le besoin de siège :
// [{ objective, zone, worth, integrity, strikers, guard, repair, support,
// opposition }], copies qu'une recrue retire en servant l'un d'eux.
export function siegesOpen(content, view) {
  if (TUNING.recruit.siege.need === 0) return null;
  return siegeObjectives(content, view)
    .filter((objective) => objective.fall === null && !objective.headquarters)
    .map((objective) => ({ objective, zone: objective.zone, worth: objective.worth, integrity: objective.integrity, strikers: objective.strikers, guard: objective.guard, repair: objective.repair, support: objective.support, opposition: objective.opposition }));
}

function recruitOf(view, zone, type) {
  return { id: -1, type, faction: view.factionId, number: 0, x: zone.x, y: zone.y, status: "ready", spent: 0, hidden: false, cargo: [], integrity: 100 };
}
