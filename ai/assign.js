// L'AFFECTATION ET LES FORMATIONS — à chaque unité son objectif et sa place
// (doc/ai.md/"Les formations"), d'après les objectifs notés
// (ai/objectives.js).
//
// Avant tout, une unité à sec et sans arme secondaire, qui ne peut plus
// rien, va se réapprovisionner (le rôle "resupply", ai/supply.js) : à la
// source libre la plus proche, une par unité, hors de toute formation ;
// puis une unité de soutien (le génie) va au-devant de celle qu'elle sert le
// mieux (le rôle "supply"), et joue en dernier.
// Une capture COMMENCÉE se finit (TUNING.keepCapturing) : l'unité qui la
// mène la garde, tête de sa formation, quoi qu'il y ait de mieux noté
// ailleurs ; seule l'alerte rouge (un QG qui peut tomber) l'en retire.
// Une FORMATION sert un objectif : une TÊTE, et des ESCORTES qui la
// rejoignent tant qu'elle n'a pas la force voulue face à l'opposition
// (TUNING.formations). Les têtes d'abord :
//   alert   : une unité qui peut frapper le capteur d'une zone en alerte ;
//   capture : une unité qui capture, par zone à prendre ;
//   defend  : une unité par zone à garder (menacée, ou qui mérite une
//             garnison), qui s'y pose (un ennemi ne
//             capture pas une zone occupée) ; à côté d'une zone qui
//             recrute, qu'elle ne doit pas bloquer (la recrue de fin de
//             tour l'occupera) ; une garde en couvre d'autres, autour,
//             contre les mêmes ennemis (coverOf) ;
//   destroy : une unité qui peut frapper l'ennemi visé.
// Puis les ESCORTES d'une formation qui n'a pas sa force : des unités
// armées dont le groupe du tableau général (TUNING.recruit.groups) est
// admis par le modèle de sa sorte ; une escorte d'alerte ou de destruction
// doit pouvoir blesser la cible.
// Têtes et escortes se servent ENSEMBLE, de la meilleure place (unité,
// formation) à la moindre : la note de l'objectif divisée par les tours de
// l'unité (pour frapper : les tours qu'il lui faut pour le pouvoir). Ainsi
// une formation qui manque de force passe avant la tête d'un objectif moins
// bien noté : on complète ce qu'on a commencé avant d'en commencer d'autres.
// Une unité faite pour garder (TUNING.garrison.keepers) garde à meilleur
// prix que les autres, une unité qui capture à moindre prix encore
// (TUNING.guardByCapturer) ; une escorte d'un groupe moins préféré par le
// modèle aussi (TUNING.formations.preference par rang). Les GARNISONS (la
// garde d'une zone qu'aucun ennemi ne menace) ne prennent pas plus de
// TUNING.garrison.share de l'armée.
// Les unités restantes soutiennent l'objectif au meilleur rapport entre sa
// note et leurs tours ; celle qui n'arrive à rien reste sans rôle (idle).
// Toute place reprise du tour précédent (la mémoire, ai/memory.js : une
// formation s'y retrouve par la clé de son objectif) compte un peu plus
// (TUNING.memory.stick) : les formations durent d'un tour à l'autre.
//
// Chaque formation a enfin un ÉTAT (TUNING.formations) :
//   rush   : alerte, garde et capture commencée, sans attendre personne ;
//   gather : capture ou destruction sans la force qu'il faut (`ready` fois
//            la force voulue), ou sans réponse à trop de ce qu'elle a vu
//            (TUNING.answer.wait, ai/answer.js), depuis moins de `patience` tours, et qui a
//            de quoi attendre : des escortes en route (une capture seule n'a
//            personne à attendre, elle y va), ou une cible trop forte pour
//            elle (une destruction, même seule, ne va pas au suicide) : sa
//            tête tient sa position (à l'abri, ai/move.js), ses escortes la
//            rejoignent ;
//   march  : elle avance, au pas de son membre le plus lent (`pace`, que
//            ai/turn.js fait respecter) ; ses membres jouent du plus lent
//            au plus rapide.

import { TUNING, withFactors } from "./tuning.js";
import { turnsAt, turnsNear, strikeTurns, strikeClassTurns } from "./reach.js";
import { siegeDamage, seizeOf, zoneWorth } from "./objectives.js";
import { unitValue, canDamage, groupsOf } from "./forces.js";
import { distance } from "../core/combat.js";
import { WEAPON_SLOTS } from "../core/content.js";
import { captureThreshold } from "../core/game.js";
import { objectiveKey } from "./memory.js";
import { depthOf } from "./perception.js";
import { exposureAt } from "./attack.js";
import { squadsOf } from "./squads.js";
import { lackOf, answerShare, wantsAnswer } from "./answer.js";
import { stranded, supplyGoal, isSupplier, supplyTarget } from "./supply.js";

const LEADS = ["alert", "capture", "defend", "destroy", "siege"];

// Les affectations de la faction (planOf).
export function assignmentsOf(content, view, objectives) {
  return planOf(content, view, objectives).assignments;
}

// Le plan de la faction, d'après sa perception et ses objectifs (triés,
// ai/objectives.js/objectivesOf). -> { formations, assignments } :
//   formations  : [{ key, kind, objective, members, force, wanted, state,
//                 since, pace }], de la mieux notée à la moindre ; `members`
//                 [{ unit, role }], la tête (role "lead") puis les escortes
//                 ("escort") ; `force` la somme de leurs valeurs, `wanted`
//                 celle voulue ; `lack` ce qu'elle a vu et à quoi elle ne
//                 sait pas répondre (ai/answer.js/lackOf) ; `covers`, s'il y
//                 en a, les autres zones qu'elle garde (coverOf) ; `state` "rush", "gather" ou "march" ;
//                 `since` le tour où son ralliement a commencé (ou null) ;
//                 `pace` en marche, { tail, to } : l'id de son membre le
//                 plus lent et la case de son but, sinon null ;
//   assignments : [{ unit, role, objective, goals, turns, formation }], dans
//                 l'ordre où jouer : les têtes (de la meilleure paire à la
//                 moindre), les escortes, les soutiens, puis les unités sans
//                 rôle (role "idle", objective null, goals []) ; celles qui
//                 vont se réapprovisionner (role "resupply", objective
//                 null, goals : la source la plus proche) d'abord, et
//                 les unités de soutien (role "supply", objective null,
//                 goals : les cases à côté de l'unité servie, `target` son
//                 id) en dernier. `role` : la
//                 sorte de l'objectif pour une tête, "escort", "support" ou
//                 "idle" ; `goals` les cases où aller (ai/move.js) ; `turns`
//                 ses tours pour y arriver, estimés ; `formation` la clé de
//                 sa formation, ou null.
export function planOf(content, view, objectives) {
  const field = (unit) => view.fields.get(unit.id);
  const previous = view.memory.assignments;
  const stuck = (unit, objective) => previous[unit.id] === objectiveKey(objective);
  const stick = (unit, objective) => (stuck(unit, objective) ? TUNING.memory.stick : 1);
  const free = new Set(view.units);
  const assignments = [];
  const formations = [];
  // Celles qui ont commencé une capture : unité -> son objectif. Partir
  // viderait la jauge (doc/rules.md/"Capture") ; un capteur coûte peu, la
  // zone vaut qu'on tente le tout pour le tout.
  const capturing = new Map();
  if (TUNING.keepCapturing) {
    for (const objective of objectives) {
      if (objective.kind !== "capture" || objective.zone.capture === 0) continue;
      const unit = view.units.find((other) => other.x === objective.x && other.y === objective.y);
      if (unit !== undefined && content.units[unit.type].capture) capturing.set(unit, objective);
    }
  }

  // Avant tout, le réapprovisionnement : une unité à sec et sans arme secondaire ne
  // peut plus rien (ai/supply.js/stranded) ; elle quitte tout rôle et va à
  // la source la plus proche, même loin. Sans source libre à sa portée, elle reste
  // dans le partage, où elle peut encore garder une zone.
  // Chacune la sienne : deux unités à court ne visent pas la même source.
  const taken = new Set();
  for (const unit of view.units) {
    if (capturing.has(unit) || !stranded(content, unit)) continue;
    const supply = supplyGoal(content, view, unit, taken);
    if (supply === null) continue;
    free.delete(unit);
    taken.add(supply.goal.y * view.width + supply.goal.x);
    assignments.push({ unit, role: "resupply", objective: null, goals: [supply.goal], turns: supply.turns, formation: null });
  }
  // Puis les unités de soutien (le génie) : chacune au-devant de l'unité
  // qu'elle sert le mieux (ai/supply.js/supplyTarget), une unité servie par
  // une seule. Elles jouent en dernier (ci-dessous). Sans personne à servir,
  // elles restent dans le partage.
  const suppliers = [];
  const served = new Set();
  for (const unit of view.units) {
    if (!TUNING.supply.enabled || !isSupplier(content, unit.type)) continue;
    const target = supplyTarget(content, view, unit, (other) => unitValue(content, other), served);
    if (target === null) continue;
    free.delete(unit);
    served.add(target.unit.id);
    suppliers.push({ unit, role: "supply", objective: null, goals: around(view, target.unit), turns: target.turns, formation: null, target: target.unit.id });
  }

  // 0. L'alerte rouge : tout ce qui peut venir converge sur le QG menacé.
  objectives.forEach((objective, rank) => {
    // Sous la posture du secteur du QG (ses facteurs `shift`).
    if (objective.kind === "red") formations.push(withFactors(objective.shift ?? {}, () => rally(content, view, objective, rank, free, assignments)));
  });

  // Les captures commencées sortent du partage, sauf celles que l'alerte
  // rouge a prises ; leurs formations se forment avec les autres (1.).
  for (const unit of [...capturing.keys()]) {
    if (free.has(unit)) free.delete(unit);
    else capturing.delete(unit);
  }
  const finishing = new Set([...capturing.values()].map((objective) => objective.zone));

  // 0 bis. Les captures discrètes (ai/objectives.js/sneakObjectives) : au
  // plus TUNING.sneak.max capteurs, chacun SEUL vers sa zone, qui ne se
  // battent pas (ai/turn.js) et ne changent pas de cible d'un tour à
  // l'autre : celle où un capteur est déjà engagé passe avant toute autre.
  // Avant les têtes : un capteur parti ne revient pas au partage. Une zone
  // visée en douce n'a pas d'autre formation de capture.
  // Le capteur ne doit être vital nulle part ailleurs : pas le plus proche
  // de mes capteurs d'une capture ordinaire à TUNING.horizon tours au plus
  // (sinon, l'expédition coûte le rythme de mes prises), sauf la zone même
  // qu'il viserait en douce. `vital` : unité -> les zones où elle l'est.
  const capturers = view.units.filter((unit) => content.units[unit.type].capture);
  const vital = new Map();
  for (const objective of objectives) {
    if (objective.kind !== "capture" || objective.score === 0) continue;
    let nearest = null;
    for (const unit of capturers) {
      const turns = turnsAt(field(unit), objective.x, objective.y);
      if (turns <= TUNING.horizon && (nearest === null || turns < nearest.turns)) nearest = { unit, turns };
    }
    if (nearest !== null) vital.set(nearest.unit, [...(vital.get(nearest.unit) ?? []), objective.zone]);
  }
  const sneaked = new Set();
  const sneaks = objectives.filter((objective) => objective.kind === "sneak" && objective.score > 0);
  for (const objective of [...sneaks.filter((sneak) => sneak.engaged), ...sneaks.filter((sneak) => !sneak.engaged)]) {
    if (sneaked.size >= TUNING.sneak.max) break;
    const { unit, turns } = objective.runner;
    if (!free.has(unit) || (vital.get(unit) ?? []).some((zone) => zone !== objective.zone) || sneaked.has(objective.zone) || finishing.has(objective.zone)) continue;
    free.delete(unit);
    sneaked.add(objective.zone);
    assignments.push({ unit, role: "sneak", objective, goals: [{ x: objective.x, y: objective.y }], turns, formation: null });
  }

  // 1. Les têtes et les escortes. Les paires de tête (unité, objectif), la
  // meilleure d'abord (puis l'objectif le mieux classé, puis l'id).
  const pairs = [];
  objectives.forEach((objective, rank) => {
    if (!LEADS.includes(objective.kind) || objective.score === 0) return;
    if (objective.kind === "capture" && sneaked.has(objective.zone)) return;
    for (const unit of view.units) {
      const capturer = content.units[unit.type].capture;
      if (objective.kind === "capture" && !capturer) continue;
      if (TUNING.squads.play && !TUNING.squads.alone && objective.kind === "capture" && objective.side === "enemy" && sizeOf(content, objective).wanted > unitValue(content, unit)) continue;
      // La tête d'un siège le fait tomber : ses tirs passent la réparation.
      if (objective.kind === "siege" && siegeDamage(content, unit, objective.zone) <= objective.repair) continue;
      const turns = reachTurns(content, view, unit, objective);
      if (turns === Infinity) continue;
      const weight = objective.kind === "defend" ? guardWeight(content, view, unit.type) : 1;
      pairs.push({ unit, objective, rank, turns, value: (objective.score * weight * stick(unit, objective)) / Math.max(1, turns) });
    }
  });
  pairs.sort((a, b) => b.value - a.value || a.rank - b.rank || a.unit.id - b.unit.id);
  const led = new Map();

  // Les garnisons seules (sans ennemi autour) ne prennent pas plus de
  // TUNING.garrison.share de l'armée, en valeur : le reste va de l'avant.
  // Une patrouille n'y compte pas : elle éclaire pour toute l'armée, et ne
  // retient pas sa zone.
  const allowance = TUNING.garrison.share * view.units.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  let garrisoned = 0;
  const fits = (pair) => !isGarrison(pair.objective) || patrols(view, pair.unit, pair.objective) || garrisoned + unitValue(content, pair.unit) <= allowance;

  // Les places d'escorte d'une formation : (unité libre, valeur), calculées
  // une fois par formation, relues tant qu'elle a besoin de force.
  const escortPlaces = new Map();
  const placesOf = (formation) => {
    if (!escortPlaces.has(formation)) {
      const places = [];
      for (const unit of view.units) {
        const preference = escortRank(content, formation.objective, unit.type);
        if (preference < 0) continue;
        const turns = reachTurns(content, view, unit, formation.objective, true);
        if (turns === Infinity) continue;
        const value = (formation.objective.score * stick(unit, formation.objective)) / (1 + TUNING.formations.preference * preference) / Math.max(1, turns);
        places.push({ unit, turns, value });
      }
      places.sort((a, b) => b.value - a.value || a.unit.id - b.unit.id);
      escortPlaces.set(formation, places);
    }
    return escortPlaces.get(formation);
  };
  // La meilleure escorte pour `formation`, ou null. Tant qu'elle n'a pas sa
  // force, de la place pour n'importe laquelle ; ensuite, seulement pour une
  // qui réponde à ce qui lui manque (ai/answer.js/wantsAnswer). Une place
  // vaut d'autant plus que l'unité répond à ce manque (TUNING.answer.
  // prefer) : l'antiaérien un peu plus loin plutôt qu'un tank de plus.
  const escortFor = (formation) => {
    const short = formation.force < formation.wanted && formation.members.length < formation.max;
    if (!short && !wantsAnswer(formation)) return null;
    let best = null;
    for (const place of placesOf(formation)) {
      // Triées : plus loin dans la liste, même la meilleure réponse ne
      // rattrape plus celle-ci.
      if (best !== null && place.value * (1 + TUNING.answer.prefer) <= best.value) break;
      if (!free.has(place.unit)) continue;
      const answer = answerShare(content, formation.lack, place.unit.type);
      if (!short && answer === 0) continue;
      const value = place.value * (1 + TUNING.answer.prefer * answer);
      if (best === null || value > best.value) best = { ...place, value, formation };
    }
    return best;
  };

  // Les captures commencées d'abord : leur tête est en place, elles peuvent
  // recevoir des escortes comme les autres.
  for (const [unit, objective] of capturing) {
    const formation = { key: objectiveKey(objective), kind: "capture", objective, rank: objectives.indexOf(objective), started: true, members: [], force: 0, ...sizeOf(content, objective) };
    led.set(objective, formation);
    join(formation, unit, "lead", 0);
  }

  for (const { objective, lead, escorts, calling = false } of squadsOf(content, view, objectives, free, (objective) => led.has(objective) || sneaked.has(objective.zone))) {
    const formation = { key: objectiveKey(objective), kind: "capture", objective, rank: objectives.indexOf(objective), squad: true, calling, members: [], force: 0, ...sizeOf(content, objective) };
    led.set(objective, formation);
    for (const unit of [lead, ...escorts]) free.delete(unit);
    join(formation, lead, "lead", reachTurns(content, view, lead, objective));
    for (const unit of escorts) join(formation, unit, "escort", reachTurns(content, view, unit, objective, true));
  }

  // La meilleure place, tête ou escorte, jusqu'à ce qu'il n'y en ait plus.
  // Une zone que les gardes déjà formées couvrent n'en appelle pas d'autre.
  const guards = () => [...led.values()].filter((formation) => formation.kind === "defend" && !isGarrison(formation.objective));
  const covered = (objective) => objective.kind === "defend" && coverOf(content, view, objective, guards()) !== null;
  const share = () => {
    for (;;) {
      const lead = pairs.find((pair) => free.has(pair.unit) && !led.has(pair.objective) && fits(pair) && !covered(pair.objective)) ?? null;
      let escort = null;
      for (const formation of led.values()) {
        const place = escortFor(formation);
        if (place !== null && (escort === null || place.value > escort.value)) escort = place;
      }
      if (lead === null && escort === null) break;
      if (escort !== null && (lead === null || escort.value > lead.value)) {
        free.delete(escort.unit);
        join(escort.formation, escort.unit, "escort", escort.turns);
        continue;
      }
      free.delete(lead.unit);
      if (isGarrison(lead.objective) && !patrols(view, lead.unit, lead.objective)) garrisoned += unitValue(content, lead.unit);
      const formation = { key: objectiveKey(lead.objective), kind: lead.objective.kind, objective: lead.objective, rank: lead.rank, members: [], force: 0, ...sizeOf(content, lead.objective) };
      led.set(lead.objective, formation);
      join(formation, lead.unit, "lead", lead.turns);
    }
  };
  share();
  // Les gardes en trop : complètes, d'autres couvrent leur zone. De la moins
  // bien notée à la mieux, chacune relâchée rend ses unités au partage.
  const spare = guards().filter((formation) => !content.zones[formation.objective.zone.type].headquarters);
  let released = false;
  for (const formation of spare.sort((a, b) => b.rank - a.rank)) {
    if (!covered(formation.objective)) continue;
    led.delete(formation.objective);
    for (const { unit } of formation.members) {
      free.add(unit);
      assignments.splice(assignments.findIndex((assignment) => assignment.unit === unit), 1);
    }
    released = true;
  }
  if (released) share();
  // Les zones que chaque garde couvre en plus de la sienne, pour le journal
  // et pour les soutiens (2.), qui n'y vont pas non plus.
  const sheltered = new Set();
  for (const objective of objectives) {
    if (objective.kind !== "defend" || led.has(objective)) continue;
    const covering = coverOf(content, view, objective, guards());
    if (covering === null) continue;
    sheltered.add(objective);
    for (const formation of covering) formation.covers = [...(formation.covers ?? []), objective];
  }
  formations.push(...[...led.values()].sort((a, b) => a.rank - b.rank));
  formations.sort((a, b) => a.rank - b.rank);
  for (const formation of formations) if (formation.kind !== "red") settle(content, view, formation, assignments);

  // 1 bis. LES OPPORTUNISTES (TUNING.opportunist) : au plus `max` capteurs
  // vitaux nulle part ailleurs, les moins précieux d'abord : ceux restés
  // libres, et ceux qui mènent SEULS une capture au-delà de TUNING.horizon
  // tours (ces expéditions changent de cible presque à chaque tour et
  // meurent en route : doc/ai.md/"Ce qu'il lui manque") ; leur formation
  // est défaite s'ils trouvent mieux. Chacun
  // saisit l'occasion qu'il tenait au tour précédent, si elle reste assez
  // sûre ; sinon la meilleure zone neutre ou ennemie (pas un QG) à `reach`
  // tours, assez sûre et que rien d'autre ne vise ; sinon il suit la
  // formation qui avance la plus proche (en marche ou sans attendre ; sa
  // tête à `leash` tours au plus),
  // sans en être : il reste derrière elle, prêt. Ni l'un ni l'autre ne se
  // bat (ai/turn.js) : il est là pour prendre.
  if (TUNING.opportunist.play) {
    const { follow, leash, reach, safety, keep, max } = TUNING.opportunist;
    // Les zones déjà visées : en douce, ou par une capture dont la tête est
    // à TUNING.horizon tours au plus (une expédition lointaine n'en prive
    // pas l'opportuniste : il y sera avant elle).
    const near = (formation) => assignments.find((assignment) => assignment.unit === formation.members[0].unit).turns <= TUNING.horizon;
    const aimed = new Set([...sneaked, ...formations.filter((formation) => formation.kind === "capture" && near(formation)).map((formation) => formation.objective.zone)]);
    const moving = formations.filter((formation) => follow.includes(formation.kind) && formation.state !== "gather");
    const seizable = view.zones.filter(({ zone, side }) => (side === "neutral" || side === "enemy") && !content.zones[zone.type].headquarters && zoneWorth(content, zone) > 0);
    // Les expéditions lointaines : unité -> sa formation.
    const far = new Map(
      formations
        .filter((formation) => formation.kind === "capture" && formation.members.length === 1)
        .map((formation) => [formation.members[0].unit, formation])
        .filter(([unit]) => assignments.find((assignment) => assignment.unit === unit).turns > TUNING.horizon)
    );
    const candidates = [...free, ...far.keys()]
      .filter((unit) => content.units[unit.type].capture && !vital.has(unit))
      .sort((a, b) => unitValue(content, a) - unitValue(content, b) || a.id - b.id);
    // Celui qui menait une expédition la quitte : sa formation disparaît.
    const release = (unit) => {
      free.delete(unit);
      const formation = far.get(unit);
      if (formation === undefined) return;
      formations.splice(formations.indexOf(formation), 1);
      assignments.splice(assignments.findIndex((assignment) => assignment.unit === unit), 1);
    };
    let opportunists = 0;
    for (const unit of candidates) {
      if (opportunists >= max) break;
      const seizeAt = ({ zone, side }) => seizeOf(content, view, zone, side, unit, turnsAt(field(unit), zone.x, zone.y));
      const held = seizable.find(({ zone }) => previous[unit.id] === `seize:${zone.x},${zone.y}` && !aimed.has(zone));
      const kept = held === undefined || turnsAt(field(unit), held.zone.x, held.zone.y) === Infinity ? null : seizeAt(held);
      let chance = kept !== null && kept.safety >= keep ? kept : null;
      if (chance === null) {
        for (const entry of seizable) {
          if (aimed.has(entry.zone) || turnsAt(field(unit), entry.zone.x, entry.zone.y) > reach) continue;
          const option = seizeAt(entry);
          if (option.safety >= safety && (chance === null || option.score > chance.score)) chance = option;
        }
      }
      if (chance !== null) {
        release(unit);
        aimed.add(chance.zone);
        opportunists += 1;
        assignments.push({ unit, role: "seize", objective: chance, goals: [{ x: chance.x, y: chance.y }], turns: chance.runner.turns, formation: null });
        continue;
      }
      let followed = null;
      for (const formation of moving) {
        const lead = formation.members[0].unit;
        const turns = turnsNear(field(unit), lead.x, lead.y);
        if (turns <= leash && (followed === null || turns < followed.turns)) followed = { formation, lead, turns };
      }
      if (followed === null) continue;
      release(unit);
      opportunists += 1;
      assignments.push({ unit, role: "follow", objective: followed.formation.objective, goals: around(view, followed.lead), turns: followed.turns, formation: null, follows: followed.formation.key });
    }
  }

  // Une unité rejoint une formation, à sa place.
  function join(formation, unit, role, turns) {
    formation.members.push({ unit, role });
    formation.force += unitValue(content, unit);
    formation.lack = lackOf(content, formation.objective, fightersOf(formation));
    const post = role === "lead" && patrols(view, unit, formation.objective) ? patrolPost(content, view, unit, formation.objective) : null;
    const goals = post !== null ? [post] : goalsOf(content, view, unit, formation.objective, role);
    const assignment = { unit, role: role === "lead" ? formation.kind : "escort", objective: formation.objective, goals, turns, formation: formation.key };
    if (post !== null) assignment.patrol = true;
    assignments.push(assignment);
  }

  // 2. Les soutiens, puis les unités qui n'arrivent à rien, dans l'ordre des
  // ids. Une garnison seule n'a pas de soutiens : rien ne la menace, et ils
  // ramèneraient l'armée chez elle.
  const idle = [];
  for (const unit of [...free].sort((a, b) => a.id - b.id)) {
    let best = null;
    for (const objective of objectives) {
      if (objective.score === 0 || isGarrison(objective) || objective.kind === "sneak" || sheltered.has(objective)) continue;
      const turns = turnsNear(field(unit), objective.x, objective.y);
      if (turns === Infinity) continue;
      const value = (objective.score * stick(unit, objective)) / Math.max(1, turns);
      if (best === null || value > best.value) best = { objective, turns, value };
    }
    if (best === null) idle.push({ unit, role: "idle", objective: null, goals: [], turns: null, formation: null });
    else assignments.push({ unit, role: "support", objective: best.objective, goals: around(view, best.objective), turns: best.turns, formation: null });
  }
  return { formations, assignments: [...inMarchOrder(formations, assignments), ...idle, ...suppliers] };
}

// La formation de l'alerte rouge sur `objective` : toutes les unités
// libres qui peuvent, en TUNING.red.reach tours au plus, venir près du QG
// ou frapper une de ses menaces, sauf celle qui achève une capture ce
// tour-ci (prendre une zone, peut-être un QG ennemi, n'attend pas). Chacune
// va là d'où frapper la menace la plus pressée qu'elle peut blesser, sinon
// autour du QG ; celle qui s'y posera pour le BLOQUER se choisit au tour,
// sur les cases exactes (ai/turn.js/blockersOf). Elles sortent de `free`
// et entrent dans `assignments` (role "red"). -> la formation, toujours
// "rush".
function rally(content, view, objective, rank, free, assignments) {
  const { reach } = TUNING.red;
  const field = (unit) => view.fields.get(unit.id);
  const finishing = (unit) => {
    if (!content.units[unit.type].capture) return false;
    const entry = view.zones.find(({ zone }) => zone.x === unit.x && zone.y === unit.y);
    return entry !== undefined && entry.side !== "mine" && entry.side !== "allied" && entry.zone.capture + unit.integrity >= captureThreshold(entry.zone);
  };
  const strikes = (unit) =>
    objective.threats
      .map(({ unit: threat }) => ({ threat, turns: canDamage(content, unit.type, threat.type) ? strikeTurns(content, field(unit), threat.x, threat.y, threat.type, view.factionId) : Infinity }))
      .filter(({ turns }) => turns !== Infinity);
  const members = [];
  for (const unit of [...free].sort((a, b) => a.id - b.id)) {
    if (finishing(unit)) continue;
    const near = turnsNear(field(unit), objective.x, objective.y);
    const best = strikes(unit).sort((a, b) => a.turns - b.turns)[0] ?? null;
    const turns = Math.min(near, best?.turns ?? Infinity);
    if (turns > reach) continue;
    members.push({ unit, near, best, turns });
  }
  const formation = { key: objectiveKey(objective), kind: "red", objective, rank, members: [], force: 0, wanted: 0, max: Infinity, state: "rush", since: null, pace: null };
  formation.wanted = TUNING.formations.ratio * objective.attackers.reduce((sum, { unit, turns }) => sum + unitValue(content, unit) / Math.max(1, turns), 0);
  for (const member of members) {
    free.delete(member.unit);
    formation.members.push({ unit: member.unit, role: "escort" });
    formation.force += unitValue(content, member.unit);
    const striking = member.best !== null;
    const goals = striking ? strikeCells(content, view, member.unit, member.best.threat.x, member.best.threat.y, content.units[member.best.threat.type].class) : around(view, objective);
    assignments.push({ unit: member.unit, role: "red", objective, goals, turns: striking ? member.best.turns : member.near, formation: formation.key, striking });
  }
  return formation;
}

// Les membres d'une formation qui se battent pour elle : tous, sauf la tête
// d'une capture, occupée à prendre la zone.
function fightersOf(formation) {
  return formation.members.filter(({ role }) => formation.kind !== "capture" || role !== "lead").map(({ unit }) => unit);
}

// L'état d'une formation (voir l'en-tête), et ce qu'il change à ses
// affectations : en ralliement, la tête n'a plus de but (elle tient sa
// position) et les escortes vont autour d'elle.
function settle(content, view, formation, assignments) {
  const { formations: tuning } = TUNING;
  formation.since = null;
  formation.pace = null;
  // Une capture commencée n'attend personne : rallier ôterait son but à la
  // tête, qui quitterait la zone pour s'abriter.
  if (formation.kind === "alert" || formation.kind === "defend" || formation.started) {
    formation.state = "rush";
    return;
  }
  const mine = (unit) => assignments.find((assignment) => assignment.unit === unit);
  const lead = formation.members[0].unit;
  const van = vanguardOf(content, view, formation, mine);
  const ready = van === null ? formation.force : formation.force - van.mending.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const since = (formation.calling ? view.memory.calls : view.memory.formations)[formation.key] ?? view.turn;
  const waitsFor = formation.kind === "destroy" || formation.members.length > 1;
  // Il lui manque de quoi répondre à trop de ce qu'elle a vu (ai/answer.js),
  // sans compter qui est encore loin derrière : elle attend aussi. Le
  // recrutement ou le partage du prochain tour peut le lui apporter.
  const closest = Math.min(...formation.members.map(({ unit }) => mine(unit).turns));
  const here = fightersOf(formation).filter((unit) => !van?.mending.includes(unit) && mine(unit).turns <= closest + tuning.straggler);
  const unanswered = TUNING.answer.wait !== null && formation.members.length > 1 && lackOf(content, formation.objective, here).share > TUNING.answer.wait;
  // Un duo qui appelle un renfort (ai/squads.js) attend, même à un tour de
  // la zone : c'est lui qui dit quand il repart, ou renonce.
  if (formation.calling || (!van?.jump && (ready < tuning.ready * formation.wanted || unanswered) && waitsFor && view.turn - since < tuning.patience)) {
    formation.state = "gather";
    formation.since = since;
    mine(lead).goals = [];
    for (const { unit, role } of formation.members) {
      if (role !== "escort" || van?.mending.includes(unit)) continue;
      // Attendre n'est pas s'exposer : sous un feu trop fort, une escorte de
      // l'avant-garde recule à l'abri (sans but, ai/move.js) au lieu de se
      // coller à la tête.
      const pinned = van !== null && exposureAt(content, view, { units: view.known }, unit, unit.type) > TUNING.vanguard.bear * unitValue(content, unit);
      mine(unit).goals = pinned ? [] : around(view, lead);
    }
    return;
  }
  formation.state = "march";
  if (van !== null) {
    formation.vanguard = van;
    const posts = postsOf(content, view, formation.objective);
    for (const unit of van.escorts) mine(unit).goals = posts;
  }
  // Le plus lent : le plus de tours jusqu'au but, hors des traînards.
  const turns = (van === null || van.escorts.length === 0 ? formation.members.map(({ unit }) => unit) : van.escorts).map((unit) => ({ unit, turns: mine(unit).turns }));
  const fastest = Math.min(...turns.map((entry) => entry.turns));
  const pacing = turns.filter((entry) => entry.turns <= fastest + tuning.straggler);
  const tail = pacing.reduce((slowest, entry) => (entry.turns > slowest.turns || (entry.turns === slowest.turns && entry.unit.id < slowest.unit.id) ? entry : slowest));
  const target = striking(formation.objective);
  formation.pace = { tail: tail.unit.id, to: target !== null ? { x: target.x, y: target.y } : { x: formation.objective.x, y: formation.objective.y } };
}

// L'AVANT-GARDE (TUNING.vanguard, d'après la façon de jouer de
// l'utilisateur) : pour prendre une zone ENNEMIE, les escortes passent
// DEVANT et se postent au-delà d'elle (postsOf), la tête, qui capture, suit
// derrière (ai/turn.js/leashOf), et ne saute sur la zone que si elle peut y
// tenir. -> null si `formation` n'en est pas une (une autre sorte, une zone
// neutre, aucune escorte valide assez près), sinon
//   mending : les escortes trop abîmées, qui se retirent se faire réparer
//             (leurs buts sont changés ici) : on perce mieux intact ;
//   escorts : les autres, hors des traînards ;
//   jump    : la tête est à un tour de la zone, et rien ne peut l'y frapper
//             au prochain tour, ou les escortes déjà sur place (à un tour)
//             pèsent TUNING.vanguard.hold fois ce qui le peut ;
//   ahead   : les pas au plus dont les escortes devancent la tête : son
//             mouvement, pour qu'elle les rejoigne en un tour.
function vanguardOf(content, view, formation, mine) {
  const { play, hold, mend, mendReach } = TUNING.vanguard;
  const { objective } = formation;
  if (!play || formation.kind !== "capture" || objective.side !== "enemy" || formation.members.length < 2) return null;
  const lead = formation.members[0].unit;
  const all = formation.members.slice(1).map(({ unit }) => unit);
  const mending = [];
  for (const unit of all) {
    if (unit.integrity > mend) continue;
    const cell = mendCell(content, view, unit, mendReach, mending.map((other) => mine(other).goals[0]));
    if (cell === null) continue;
    mending.push(unit);
    mine(unit).goals = [cell];
    mine(unit).mending = true;
  }
  const leadTurns = mine(lead).turns;
  const escorts = all.filter((unit) => !mending.includes(unit) && mine(unit).turns <= leadTurns + TUNING.formations.straggler);
  if (escorts.length === 0 && mending.length === 0) return null;
  const strikers = (objective.opposition?.units ?? []).filter(({ turns }) => turns <= 1).map(({ unit }) => unit);
  const threat = strikers.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const present = escorts.filter((unit) => mine(unit).turns <= 1).reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const jump = leadTurns <= 1 && (threat === 0 || present >= hold * threat);
  return { lead: lead.id, escorts, mending, jump, ahead: content.units[lead.type].movement };
}

// Où l'avant-garde se poste pour couvrir la prise d'`objective` : les cases
// à un ou deux pas de la zone, plus profondes qu'elle (ai/perception.js/
// depthOf : du côté ennemi), ou ses voisines s'il n'y en a pas.
function postsOf(content, view, objective) {
  const depth = depthOf(view, objective);
  const posts = [];
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const cell = { x: objective.x + dx, y: objective.y + dy };
      const steps = Math.abs(dx) + Math.abs(dy);
      if (steps < 1 || steps > 2 || cell.x < 0 || cell.y < 0 || cell.x >= view.width || cell.y >= view.height) continue;
      if (depthOf(view, cell) > depth) posts.push(cell);
    }
  }
  return posts.length > 0 ? posts : around(view, objective);
}

// La zone la plus proche, à `reach` tours au plus, où `unit` peut se faire
// réparer : à elle ou à un allié, qui répare sa classe, ne recrute pas, et
// que personne d'autre n'occupe ni ne vise (`taken`). -> { x, y }, ou null.
function mendCell(content, view, unit, reach, taken) {
  const field = view.fields.get(unit.id);
  const others = [...view.units, ...view.allies, ...view.known].filter((other) => other !== unit);
  const cells = view.zones
    .filter(({ zone, side }) => (side === "mine" || side === "allied") && content.zones[zone.type].repairs.includes(content.units[unit.type].class) && content.zones[zone.type].recruits.length === 0)
    .map(({ zone }) => ({ x: zone.x, y: zone.y, turns: turnsAt(field, zone.x, zone.y) }))
    .filter((cell) => cell.turns <= reach && ![...others, ...taken].some((other) => other.x === cell.x && other.y === cell.y))
    .sort((a, b) => a.turns - b.turns || a.y - b.y || a.x - b.x);
  return cells.length === 0 ? null : { x: cells[0].x, y: cells[0].y };
}

// Les affectations dans l'ordre où jouer : à la place du premier de ses
// membres, chaque formation en marche joue d'un bloc, son plus lent
// d'abord, puis du plus de tours au moins.
function inMarchOrder(formations, assignments) {
  const marching = new Map(formations.filter((formation) => formation.state === "march").map((formation) => [formation.key, formation]));
  const ordered = [];
  const done = new Set();
  for (const assignment of assignments) {
    const formation = marching.get(assignment.formation);
    if (formation === undefined) {
      ordered.push(assignment);
      continue;
    }
    if (done.has(formation.key)) continue;
    done.add(formation.key);
    const members = assignments.filter((other) => other.formation === formation.key);
    // La tête d'une avant-garde joue après ses escortes : elle suit.
    const follows = (member) => formation.vanguard !== undefined && member.unit.id === formation.vanguard.lead;
    members.sort((a, b) => follows(a) - follows(b) || (b.unit.id === formation.pace.tail) - (a.unit.id === formation.pace.tail) || b.turns - a.turns || a.unit.id - b.unit.id);
    ordered.push(...members);
  }
  return ordered;
}

// Une garnison seule : la garde d'une zone qu'aucun ennemi connu ne menace
// (ai/objectives.js).
export function isGarrison(objective) {
  return objective.kind === "defend" && objective.attackers.length === 0;
}

// LA GARDE PARTAGÉE (TUNING.sharedGuard) : les formations de garde parmi
// `guards` qui couvrent ensemble la zone menacée d'`objective`, ou null si
// elle a besoin d'un gardien à elle. Un même ennemi menace toutes les zones
// à sa portée, et n'en attaquera qu'une : lui opposer un gardien par zone
// disperse l'armée. Compte une garde dont la tête peut être près de la zone
// aussi vite que l'ennemi ; il faut que chaque ennemi qui menace la zone
// menace aussi celle d'une de ces gardes (qui peut donc le frapper,
// ai/turn.js/allowedBy), et qu'elles pèsent assez.
function coverOf(content, view, objective, guards) {
  const { play, strength, slack } = TUNING.sharedGuard;
  if (!play || isGarrison(objective) || content.zones[objective.zone.type].headquarters) return null;
  const nearest = Math.min(...objective.attackers.map(({ turns }) => turns));
  const near = guards.filter(({ members, objective: own }) => own !== objective && turnsNear(view.fields.get(members[0].unit.id), objective.x, objective.y) <= Math.max(1, nearest) + slack);
  const covering = near.filter((guard) => guard.objective.attackers.some(({ unit }) => objective.attackers.some((attacker) => attacker.unit === unit)));
  if (!objective.attackers.every(({ unit }) => covering.some((guard) => guard.objective.attackers.some((attacker) => attacker.unit === unit)))) return null;
  const threat = objective.attackers.reduce((sum, { unit, turns }) => sum + unitValue(content, unit) / Math.max(1, turns), 0);
  return covering.reduce((sum, guard) => sum + guard.force, 0) >= strength * threat ? covering : null;
}

// Ce que pèse un type d'unité pour garder une zone : 1 s'il est fait pour
// garder sans bouger (TUNING.garrison.keepers), ou pour garder en
// patrouille dans le brouillard (TUNING.garrison.patrols),
// TUNING.garrison.others sinon ; une unité qui capture, en plus,
// TUNING.guardByCapturer : on la préfère à capturer.
function guardWeight(content, view, type) {
  const { keepers, patrols: patrolling, others } = TUNING.garrison;
  const fit = keepers.includes(type) || (view.fog && patrolling.includes(type));
  return (fit ? 1 : others) * (content.units[type].capture ? TUNING.guardByCapturer : 1);
}

// `unit`, tête de `objective`, le garde-t-elle en PATROUILLE ? Une garnison
// seule, dans le brouillard, par un type qui patrouille
// (TUNING.garrison.patrols). Menacée, la zone se garde de près.
export function patrols(view, unit, objective) {
  return view.fog && isGarrison(objective) && TUNING.garrison.patrols.includes(unit.type);
}

// LA PATROUILLE : le poste d'où `unit` garde `objective`, ou null (aucun ne
// voit rien de neuf : elle se pose sur la zone). Les postes : les cases à
// moins de son mouvement de la zone (elle y revient en un tour), qu'elle
// peut atteindre (ai/reach.js), hors de mes zones qui recrutent. Chacun vaut
// la somme des cases qu'elle verrait de là (sa vision, sans les bonus du
// sol : une estimation) : 0 pour une case que voit déjà une autre de mes
// unités, une unité alliée ou une de mes zones ; TUNING.garrison.patrol.
// seen pour une case qu'elle voit déjà d'où elle est (elle va voir
// ailleurs, et tourne ainsi d'un tour à l'autre) ; TUNING.garrison.patrol.
// rear pour une case moins profonde que la zone (ai/perception.js/
// depthOf : on guette d'abord le côté ennemi). Le meilleur poste, puis le
// plus près de la zone, puis l'ordre de lecture.
function patrolPost(content, view, unit, objective) {
  const { seen, rear } = TUNING.garrison.patrol;
  const { width, height } = view;
  const vision = content.units[unit.type].vision;
  const range = content.units[unit.type].movement;
  const field = view.fields.get(unit.id);
  const diamond = (x, y, radius, visit) => {
    for (let dy = -radius; dy <= radius; dy += 1) {
      const reach = radius - Math.abs(dy);
      for (let dx = -reach; dx <= reach; dx += 1) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx >= 0 && cy >= 0 && cx < width && cy < height) visit(cx, cy);
      }
    }
  };
  // Ce que voient déjà les autres, et elle-même.
  const watched = new Set();
  for (const other of [...view.units, ...view.allies]) {
    if (other !== unit) diamond(other.x, other.y, content.units[other.type].vision, (x, y) => watched.add(y * width + x));
  }
  for (const { zone, side } of view.zones) {
    const sight = content.zones[zone.type].vision ?? 0;
    if ((side === "mine" || side === "allied") && sight > 0) diamond(zone.x, zone.y, sight, (x, y) => watched.add(y * width + x));
  }
  const own = new Set();
  diamond(unit.x, unit.y, vision, (x, y) => own.add(y * width + x));
  const front = depthOf(view, objective);
  const worth = new Map();
  const worthAt = (x, y) => {
    const index = y * width + x;
    if (!worth.has(index)) {
      const value = watched.has(index) ? 0 : (own.has(index) ? seen : 1) * (depthOf(view, { x, y }) < front ? rear : 1);
      worth.set(index, value);
    }
    return worth.get(index);
  };
  const recruiting = new Set(
    view.zones.filter(({ zone, side }) => side === "mine" && content.zones[zone.type].recruits.length > 0).map(({ zone }) => zone.y * width + zone.x)
  );
  let best = null;
  diamond(objective.x, objective.y, range, (x, y) => {
    if (recruiting.has(y * width + x) || turnsAt(field, x, y) === Infinity) return;
    let value = 0;
    diamond(x, y, vision, (vx, vy) => {
      value += worthAt(vx, vy);
    });
    const steps = distance(objective, { x, y });
    if (best === null || value > best.value || (value === best.value && (steps < best.steps || (steps === best.steps && (y < best.y || (y === best.y && x < best.x)))))) {
      best = { x, y, value, steps };
    }
  });
  return best === null || best.value === 0 ? null : { x: best.x, y: best.y };
}

// Le rang d'un type d'unité parmi les escortes d'une formation servant
// `objective` : celui du mieux placé de ses groupes dans le modèle de sa
// sorte (0 : le préféré ; après les autres, sans groupe), ou -1 s'il n'est
// pas admis
// (sans arme, d'un groupe que le modèle n'admet pas, ou incapable de
// blesser la cible d'une alerte ou d'une destruction). Le recrutement s'en
// sert pour combler les formations (ai/recruit.js).
export function escortRank(content, objective, type) {
  if (Object.keys(content.units[type].weapons).length === 0) return -1;
  const target = striking(objective);
  if (target !== null && !canDamage(content, type, target.type)) return -1;
  const template = TUNING.formations.templates[objective.kind];
  const groups = groupsOf(type);
  if (groups.length === 0) return template.escorts.length;
  const ranks = groups.map((group) => template.escorts.indexOf(group)).filter((rank) => rank >= 0);
  return ranks.length === 0 ? -1 : Math.min(...ranks);
}

// L'unité ennemie qu'un objectif demande de frapper (alerte : le capteur ;
// destruction : la cible), ou null.
function striking(objective) {
  if (objective.kind === "alert") return objective.capturer;
  if (objective.kind === "destroy") return objective.unit;
  return null;
}

// Les tours qu'il faut à `unit` pour servir `objective` : le frapper s'il
// y a une cible, ou la zone d'un siège s'il le peut, sinon y arriver
// (`near` : sur la case ou à côté, pour une escorte).
function reachTurns(content, view, unit, objective, near = false) {
  const field = view.fields.get(unit.id);
  const target = striking(objective);
  if (target !== null) return strikeTurns(content, field, target.x, target.y, target.type, view.factionId);
  if (objective.kind === "siege" && siegeDamage(content, unit, objective.zone) > 0) {
    return strikeClassTurns(content, field, objective.x, objective.y, content.zones[objective.zone.type].class, view.factionId);
  }
  return near ? turnsNear(field, objective.x, objective.y) : turnsAt(field, objective.x, objective.y);
}

// La taille d'une formation sur `objective`, sous la posture de son secteur
// (ses facteurs `shift`, ai/posture.js/sectorObjectives) : sa force voulue
// (wantedForce) et son nombre de membres au plus. -> { wanted, max }.
function sizeOf(content, objective) {
  return withFactors(objective.shift ?? {}, () => ({ wanted: wantedForce(content, objective), max: TUNING.formations.templates[objective.kind].max }));
}

// La force voulue d'une formation, TUNING.formations.ratio fois ce qui
// s'oppose à elle :
//   capture : l'opposition au capteur (ai/objectives.js) ;
//   defend  : les ennemis qui menacent la zone, chacun à sa valeur divisée
//             par ses tours ;
//   alert   : la force ennemie autour de la zone, le capteur compris ;
//   destroy : de quoi l'abattre (TUNING.killStrike fois sa valeur) et sa
//             couverture ;
//   siege   : l'opposition à mon frappeur le plus fort.
// 0 : la tête suffit.
export function wantedForce(content, objective) {
  const { ratio } = TUNING.formations;
  if (objective.kind === "capture" || objective.kind === "siege") return ratio * (objective.opposition?.force ?? 0);
  if (objective.kind === "defend") return ratio * objective.attackers.reduce((sum, { unit, turns }) => sum + unitValue(content, unit) / Math.max(1, turns), 0);
  if (objective.kind === "alert") return ratio * objective.threat.force;
  if (objective.kind === "destroy") return TUNING.killStrike * objective.worth + objective.cover.force;
  return 0;
}

// Les buts d'une unité dans sa formation : les cases d'où frapper la cible
// (alerte, destruction), ou la zone d'un siège si elle le peut ; pour la
// tête, la zone à prendre, ou la zone à garder (ses voisines si elle
// recrute) ; pour une escorte, les voisines de la zone (ne pas la barrer à
// la tête ; autour d'une zone assiégée : la protéger).
function goalsOf(content, view, unit, objective, role) {
  const target = striking(objective);
  if (target !== null) return strikeCells(content, view, unit, target.x, target.y, content.units[target.type].class);
  if (objective.kind === "siege" && siegeDamage(content, unit, objective.zone) > 0) {
    return strikeCells(content, view, unit, objective.x, objective.y, content.zones[objective.zone.type].class);
  }
  if (role === "escort") return around(view, objective);
  if (objective.kind === "defend" && content.zones[objective.zone.type].recruits.length > 0) return around(view, objective);
  return [{ x: objective.x, y: objective.y }];
}

// Les cases d'où les armes de `unit` qui blessent une cible de classe
// `victimClass` en (x, y), unité ou zone, l'atteignent (à la portée de
// chacune), sur la carte, sa case exclue.
function strikeCells(content, view, unit, x, y, victimClass) {
  const seen = new Set();
  const cells = [];
  for (const slot of WEAPON_SLOTS) {
    const weapon = content.units[unit.type].weapons[slot];
    if (!weapon || !((weapon.damage[victimClass] ?? 0) > 0)) continue;
    for (let cy = y - weapon.maxRange; cy <= y + weapon.maxRange; cy += 1) {
      for (let cx = x - weapon.maxRange; cx <= x + weapon.maxRange; cx += 1) {
        const steps = distance({ x, y }, { x: cx, y: cy });
        if (steps < Math.max(1, weapon.minRange) || steps > weapon.maxRange || cx < 0 || cy < 0 || cx >= view.width || cy >= view.height) continue;
        if (seen.has(cy * view.width + cx)) continue;
        seen.add(cy * view.width + cx);
        cells.push({ x: cx, y: cy });
      }
    }
  }
  return cells.sort((a, b) => a.y - b.y || a.x - b.x);
}

// Les cases voisines d'un objectif, sur la carte : où le soutenir.
export function around(view, { x, y }) {
  return [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter((cell) => cell.x >= 0 && cell.y >= 0 && cell.x < view.width && cell.y < view.height);
}
