// LES RECRUES DE L'IA au terminal, avec Node : ce que recrute l'IA, phase
// de partie par phase, quand elle joue toutes les factions d'une carte. Pour
// régler le recrutement (ai/recruit.js, ai/tuning.js/recruit) d'après
// l'armée qu'il donne, là où le duel (tools/ai-duel.js) dit seulement si
// l'IA gagne. Jamais chargé par le jeu (doc/tools.md).
//
//   node tools/ai-recruits.js                  -> pic royal, avec et sans
//                                                 brouillard, au revenu de
//                                                 base des règles, 60 tours
//   --maps royal_peak,passes                   -> ces cartes, chacune son
//                                                 bilan
//   --fog on | off | both                      -> le brouillard (both par
//                                                 défaut)
//   --incomes 50,100,200                       -> jouer chaque partie avec
//                                                 ces revenus de base
//   --turns 60                                 -> la limite de tours
//   --phases 10,25                             -> les bornes des phases :
//                                                 tours 1 à 10, 11 à 25, 26
//                                                 à la fin (par défaut)
//   --set chemin=valeur                        -> un réglage de l'IA
//                                                 (répétable), lu comme
//                                                 dans le duel
//   --needs                                    -> et les besoins moyens de
//                                                 chaque type au moment de
//                                                 recruter, terme par terme
//
// Toutes les factions sont à l'ordinateur et équilibrées : un tempérament
// ne vient que d'un réglage (--set temper.profile=bastion). Le jeu n'a pas
// d'aléa : une même commande redonne les mêmes chiffres.
//
// Le bilan de chaque carte, par phase, et par faction et par partie (une
// faction qui perd compte jusqu'au bout) : les recrues de chaque type, les
// épargnes (le type pour lequel elle a gardé ses fonds), la part de chaque
// groupe (ai/tuning.js/recruit.groups) dans la valeur des recrues, le
// zones qui recrutent tenues à la fin de chaque phase, le revenu moyen
// d'un tour et les fonds qui restent après le recrutement.

import { installFileFetch } from "./node-fetch.js";
import { parseOverride, withTuning, describeOverrides } from "./tuning-overrides.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { endTurn } = await import("../core/turn.js");
const { winningTeam, incomeOf } = await import("../core/game.js");
const { RULES } = await import("../config/rules.js");
const { playFactionTurn } = await import("../ai/turn.js");
const { groupsOf, unitValue } = await import("../ai/forces.js");
const { isSupplier } = await import("../ai/supply.js");
const { TUNING } = await import("../ai/tuning.js");
const { t, setLocale } = await import("../data/i18n/index.js");

setLocale("fr");

// Les groupes du tableau général, en français : un instrument de
// développement, comme le journal de l'IA.
const GROUP_NAMES = {
  capture: "capture",
  recon: "reconnaissance",
  basic: "base",
  indirect: "tir indirect",
  antiAir: "antiaérien",
  air: "aérien",
  naval: "naval",
  support: "soutien",
};

// Les termes du besoin (ai/recruit.js/needsOf), dans l'ordre où les dire,
// chacun tel qu'il entre dans la somme : la doctrine et la riposte à leur
// part de `specialize`, la variété en moins.
const TERMS = [
  ["doctrine", "doctrine", (entry, recruit) => (1 - recruit.specialize) * entry.doctrine],
  ["counter", "riposte", (entry, recruit) => recruit.specialize * entry.counter],
  ["basic", "base", (entry) => entry.basic],
  ["capture", "capteurs", (entry) => entry.capture],
  ["fill", "formations", (entry) => entry.fill],
  ["garrison", "garnisons", (entry) => entry.garrison],
  ["supply", "soutien", (entry) => entry.supply],
  ["quality", "qualité", (entry) => entry.quality],
  ["speed", "vitesse", (entry) => entry.speed],
  ["siege", "siège", (entry) => entry.siege],
  ["variety", "variété", (entry) => -entry.variety],
];

// --- Les arguments ----------------------------------------------------------

function fail(message) {
  console.log(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const overrides = [];
let maps = ["royal_peak"];
let fogs = [false, true];
let turns = 60;
let incomes = [RULES.baseIncome];
let bounds = [10, 25];
let needs = false;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const next = () => {
    if (i + 1 >= args.length) fail(`${arg} attend une valeur.`);
    i += 1;
    return args[i];
  };
  if (arg === "--set") overrides.push(parseOverride(TUNING, next(), fail));
  else if (arg === "--maps") maps = next().split(",");
  else if (arg === "--fog") {
    const fog = next();
    if (!["on", "off", "both"].includes(fog)) fail("--fog attend on, off ou both.");
    fogs = fog === "both" ? [false, true] : [fog === "on"];
  } else if (arg === "--turns") {
    turns = Number(next());
    if (!(Number.isInteger(turns) && turns > 0)) fail("--turns attend un nombre de tours, entier, au moins 1.");
  } else if (arg === "--incomes") {
    incomes = next().split(",").map(Number);
    const { min, max, step } = RULES.baseIncomeRange;
    if (!incomes.every((income) => Number.isInteger(income) && income >= min && income <= max && (income - min) % step === 0)) {
      fail(`--incomes attend des revenus de ${min} à ${max}, par pas de ${step}, séparés par des virgules.`);
    }
  } else if (arg === "--phases") {
    bounds = next().split(",").map(Number);
    if (!bounds.every((bound, index) => Number.isInteger(bound) && bound > (index === 0 ? 0 : bounds[index - 1]))) {
      fail("--phases attend les derniers tours des phases, croissants, séparés par des virgules (10,25).");
    }
  } else if (arg === "--needs") needs = true;
  else fail(`Argument inconnu : ${arg}.`);
}
const unknownMaps = maps.filter((id) => !(id in MAPS));
if (unknownMaps.length > 0) fail(`Carte inconnue : ${unknownMaps.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);

// Les phases : [premier tour, dernier tour], la dernière jusqu'à la limite.
const phases = [...bounds.filter((bound) => bound < turns), turns].map((last, index, list) => [index === 0 ? 1 : list[index - 1] + 1, last]);
const phaseOf = (turn) => phases.findIndex(([first, last]) => turn >= first && turn <= last);

// --- Le relevé d'une carte --------------------------------------------------

// Un compteur vide pour une phase.
function emptyPhase() {
  return { recruits: {}, saves: {}, values: {}, army: {}, armyValue: {}, held: {}, income: 0, funds: 0, factionTurns: 0, needs: {} };
}

const add = (record, key, amount) => {
  record[key] = (record[key] ?? 0) + amount;
};

// Le premier choix d'une zone, d'après ses besoins (ai/recruit.js/
// recruitTurn) : le plus fort besoin au-dessus du seuil, puis le moins
// cher, puis l'ordre du contenu ; une unité de soutien seulement pour le
// soutien. -> le type, ou null.
function firstChoice(breakdown) {
  const { minNeed } = TUNING.recruit;
  const types = [...breakdown.keys()];
  const ranked = types
    .filter((type) => !isSupplier(CONTENT, type) || breakdown.get(type).supply > 0)
    .filter((type) => minNeed === null || breakdown.get(type).need > minNeed)
    .sort((a, b) => breakdown.get(b).need - breakdown.get(a).need || CONTENT.units[a].cost - CONTENT.units[b].cost || types.indexOf(a) - types.indexOf(b));
  return ranked[0] ?? null;
}

// Les besoins de la zone d'une décision (une recrue ou une épargne), à
// ajouter à la phase : chaque type offert, ses termes, s'il était premier
// choix, payable, pris ou épargné.
function recordNeeds(record, action, funds) {
  const zoneType = action.zone.type;
  record.needs[zoneType] ??= {};
  const first = firstChoice(action.breakdown);
  for (const [type, entry] of action.breakdown) {
    const stats = (record.needs[zoneType][type] ??= { offered: 0, need: 0, terms: {}, first: 0, affordable: 0, taken: 0, saved: 0 });
    stats.offered += 1;
    stats.need += entry.need;
    for (const [key, , part] of TERMS) add(stats.terms, key, part(entry, TUNING.recruit));
    if (type === first) stats.first += 1;
    if (CONTENT.units[type].cost <= funds) stats.affordable += 1;
    if (type === action.type) stats[action.kind === "save" ? "saved" : "taken"] += 1;
  }
}

// Une partie de `id`, au revenu de base `income`, toutes les factions à
// l'IA ; ajoute ses recrues aux phases `records`. -> { winner, turn,
// factions }.
function play(id, fog, income, records) {
  const map = MAPS[id];
  const setup = defaultSetup(map, CONTENT);
  let state = gameFromMap(map, CONTENT, { ...setup, fog, baseIncome: income, factions: setup.factions.map((faction) => ({ ...faction, controller: "computer", temper: "balanced" })) });
  const factions = state.factions.length;
  // L'armée en vie à la fin de chaque phase (ou de la partie, si elle
  // s'arrête avant) : ce qui survit, et pas seulement ce qui se recrute.
  let counted = 0;
  const countArmy = () => {
    for (const unit of state.units) {
      add(records[counted].army, unit.type, 1);
      add(records[counted].armyValue, unit.type, unitValue(CONTENT, unit));
    }
    for (const zone of state.zones) if (zone.faction !== null && CONTENT.zones[zone.type].recruits.length > 0) add(records[counted].held, zone.type, 1);
    counted += 1;
  };
  let winner = null;
  while (winner === null && state.turn <= turns) {
    const record = records[phaseOf(state.turn)];
    const factionId = state.currentFaction;
    const turn = playFactionTurn(state, CONTENT, RULES);
    record.factionTurns += 1;
    record.income += incomeOf(state, CONTENT, factionId);
    const left = turn.state.factions.find((faction) => faction.id === factionId).funds;
    record.funds += left;
    // Les fonds au moment de chaque décision : ceux qui restent, plus ce
    // qu'ont coûté les recrues qui la suivent (elles se font en dernier,
    // l'une après l'autre).
    const decisions = turn.actions.filter((action) => action.kind === "recruit" || action.kind === "save");
    let funds = left + decisions.filter((action) => action.kind === "recruit").reduce((sum, action) => sum + action.cost, 0);
    for (const action of decisions) {
      if (action.kind === "recruit") {
        add(record.recruits, action.type, 1);
        const groups = groupsOf(action.type);
        for (const group of groups) add(record.values, group, action.cost / groups.length);
      } else add(record.saves, action.type, 1);
      // Le minimum (TUNING.recruit.floor) n'a pas de besoins à décomposer.
      if (needs && action.breakdown !== null) recordNeeds(record, action, action.kind === "save" ? action.funds : funds);
      if (action.kind === "recruit") funds -= action.cost;
    }
    if (winningTeam(turn.state) !== null) {
      state = turn.state;
      winner = winningTeam(turn.state);
      break;
    }
    const result = endTurn(turn.state, CONTENT, RULES);
    if (result.status !== "ok") fail(`Fin de tour refusée (${result.status}), carte ${id}, tour ${state.turn}.`);
    const before = state.turn;
    state = result.state;
    winner = result.winner;
    // Le tour `before` fini : les phases qui s'y terminent.
    while (state.turn > before && counted < phases.length && phases[counted][1] <= before) countArmy();
  }
  // Une partie gagnée en cours de phase : son armée à la fin de la partie.
  if (winner !== null && counted < phases.length && phases[counted][0] <= state.turn) countArmy();
  return { winner, turn: state.turn, factions };
}

// --- Le bilan ---------------------------------------------------------------

const decimal = (value, digits = 1) => value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const whole = (value) => Math.round(value).toLocaleString("fr-FR");
const typeName = (type) => t(`unit.${type}.name`);
const phaseName = ([first, last]) => `tours ${first} à ${last}`;

// « nom 2,8, nom 1,5… », du plus grand au plus petit, chaque compte divisé
// par `per` ; « aucune » s'il n'y a rien.
function countLine(counts, per) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return entries.length === 0 ? "aucune" : entries.map(([type, count]) => `${typeName(type)} ${decimal(count / per)}`).join(", ");
}

function groupLine(values) {
  const total = Object.values(values).reduce((sum, value) => sum + value, 0);
  if (total === 0) return "aucune recrue";
  return Object.entries(values)
    .sort((a, b) => b[1] - a[1])
    .map(([group, value]) => `${GROUP_NAMES[group] ?? group} ${Math.round((100 * value) / total)} %`)
    .join(", ");
}

// Les besoins moyens d'une phase, zone par zone, du plus fort au moindre.
function needLines(record) {
  const lines = [];
  for (const [zoneType, types] of Object.entries(record.needs)) {
    const decisions = Math.max(...Object.values(types).map((stats) => stats.offered));
    lines.push(`  ${t(`zone.${zoneType}.name`)}, ${decisions} décisions :`);
    const entries = Object.entries(types).sort((a, b) => b[1].need / b[1].offered - a[1].need / a[1].offered);
    for (const [type, stats] of entries) {
      const terms = TERMS.map(([key, label]) => [label, stats.terms[key] / stats.offered])
        .filter(([, value]) => Math.abs(value) >= 0.005)
        .map(([label, value]) => `${label} ${decimal(value, 2)}`)
        .join(", ");
      const counts = [`premier choix ${stats.first}`, `payable ${stats.affordable}`, `pris ${stats.taken}`, stats.saved > 0 ? `épargné ${stats.saved}` : null].filter(Boolean).join(", ");
      lines.push(`  - ${typeName(type)} : ${decimal(stats.need / stats.offered, 2)}${terms === "" ? "" : ` (${terms})`} ; ${counts}.`);
    }
  }
  return lines;
}

function mapName(id) {
  const key = `map.classic.${id}.name`;
  const name = t(key);
  return name === key ? id : `${name} (${id})`;
}

function report(id) {
  const records = phases.map(emptyPhase);
  const games = [];
  for (const fog of fogs) for (const income of incomes) games.push({ fog, income, ...play(id, fog, income, records) });
  const per = games.reduce((sum, game) => sum + game.factions, 0);
  const won = games.filter((game) => game.winner !== null);
  console.log(`## ${mapName(id)}`);
  console.log(
    `${games.length} parties, ${per} factions en tout ; ${won.length === 0 ? "aucune ne se finit" : `${won.length} gagnées, aux tours ${won.map((game) => game.turn).join(", ")}`}.`
  );
  console.log("Recrues par faction et par partie :");
  phases.forEach((phase, index) => console.log(`- ${phaseName(phase)} : ${countLine(records[index].recruits, per)}.`));
  console.log("Épargnes par faction et par partie :");
  phases.forEach((phase, index) => console.log(`- ${phaseName(phase)} : ${countLine(records[index].saves, per)}.`));
  console.log("Part de chaque groupe dans la valeur des recrues :");
  phases.forEach((phase, index) => console.log(`- ${phaseName(phase)} : ${groupLine(records[index].values)}.`));
  console.log("Unités en vie à la fin de la phase, par faction et par partie, et leur part de la valeur de l'armée :");
  phases.forEach((phase, index) => {
    const { army, armyValue } = records[index];
    const total = Object.values(armyValue).reduce((sum, value) => sum + value, 0);
    const entries = Object.entries(army).sort((a, b) => armyValue[b[0]] - armyValue[a[0]]);
    const line = entries.map(([type, count]) => `${typeName(type)} ${decimal(count / per)} (${Math.round((100 * armyValue[type]) / total)} %)`).join(", ");
    console.log(`- ${phaseName(phase)} : ${entries.length === 0 ? "aucune" : line}.`);
  });
  console.log("Zones qui recrutent tenues à la fin de la phase, par faction et par partie :");
  phases.forEach((phase, index) => {
    const entries = Object.entries(records[index].held).sort((a, b) => b[1] - a[1]);
    const line = entries.map(([type, count]) => `${t(`zone.${type}.name`)} ${decimal(count / per)}`).join(", ");
    console.log(`- ${phaseName(phase)} : ${entries.length === 0 ? "aucune" : line}.`);
  });
  console.log("Revenu moyen d'un tour, et fonds restant après le recrutement :");
  phases.forEach((phase, index) => {
    const { income, funds, factionTurns } = records[index];
    if (factionTurns === 0) return;
    console.log(`- ${phaseName(phase)} : revenu ${whole(income / factionTurns)}, fonds restant ${whole(funds / factionTurns)}.`);
  });
  if (!needs) return;
  console.log("Besoins moyens au moment de recruter ou d'épargner, terme par terme, puis combien de fois chaque type était premier choix, payable, pris ou épargné :");
  phases.forEach((phase, index) => {
    console.log(`- ${phaseName(phase)} :`);
    for (const line of needLines(records[index])) console.log(line);
  });
}

console.log(`Réglages : ${describeOverrides(overrides)}.`);
console.log(
  `Brouillard : ${fogs.map((fog) => (fog ? "avec" : "sans")).join(" et ")} ; revenu de base : ${incomes.join(", ")} ; ${turns} tours au plus ; phases : ${phases.map(phaseName).join(", ")}.`
);
// Une seule IA : ses réglages sont posés pour toute la mesure.
withTuning(TUNING, overrides, () => maps.forEach(report));
