// LES FRONTS DE L'IA au terminal, avec Node : ce que chaque faction voit de
// chacun de ses secteurs disputés, tour par tour, quand l'IA joue toutes les
// factions d'une carte. Pour préparer la PERCÉE (doc/ai.md/"Ce qu'il lui
// manque") : savoir si le front tient parce que l'armée s'étale, et si les
// signes qu'un joueur lit avant de pousser son avantage s'allument là où on
// s'y attend. Jamais chargé par le jeu (doc/tools.md).
//
//   node tools/ai-fronts.js                    -> pic royal, mondialisation,
//                                                 les cols et la plaine,
//                                                 avec et sans brouillard,
//                                                 au revenu de base des
//                                                 règles, 40 tours
//   --maps royal_peak,passes                   -> ces cartes
//   --fog on | off | both                      -> le brouillard (both par
//                                                 défaut)
//   --incomes 50,100,200                       -> jouer chaque partie avec
//                                                 ces revenus de base
//   --turns 40                                 -> la limite de tours
//   --set chemin=valeur                        -> un réglage de l'IA
//                                                 (répétable), lu comme
//                                                 dans le duel
//   --verbose                                  -> et une ligne par faction,
//                                                 secteur disputé et tour
//
// Un secteur est DISPUTÉ pour une faction quand elle y est engagée (des
// unités à portée ou des zones à elle, ai/posture.js/sectorPostures) et
// qu'une force ennemie connue s'y trouve. Pour chacun, au début du tour de
// la faction, d'après ce qu'elle en sait (sa perception, brouillard
// compris), les signes de l'utilisateur :
//   couverture  : sa part des forces autour du secteur (`forces` de la
//                 posture du secteur, de 0 à 1) ;
//   menaces     : ses zones du secteur menacées (une alerte, ou une garde
//                 avec des attaquants) ; une seule suffit à tout bloquer ;
//   saturation  : la part de ses unités du secteur sans rien à faire à
//                 portée : en soutien, sans rôle, ou envoyées vers un
//                 objectif à plus de TUNING.horizon tours (ai/assign.js) ;
//                 elle ne sait plus où les mettre (l'IA donne toujours un
//                 rôle, quitte à envoyer l'unité très loin) ;
//   calme       : les tours depuis le dernier coup ennemi sur l'une de ses
//                 unités ou de ses zones du secteur ;
//   échange     : la valeur qu'elle y a infligée sur celle qu'elle y a
//                 perdue, sur les FENÊTRE derniers tours (le coût de la
//                 cible, aux dégâts sur 100) ;
//   engagement  : la part de la force connue de son principal ennemi du
//                 secteur qui s'y trouve : sous la moitié, il a un autre
//                 front à tenir.
// Le calme et l'échange, l'outil les tire de toute la partie, qu'il voit ;
// l'IA, elle, ne garde que son journal depuis son tour précédent.
// Et la DISPERSION : la part de son armée (en valeur) à portée de son
// secteur le plus disputé (la plus forte force ennemie).
//
// Le bilan de chaque carte : la dispersion moyenne ; la part des secteurs
// disputés où chaque signe est au vert (seuils SEUILS) ; combien de signes
// à la fois, et ce qui suit : une zone ennemie du secteur prise d'ici
// SUITE tours ; puis chaque zone ennemie prise, avec les signes de son
// secteur au tour où sa capture a commencé.

import { installFileFetch } from "./node-fetch.js";
import { formatCoordinate } from "../lib/coordinate-label.js";
import { parseOverride, withTuning, describeOverrides } from "./tuning-overrides.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { endTurn } = await import("../core/turn.js");
const { winningTeam } = await import("../core/game.js");
const { RULES } = await import("../config/rules.js");
const { playFactionTurn } = await import("../ai/turn.js");
const { thinkOf } = await import("../ai/journal.js");
const { unitValue } = await import("../ai/forces.js");
const { turnsNear } = await import("../ai/reach.js");
const { TUNING } = await import("../ai/tuning.js");
const { t, setLocale } = await import("../data/i18n/index.js");

setLocale("fr");

// Les tours sur lesquels se compte l'échange.
const WINDOW = 5;
// Les tours après lesquels une prise compte comme la suite d'un relevé.
const AFTER = 5;
// Les seuils où un signe passe au vert.
const THRESHOLDS = {
  cover: 0.6,
  saturation: 0.3,
  calm: 3,
  exchange: 2,
  engaged: 0.5,
};
const SIGNS = ["cover", "saturation", "calm", "exchange", "engaged"];
const SIGN_NAMES = {
  cover: `couverture d'au moins ${THRESHOLDS.cover * 100} %`,
  saturation: `saturation d'au moins ${THRESHOLDS.saturation * 100} %`,
  calm: `calme d'au moins ${THRESHOLDS.calm} tours`,
  exchange: `échange d'au moins ${THRESHOLDS.exchange} pour 1 sur ${WINDOW} tours`,
  engaged: `principal ennemi engagé ici à ${THRESHOLDS.engaged * 100} % au plus`,
};
const green = {
  cover: (row) => row.cover >= THRESHOLDS.cover,
  saturation: (row) => row.saturation >= THRESHOLDS.saturation,
  calm: (row) => row.calm >= THRESHOLDS.calm,
  exchange: (row) => row.exchange >= THRESHOLDS.exchange,
  engaged: (row) => row.engaged !== null && row.engaged <= THRESHOLDS.engaged,
};

// --- Les arguments ----------------------------------------------------------

function fail(message) {
  console.log(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const overrides = [];
let maps = ["royal_peak", "globalization", "passes", "flatland"];
let fogs = [false, true];
let turns = 40;
let incomes = [RULES.baseIncome];
let verbose = false;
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
  } else if (arg === "--verbose") verbose = true;
  else fail(`Argument inconnu : ${arg}.`);
}
const unknownMaps = maps.filter((id) => !(id in MAPS));
if (unknownMaps.length > 0) fail(`Carte inconnue : ${unknownMaps.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);

// --- Une partie -------------------------------------------------------------

// La valeur des dégâts `damage` (sur 100) sur une unité de type `type`.
const hurt = (type, damage) => (CONTENT.units[type].cost * damage) / 100;

// Une partie de `id`, toutes les factions à l'IA. -> { rows, takes } :
//   rows  : un relevé par faction, secteur disputé et tour, { turn,
//           faction, sector, cover, threats, saturation, calm, exchange,
//           engaged, enemy, dispersion } ;
//   takes : les zones ennemies prises, { turn, faction, zone, sector,
//           started } (`started` : le tour où leur capture a commencé).
function play(id, fog, income) {
  const map = MAPS[id];
  const setup = defaultSetup(map, CONTENT);
  let state = gameFromMap(map, CONTENT, { ...setup, fog, baseIncome: income, factions: setup.factions.map((faction) => ({ ...faction, controller: "computer", temper: "balanced" })) });
  const height = state.terrain.length;
  const cell = (x, y) => formatCoordinate(x, y, height, { alphaX: true, invertY: true });
  const rows = [];
  const takes = [];
  // Les coups portés : { turn, by, on, sector, value } ; `sector` celui de
  // la case touchée (vu de la carte : les secteurs sont communs).
  const hits = [];
  // Le dernier coup ennemi reçu, par faction et secteur.
  const lastHit = new Map();
  // Le tour où la capture d'une zone a commencé, par faction et case.
  const started = new Map();
  let sectorsAt = null;
  let winner = null;
  while (winner === null && state.turn <= turns) {
    const factionId = state.currentFaction;
    const thought = thinkOf(state, CONTENT, factionId, RULES);
    const { view } = thought;
    sectorsAt ??= view.sectors.at;
    rows.push(...readFronts(thought, factionId, state.turn, hits, lastHit, cell));
    const turn = playFactionTurn(state, CONTENT, RULES);
    for (const action of turn.actions) {
      if (action.kind === "attack") {
        const struck = { turn: state.turn, by: factionId, on: action.target.faction, sector: sectorsAt(action.target.x, action.target.y)?.key ?? null, value: hurt(action.target.type, action.attack.damage) };
        hits.push(struck);
        lastHit.set(`${struck.on}@${struck.sector}`, state.turn);
        if (action.riposte !== null) {
          const back = { turn: state.turn, by: action.target.faction, on: factionId, sector: sectorsAt(action.unit.x, action.unit.y)?.key ?? null, value: hurt(action.unit.type, action.riposte.damage) };
          hits.push(back);
          lastHit.set(`${back.on}@${back.sector}`, state.turn);
        }
      } else if (action.kind === "zoneAttack" && action.zone.faction !== null) {
        lastHit.set(`${action.zone.faction}@${sectorsAt(action.zone.x, action.zone.y)?.key ?? null}`, state.turn);
      } else if (action.kind === "capture" && action.zone.faction !== null && action.zone.faction !== factionId) {
        const key = `${factionId}@${action.zone.x},${action.zone.y}`;
        if (!started.has(key)) started.set(key, state.turn);
        if (action.complete) {
          takes.push({ turn: state.turn, faction: factionId, zone: `${t(`zone.${action.zone.type}.name`)} en ${cell(action.zone.x, action.zone.y)}`, sector: sectorsAt(action.zone.x, action.zone.y)?.key ?? null, started: started.get(key) });
          started.delete(key);
        }
      }
    }
    if (winningTeam(turn.state) !== null) break;
    const result = endTurn(turn.state, CONTENT, RULES);
    if (result.status !== "ok") fail(`Fin de tour refusée (${result.status}), carte ${id}, tour ${state.turn}.`);
    state = result.state;
    winner = result.winner;
  }
  return { rows, takes };
}

// Les relevés d'une faction au début de son tour : un par secteur disputé.
function readFronts(thought, factionId, turn, hits, lastHit, cell) {
  const { view, sectors, objectives, assignments } = thought;
  const disputed = sectors.filter((entry) => !entry.inherited && entry.signals.theirs > 0);
  if (disputed.length === 0) return [];
  const near = (unit, sector) => {
    const field = view.fields.get(unit.id);
    return Math.min(...sector.zones.map((zone) => turnsNear(field, zone.x, zone.y))) <= TUNING.horizon;
  };
  const army = view.units.reduce((sum, unit) => sum + unitValue(CONTENT, unit), 0);
  const hottest = disputed.reduce((most, entry) => (entry.signals.theirs > most.signals.theirs ? entry : most));
  const dispersion = army === 0 ? 0 : view.units.filter((unit) => near(unit, hottest.sector)).reduce((sum, unit) => sum + unitValue(CONTENT, unit), 0) / army;
  const roles = new Map(assignments.map((assignment) => [assignment.unit.id, assignment]));
  const spare = (unit) => {
    const assignment = roles.get(unit.id);
    return assignment === undefined || ["support", "idle"].includes(assignment.role) || (assignment.turns !== null && assignment.turns > TUNING.horizon);
  };
  return disputed.map(({ sector, signals }) => {
    const inSector = (zone) => view.sectors.at(zone.x, zone.y) === sector;
    const threats = objectives.filter(
      (objective) => (objective.kind === "red" || objective.kind === "alert" || (objective.kind === "defend" && objective.attackers.length > 0)) && inSector(objective.zone)
    ).length;
    const here = view.units.filter((unit) => view.sectors.at(unit.x, unit.y) === sector);
    const idle = here.filter(spare).length;
    const since = lastHit.get(`${factionId}@${sector.key}`);
    const recent = hits.filter((hit) => hit.sector === sector.key && hit.turn > turn - WINDOW);
    const dealt = recent.filter((hit) => hit.by === factionId).reduce((sum, hit) => sum + hit.value, 0);
    const taken = recent.filter((hit) => hit.on === factionId).reduce((sum, hit) => sum + hit.value, 0);
    // Le principal ennemi du secteur : la faction ennemie connue la plus
    // forte à portée ; son engagement : la part de sa force connue qui y est.
    const byFaction = new Map();
    for (const enemy of view.known) {
      const entry = byFaction.get(enemy.faction) ?? { here: 0, total: 0 };
      const value = unitValue(CONTENT, enemy);
      entry.total += value;
      if (near(enemy, sector)) entry.here += value;
      byFaction.set(enemy.faction, entry);
    }
    let enemy = null;
    for (const [faction, entry] of byFaction) if (entry.here > 0 && (enemy === null || entry.here > enemy.here)) enemy = { faction, ...entry };
    const anchor = sector.anchors[0];
    return {
      turn,
      faction: factionId,
      sector: sector.key,
      name: `${t(`zone.${anchor.type}.name`)} en ${cell(anchor.x, anchor.y)}`,
      cover: signals.forces,
      threats,
      units: here.length,
      saturation: here.length === 0 ? 0 : idle / here.length,
      calm: since === undefined ? turn : turn - since,
      exchange: taken === 0 ? (dealt > 0 ? Infinity : 0) : dealt / taken,
      engaged: enemy === null || enemy.total === 0 ? null : enemy.here / enemy.total,
      enemy: enemy?.faction ?? null,
      dispersion,
    };
  });
}

// --- Le bilan ---------------------------------------------------------------

const percent = (value) => `${Math.round(value * 100)} %`;
const ratio = (value) => (value === Infinity ? "sans perte" : value.toLocaleString("fr-FR", { maximumFractionDigits: 1 }));
const greens = (row) => (row.threats > 0 ? [] : SIGNS.filter((sign) => green[sign](row)));
const rowText = (row) =>
  `couverture ${percent(row.cover)}, ${row.threats > 0 ? `${row.threats} ${row.threats > 1 ? "zones menacées" : "zone menacée"}` : "rien de menacé"}, saturation ${percent(row.saturation)} (${row.units} ${row.units > 1 ? "unités" : "unité"}), calme ${row.calm} ${row.calm > 1 ? "tours" : "tour"}, échange ${ratio(row.exchange)}, ${row.engaged === null ? "aucun ennemi principal" : `${row.enemy} engagé ici à ${percent(row.engaged)}`}`;

function report(id) {
  for (const fog of fogs) {
    for (const income of incomes) {
      const { rows, takes } = play(id, fog, income);
      console.log(`\n== ${id}, ${fog ? "brouillard" : "sans brouillard"}, revenu ${income}, ${turns} tours au plus`);
      if (verbose) {
        for (const row of rows) console.log(`- tour ${row.turn}, ${row.faction}, secteur ${row.name} : ${rowText(row)} ; signes au vert : ${greens(row).length}.`);
      }
      if (rows.length === 0) {
        console.log("Aucun secteur disputé.");
        continue;
      }
      // La dispersion : un relevé par faction et par tour.
      const turnsRead = new Map(rows.map((row) => [`${row.faction}@${row.turn}`, row.dispersion]));
      const dispersions = [...turnsRead.values()];
      console.log(`Dispersion : armée à portée de son secteur le plus disputé, en moyenne ${percent(dispersions.reduce((sum, value) => sum + value, 0) / dispersions.length)} (${dispersions.length} tours de faction).`);
      console.log(`Secteurs disputés relevés : ${rows.length} (faction × secteur × tour) ; avec une zone menacée : ${percent(rows.filter((row) => row.threats > 0).length / rows.length)}.`);
      console.log("Chaque signe au vert, hors secteurs menacés :");
      const calm = rows.filter((row) => row.threats === 0);
      for (const sign of SIGNS) console.log(`- ${SIGN_NAMES[sign]} : ${calm.length === 0 ? "—" : percent(calm.filter((row) => green[sign](row)).length / calm.length)}.`);
      // Ce qui suit : une zone ennemie du secteur prise par la faction d'ici
      // AFTER tours.
      const followed = (row) => takes.some((take) => take.faction === row.faction && take.sector === row.sector && take.turn >= row.turn && take.turn < row.turn + AFTER);
      console.log(`Signes au vert à la fois, et la part suivie d'une zone ennemie prise dans le secteur d'ici ${AFTER} tours :`);
      for (let count = 0; count <= SIGNS.length; count += 1) {
        const group = rows.filter((row) => greens(row).length === count && (count > 0 || row.threats === 0));
        if (group.length > 0) console.log(`- ${count} : ${group.length} relevés, suivis d'une prise ${percent(group.filter(followed).length / group.length)}.`);
      }
      const blocked = rows.filter((row) => row.threats > 0);
      if (blocked.length > 0) console.log(`- menacés : ${blocked.length} relevés, suivis d'une prise ${percent(blocked.filter(followed).length / blocked.length)}.`);
      console.log(takes.length === 0 ? "Aucune zone ennemie prise." : "Zones ennemies prises, et les signes de leur secteur quand la capture a commencé :");
      for (const take of takes) {
        const before = rows.find((row) => row.faction === take.faction && row.sector === take.sector && row.turn === take.started);
        console.log(`- tour ${take.turn}, ${take.faction} prend ${take.zone} : ${before === undefined ? "secteur non disputé" : `${rowText(before)} ; dispersion ${percent(before.dispersion)}`}.`);
      }
    }
  }
}

console.log(`Réglages : ${describeOverrides(overrides)}.`);
console.log(`Brouillard : ${fogs.map((fog) => (fog ? "avec" : "sans")).join(" et ")} ; revenu de base : ${incomes.join(", ")} ; ${turns} tours au plus.`);
withTuning(TUNING, overrides, () => maps.forEach(report));
