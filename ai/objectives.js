// LES OBJECTIFS — ce que la faction pourrait viser ce tour-ci, chacun noté
// (doc/ai.md/"Les objectifs"). Rien n'est encore joué : ces notes sont ce
// que l'affectation des unités lira, et ce que dit le journal. Six sortes :
//   red     : l'alerte rouge, un de mes QG qui peut tomber sous peu ;
//   alert   : sauver une zone à moi ou à un allié qu'un ennemi capture ;
//   capture : prendre une zone neutre ou ennemie ;
//   defend  : garder une de ses zones qu'un ennemi peut atteindre, ou
//             qui mérite une garnison (une garde permanente) ;
//   destroy : détruire une unité ennemie qu'elle voit et peut frapper.
//   siege   : raser une zone ennemie, pour en priver son propriétaire
//             (seulement celles qui tombent d'ici TUNING.horizon tours ;
//             toutes, pour le journal : siegeObjectives).
// Toute note part de ce que vaut la cible (une zone : ai/objectives.js/
// zoneWorth ; une unité : ai/forces.js/unitValue), puis la pèse par les
// forces en présence, en tours (ai/reach.js), jamais au-delà de
// TUNING.horizon.

import { TUNING } from "./tuning.js";
import { unitValue, canDamage, threatFactor } from "./forces.js";
import { turnsAt, turnsNear, strikeTurns, strikeClassTurns, pathTo } from "./reach.js";
import { captureThreshold } from "../core/game.js";
import { WEAPON_SLOTS } from "../core/content.js";
import { zoneBonuses, bonusTotal } from "../core/bonuses.js";
import { RULES } from "../config/rules.js";
import { depthOf } from "./perception.js";

// Ce que vaut une zone : son quartier général, son recrutement, sa
// production, et ce qu'un type à part vaut en plus (TUNING.worth).
export function zoneWorth(content, zone) {
  const type = content.zones[zone.type];
  const { worth } = TUNING;
  const special = worth.special[zone.type] ?? 0;
  return (type.headquarters ? worth.headquarters : 0) + (type.recruits.length > 0 ? worth.recruiting : 0) + type.production * worth.perProduction + special;
}

// La part d'une force A face à une force B : 1 sans B, 0 sans A.
export function balance(mine, theirs) {
  return theirs === 0 ? 1 : mine / (mine + theirs);
}

// Les objectifs de la faction, d'après sa perception (ai/perception.js),
// des mieux notés aux moins bien notés (à égalité : la sorte, dans l'ordre
// red, alert, capture, defend, destroy, puis l'ordre de lecture de la
// cible). Une zone en alerte n'a pas d'objectif de garde : il n'y a plus à
// la garder, il faut la reprendre au capteur ; un QG en alerte rouge n'a
// ni alerte ni garde, l'alerte rouge les remplace. Chacun :
//   { kind, x, y, score, worth, ...ses détails }, ceux de chaque sorte
//   ci-dessous. Une note de 0 reste dans la liste : le journal dit pourquoi.
export function objectivesOf(content, view) {
  const reds = redObjectives(content, view);
  const red = new Set(reds.map((objective) => objective.zone));
  const alerts = alertObjectives(content, view).filter((alert) => !red.has(alert.zone));
  const alerted = new Set([...red, ...alerts.map((alert) => alert.zone)]);
  const sieges = TUNING.siege.play ? siegeObjectives(content, view).filter((siege) => siege.fall !== null) : [];
  // Les captures discrètes assez sûres pour partir, ou pour continuer
  // celle où un capteur est déjà engagé.
  const sneaks = TUNING.sneak.play ? sneakObjectives(content, view).filter((sneak) => sneak.safety >= (sneak.engaged ? TUNING.sneak.keep : TUNING.sneak.safety)) : [];
  const all = [...reds, ...alerts, ...captureObjectives(content, view), ...defendObjectives(content, view, alerted), ...destroyObjectives(content, view), ...sieges, ...sneaks];
  // Le poids de la sorte (TUNING.weights, ce que la posture fait varier).
  for (const objective of all) objective.score *= TUNING.weights[objective.kind] ?? 1;
  return all.sort(byScore);
}

// L'ordre des objectifs : la meilleure note d'abord, puis la sorte (l'alerte
// rouge avant tout), puis l'ordre de lecture.
const KINDS = ["red", "alert", "capture", "defend", "destroy", "siege", "sneak"];
export function byScore(a, b) {
  return b.score - a.score || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.y - b.y || a.x - b.x;
}

// La force d'unités autour de (x, y) : leur valeur, divisée par les tours
// qu'il leur faut (au moins 1), pour celles qui y sont en TUNING.horizon
// tours au plus. `turnsOf(unit)` : ces tours ; `weightOf(unit)` : un
// facteur de plus (1 par défaut). -> { force, units: [{ unit, turns }] }.
function forceAround(content, units, turnsOf, weightOf = () => 1) {
  let force = 0;
  const counted = [];
  for (const unit of units) {
    const turns = turnsOf(unit);
    const weight = weightOf(unit);
    if (turns > TUNING.horizon || weight === 0) continue;
    force += (unitValue(content, unit) * weight) / Math.max(1, turns);
    counted.push({ unit, turns });
  }
  return { force, units: counted };
}

// Alerte rouge : chacun de mes QG qu'une unité ennemie connue qui capture
// peut prendre dans TUNING.red.horizon de ses tours au plus. Sa chute, en
// tours ennemis : sur le QG, ce qu'il lui reste de jauge à remplir à son
// intégrité par tour ; ailleurs, ses tours pour y arriver (elle capture le
// tour de son arrivée), plus ceux de toute la jauge, moins un. Une de mes
// unités sur le QG la retarde d'un tour (il faut d'abord la déloger : les
// champs de portée ignorent les unités, ai/reach.js).
//   threats   : les capteurs qui le menacent, [{ unit, fall }], le plus
//               pressé d'abord ;
//   fall      : la chute la plus proche ;
//   attackers : les ennemis connus qui peuvent y venir ou à côté en
//               TUNING.red.horizon tours, { unit, turns } : ceux que ses
//               défenseurs frappent ;
//   score     : TUNING.red.priority × sa valeur : avant tout le reste.
function redObjectives(content, view) {
  const objectives = [];
  const { horizon, priority } = TUNING.red;
  for (const { zone, side } of view.zones) {
    if (side !== "mine" || !content.zones[zone.type].headquarters) continue;
    const threshold = captureThreshold(zone);
    const guarded = view.units.some((unit) => unit.x === zone.x && unit.y === zone.y);
    const threats = [];
    for (const enemy of view.known) {
      if (!content.units[enemy.type].capture || enemy.integrity <= 0) continue;
      const on = enemy.x === zone.x && enemy.y === zone.y;
      const turns = on ? 0 : turnsAt(view.fields.get(enemy.id), zone.x, zone.y);
      if (turns === Infinity) continue;
      const left = on ? threshold - zone.capture : threshold;
      const fall = Math.max(1, turns) + Math.ceil(left / enemy.integrity) - 1 + (guarded && !on ? 1 : 0);
      if (fall <= horizon) threats.push({ unit: enemy, fall });
    }
    if (threats.length === 0) continue;
    threats.sort((a, b) => a.fall - b.fall || a.unit.id - b.unit.id);
    const attackers = [];
    for (const enemy of view.known) {
      const turns = turnsNear(view.fields.get(enemy.id), zone.x, zone.y);
      if (turns <= horizon) attackers.push({ unit: enemy, turns });
    }
    const worth = zoneWorth(content, zone);
    objectives.push({ kind: "red", x: zone.x, y: zone.y, zone, side, worth, threats, fall: threats[0].fall, attackers, score: priority * worth });
  }
  return objectives;
}

// Alerte : chaque zone à moi ou à un allié sur laquelle se tient une unité
// ennemie VUE qui capture (la jauge monte, ou montera à son prochain
// tour). Une haute priorité, réduite par la profondeur : on sauve
// d'abord son pré carré.
//   capturer  : l'unité ennemie qui capture ;
//   progress  : la part de la jauge déjà remplie, de 0 à 1 ;
//   proximity : 1 sur ma base, 1/2 à la profondeur TUNING.alert.depth
//               (ai/perception.js/depthOf : une mesure relative, la même
//               sur une petite carte et sur une grande), et ainsi de
//               suite (1 sans base connue) ;
//   threat    : la force ennemie connue qui peut venir sur la zone ou à
//               côté, le capteur compris ;
//   attackers : ces ennemis, que les unités appelées ont le droit de
//               frapper (ai/turn.js) ;
//   score     : TUNING.alert.priority × valeur × proximité × (1 + jauge) ×
//               (1 + la menace autour rapportée à la valeur, au plus
//               TUNING.alert.threat), et × TUNING.alert.allied pour la zone
//               d'un allié : ses propres zones d'abord.
function alertObjectives(content, view) {
  const objectives = [];
  for (const { zone, side } of view.zones) {
    if (side !== "mine" && side !== "allied") continue;
    const capturer = view.enemies.find((enemy) => enemy.x === zone.x && enemy.y === zone.y && content.units[enemy.type].capture);
    if (capturer === undefined) continue;
    const worth = zoneWorth(content, zone);
    if (worth === 0) continue;
    const progress = Math.min(1, zone.capture / captureThreshold(zone));
    const proximity = 1 / (1 + depthOf(view, zone) / TUNING.alert.depth);
    const threat = forceAround(content, view.known, (enemy) => turnsNear(view.fields.get(enemy.id), zone.x, zone.y));
    const menace = TUNING.alert.threat * Math.min(1, threat.force / worth);
    const attackers = threat.units.map(({ unit, turns }) => ({ unit, turns, capturer: content.units[unit.type].capture }));
    const loyalty = side === "allied" ? TUNING.alert.allied : 1;
    const score = TUNING.alert.priority * worth * proximity * (1 + progress) * (1 + menace) * loyalty;
    objectives.push({ kind: "alert", x: zone.x, y: zone.y, zone, side, worth, capturer, progress, proximity, threat, attackers, score });
  }
  return objectives;
}

// Capturer : chaque zone neutre ou ennemie qui vaut quelque chose.
//   territory : sa place entre les deux bases, 0 sur la mienne, 1 sur celle
//               de l'ennemi (en pas, sa base inconnue : à la mesure de la
//               carte) ; elle coûte jusqu'à TUNING.territory de sa valeur ;
//   foothold  : la TÊTE DE PONT, pour une zone neutre qui recrute :
//               TUNING.foothold fois la valeur des autres zones neutres de
//               son secteur (core/sectors.js), qu'elle ouvre : un joueur
//               prend la base d'une région, puis les villes autour, en y
//               recrutant de quoi la tenir ; 0 sinon ;
//   capturer  : mon unité qui capture la plus proche, { unit, turns }, ou
//               null (aucune n'y arrive : il faudra un transport) ;
//   opposition: la force ennemie qui peut frapper ce capteur sur la zone,
//               pesée par ses menaces ; support : ma force qui peut venir
//               sur elle ou à côté ;
//   score     : (valeur + tête de pont) × territoire, réduite par la
//               route du capteur
//               (TUNING.delay) et selon le rapport des forces
//               (TUNING.opposition) ; 0 sans capteur.
function captureObjectives(content, view) {
  const objectives = [];
  const sides = new Map(view.zones.map(({ zone, side }) => [zone, side]));
  for (const { zone, side } of view.zones) {
    if (side !== "neutral" && side !== "enemy") continue;
    const worth = zoneWorth(content, zone);
    if (worth === 0) continue;
    const territory = depthOf(view, zone);
    const foothold = footholdOf(content, view, zone, sides);
    const base = (worth + foothold) * (1 - TUNING.territory * territory);
    const turnsTo = (unit) => turnsAt(view.fields.get(unit.id), zone.x, zone.y);
    let capturer = null;
    for (const unit of view.units) {
      if (!content.units[unit.type].capture) continue;
      const turns = turnsTo(unit);
      if (turns !== Infinity && (capturer === null || turns < capturer.turns)) capturer = { unit, turns };
    }
    const objective = { kind: "capture", x: zone.x, y: zone.y, zone, side, worth, foothold, territory, capturer, opposition: null, support: null, score: 0 };
    if (capturer !== null) {
      const subject = capturer.unit.type;
      const opposition = forceAround(content, view.known, (enemy) => strikeTurns(content, view.fields.get(enemy.id), zone.x, zone.y, subject, view.factionId), (enemy) => threatFactor(content, enemy.type, subject));
      const support = forceAround(content, view.units.filter((unit) => unit !== capturer.unit), (unit) => turnsNear(view.fields.get(unit.id), zone.x, zone.y));
      objective.opposition = opposition;
      objective.support = support;
      const route = 1 / (1 + TUNING.delay * Math.max(0, capturer.turns - 1));
      objective.score = base * route * (1 - TUNING.opposition * (1 - balance(support.force, opposition.force)));
    }
    objectives.push(objective);
  }
  return objectives;
}

// Assiéger : chaque zone ennemie connue qui vaut quelque chose, et que
// mes unités peuvent frapper d'ici TUNING.horizon tours. La raser (la
// laisser à 0) la rend neutre : son propriétaire perd sa production, son
// recrutement, ses réparations ; d'où sa valeur, celle de la capture
// (zoneWorth), sans réduction de territoire : la perte est la même pour
// l'ennemi, au fond de chez lui ou au front, et l'opposition dit déjà ce
// qu'il en coûte d'y aller.
// Seuls ceux qui tombent sont des objectifs (objectivesOf) ; le journal
// compte les autres.
//   integrity : son intégrité ;
//   guard     : l'unité ennemie connue posée dessus, ou null : elle la
//               protège (c'est elle qu'on vise) et retarde le siège d'un
//               tour, le temps de la déloger ;
//   strikers  : mes unités qui peuvent la frapper, [{ unit, turns, damage }],
//               les plus tôt d'abord : `turns` le tour où elle tire
//               (ai/reach.js/strikeClassTurns), `damage` ses dégâts par tir
//               (siegeDamage) ;
//   repair    : ce que la zone regagne à chaque tour de sa faction ;
//   fall      : le tour où elle tombe à 0, ou null si pas d'ici
//               TUNING.horizon tours (siegeFall) ;
//   headquarters : un QG ne devient jamais neutre : le raser ne sert qu'à
//               le prendre en un tour ;
//   opposition: la force ennemie qui peut frapper sur la zone mon premier
//               frappeur (le plus fort), pesée par ses menaces ; support :
//               mes autres unités, frappeurs compris, qui peuvent venir sur
//               elle ou à côté (comme pour la capture, hors du capteur) ;
//   score     : valeur × la route jusqu'à sa chute (TUNING.delay) × le
//               rapport des forces (TUNING.opposition) ; 0 si elle ne
//               tombe pas, ou pour un QG.
export function siegeObjectives(content, view) {
  const objectives = [];
  const repair = RULES.repairAmount;
  for (const { zone, side } of view.zones) {
    if (side !== "enemy") continue;
    const worth = zoneWorth(content, zone);
    if (worth === 0) continue;
    const zoneClass = content.zones[zone.type].class;
    const strikers = [];
    for (const unit of view.units) {
      const damage = siegeDamage(content, unit, zone);
      if (damage === 0) continue;
      const turns = strikeClassTurns(content, view.fields.get(unit.id), zone.x, zone.y, zoneClass, view.factionId);
      if (turns <= TUNING.horizon) strikers.push({ unit, turns, damage });
    }
    if (strikers.length === 0) continue;
    strikers.sort((a, b) => a.turns - b.turns || b.damage - a.damage);
    const guard = view.known.find((enemy) => enemy.x === zone.x && enemy.y === zone.y) ?? null;
    const fall = siegeFall(zone.integrity, strikers, guard === null ? 0 : 1, repair);
    const headquarters = content.zones[zone.type].headquarters;
    const lead = strikers.reduce((best, striker) => (striker.damage > best.damage ? striker : best)).unit;
    const opposition = forceAround(content, view.known, (enemy) => strikeTurns(content, view.fields.get(enemy.id), zone.x, zone.y, lead.type, view.factionId), (enemy) => threatFactor(content, enemy.type, lead.type));
    const support = forceAround(content, view.units.filter((unit) => unit !== lead), (unit) => turnsNear(view.fields.get(unit.id), zone.x, zone.y));
    let score = 0;
    if (fall !== null && !headquarters) {
      const route = 1 / (1 + TUNING.delay * (fall - 1));
      score = worth * route * (1 - TUNING.opposition * (1 - balance(support.force, opposition.force)));
    }
    objectives.push({ kind: "siege", x: zone.x, y: zone.y, zone, worth, integrity: zone.integrity, guard, strikers, repair, fall, headquarters, opposition, support, score });
  }
  return objectives.sort(byScore);
}

// Les dégâts estimés d'un tir de `unit` sur `zone` : les dégâts de base de
// sa meilleure arme contre la classe de la zone (munitions comptées), à
// son intégrité, moins les fortifications de la zone contre sa classe
// (core/combat.js/damageOf, sans les bonus d'attaque : une estimation).
// 0 si elle ne peut pas la blesser.
export function siegeDamage(content, unit, zone) {
  const zoneClass = content.zones[zone.type].class;
  const weapons = content.units[unit.type].weapons;
  const base = Math.max(0, ...WEAPON_SLOTS.map((slot) => weapons[slot]).filter((weapon) => weapon && unit.ammo >= weapon.ammoCost).map((weapon) => weapon.damage[zoneClass] ?? 0));
  const defense = Math.min(100, Math.max(0, bonusTotal(zoneBonuses(content, zone), "defense", content.units[unit.type].class)));
  return Math.round((base * unit.integrity * (100 - defense)) / (100 * 100));
}

// Le tour où une zone d'intégrité `integrity` tombe à 0 sous `strikers`
// ([{ turns, damage }]) : chacun tire une fois par tour dès son tour
// `turns`, et pas avant le tour `delay` + 1 (une unité ennemie à déloger) ;
// la zone regagne `repair` entre deux tours, au plus 100. -> son tour, ou
// null si elle tient d'ici TUNING.horizon tours.
export function siegeFall(integrity, strikers, delay, repair) {
  let left = integrity;
  for (let turn = 1; turn <= TUNING.horizon; turn += 1) {
    if (turn > delay) left -= strikers.filter((striker) => striker.turns <= turn).reduce((sum, striker) => sum + striker.damage, 0);
    if (left <= 0) return turn;
    left = Math.min(100, left + repair);
  }
  return null;
}

// LA CAPTURE DISCRÈTE : chaque zone neutre ou ennemie qui vaut quelque
// chose, que mon unité qui capture la plus proche atteint d'ici
// TUNING.sneak.reach tours, prise en marge : ce qui compte n'est pas la
// force autour de la zone, mais ce qui peut INTERCEPTER le capteur, en
// route et pendant qu'il capture. « Sur un malentendu, ça passe » : une
// infanterie à laquelle on ne prête pas attention prend une zone.
// Au journal seulement, pour l'instant (doc/ai.md/"Les objectifs").
//   runner    : le capteur, { unit, turns } : celui qui y est déjà engagé
//               (sa capture discrète au tour précédent, ai/memory.js), ou
//               le plus proche ;
//   engaged   : le capteur y était engagé ;
//   capture   : ses tours sur la zone pour la prendre, à son intégrité
//               (la jauge déjà remplie comptée s'il y est) ;
//   stops     : là où il finit chacun de ses tours en route, d'après un
//               de ses chemins les moins chers (ai/reach.js/pathTo), la
//               zone comprise : [{ x, y, turns, risk, enemies }] ;
//               `enemies` les ennemis connus qui peuvent l'y frapper d'ici
//               son arrivée (sur la zone : d'ici la fin de sa capture) ;
//               `risk` leur somme, chacun à sa valeur pesée par ses
//               menaces, divisée par ses tours pour le frapper, à la
//               puissance TUNING.sneak.falloff (un ennemi lointain a mieux
//               à faire que de courir après lui) ;
//   risk      : le pire de ces arrêts ;
//   safety    : sa sûreté, la valeur du capteur rapportée à elle plus ce
//               risque : 1 sans rien qui l'intercepte ;
//   territory, foothold : comme pour la capture ;
//   score     : (valeur + tête de pont) × territoire, réduite par la route
//               (TUNING.delay) et par la sûreté.
export function sneakObjectives(content, view) {
  const objectives = [];
  const sides = new Map(view.zones.map(({ zone, side }) => [zone, side]));
  for (const { zone, side } of view.zones) {
    if (side !== "neutral" && side !== "enemy") continue;
    // Pas un QG : l'alerte rouge de l'ennemi tombe sur le capteur dès
    // qu'il est vu (aucune de ces expéditions n'a réussi).
    if (content.zones[zone.type].headquarters) continue;
    // Une zone neutre de mon côté, la capture ordinaire la prend.
    if (side === "neutral" && depthOf(view, zone) < TUNING.sneak.margin) continue;
    const worth = zoneWorth(content, zone);
    if (worth === 0) continue;
    let runner = null;
    let engaged = false;
    const key = `sneak:${zone.x},${zone.y}`;
    for (const unit of view.units) {
      if (!content.units[unit.type].capture) continue;
      const turns = turnsAt(view.fields.get(unit.id), zone.x, zone.y);
      if (turns > TUNING.sneak.reach) continue;
      const mine = view.memory.assignments[unit.id] === key;
      if (engaged && !mine) continue;
      if (mine || runner === null || turns < runner.turns) runner = { unit, turns };
      engaged = engaged || mine;
    }
    if (runner === null) continue;
    objectives.push({ kind: "sneak", engaged, ...quietCapture(content, view, zone, side, runner, sides) });
  }
  return objectives.sort(byScore);
}

// La prise d'une OCCASION par un capteur opportuniste (ai/assign.js : il
// suit une formation qui avance, et s'en détache) : la zone `zone`, de côté
// `side`, par `unit` à `turns` tours, notée comme une capture discrète
// (quietCapture), à ceci près que ce qui l'intercepterait doit d'abord
// passer mes unités autour : `cover`, la valeur de mes autres unités à 1
// tour au plus de la zone (sur elle ou à côté), se retranche du risque.
// -> { kind: "seize", cover, ... }.
export function seizeOf(content, view, zone, side, unit, turns) {
  const sides = new Map(view.zones.map((entry) => [entry.zone, entry.side]));
  const cover = view.units
    .filter((other) => other !== unit && turnsNear(view.fields.get(other.id), zone.x, zone.y) <= 1)
    .reduce((sum, other) => sum + unitValue(content, other), 0);
  return { kind: "seize", cover, ...quietCapture(content, view, zone, side, { unit, turns }, sides, cover) };
}

// Une capture sans escorte de `zone` (de côté `side`) par `runner`, {
// unit, turns } : ses arrêts, son risque, sa sûreté et sa note
// (sneakObjectives dit chacun). `sides` : le côté de chaque zone ; `cover`
// ce qui se retranche du risque pour la sûreté (seizeOf), 0 sinon.
function quietCapture(content, view, zone, side, runner, sides, cover = 0) {
  const { unit } = runner;
  const worth = zoneWorth(content, zone);
  const capture = Math.max(1, Math.ceil((captureThreshold(zone) - (runner.turns === 0 ? zone.capture : 0)) / unit.integrity));
  // Ses arrêts : la dernière case de chaque tour de route, puis la zone,
  // où il reste le temps de la prendre.
  const path = pathTo(view.fields.get(unit.id), zone.x, zone.y);
  const stops = path.filter((cell, i) => i === path.length - 1 || path[i + 1].turns !== cell.turns);
  if (stops.length === 0) stops.push({ x: zone.x, y: zone.y, turns: 0 });
  const last = stops.length - 1;
  for (const [i, stop] of stops.entries()) {
    const until = i === last ? stop.turns + capture - 1 : stop.turns;
    const reaching = view.known
      .map((enemy) => ({ enemy, turns: strikeTurns(content, view.fields.get(enemy.id), stop.x, stop.y, unit.type, view.factionId) }))
      .filter(({ turns }) => turns <= Math.max(1, until));
    stop.enemies = reaching.map(({ enemy }) => enemy);
    stop.risk = reaching.reduce((sum, { enemy, turns }) => sum + (unitValue(content, enemy) * threatFactor(content, enemy.type, unit.type)) / Math.max(1, turns) ** TUNING.sneak.falloff, 0);
  }
  const risk = Math.max(...stops.map((stop) => stop.risk));
  const value = unitValue(content, unit);
  const exposed = Math.max(0, risk - cover);
  const safety = value + exposed === 0 ? 1 : value / (value + exposed);
  const territory = depthOf(view, zone);
  const foothold = footholdOf(content, view, zone, sides);
  const route = 1 / (1 + TUNING.delay * Math.max(0, runner.turns - 1));
  const score = (worth + foothold) * (1 - TUNING.territory * territory) * route * safety;
  return { x: zone.x, y: zone.y, zone, side, worth, foothold, territory, runner, capture, stops, risk, safety, score };
}

// La tête de pont d'une zone (captureObjectives) : pour une zone neutre qui
// recrute, TUNING.foothold fois la valeur des autres zones neutres de son
// secteur ; 0 sinon. `sides` : le côté de chaque zone, d'après la
// perception.
function footholdOf(content, view, zone, sides) {
  if (TUNING.foothold === 0 || sides.get(zone) !== "neutral" || content.zones[zone.type].recruits.length === 0) return 0;
  const sector = view.sectors.at(zone.x, zone.y);
  if (sector === null) return 0;
  const around = sector.zones.filter((other) => other !== zone && sides.get(other) === "neutral").reduce((sum, other) => sum + zoneWorth(content, other), 0);
  return TUNING.foothold * around;
}

// Défendre : chaque zone à moi qu'une unité ennemie peut atteindre, elle
// ou une case voisine, ou qui mérite une GARNISON (TUNING.garrison), hors
// des zones en alerte (`alerted`). Une seule garde par zone : la garnison
// d'une zone menacée en devient la tête sans bouger (même objectif, même
// clé).
//   pressure  : la somme, sur ces ennemis, de leur poids (TUNING.pressure :
//               une unité qui capture pèse plus) divisé par le carré de
//               leurs tours ;
//   importance: celle de son type (TUNING.garrison.importance) ;
//   depth     : sa profondeur (ai/perception.js/depthOf) ;
//   garrison  : la note de sa garnison, TUNING.garrison.value × importance
//               × (1 - TUNING.garrison.depth × profondeur), au moins 0 ;
//   score     : la valeur de la zone à proportion de la pression (au plus
//               la valeur entière), ou la note de sa garnison si elle est
//               plus haute. Sans ennemi autour, une garnison seule : elle
//               compte dans la part de l'armée permise (ai/assign.js).
function defendObjectives(content, view, alerted) {
  const objectives = [];
  const { garrison: tuning } = TUNING;
  for (const { zone, side } of view.zones) {
    if (side !== "mine" || alerted.has(zone)) continue;
    const worth = zoneWorth(content, zone);
    let pressure = 0;
    const attackers = [];
    for (const enemy of view.known) {
      const turns = turnsNear(view.fields.get(enemy.id), zone.x, zone.y);
      if (turns > TUNING.horizon) continue;
      const capturer = content.units[enemy.type].capture;
      pressure += (capturer ? TUNING.pressure.capturer : TUNING.pressure.other) / Math.max(1, turns) ** 2;
      attackers.push({ unit: enemy, turns, capturer });
    }
    const importance = tuning.importance[zone.type] ?? 0;
    const depth = depthOf(view, zone);
    const garrison = Math.max(0, tuning.value * importance * (1 - tuning.depth * depth));
    if (attackers.length === 0 && garrison === 0) continue;
    const score = Math.max(worth * Math.min(1, pressure), garrison);
    objectives.push({ kind: "defend", x: zone.x, y: zone.y, zone, worth, pressure, attackers, importance, depth, garrison, score });
  }
  return objectives;
}

// Détruire : chaque unité ennemie VUE que mes unités peuvent frapper (un
// fantôme de la mémoire ne se vise pas ; il compte dans la couverture).
//   strike : ma force qui peut la frapper, pesée par ce qu'elle craint de
//            chacune (ses menaces) ;
//   cover  : la force ennemie qui peut venir à son aide ;
//   score  : sa valeur, à proportion de ma frappe rapportée à ce qu'il
//            faut pour l'abattre (TUNING.killStrike fois sa valeur ; au
//            plus sa valeur entière), puis du rapport des forces : une
//            unité isolée, à portée de ce qu'elle craint, est une proie.
function destroyObjectives(content, view) {
  const objectives = [];
  for (const enemy of view.enemies) {
    const strike = forceAround(
      content,
      view.units.filter((unit) => canDamage(content, unit.type, enemy.type)),
      (unit) => strikeTurns(content, view.fields.get(unit.id), enemy.x, enemy.y, enemy.type, view.factionId),
      (unit) => threatFactor(content, unit.type, enemy.type)
    );
    if (strike.units.length === 0) continue;
    const cover = forceAround(content, view.known.filter((other) => other !== enemy), (other) => turnsAt(view.fields.get(other.id), enemy.x, enemy.y));
    const worth = unitValue(content, enemy);
    const score = worth === 0 ? 0 : worth * Math.min(1, strike.force / (TUNING.killStrike * worth)) * balance(strike.force, cover.force);
    objectives.push({ kind: "destroy", x: enemy.x, y: enemy.y, unit: enemy, worth, strike, cover, score });
  }
  return objectives;
}
