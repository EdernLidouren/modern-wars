// Vérifications de l'IA — domaine « ai ». Les tours des factions de
// l'ordinateur (ai/index.js) : chacune joue ses gestes (ai/turn.js), puis
// finit son tour, jusqu'à une faction au clavier. Puis ce qu'elle pense :
// la valeur des unités et le poids des menaces (ai/forces.js), les portées
// en tours (ai/reach.js), la perception (ai/perception.js), les objectifs
// (ai/objectives.js), l'affectation (ai/assign.js), le déplacement
// (ai/move.js), l'attaque (ai/attack.js), la mémoire (ai/memory.js), le
// recrutement (ai/recruit.js, sur le contenu du jeu : son tableau des
// groupes en dépend), le tour joué (ai/turn.js) et le journal
// (ai/journal.js). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js ai`).
// Domaine autonome, comme ceux du core : il construit son propre contenu.

import { playComputerTurns, aiJournal } from "../index.js";
import { unitValue, threatLevel, dangersOf, groupsOf } from "../forces.js";
import { reachField, turnsAt, turnsNear, strikeTurns, pathTo } from "../reach.js";
import { perceive, depthOf } from "../perception.js";
import { objectivesOf, zoneWorth, balance, siegeObjectives, siegeDamage, siegeFall, sneakObjectives, seizeOf } from "../objectives.js";
import { TUNING, withFactors } from "../tuning.js";
import { postureOf, wantedPosture, sectorPostures, sectorObjectives, shiftOf, effectsOf } from "../posture.js";
import { sectorsOf } from "../../core/sectors.js";
import { ANALYSIS } from "../../config/analysis.js";
import { AXES, temperOf, temperFactors } from "../temper.js";
import { throws } from "../../lib/check.js";
import { TEMPERS } from "../../config/tempers.js";
import { assignmentsOf, planOf, escortRank, around } from "../assign.js";
import { destinationOf } from "../move.js";
import { playFactionTurn } from "../turn.js";
import { bestAttack, alertBonus, strikeDamages, focusBonus, zoneValue } from "../attack.js";
import { readMemory, updateMemory, emptyMemory, objectiveKey, MEMORY_VERSION } from "../memory.js";
import { thinkOf, journalLines, actionLines } from "../journal.js";
import { frontsOf, frontsView, axisOf, pushOf } from "../fronts.js";
import { gameFromMap } from "../../core/setup.js";
import { validateGameState } from "../../core/game.js";
import { endTurn, writeNotes } from "../../core/turn.js";
import { unitById, zoneAt } from "../../core/game.js";
import { distance } from "../../core/combat.js";
import { reachableCells } from "../../core/movement.js";
import { validateContent } from "../../core/content.js";
import { RULES } from "../../config/rules.js";
import { CONTENT } from "../../data/content/index.js";
import { needsOf, recruitTurn, gapsOf, vacanciesOf, fitOf, reserveOf, delaysSaving, siegesOpen } from "../recruit.js";
import { recruitUnit } from "../../core/turn.js";
import { clearCells, threatsOn, shieldsOf } from "../clear.js";
import { snatchOf } from "../snatch.js";
import { squadsOf } from "../squads.js";
import { answersTo, lackOf, answerShare, lackWith, wantsAnswer } from "../answer.js";
import { supplyNeed, stranded, supplyCells, supplyGoal, isSupplier, supplyTarget } from "../supply.js";

// Le temps de `play`, les réglages de `patch` posés sur `table` (une
// section de TUNING), remis ensuite.
function patched(table, patch, play) {
  const saved = { ...table };
  Object.assign(table, patch);
  try {
    return play();
  } finally {
    Object.assign(table, saved);
  }
}
// Sans capture discrète jouée : pour vérifier les captures en formation,
// qu'elle prendrait sinon (un capteur seul, rien autour).
const noSneak = (play) => patched(TUNING.sneak, { play: false }, play);
// Sans avant-garde : pour vérifier la marche de front, celle d'une capture
// de zone neutre ou d'une destruction, sur le QG ennemi.
const noVanguard = (play) => patched(TUNING.vanguard, { play: false }, play);
// Sans le minimum de recrutement (TUNING.recruit.floor) : pour vérifier
// la décision d'épargner, à laquelle il ajoute sinon une infanterie.
const noFloor = (play) => patched(TUNING.recruit, { floor: null }, play);
// Sans la poussée (TUNING.axis.play) : pour vérifier l'affectation seule,
// dont elle reprend le surplus.
const noPush = (play) => patched(TUNING.axis, { play: false }, play);

const content = validateContent({
  factions: { red: {}, blue: {}, yellow: {} },
  teams: {},
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: { plain: { moveCosts: { foot: 1 }, cover: 0 } },
  zones: {},
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Une plaine de 4 sur 2, un soldat par faction sur la première ligne ;
// `controllers` : le pilote de chaque faction, rouge, bleu, jaune.
function game(controllers) {
  const factions = controllers.map(() => ({}));
  return gameFromMap(
    {
      terrain: [Array(4).fill("plain"), Array(4).fill("plain")],
      factions,
      units: factions.map((_, i) => ({ type: "grunt", faction: i + 1, x: i, y: 0 })),
    },
    content,
    { factions: controllers.map((controller, i) => ({ color: ["red", "blue", "yellow"][i], controller, team: null })), fog: false, baseIncome: 100 }
  );
}

// Le contenu de la réflexion : un fantassin qui capture et craint le char
// (critique), un char, un canon qui tire à distance sans bouger et craint
// le char (sérieux), une épave sans arme ; des rochers que les chenilles ne
// passent pas, un bois qui couvre et cache, une haie qui couvre seulement ;
// un fort (QG), une ville, un camp qui recrute et répare, un dépôt qui
// répare.
const thinking = validateContent({
  factions: { red: {}, blue: {} },
  teams: {},
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: {
    field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 },
    rock: { moveCosts: { foot: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, tread: 1 }, cover: 30, conceals: true },
    hedge: { moveCosts: { foot: 1, tread: 1 }, cover: 30 },
  },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 50 },
    keep: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 100, headquarters: true, fallback: "town" },
    camp: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"], repairs: ["troop", "armor"] },
    depot: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 50, repairs: ["troop", "armor"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50, armor: 10 } },
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 60, armor: 50 } },
    howitzer: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50, armor: 40 } },
  },
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, capture: true, cost: 100, weapons: { secondary: "rifle" }, threats: { critical: ["tank"] } },
    tank: { class: "armor", locomotion: "tread", movement: 4, cost: 500, weapons: { secondary: "cannon" } },
    gun: { class: "armor", locomotion: "tread", movement: 3, cost: 400, weapons: { secondary: "howitzer" }, threats: { serious: ["tank"] } },
    wreck: { class: "armor", locomotion: "tread", movement: 1, cost: 50 },
  },
});

// Une plaine de 12 sur 3 : le fort rouge en (0, 1), le bleu en (11, 1),
// d'autres zones et unités au choix ; `rocks` : des cases de rochers ;
// `ground` : d'autres sols, { "x,y": terrain }.
function field({ units = [], zones = [], rocks = [], ground = {}, fog = false, controllers = ["human", "computer"] } = {}) {
  const terrain = Array.from({ length: 3 }, (_, y) =>
    Array.from({ length: 12 }, (_, x) => ground[`${x},${y}`] ?? (rocks.some((rock) => rock.x === x && rock.y === y) ? "rock" : "field"))
  );
  return gameFromMap(
    { terrain, factions: [{}, {}], units, zones: [{ type: "keep", x: 0, y: 1, faction: 1 }, { type: "keep", x: 11, y: 1, faction: 2 }, ...zones] },
    thinking,
    { factions: [{ color: "red", controller: controllers[0], team: null }, { color: "blue", controller: controllers[1], team: null }], fog, baseIncome: 100 }
  );
}

// Les couches de l'IA se vérifient sous la posture équilibrée, celle du
// réglage de ai/tuning.js ; les postures, à part (checkPostures).
export default function checkAi(run) {
  const force = TUNING.posture.force;
  TUNING.posture.force = "balanced";
  try {
    checkLayers(run);
    checkGarrison(run);
    checkSupply(run);
  } finally {
    TUNING.posture.force = force;
  }
  checkPostures(run);
  checkSectors(run);
  checkTemper(run);
}

// Le réapprovisionnement (ai/supply.js), sur le contenu du jeu : une
// plaine de 10 sur 3, le QG rouge en (0, 1), le bleu en (9, 1), une base
// rouge en (1, 1), une ville rouge en (5, 2), un fantassin bleu en (9, 0) ;
// rouge joue, à l'ordinateur. `units` : les siennes, chacune avec `ammo`
// si on la veut autre que pleine.
function checkSupply(run) {
  const depot = (units) => {
    const state = gameFromMap(
      {
        terrain: Array.from({ length: 3 }, () => Array(10).fill("plain")),
        factions: [{}, {}],
        units: [{ type: "infantry", faction: 2, x: 9, y: 0 }, ...units.map(({ type, x, y }) => ({ type, faction: 1, x, y }))],
        zones: [
          { type: "headquarters", x: 0, y: 1, faction: 1 },
          { type: "headquarters", x: 9, y: 1, faction: 2 },
          { type: "base", x: 1, y: 1, faction: 1 },
          { type: "city", x: 5, y: 2, faction: 1 },
        ],
      },
      CONTENT,
      { factions: [{ color: "red", controller: "computer", team: null }, { color: "blue", controller: "human", team: null }], fog: false, baseIncome: 100 }
    );
    const ammo = new Map(units.map(({ x, y, ammo }) => [`${x},${y}`, ammo]));
    return { ...state, units: state.units.map((unit) => (ammo.get(`${unit.x},${unit.y}`) === undefined ? unit : { ...unit, ammo: ammo.get(`${unit.x},${unit.y}`) })) };
  };
  const red = (state) => state.units.find((unit) => unit.faction === "red");

  run.section("le réapprovisionnement : le besoin", () => {
    const need = (type, ammo) => supplyNeed(CONTENT, red(depot([{ type, x: 3, y: 0, ammo }])));
    run("pleine : aucun besoin", null, need("artillery", undefined));
    run("à 1 sur 6 (20 % au plus) : à court", "low", need("artillery", 1));
    run("à 2 sur 6 : aucun besoin", null, need("artillery", 2));
    run("à sec : critique", "critical", need("artillery", 0));
    run("sans munitions à manquer (le fantassin) : aucun besoin", null, need("infantry", undefined));
    run("à sec sans arme secondaire : elle ne peut plus rien", true, stranded(CONTENT, red(depot([{ type: "artillery", x: 3, y: 0, ammo: 0 }]))));
    run("à sec avec une arme secondaire : elle se bat encore", false, stranded(CONTENT, red(depot([{ type: "light_tank", x: 3, y: 0, ammo: 0 }]))));
  });

  run.section("le réapprovisionnement : les sources", () => {
    const alone = depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }]);
    const view = perceive(alone, CONTENT, "red");
    run.same(
      "ses zones qui servent sa classe, la base marquée parce qu'elle recrute",
      [{ x: 0, y: 1, recruits: false }, { x: 1, y: 1, recruits: true }, { x: 5, y: 2, recruits: false }],
      supplyCells(CONTENT, view, red(alone))
    );
    run.same("à sec : la plus proche, la ville, ce tour-ci", { goal: { x: 5, y: 2 }, turns: 1 }, supplyGoal(CONTENT, view, red(alone)));
    run.same("une source déjà prise par une autre : la suivante, le QG", { goal: { x: 0, y: 1 }, turns: 2 }, supplyGoal(CONTENT, view, red(alone), new Set([2 * 10 + 5])));
    // Un génie rouge en (8, 2) la sert aussi : les cases libres à côté de
    // lui, à 2 cases comme (7, 2), quand la ville est à 4.
    const engineer = depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }, { type: "engineer", x: 8, y: 2 }]);
    const engineerView = perceive(engineer, CONTENT, "red");
    run.same(
      "un génie : les cases libres à côté de lui comptent aussi",
      [{ x: 8, y: 1, recruits: false }, { x: 0, y: 1, recruits: false }, { x: 1, y: 1, recruits: true }, { x: 5, y: 2, recruits: false }, { x: 7, y: 2, recruits: false }, { x: 9, y: 2, recruits: false }].sort((a, b) => a.y - b.y || a.x - b.x),
      supplyCells(CONTENT, engineerView, red(engineer))
    );
    run.same("à égalité de tours, la moins chère : à côté du génie", { goal: { x: 8, y: 1 }, turns: 1 }, supplyGoal(CONTENT, engineerView, red(engineer)));
    // Une zone occupée ne la recevrait pas.
    const busy = depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }, { type: "infantry", x: 5, y: 2 }]);
    run("une zone occupée n'en est pas une", false, supplyCells(CONTENT, perceive(busy, CONTENT, "red"), red(busy)).some(({ x, y }) => x === 5 && y === 2));
  });

  run.section("le réapprovisionnement : l'affectation et le déplacement", () => {
    const roleOf = (state) => {
      const view = perceive(state, CONTENT, "red");
      return assignmentsOf(CONTENT, view, objectivesOf(CONTENT, view)).find((assignment) => assignment.unit.id === red(state).id);
    };
    const dry = roleOf(depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }]));
    run.same("à sec sans arme secondaire : elle va se réapprovisionner", { role: "resupply", goals: [{ x: 5, y: 2 }] }, { role: dry.role, goals: dry.goals });
    run("à sec avec une arme secondaire : elle garde un rôle de combat", true, roleOf(depot([{ type: "light_tank", x: 7, y: 0, ammo: 0 }])).role !== "resupply");
    const to = (state, goals, role = null) => destinationOf(state, CONTENT, red(state), goals, perceive(state, CONTENT, "red"), RULES, role);
    run.same("de loin, vers sa source", { x: 5, y: 2, reason: "resupply" }, to(depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }]), dry.goals, "resupply"));
    // En (3, 1), une ville à sa portée sur la route : à court, elle s'y
    // arrête ; pleine, elle avance.
    run.same("à court, une source à sa portée : elle s'y arrête en passant", { x: 5, y: 2, reason: "resupply" }, to(depot([{ type: "artillery", x: 3, y: 1, ammo: 1 }]), [{ x: 8, y: 0 }]));
    run.same("pleine : elle avance", "advance", to(depot([{ type: "artillery", x: 3, y: 1 }]), [{ x: 8, y: 0 }])?.reason);
    run("jamais sur une zone qui recrute, même à côté", true, (({ x, y }) => !(x === 1 && y === 1))(to(depot([{ type: "artillery", x: 1, y: 0, ammo: 1 }]), [{ x: 1, y: 2 }]) ?? { x: 1, y: 0 }));
    const played = playFactionTurn(depot([{ type: "artillery", x: 7, y: 0, ammo: 0 }]), CONTENT, RULES);
    const move = played.actions.find((action) => action.kind === "move" && action.unit.type === "artillery");
    run.same("au tour joué, le geste le dit", { to: { x: 5, y: 2 }, reason: "resupply" }, { to: move?.to, reason: move?.reason });
    run("le journal le dit", true, journalLines(CONTENT, played.thought).some((line) => line.includes("va se réapprovisionner")));
    run("le carnet ne le retient pas comme un objectif", undefined, updateMemory(played.state, CONTENT, "red", emptyMemory(), played.thought.assignments).assignments[move?.unit.id]);
  });

  run.section("le réapprovisionnement : le génie", () => {
    run.same("une unité de soutien : le génie, pas le croiseur ni l'artillerie", [true, false, false], ["engineer", "cruiser", "artillery"].map((type) => isSupplier(CONTENT, type)));
    const value = (unit) => unitValue(CONTENT, unit);
    const targetOf = (state, served) => {
      const view = perceive(state, CONTENT, "red");
      return supplyTarget(CONTENT, view, state.units.find((unit) => unit.type === "engineer"), value, served)?.unit.type ?? null;
    };
    // Un génie en (2, 0), une artillerie presque à sec en (6, 0), un tank
    // léger plein en (4, 0).
    const pair = depot([{ type: "engineer", x: 2, y: 0 }, { type: "artillery", x: 6, y: 0, ammo: 1 }, { type: "light_tank", x: 4, y: 0 }]);
    run("il sert la plus à court", "artillery", targetOf(pair));
    run("une unité déjà servie par un autre : la suivante, à suivre même pleine", "light_tank", targetOf(pair, new Set([pair.units.find((unit) => unit.type === "artillery").id])));
    run("pas une unité déjà sur une zone qui la sert", "light_tank", targetOf(depot([{ type: "engineer", x: 2, y: 0 }, { type: "artillery", x: 5, y: 2, ammo: 0 }, { type: "light_tank", x: 4, y: 0 }])));
    run("personne à servir : aucune cible", null, targetOf(depot([{ type: "engineer", x: 2, y: 0 }, { type: "infantry", x: 4, y: 0 }])));

    const view = perceive(pair, CONTENT, "red");
    const plan = assignmentsOf(CONTENT, view, objectivesOf(CONTENT, view));
    run.same("son rôle : le soutien, en dernier", { role: "supply", last: true }, { role: plan.at(-1).unit.type === "engineer" ? plan.at(-1).role : null, last: plan.at(-1).unit.type === "engineer" });
    // Une seconde infanterie bleue en (9, 2) : la partie ne finit pas avant
    // que le génie ne joue.
    const going = { ...pair, units: [...pair.units, { ...pair.units[0], id: 98, x: 9, y: 2 }] };
    const played = playFactionTurn(going, CONTENT, RULES);
    const engineer = played.state.units.find((unit) => unit.type === "engineer");
    const artillery = played.state.units.find((unit) => unit.type === "artillery");
    run("au tour joué, il finit à côté de l'artillerie, là où elle a fini", 1, distance(engineer, artillery));
    run("le journal le dit", true, journalLines(CONTENT, played.thought).some((line) => line.includes("soutien de")));

    // Un char lourd bleu en (8, 1) frappe autour de l'artillerie : le génie
    // ne s'y pose pas.
    const guarded = depot([{ type: "engineer", x: 2, y: 0 }, { type: "artillery", x: 6, y: 0, ammo: 1 }]);
    const heavy = { ...guarded, units: [...guarded.units, { ...guarded.units[0], id: 99, type: "heavy_tank", faction: "blue", x: 8, y: 1, ammo: 5 }] };
    const target = heavy.units.find((unit) => unit.type === "artillery");
    const to = (state) => destinationOf(state, CONTENT, state.units.find((unit) => unit.type === "engineer"), around(perceive(state, CONTENT, "red"), target), perceive(state, CONTENT, "red"), RULES, "supply");
    run("sans danger, il se pose à côté", 1, distance(to(guarded), target));
    run("sous le feu d'un char lourd, il reste en retrait", true, distance(to(heavy) ?? { x: 2, y: 0 }, target) > 1);
  });

  run.section("le réapprovisionnement : recruter le génie", () => {
    // Le QG rouge est la seule source loin de rien sur cette petite carte :
    // `far` à 1, seule une unité déjà sur sa source compte comme proche.
    const supplyOf = (units) =>
      withFactors({ recruit: { supply: { far: 0.5 } } }, () => {
        const state = depot(units);
        const view = perceive(state, CONTENT, "red");
        return needsOf(CONTENT, view, objectivesOf(CONTENT, view), state.units.filter((unit) => unit.faction === "red"), ["engineer"]).get("engineer").supply;
      });
    run("une armée pleine : aucun besoin", 0, supplyOf([{ type: "artillery", x: 8, y: 2 }]));
    const dry = supplyOf([{ type: "artillery", x: 8, y: 2, ammo: 0 }]);
    run("une armée à sec : un besoin", true, dry > 0);
    run("un génie déjà là : moins", true, supplyOf([{ type: "artillery", x: 8, y: 2, ammo: 0 }, { type: "engineer", x: 2, y: 0 }]) < dry);
    // Au recrutement, sans besoin, il n'est jamais un achat par défaut.
    const state = depot([{ type: "artillery", x: 8, y: 2 }]);
    const view = perceive(state, CONTENT, "red");
    const offered = recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type));
    run("sans besoin, il ne se recrute pas", false, offered.actions.some((action) => action.type === "engineer"));
  });
}

// Joue `play()` avec ces réglages du recrutement (TUNING.recruit), posés le
// temps de l'appel, puis rétablit ceux du fichier.
function withRecruit(patch, play) {
  const saved = Object.fromEntries(Object.keys(patch).map((key) => [key, TUNING.recruit[key]]));
  Object.assign(TUNING.recruit, patch);
  try {
    return play();
  } finally {
    Object.assign(TUNING.recruit, saved);
  }
}

// Joue `play()` sous le tempérament `temper` ({ <axe>: pôle }), puis
// rétablit celui du fichier.
function withTemper(temper, play) {
  const kept = { ...TUNING.temper };
  Object.assign(TUNING.temper, temper);
  try {
    return play();
  } finally {
    Object.assign(TUNING.temper, kept);
  }
}

function checkTemper(run) {
  run.section("le tempérament", () => {
    const state = field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }], controllers: ["computer", "human"] });
    const profiled = (temper) => ({ ...state, factions: state.factions.map((faction) => (faction.id === "red" ? { ...faction, temper } : faction)) });
    const neutral = { profile: "balanced", risk: null, target: null, footing: null, pace: null };
    run.same("équilibré : neutre sur chaque axe", neutral, temperOf(state, "red"));
    run.same("neutre : aucun facteur", {}, temperFactors(neutral));
    run.same("le profil de la faction, ses pôles", { profile: "bastion", risk: "cautious", target: null, footing: "warden", pace: "methodical" }, temperOf(profiled("bastion"), "red"));
    run.same("un axe imposé l'emporte sur le profil", { profile: "bastion", risk: "bold", target: null, footing: "warden", pace: "methodical" }, withTemper({ risk: "bold" }, () => temperOf(profiled("bastion"), "red")));
    run("un profil imposé l'emporte sur celui de la faction", "predator", withTemper({ profile: "predator" }, () => temperOf(profiled("bastion"), "red")).profile);
    run("un pôle inconnu : une erreur claire", true, throws(() => withTemper({ risk: "reckless" }, () => temperOf(state, "red"))));
    run("un profil inconnu aussi", true, throws(() => withTemper({ profile: "furious" }, () => temperOf(state, "red"))));
    run.same("chaque profil du jeu a ses pôles", TEMPERS.profiles, Object.keys(TUNING.profiles));
    run.same("un pôle, ses facteurs", { weights: { capture: 1.3, destroy: 0.8 }, recruit: { doctrine: { capture: 1.2 } } }, temperFactors({ ...neutral, target: "conqueror" }));
    const both = temperFactors({ ...neutral, risk: "cautious", pace: "impetuous" });
    run.same(
      "deux pôles qui touchent le même réglage : leurs facteurs multipliés",
      TUNING.tempers.risk.cautious.posture.behind.enter * TUNING.tempers.pace.impetuous.posture.hold,
      both.posture.behind.enter * both.posture.hold
    );

    // Les seuils des postures restent dans l'ordre, quel que soit le risque.
    for (const risk of [null, ...Object.keys(TUNING.tempers.risk)]) {
      const order = withFactors(temperFactors({ ...neutral, risk }), () => {
        const { behind, ahead } = TUNING.posture;
        return behind.enter < behind.leave && behind.leave < ahead.leave && ahead.leave < ahead.enter;
      });
      run(`risque ${risk ?? "neutre"} : les seuils des postures restent dans l'ordre`, true, order);
    }
    const signals = { forces: 0.45, zones: 0.45, standing: 0.45, neutral: 0, ratio: 1 };
    const postureUnder = (risk) => withFactors(temperFactors({ ...neutral, risk }), () => wantedPosture(signals, null, 10));
    run("à 45 %, l'IA neutre reste équilibrée", "balanced", postureUnder(null));
    run("la prudente se met déjà en défense", "defensive", postureUnder("cautious"));

    // Le tour pense et joue sous son tempérament, et le journal le dit.
    const played = playFactionTurn(profiled("predator"), thinking, RULES);
    run.same("le tour joue le profil de sa faction", { profile: "predator", risk: "bold", target: "hunter", footing: null, pace: "impetuous" }, played.thought.temper);
    run("le journal le dit", true, journalLines(thinking, played.thought).includes("Tempérament : prédateur (téméraire, chasseur, impétueux)."));
    run("le tour fini, les réglages sont revenus", 0.75, TUNING.opposition);
    run.same("les axes, dans l'ordre", ["risk", "target", "footing", "pace"], AXES);
  });
}

// Les secteurs se lisent sur la locomotion `foot` du contenu de la
// réflexion, ou `tread`, que les rochers arrêtent (`locomotion`).
function withSectors(locomotion, play) {
  const kept = ANALYSIS.sectors.locomotion;
  ANALYSIS.sectors.locomotion = locomotion;
  try {
    return play();
  } finally {
    ANALYSIS.sectors.locomotion = kept;
  }
}

function checkSectors(run) {
  run.section("les secteurs", () => {
    const keys = (state) => sectorsOf(state, thinking).sectors.map((sector) => sector.key);
    const plain = field({ zones: [{ type: "town", x: 6, y: 0 }] });
    withSectors("foot", () => {
      const { sectors, at } = sectorsOf(plain, thinking);
      run.same("un secteur autour de chaque fort", ["0,1", "11,1"], sectors.map((sector) => sector.key));
      run("une case va au fort le plus proche", "0,1", at(5, 1).key);
      run("de l'autre côté, à l'autre", "11,1", at(6, 1).key);
      run.same("une zone aussi", ["town", "keep"], sectors[1].zones.map((zone) => zone.type));
      const near = field({ zones: [{ type: "keep", x: 2, y: 1, faction: 1 }] });
      run.same("deux forts proches ancrent un même secteur", ["0,1", "11,1"], keys(near));
      run("ses deux ancres", 2, sectorsOf(near, thinking).sectors[0].anchors.length);
    });
    const walls = [0, 1, 2].flatMap((y) => [{ x: 4, y }, { x: 7, y }]);
    const island = field({ zones: [{ type: "town", x: 5, y: 1 }], rocks: walls });
    run.same("pour les chenilles, la ville entre deux murs de rochers fait son propre secteur", ["0,1", "5,1", "11,1"], withSectors("tread", () => keys(island)));
    run.same("pas pour l'infanterie, qui les franchit", ["0,1", "11,1"], withSectors("foot", () => keys(island)));

    // Les postures des secteurs.
    withSectors("foot", () => {
      const postures = (state, memory = emptyMemory(), turn = 5) => {
        const view = { ...perceive(state, thinking, "red"), turn, memory };
        return sectorPostures(thinking, view, postureOf(thinking, view));
      };
      const front = field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }] });
      const [home, away] = postures(front);
      run("fort chez moi, agressive", "aggressive", home.name);
      run.same("ses signaux : les forces qui peuvent y venir", true, home.signals.mine > home.signals.theirs && home.signals.theirs > 0);
      run("chez l'ennemi aussi, si j'y viens en force", false, away.inherited);
      const lone = field({ units: [{ type: "grunt", faction: 2, x: 9, y: 1 }], zones: [{ type: "keep", x: 11, y: 2, faction: 2 }] });
      run("un secteur où je n'ai rien : la posture d'ensemble", true, postures(lone)[1].inherited);
      const outnumbered = field({
        units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, ...[0, 1, 2].flatMap((y) => [{ type: "tank", faction: 2, x: 10, y }, { type: "tank", faction: 2, x: 9, y }])],
      });
      const [besieged, far] = postures(outnumbered, emptyMemory(), 10);
      run("bien plus faible chez moi : acculée", "cornered", besieged.name);
      run("ailleurs, défensive seulement : acculée, c'est la survie de la faction", "defensive", far.name);
      const remembered = postures(front, { ...emptyMemory(), sectors: { "0,1": { name: "expansion", since: 4 } } });
      run("la posture d'un secteur tient, comme celle d'ensemble", "expansion", remembered[0].name);

      // Chaque objectif sous la posture de son secteur.
      const shifted = withFactors(effectsOf({ name: "aggressive" }), () => withFactors(shiftOf("aggressive", "defensive"), () => [TUNING.weights.defend, TUNING.territory]));
      const defensive = withFactors(effectsOf({ name: "defensive" }), () => [TUNING.weights.defend, TUNING.territory]);
      run("d'une posture à l'autre : ses facteurs par-dessus donnent ceux de l'autre", true, shifted.every((value, i) => Math.abs(value - defensive[i]) < 1e-9));
      run.same("d'une posture à elle-même : aucun", {}, shiftOf("expansion", "expansion"));
      const view = { ...perceive(outnumbered, thinking, "red"), turn: 10, memory: emptyMemory() };
      const global = postureOf(thinking, view);
      const sectors = sectorPostures(thinking, view, global);
      const objectives = withFactors(effectsOf(global), () => sectorObjectives(thinking, view, global, sectors));
      const alone = (name) => withFactors(effectsOf({ name }), () => objectivesOf(thinking, view));
      run("un objectif de chaque secteur", true, objectives.some((objective) => objective.sector === "0,1") && objectives.some((objective) => objective.sector === "11,1"));
      run(
        "chacun noté sous la posture de son secteur",
        true,
        objectives.every((objective) => {
          const twin = alone(objective.stance).find((other) => objectiveKey(other) === objectiveKey(objective));
          return objective.stance === sectors.find((entry) => entry.sector.key === objective.sector).name && Math.abs(twin.score - objective.score) < 1e-6;
        })
      );
      run("ses facteurs, pour sa formation et ses déplacements", true, objectives.every((objective) => typeof objective.shift === "object"));
      TUNING.sectors.play = false;
      try {
        run("sans les secteurs, tous sous la posture d'ensemble", true, withFactors(effectsOf(global), () => sectorObjectives(thinking, view, global, sectors)).every((objective) => objective.stance === global.name));
      } finally {
        TUNING.sectors.play = true;
      }

      const played = playFactionTurn(field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }], controllers: ["computer", "human"] }), thinking, RULES);
      const noted = readMemory(played.state, thinking, "red");
      run.same("le carnet retient celle de chaque secteur où elle joue", played.thought.sectors.filter((entry) => !entry.inherited).map((entry) => entry.sector.key), Object.keys(noted.sectors));
      run.same("un carnet à la clé de secteur abîmée : oublié", emptyMemory(), readMemory(writeNotes(played.state, { ...noted, sectors: { nord: { name: "balanced", since: 1 } } }).state, thinking, "red"));
      run("le journal les dit", true, journalLines(thinking, played.thought).includes("Secteurs :"));
    });
  });
}

function checkPostures(run) {
  run.section("les postures", () => {
    const factors = { territory: 2, recruit: { doctrine: { capture: 3 } } };
    const inside = withFactors(factors, () => [TUNING.territory, TUNING.recruit.doctrine.capture]);
    run.same("des facteurs posés le temps du jeu", [0.5 * 2, 0.25 * 3], inside);
    run.same("puis retirés", [0.5, 0.25], [TUNING.territory, TUNING.recruit.doctrine.capture]);
    try {
      withFactors(factors, () => {
        throw new Error("au milieu");
      });
    } catch {
      // L'erreur importe peu : les réglages doivent être revenus.
    }
    run("retirés même sur une erreur", 0.5, TUNING.territory);

    const signals = (over) => ({ forces: 0.5, zones: 0.5, standing: 0.5, neutral: 0, ratio: 1, ...over });
    run("à parts égales : équilibrée", "balanced", wantedPosture(signals(), null, 10));
    run("beaucoup de zones neutres à portée : expansion", "expansion", wantedPosture(signals({ neutral: 0.5 }), null, 1));
    run("devant : agressive", "aggressive", wantedPosture(signals({ standing: 0.7 }), null, 10));
    run("derrière : défensive, même avec des zones à prendre", "defensive", wantedPosture(signals({ standing: 0.3, neutral: 0.5 }), null, 10));
    run("à peine remontée, elle reste en défense (l'écart des seuils)", "defensive", wantedPosture(signals({ standing: 0.45 }), "defensive", 10));
    run("sans y être, à 0,45 : équilibrée", "balanced", wantedPosture(signals({ standing: 0.45 }), null, 10));
    run("trois fois plus d'ennemis : acculée", "cornered", wantedPosture(signals({ ratio: 3.5 }), null, 10));
    run("mais pas dans les premiers tours", "balanced", wantedPosture(signals({ ratio: 3.5 }), null, 3));

    // Le carnet : la posture tient, sauf pour se défendre.
    const state = field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }] });
    const viewWith = (posture, turn) => ({ ...perceive(state, thinking, "red"), turn, memory: { ...emptyMemory(), posture } });
    const fresh = postureOf(thinking, viewWith(null, 5));
    run.same("sans carnet : celle que la situation demande, depuis ce tour", { name: "aggressive", since: 5 }, { name: fresh.name, since: fresh.since });
    run("une posture prise il y a un tour tient encore", "expansion", postureOf(thinking, viewWith({ name: "expansion", since: 4 }, 5)).name);
    run("au bout de son temps, elle change", "aggressive", postureOf(thinking, viewWith({ name: "expansion", since: 2 }, 5)).name);
    const behind = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "tank", faction: 2, x: 9, y: 1 }, { type: "tank", faction: 2, x: 9, y: 0 }] });
    const urgent = postureOf(thinking, { ...perceive(behind, thinking, "red"), turn: 5, memory: { ...emptyMemory(), posture: { name: "aggressive", since: 4 } } });
    run("se mettre en défense n'attend pas", "defensive", urgent.name);
    TUNING.posture.force = "cornered";
    try {
      run.same("une posture forcée l'emporte", { name: "cornered", forced: true }, (({ name, forced }) => ({ name, forced }))(postureOf(thinking, viewWith(null, 5))));
    } finally {
      TUNING.posture.force = null;
    }

    // Ses effets, et ce que le tour en retient.
    const towns = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }], zones: [{ type: "town", x: 6, y: 0 }] });
    const townView = perceive(towns, thinking, "red");
    const captureScore = () => objectivesOf(thinking, townView).find((objective) => objective.kind === "capture" && objective.x === 6).score;
    run("en expansion, une capture lointaine vaut plus", true, withFactors(TUNING.posture.effects.expansion, captureScore) > captureScore());
    run("en défense, moins", true, withFactors(TUNING.posture.effects.defensive, captureScore) < captureScore());
    const played = playFactionTurn(field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 1 }], controllers: ["computer", "human"] }), thinking, RULES);
    run.same("le carnet retient la posture", { name: played.thought.posture.name, since: 1 }, readMemory(played.state, thinking, "red").posture);
    run("le journal la dit", true, journalLines(thinking, played.thought).some((line) => line.startsWith("Posture : agressive, depuis ce tour.")));
  });
}

// Joue `play()` avec TUNING.garrison complété de `patch` (les types de zone
// et d'unité du contenu de la réflexion n'y sont pas), puis le rétablit.
function withGarrison(patch, play) {
  const saved = { ...TUNING.garrison };
  Object.assign(TUNING.garrison, patch);
  try {
    return play();
  } finally {
    for (const key of Object.keys(TUNING.garrison)) delete TUNING.garrison[key];
    Object.assign(TUNING.garrison, saved);
  }
}

function checkGarrison(run) {
  run.section("le front", () => {
    const view = perceive(field(), thinking, "red");
    run("profondeur de ma base : 0", 0, depthOf(view, { x: 0, y: 1 }));
    run("profondeur de la sienne : 1", 1, depthOf(view, { x: 11, y: 1 }));
    run("entre les deux : ma distance sur la somme des deux", 5 / 11, depthOf(view, { x: 5, y: 1 }));
  });

  run.section("la garnison", () => {
    run.same("chaque type de zone du jeu a son importance", Object.keys(CONTENT.zones).sort(), Object.keys(TUNING.garrison.importance).sort());
    run.same("les gardes fixes sont des unités du jeu", [], TUNING.garrison.keepers.filter((type) => CONTENT.units[type] === undefined));
    run.same("les patrouilles aussi", [], TUNING.garrison.patrols.filter((type) => CONTENT.units[type] === undefined));
    const importance = { keep: 1, town: 0.5, camp: 1 };
    const towns = [{ type: "town", x: 2, y: 0, faction: 1 }, { type: "town", x: 8, y: 0, faction: 1 }, { type: "depot", x: 4, y: 2, faction: 1 }];
    const quiet = field({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }], zones: towns });
    const objectives = withGarrison({ importance }, () => objectivesOf(thinking, perceive(quiet, thinking, "red")));
    const garrison = (x, y) => objectives.find((objective) => objective.kind === "defend" && objective.x === x && objective.y === y);
    const { value } = TUNING.garrison;
    run.same("sans ennemi autour, mon QG mérite une garnison, à sa note entière", { score: value, attackers: 0 }, { score: garrison(0, 1).score, attackers: garrison(0, 1).attackers.length });
    run("une ville vaut moins que le QG (son importance)", true, garrison(2, 0).score < garrison(0, 1).score);
    run("une ville près de chez moi vaut plus qu'une ville au front (sa profondeur)", true, garrison(2, 0).score > garrison(8, 0).score);
    run("la note : valeur × importance × (1 - profondeur)", value * 0.5 * (1 - 3 / 13), garrison(2, 0).score);
    run("un type sans importance : pas de garnison", undefined, garrison(4, 2));

    // Un canon fait pour garder, un char qui ne l'est pas, à un tour du QG.
    const keep = { importance, keepers: ["gun"] };
    const two = field({ units: [{ type: "tank", faction: 1, x: 3, y: 1 }, { type: "gun", faction: 1, x: 2, y: 2 }] });
    const plan = (state, patch) => withGarrison({ ...keep, ...patch }, () => thinkOf(state, thinking, "red", RULES));
    const roleOf = (thought, id) => thought.assignments.find((assignment) => assignment.unit.id === id);
    const both = plan(two, { share: 1 });
    run.same("celui qui est fait pour garder tient le QG", { role: "defend", goal: { x: 0, y: 1 } }, { role: roleOf(both, 2).role, goal: roleOf(both, 2).goals[0] });
    const tight = plan(two, { share: 0.5 });
    run("la part de l'armée permise : le canon seul (400 sur 450)", "defend", roleOf(tight, 2).role);
    run("le char n'y tient plus, ni ne la soutient", true, roleOf(tight, 1).role !== "defend" && !(roleOf(tight, 1).role === "support" && roleOf(tight, 1).objective.kind === "defend"));
    run("sans part permise : aucune garnison", false, plan(two, { share: 0 }).assignments.some((assignment) => assignment.role === "defend"));
    run("le journal la dit", true, journalLines(thinking, both).some((line) => /^\d+\. Garnison : keep red en 0,1 : 300\. Importance 100 %, profondeur 0 %\.$/.test(line)));
    run("et sa formation", true, journalLines(thinking, both).some((line) => line.startsWith("- Garnison, objectif")));

    // Un fantassin bleu à deux tours du QG : la garnison devient sa garde,
    // le même objectif, sous la même clé.
    const threatened = field({ units: [{ type: "gun", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 4, y: 0 }] });
    const guarded = plan(threatened, { share: 1 });
    const guard = guarded.objectives.find((objective) => objective.kind === "defend" && objective.x === 0);
    run.same("menacée, la garnison est une garde, au moins à sa note", { key: "defend:0,1", attackers: 1, above: true }, { key: objectiveKey(guard), attackers: guard.attackers.length, above: guard.score >= value });
    run("la garde ne compte pas dans la part permise", "defend", roleOf(plan(threatened, { share: 0 }), 1).role);
  });

  run.section("la patrouille", () => {
    // Un char qui patrouille (vision 1, mouvement 4) garde le fort rouge, dans
    // le brouillard. Le fort voit autour de lui, le char autour de sa case.
    const patrol = { importance: { keep: 1 }, keepers: [], patrols: ["tank"], share: 1 };
    const think = (state) => withGarrison(patrol, () => thinkOf(state, thinking, "red", RULES));
    const fogged = (x) => field({ units: [{ type: "tank", faction: 1, x, y: 1 }], fog: true });
    const first = think(fogged(1)).assignments[0];
    run.same(
      "dans le brouillard, elle prend le poste le plus proche d'où elle voit le plus de cases que rien ne voit",
      { role: "defend", patrol: true, goals: [{ x: 4, y: 1 }] },
      { role: first.role, patrol: first.patrol, goals: first.goals }
    );
    run.same("à son poste, elle va voir ailleurs : elle tourne", [{ x: 2, y: 0 }], think(fogged(4)).assignments[0].goals);
    const clear = withGarrison(patrol, () => thinkOf(field({ units: [{ type: "tank", faction: 1, x: 1, y: 1 }] }), thinking, "red", RULES)).assignments[0];
    run.same("sans brouillard, elle se pose sur la zone", { patrol: undefined, goals: [{ x: 0, y: 1 }] }, { patrol: clear.patrol, goals: clear.goals });
    run("le journal le dit", true, journalLines(thinking, think(fogged(1))).some((line) => line.includes(": garde en patrouille, poste en 4,1, objectif")));
  });

  run.section("éclairer d'abord, frapper ensuite", () => {
    // Dans le brouillard, un fantassin bleu en (5, 1), que personne ne voit ;
    // un canon rouge en (3, 1), qui le frapperait (de 2 à 3 pas) s'il le
    // voyait, et un char qui patrouille autour du fort : il part d'abord, le
    // révèle, et le canon tire.
    const patrol = { importance: { keep: 1 }, keepers: [], patrols: ["tank"], share: 1 };
    const st = field({ units: [{ type: "tank", faction: 1, x: 1, y: 1 }, { type: "gun", faction: 1, x: 3, y: 1 }, { type: "grunt", faction: 2, x: 5, y: 1 }], fog: true });
    const play = (scoutFirst) =>
      withGarrison(patrol, () => {
        const saved = TUNING.scoutFirst;
        TUNING.scoutFirst = scoutFirst;
        try {
          return playFactionTurn(st, thinking, RULES);
        } finally {
          TUNING.scoutFirst = saved;
        }
      });
    const turn = play(true);
    const kinds = turn.actions.map((action) => action.kind);
    run.same("le char bouge d'abord, révèle le fantassin, puis le canon le frappe", ["move", "spotted", "attack"], kinds.slice(0, 3));
    run.same("ce qu'il a révélé", [3], turn.actions.find((action) => action.kind === "spotted").revealed.map((unit) => unit.id));
    run.same("le canon tire", 2, turn.actions.find((action) => action.kind === "attack")?.unit.id);
    run("le journal le dit", true, actionLines(turn.actions).some((line) => line.startsWith("- Éclairé avant de frapper : grunt blue 1 en 5,1")));
    run("sans éclairer d'abord : le canon ne tire pas", false, play(false).actions.some((action) => action.kind === "attack"));
  });
}

function checkLayers(run) {
  run.section("les tours de l'ordinateur", () => {
    const start = game(["human", "computer", "computer"]);
    run.same("au tour d'un joueur : rien", { played: 0, current: "red" }, (({ played, state }) => ({ played, current: state.currentFaction }))(playComputerTurns(start, content)));
    const after = playComputerTurns(endTurn(start, content).state, content);
    run.same("chaque faction de l'ordinateur joue, jusqu'au joueur", { played: 2, current: "red", turn: 2 }, { played: after.played, current: after.state.currentFaction, turn: after.state.turn });
    run("l'état reste valide", true, validateGameState(after.state, content).success);
    run("sans joueur : au plus un tour par faction, jamais sans fin", 2, playComputerTurns(game(["computer", "computer"]), content).played);
  });

  run.section("les forces", () => {
    run("valeur : le coût à l'intégrité", 250, unitValue(thinking, { type: "tank", integrity: 50 }));
    run("menace : dans la liste critique", "critical", threatLevel(thinking, "tank", "grunt"));
    run("menace : dans la liste sérieuse", "serious", threatLevel(thinking, "tank", "gun"));
    run("menace : hors des listes, mais il blesse", "normal", threatLevel(thinking, "gun", "grunt"));
    run("menace : sans arme, aucune", "none", threatLevel(thinking, "wreck", "grunt"));
  });

  run.section("les portées en tours", () => {
    const state = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "tank", faction: 1, x: 1, y: 0 }, { type: "gun", faction: 1, x: 1, y: 2 }], rocks: [{ x: 3, y: 0 }, { x: 3, y: 1 }, { x: 3, y: 2 }] });
    const [grunt, tank, gun] = state.units;
    const of = (unit) => reachField(state, thinking, unit, "red", RULES);
    run("sur place : 0 tour", 0, turnsAt(of(grunt), 1, 1));
    run("à portée de mouvement : 1 tour", 1, turnsAt(of(grunt), 4, 1));
    run("au-delà : un tour de plus", 2, turnsAt(of(grunt), 5, 1));
    run("des rochers infranchissables : jamais", Infinity, turnsAt(of(tank), 5, 0));
    run("sur la case ou à côté : la voisine compte", 1, turnsNear(of(tank), 3, 0));
    run("à portée d'arme après un déplacement : 1 tour", 1, strikeTurns(thinking, of(grunt), 5, 1, "tank", "red"));
    run("une arme qui ne tire pas après un déplacement, déjà à portée : 1 tour", 1, strikeTurns(thinking, of(gun), 2, 0, "grunt", "red"));
    const far = field({ units: [{ type: "gun", faction: 1, x: 0, y: 2 }] });
    run("un canon à 6 cases : il bouge, puis tire au tour suivant", 2, strikeTurns(thinking, reachField(far, thinking, far.units[0], "red", RULES), 6, 2, "grunt", "red"));
    const wrecked = field({ units: [{ type: "wreck", faction: 1, x: 1, y: 1 }] });
    run("sans arme qui blesse la cible : jamais", Infinity, strikeTurns(thinking, reachField(wrecked, thinking, wrecked.units[0], "red", RULES), 2, 1, "grunt", "red"));
  });

  run.section("la perception", () => {
    const units = [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "tank", faction: 2, x: 9, y: 1 }];
    run("sans brouillard : elle voit l'ennemi", 1, perceive(field({ units }), thinking, "red").enemies.length);
    run("dans le brouillard : elle ne voit pas l'ennemi lointain", 0, perceive(field({ units, fog: true }), thinking, "red").enemies.length);
    const view = perceive(field({ units, zones: [{ type: "camp", x: 1, y: 0, faction: 1 }] }), thinking, "red");
    run.same("sa base : le QG d'abord, puis ce qui recrute", [{ x: 0, y: 1 }, { x: 1, y: 0 }], view.home.zones.map(({ x, y }) => ({ x, y })));
    run.same("la base ennemie : son QG", { x: 11, y: 1 }, view.enemyHome.center);
    run("une portée pour chaque unité connue", 2, view.fields.size);
  });

  run.section("les objectifs", () => {
    run("valeur d'une zone : production", 50 * TUNING.worth.perProduction, zoneWorth(thinking, { type: "town" }));
    run("valeur d'un QG : la partie, plus sa production", TUNING.worth.headquarters + 100 * TUNING.worth.perProduction, zoneWorth(thinking, { type: "keep" }));
    run("rapport des forces : sans ennemi, 1", 1, balance(0, 0));
    run("rapport des forces : à égalité, la moitié", 0.5, balance(300, 300));
    const towns = [{ type: "town", x: 3, y: 0 }, { type: "town", x: 8, y: 0 }];
    const state = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "grunt", faction: 2, x: 9, y: 2 }], zones: towns });
    const objectives = objectivesOf(thinking, perceive(state, thinking, "red"));
    const capture = (x) => objectives.find((objective) => objective.kind === "capture" && objective.x === x);
    run("une ville neutre près de chez moi vaut plus que près de chez lui", true, capture(3).score > capture(8).score);
    run("le QG ennemi est un objectif de capture", true, capture(11) !== undefined && capture(11).score > 0);
    run("le capteur le plus proche", 1, capture(3).capturer.turns);
    run("triés de la meilleure note à la moindre", true, objectives.every((objective, i) => i === 0 || objectives[i - 1].score >= objective.score));
    const tanks = field({ units: [{ type: "tank", faction: 1, x: 2, y: 1 }], zones: towns });
    const noCapturer = objectivesOf(thinking, perceive(tanks, thinking, "red")).find((objective) => objective.kind === "capture");
    run.same("sans unité qui capture : note 0, et personne", { score: 0, capturer: null }, { score: noCapturer.score, capturer: noCapturer.capturer });
    const raid = field({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 2, x: 1, y: 1 }] });
    const raided = objectivesOf(thinking, perceive(raid, thinking, "red"));
    run.same(
      "un capteur ennemi à côté de mon QG : l'alerte rouge, avant tout",
      { kind: "red", x: 0, fall: 2, first: true },
      { kind: raided[0].kind, x: raided[0].x, fall: raided[0].fall, first: raided[0].score > raided[1].score }
    );
    run("ni garde ni alerte pour ce QG", false, raided.some((objective) => (objective.kind === "defend" || objective.kind === "alert") && objective.x === 0 && objective.y === 1));
    const farther = objectivesOf(thinking, perceive(field({ units: [{ type: "tank", faction: 1, x: 7, y: 1 }, { type: "grunt", faction: 2, x: 4, y: 0 }] }), thinking, "red"));
    const defend = farther.find((objective) => objective.kind === "defend");
    run.same("un capteur ennemi à deux tours du QG : le défendre, sans alerte rouge", { x: 0, red: false }, { x: defend.x, red: farther.some((objective) => objective.kind === "red") });
    const destroy = raided.find((objective) => objective.kind === "destroy");
    run("un fantassin isolé, à portée de mon char qu'il craint : une proie", true, destroy !== undefined && destroy.cover.units.length === 0 && destroy.score > 0);
    const dangers = dangersOf(thinking, perceive(raid, thinking, "blue"));
    run.same("ce que craint le fantassin : le char, critique, à 1 tour", [{ level: "critical", turns: 1 }], dangers[0].threats.map(({ level, turns }) => ({ level, turns })));
  });

  run.section("le journal", () => {
    const state = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "tank", faction: 2, x: 9, y: 1 }], zones: [{ type: "town", x: 3, y: 0 }] });
    const lines = aiJournal(state, thinking, "red");
    run("il commence par le tour et la faction", "Tour 1, red : journal de l'IA.", lines[0]);
    run("il dit les objectifs", true, lines.some((line) => /^\d+\. Capturer town neutre en 3,0 : /.test(line)));
    run.same("déterministe : même état, même journal", lines, aiJournal(state, thinking, "red"));
    run.same("il ne change pas l'état", JSON.stringify(field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "tank", faction: 2, x: 9, y: 1 }], zones: [{ type: "town", x: 3, y: 0 }] })), JSON.stringify(state));
  });

  run.section("l'affectation", () => noSneak(() => noPush(() => {
    const towns = [{ type: "town", x: 3, y: 0 }, { type: "town", x: 3, y: 2 }];
    const state = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 0 }, { type: "grunt", faction: 1, x: 2, y: 2 }, { type: "tank", faction: 1, x: 1, y: 1 }], zones: towns });
    const plan = thinkOf(state, thinking, "red", RULES).assignments;
    const roleOf = (id) => plan.find((assignment) => assignment.unit.id === id);
    run.same("chaque fantassin prend la ville la plus proche", [{ x: 3, y: 0 }, { x: 3, y: 2 }], [roleOf(1), roleOf(2)].map((assignment) => assignment.role === "capture" && assignment.goals[0]));
    run("le char, qui ne capture pas, soutient", "support", roleOf(3).role);
    const threatened = field({ units: [{ type: "grunt", faction: 1, x: 9, y: 0 }, { type: "grunt", faction: 2, x: 10, y: 0 }], zones: [{ type: "town", x: 8, y: 2 }] });
    run("un QG sur le point d'être pris passe avant une capture lointaine", "red", thinkOf(threatened, thinking, "blue", RULES).assignments[0].role);
    run("un soutien vise les cases autour de son objectif, pas l'objectif lui-même", false, roleOf(3).goals.some((goal) => goal.x === roleOf(3).objective.x && goal.y === roleOf(3).objective.y));
    run("les captures jouent d'abord", "capture", plan[0].role);
    const raid = field({ units: [{ type: "tank", faction: 1, x: 6, y: 1 }, { type: "grunt", faction: 1, x: 7, y: 1 }, { type: "grunt", faction: 2, x: 4, y: 0 }] });
    const guarded = thinkOf(raid, thinking, "red", RULES).assignments.find((assignment) => assignment.role === "defend");
    run.same("un capteur ennemi près du QG : le char le garde, plutôt que le fantassin", { unit: 1, goal: { x: 0, y: 1 } }, { unit: guarded.unit.id, goal: guarded.goals[0] });
    const lonely = field({ units: [{ type: "tank", faction: 1, x: 1, y: 1 }], rocks: [{ x: 2, y: 0 }, { x: 2, y: 1 }, { x: 2, y: 2 }] });
    const view = perceive(lonely, thinking, "red");
    run("sans objectif à sa portée : sans rôle", "idle", assignmentsOf(thinking, view, objectivesOf(thinking, view))[0].role);
  })));

  run.section("le déplacement", () => {
    const state = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }] });
    const grunt = state.units[0];
    run.same("vers son but, aussi loin que son mouvement le permet", { x: 4, y: 1, reason: "advance" }, destinationOf(state, thinking, grunt, [{ x: 9, y: 1 }], perceive(state, thinking, "red"), RULES));
    run.same("un but à portée : elle y va", { x: 2, y: 0, reason: "advance" }, destinationOf(state, thinking, grunt, [{ x: 2, y: 0 }], perceive(state, thinking, "red"), RULES));
    run("déjà sur son but : elle ne bouge pas", null, destinationOf(state, thinking, grunt, [{ x: 1, y: 1 }], perceive(state, thinking, "red"), RULES));
    run("sans but : elle ne bouge pas", null, destinationOf(state, thinking, grunt, [], perceive(state, thinking, "red"), RULES));
    const walled = field({ units: [{ type: "tank", faction: 1, x: 1, y: 1 }], rocks: [{ x: 3, y: 0 }, { x: 3, y: 1 }, { x: 3, y: 2 }] });
    run("un but hors d'atteinte : elle ne bouge pas", null, destinationOf(walled, thinking, walled.units[0], [{ x: 9, y: 1 }], perceive(walled, thinking, "red"), RULES));
  });

  run.section("le tour de l'IA", () => {
    // Un char rouge au loin, qui ne capture pas : rien à garder.
    const start = field({ units: [{ type: "tank", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 10, y: 0 }], zones: [{ type: "town", x: 9, y: 2 }], controllers: ["human", "computer"] });
    const ready = endTurn(start, thinking).state;
    const turn = playFactionTurn(ready, thinking, RULES);
    run.same("le fantassin bleu va à la ville et la capture", ["move", "capture"], turn.actions.map((action) => action.kind));
    run.same("la jauge monte de son intégrité", { progress: 100, complete: false }, (({ progress, complete }) => ({ progress, complete }))(turn.actions[1]));
    run("l'état reste valide", true, validateGameState(turn.state, thinking).success);
    run.same("déterministe : même état, mêmes gestes", JSON.stringify(turn.state), JSON.stringify(playFactionTurn(ready, thinking, RULES).state));
    // Toute une partie à l'ordinateur : le rouge, au contact, prend le QG
    // bleu, qu'aucun fantassin bleu ne garde.
    let game = field({ units: [{ type: "grunt", faction: 1, x: 10, y: 1 }], controllers: ["computer", "computer"] });
    let result = null;
    for (let round = 0; round < 5 && (result === null || result.winner === null); round += 1) {
      result = playComputerTurns(game, thinking);
      game = result.state;
    }
    run.same("une partie entière : le rouge prend le QG bleu et gagne", { winner: "red", defeated: ["blue"] }, { winner: result.winner, defeated: result.defeated });
    run("chaque tour joué a son compte rendu", true, result.reports.length > 0 && result.reports.every((report) => report.thought && Array.isArray(report.actions)));
    // Ne pas tricher : dans le brouillard, un ennemi loin et caché ne change
    // rien à ce que décide le rouge (un fantassin bleu dans les deux cas : sans
    // unité, le bleu serait éliminé par épuisement au premier geste rouge).
    const alone = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 11, y: 0 }], zones: [{ type: "town", x: 3, y: 0 }], fog: true, controllers: ["computer", "human"] });
    const watched = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 11, y: 0 }, { type: "tank", faction: 2, x: 10, y: 2 }], zones: [{ type: "town", x: 3, y: 0 }], fog: true, controllers: ["computer", "human"] });
    const gestures = (state) => JSON.stringify(playFactionTurn(state, thinking, RULES).actions.map(({ kind, to, unit }) => ({ kind, to, unit: unit.id })));
    run("dans le brouillard, un ennemi qu'elle ne voit pas ne change rien", gestures(alone), gestures(watched));
    run("le fantassin rouge a bien bougé", true, unitById(playFactionTurn(alone, thinking, RULES).state, 1).x !== 1 || unitById(playFactionTurn(alone, thinking, RULES).state, 1).y !== 1);
  });

  run.section("l'attaque", () => {
    // Chaque essai à partir de son tour : les unités rouges prêtes, toutes
    // leurs cases.
    const option = (state, id) => {
      const unit = unitById(state, id);
      return bestAttack(state, thinking, unit, reachableCells(state, thinking, id, RULES), perceive(state, thinking, "red"));
    };
    const duel = field({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 2, x: 7, y: 1 }] });
    const hit = option(duel, 1);
    run.same("le char va au contact du fantassin, par la case la moins chère", { to: { x: 6, y: 1 }, target: 2 }, { to: hit.to, target: hit.target.id });
    run("valeur : les dégâts en part du coût de la cible, moins la riposte en part du sien", (100 * 60) / 100 - (500 * hit.forecast.riposte.damage) / 100, hit.value);
    const hopeless = field({ units: [{ type: "grunt", faction: 1, x: 5, y: 1 }, { type: "tank", faction: 2, x: 6, y: 1 }] });
    run("un fantassin contre un char : la riposte coûte plus que le coup, aucune attaque", null, option(hopeless, 1));
    const shelled = field({ units: [{ type: "gun", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 4, y: 1 }] });
    run.same("un canon qui ne tire pas après un déplacement frappe de sa case", { x: 1, y: 1 }, option(shelled, 1).to);
    const finished = field({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 2, x: 6, y: 1 }] });
    finished.units[1].integrity = 30;
    const kill = option(finished, 1);
    run.same("achever : sans riposte, avec le bonus de la cible détruite", { lethal: true, riposte: null, value: 30 + TUNING.attack.lethal * 30 }, { lethal: kill.forecast.lethal, riposte: kill.forecast.riposte, value: kill.value });
  });

  run.section("l'alerte rouge", () => {
    // Un fantassin bleu à côté du QG rouge ; deux unités rouges tout près,
    // deux plus loin, et un char bleu au loin pour que la partie continue.
    const state = field({
      units: [
        { type: "grunt", faction: 2, x: 1, y: 1 },
        { type: "tank", faction: 1, x: 4, y: 1 },
        { type: "grunt", faction: 1, x: 2, y: 0 },
        { type: "tank", faction: 1, x: 8, y: 0 },
        { type: "grunt", faction: 1, x: 10, y: 2 },
        { type: "tank", faction: 2, x: 11, y: 0 },
      ],
      controllers: ["computer", "human"],
    });
    const thought = thinkOf(state, thinking, "red", RULES);
    const red = thought.objectives[0];
    run.same("le QG menacé : l'alerte rouge, avant tout", { kind: "red", x: 0, y: 1, threat: 1 }, { kind: red.kind, x: red.x, y: red.y, threat: red.threats[0].unit.id });
    run.same("tout ce qui peut venir à 3 tours converge", [2, 3, 4, 5], thought.formations.find((formation) => formation.kind === "red").members.map(({ unit }) => unit.id));
    const turn = playFactionTurn(state, thinking, RULES);
    run("le capteur est détruit", null, unitById(turn.state, 1));
    run("une unité rouge se tient sur le QG", "red", turn.state.units.find((unit) => unit.x === 0 && unit.y === 1)?.faction);
    run("le journal le dit", true, journalLines(thinking, thought).some((line) => line.includes("ALERTE ROUGE")));

    // Rien pour frapper le capteur : une épave, qui ne frappe pas, se pose
    // sur le QG pour qu'il ne puisse pas le prendre.
    const wrecked = field({ units: [{ type: "grunt", faction: 2, x: 3, y: 1 }, { type: "wreck", faction: 1, x: 0, y: 0 }], controllers: ["computer", "human"] });
    const blocked = playFactionTurn(wrecked, thinking, RULES);
    run.same("sans frappe possible, une unité bloque le QG", { x: 0, y: 1 }, (({ x, y }) => ({ x, y }))(unitById(blocked.state, 2)));

    // Un capteur à trois tours ou plus : pas d'alerte rouge, la garde suffit.
    const far = objectivesOf(thinking, perceive(field({ units: [{ type: "grunt", faction: 2, x: 7, y: 1 }, { type: "tank", faction: 1, x: 9, y: 0 }] }), thinking, "red"));
    run("un capteur loin du QG : pas d'alerte rouge", false, far.some((objective) => objective.kind === "red"));
  });

  run.section("entrer ensemble à portée", () => {
    // Un char rouge garde le fort ; deux autres vont détruire le char bleu :
    // la tête, en (0, 1), à un tour de pouvoir le frapper ; son escorte, en
    // (0, 2), à deux. La tête l'attend hors de portée de la cible. Un char
    // garde ici au même prix qu'une unité faite pour garder
    // (TUNING.garrison.others à 1) : celui du fort reste à son poste.
    const st = field({ units: [{ type: "tank", faction: 1, x: 0, y: 1 }, { type: "tank", faction: 1, x: 3, y: 0 }, { type: "tank", faction: 1, x: 0, y: 2 }, { type: "tank", faction: 2, x: 9, y: 1 }], controllers: ["computer", "human"] });
    const turn = withFactors({ garrison: { others: 1 / TUNING.garrison.others } }, () => playFactionTurn(st, thinking, RULES));
    const hold = turn.actions.find((action) => action.kind === "hold");
    run("la formation attend au bord de la portée", 1, hold?.waiting);
    const lead = unitById(turn.state, 1);
    const reach = thinking.units.tank.movement + 1;
    run("sa tête finit hors de portée du char bleu", true, distance(lead, { x: 9, y: 1 }) > reach);
    run("aucune attaque", false, turn.actions.some((action) => action.kind === "attack"));
    run("le journal le dit", true, actionLines(turn.actions).some((line) => line.includes("attend au bord de sa portée")));
    // Les deux à un tour : ils avancent ensemble, sans attendre.
    const ready = field({ units: [{ type: "tank", faction: 1, x: 0, y: 1 }, { type: "tank", faction: 1, x: 3, y: 0 }, { type: "tank", faction: 1, x: 1, y: 2 }, { type: "tank", faction: 2, x: 9, y: 1 }], controllers: ["computer", "human"] });
    run("tous à un tour : pas d'attente", false, withFactors({ garrison: { others: 1 / TUNING.garrison.others } }, () => playFactionTurn(ready, thinking, RULES)).actions.some((action) => action.kind === "hold"));
  });

  run.section("concentrer le feu", () => {
    // Deux fantassins bleus : le char rouge ouvre, le fantassin rouge achève.
    const st = field({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 1, x: 5, y: 0 }, { type: "grunt", faction: 2, x: 7, y: 1 }, { type: "grunt", faction: 2, x: 7, y: 2 }], controllers: ["computer", "human"] });
    const attacks = playFactionTurn(st, thinking, RULES).actions.filter((action) => action.kind === "attack");
    run.same(
      "deux coups sur la même cible, le premier pour l'achever à plusieurs",
      [{ target: 3, focus: true, after: 40 }, { target: 3, focus: false, after: 0 }],
      attacks.map((action) => ({ target: action.target.id, focus: action.focus, after: action.attack.after }))
    );
    const view = perceive(st, thinking, "red");
    const damages = strikeDamages(st, thinking, st.units[0], reachableCells(st, thinking, 1, RULES), view);
    run("les meilleurs dégâts du char sur chaque fantassin", true, damages.get(3) === 60 && damages.get(4) === 60);
    const target = { id: 3, type: "grunt", integrity: 100 };
    const others = (byTarget) => new Map([[1, new Map()], [2, new Map(byTarget)]]);
    const bonus = (byTarget, damage, lethal = false) => focusBonus(thinking, 1, others(byTarget))(target, { damage, lethal });
    run("achevable avec les autres : un bonus, à proportion des dégâts", (TUNING.attack.focus * 100 * 60) / 100, bonus([[3, 40]], 60));
    run("les autres n'y suffiront pas : rien", 0, bonus([[3, 30]], 60));
    run("le coup qui détruit : rien de plus que son bonus à lui", 0, bonus([[3, 40]], 100, true));
  });

  run.section("le tour de l'IA, avec les attaques", () => {
    const red = (setup) => field({ ...setup, controllers: ["computer", "human"] });
    const duel = red({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 2, x: 7, y: 1 }] });
    const turn = playFactionTurn(duel, thinking, RULES);
    run.same("le char se déplace puis attaque", ["move", "attack"], turn.actions.map((action) => action.kind));
    run("le fantassin bleu est touché", 40, unitById(turn.state, 2).integrity);
    run("l'état reste valide", true, validateGameState(turn.state, thinking).success);
    // Le QG bleu à portée ce tour-ci, gardé par un canon bleu sans riposte
    // au contact : une proie, mais la capture passe avant.
    const town = red({ units: [{ type: "grunt", faction: 1, x: 10, y: 0 }, { type: "gun", faction: 2, x: 11, y: 2 }] });
    run.same("pouvoir capturer passe avant attaquer", ["move", "capture"], playFactionTurn(town, thinking, RULES).actions.map((action) => action.kind));
    const raid = red({ units: [{ type: "tank", faction: 1, x: 3, y: 1 }, { type: "grunt", faction: 2, x: 0, y: 0 }] });
    const guard = playFactionTurn(raid, thinking, RULES).actions;
    run.same("la garde frappe le capteur qui menace son QG", ["move", "attack"], guard.map(({ kind }) => kind));
    run.same("déterministe : même état, mêmes gestes", JSON.stringify(turn.state), JSON.stringify(playFactionTurn(duel, thinking, RULES).state));
  });

  run.section("la mémoire", () => {
    // Dans le brouillard : le fantassin rouge en (1, 1) voit à une case.
    const seen = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "tank", faction: 2, x: 2, y: 1 }], fog: true });
    const memory = updateMemory(seen, thinking, "red", emptyMemory());
    run.same("un ennemi vu est noté tel qu'il est", { type: "tank", faction: "blue", number: 1, x: 2, y: 1, integrity: 100, seen: 1 }, memory.enemies[2]);
    // Le char s'éloigne, et le fantassin recule : la case où il était sort
    // de la vue. La mémoire le garde où elle l'a vu, jamais où il est.
    const gone = structuredClone(seen);
    gone.units[1].x = 9;
    gone.units[0].x = 0;
    gone.units[0].y = 0;
    gone.turn = 2;
    const kept = updateMemory(gone, thinking, "red", memory);
    run.same("hors de vue, mais sa case pas en vue : retenu tel qu'au dernier regard", { x: 2, y: 1, seen: 1 }, (({ x, y, seen: when }) => ({ x, y, seen: when }))(kept.enemies[2] ?? {}));
    const view = perceive(gone, thinking, "red", RULES, memory);
    run.same("un fantôme : connu, pas vu", { enemies: 0, remembered: [2], known: 1 }, { enemies: view.enemies.length, remembered: view.remembered.map((ghost) => ghost.id), known: view.known.length });
    run("un fantôme est craint", 1, dangersOf(thinking, view).length);
    run("un fantôme ne se vise jamais", null, bestAttack(gone, thinking, gone.units[0], reachableCells(gone, thinking, 1, RULES), view));
    const stale = structuredClone(gone);
    stale.turn = 2 + TUNING.memory.forget;
    run("oublié après TUNING.memory.forget tours", undefined, updateMemory(stale, thinking, "red", kept).enemies[2]);
    // Sa case revient en vue, vide : oublié.
    const back = structuredClone(gone);
    back.units[0].x = 2;
    back.units[0].y = 0;
    run("sa case en vue, vide : oublié", undefined, updateMemory(back, thinking, "red", kept).enemies[2]);
    // Le carnet relu.
    run.same("sans carnet : une mémoire vide", emptyMemory(), readMemory(seen, thinking, "red"));
    const noted = writeNotes(seen, memory).state;
    run.same("le carnet relu", memory, readMemory(noted, thinking, "red"));
    run.same("un carnet d'une autre version : oublié", emptyMemory(), readMemory(writeNotes(seen, { ...memory, version: MEMORY_VERSION + 1 }).state, thinking, "red"));
    run.same("un carnet abîmé : oublié", emptyMemory(), readMemory(writeNotes(seen, { ...memory, enemies: { 2: { ...memory.enemies[2], x: 99 } } }).state, thinking, "red"));
    run.same("un carnet d'un type inconnu : oublié", emptyMemory(), readMemory(writeNotes(seen, { ...memory, enemies: { 2: { ...memory.enemies[2], type: "dragon" } } }).state, thinking, "red"));
  });

  run.section("la mémoire au fil des tours", () => {
    const start = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "tank", faction: 2, x: 10, y: 1 }], zones: [{ type: "town", x: 3, y: 0 }, { type: "town", x: 3, y: 2 }], controllers: ["computer", "human"] });
    const turn = playFactionTurn(start, thinking, RULES);
    const notes = turn.state.notes.red;
    run("son tour joué, la faction a écrit son carnet", MEMORY_VERSION, notes?.version);
    run("elle y note les ennemis vus", true, Object.hasOwn(notes.enemies, "2"));
    run("et ses affectations", "capture", notes.assignments[1]?.split(":")[0]);
    run("l'état reste valide", true, validateGameState(turn.state, thinking).success);
    // Deux villes aussi bonnes l'une que l'autre : l'objectif de la veille
    // l'emporte.
    const view = (memory) => perceive(start, thinking, "red", RULES, memory);
    const target = (memory) => {
      const seeing = view(memory);
      return assignmentsOf(thinking, seeing, objectivesOf(thinking, seeing))[0].goals[0];
    };
    const first = target(emptyMemory());
    const other = first.y === 0 ? { x: 3, y: 2 } : { x: 3, y: 0 };
    const objectives = objectivesOf(thinking, view(emptyMemory()));
    const otherKey = objectiveKey(objectives.find((objective) => objective.kind === "capture" && objective.x === other.x && objective.y === other.y));
    run.same("à notes égales, l'objectif de la veille est maintenu", other, target({ ...emptyMemory(), assignments: { 1: otherKey } }));
  });

  // Une zone rouge que capture un fantassin bleu, la jauge à moitié.
  const besieged = ({ at = { x: 3, y: 1 }, units = [], controllers } = {}) => {
    const state = field({ units: [{ type: "grunt", faction: 2, ...at }, ...units], zones: [{ type: "town", ...at, faction: 1 }], controllers });
    const zones = state.zones.map((zone) => (zone.x === at.x && zone.y === at.y ? { ...zone, capture: 50 } : zone));
    return { ...state, zones };
  };

  run.section("l'alerte", () => {
    // Le fantassin rouge sur son fort : le capteur, à un tour du fort, ne le
    // menace pas assez pour une alerte rouge.
    const state = besieged({ units: [{ type: "tank", faction: 1, x: 5, y: 0 }, { type: "grunt", faction: 1, x: 0, y: 1 }] });
    const view = perceive(state, thinking, "red");
    const objectives = objectivesOf(thinking, view);
    const alert = objectives.find((objective) => objective.kind === "alert");
    run.same("une zone à moi qu'un ennemi capture : l'alerte", { kind: "alert", x: 3, y: 1, capturer: 1 }, { kind: alert.kind, x: alert.x, y: alert.y, capturer: alert.capturer.id });
    run("la jauge, comptée", true, alert.progress > 0);
    run("plus d'objectif de garde pour elle", false, objectives.some((objective) => objective.kind === "defend" && objective.x === 3 && objective.y === 1));
    const far = objectivesOf(thinking, perceive(besieged({ at: { x: 8, y: 1 }, units: [{ type: "tank", faction: 1, x: 5, y: 0 }] }), thinking, "red")).find((objective) => objective.kind === "alert");
    run("plus loin de ma base, moins urgente", true, far.kind === "alert" && far.proximity < alert.proximity && far.score < alert.score);
    // La même zone, vue comme celle d'un allié.
    const allied = { ...view, zones: view.zones.map((entry) => (entry.zone.x === 3 && entry.zone.y === 1 ? { ...entry, side: "allied" } : entry)) };
    const helping = objectivesOf(thinking, allied).find((objective) => objective.kind === "alert");
    run("la zone d'un allié : ses propres zones d'abord", true, Math.abs(helping.score - alert.score * TUNING.alert.allied) < 1e-9);
    const plan = planOf(thinking, view, objectives);
    const rescue = plan.formations.find((formation) => formation.kind === "alert");
    run.same("le char, tête de sa formation, suffit contre un fantassin", [{ id: 2, role: "lead" }], rescue.members.map(({ unit, role }) => ({ id: unit.id, role })));
    run.same(
      "il va là d'où frapper le capteur",
      [{ x: 3, y: 0 }, { x: 2, y: 1 }, { x: 4, y: 1 }, { x: 3, y: 2 }],
      plan.assignments.find((assignment) => assignment.unit.id === 2).goals
    );
    // Loin du fort rouge, deux fantassins rouges seulement, et un char bleu
    // près de la zone : la tête ne suffit pas, l'autre fantassin l'escorte.
    const weak = besieged({ at: { x: 8, y: 1 }, units: [{ type: "grunt", faction: 1, x: 6, y: 1 }, { type: "grunt", faction: 1, x: 6, y: 0 }, { type: "tank", faction: 2, x: 10, y: 0 }] });
    const weakView = perceive(weak, thinking, "red");
    const weakPlan = planOf(thinking, weakView, objectivesOf(thinking, weakView));
    const grunts = weakPlan.formations.find((formation) => formation.kind === "alert");
    run.same("trop faible : une escorte la rejoint", ["lead", "escort"], grunts.members.map(({ role }) => role));
    run("et la formation le sait incomplète", true, grunts.force < grunts.wanted);
    const bonus = alertBonus(objectives);
    run("frapper le capteur vaut plus", true, bonus(alert.capturer, { damage: 50 }) > 0);
    run("frapper une autre unité, rien de plus", 0, bonus({ id: 99 }, { damage: 50 }));
    run("valeur d'une zone à part : réglée à la main", zoneWorth({ zones: { radar: { recruits: [], production: 50 } } }, { type: "radar" }), 50 * TUNING.worth.perProduction + TUNING.worth.special.radar);
    run("le journal la dit", true, journalLines(thinking, thinkOf(state, thinking, "red")).some((line) => /^\d+\. Alerte : town red en 3,1, capturée par grunt blue 1/.test(line)));
    // Son tour : le char frappe le capteur, plutôt que le canon, plus cher,
    // qu'il pourrait frapper aussi.
    const turn = playFactionTurn(besieged({ units: [{ type: "tank", faction: 1, x: 5, y: 1 }, { type: "gun", faction: 2, x: 7, y: 1 }], controllers: ["computer", "human"] }), thinking, RULES);
    const strike = turn.actions.find((action) => action.kind === "attack");
    run("à son tour, elle frappe le capteur", 1, strike?.target.id);
  });

  run.section("le ralliement et la marche", () => noSneak(() => noVanguard(() => {
    const red = (units) => field({ units, controllers: ["computer", "human"] });
    const planned = (state, memory = emptyMemory()) => {
      const seeing = perceive(state, thinking, "red", RULES, memory);
      return planOf(thinking, seeing, objectivesOf(thinking, seeing));
    };
    const capture = (plan) => plan.formations.find((formation) => formation.kind === "capture");
    // Deux fantassins rouges, un char bleu près de son QG : trop faibles.
    const weak = red([{ type: "grunt", faction: 1, x: 2, y: 0 }, { type: "grunt", faction: 1, x: 2, y: 2 }, { type: "tank", faction: 2, x: 10, y: 0 }]);
    const gathering = planned(weak);
    run.same("trop faible : la formation se rallie, depuis ce tour", { state: "gather", since: 1, pace: null }, (({ state, since, pace }) => ({ state, since, pace }))(capture(gathering)));
    const goalsOf = (plan, id) => plan.assignments.find((assignment) => assignment.unit.id === id).goals;
    run.same("sa tête tient sa position", [], goalsOf(gathering, 1));
    run.same("son escorte la rejoint", [{ x: 1, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 1 }], goalsOf(gathering, 2));
    const noted = updateMemory(weak, thinking, "red", emptyMemory(), gathering.assignments, gathering.formations);
    run.same("le carnet retient depuis quand elle se rallie", { "capture:11,1": 1 }, noted.formations);
    const patient = planned(weak, { ...emptyMemory(), formations: { "capture:11,1": 1 - TUNING.formations.patience } });
    run.same("à bout de patience, elle part avec ce qu'elle a, au pas du plus lent", { state: "march", tail: 1 }, { state: capture(patient).state, tail: capture(patient).pace.tail });
    run.same("et le carnet l'oublie", {}, updateMemory(weak, thinking, "red", noted, patient.assignments, patient.formations).formations);
    // Une capture seule n'attend personne ; une destruction seule, si.
    const alone = planned(red([{ type: "grunt", faction: 1, x: 2, y: 0 }, { type: "tank", faction: 1, x: 1, y: 2 }, { type: "tank", faction: 1, x: 2, y: 2 }, { type: "grunt", faction: 2, x: 9, y: 0 }, { type: "tank", faction: 2, x: 10, y: 2 }]));
    run("une capture seule n'a personne à attendre", "march", capture(alone).state);
    run("une destruction seule ne va pas au suicide", "gather", alone.formations.find((formation) => formation.kind === "destroy").state);
    run("la garde, elle, n'attend jamais", "rush", alone.formations.find((formation) => formation.kind === "defend").state);
    // Une armée rouge assez forte : la capture marche, le fantassin (le
    // plus lent) d'abord, le char ne le distance pas.
    const army = red([{ type: "grunt", faction: 1, x: 2, y: 0 }, { type: "tank", faction: 1, x: 1, y: 2 }, { type: "tank", faction: 1, x: 2, y: 2 }, { type: "tank", faction: 1, x: 3, y: 2 }, { type: "gun", faction: 1, x: 1, y: 0 }, { type: "grunt", faction: 2, x: 9, y: 0 }]);
    const marching = capture(planned(army));
    run.same("assez forte : en marche, une escorte avec la tête", { state: "march", members: ["lead", "escort"] }, { state: marching.state, members: marching.members.map(({ role }) => role) });
    const order = planned(army).assignments.map((assignment) => assignment.unit.id);
    run("le plus lent joue avant son escorte", true, order.indexOf(1) < order.indexOf(marching.members[1].unit.id));
    const turn = playFactionTurn(army, thinking, RULES);
    const to = marching.pace.to;
    const steps = (id) => Math.abs(unitById(turn.state, id).x - to.x) + Math.abs(unitById(turn.state, id).y - to.y);
    run("le char ne finit pas plus d'un pas devant le fantassin", true, steps(marching.members[1].unit.id) >= steps(1) - TUNING.formations.leash);
    run("l'état reste valide", true, validateGameState(turn.state, thinking).success);
  })));

  run.section("l'avant-garde", () => noSneak(() => {
    // Une ville bleue en (6, 1), un fantassin et un char rouges à gauche.
    const raid = (grunt, tank, { foes = [], integrity = 100, zones = [] } = {}) => {
      const state = field({ units: [{ type: "grunt", faction: 1, ...grunt }, { type: "tank", faction: 1, ...tank }, ...foes], zones: [{ type: "town", x: 6, y: 1, faction: 2 }, ...zones], controllers: ["computer", "human"] });
      return { ...state, units: state.units.map((unit) => (unit.id === 2 ? { ...unit, integrity } : unit)) };
    };
    // La formation de la ville, composée à la main par un objectif seul.
    const formed = (state) => {
      const seeing = perceive(state, thinking, "red");
      const town = objectivesOf(thinking, seeing).filter((objective) => objective.kind === "capture" && objective.x === 6);
      const plan = planOf(thinking, seeing, town);
      return { ...plan, formation: plan.formations[0], of: (id) => plan.assignments.find(({ unit }) => unit.id === id) };
    };
    const foe = { type: "gun", faction: 2, x: 9, y: 1 };
    const going = formed(raid({ x: 1, y: 1 }, { x: 2, y: 1 }, { foes: [foe] }));
    run.same("face à un ennemi, l'escorte devant, la tête derrière", { lead: 1, jump: false, ahead: 3 }, (({ lead, jump, ahead }) => ({ lead, jump, ahead }))(going.formation.vanguard ?? {}));
    run("l'escorte se poste au-delà de la zone, jamais dessus", true, going.of(2).goals.every(({ x, y }) => x >= 6 && !(x === 6 && y === 1)));
    run.same("l'escorte joue avant la tête", [2, 1], going.assignments.map(({ unit }) => unit.id));
    run("le journal le dit", true, withFactors({}, () => journalLines(thinking, { ...thinkOf(raid({ x: 1, y: 1 }, { x: 2, y: 1 }, { foes: [foe] }), thinking, "red", RULES), formations: going.formations, assignments: going.assignments, objectives: [going.formation.objective] })).some((line) => line.includes("l'escorte devant, la tête derrière")));
    run("rien ne peut l'y frapper : la tête saute sur la zone", true, formed(raid({ x: 5, y: 1 }, { x: 3, y: 1 }, { foes: [{ ...foe, x: 11, y: 0 }] })).formation.vanguard?.jump);
    run("sous le feu, l'escorte sur place fait le poids : elle saute", true, formed(raid({ x: 4, y: 1 }, { x: 5, y: 0 }, { foes: [foe] })).formation.vanguard?.jump);
    const neutral = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "tank", faction: 1, x: 2, y: 1 }, foe], zones: [{ type: "town", x: 6, y: 1 }], controllers: ["computer", "human"] });
    // Un fantassin bleu à portée du capteur, devant son canon, qui ne l'atteint pas : il ne s'y
    // frotte pas, sauf pour l'achever (TUNING.vanguard.behind).
    const brawl = (integrity) => {
      const state = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "gun", faction: 1, x: 1, y: 1 }, { type: "grunt", faction: 2, x: 5, y: 1 }, { type: "gun", faction: 2, x: 10, y: 1 }], zones: [{ type: "town", x: 8, y: 1, faction: 2 }], controllers: ["computer", "human"] });
      const wounded = { ...state, units: state.units.map((unit) => (unit.id === 3 ? { ...unit, integrity } : unit)) };
      const turn = patched(TUNING.weights, { capture: 50, defend: 0.01, destroy: 0.01 }, () => playFactionTurn(wounded, thinking, RULES));
      run.same("la formation est bien une capture escortée", ["capture", 2], (({ kind, members }) => [kind, members.length])(turn.thought.formations[0]));
      return turn.actions.filter((action) => action.kind === "attack").map((action) => action.unit.id);
    };
    run("la tête ne se bat pas devant son escorte", false, brawl(100).includes(1));
    run("comme avant, pour le duel : elle frappe", true, patched(TUNING.vanguard, { behind: false }, () => brawl(100)).includes(1));
    run("sauf pour détruire", true, brawl(30).includes(1));
    run.same("une zone neutre se prend sans avant-garde", { members: 2, vanguard: undefined }, (({ formation }) => ({ members: formation.members.length, vanguard: formation.vanguard }))(formed(neutral)));
    // Abîmée, une escorte se retire au dépôt, et ne compte plus.
    const hurt = formed(raid({ x: 1, y: 1 }, { x: 3, y: 1 }, { foes: [foe], integrity: 50, zones: [{ type: "depot", x: 2, y: 2, faction: 1 }] }));
    run.same("une escorte abîmée va se faire réparer", [{ x: 2, y: 2 }], hurt.of(2)?.goals);
    run("sans elle, la formation attend", "gather", hurt.formation.state);
  }));

  run.section("la réponse à ce qu'elle a vu", () => noSneak(() => {
    run("l'antiaérien répond à l'hélicoptère d'attaque", true, answersTo(CONTENT, "anti_air_tank", "attack_helicopter"));
    run("pas le tank lourd", false, answersTo(CONTENT, "heavy_tank", "attack_helicopter"));
    run("face à un type que personne n'a dans ses listes, le blesser suffit", true, answersTo(thinking, "tank", "tank"));
    const foe = (type) => ({ unit: { type, integrity: 100 }, turns: 1 });
    const capture = { kind: "capture", opposition: { units: [foe("attack_helicopter"), foe("light_tank")] } };
    const heavy = [{ type: "heavy_tank" }, { type: "heavy_tank" }];
    const lack = lackOf(CONTENT, capture, heavy);
    run.same("des tanks lourds face à un hélicoptère et un tank léger : rien pour l'hélicoptère", ["attack_helicopter"], lack.foes.map(({ type }) => type));
    run("sa part de la valeur en face", 900 / 1600, lack.share);
    run("l'antiaérien apporte toute la réponse", 900 / 1600, answerShare(CONTENT, lack, "anti_air_tank"));
    run("un tank de plus, rien", 0, answerShare(CONTENT, lack, "light_tank"));
    run("l'antiaérien arrivé, plus rien ne manque", 0, lackWith(CONTENT, lack, "anti_air_tank").share);
    run("une garde n'en cherche pas", 0, lackOf(CONTENT, { ...capture, kind: "defend" }, heavy).foes.length);
    run("comme avant, pour le duel", 0, patched(TUNING.answer, { play: false }, () => lackOf(CONTENT, capture, heavy)).foes.length);
    const formation = (members, max) => ({ lack, members: Array(members).fill({}), max });
    run("au complet, une place de plus pour une réponse", true, wantsAnswer(formation(3, 3)));
    run("une seule", false, wantsAnswer(formation(4, 3)));
    run("un capteur seul n'a pas de force à compléter", false, wantsAnswer(formation(1, 3)));

    // Le partage : un canon bleu, que seul le char craint pour lui (ses
    // listes) ; un autre canon rouge est plus près.
    const squad = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "gun", faction: 1, x: 4, y: 0 }, { type: "tank", faction: 1, x: 4, y: 2 }, { type: "gun", faction: 2, x: 9, y: 1 }], zones: [{ type: "town", x: 6, y: 1, faction: 2 }], controllers: ["computer", "human"] });
    const seeing = perceive(squad, thinking, "red");
    const town = objectivesOf(thinking, seeing).filter((objective) => objective.kind === "capture" && objective.x === 6);
    const plan = () => planOf(thinking, seeing, town).formations[0];
    run("la formation finit par répondre au canon", 0, plan().lack.foes.length);
    run("le char vient d'abord : il répond au canon", "tank", plan().members[1].unit.type);
    run("sans la réponse, l'autre canon", "gun", patched(TUNING.answer, { play: false }, () => plan()).members[1].unit.type);
  }));

  run.section("les duos et leur renfort", () => {
    // Un duo rouge déjà en route (la mémoire) vers la ville bleue en (6, 1) :
    // le capteur 1, l'escorte 2 ; un char libre (3) derrière ; en face, ce
    // qu'on veut. `since` : le tour où il a commencé à appeler.
    const key = "capture:6,1";
    const duo = (foes, { since = null, rally = null, turn = 5, spare = true, spareAt = { x: 0, y: 2 } } = {}) => {
      const units = [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "gun", faction: 1, x: 3, y: 1 }, ...(spare ? [{ type: "tank", faction: 1, ...spareAt }] : []), ...foes];
      const state = { ...field({ units, zones: [{ type: "town", x: 6, y: 1, faction: 2 }], controllers: ["computer", "human"] }), turn };
      const view = perceive(state, thinking, "red");
      view.memory = { ...view.memory, assignments: { 1: key, 2: key }, calls: since === null ? {} : { [key]: since }, formations: rally === null ? {} : { [key]: rally } };
      const objectives = objectivesOf(thinking, view);
      return { view, objectives, squads: () => squadsOf(thinking, view, objectives, new Set(view.units), () => false) };
    };
    const brief = (squads) => squads.map(({ lead, escorts, calling }) => ({ lead: lead.id, escorts: escorts.map(({ id }) => id), calling }));
    const tank = { type: "tank", faction: 2, x: 9, y: 1 };
    run.same("personne en face : le duo continue", [{ lead: 1, escorts: [2], calling: false }], brief(duo([]).squads()));
    const pressed = [tank, { ...tank, y: 0 }, { ...tank, y: 2 }];
    run.same("débordé : il appelle le char libre", [{ lead: 1, escorts: [2, 3], calling: true }], brief(duo(pressed).squads()));
    run.same("personne à appeler : il attend quand même", [{ lead: 1, escorts: [2], calling: true }], brief(duo(pressed, { spare: false }).squads()));
    run.same("deux tours plus tard, encore", [{ lead: 1, escorts: [2], calling: true }], brief(duo(pressed, { spare: false, since: 3 }).squads()));
    run.same("au bout de trois tours, il renonce", [], brief(duo(pressed, { spare: false, since: 2 }).squads()));
    run.same("un ralliement d'avant l'appel ne compte pas", [{ lead: 1, escorts: [2], calling: true }], brief(duo(pressed, { spare: false, rally: 1 }).squads()));
    run.same("comme avant, pour le duel : aussitôt", [], patched(TUNING.squads, { trio: false, drop: 1 }, () => brief(duo(pressed).squads())));
    const { view, objectives } = duo(pressed);
    const plan = noSneak(() => planOf(thinking, view, objectives));
    const formation = plan.formations.find((other) => other.key === key);
    run.same("pendant l'appel, il se rallie, et la mémoire retiendra depuis quand", { state: "gather", since: 5 }, (({ state, since }) => ({ state, since }))(formation));
    const told = updateMemory(field({ units: [], turn: 5 }), thinking, "red", view.memory, plan.assignments, plan.formations);
    run.same("et depuis quand il appelle", { [key]: 5 }, told.calls);
    run.same("son capteur n'avance plus", [], plan.assignments.find(({ unit }) => unit.id === 1).goals);
  });

  run.section("saisir au passage", () => {
    // Un fantassin rouge qui vise le QG bleu, au loin ; une ville à deux pas.
    const seen = (town, { foes = [], fog = false, units = [], at = {} } = {}) => {
      const state = field({ units: [{ type: "grunt", faction: 1, x: 3, y: 1, ...at }, ...foes, ...units], zones: [{ type: "town", x: 5, y: 1, ...town }], fog, controllers: ["computer", "human"] });
      const far = { unit: state.units[0], role: "capture", goals: [{ x: 11, y: 1 }], turns: 3 };
      const ask = (assignment = far, plan = [far], now = state) => snatchOf(now, thinking, perceive(state, thinking, "red"), now.units[0], assignment, plan, RULES);
      return { state, far, ask };
    };
    const prize = (ask) => (ask === null ? null : `${ask.zone.x},${ask.zone.y}`);
    run("une ville neutre à sa portée, sans danger : il fonce", "5,1", prize(seen({}).ask()));
    run("une ville ennemie que rien ne couvre aussi", "5,1", prize(seen({ faction: 2 }).ask()));
    run("comme avant, pour le duel : il s'en tient à son objectif", null, patched(TUNING.snatch, { play: false }, () => seen({}).ask()));
    const free = seen({});
    run("il atteint déjà la zone qu'il vise : il ne change pas", null, free.ask({ ...free.far, goals: [{ x: 4, y: 1 }] }));
    run("une garde ne lâche pas son poste", null, free.ask({ ...free.far, role: "defend" }));
    run("un autre capteur la prend ce tour-ci : il la lui laisse", null, (() => {
      const two = seen({}, { units: [{ type: "grunt", faction: 1, x: 5, y: 0 }] });
      return two.ask(two.far, [two.far, { unit: two.state.units[1], role: "capture", goals: [{ x: 5, y: 1 }], turns: 1 }]);
    })());
    const tank = { type: "tank", faction: 2, x: 9, y: 1 };
    const risky = seen({}, { foes: [tank] });
    run("un char bleu peut l'y frapper : trop dangereux", null, risky.ask());
    run("le char détruit entre-temps : il fonce, l'état du moment compte", "5,1", prize(risky.ask(risky.far, [risky.far], { ...risky.state, units: risky.state.units.slice(0, 1) })));
    const pair = [{ type: "grunt", faction: 2, x: 8, y: 0 }, { type: "grunt", faction: 2, x: 8, y: 2 }];
    run("deux fantassins bleus à côté : trop dangereux, seul", null, seen({}, { foes: pair }).ask());
    run("un char rouge posté là couvre la prise", "5,1", prize(seen({}, { foes: pair, units: [{ type: "tank", faction: 1, x: 5, y: 0 }] }).ask()));
    run("dans le brouillard, il se méfie d'une ville ennemie où il ne voit personne", null, seen({ faction: 2 }, { fog: true }).ask());
    run("pas d'une ville neutre", "5,1", prize(seen({}, { fog: true }).ask()));
    const played = playFactionTurn(seen({}, { foes: [{ type: "wreck", faction: 2, x: 11, y: 0 }] }).state, thinking, RULES);
    run("au tour joué, il est sur la ville et la capture", true, played.actions.some((action) => action.kind === "capture" && action.zone.x === 5));
    run("le journal le dit", true, actionLines([{ kind: "snatch", unit: free.state.units[0], zone: free.state.zones.find((zone) => zone.x === 5), safety: 1 }]).some((line) => line.includes("change d'avis")));
  });

  run.section("finir une capture commencée", () => noSneak(() => {
    // Un fantassin rouge sur une ville bleue, la jauge à moitié ; un autre
    // derrière, un char bleu près de son QG : trop faibles, sa formation se
    // rallierait, et lui ôterait son but.
    const begun = (units = []) => {
      const state = field({ units: [{ type: "grunt", faction: 1, x: 5, y: 1 }, { type: "grunt", faction: 1, x: 3, y: 2 }, ...units], zones: [{ type: "town", x: 5, y: 1, faction: 2 }], controllers: ["computer", "human"] });
      return { ...state, zones: state.zones.map((zone) => (zone.x === 5 ? { ...zone, capture: 100 } : zone)) };
    };
    const planned = (state) => {
      const seeing = perceive(state, thinking, "red");
      return planOf(thinking, seeing, objectivesOf(thinking, seeing));
    };
    const tank = { type: "tank", faction: 2, x: 10, y: 0 };
    const first = (state) => planned(state).assignments.find((assignment) => assignment.unit.id === 1);
    run.same("il garde sa zone, sans attendre personne", { role: "capture", goals: [{ x: 5, y: 1 }], state: "rush" }, (({ assignments, formations }) => ({ role: assignments.find(({ unit }) => unit.id === 1).role, goals: assignments.find(({ unit }) => unit.id === 1).goals, state: formations.find(({ key }) => key === "capture:5,1").state }))(planned(begun([tank]))));
    run("au tour joué, il la prend", "red", playFactionTurn(begun([tank]), thinking, RULES).state.zones.find((zone) => zone.x === 5).faction);
    // Une proie à côté de lui ne l'en détourne pas.
    run("même avec un ennemi à frapper à côté", "capture", first(begun([{ type: "gun", faction: 2, x: 6, y: 1 }])).role);
    run("à peine arrivé, rien de commencé : il reste dans le partage", false, planned({ ...begun([tank]), zones: begun([tank]).zones.map((zone) => ({ ...zone, capture: 0 })) }).formations.some(({ started }) => started));
    // Un capteur bleu au pied du QG rouge : l'alerte rouge l'emporte.
    run("l'alerte rouge l'en retire", true, (({ formations }) => formations.some(({ kind }) => kind === "red") && !formations.some(({ started }) => started))(planned(((state) => ({ ...state, zones: state.zones.map((zone) => ({ ...zone, capture: zone.x === 5 ? 50 : zone.capture })) }))(begun([{ type: "grunt", faction: 2, x: 1, y: 1 }])))));
  }));

  run.section("l'abri", () => {
    const at = (state, goals, role = null, unit = state.units[0]) => destinationOf(state, thinking, unit, goals, perceive(state, thinking, unit.faction), RULES, role);
    // Un canon bleu en (7, 1) tire de 2 à 3 cases sans bouger : (4, 1), où
    // le fantassin avancerait le plus, est sous son feu.
    const gunned = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "gun", faction: 2, x: 7, y: 1 }] });
    run.same("elle renonce à un peu de chemin pour finir hors du feu", { x: 3, y: 1, reason: "shelter" }, at(gunned, [{ x: 9, y: 1 }]));
    const goal = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }, { type: "gun", faction: 2, x: 7, y: 1 }], zones: [{ type: "town", x: 4, y: 1 }] });
    run.same("mais qui capture va sur sa zone, même sous le feu", { x: 4, y: 1, reason: "advance" }, at(goal, [{ x: 4, y: 1 }], "capture"));
    // Tout près aussi : à deux cases de sa ville, hors du feu, elle y va ;
    // sans rien à capturer, elle reste à l'abri.
    const close = field({ units: [{ type: "grunt", faction: 1, x: 2, y: 1 }, { type: "gun", faction: 2, x: 7, y: 1 }], zones: [{ type: "town", x: 4, y: 1 }] });
    run.same("même de tout près, quand rester serait plus sûr", { x: 4, y: 1, reason: "advance" }, at(close, [{ x: 4, y: 1 }], "capture"));
    run("comme avant, pour le duel : elle restait", null, patched(TUNING.shelter, { seize: false }, () => at(close, [{ x: 4, y: 1 }], "capture")));
    run("sans capture à faire, elle reste à l'abri", null, at(close, [{ x: 4, y: 1 }], "support"));
    const two = [{ x: 5, y: 0 }, { x: 5, y: 2 }];
    const grunt = [{ type: "grunt", faction: 1, x: 3, y: 1 }];
    run.same("à égalité, le meilleur couvert", { x: 5, y: 2, reason: "advance" }, at(field({ units: grunt, ground: { "5,2": "hedge" } }), two));
    run.same("à couvert égal, la case qui la cache, dans le brouillard", { x: 5, y: 0, reason: "advance" }, at(field({ units: grunt, ground: { "5,0": "wood", "5,2": "hedge" }, fog: true }), two));
    run.same("sans brouillard, se cacher ne compte pas : l'ordre de lecture", { x: 5, y: 0, reason: "advance" }, at(field({ units: grunt, ground: { "5,0": "hedge", "5,2": "wood" } }), two));
  });

  run.section("se faire réparer", () => {
    const at = (state, goals, role = null) => destinationOf(state, thinking, state.units[0], goals, perceive(state, thinking, "red"), RULES, role);
    const damaged = (state, integrity) => ({ ...state, units: state.units.map((unit, i) => (i === 0 ? { ...unit, integrity } : unit)) });
    const depots = field({ units: [{ type: "grunt", faction: 1, x: 3, y: 1 }], zones: [{ type: "camp", x: 2, y: 1, faction: 1 }, { type: "depot", x: 5, y: 1, faction: 1 }, { type: "town", x: 4, y: 0 }] });
    run.same("abîmée : au dépôt à sa portée, pas au camp qui recrute", { x: 5, y: 1, reason: "repair" }, at(damaged(depots, 50), [{ x: 9, y: 1 }]));
    run.same("peu abîmée : elle avance", { x: 6, y: 1, reason: "advance" }, at(damaged(depots, 90), [{ x: 9, y: 1 }]));
    run.same("qui capture et atteint sa zone : elle capture", { x: 4, y: 0, reason: "advance" }, at(damaged(depots, 50), [{ x: 4, y: 0 }], "capture"));
    const foreign = field({ units: [{ type: "grunt", faction: 1, x: 3, y: 1 }], zones: [{ type: "depot", x: 5, y: 1, faction: 2 }] });
    run.same("un dépôt ennemi ne la répare pas", { x: 6, y: 1, reason: "advance" }, at(damaged(foreign, 50), [{ x: 9, y: 1 }]));
  });

  run.section("ne pas bloquer une zone qui recrute", () => {
    const camp = field({ units: [{ type: "grunt", faction: 1, x: 4, y: 1 }], zones: [{ type: "camp", x: 4, y: 1, faction: 1 }] });
    const away = destinationOf(camp, thinking, camp.units[0], [], perceive(camp, thinking, "red"), RULES);
    run("sans but, sur une zone qui recrute : elle en part", true, away !== null && !(away.x === 4 && away.y === 1));
    const crossing = field({ units: [{ type: "grunt", faction: 1, x: 1, y: 1 }], zones: [{ type: "camp", x: 4, y: 1, faction: 1 }] });
    run("elle n'y finit pas sa route", true, (({ x, y }) => !(x === 4 && y === 1))(destinationOf(crossing, thinking, crossing.units[0], [{ x: 8, y: 1 }], perceive(crossing, thinking, "red"), RULES)));
    // Un char rouge, un camp rouge menacé par un fantassin bleu (loin du
    // fort rouge) : sa garde se tient à côté.
    const guarded = field({ units: [{ type: "tank", faction: 1, x: 5, y: 0 }, { type: "grunt", faction: 2, x: 10, y: 0 }], zones: [{ type: "camp", x: 8, y: 1, faction: 1 }] });
    const view = perceive(guarded, thinking, "red");
    const guard = assignmentsOf(thinking, view, objectivesOf(thinking, view)).find((assignment) => assignment.role === "defend" && assignment.objective.x === 8);
    run.same("la garde d'une zone qui recrute : à côté d'elle", [{ x: 8, y: 0 }, { x: 7, y: 1 }, { x: 9, y: 1 }, { x: 8, y: 2 }], guard?.goals);
  });

  // Le recrutement, sur le contenu du jeu : une plaine de 10 sur 3, le QG
  // rouge en (0, 1), le bleu en (9, 1), une base rouge en (1, 1), une ville
  // neutre en (5, 0) ; rouge joue, à l'ordinateur ; `funds` : ses fonds,
  // `zones` : des zones en plus.
  const warzone = ({ units = [], funds = 1000, zones = [] } = {}) => {
    const state = gameFromMap(
      {
        terrain: Array.from({ length: 3 }, () => Array(10).fill("plain")),
        factions: [{}, {}],
        units: [{ type: "infantry", faction: 2, x: 9, y: 0 }, ...units],
        zones: [{ type: "headquarters", x: 0, y: 1, faction: 1 }, { type: "headquarters", x: 9, y: 1, faction: 2 }, { type: "base", x: 1, y: 1, faction: 1 }, { type: "city", x: 5, y: 0 }, ...zones],
      },
      CONTENT,
      { factions: [{ color: "red", controller: "computer", team: null }, { color: "blue", controller: "human", team: null }], fog: false, baseIncome: 100 }
    );
    return { ...state, factions: state.factions.map((faction) => (faction.id === "red" ? { ...faction, funds } : faction)) };
  };
  const ours = (type) => ({ type, faction: "red", integrity: 100 });

  run.section("laisser libres les zones qui recrutent", () => {
    const go = (state, goals, role = null, firm = false) => destinationOf(state, thinking, state.units[0], goals, perceive(state, thinking, "red"), RULES, role, null, null, firm);
    const beside = field({ units: [{ type: "grunt", faction: 1, x: 3, y: 1 }], zones: [{ type: "camp", x: 4, y: 1, faction: 1 }] });
    run("même si c'est un but, elle ne s'y pose pas", null, go(beside, [{ x: 4, y: 1 }]));
    run.same("comme avant, pour le duel : un but y menait", { x: 4, y: 1, reason: "advance" }, patched(TUNING, { clearZones: false }, () => go(beside, [{ x: 4, y: 1 }])));
    run.same("sauf pour tenir son but coûte que coûte", { x: 4, y: 1, reason: "advance" }, go(beside, [{ x: 4, y: 1 }], null, true));
    run.same("ou à sec, si c'est sa source", { x: 4, y: 1, reason: "resupply" }, go(beside, [{ x: 4, y: 1 }], "resupply"));
    // Un char sur le camp, ses buts derrière des rochers : il ne peut pas
    // avancer, il libère quand même la zone.
    const shut = field({ units: [{ type: "tank", faction: 1, x: 4, y: 1 }], zones: [{ type: "camp", x: 4, y: 1, faction: 1 }], rocks: [0, 1, 2].map((y) => ({ x: 8, y })) });
    run("ses buts hors d'atteinte : elle part quand même", "clear", go(shut, [{ x: 10, y: 1 }])?.reason);
    // La même règle pour la zone d'un allié.
    const foreign = field({ units: [{ type: "grunt", faction: 1, x: 3, y: 1 }], zones: [{ type: "camp", x: 4, y: 1, faction: 2 }] });
    const allied = { ...foreign, factions: foreign.factions.map((faction) => ({ ...faction, team: "same" })) };
    run.same("la zone d'un allié compte, celle d'un ennemi non", [1, 0], [allied, foreign].map((state) => clearCells(thinking, perceive(state, thinking, "red")).size));

    // Frapper : le char sur la base va frapper d'à côté ; l'artillerie, qui
    // ne tire pas après avoir bougé, tire d'où elle est. Loin du QG, pour
    // qu'aucune alerte rouge ne s'en mêle.
    const struck = (units) => {
      const played = playFactionTurn(warzone({ units, funds: 0, zones: [{ type: "base", x: 5, y: 2, faction: 1 }] }), CONTENT, RULES);
      const attack = played.actions.find((action) => action.kind === "attack");
      return attack === undefined ? null : attack.unit.x === 5 && attack.unit.y === 2;
    };
    run("une unité sur la base frappe d'ailleurs si elle peut", false, struck([{ type: "light_tank", faction: 1, x: 5, y: 2 }, { type: "infantry", faction: 2, x: 7, y: 2 }]));
    run("une artillerie y tire sans bouger", true, struck([{ type: "artillery", faction: 1, x: 5, y: 2 }, { type: "infantry", faction: 2, x: 7, y: 2 }]));

    // Le bouclier : une artillerie bleue à 3 cases de la base la bombarde au
    // prochain tour ; la rouge, à 4 cases d'elle, ne peut pas la frapper.
    const shelled = (funds, units = [{ type: "artillery", faction: 1, x: 1, y: 0 }]) => warzone({ funds, units: [{ type: "artillery", faction: 2, x: 4, y: 1 }, ...units] });
    const viewOf = (state) => perceive(state, CONTENT, "red");
    const shields = (state) => {
      const view = viewOf(state);
      return [...shieldsOf(state, CONTENT, view, assignmentsOf(CONTENT, view, objectivesOf(CONTENT, view)), RULES).values()];
    };
    const base = (state) => state.zones.find((zone) => zone.type === "base");
    const poor = shelled(0);
    run.same("la base est menacée par l'artillerie", ["artillery"], threatsOn(CONTENT, viewOf(poor), base(poor)).map((enemy) => enemy.type));
    run.same("sans de quoi recruter : un bouclier sur la base", [{ x: 1, y: 1 }], shields(poor));
    run.same("de quoi recruter : pas de bouclier, la recrue en fera un", [], shields(shelled(1000)));
    run.same("une unité qui peut frapper l'attaquant frappe, sans faire bouclier", [], shields(shelled(0, [{ type: "light_tank", faction: 1, x: 1, y: 0 }])));
    const end = playFactionTurn(poor, CONTENT, RULES).state.units.find((unit) => unit.faction === "red");
    run.same("au tour joué, elle est sur la base", { x: 1, y: 1 }, { x: end.x, y: end.y });

    // Menacée, une zone recrute de toute façon, même sans besoin ni capteur.
    const hurried = (units) =>
      patched(TUNING.recruit, { minNeed: 10, floor: null }, () => {
        const state = warzone({ funds: 3000, units, zones: [{ type: "airport", x: 1, y: 2, faction: 1 }] });
        const view = viewOf(state);
        return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions;
      });
    const rush = hurried([{ type: "light_tank", faction: 2, x: 4, y: 1 }]);
    run.same("menacés, la base et l'aéroport recrutent au plus vite", ["airport true", "base true"], rush.map(({ zone, shield }) => `${zone.type} ${shield}`).sort());
    run("le journal le dit", 2, actionLines(rush).filter((line) => line.includes("en bouclier : la zone est menacée")).length);
    run.same("sans menace : rien", [], hurried([]));
  });

  run.section("le recrutement : le tableau général", () => {
    const { groups, notYet, doctrine } = TUNING.recruit;
    run.same("chaque type du contenu, dans un groupe au moins ou parmi ceux pas encore", Object.keys(CONTENT.units).sort(), [...new Set(Object.values(groups).flat()), ...notYet].sort());
    run.same("jamais dans un groupe et parmi ceux pas encore", [], notYet.filter((type) => groupsOf(type).length > 0));
    run.same("aucun type deux fois dans un même groupe", [], Object.entries(groups).filter(([, types]) => new Set(types).size !== types.length).map(([group]) => group));
    run.same("chaque groupe a sa part dans la doctrine", Object.keys(groups).sort(), Object.keys(doctrine).sort());
    run.same(
      "chaque modèle de formation n'admet que des groupes du tableau",
      [],
      Object.values(TUNING.formations.templates).flatMap((template) => template.escorts).filter((group) => !(group in groups))
    );
    run("la base de l'armée : les tanks et l'antichar", true, ["light_tank", "heavy_tank", "war_machine", "tank_hunter"].every((type) => groupsOf(type).includes("basic")));
    run.same("l'antichar, de la base seule : le lance-roquettes a le tir indirect", ["basic"], groupsOf("tank_hunter"));
    run.same("le croiseur, de trois groupes", ["recon", "antiAir", "naval"], groupsOf("cruiser"));
    // Un autre tableau, posé le temps d'un essai (tools/ai-duel.js) : le
    // groupe suit.
    const saved = TUNING.recruit.groups;
    TUNING.recruit.groups = { ...saved, indirect: [...saved.indirect, "tank_hunter"] };
    run.same("un autre tableau : les groupes le suivent", ["basic", "indirect"], groupsOf("tank_hunter"));
    TUNING.recruit.groups = saved;
    run.same("le tableau remis : les groupes aussi", ["basic"], groupsOf("tank_hunter"));
  });

  run.section("le recrutement : les besoins", () => {
    const state = warzone();
    const view = perceive(state, CONTENT, "red");
    const objectives = objectivesOf(CONTENT, view);
    const types = ["infantry", "light_tank", "artillery"];
    const empty = needsOf(CONTENT, view, objectives, [], types);
    const doctrine = (needs, type) => needs.get(type).doctrine;
    run("armée vide : la doctrine veut l'assaut, puis la capture, puis l'indirect", true, doctrine(empty, "light_tank") > doctrine(empty, "infantry") && doctrine(empty, "infantry") > doctrine(empty, "artillery"));
    run("sans capteur, des zones à prendre : les unités qui capturent en ont besoin", true, empty.get("infantry").capture > 0 && empty.get("light_tank").capture === 0);
    const full = needsOf(CONTENT, view, objectives, [1, 2, 3, 4].map(() => ours("infantry")), types);
    run("assez de capteurs : plus de besoin", 0, full.get("infantry").capture);
    run("un groupe déjà plein : sa doctrine baisse", true, doctrine(full, "infantry") < doctrine(empty, "infantry"));
    const shared = needsOf(CONTENT, view, objectives, [ours("artillery")], ["corvette", "artillery", "battleship"]);
    const doctrineOf = (type) => shared.get(type).doctrine;
    run(
      "de deux groupes, le cuirassé a le plus fort manque des leurs",
      true,
      Math.abs(doctrineOf("battleship") - Math.max(doctrineOf("corvette"), doctrineOf("artillery"))) < 1e-9
    );
    run("un type déjà nombreux : il varie moins", true, full.get("infantry").variety > 0 && full.get("light_tank").variety === 0);
    // Un char lourd bleu en vue : le chasseur de chars le menace
    // critiquement, l'artillerie sérieusement, l'infanterie pas du tout.
    // Le prix à part (TUNING.recruit.perPrice, vérifié ensuite).
    const heavy = perceive(warzone({ units: [{ type: "heavy_tank", faction: 2, x: 8, y: 0 }] }), CONTENT, "red");
    const counterNeeds = (types, mine = []) => withRecruit({ perPrice: null }, () => needsOf(CONTENT, heavy, objectivesOf(CONTENT, heavy), mine, types));
    const counters = counterNeeds(["tank_hunter", "artillery", "infantry"]);
    const counter = (type) => counters.get(type).counter;
    run("la riposte : d'abord ce qu'il craint critiquement, puis sérieusement", true, counter("tank_hunter") > counter("artillery") && counter("artillery") > 0);
    run("la riposte : rien pour ce qui n'est pas dans ses listes", 0, counter("infantry"));
    const answered = counterNeeds(["tank_hunter"], [ours("tank_hunter")]);
    run("déjà de quoi lui répondre : moins de riposte", true, answered.get("tank_hunter").counter < counter("tank_hunter"));
    // Rapportée au prix : la riposte d'un type, multipliée par
    // perPrice ÷ son coût.
    const priced = needsOf(CONTENT, heavy, objectivesOf(CONTENT, heavy), [], ["tank_hunter"]).get("tank_hunter").counter;
    run(
      "la riposte rapportée au prix : à perPrice ÷ son coût",
      true,
      Math.abs(priced - (counter("tank_hunter") * TUNING.recruit.perPrice) / CONTENT.units.tank_hunter.cost) < 1e-9
    );
    // La base : un besoin imposé en toute circonstance, qui croît les
    // premiers tours.
    const { need, turns } = TUNING.recruit.basic;
    run("la base : un besoin dès le premier tour, croissant", true, Math.abs(empty.get("light_tank").basic - need / turns) < 1e-9);
    const later = { ...view, turn: turns + 3 };
    run("puis plafonné", need, needsOf(CONTENT, later, objectives, [], types).get("light_tank").basic);
    run("rien hors de la base", 0, empty.get("infantry").basic);
    // La doctrine se ramène à ce que la faction peut recruter, pas à ce que
    // propose la zone : un aéroport ne fait pas viser toute l'armée aux
    // avions.
    const alone = needsOf(CONTENT, view, objectives, [], ["fighter"]).get("fighter").doctrine;
    const among = needsOf(CONTENT, view, objectives, [], ["fighter"], [], null, null, ["fighter", ...types]).get("fighter").doctrine;
    run("seule proposée, l'aérien viserait toute l'armée", 1, alone);
    run("parmi tout ce que la faction recrute : sa part de la doctrine", true, Math.abs(among - TUNING.recruit.doctrine.air / (TUNING.recruit.doctrine.air + TUNING.recruit.doctrine.capture + TUNING.recruit.doctrine.basic + TUNING.recruit.doctrine.indirect)) < 1e-9);
  });

  run.section("le recrutement : épargner pour un premier choix qui domine", () => noFloor(() => {
    // Des fonds pour une infanterie, pas pour un tank léger : avec la
    // doctrine d'une armée vide, le tank léger vient en tête, sans dominer
    // l'infanterie au double.
    const play = (saveDominance) =>
      withRecruit({ saveDominance }, () => {
        const state = warzone({ funds: 200 });
        const view = perceive(state, CONTENT, "red");
        return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions.map(({ kind, type }) => `${kind} ${type}`);
      });
    const greedy = play(null);
    run("sans condition, elle épargne pour son premier choix", true, greedy.length === 1 && greedy[0].startsWith("save"));
    run("un premier choix qui ne domine pas : elle prend ce qu'elle peut payer", true, play(1000).every((action) => action.startsWith("recruit")) && play(1000).length > 0);
  }));

  run.section("le recrutement : toutes zones ensemble", () => noFloor(() => {
    // Un aéroport rouge en (7, 2), plus près de l'ennemi que la base, et des
    // fonds pour une recrue de la base, pas pour un hélicoptère.
    const play = (together) =>
      withRecruit({ together }, () => {
        const state = warzone({ funds: 700, zones: [{ type: "airport", x: 7, y: 2, faction: 1 }] });
        const view = perceive(state, CONTENT, "red");
        return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions.map(({ kind, zone }) => `${kind} ${zone.type}`);
      });
    run.same("la base, au plus fort besoin, recrute la première", "recruit base", play(true)[0]);
    run.same("zone par zone, comme avant : l'aéroport épargne, et la base ne recrute rien", ["save airport"], play(false));
  }));

  run.section("le recrutement : la qualité", () => {
    const quality = { need: 1, turns: 1.5, beyond: 2 };
    const best = (group, income) => withRecruit({ quality }, () => [...group].sort((a, b) => fitOf(CONTENT, b, income) - fitOf(CONTENT, a, income))[0]);
    const indirect = ["artillery", "rocket_launcher"];
    run.same("tir indirect, un revenu de 400 : l'artillerie", "artillery", best(indirect, 400));
    run.same("de 1 000 : le lance-roquettes", "rocket_launcher", best(indirect, 1000));
    const basic = ["light_tank", "tank_hunter", "heavy_tank", "war_machine"];
    run.same("base, un revenu de 400 : le tank léger", "light_tank", best(basic, 400));
    run.same("de 750 : l'antichar", "tank_hunter", best(basic, 750));
    run("au budget, l'adéquation est entière", 1, withRecruit({ quality }, () => fitOf(CONTENT, "artillery", 400)));
    run("au-dessus du budget, au carré", (600 / 700) ** 2, withRecruit({ quality }, () => fitOf(CONTENT, "light_tank", 400)));
    const view = perceive(warzone(), CONTENT, "red");
    const types = ["light_tank", "heavy_tank", "war_machine", "infantry"];
    const needs = (income) => withRecruit({ quality }, () => needsOf(CONTENT, view, objectivesOf(CONTENT, view), [], types, [], null, null, types, income));
    const rich = needs(800);
    run("le meilleur de son groupe ne perd rien", 0, rich.get("heavy_tank").quality);
    run("un type moins adapté perd l'écart", true, rich.get("light_tank").quality < 0 && rich.get("war_machine").quality < 0);
    run("seul de son groupe : rien à perdre", 0, rich.get("infantry").quality);
    run("sans revenu donné : aucune qualité", 0, needs(null).get("light_tank").quality);
  });

  run.section("le recrutement : un type de plusieurs groupes", () => {
    // Trois artilleries : le tir indirect déborde, le naval manque de tout.
    const view = perceive(warzone(), CONTENT, "red");
    const types = ["corvette", "battleship", "artillery"];
    const doctrine = (bestGroup) =>
      withRecruit({ bestGroup }, () => needsOf(CONTENT, view, objectivesOf(CONTENT, view), [1, 2, 3].map(() => ours("artillery")), types));
    const best = doctrine(true);
    run("le cuirassé prend le manque du naval, comme la corvette", best.get("corvette").doctrine, best.get("battleship").doctrine);
    const mean = doctrine(false);
    run("à la moyenne, le tir indirect qui déborde le tire vers le bas", true, mean.get("battleship").doctrine < mean.get("corvette").doctrine);
  });

  run.section("les objectifs : la tête de pont", () => {
    // Une base neutre en (5, 2) : la ville neutre en (5, 0) est de son
    // secteur, à deux pas, quand les autres ancres sont à quatre au moins.
    const withFoothold = (foothold, play) => {
      const saved = TUNING.foothold;
      TUNING.foothold = foothold;
      try {
        return play();
      } finally {
        TUNING.foothold = saved;
      }
    };
    const captureAt = (state, x, y, foothold = 0.5) =>
      withFoothold(foothold, () => {
        const view = perceive(state, CONTENT, "red");
        return objectivesOf(CONTENT, view).find((objective) => objective.kind === "capture" && objective.x === x && objective.y === y);
      });
    // Un fantassin rouge en (2, 1), pour que la capture ait une note.
    const open = warzone({ units: [{ type: "infantry", faction: 1, x: 2, y: 1 }], zones: [{ type: "base", x: 5, y: 2 }] });
    run("la base neutre ouvre la ville de son secteur : la moitié de sa valeur", 0.5 * zoneWorth(CONTENT, { type: "city" }), captureAt(open, 5, 2).foothold);
    run("la ville, qui ne recrute pas, n'en a pas", 0, captureAt(open, 5, 0).foothold);
    run("elle compte dans la note", true, captureAt(open, 5, 2).score > captureAt(open, 5, 2, 0).score);
    run("sans tête de pont (0) : aucune", 0, captureAt(open, 5, 2, 0).foothold);
    // La ville déjà bleue : plus rien à ouvrir ; la base bleue : pas une tête
    // de pont, une zone ennemie.
    const blue = (state, type) => ({ ...state, zones: state.zones.map((zone) => (zone.type === type && zone.x === 5 ? { ...zone, faction: "blue", known: { red: "blue", blue: "blue" } } : zone)) });
    run("la ville déjà prise : plus rien à ouvrir", 0, captureAt(blue(open, "city"), 5, 2).foothold);
    run("une base ennemie n'est pas une tête de pont", 0, captureAt(blue(open, "base"), 5, 2).foothold);
  });

  run.section("les objectifs : le siège", () => {
    // La chute, à la main : 100 d'intégrité, 20 de réparation par tour,
    // à l'horizon de 3 tours.
    const fall = (strikers, delay = 0) => siegeFall(100, strikers, delay, 20);
    run("deux tirs de 50 le même tour : rasée ce tour-ci", 1, fall([{ turns: 1, damage: 50 }, { turns: 1, damage: 50 }]));
    run("un tir de 60 par tour : 40, réparée à 60, puis 0 au deuxième tour", 2, fall([{ turns: 1, damage: 60 }]));
    run("un tir de 45 par tour : la réparation la tient au-delà de l'horizon", null, fall([{ turns: 1, damage: 45 }]));
    run("un frappeur qui n'arrive qu'au deuxième tour", 2, fall([{ turns: 2, damage: 100 }]));
    run("une unité à déloger d'abord : un tour de plus", 2, fall([{ turns: 1, damage: 50 }, { turns: 1, damage: 50 }], 1));
    run("sous 20 par tour, la réparation efface tout", null, fall([{ turns: 1, damage: 20 }]));
    // Les dégâts d'un tir : la meilleure arme contre la classe de la zone, à
    // l'intégrité du tireur, moins les fortifications.
    const shooter = (type, integrity = 100) => ({ type, integrity, ammo: CONTENT.units[type].ammo });
    run("l'artillerie contre une base (structure fortifiée)", 45, siegeDamage(CONTENT, shooter("artillery"), { type: "base" }));
    run("contre une ville (structure légère)", 60, siegeDamage(CONTENT, shooter("artillery"), { type: "city" }));
    run("à moitié détruite, moitié moins (arrondi)", 30, siegeDamage(CONTENT, shooter("artillery", 50), { type: "city" }));
    run("le QG, fortifié de 20 % : 45 × 0,8", 36, siegeDamage(CONTENT, shooter("artillery"), { type: "headquarters" }));
    run("l'infanterie ne rase pas", 0, siegeDamage(CONTENT, shooter("infantry"), { type: "city" }));
    run("sans munitions, plus rien", 0, siegeDamage(CONTENT, { ...shooter("artillery"), ammo: 0 }, { type: "city" }));
    // Une ville bleue en (6, 2), une artillerie rouge à portée en (3, 2).
    const besieged = warzone({ units: [{ type: "artillery", faction: 1, x: 3, y: 2 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const siegeAt = (state, x, y) => siegeObjectives(CONTENT, perceive(state, CONTENT, "red")).find((siege) => siege.x === x && siege.y === y);
    const city = siegeAt(besieged, 6, 2);
    run("la ville bleue : un siège, à la valeur de sa capture", zoneWorth(CONTENT, { type: "city" }), city.worth);
    run.same("son frappeur, l'artillerie, à 60", ["artillery", 60], [city.strikers[0].unit.type, city.strikers[0].damage]);
    run("rasée en 2 tours, une note", true, city.fall === 2 && city.score > 0);
    run("la ville neutre ne s'assiège pas", undefined, siegeAt(besieged, 5, 0));
    run("ma propre base non plus", undefined, siegeAt(besieged, 1, 1));
    // Une infanterie bleue sur la ville : elle la protège, un tour de plus.
    const guarded = warzone({ units: [{ type: "artillery", faction: 1, x: 3, y: 2 }, { type: "infantry", faction: 2, x: 6, y: 2 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const held = siegeAt(guarded, 6, 2);
    run.same("protégée par l'infanterie, rasée un tour plus tard", ["infantry", 3], [held.guard?.type, held.fall]);
    // Le QG bleu, sous l'artillerie et un lance-roquettes : il tombe à 0,
    // mais ne devient pas neutre ; seule sa prise compte.
    const hq = siegeAt(warzone({ units: [{ type: "artillery", faction: 1, x: 7, y: 1 }, { type: "rocket_launcher", faction: 1, x: 6, y: 1 }] }), 9, 1);
    run("le QG tombe, mais sa note est nulle : à prendre", true, hq.headquarters && hq.fall !== null && hq.score === 0);
    // Les sièges joués, ou le journal seul (TUNING.siege.play).
    const withSiege = (patch, play) => {
      const saved = { ...TUNING.siege };
      Object.assign(TUNING.siege, patch);
      try {
        return play();
      } finally {
        Object.assign(TUNING.siege, saved);
      }
    };
    // Rien d'autre à faire : la garde du QG, que l'infanterie bleue menace,
    // et sa destruction passent sinon avant le siège.
    const siegeOnly = (play) => {
      const saved = { ...TUNING.weights };
      Object.assign(TUNING.weights, { defend: 0, destroy: 0, capture: 0 });
      try {
        return play();
      } finally {
        Object.assign(TUNING.weights, saved);
      }
    };
    const thought = siegeOnly(() => thinkOf(besieged, CONTENT, "red", RULES));
    run("un objectif parmi les autres, que le journal dit", true, thought.objectives.some((objective) => objective.kind === "siege") && journalLines(CONTENT, thought).some((line) => /^\d+\. Assiéger /.test(line)));
    run("sièges non joués : aucun objectif de siège", false, withSiege({ play: false }, () => thinkOf(besieged, CONTENT, "red", RULES).objectives.some((objective) => objective.kind === "siege")));
    // L'artillerie le mène, et va là d'où tirer sur la ville (à 2 ou 3 pas).
    const led = thought.assignments.find((assignment) => assignment.unit.type === "artillery");
    run("l'artillerie mène le siège de la ville", true, led.role === "siege" && led.objective.x === 6 && led.objective.y === 2);
    run("ses buts : les cases à sa portée de tir de la ville", true, led.goals.length > 0 && led.goals.every((goal) => [2, 3].includes(distance(goal, { x: 6, y: 2 }))));
    // Un tank léger ne mène pas le siège d'une base : 15 par tir, moins que
    // la réparation.
    const fort = warzone({ units: [{ type: "light_tank", faction: 1, x: 5, y: 2 }], zones: [{ type: "base", x: 6, y: 2, faction: 2 }] });
    run("un tank léger ne mène pas le siège d'une base", false, siegeOnly(() => thinkOf(fort, CONTENT, "red", RULES)).assignments.some((assignment) => assignment.role === "siege"));
    // Au tour : l'artillerie, déjà à portée, tire sur la ville.
    const played = siegeOnly(() => playFactionTurn(besieged, CONTENT, RULES));
    const shot = played.actions.find((action) => action.kind === "zoneAttack");
    run.same("au tour, l'artillerie tire sur la ville, pour le siège", ["artillery", 6, 2, "siege", 60], [shot?.unit.type, shot?.zone.x, shot?.zone.y, shot?.why, shot?.attack.damage]);
    run("la ville en garde la trace", 40, zoneAt(played.state, 6, 2).integrity);
    run("sièges non joués : aucun tir sur zone", false, withSiege({ play: false }, () => siegeOnly(() => playFactionTurn(besieged, CONTENT, RULES)).actions.some((action) => action.kind === "zoneAttack")));
    // Ce que vaut un tir sur zone (zoneValue), à la main.
    const cityZone = { type: "city", x: 6, y: 2, faction: "blue", integrity: 100, capture: 0 };
    const gunner = { id: 7, type: "artillery", faction: "red" };
    const worth = () => 400;
    const plan = (after, neutralized = false) => ({ before: 100, after, neutralized });
    const valueOf = (state, sieges, zone, p) => withSiege({ strike: 1, raze: 1, open: 1 }, () => zoneValue(state, CONTENT, sieges, worth)(zone, p, gunner));
    const nobody = { units: [] };
    run("hors des trois cas : rien", null, valueOf(nobody, new Map(), cityZone, plan(40)));
    run.same("pour son siège : la valeur à proportion des dégâts", { value: 240, why: "siege" }, valueOf(nobody, new Map([[7, { x: 6, y: 2 }]]), cityZone, plan(40)));
    run("un siège ailleurs ne compte pas", null, valueOf(nobody, new Map([[7, { x: 5, y: 0 }]]), cityZone, plan(40)));
    run.same("la raser : sa valeur entière", { value: 400, why: "raze" }, valueOf(nobody, new Map(), { ...cityZone, integrity: 60 }, { before: 60, after: 0, neutralized: true }));
    // Mon infanterie sur la ville, jauge à 50 : 150, il lui faut 200 ; à 40
    // d'intégrité, 140 : elle l'achève ce tour-ci.
    const capturing = { units: [{ id: 8, type: "infantry", faction: "red", x: 6, y: 2, integrity: 100, status: "ready" }] };
    run.same("ouvrir la capture : sa valeur entière", { value: 400, why: "open" }, valueOf(capturing, new Map(), { ...cityZone, capture: 50 }, plan(40)));
    run("jauge trop basse : rien", null, valueOf(capturing, new Map(), cityZone, plan(40)));
    const done = { units: [{ ...capturing.units[0], status: "done" }] };
    run("le capteur a déjà joué : rien", null, valueOf(done, new Map(), { ...cityZone, capture: 50 }, plan(40)));
    run("sans unité qui la blesse, aucun siège", undefined, siegeAt(warzone({ zones: [{ type: "city", x: 6, y: 2, faction: 2 }] }), 6, 2));
  });

  run.section("les objectifs : la capture discrète", () => {
    // Un chemin, remonté depuis l'arrivée : l'infanterie rouge en (2, 2),
    // 3 de mouvement, vers (8, 2) sur la plaine.
    const plain = warzone({ units: [{ type: "infantry", faction: 1, x: 2, y: 2 }] });
    const runnerView = perceive(plain, CONTENT, "red");
    const runner = runnerView.units.find((unit) => unit.type === "infantry");
    const path = pathTo(runnerView.fields.get(runner.id), 8, 2);
    run("le chemin : six cases, la dernière à l'arrivée", true, path.length === 6 && path.at(-1).x === 8 && path.at(-1).y === 2);
    run.same("ses tours : 1, 1, 1, puis 2, 2, 2", [1, 1, 1, 2, 2, 2], path.map((cell) => cell.turns));
    run.same("déjà sur place : aucun chemin", [], pathTo(runnerView.fields.get(runner.id), 2, 2));
    // Une ville bleue en (6, 2) ; l'infanterie bleue en (9, 0) est loin.
    const sneakAt = (state, x, y) => sneakObjectives(CONTENT, perceive(state, CONTENT, "red")).find((sneak) => sneak.x === x && sneak.y === y);
    const quiet = warzone({ units: [{ type: "infantry", faction: 1, x: 3, y: 2 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const city = sneakAt(quiet, 6, 2);
    run.same("le capteur : l'infanterie, à 1 tour ; 2 tours pour la prendre", ["infantry", 1, 2], [city.runner.unit.type, city.runner.turns, city.capture]);
    // Un tank léger bleu à côté de la ville : il l'intercepte.
    const watched = warzone({ units: [{ type: "infantry", faction: 1, x: 3, y: 2 }, { type: "light_tank", faction: 2, x: 7, y: 1 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const risky = sneakAt(watched, 6, 2);
    run("un tank léger à côté : le pire arrêt est sur la zone, avec lui", true, risky.stops.at(-1).enemies.some((enemy) => enemy.type === "light_tank") && risky.risk === risky.stops.at(-1).risk);
    run("moins sûre, moins bien notée", true, risky.safety < city.safety && risky.score < city.score);
    run("la sûreté : la valeur du capteur sur elle plus le risque", unitValue(CONTENT, risky.runner.unit) / (unitValue(CONTENT, risky.runner.unit) + risky.risk), risky.safety);
    // Au-delà de TUNING.sneak.reach tours : rien.
    const far = (reach) => {
      const saved = TUNING.sneak.reach;
      TUNING.sneak.reach = reach;
      try {
        return sneakAt(quiet, 6, 2);
      } finally {
        TUNING.sneak.reach = saved;
      }
    };
    run("hors d'atteinte (reach 0) : aucune", undefined, far(0));
    run("ma propre base ne se capture pas", undefined, sneakAt(quiet, 1, 1));
    // Non jouées (TUNING.sneak.play) : au journal, à part.
    const shown = noSneak(() => thinkOf(quiet, CONTENT, "red", RULES));
    run("non jouées : au journal, à part", true, noSneak(() => journalLines(CONTENT, shown)).some((line) => line.startsWith("- Capturer en douce ")));
    run("et pas parmi les objectifs", false, shown.objectives.some((objective) => objective.kind === "sneak"));
    // Vital ailleurs : l'infanterie est la plus proche de la ville neutre
    // en (5, 0), à prendre d'ordinaire ; elle ne part pas en douce.
    run("vitale pour une capture ordinaire : elle ne part pas", false, thinkOf(quiet, CONTENT, "red", RULES).assignments.some((assignment) => assignment.role === "sneak"));
    // Sans capture ordinaire qui compte (TUNING.weights.capture à 0),
    // elle est libre de partir.
    const sneakOnly = (play) => patched(TUNING.weights, { capture: 0 }, play);
    // Jouées : un objectif, que l'infanterie suit seule, vers la ville.
    const thought = sneakOnly(() => thinkOf(quiet, CONTENT, "red", RULES));
    const sneaking = thought.assignments.find((assignment) => assignment.role === "sneak");
    const best = thought.objectives.find((objective) => objective.kind === "sneak");
    run.same("jouées : l'infanterie part seule vers la mieux notée", { unit: "infantry", goals: [{ x: best.x, y: best.y }], formation: null }, { unit: sneaking.unit.type, goals: sneaking.goals, formation: sneaking.formation });
    run("aucune formation ne capture la même zone", false, thought.formations.some((formation) => formation.kind === "capture" && formation.objective.zone === best.zone));
    run("le journal dit son rôle", true, journalLines(CONTENT, thought).some((line) => / : capture discrète, objectif \d+ \(/.test(line)));
    // Pas assez sûre pour partir : le tank léger à côté de la ville.
    run("trop exposée : personne n'y part", false, sneakOnly(() => thinkOf(watched, CONTENT, "red", RULES)).assignments.some((assignment) => assignment.role === "sneak"));
    // Engagée au tour précédent : le même capteur, même si un autre est
    // plus près, et la barre plus basse pour continuer.
    const two = warzone({ units: [{ type: "infantry", faction: 1, x: 2, y: 2 }, { type: "infantry", faction: 1, x: 4, y: 2 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const engagedView = (state) => {
      const first = perceive(state, CONTENT, "red");
      const far = first.units.find((unit) => unit.x === 2);
      return { far, view: perceive(state, CONTENT, "red", RULES, { ...emptyMemory(), assignments: { [far.id]: "sneak:6,2" } }) };
    };
    const { far: engagedUnit, view: kept } = engagedView(two);
    const keptSneak = sneakObjectives(CONTENT, kept).find((sneak) => sneak.x === 6 && sneak.y === 2);
    run.same("engagé : le même capteur, le plus loin", { engaged: true, unit: engagedUnit.id }, { engaged: keptSneak.engaged, unit: keptSneak.runner.unit.id });
    run("sans mémoire : le plus proche", true, sneakAt(two, 6, 2).runner.unit.x === 4 && !sneakAt(two, 6, 2).engaged);
    // Au plus TUNING.sneak.max expéditions à la fois.
    const pair = warzone({ units: [{ type: "infantry", faction: 1, x: 3, y: 2 }, { type: "infantry", faction: 1, x: 3, y: 0 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    run("une expédition à la fois", 1, sneakOnly(() => thinkOf(pair, CONTENT, "red", RULES)).assignments.filter((assignment) => assignment.role === "sneak").length);
    run("deux, si le réglage le permet", 2, patched(TUNING.sneak, { max: 2 }, () => sneakOnly(() => thinkOf(pair, CONTENT, "red", RULES))).assignments.filter((assignment) => assignment.role === "sneak").length);
    // Au tour : il va sur la ville et commence sa capture, sans tirer.
    const next = warzone({ units: [{ type: "infantry", faction: 1, x: 5, y: 2 }], zones: [{ type: "city", x: 6, y: 2, faction: 2 }] });
    const played = sneakOnly(() => playFactionTurn(next, CONTENT, RULES));
    run("au tour : sur la ville, sa capture commencée", true, zoneAt(played.state, 6, 2).capture > 0);
    run("et il ne tire pas", false, played.actions.some((action) => action.kind === "attack" || action.kind === "zoneAttack"));
  });

  run.section("les objectifs : le capteur opportuniste", () => {
    // Un tank léger rouge en (6, 1) va détruire l'infanterie bleue en
    // (9, 0) ; une infanterie rouge plus loin. Rien d'autre ne la retient :
    // ni capture ordinaire, ni garde, ni capture discrète.
    const alone = (play) => patched(TUNING.weights, { capture: 0, defend: 0 }, () => noSneak(play));
    const scene = (x, y) => warzone({ units: [{ type: "light_tank", faction: 1, x: 6, y: 1 }, { type: "infantry", faction: 1, x, y }] });
    const roleOf = (thought) => thought.assignments.find((assignment) => assignment.unit.type === "infantry");
    // En (0, 2), la ville neutre en (5, 0) est à 3 tours : trop loin pour
    // une occasion ; elle suit le tank, autour de lui.
    const behind = alone(() => thinkOf(scene(0, 2), CONTENT, "red", RULES));
    const follower = roleOf(behind);
    const destroy = behind.formations.find((formation) => formation.kind === "destroy");
    run.same("loin de toute occasion : elle suit la formation de destruction", { role: "follow", follows: destroy.key }, { role: follower.role, follows: follower.follows });
    run.same("autour de sa tête", around(behind.view, { x: 6, y: 1 }), follower.goals);
    run("sans en être", false, destroy.members.some(({ unit }) => unit.type === "infantry"));
    run("le journal le dit", true, journalLines(CONTENT, behind).some((line) => / : suit la formation de destruction vers .+, à l'affût d'une zone à prendre, /.test(line)));
    // En (2, 2), la ville est à 2 tours : elle la saisit. L'infanterie bleue
    // pourrait l'y frapper, mais le tank, à côté, la couvre.
    const near = alone(() => thinkOf(scene(2, 2), CONTENT, "red", RULES));
    const seizer = roleOf(near);
    run.same("une occasion à 2 tours : elle la saisit", { role: "seize", goals: [{ x: 5, y: 0 }] }, { role: seizer.role, goals: seizer.goals });
    run("le journal le dit", true, journalLines(CONTENT, near).some((line) => / : saisit l'occasion, .+ en .+, à 2 tours, sûreté 100 %\./.test(line)));
    const city = near.view.zones.find(({ zone }) => zone.x === 5 && zone.y === 0);
    const infantry = seizer.unit;
    const covered = seizeOf(CONTENT, near.view, city.zone, city.side, infantry, 2);
    run("le tank la couvre : sa valeur se retranche du risque", true, covered.cover > 0 && covered.risk > 0 && covered.safety === 1);
    // Sans le tank, la même prise est exposée.
    const bare = warzone({ units: [{ type: "infantry", faction: 1, x: 2, y: 2 }] });
    const bareView = perceive(bare, CONTENT, "red");
    const bareCity = bareView.zones.find(({ zone }) => zone.x === 5 && zone.y === 0);
    const exposed = seizeOf(CONTENT, bareView, bareCity.zone, bareCity.side, bareView.units.find((unit) => unit.type === "infantry"), 2);
    run("sans couverture : moins sûre", true, exposed.cover === 0 && exposed.safety < 1);
    // Non joué : elle soutient.
    const off = patched(TUNING.opportunist, { play: false }, () => alone(() => thinkOf(scene(0, 2), CONTENT, "red", RULES)));
    run("non joué : ni suite ni occasion", false, ["follow", "seize"].includes(roleOf(off).role));
    // Au tour : elle ne tire pas.
    const played = alone(() => playFactionTurn(scene(2, 2), CONTENT, RULES));
    run("au tour, elle ne tire pas", false, played.actions.some((action) => action.kind === "attack" && action.unit.type === "infantry"));
  });

  run.section("les fronts", () => {
    // Le journal de rouge : deux secteurs pour la vérification, "0,0" à
    // gauche de x = 5, "9,0" à droite.
    const at = (x) => ({ key: x < 5 ? "0,0" : "9,0" });
    const red = (type) => ({ faction: "red", type, number: 1 });
    const blue = (type) => ({ faction: "blue", type, number: 1 });
    const journal = [
      { kind: "turn", faction: "blue" },
      { kind: "attack", unit: blue("light_tank"), from: { x: 3, y: 0 }, target: red("infantry"), to: { x: 2, y: 0 }, before: 100, after: 40 },
      { kind: "riposte", unit: red("infantry"), from: { x: 2, y: 0 }, target: blue("light_tank"), to: { x: 3, y: 0 }, before: 100, after: 90 },
      { kind: "round", turn: 7 },
      { kind: "turn", faction: "red" },
      { kind: "attack", unit: red("light_tank"), from: { x: 8, y: 0 }, target: blue("infantry"), to: { x: 9, y: 0 }, before: 100, after: 0 },
      { kind: "attack", unit: { type: "light_tank" }, from: null, target: null, to: null, before: null, after: null },
      { kind: "zoneAttack", unit: blue("artillery"), from: { x: 7, y: 2 }, zone: { type: "city", faction: "red" }, at: { x: 6, y: 2 }, before: 100, after: 55, neutralized: false },
    ];
    const old = { "0,0": { hit: 1, log: [{ turn: 1, dealt: 500, taken: 0 }] } };
    const read = frontsOf(CONTENT, old, journal, "red", at, 7);
    run.same(
      "à gauche, au tour 6 : 90 perdus (l'infanterie, 60 dégâts), 70 infligés (la riposte sur le tank, 10) ; frappé au tour 6",
      { hit: 6, log: [{ turn: 6, dealt: 70, taken: 90 }] },
      read["0,0"]
    );
    run.same("à droite, au tour 7 : 150 infligés, et la ville frappée", { hit: 7, log: [{ turn: 7, dealt: 150, taken: 0 }] }, read["9,0"]);
    run("le tour 1 sort de la fenêtre (5 tours)", false, read["0,0"].log.some((entry) => entry.turn === 1));
    run.same("et la mémoire d'avant ne change pas", { hit: 1, log: [{ turn: 1, dealt: 500, taken: 0 }] }, old["0,0"]);
    // Le front de rouge chez elle, au tour 10 : son QG et sa base, un char
    // léger à elle à côté ; l'infanterie bleue au loin.
    const home = { ...warzone({ units: [{ type: "light_tank", faction: 1, x: 2, y: 1 }] }), turn: 10 };
    const frontOf = (state, fronts = {}) => {
      const view = perceive(state, CONTENT, "red");
      const sectors = sectorPostures(CONTENT, view, postureOf(CONTENT, view));
      const objectives = objectivesOf(CONTENT, view);
      const { assignments } = planOf(CONTENT, view, objectives);
      const key = view.sectors.at(0, 1).key;
      return frontsView(CONTENT, view, sectors, objectives, assignments, typeof fronts === "function" ? fronts(key) : fronts).find((front) => front.sector.key === key);
    };
    const quiet = frontOf(home);
    run.same("chez elle, rien de menacé, jamais frappée : tenu", { held: true, threats: 0, calm: Infinity, exchange: null }, { held: quiet.held, threats: quiet.threats, calm: quiet.calm, exchange: quiet.exchange });
    const hit = frontOf(home, (key) => ({ [key]: { hit: 9, log: [] } }));
    run.same("frappée au tour d'avant : on s'y bat", { held: false, why: "fighting", calm: 1 }, { held: hit.held, why: hit.why, calm: hit.calm });
    const losing = frontOf(home, (key) => ({ [key]: { hit: 7, log: [{ turn: 7, dealt: 100, taken: 300 }] } }));
    run.same("calme depuis 3 tours, mais perdant : pas tenu", { held: false, why: "losing", calm: 3 }, { held: losing.held, why: losing.why, calm: losing.calm });
    const winning = frontOf(home, (key) => ({ [key]: { hit: 7, log: [{ turn: 7, dealt: 300, taken: 100 }] } }));
    run.same("calme depuis 3 tours, et gagnant : tenu", { held: true, exchange: 3 }, { held: winning.held, exchange: winning.exchange });
    // Un tank lourd bleu près du QG rouge : plus de force ennemie que la
    // sienne autour de ses zones.
    const pressed = frontOf({ ...warzone({ units: [{ type: "heavy_tank", faction: 2, x: 3, y: 1 }] }), turn: 10 });
    run.same("plus de force ennemie que la sienne autour : menacé", { held: false, why: "threat" }, { held: pressed.held, why: pressed.why });
    // Au journal.
    const lines = journalLines(CONTENT, thinkOf(home, CONTENT, "red", RULES));
    run("au journal : ses fronts", true, lines.includes(TUNING.axis.play ? "Fronts :" : "Fronts, sans effet encore :") && lines.some((line) => /^- Front en .+ : tenu ; jamais frappé, aucun échange, /.test(line)));
    // La mémoire les tire de son journal, en fin de tour.
    const played = playFactionTurn(home, CONTENT, RULES);
    const memory = readMemory(played.state, CONTENT, "red");
    run("le carnet garde ses fronts", true, typeof memory.fronts === "object" && memory.version === MEMORY_VERSION);
    const broken = { ...played.state, notes: { ...played.state.notes, red: { ...played.state.notes.red, fronts: { "0,1": { hit: "hier", log: [] } } } } };
    run.same("un front abîmé : le carnet est oublié", emptyMemory(), readMemory(broken, CONTENT, "red"));
  });

  run.section("l'axe", () => {
    // Une plaine de 24 sur 3 : le QG rouge à gauche ; à droite le QG bleu ;
    // à gauche une ville bleue et une ville rouge, un char léger rouge entre
    // elles ; une infanterie bleue près de son QG.
    const plain = (units = []) =>
      gameFromMap(
        {
          terrain: Array.from({ length: 3 }, () => Array(24).fill("plain")),
          factions: [{}, {}],
          units: [{ type: "infantry", faction: 2, x: 23, y: 0 }, { type: "light_tank", faction: 1, x: 6, y: 1 }, ...units],
          zones: [{ type: "headquarters", x: 0, y: 1, faction: 1 }, { type: "headquarters", x: 23, y: 1, faction: 2 }, { type: "city", x: 6, y: 0, faction: 2 }, { type: "city", x: 6, y: 2, faction: 1 }],
        },
        CONTENT,
        { factions: [{ color: "red", controller: "computer", team: null }, { color: "blue", controller: "human", team: null }], fog: false, baseIncome: 100 }
      );
    // Le surplus : le char, et l'infanterie rouge si on en pose une.
    const axisIn = (state, memory = null) => {
      const view = perceive(state, CONTENT, "red");
      const spare = view.units.filter((unit) => unit.type === "light_tank" || unit.type === "infantry");
      return axisOf(CONTENT, { ...view, memory: { ...view.memory, axis: memory } }, [{ surplus: spare }, { surplus: [] }]);
    };
    const empty = axisOf(CONTENT, perceive(plain(), CONTENT, "red"), [{ surplus: [] }]);
    run.same("sans surplus, aucun axe", { axis: null, candidates: [] }, empty);
    const alone = axisIn(plain());
    run.same("le char seul : aucun capteur, pas prêt", { ready: false, capturer: false }, { ready: alone.axis.ready, capturer: alone.axis.capturer });
    // Une infanterie rouge en plus, et un tank lourd bleu devant son QG :
    // le QG, mieux noté, n'est pas prêt.
    const withGrunt = (more = []) => plain([{ type: "infantry", faction: 1, x: 5, y: 1 }, { type: "heavy_tank", faction: 2, x: 22, y: 1 }, ...more]);
    const { axis, candidates } = axisIn(withGrunt());
    run.same("les candidates : les deux zones bleues", ["23,1", "6,0"], candidates.map((candidate) => candidate.key).sort());
    const home = candidates.find((candidate) => candidate.key === "23,1");
    run("le QG bleu, mieux noté, gardé : pas prêt", true, home.score > candidates.find((candidate) => candidate.key === "6,0").score && !home.ready);
    const city = zoneWorth(CONTENT, zoneAt(plain(), 6, 0));
    run.same(
      "l'axe : la ville bleue, sans défense à portée, prête, passe devant ; depuis ce tour",
      { key: "6,0", gain: city, defense: 0, mass: 850, capturer: true, ready: true, missing: 0, since: 1 },
      { key: axis.key, gain: axis.gain, defense: axis.defense, mass: axis.mass, capturer: axis.capturer, ready: axis.ready, missing: axis.missing, since: axis.since }
    );
    run.same("la même zone au tour d'avant : elle garde sa date", 1, axisIn({ ...withGrunt(), turn: 5 }, { key: "6,0", since: 1 }).axis.since);
    run.same("une autre zone au tour d'avant, plus candidate : celle-ci, depuis ce tour", 5, axisIn({ ...withGrunt(), turn: 5 }, { key: "3,3", since: 1 }).axis.since);
    // Deux tanks lourds bleus près de la ville : elle n'est plus prête.
    const guarded = axisIn(withGrunt([{ type: "heavy_tank", faction: 2, x: 8, y: 0 }, { type: "heavy_tank", faction: 2, x: 8, y: 2 }]));
    const cityThen = guarded.candidates.find((candidate) => candidate.key === "6,0");
    run.same("gardée par deux tanks lourds : je rassemble, il en manque", { ready: false, missing: TUNING.axis.ratio * cityThen.defense - cityThen.assembled }, { ready: cityThen.ready, missing: cityThen.missing });
    run("une zone prête passe devant une mieux notée qui ne l'est pas", true, guarded.candidates.every((candidate, index) => index === 0 || !candidate.ready || guarded.candidates[index - 1].ready));
    // La poussée : le surplus de l'axe y cède ses affectations.
    const pushIn = (state, play = true) =>
      patched(TUNING.axis, { play }, () => {
        const view = perceive(state, CONTENT, "red");
        const idle = view.units.map((unit) => ({ unit, role: "support", objective: null, goals: [], turns: null, formation: null }));
        const spare = view.units.filter((unit) => unit.type === "light_tank" || unit.type === "infantry");
        const { axis: chosen } = axisOf(CONTENT, view, [{ surplus: spare }]);
        return { chosen, plan: pushOf(CONTENT, view, chosen, idle) };
      });
    const ready = pushIn(withGrunt());
    const roleOf = (plan, type) => plan.find((assignment) => assignment.unit.type === type);
    run.same("prête : l'infanterie part à l'assaut de la ville", { role: "assault", goals: [{ x: 6, y: 0 }], key: "push:6,0" }, (({ role, goals, objective }) => ({ role, goals, key: objectiveKey(objective) }))(roleOf(ready.plan, "infantry")));
    run.same("le char pousse autour d'elle", { role: "push", goals: around(perceive(withGrunt(), CONTENT, "red"), { x: 6, y: 0 }) }, (({ role, goals }) => ({ role, goals }))(roleOf(ready.plan, "light_tank")));
    run.same("sans la poussée jouée : les affectations ne changent pas", ["support", "support"], pushIn(withGrunt(), false).plan.map(({ role }) => role));
    // Loin : le char rouge près de son QG, la ville bleue gardée de deux
    // tanks lourds : rien n'est prêt, le surplus qui peut venir rassemble, à
    // 2 tours de la zone de l'axe, sur sa route.
    const far = plain([{ type: "heavy_tank", faction: 2, x: 8, y: 0 }, { type: "heavy_tank", faction: 2, x: 8, y: 2 }]);
    const away = { ...far, units: far.units.map((unit) => (unit.type === "light_tank" && unit.faction === "red" ? { ...unit, x: 1, y: 0 } : unit)) };
    const gathering = pushIn(away);
    const tank = roleOf(gathering.plan, "light_tank");
    const tankField = perceive(away, CONTENT, "red").fields.get(tank.unit.id);
    run.same("pas prête : le char rassemble", { ready: false, role: "gather" }, { ready: gathering.chosen.ready, role: tank.role });
    const { zone } = gathering.chosen;
    run(
      "il se poste à 2 tours de la zone, pas plus près",
      true,
      tank.goals.length === 1 && turnsNear(tankField, zone.x, zone.y) - turnsAt(tankField, tank.goals[0].x, tank.goals[0].y) >= TUNING.axis.stage
    );
    // Engagée au tour d'avant, hors de son secteur tenu : elle reste de la
    // poussée.
    const engaged = (() => {
      const view = perceive(withGrunt(), CONTENT, "red");
      const grunt = view.units.find((unit) => unit.type === "infantry");
      const remembered = { ...view, memory: { ...view.memory, assignments: { [grunt.id]: "push:6,0" } } };
      return axisOf(CONTENT, remembered, [{ surplus: [] }], []).axis;
    })();
    run.same("engagée au tour d'avant : sans surplus, la poussée continue avec elle", ["infantry"], engaged?.units.map((unit) => unit.type));

    // Au carnet : l'axe du tour, gardé un tour sans surplus.
    const memory = updateMemory(plain(), CONTENT, "red", emptyMemory(), null, null, null, null, null, axis);
    run.same("le carnet note l'axe", { key: "6,0", since: 1 }, memory.axis);
    run.same("sans axe ce tour-ci, il le garde", memory.axis, updateMemory(plain(), CONTENT, "red", memory, null, null, null, null, null, null).axis);
  });

  run.section("le recrutement : la vitesse des capteurs", () => {
    // Deux zones neutres : la ville en (5, 0), un aéroport en (5, 2) ; les
    // tours de chaque recrue, posés à la main (`table`, Infinity : elle n'y
    // arrive pas).
    const speed = 0.5;
    const delay = 0.3;
    const speedOf = (table, { types = Object.keys(table), state = warzone({ zones: [{ type: "airport", x: 5, y: 2 }] }), need = speed, mine = [] } = {}) => {
      const view = perceive(state, CONTENT, "red");
      const turnsTo = (type, cell) => table[type][`${cell.x},${cell.y}`] ?? Infinity;
      const needs = withRecruit({ speed: { need, delay, grace: 2, scarce: true } }, () => needsOf(CONTENT, view, objectivesOf(CONTENT, view), mine, types, [], null, turnsTo, types, null));
      return Object.fromEntries(types.map((type) => [type, needs.get(type).speed]));
    };
    const far = speedOf({ biker: { "5,0": 1, "5,2": 1 }, grenadier: { "5,0": 5, "5,2": 5 }, infantry: { "5,0": 3, "5,2": 3 } });
    run("le plus rapide ne perd rien", 0, far.biker);
    // Les deux premiers tours de route sont une marge (grace) : à cinq
    // tours, trois de trop.
    run("le grenadier, à cinq tours contre un, perd ce qui lui manque", true, Math.abs(far.grenadier + speed * (1 - 1 / (1 + 3 * delay))) < 1e-9);
    run("l'infanterie, plus rapide que lui, perd moins", true, far.grenadier < far.infantry && far.infantry < 0);
    // Seul à atteindre l'aéroport, le grenadier n'a personne de plus rapide
    // sur SA cible : rien à perdre, même si le motard file vers la ville.
    run.same("seul sur sa cible, le grenadier ne perd rien", { biker: 0, grenadier: 0 }, speedOf({ biker: { "5,0": 1 }, grenadier: { "5,0": 3, "5,2": 3 } }));
    run.same("à deux tours au plus, tous à égalité : la marge", { biker: 0, grenadier: 0 }, speedOf({ biker: { "5,0": 1 }, grenadier: { "5,0": 2 } }));
    // Assez de capteurs (trois zones à prendre, trois grenadiers) : la
    // vitesse ne compte plus.
    run("assez de capteurs : aucune", 0, speedOf({ biker: { "5,0": 1 }, grenadier: { "5,0": 5 } }, { mine: [1, 2, 3].map(() => ours("grenadier")) }).grenadier);
    run("sans vitesse (need 0) : aucune", 0, speedOf({ biker: { "5,0": 1 }, grenadier: { "5,0": 3 } }, { need: 0 }).grenadier);
    // Les zones neutres seulement : la ville bleue et le QG bleu ne comptent
    // pas.
    const taken = warzone();
    const blueCity = { ...taken, zones: taken.zones.map((zone) => (zone.type === "city" ? { ...zone, faction: "blue", known: { red: "blue", blue: "blue" } } : zone)) };
    run.same("rien de neutre à prendre : aucune", { biker: 0, grenadier: 0 }, speedOf({ biker: { "5,0": 1, "9,1": 2 }, grenadier: { "5,0": 5, "9,1": 7 } }, { state: blueCity }));
  });

  run.section("le recrutement : la réserve", () => {
    // Un classement écrit à la main : la base veut un tank lourd (0,5),
    // l'aéroport un bombardier (0,3), puis un hélicoptère.
    const base = { x: 1, y: 1 };
    const airport = { x: 2, y: 1 };
    const option = (zone, type, need, funds) => ({ zone, type, need, cost: CONTENT.units[type].cost, affordable: CONTENT.units[type].cost <= funds });
    const ranked = (funds) => [option(base, "heavy_tank", 0.5, funds), option(airport, "bomber", 0.3, funds), option(airport, "attack_helicopter", 0.25, funds)];
    const reserve = (funds, income, list = ranked(funds), share = 0.5) => withRecruit({ reserve: share === null ? null : { share } }, () => reserveOf(list, funds, income));
    run.same("hors des fonds : ce qui manquera après un tour de revenu", { zone: airport, type: "bomber", amount: 2000 - 700 }, reserve(1500, 700));
    run.same("peu de fonds : tous", { zone: airport, type: "bomber", amount: 800 }, reserve(800, 700));
    run.same("dans les fonds : son prix, il sera pris ce tour-ci", { zone: airport, type: "bomber", amount: 2000 }, reserve(2500, 700));
    run("trop loin, à plus de deux tours de revenu : aucune", null, reserve(100, 500));
    run("un besoin sous la moitié du premier : aucune", null, reserve(1500, 700, [option(base, "heavy_tank", 0.5, 1500), option(airport, "bomber", 0.2, 1500)]));
    run("la zone du premier choix n'en a pas besoin : aucune", null, reserve(1500, 700, [option(base, "heavy_tank", 0.5, 1500), option(base, "war_machine", 0.4, 1500)]));
    run("sans réserve (null) : aucune", null, reserve(1500, 700, ranked(1500), null));
  });

  run.section("le recrutement : épargner pour le même rôle", () => noFloor(() => {
    // Seule la base compte, et un budget large : le tank lourd vient en tête,
    // hors des fonds mais à deux tours, le tank léger payable bien derrière.
    const play = (saveForRole) =>
      withRecruit(
        {
          saveForRole,
          quality: { need: 1, turns: 5, beyond: 2 },
          doctrine: { capture: 0, recon: 0, basic: 1, indirect: 0, antiAir: 0, air: 0, naval: 0, support: 0 },
          capture: 0,
          groups: { ...TUNING.recruit.groups, recon: [], indirect: [] },
        },
        () => {
          const state = warzone({ funds: 700 });
          const view = perceive(state, CONTENT, "red");
          return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions.map(({ kind, type }) => `${kind} ${type}`);
        }
      );
    run.same("elle attend son tank lourd plutôt que d'acheter un tank léger", ["save heavy_tank"], play(true));
    run.same("sans la règle, le tank léger payable passe", ["recruit light_tank"], play(false));
  }));

  run.section("le recrutement : le seuil", () => {
    // Un seuil hors d'atteinte : rien ne se recrute ni ne s'épargne ; sans
    // seuil, la base recrute ou épargne.
    const play = (minNeed) => {
      const saved = TUNING.recruit.minNeed;
      TUNING.recruit.minNeed = minNeed;
      try {
        const state = warzone();
        const view = perceive(state, CONTENT, "red");
        return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions.filter((action) => action.kind === "recruit" || action.kind === "save").length;
      } finally {
        TUNING.recruit.minNeed = saved;
      }
    };
    run("aucun besoin au-dessus du seuil : rien (sans le minimum)", 0, patched(TUNING.recruit, { floor: null }, () => play(10)));
    run("sans seuil : une recrue, ou l'épargne pour elle", 1, play(null));
  });

  run.section("le recrutement : le siège", () => patched(TUNING.recruit.siege, { need: 1 }, () => {
    // Un tank léger rouge près d'une ville bleue : son tir ne passe pas la
    // réparation, le siège ne tombe pas.
    const state = warzone({ units: [{ type: "light_tank", faction: 1, x: 5, y: 1 }], zones: [{ type: "city", x: 6, y: 0, faction: 2 }] });
    const view = perceive(state, CONTENT, "red");
    const open = siegesOpen(CONTENT, view);
    run.same("le siège qui ne tombe pas : la ville bleue", [{ x: 6, y: 0 }], open.map(({ zone }) => ({ x: zone.x, y: zone.y })));
    // Depuis la base rouge, à 3 tours : une artillerie ferait tomber la ville.
    const needs = (sieges, strikeTo = () => 3) =>
      needsOf(CONTENT, view, objectivesOf(CONTENT, view), state.units.filter((unit) => unit.faction === "red"), ["artillery", "infantry"], [], null, null, ["artillery", "infantry"], null, sieges, strikeTo);
    const withSiege = needs(open);
    run("l'artillerie a un besoin de siège, pour la ville", true, withSiege.get("artillery").siege > 0 && withSiege.get("artillery").besieges === open[0]);
    run.same("l'infanterie, qui ne la blesse pas, aucun", { siege: 0, besieges: null }, (({ siege, besieges }) => ({ siege, besieges }))(withSiege.get("infantry")));
    run("plus loin, il pèse moins", true, needs(open, () => 6).get("artillery").siege < withSiege.get("artillery").siege);
    run.same("au-delà de sa portée (reach), rien", 0, needs(open, () => TUNING.recruit.siege.reach + 1).get("artillery").siege);
    run.same("sans siège, rien", 0, needs([]).get("artillery").siege);
    run("il s'ajoute au besoin", true, Math.abs(withSiege.get("artillery").need - needs([]).get("artillery").need - withSiege.get("artillery").siege) < 1e-9);
    run.same("sans besoin de siège réglé : aucun siège à servir", null, patched(TUNING.recruit.siege, { need: 0 }, () => siegesOpen(CONTENT, view)));
  }));

  run.section("le recrutement : le minimum", () => {
    // Rien d'assez voulu (le seuil hors d'atteinte) : la base recrute au
    // moins l'unité qui capture la moins chère, l'infanterie.
    const play = (patch, funds = 1000) =>
      patched(TUNING.recruit, { minNeed: 10, ...patch }, () => {
        const state = warzone({ funds });
        const view = perceive(state, CONTENT, "red");
        return recruitTurn(state, CONTENT, view, objectivesOf(CONTENT, view), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type)).actions;
      });
    const floor = play({ floor: "patient" });
    run.same("rien d'assez voulu : l'infanterie, au minimum", [{ kind: "recruit", type: "infantry", floor: true }], floor.map(({ kind, type, floor: least }) => ({ kind, type, floor: least })));
    run("le journal le dit", true, actionLines(floor).some((line) => / recrute .+ pour 150, le minimum, /.test(line)));
    run.same("sans le minimum : rien", [], play({ floor: null }));
    run.same("trop pauvre : rien", [], play({ floor: "always" }, 100));
    // Patient : pas s'il retarde l'achat épargné. 400 à épargner, revenu
    // 250 : avec 300 en main, il manque 100, un tour ; après l'infanterie
    // (150), 250, un tour encore. Avec 250 en main, il manque 150, un tour ;
    // après elle, 300 : deux tours.
    run("300 en main : l'infanterie ne retarde pas l'épargne", false, delaysSaving(400, 300, 150, 250));
    run("250 en main : elle la retarde d'un tour", true, delaysSaving(400, 250, 150, 250));
    run("rien à épargner de plus : jamais", false, delaysSaving(400, 600, 150, 250));
    run("sans revenu : toujours", true, delaysSaving(400, 300, 150, 0));
  });

  run.section("le recrutement : combler les formations", () => {
    const state = warzone();
    const view = perceive(state, CONTENT, "red");
    const objectives = objectivesOf(CONTENT, view);
    const capture = { kind: "capture", x: 9, y: 1, score: 300 };
    run("le modèle de capture admet l'assaut d'abord", 0, escortRank(CONTENT, capture, "light_tank"));
    run("mais pas l'indirect", -1, escortRank(CONTENT, capture, "artillery"));
    // Une capture menée en (1, 1), à qui il manque les trois quarts de sa
    // force ; une destruction complète, qu'on ne comble pas.
    const lead = { unit: { x: 1, y: 1 }, role: "lead" };
    const formations = [
      { kind: "capture", objective: capture, members: [lead], force: 100, wanted: 400, max: 4 },
      { kind: "destroy", objective: { kind: "destroy", x: 5, y: 1, score: 200, unit: { type: "infantry" } }, members: [lead], force: 900, wanted: 400, max: 4 },
    ];
    const gaps = gapsOf(formations);
    run.same("seule la capture a un trou à combler", [{ kind: "capture", gap: 0.75, weight: 1 }], gaps.map(({ objective, gap, weight }) => ({ kind: objective.kind, gap, weight })));
    const types = ["infantry", "light_tank", "artillery"];
    const near = needsOf(CONTENT, view, objectives, [], types, gaps, null, () => 1);
    run("un tank léger la comble", true, near.get("light_tank").fill > 0 && near.get("light_tank").fills === gaps[0]);
    run("pas l'artillerie, que son modèle n'admet pas", 0, near.get("artillery").fill);
    const far = needsOf(CONTENT, view, objectives, [], types, gaps, null, () => 2);
    run("à deux tours de sa tête, la recrue la comble moitié moins", near.get("light_tank").fill / 2, far.get("light_tank").fill);
    run("hors d'atteinte de sa tête : rien", 0, needsOf(CONTENT, view, objectives, [], types, gaps, null, () => Infinity).get("light_tank").fill);
    const armored = needsOf(CONTENT, view, objectives, [1, 2, 3].map(() => ours("light_tank")), types, gaps, null, () => 1);
    run("l'assaut tient déjà sa part de la doctrine : il ne comble plus rien", 0, armored.get("light_tank").fill);
    // Une capture qui a sa force, mais rien contre un hélicoptère vu.
    const lack = lackOf(CONTENT, { kind: "capture", opposition: { units: [{ unit: { type: "attack_helicopter", integrity: 100 } }] } }, []);
    const complete = gapsOf([{ kind: "capture", objective: capture, members: [lead, { unit: { x: 2, y: 1 }, role: "escort" }], force: 900, wanted: 400, max: 3, lack }]);
    const answering = needsOf(CONTENT, view, objectives, [], ["anti_air_tank", "light_tank"], complete, null, () => 1);
    run("elle a sa force : la recrue qui répond à ce qu'elle a vu la comble", true, answering.get("anti_air_tank").fill > 0);
    run("pas celle qui n'apporterait que de la force", 0, answering.get("light_tank").fill);
  });

  run.section("le recrutement : combler les garnisons", () => {
    // L'infanterie bleue oubliée : aucun ennemi autour, de pures garnisons.
    const view = { ...perceive(warzone(), CONTENT, "red"), known: [] };
    const objectives = objectivesOf(CONTENT, view);
    const vacancies = vacanciesOf(CONTENT, view, objectives, []);
    run.same("vides : le QG et la base, le QG d'abord", ["0,1", "1,1"], vacancies.vacant.map(({ objective }) => `${objective.x},${objective.y}`));
    run.same("sans armée, aucune place en garnison", 0, vacancies.room);
    const types = ["artillery", "light_tank", "scout", "fighter"];
    const needs = (room, fog, turns = 1) =>
      needsOf(CONTENT, { ...view, fog }, objectives, [], types, [], { ...vacancies, room, cheapest: 400 }, () => turns);
    const roomy = needs(5000, false);
    run.same("une garde fixe la comble, le QG d'abord", { garrison: TUNING.recruit.garrison, holds: "0,1" }, { garrison: roomy.get("artillery").garrison, holds: `${roomy.get("artillery").holds.objective.x},${roomy.get("artillery").holds.objective.y}` });
    run("pas un tank, qui n'est pas fait pour garder", 0, roomy.get("light_tank").garrison);
    run("sans brouillard, pas une patrouille", 0, roomy.get("scout").garrison);
    run("à deux tours, moitié moins", TUNING.recruit.garrison / 2, needs(5000, false, 2).get("artillery").garrison);
    run("hors d'atteinte : rien", 0, needs(5000, false, Infinity).get("artillery").garrison);
    run("hors de la part permise : pas de garde fixe", 0, needs(500, false).get("artillery").garrison);
    const fogged = needs(0, true);
    run("dans le brouillard, une patrouille la comble, hors de la part permise", TUNING.recruit.garrison, fogged.get("scout").garrison);
    run("une patrouille plus chère, à proportion de son prix", (TUNING.recruit.garrison * 400) / CONTENT.units.fighter.cost, fogged.get("fighter").garrison);
    const recruit = { kind: "recruit", zone: { type: "base", x: 1, y: 1, faction: "red" }, type: "scout", cost: 400, need: 0.5, needs: [{ type: "scout", need: 0.5 }], fills: null, holds: { x: 0, y: 1 } };
    run("le journal le dit", true, actionLines([recruit]).some((line) => line.includes("pour la garnison en 0,1")));
  });

  run.section("le recrutement : le tour", () => {
    const state = warzone({ funds: 2000 });
    const turn = playFactionTurn(state, CONTENT, RULES);
    const recruit = turn.actions.find((action) => action.kind === "recruit");
    const unit = turn.state.units.find((other) => other.id === recruit?.unitId);
    run.same("en fin de tour, la base recrute", { x: 1, y: 1, status: "done" }, unit && { x: unit.x, y: unit.y, status: unit.status });
    run("payée de ses fonds", 2000 - recruit?.cost, turn.state.factions.find((faction) => faction.id === "red").funds);
    run("l'état reste valide", true, validateGameState(turn.state, CONTENT).success);
    // Sans fonds : elle épargne pour une unité que son revenu lui paie en
    // TUNING.recruit.saveTurns tours au plus, et ne recrute rien.
    const broke = playFactionTurn(warzone({ funds: 0 }), CONTENT, RULES);
    const saving = broke.actions.filter((action) => action.kind === "save" || action.kind === "recruit");
    run.same("sans fonds : elle épargne, sans recruter", ["save"], saving.map((action) => action.kind));
    run("pour une unité à sa portée", true, saving[0].cost <= saving[0].income * TUNING.recruit.saveTurns);
    // Une base occupée ne recrute pas.
    const busy = warzone({ units: [{ type: "infantry", faction: 1, x: 1, y: 1 }] });
    const busyView = perceive(busy, CONTENT, "red");
    const none = recruitTurn(busy, CONTENT, busyView, objectivesOf(CONTENT, busyView), RULES, (next, zone, type) => recruitUnit(next, CONTENT, zone.x, zone.y, type));
    run("une base occupée ne recrute pas", 0, none.actions.length);
  });
}
