// Vérifications du core — domaine « deploy ». Les matériaux et le
// déploiement (core/deploy.js, core/turn.js/deployUnit) : ce qu'une unité
// peut déployer et où, ce que ça coûte (fonds, matériau, son tour), la
// nouvelle unité, l'arrêt qui débusque, et ce qu'en voit l'ennemi
// (doc/rules.md/"Matériaux et déploiement"). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js deploy`).

import { deployOptions } from "../deploy.js";
import { createGame, validateGameState, unitById } from "../game.js";
import { deployUnit, availableActions } from "../turn.js";
import { validateContent } from "../content.js";

// Un contenu à part : une base mobile qui déploie des drones, deux
// matériaux ; un drone à 100, une munition ; un soldat.
const content = validateContent({
  factions: { red: {}, blue: {} },
  classes: { troop: {}, wheel: {} },
  locomotions: { foot: { layer: "surface", family: "land" }, wheels: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, wheels: 1 }, cover: 0 }, wall: { moveCosts: { wheels: 1 }, cover: 0 } },
  zones: {},
  weapons: { rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 10 } } },
  units: {
    hive: { class: "wheel", locomotion: "wheels", movement: 3, materials: 2, deploys: ["drone"], cost: 500 },
    drone: { class: "troop", locomotion: "foot", movement: 3, ammo: 1, cost: 100, weapons: { primary: "rifle" } },
    soldier: { class: "troop", locomotion: "foot", movement: 3 },
  },
});

// Un champ de 5 sur 3, un mur (où le drone ne passe pas) en (1, 0). La
// base rouge 1 en `at` ((1, 1) par défaut), le soldat bleu 2 en (4, 1) ;
// le rouge a `funds`.
function scene({ at = { x: 1, y: 1 }, funds = 1000, fog = false } = {}) {
  const terrain = Array.from({ length: 3 }, () => Array(5).fill("field"));
  terrain[0][1] = "wall";
  const state = createGame(
    {
      terrain,
      fog,
      factions: [{ id: "red" }, { id: "blue" }],
      units: [{ type: "hive", faction: "red", ...at }, { type: "soldier", faction: "blue", x: 4, y: 1 }],
      zones: [],
    },
    content
  );
  state.factions[0].funds = funds;
  return state;
}

const valid = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkDeploy(run) {
  run.section("la réserve de matériaux", () => {
    const state = scene();
    run.same("pleine à la création, 0 pour qui n'en a pas", [2, 0], [unitById(state, 1).materials, unitById(state, 2).materials]);
    const over = structuredClone(state);
    over.units[0].materials = 3;
    run("au-delà de la réserve : refusé", true, valid(over) !== "valide");
  });

  run.section("quoi et où déployer", () => {
    const state = scene();
    run.same(
      "un drone à 100, à l'est, au sud et à l'ouest : pas sur le mur",
      [{ type: "drone", cost: 100, affordable: true, cells: [{ x: 2, y: 1 }, { x: 1, y: 2 }, { x: 0, y: 1 }] }],
      deployOptions(state, content, 1)
    );
    run.same("l'action proposée", ["move", "deploy", "pass"], availableActions(state, content, 1));
    const poor = scene({ funds: 50 });
    run("sans les fonds : proposé, mais pas dans les moyens", false, deployOptions(poor, content, 1)[0].affordable);
    run.same("sans les fonds : pas d'action", ["move", "pass"], availableActions(poor, content, 1));
    const empty = scene();
    empty.units[0].materials = 0;
    run.same("sans matériau : rien", [], deployOptions(empty, content, 1));
    run.same("une unité qui ne déploie rien", [], deployOptions(state, content, 2));
  });

  run.section("déployer", () => {
    const start = scene();
    const result = deployUnit(start, content, 1, "drone", 2, 1);
    run("accepté", "ok", result.status);
    run.same("posé, l'id suivant", [true, 3], [result.deployed, result.unitId]);
    const drone = unitById(result.state, 3);
    run.same("le drone rouge 1 en (2, 1), tour fini, plein", [1, 2, 1, "done", 100, 1], [drone.number, drone.x, drone.y, drone.status, drone.integrity, drone.ammo]);
    const hive = unitById(result.state, 1);
    run.same("la base : tour fini, un matériau de moins", ["done", 1], [hive.status, hive.materials]);
    run("le coût payé", 900, result.state.factions[0].funds);
    run.same(
      "raconté",
      { kind: "deploy", unit: { faction: "red", type: "hive", number: 1 }, at: { x: 1, y: 1 }, recruit: { faction: "red", type: "drone", number: 1 }, to: { x: 2, y: 1 }, grounds: { at: null, to: null } },
      result.state.journals.red.at(-1)
    );
    run("un état valide", "valide", valid(result.state));
    run("refusé : tour fini", "already_done", deployUnit(result.state, content, 1, "drone", 0, 1).status);
    run("refusé : un type qu'elle ne déploie pas", "cannot_deploy", deployUnit(start, content, 1, "soldier", 2, 1).status);
    run("refusé : une case qui ne convient pas", "cannot_deploy", deployUnit(start, content, 1, "drone", 1, 0).status);
    run("refusé : sans les fonds", "insufficient_funds", deployUnit(scene({ funds: 50 }), content, 1, "drone", 2, 1).status);
  });

  run.section("déployer : arrêt et débusquage", () => {
    // Sous le brouillard, la base rouge interrompue en (3, 1), le soldat
    // bleu furtif à côté, en (4, 1).
    const ambushed = scene({ at: { x: 3, y: 1 }, fog: true });
    ambushed.units[0].halted = true;
    ambushed.units[1].hidden = true;
    run("la case du soldat bleu paraît libre", true, deployOptions(ambushed, content, 1)[0].cells.some((cell) => cell.x === 4));
    const failed = deployUnit(ambushed, content, 1, "drone", 4, 1);
    run.same("pas posé, le soldat bleu débusqué", ["ok", false, [2]], [failed.status, failed.deployed, failed.revealed]);
    run.same("rien de payé, la base a fini son tour", [1000, 2, "done"], [failed.state.factions[0].funds, unitById(failed.state, 1).materials, unitById(failed.state, 1).status]);
    run("un état valide", "valide", valid(failed.state));
  });

  run.section("ce qu'en voit l'ennemi", () => {
    // Sous le brouillard, le soldat bleu en (4, 1) voit à 1 : (3, 1), pas
    // (2, 1), où est la base.
    const result = deployUnit(scene({ at: { x: 2, y: 1 }, fog: true }), content, 1, "drone", 3, 1);
    run.same(
      "il voit le drone apparaître, pas d'où",
      { kind: "deploy", unit: null, at: null, recruit: { faction: "red", type: "drone", number: 1 }, to: { x: 3, y: 1 }, grounds: { to: null } },
      result.state.journals.blue.at(-1)
    );
    run("un état ainsi raconté est valide", "valide", valid(result.state));
    const west = deployUnit(scene({ at: { x: 2, y: 1 }, fog: true }), content, 1, "drone", 1, 1);
    run("déployé hors de sa vue : il n'en sait rien", false, west.state.journals.blue.some((event) => event.kind === "deploy"));
  });
}
