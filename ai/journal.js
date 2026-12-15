// LE JOURNAL DE L'IA — ce qu'elle voit, ce qu'elle craint et ce qu'elle
// vise, en texte, pour la regarder réfléchir (doc/ai.md/"Le journal").
// Un instrument de développement, pas un texte du jeu : en français
// seulement, écrit ici, hors de data/i18n. Les NOMS (unités, zones, cases,
// factions) lui sont fournis par qui l'affiche (`names`) : le jeu les dit
// comme ailleurs, l'outil de terminal (tools/ai-journal.js) les tire des
// mêmes textes ; l'IA ne connaît ni la vue ni les langues.

import { TUNING, withFactors } from "./tuning.js";
import { postureOf, effectsOf, sectorPostures, sectorObjectives } from "./posture.js";
import { perceive } from "./perception.js";
import { dangersOf, forceSummary } from "./forces.js";
import { planOf, isGarrison } from "./assign.js";
import { readMemory, objectiveKey } from "./memory.js";
import { siegeObjectives, sneakObjectives } from "./objectives.js";
import { frontsOf, frontsView, axisOf, pushOf } from "./fronts.js";
import { unitValue } from "./forces.js";
import { AXES, temperOf, temperFactors } from "./temper.js";

// Les noms par défaut : les identifiants, pour un appelant qui n'en a pas.
const RAW_NAMES = {
  faction: (id) => id,
  unit: (unit) => `${unit.type} ${unit.faction} ${unit.number}`,
  type: (type) => type,
  zone: (zone) => `${zone.type} ${zone.faction ?? "neutre"}`,
  cell: (x, y) => `${x},${y}`,
};

// Les familles de locomotion, au féminin des « forces » (le journal est en
// français seulement).
const FAMILIES = { land: "terrestre", air: "aérienne", sea: "navale" };

// Ce que pense `factionId` de `state` : sa perception (avec sa mémoire, lue
// dans son carnet), ses craintes, ses objectifs, ses formations et ses
// affectations (ai/assign.js/planOf), sa posture et celle de chaque secteur
// (ai/posture.js), le tout sous son tempérament (ai/temper.js).
// -> { view, temper, posture, sectors, dangers, objectives, sieges,
//    formations, assignments } ; `sieges` : toutes les zones ennemies que
//    ses unités peuvent frapper (ai/objectives.js/siegeObjectives), celles
//    qui ne tombent pas comprises, que le journal compte ; `sneaks` : les
//    captures discrètes (ai/objectives.js/sneakObjectives), pour le journal
//    seulement, encore hors des objectifs ; `fronts` : chacun de ses
//    secteurs engagés, tenu ou non, et son surplus (ai/fronts.js/
//    frontsView), d'après sa mémoire et son journal du moment (les tours des
//    autres depuis le sien), pour le journal seulement ; `axis` : le
//    zone ennemie où pousser, et les autres candidates (ai/fronts.js/
//    axisOf), de même.
export function thinkOf(state, content, factionId, rules) {
  // Le tempérament pèse sur tout, les seuils des postures compris ; le tour
  // joué le repose pour ses gestes (ai/turn.js).
  const temper = temperOf(state, factionId);
  return withFactors(temperFactors(temper), () => ({ temper, ...thinkUnder(state, content, factionId, rules) }));
}

function thinkUnder(state, content, factionId, rules) {
  const view = perceive(state, content, factionId, rules, readMemory(state, content, factionId));
  // La posture pèse sur tout ce qui suit (ai/posture.js) ; le tour joué la
  // repose pour ses gestes (ai/turn.js).
  const posture = postureOf(content, view);
  // Celle de chaque secteur, sous laquelle chaque objectif est noté, sa
  // formation constituée et ses unités déplacées (doc/ai.md/"Les secteurs").
  const sectors = sectorPostures(content, view, posture);
  return withFactors(effectsOf(posture), () => {
    const objectives = sectorObjectives(content, view, posture, sectors);
    const { formations, assignments: planned } = planOf(content, view, objectives);
    const fronts = frontsView(content, view, sectors, objectives, planned, frontsOf(content, view.memory.fronts, state.journals?.[factionId] ?? [], factionId, view.sectors.at, view.turn));
    // L'axe, puis la poussée qui le joue (TUNING.axis.play) : le surplus
    // des secteurs tenus y cède ses affectations.
    const axis = axisOf(content, view, fronts, planned);
    const assignments = pushOf(content, view, axis.axis, planned);
    return {
      view,
      posture,
      sectors,
      dangers: dangersOf(content, view),
      objectives,
      sieges: siegeObjectives(content, view),
      sneaks: sneakObjectives(content, view),
      fronts,
      axis,
      formations,
      assignments,
    };
  });
}

const number = (value) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
const decimal = (value) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
const percent = (value) => `${Math.round(value * 100)} %`;
// Les tours d'une unité, à elle comme à l'ennemi : « à 1 tour », c'est à son
// prochain tour de jeu (ce tour-ci pour les miennes).
const turnsText = (turns) => (turns === 0 ? "sur place" : turns === 1 ? "à 1 tour" : `à ${turns} tours`);
const LEVELS = { critical: "critique", serious: "sérieuse", normal: "ordinaire" };
const ROLES = { red: "alerte rouge", alert: "alerte", capture: "capture", defend: "garde", destroy: "destruction", siege: "siège", sneak: "capture discrète", escort: "escorte", support: "soutien" };
const KINDS = { red: "Alerte rouge", alert: "Alerte", capture: "Capture", defend: "Garde", destroy: "Destruction", siege: "Siège" };
const WHY = { siege: "pour le siège", raze: "pour la raser", open: "pour en achever la capture" };

// Le journal de ce que pense une faction (thinkOf), en lignes de texte.
// `names` : { faction, unit, type, zone, cell }, des fonctions
// qui rendent un nom ; celles qui manquent disent l'identifiant.
export function journalLines(content, thought, names = {}) {
  const name = { ...RAW_NAMES, ...names };
  const { view, dangers, objectives, formations = [], assignments } = thought;
  const at = (thing) => `${name.cell(thing.x, thing.y)}`;
  const unitAt = (unit) => `${name.unit(unit)} en ${at(unit)}`;
  const lines = [`Tour ${view.turn}, ${name.faction(view.factionId)} : journal de l'IA.`];

  const homeText = (home, known) => {
    if (home.zones.length > 0) return home.zones.map((zone) => `${name.zone(zone)} en ${at(zone)}`).join(" ; ");
    if (home.center === null) return known;
    return `aucune zone, ses unités autour de ${at(home.center)}`;
  };
  lines.push(`Ma base : ${homeText(view.home, "aucune, et plus aucune unité")}.`);
  lines.push(`Base ennemie : ${homeText(view.enemyHome, "inconnue")}.`);

  const summary = (units) => {
    const { count, value, byFamily } = forceSummary(content, units);
    if (count === 0) return "aucune";
    const families = Object.entries(byFamily).map(([family, worth]) => `${FAMILIES[family] ?? family} ${number(worth)}`);
    return `${count} ${count > 1 ? "unités" : "unité"}, valeur ${number(value)} (${families.join(", ")})`;
  };
  lines.push(`Mes forces : ${summary(view.units)}.`);
  if (view.allies.length > 0) lines.push(`Alliés vus : ${summary(view.allies)}.`);
  lines.push(`Ennemis vus : ${summary(view.enemies)}.`);
  if (view.remembered.length > 0) {
    const ghosts = view.remembered.map((ghost) => `${unitAt(ghost)}, vu au tour ${ghost.seen}`);
    lines.push(`Ennemis en mémoire, plus en vue : ${ghosts.join(" ; ")}.`);
  }
  if (thought.temper !== undefined) lines.push(temperText(thought.temper));
  if (thought.posture !== undefined) lines.push(postureText(thought.posture, view.turn));
  if (thought.sectors !== undefined && thought.sectors.length > 1) {
    lines.push("Secteurs :");
    for (const entry of thought.sectors) lines.push(sectorText(entry, view.turn, name));
  }
  // Les fronts où j'ai une zone : les autres ne se tiennent pas.
  const fronts = (thought.fronts ?? []).filter((front) => front.why !== "empty");
  if (fronts.length > 0) {
    lines.push(TUNING.axis.play ? "Fronts :" : "Fronts, sans effet encore :");
    for (const front of fronts) lines.push(frontText(front, name, content));
  }
  // L'axe, quand j'ai un surplus ou une poussée en cours.
  if (thought.axis !== undefined && (thought.axis.axis !== null || fronts.some((front) => front.surplus.length > 0))) lines.push(...axisLines(thought.axis, name, view.turn));

  if (dangers.length === 0) lines.push(`Craintes : aucune de mes unités n'est à portée ennemie d'ici ${TUNING.horizon} tours.`);
  else {
    lines.push(`Craintes, de la pire à la moindre :`);
    for (const { unit, danger, threats } of dangers) {
      const list = threats.map((threat) => `${name.unit(threat.unit)} (${LEVELS[threat.level]}, ${turnsText(threat.turns)})`);
      lines.push(`- ${unitAt(unit)}, danger ${number(danger)} : ${list.join(", ")}.`);
    }
  }

  if (objectives.length === 0) lines.push("Objectifs : aucun.");
  else {
    lines.push("Objectifs, du mieux noté au moins bien noté :");
    // La posture du secteur, quand elle n'est pas celle d'ensemble.
    const stance = (objective) =>
      objective.stance === undefined || objective.stance === thought.posture?.name ? "" : ` Secteur en posture ${POSTURE_NAMES[objective.stance]}.`;
    objectives.forEach((objective, i) => lines.push(`${i + 1}. ${objectiveText(objective, name, at, unitAt)}${stance(objective)}`));
  }

  // Les sièges qui ne tombent pas d'ici l'horizon, les plus nombreux, ne
  // sont pas des objectifs : une ligne les compte (leurs frappeurs ne
  // suffisent pas contre la réparation).
  const holding = (thought.sieges ?? []).filter((siege) => siege.fall === null).length;
  // Les captures discrètes, quand elles ne sont pas jouées
  // (TUNING.sneak.play) : à part, les mieux notées seulement.
  const sneaks = TUNING.sneak.play ? [] : (thought.sneaks ?? []).slice(0, SNEAKS_SHOWN);
  if (sneaks.length > 0) {
    lines.push(`Captures discrètes en vue, sans effet encore, les ${sneaks.length} mieux notées :`);
    for (const sneak of sneaks) lines.push(`- ${sneakText(sneak, name, at)}`);
  }
  if (holding > 0) lines.push(`Sièges impossibles d'ici ${TUNING.horizon} tours : ${holding} ${holding > 1 ? "zones ennemies" : "zone ennemie"} à ma portée.`);

  if (formations.length > 0) {
    lines.push("Formations, de la mieux notée à la moindre :");
    for (const formation of formations) {
      const members = formation.members.map(({ unit, role }) => `${name.unit(unit)}${role === "lead" ? " (tête)" : ""}`);
      const state = formation.calling ? `appelle un renfort depuis le tour ${formation.since}` : formation.state === "gather" ? `ralliement depuis le tour ${formation.since}` : formation.vanguard ? (formation.vanguard.jump ? "l'escorte tient, la tête saute sur la zone" : "l'escorte devant, la tête derrière") : formation.state === "march" ? "en marche" : "sans attendre";
      const strength = formation.wanted === 0 ? `force ${number(formation.force)}, rien ne s'y oppose` : `force ${number(formation.force)} sur ${number(formation.wanted)} voulus${formation.force >= formation.wanted ? "" : ", incomplète"}`;
      const covers = formation.covers === undefined ? "" : ` ; couvre aussi ${formation.covers.map(({ zone }) => `${name.zone(zone)} en ${at(zone)}`).join(", ")}`;
      const lack = [...new Set((formation.lack?.foes ?? []).map((foe) => foe.type))];
      const missing = formation.members.length > 1 && lack.length > 0 ? ` ; rien pour répondre à : ${lack.map(name.type).join(", ")}` : "";
      lines.push(`- ${isGarrison(formation.objective) ? "Garnison" : KINDS[formation.kind]}, objectif ${objectives.indexOf(formation.objective) + 1} (${targetText(formation.objective, name, at)}), ${state} : ${members.join(", ")} ; ${strength}${missing}${covers}.`);
    }
  }

  if (assignments.length > 0) {
    lines.push("Affectations, dans l'ordre où elles jouent :");
    for (const { unit, role, objective, turns, goals, patrol, target, follows } of assignments) {
      if (role === "idle") lines.push(`- ${unitAt(unit)} : aucun objectif à sa portée.`);
      else if (role === "gather" || role === "push" || role === "assault") {
        const what = role === "gather" ? `rassemble pour l'axe, ${name.zone(objective.zone)} en ${at(objective)}, se poste en ${at(goals[0])}` : role === "assault" ? `assaut sur l'axe, prend ${name.zone(objective.zone)} en ${at(objective)}` : `pousse sur l'axe, ${name.zone(objective.zone)} en ${at(objective)}`;
        const kept = view.memory.assignments[unit.id] === objectiveKey(objective) ? ", maintenu" : "";
        lines.push(`- ${unitAt(unit)} : ${what}, ${turnsText(turns)}${kept}.`);
      } else if (role === "resupply") lines.push(`- ${unitAt(unit)} : à sec, va se réapprovisionner en ${goals.map(at).join(", ")}, ${turnsText(turns)}.`);
      else if (role === "seize") {
        const kept = view.memory.assignments[unit.id] === objectiveKey(objective) ? ", maintenu" : "";
        lines.push(`- ${unitAt(unit)} : saisit l'occasion, ${name.zone(objective.zone)} en ${at(objective)}, ${turnsText(turns)}, sûreté ${percent(objective.safety)}${kept}.`);
      } else if (role === "follow") {
        const formation = formations.find((other) => other.key === follows);
        const near = turns === 0 ? "à côté de sa tête" : `${turnsText(turns)} de sa tête`;
        lines.push(`- ${unitAt(unit)} : suit la formation de ${KINDS[formation.kind].toLowerCase()} vers ${targetText(formation.objective, name, at)}, à l'affût d'une zone à prendre, ${near}.`);
      } else if (role === "supply") lines.push(`- ${unitAt(unit)} : soutien de ${unitAt(view.units.find((other) => other.id === target) ?? view.allies.find((other) => other.id === target))}, ${turnsText(turns)}.`);
      else {
        const kept = view.memory.assignments[unit.id] === objectiveKey(objective) ? ", maintenu" : "";
        const post = patrol ? ` en patrouille, poste en ${at(goals[0])}` : "";
        lines.push(`- ${unitAt(unit)} : ${ROLES[role]}${post}, objectif ${objectives.indexOf(objective) + 1} (${targetText(objective, name, at)}), ${turnsText(turns)}${kept}.`);
      }
    }
  }
  return lines;
}

// Les gestes d'un tour de l'IA (ai/turn.js/playFactionTurn), en lignes de
// texte : rien s'il n'y en a pas.
export function actionLines(actions, names = {}) {
  const name = { ...RAW_NAMES, ...names };
  if (actions.length === 0) return ["Gestes : aucun."];
  const lines = ["Gestes :"];
  const needsText = (needs) => needs.map(({ type, need }) => `${name.type(type)} ${decimal(need)}`).join(", ");
  const OF_KIND = { alert: "d'alerte", capture: "de capture", defend: "de garde", destroy: "de destruction" };
  const fillsText = (fills, holds, besieges = null) =>
    besieges
      ? `, pour le siège de ${name.zone(besieges.zone)} en ${name.cell(besieges.x, besieges.y)}`
      : holds
        ? `, pour la garnison en ${name.cell(holds.x, holds.y)}`
        : fills
          ? `, pour la formation ${OF_KIND[fills.kind]} en ${name.cell(fills.x, fills.y)}`
          : "";
  for (const action of actions) {
    const where = action.zone ? `${name.zone(action.zone)} en ${name.cell(action.zone.x, action.zone.y)}` : "";
    if (action.kind === "recruit" && action.floor) {
      lines.push(`- ${where} recrute ${name.type(action.type)} pour ${number(action.cost)}, ${action.shield ? "au plus vite, en bouclier : la zone est menacée" : "le minimum, faute d'autre recrue ici ce tour-ci"}.`);
      continue;
    }
    if (action.kind === "recruit") {
      lines.push(`- ${where} recrute ${name.type(action.type)} pour ${number(action.cost)}${fillsText(action.fills, action.holds, action.besieges)} (besoins : ${needsText(action.needs)}).`);
      continue;
    }
    if (action.kind === "save") {
      lines.push(`- ${where} épargne pour ${name.type(action.type)} : ${number(action.cost)}${fillsText(action.fills, action.holds, action.besieges)}, fonds ${number(action.funds)}, revenu ${number(action.income)} (besoins : ${needsText(action.needs)}).`);
      continue;
    }
    if (action.kind === "refused" && action.gesture === "recruit") {
      lines.push(`- ${where} : recrutement de ${name.type(action.type)} refusé (${action.status}).`);
      continue;
    }
    if (action.kind === "spotted") {
      lines.push(`- Éclairé avant de frapper : ${action.revealed.map((unit) => `${name.unit(unit)} en ${name.cell(unit.x, unit.y)}`).join(", ")}.`);
      continue;
    }
    if (action.kind === "hold") {
      const target = name.unit(action.objective.unit);
      const members = action.waiting > 1 ? `${action.waiting} membres encore loin` : "un membre encore loin";
      lines.push(`- La formation qui doit détruire ${target} attend au bord de sa portée, pour y entrer ensemble : ${members}.`);
      continue;
    }
    const who = name.unit(action.unit);
    if (action.kind === "snatch") {
      lines.push(`- ${who} change d'avis : ${name.zone(action.zone)} en ${name.cell(action.zone.x, action.zone.y)} s'offre maintenant, sûreté ${percent(action.safety)}.`);
      continue;
    }
    if (action.kind === "move") {
      const stop = action.stop === "arrived" ? "" : ` (${STOPS[action.stop] ?? action.stop})`;
      const why = REASONS[action.reason] ?? "";
      lines.push(`- ${who} : de ${name.cell(action.unit.x, action.unit.y)} à ${name.cell(action.to.x, action.to.y)}${why}${stop}.`);
    } else if (action.kind === "attack") {
      const { attack, riposte } = action;
      const result = attack.after === 0 ? "détruite" : `${attack.after} restants`;
      const back = riposte === null ? "pas de riposte" : `riposte ${riposte.damage}${riposte.after === 0 ? ", détruit" : `, ${riposte.after} restants`}`;
      const together = action.focus ? ", pour l'achever à plusieurs" : "";
      lines.push(`- ${who} attaque ${name.unit(action.target)} depuis ${name.cell(action.unit.x, action.unit.y)}${together} : ${attack.damage} de dégâts (${result}) ; ${back}.`);
    } else if (action.kind === "zoneAttack") {
      const { attack } = action;
      const result = attack.neutralized ? "rasée, neutre" : attack.after === 0 ? "à 0, toujours à son propriétaire" : `${attack.after} restants`;
      lines.push(`- ${who} attaque ${name.zone(action.zone)} en ${name.cell(action.zone.x, action.zone.y)} depuis ${name.cell(action.unit.x, action.unit.y)}, ${WHY[action.why]} : ${attack.damage} de dégâts (${result}).`);
    } else if (action.kind === "capture") {
      const zone = `${name.zone(action.zone)} en ${name.cell(action.zone.x, action.zone.y)}`;
      lines.push(action.complete ? `- ${who} prend ${zone}.` : `- ${who} capture ${zone} : ${action.progress} sur ${action.threshold}.`);
    } else lines.push(`- ${who} : geste ${action.gesture} refusé (${action.status}).`);
  }
  return lines;
}

const REASONS = { repair: ", pour s'y faire réparer", resupply: ", pour s'y réapprovisionner", shelter: ", à l'abri", clear: ", pour libérer la zone qui recrute" };
const STOPS = { interrupted: "interrompu", ambushed: "embuscade", blocked: "bloqué" };

// La cible d'un objectif, en quelques mots.
function targetText(objective, name, at) {
  return objective.kind === "destroy" ? `${name.unit(objective.unit)} en ${at(objective)}` : `${name.zone(objective.zone)} en ${at(objective)}`;
}

// La ligne de la posture : son nom, depuis quand, et les signaux qui l'ont
// choisie (ai/posture.js).
const POSTURE_NAMES = { balanced: "équilibrée", expansion: "expansion", aggressive: "agressive", defensive: "défensive", cornered: "défensive, acculée" };
function postureText({ name, since, signals, forced }, turn) {
  const age = forced ? "forcée" : since === turn ? "depuis ce tour" : `depuis le tour ${since}`;
  const ratio = signals.ratio === Infinity ? "aucune force à moi" : `force ennemie connue ${decimal(signals.ratio)} fois la mienne`;
  return `Posture : ${POSTURE_NAMES[name]}, ${age}. Ma part : forces ${percent(signals.forces)}, zones ${percent(signals.zones)}, ensemble ${percent(signals.standing)} ; zones neutres à portée ${percent(signals.neutral)} ; ${ratio}.`;
}

// La ligne du tempérament (ai/temper.js) : ses pôles, ou neutre.
const POLE_NAMES = {
  cautious: "prudent",
  bold: "téméraire",
  conqueror: "conquérant",
  hunter: "chasseur",
  warden: "gardien",
  adventurer: "aventurier",
  methodical: "méthodique",
  impetuous: "impétueux",
};
const PROFILE_NAMES = { balanced: "équilibré", conqueror: "conquérant", predator: "prédateur", strategist: "stratège", bastion: "bastion" };
function temperText(temper) {
  const poles = AXES.map((axis) => temper[axis]).filter((pole) => pole !== null);
  return `Tempérament : ${PROFILE_NAMES[temper.profile] ?? temper.profile} (${poles.length === 0 ? "neutre" : poles.map((pole) => POLE_NAMES[pole] ?? pole).join(", ")}).`;
}

// La ligne d'un secteur : sa première ancre, sa posture et ses signaux
// (ai/posture.js/sectorPostures).
function sectorText({ sector, name: posture, since, signals, forced, inherited }, turn, name) {
  const anchor = sector.anchors[0];
  const head = `- Secteur en ${name.cell(anchor.x, anchor.y)} (${name.zone(anchor)}, ${sector.zones.length} ${sector.zones.length > 1 ? "zones" : "zone"})`;
  if (inherited) return `${head} : je n'y joue rien, posture d'ensemble.`;
  const age = forced ? "forcée" : since === turn ? "depuis ce tour" : `depuis le tour ${since}`;
  const forces = signals.theirs === 0 ? `aucun ennemi connu n'y vient (ma force ${number(signals.mine)})` : `ma part des forces ${percent(signals.forces)} (${number(signals.mine)} contre ${number(signals.theirs)})`;
  return `${head} : ${POSTURE_NAMES[posture]}, ${age}. ${forces[0].toUpperCase()}${forces.slice(1)} ; zones neutres à portée ${percent(signals.neutral)}.`;
}

// Une ligne de front (ai/fronts.js/frontsView) : tenu ou non, et pourquoi ;
// son calme et ses échanges ; dans un secteur tenu, son surplus.
const WHY_NOT = { fighting: "on s'y bat", losing: "j'y perds plus que je n'inflige" };
function frontText(front, name, content) {
  const anchor = front.sector.anchors[0];
  const head = `- Front en ${name.cell(anchor.x, anchor.y)} (${name.zone(anchor)})`;
  const calm = front.calm === Infinity ? "jamais frappé" : front.calm === 0 ? "frappé ce tour-ci" : `calme depuis ${front.calm} ${front.calm > 1 ? "tours" : "tour"}`;
  const exchange =
    front.exchange === null ? "aucun échange" : front.exchange === Infinity ? `échange sans perte (${number(front.dealt)} infligés)` : `échange ${decimal(front.exchange)} (${number(front.dealt)} infligés, ${number(front.taken)} perdus)`;
  const signs = `${calm}, ${exchange}, ma part des forces ${percent(front.cover)}`;
  if (!front.held) {
    const why = front.why === "threat" ? `${front.threats} ${front.threats > 1 ? "zones menacées" : "zone menacée"}` : WHY_NOT[front.why];
    return `${head} : pas tenu, ${why} ; ${signs}.`;
  }
  const value = front.surplus.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const surplus = front.surplus.length === 0 ? "aucun surplus" : `surplus ${front.surplus.map((unit) => name.unit(unit)).join(", ")} (valeur ${number(value)})`;
  return `${head} : tenu ; ${signs} ; ${surplus}.`;
}

// Les lignes de l'axe (ai/fronts.js/axisOf) : la zone où pousser, ce qu'on
// y gagne, ce qui la défend, ce que j'y aurais une fois rassemblé, et s'il
// faut encore rassembler ; puis les autres candidates, au plus AXES_SHOWN.
const AXES_SHOWN = 2;
function axisLines({ axis, candidates }, name, turn) {
  const where = ({ zone }) => `${name.zone(zone)} en ${name.cell(zone.x, zone.y)}`;
  const state = (candidate) =>
    candidate.ready ? "prêt à y aller" : !candidate.capturer ? "aucun capteur" : candidate.missing === 0 ? "je rassemble, aucun capteur encore là" : `je rassemble, il manque ${number(candidate.missing)}`;
  const figures = (candidate) =>
    `à gagner ${number(candidate.gain)}, défense ${number(candidate.defense)}, rassemblé ${number(candidate.assembled)} sur ${number(candidate.mass)} possibles, ma part ${percent(candidate.share)}, ${state(candidate)} ; note ${number(candidate.score)}`;
  const head = TUNING.axis.play ? "Axe" : "Axe, sans effet encore";
  if (axis === null) return [`${head} : aucun, mon surplus n'atteint aucune zone ennemie.`];
  const age = axis.since === turn ? "depuis ce tour" : `depuis le tour ${axis.since}`;
  const lines = [`${head} : ${where(axis)}, ${age} : ${figures(axis)}. Surplus qui peut y venir : ${axis.units.map((unit) => name.unit(unit)).join(", ")}.`];
  const others = candidates.filter((candidate) => candidate.key !== axis.key).slice(0, AXES_SHOWN);
  if (others.length > 0) lines.push(`Autres axes : ${others.map((candidate) => `${where(candidate)}, ${figures(candidate)}`).join(" ; ")}.`);
  return lines;
}

// Les captures discrètes que dit le journal, au plus.
const SNEAKS_SHOWN = 5;

// Une ligne de capture discrète : sa cible et sa note, son capteur, puis
// sa sûreté et le pire de ses arrêts (où, quand, et qui l'y menace).
function sneakText(sneak, name, at) {
  const { unit, turns } = sneak.runner;
  const head = `Capturer en douce ${name.zone(sneak.zone)} en ${at(sneak)} : ${number(sneak.score)}. Valeur ${number(sneak.worth)}${sneak.foothold > 0 ? `, tête de pont ${number(sneak.foothold)}` : ""}, territoire ${percent(sneak.territory)} ; ${name.unit(unit)} ${turnsText(turns)}, ${sneak.capture} ${sneak.capture > 1 ? "tours" : "tour"} pour la prendre`;
  if (sneak.risk === 0) return `${head} ; sûreté 100 %, rien ne peut l'intercepter.`;
  const worst = sneak.stops.reduce((most, stop) => (stop.risk > most.risk ? stop : most));
  const where = worst === sneak.stops.at(-1) ? "sur la zone" : `en ${name.cell(worst.x, worst.y)}, ${turnsText(worst.turns)}`;
  return `${head} ; sûreté ${percent(sneak.safety)}, pire arrêt ${where} : ${worst.enemies.map((enemy) => name.unit(enemy)).join(", ")}.`;
}

// Une ligne de siège : sa cible et sa note, sa chute, puis ses frappeurs
// et le rapport des forces.
function siegeText(siege, name, at) {
  const forces = (force) => (force.units.length === 0 ? "aucune" : `${number(force.force)} (${force.units.length} ${force.units.length > 1 ? "unités" : "unité"})`);
  const fall = siege.fall === 1 ? "rasée ce tour-ci" : `rasée en ${siege.fall} tours`;
  const hq = siege.headquarters ? " ; un QG ne devient pas neutre : à prendre" : "";
  const guard = siege.guard === null ? "" : ` ; protégée par ${name.unit(siege.guard)}, à déloger d'abord`;
  const strikers = siege.strikers.map(({ unit, turns, damage }) => `${name.unit(unit)} ${turnsText(turns)}, ${number(damage)}`);
  return `Assiéger ${name.zone(siege.zone)} en ${at(siege)} : ${number(siege.score)}. Valeur ${number(siege.worth)}, intégrité ${number(siege.integrity)}, ${fall} (réparation ${number(siege.repair)} par tour)${hq}${guard}. Frappeurs : ${strikers.join(" ; ")}. Opposition ${forces(siege.opposition)}, soutien ${forces(siege.support)}.`;
}

// Une ligne d'objectif : sa sorte, sa cible, sa note, puis le détail de la
// note.
function objectiveText(objective, name, at, unitAt) {
  const forces = (force) => (force.units.length === 0 ? "aucune" : `${number(force.force)} (${force.units.length} ${force.units.length > 1 ? "unités" : "unité"})`);
  if (objective.kind === "capture") {
    const head = `Capturer ${name.zone(objective.zone)} en ${at(objective)} : ${number(objective.score)}. Valeur ${number(objective.worth)}${objective.foothold > 0 ? `, tête de pont ${number(objective.foothold)}` : ""}, territoire ${percent(objective.territory)}`;
    if (objective.capturer === null) return `${head} ; aucune de mes unités qui capturent n'y arrive.`;
    const { unit, turns } = objective.capturer;
    return `${head} ; ${name.unit(unit)} ${turnsText(turns)} ; opposition ${forces(objective.opposition)}, soutien ${forces(objective.support)}.`;
  }
  if (objective.kind === "red") {
    const threats = objective.threats.map(({ unit, fall }) => `${name.unit(unit)}, qui peut le prendre ${fall > 1 ? `en ${fall} tours` : "à son prochain tour"}`);
    const around = objective.attackers.map(({ unit, turns }) => `${name.unit(unit)} ${turnsText(turns)}`);
    return `ALERTE ROUGE : ${name.zone(objective.zone)} en ${at(objective)} : ${number(objective.score)}. Menaces : ${threats.join(" ; ")}. Autour : ${around.join(" ; ")}.`;
  }
  if (objective.kind === "alert") {
    const list = objective.attackers.map(({ unit, turns }) => `${name.unit(unit)} ${turnsText(turns)}`);
    return `Alerte : ${name.zone(objective.zone)} en ${at(objective)}, capturée par ${name.unit(objective.capturer)} : ${number(objective.score)}. Valeur ${number(objective.worth)}, jauge ${percent(objective.progress)}, proximité de ma base ${percent(objective.proximity)}, menace ${forces(objective.threat)} : ${list.join(" ; ")}.`;
  }
  if (objective.kind === "defend" && objective.attackers.length === 0) {
    return `Garnison : ${name.zone(objective.zone)} en ${at(objective)} : ${number(objective.score)}. Importance ${percent(objective.importance)}, profondeur ${percent(objective.depth)}.`;
  }
  if (objective.kind === "defend") {
    const list = objective.attackers.map(({ unit, turns, capturer }) => `${name.unit(unit)} ${turnsText(turns)}${capturer ? ", qui capture" : ""}`);
    return `Défendre ${name.zone(objective.zone)} en ${at(objective)} : ${number(objective.score)}. Valeur ${number(objective.worth)}, pression ${decimal(objective.pressure)} : ${list.join(" ; ")}.`;
  }
  if (objective.kind === "siege") return siegeText(objective, name, at);
  if (objective.kind === "sneak") return sneakText(objective, name, at);
  return `Détruire ${unitAt(objective.unit)} : ${number(objective.score)}. Valeur ${number(objective.worth)}, ma frappe ${forces(objective.strike)}, sa couverture ${forces(objective.cover)}.`;
}
