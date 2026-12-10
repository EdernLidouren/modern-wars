// Vérifications de l'IA — domaine « ai ». Les tours des factions de
// l'ordinateur (ai/index.js) : chacune joue ses gestes (ai/turn.js), puis
// finit son tour, jusqu'à une faction au clavier. Puis ce qu'elle pense :
// la valeur des unités et le poids des menaces (ai/forces.js), les portées
// en tours (ai/reach.js), la perception (ai/perception.js), les objectifs
// (ai/objectives.js) et le journal (ai/journal.js). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js ai`).
// Domaine autonome, comme ceux du core : il construit son propre contenu.

import { playComputerTurns, aiJournal } from "../index.js";
import { unitValue, threatLevel, dangersOf } from "../forces.js";
import { reachField, turnsAt, turnsNear, strikeTurns } from "../reach.js";
import { perceive } from "../perception.js";
import { objectivesOf, zoneWorth, balance } from "../objectives.js";
import { TUNING } from "../tuning.js";
import { gameFromMap } from "../../core/setup.js";
import { validateGameState } from "../../core/game.js";
import { endTurn } from "../../core/turn.js";
import { validateContent } from "../../core/content.js";
import { RULES } from "../../config/rules.js";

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
// passent pas ; un fort (QG), une ville, un camp qui recrute.
const thinking = validateContent({
  factions: { red: {}, blue: {} },
  teams: {},
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 }, rock: { moveCosts: { foot: 1 }, cover: 0 } },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 50 },
    keep: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 100, headquarters: true, fallback: "town" },
    camp: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"] },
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
// d'autres zones et unités au choix ; `rocks` : des cases de rochers.
function field({ units = [], zones = [], rocks = [], fog = false } = {}) {
  const terrain = Array.from({ length: 3 }, (_, y) => Array.from({ length: 12 }, (_, x) => (rocks.some((rock) => rock.x === x && rock.y === y) ? "rock" : "field")));
  return gameFromMap(
    { terrain, factions: [{}, {}], units, zones: [{ type: "keep", x: 0, y: 1, faction: 1 }, { type: "keep", x: 11, y: 1, faction: 2 }, ...zones] },
    thinking,
    { factions: [{ color: "red", controller: "human", team: null }, { color: "blue", controller: "computer", team: null }], fog, baseIncome: 100 }
  );
}

export default function checkAi(run) {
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
    const defend = raided.find((objective) => objective.kind === "defend");
    run.same("un capteur ennemi à côté de mon QG : le défendre, en entier", { x: 0, score: zoneWorth(thinking, { type: "keep" }) }, { x: defend.x, score: defend.score });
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
}
