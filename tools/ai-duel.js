// LE DUEL DE L'IA au terminal, avec Node : une IA « nouvelle » contre une IA
// « ancienne », qui ne diffèrent que par des réglages (ai/tuning.js), pour
// juger un changement mieux qu'une partie où la même IA joue des deux
// côtés : là, un réglage meilleur profite aux deux camps et ne se voit pas.
// Jamais chargé par le jeu (doc/tools.md).
//
//   node tools/ai-duel.js                          -> le banc témoin : la
//                                                     même IA des deux côtés
//   node tools/ai-duel.js --old recruit.fill=0     -> l'ancienne avec ce
//                                                     réglage, la nouvelle
//                                                     avec ceux du fichier
//   --new chemin=valeur                            -> un réglage de la
//                                                     nouvelle (répétable,
//                                                     comme --old)
//   --maps flatland,passes                         -> ces cartes
//   --fog on | off | both                          -> le brouillard (both
//                                                     par défaut : chaque
//                                                     carte avec et sans)
//   --turns 60                                     -> la limite de tours
//   --incomes 500,1000,1500                        -> rejouer chaque partie
//                                                     avec ces revenus de
//                                                     base (le jeu n'a pas
//                                                     d'aléa : c'est ce qui
//                                                     élargit le banc)
//   --verbose                                      -> une ligne par partie
//
// Une valeur se lit en JSON (0.5, true, ["capture","destroy"]), sinon comme
// un texte ; un chemin doit exister dans TUNING. Chaque partie se joue deux
// fois, les camps échangés : la nouvelle IA prend les factions de rang pair
// (la première, la troisième…), puis celles de rang impair, pour que la
// place de départ ne décide pas. Sur une carte à plus de deux factions
// sans équipes, les factions d'une même IA se battent aussi entre elles.
//
// Le bilan : les victoires de chaque IA, et pour les parties sans
// vainqueur, celle dont l'armée (en valeur, ai/forces.js) est la plus
// grosse à la fin. Le banc témoin doit sortir à égalité parfaite : c'est la
// preuve que le duel ne favorise aucun camp.

import { installFileFetch } from "./node-fetch.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { endTurn } = await import("../core/turn.js");
const { winningTeam } = await import("../core/game.js");
const { RULES } = await import("../config/rules.js");
const { playFactionTurn } = await import("../ai/turn.js");
const { unitValue } = await import("../ai/forces.js");
const { TUNING } = await import("../ai/tuning.js");

// --- Les arguments ----------------------------------------------------------

const DEFAULT_MAPS = ["flatland", "passes", "archipelago", "crossroads"];

function fail(message) {
  console.log(message);
  process.exit(1);
}

// Un réglage `chemin=valeur` -> { path: [clés], value }, ou une erreur si le
// chemin n'existe pas dans TUNING.
function parseOverride(text) {
  const at = text.indexOf("=");
  if (at <= 0) fail(`Réglage illisible : ${text}. Attendu : chemin=valeur, par exemple recruit.fill=0.`);
  const path = text.slice(0, at).split(".");
  const raw = text.slice(at + 1);
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    value = raw;
  }
  let node = TUNING;
  for (const key of path.slice(0, -1)) {
    node = node?.[key];
    if (node === null || typeof node !== "object") fail(`Réglage inconnu : ${path.join(".")}.`);
  }
  if (!Object.hasOwn(node, path.at(-1))) fail(`Réglage inconnu : ${path.join(".")}.`);
  return { path, value };
}

const args = process.argv.slice(2);
const overrides = { new: [], old: [] };
let maps = DEFAULT_MAPS;
let fogs = [false, true];
let turns = 60;
let incomes = [RULES.baseIncome];
let verbose = false;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const next = () => {
    if (i + 1 >= args.length) fail(`${arg} attend une valeur.`);
    i += 1;
    return args[i];
  };
  if (arg === "--new" || arg === "--old") overrides[arg.slice(2)].push(parseOverride(next()));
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
  } else if (arg === "--verbose") verbose = true;
  else fail(`Argument inconnu : ${arg}.`);
}
const unknownMaps = maps.filter((id) => !(id in MAPS));
if (unknownMaps.length > 0) fail(`Carte inconnue : ${unknownMaps.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);

// --- Les réglages de chaque IA ----------------------------------------------

// Pose des réglages dans TUNING le temps d'un tour, puis remet ceux du
// fichier : l'IA lit TUNING à chaque tour, jamais une copie.
function withTuning(list, play) {
  const saved = list.map(({ path }) => {
    const node = path.slice(0, -1).reduce((object, key) => object[key], TUNING);
    return { node, key: path.at(-1), value: node[path.at(-1)] };
  });
  list.forEach(({ value }, index) => {
    saved[index].node[saved[index].key] = structuredClone(value);
  });
  try {
    return play();
  } finally {
    for (const { node, key, value } of saved.reverse()) node[key] = value;
  }
}

// --- Une partie ---------------------------------------------------------------

// Une partie de `id`, au revenu de base `income`, la nouvelle IA aux
// factions de rang `parity` (0 ou 1).
// -> { verdict: "new" | "old" | "draw", ahead, turn, armies, zones }.
function duel(id, fog, income, parity) {
  const map = MAPS[id];
  const setup = defaultSetup(map, CONTENT);
  // Toutes équilibrées : un tempérament ne vient que d'un réglage
  // (--new temper.profile=bastion, temper.risk=bold).
  let state = gameFromMap(map, CONTENT, { ...setup, fog, baseIncome: income, factions: setup.factions.map((faction) => ({ ...faction, controller: "computer", temper: "balanced" })) });
  const ids = state.factions.map((faction) => faction.id);
  const sideOf = (factionId) => (ids.indexOf(factionId) % 2 === parity ? "new" : "old");
  let winner = null;
  while (winner === null && state.turn <= turns) {
    const turn = withTuning(overrides[sideOf(state.currentFaction)], () => playFactionTurn(state, CONTENT, RULES));
    if (winningTeam(turn.state) !== null) {
      state = turn.state;
      winner = winningTeam(turn.state);
      break;
    }
    const result = endTurn(turn.state, CONTENT, RULES);
    if (result.status !== "ok") fail(`Fin de tour refusée (${result.status}), carte ${id}, tour ${state.turn}.`);
    state = result.state;
    winner = result.winner;
  }
  const armies = { new: 0, old: 0 };
  for (const unit of state.units) armies[sideOf(unit.faction)] += unitValue(CONTENT, unit);
  const zones = { new: 0, old: 0 };
  for (const zone of state.zones) if (zone.faction !== null) zones[sideOf(zone.faction)] += 1;
  if (winner !== null) {
    const victor = state.factions.find((faction) => faction.team === winner && !faction.defeated);
    return { verdict: sideOf(victor.id), ahead: null, turn: state.turn, armies, zones };
  }
  return { verdict: "draw", ahead: armies.new > armies.old ? "new" : armies.old > armies.new ? "old" : null, turn: state.turn, armies, zones };
}

// --- Le duel ------------------------------------------------------------------

const describe = (list) => (list.length === 0 ? "les réglages du fichier" : list.map(({ path, value }) => `${path.join(".")}=${JSON.stringify(value)}`).join(", "));
console.log(`Nouvelle : ${describe(overrides.new)}. Ancienne : ${describe(overrides.old)}.`);
console.log(
  `Cartes : ${maps.join(", ")} ; brouillard : ${fogs.map((fog) => (fog ? "avec" : "sans")).join(" et ")} ; revenu de base : ${incomes.join(", ")} ; ${turns} tours au plus.`
);

const tally = { new: 0, old: 0, aheadNew: 0, aheadOld: 0, even: 0 };
const round = (value) => Math.round(value).toLocaleString("fr-FR");
// Les parties à jouer, une ligne par partie dans l'ordre du bilan.
const games = maps.flatMap((id) => fogs.flatMap((fog) => incomes.flatMap((income) => [0, 1].map((parity) => ({ id, fog, income, parity })))));
for (const { id, fog, income, parity } of games) {
  const result = duel(id, fog, income, parity);
  if (result.verdict !== "draw") tally[result.verdict] += 1;
  else if (result.ahead === "new") tally.aheadNew += 1;
  else if (result.ahead === "old") tally.aheadOld += 1;
  else tally.even += 1;
  if (!verbose) continue;
  const seat = parity === 0 ? "nouvelle en premier" : "nouvelle en second";
  const outcome =
    result.verdict === "draw"
      ? `sans vainqueur au tour ${result.turn}`
      : `victoire de ${result.verdict === "new" ? "la nouvelle" : "l'ancienne"} au tour ${result.turn}`;
  const variant = `${fog ? ", brouillard" : ""}${incomes.length > 1 ? `, revenu ${income}` : ""}`;
  console.log(`- ${id}${variant}, ${seat} : ${outcome} ; armées ${round(result.armies.new)} contre ${round(result.armies.old)}, zones ${result.zones.new} contre ${result.zones.old}.`);
}
console.log(`Victoires : nouvelle ${tally.new}, ancienne ${tally.old}, sur ${games.length} parties.`);
console.log(`Sans vainqueur, la plus grosse armée : nouvelle ${tally.aheadNew}, ancienne ${tally.aheadOld}${tally.even > 0 ? `, à égalité ${tally.even}` : ""}.`);
