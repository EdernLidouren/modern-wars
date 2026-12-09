// Vérifications du core — domaine « interruption ». Le déplacement case par
// case (core/turn.js/moveUnit) : le repérage qui interrompt, les points qui
// restent, la dernière case libre, la zone ennemie apprise en chemin, le
// débusquage différé d'une unité interrompue, l'embuscade et le blocage
// (doc/rules.md/"Événements pendant un déplacement", lexique :
// "Vocabulaire"). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js interruption`).

import { createGame, validateGameState, unitById, zoneAt, hasMoved } from "../game.js";
import { moveUnit, attackUnit, endTurn, availableActions } from "../turn.js";
import { reachableCells, movementLeft } from "../movement.js";
import { validateContent } from "../content.js";

// Un contenu à part : un éclaireur qui va loin et voit à 1, un voyant qui
// voit à 2, un cerf-volant qui vole, un camp aveugle.
const content = validateContent({
  factions: { red: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, wing: { layer: "air", family: "air" } },
  terrains: {
    field: { moveCosts: { foot: 1, wing: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, wing: 1 }, cover: 0, conceals: true },
  },
  zones: { camp: { class: "structure", moveCosts: { foot: 1, wing: 1 }, cover: 0, vision: 0 } },
  weapons: { rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 40 } } },
  units: {
    scout: { class: "troop", locomotion: "foot", movement: 8, vision: 1, weapons: { secondary: "rifle" } },
    seer: { class: "troop", locomotion: "foot", movement: 8, vision: 2 },
    kite: { class: "troop", locomotion: "wing", movement: 8, vision: 1, weapons: { secondary: "rifle" } },
  },
});

// Un champ de 10 sur 3, sous le brouillard. L'unité rouge 1 (`mover`, un
// éclaireur) part de (0, 1) ; `others` : des unités [faction, x, y, type],
// des éclaireurs par défaut, dans l'ordre des ids suivants. Un éclaireur
// bleu, loin en (9, 2), garde le bleu en jeu.
function scene(others = [], zones = [], mover = "scout") {
  return createGame(
    {
      terrain: Array.from({ length: 3 }, () => Array(10).fill("field")),
      fog: true,
      factions: [{ id: "red" }, { id: "blue" }],
      units: [
        { type: mover, faction: "red", x: 0, y: 1 },
        ...others.map(([faction, x, y, type = "scout"]) => ({ type, faction, x, y })),
        { type: "scout", faction: "blue", x: 9, y: 2 },
      ],
      zones,
    },
    content
  );
}

const at = (state, id) => {
  const unit = unitById(state, id);
  return { x: unit.x, y: unit.y };
};
const validity = (state) => validateGameState(state, content).detail ?? "valide";

// Une scène où l'unité d'id `id` est furtive.
const hiding = (state, id) => {
  unitById(state, id).hidden = true;
  return state;
};
const kinds = (journal) => journal.map((event) => event.kind);

export default function checkInterruption(run) {
  run.section("repérage et interruption", () => {
    // Le bleu 2 en (4, 0) : l'éclaireur rouge ne le voit qu'en (4, 1).
    const start = scene([["blue", 4, 0]]);
    const first = moveUnit(start, content, 1, 6, 1);
    run("accepté", "ok", first.status);
    run("interrompu", "interrupted", first.stop);
    run.same("le bleu 2 repéré", [2], first.spotted);
    run.same("arrêté là où il l'a vu", { x: 4, y: 1 }, at(first.state, 1));
    run.same("le chemin parcouru", [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }], first.path);
    const unit = unitById(first.state, 1);
    run("toujours prêt", "ready", unit.status);
    run("4 points dépensés", 4, unit.spent);
    run("marqué interrompu", true, unit.halted);
    run("4 points restants", 4, movementLeft(first.state, content, unit));
    run("s'est déplacé, pour ses armes", true, hasMoved(unit));
    run("peut encore se déplacer", true, availableActions(first.state, content, 1).includes("move"));
    run("ses cases accessibles : 4 pas au plus", true, reachableCells(first.state, content, 1).every((cell) => cell.cost <= 4));
    run("un état interrompu est valide", "valide", validity(first.state));

    // Il repart, et arrive.
    const second = moveUnit(first.state, content, 1, 6, 1);
    run("repart : arrivé", "arrived", second.stop);
    run("6 points dépensés en tout", 6, unitById(second.state, 1).spent);
    run("arrivé, il ne bouge plus", "moved", unitById(second.state, 1).status);
    run("plus marqué interrompu", false, unitById(second.state, 1).halted);
  });

  run.section("plusieurs interruptions de suite", () => {
    // Le bleu 2 en (4, 0), le bleu 3 en (6, 0).
    const start = scene([["blue", 4, 0], ["blue", 6, 0]]);
    const first = moveUnit(start, content, 1, 7, 1);
    run.same("première : le bleu 2", [2], first.spotted);
    const second = moveUnit(first.state, content, 1, 7, 1);
    run("seconde : interrompu encore", "interrupted", second.stop);
    run.same("… par le bleu 3", [3], second.spotted);
    run.same("… en (6, 1)", { x: 6, y: 1 }, at(second.state, 1));
    const third = moveUnit(second.state, content, 1, 7, 1);
    run("enfin arrivé", "arrived", third.stop);
    run("7 points dépensés", 7, unitById(third.state, 1).spent);
  });

  run.section("repéré sur la case d'arrivée", () => {
    const result = moveUnit(scene([["blue", 4, 0]]), content, 1, 4, 1);
    run("un arrêt, pas une interruption", "arrived", result.stop);
    run.same("le repérage est rendu quand même", [2], result.spotted);
  });

  run.section("dernière case libre", () => {
    // Le voyant rouge traverse l'éclaireur rouge 2 en (4, 1), qui ne voit
    // qu'à 1 : de sa case, le voyant repère le bleu 3 en (6, 1), à 2 pas.
    // Interrompu sur une case occupée, il recule en (3, 1).
    const result = moveUnit(scene([["red", 4, 1], ["blue", 6, 1]], [], "seer"), content, 1, 5, 1);
    run("interrompu", "interrupted", result.stop);
    run.same("reculé en (3, 1)", { x: 3, y: 1 }, at(result.state, 1));
    run("il ne paie que jusque-là", 3, unitById(result.state, 1).spent);
    run.same("le chemin s'arrête là", 3, result.path.length);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("zone ennemie apprise en chemin", () => {
    // Un camp bleu en (5, 1), que le rouge croit neutre : il le traverse en
    // pensée, et l'apprend ennemi en (4, 1).
    const start = scene([], [{ type: "camp", x: 5, y: 1, faction: "blue" }]);
    zoneAt(start, 5, 1).known.red = null;
    run("le rouge croit le camp neutre", "valide", validity(start));
    run("il compte le traverser", true, reachableCells(start, content, 1).some((cell) => cell.x === 7 && cell.y === 1 && cell.path.some((step) => step.x === 5)));
    const result = moveUnit(start, content, 1, 7, 1);
    run("interrompu", "interrupted", result.stop);
    run.same("par le camp", { x: 5, y: 1 }, result.barred);
    run.same("rien de repéré", [], result.spotted);
    run.same("en (4, 1)", { x: 4, y: 1 }, at(result.state, 1));
    run("il sait le camp bleu", "blue", zoneAt(result.state, 5, 1).known.red);
    run("il ne passe plus par lui", false, reachableCells(result.state, content, 1).some((cell) => cell.path.some((step) => step.x === 5 && step.y === 1)));
  });

  run.section("débusquage différé", () => {
    // Le bleu 2 en (4, 0) interrompt le rouge en (4, 1) ; le bleu 3,
    // furtif en (4, 2), est à côté de lui.
    const start = scene([["blue", 4, 0], ["blue", 4, 2]]);
    start.units[2].hidden = true;
    const halted = moveUnit(start, content, 1, 6, 1);
    run("interrompu en (4, 1)", "interrupted", halted.stop);
    run.same("une interruption ne débusque pas", [], halted.revealed);
    run("le bleu 3 reste furtif", true, unitById(halted.state, 3).hidden);
    run("un état valide malgré l'adjacence", "valide", validity(halted.state));

    // S'il finit son tour là : débusqué au début du prochain tour rouge.
    const blueTurn = endTurn(halted.state, content).state;
    run("au tour bleu, toujours furtif", true, unitById(blueTurn, 3).hidden);
    const redTurn = endTurn(blueTurn, content).state;
    run("au début du tour rouge, débusqué", false, unitById(redTurn, 3).hidden);
    run("la marque d'interruption est levée", false, unitById(redTurn, 1).halted);
    run("le journal rouge le dit", true, redTurn.journals.red.some((event) => event.kind === "reveal" && event.unit.number === 2));

    // S'il repart et s'arrête à côté : débusqué par l'arrêt. Vers (5, 2),
    // le chemin passe par (5, 1) (l'est avant le sud) ; vers (3, 2), par la
    // case du bleu 3 : une embuscade (voir plus bas).
    const stopped = moveUnit(halted.state, content, 1, 5, 2);
    run("repart et s'arrête en (5, 2)", "arrived", stopped.stop);
    run.same("l'arrêt débusque le bleu 3", [3], stopped.revealed);
    run("vers (3, 2), par sa case : une embuscade", "ambushed", moveUnit(halted.state, content, 1, 3, 2).stop);

    // Au contact : le bleu 3, furtif, attaque le rouge interrompu.
    const struck = attackUnit(blueTurn, content, 3, 1);
    run("l'attaque a lieu", "ok", struck.status);
    run("l'attaquant au contact est débusqué", false, unitById(struck.state, 3).hidden);
    run("le rouge le voit, et riposte", true, struck.riposte !== null);
    const told = struck.state.journals.red.slice(-3).map((event) => event.kind);
    run.same("le journal rouge : le débusquage, l'attaque, la riposte", ["reveal", "attack", "riposte"], told);
  });

  run.section("embuscade en traversant", () => {
    // Le bleu 2, furtif en (4, 1), sur le chemin du rouge vers (7, 1).
    const start = hiding(scene([["blue", 4, 1]]), 2);
    run("le rouge compte passer par sa case", true, reachableCells(start, content, 1).some((cell) => cell.x === 7 && cell.path.some((step) => step.x === 4)));
    const result = moveUnit(start, content, 1, 7, 1);
    run("accepté", "ok", result.status);
    run("une embuscade", "ambushed", result.stop);
    run("l'unité heurtée : le bleu 2", 2, result.obstacle);
    run.same("arrêté juste avant, en (3, 1)", { x: 3, y: 1 }, at(result.state, 1));
    const unit = unitById(result.state, 1);
    run("il a fini son tour", "done", unit.status);
    run("ni déplacement ni action", 0, availableActions(result.state, content, 1).length);
    run("3 points dépensés", 3, unit.spent);
    run("pas marqué interrompu", false, unit.halted);
    run("le bleu 2 n'est plus furtif", false, unitById(result.state, 2).hidden);
    run.same("ni repéré ni débusqué par ailleurs", [[], []], [result.spotted, result.revealed]);
    run.same("le journal rouge : le déplacement, l'embuscade", ["move", "ambush"], kinds(result.state.journals.red).slice(-2));
    run.same(
      "l'embuscade racontée",
      { kind: "ambush", unit: { faction: "red", type: "scout", number: 1 }, at: { x: 3, y: 1 }, enemy: { faction: "blue", type: "scout", number: 1 }, enemyAt: { x: 4, y: 1 }, grounds: { at: null, enemyAt: null } },
      result.state.journals.red.at(-1)
    );
    run("le journal bleu aussi", "ambush", result.state.journals.blue.at(-1).kind);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("embuscade sur la destination", () => {
    const result = moveUnit(hiding(scene([["blue", 4, 1]]), 2), content, 1, 4, 1);
    run("une embuscade", "ambushed", result.stop);
    run.same("arrêté en (3, 1)", { x: 3, y: 1 }, at(result.state, 1));
  });

  run.section("embuscade et dernière case libre", () => {
    // Le rouge 2 en (3, 1), juste devant le bleu 3 furtif en (4, 1) : le
    // rouge 1 recule en (2, 1), et ne paie que jusque-là.
    const result = moveUnit(hiding(scene([["red", 3, 1], ["blue", 4, 1]]), 3), content, 1, 7, 1);
    run("une embuscade", "ambushed", result.stop);
    run.same("reculé en (2, 1)", { x: 2, y: 1 }, at(result.state, 1));
    run("2 points dépensés", 2, unitById(result.state, 1).spent);
    run("le bleu 3 découvert", false, unitById(result.state, 3).hidden);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("embuscade au premier pas", () => {
    // Le rouge 1, furtif, heurte le bleu 2 furtif en (1, 1) sans bouger.
    const start = hiding(hiding(scene([["blue", 1, 1]]), 2), 1);
    const result = moveUnit(start, content, 1, 3, 1);
    run("une embuscade", "ambushed", result.stop);
    run.same("aucune case parcourue", [], result.path);
    run.same("resté en (0, 1)", { x: 0, y: 1 }, at(result.state, 1));
    run("il a fini son tour", "done", unitById(result.state, 1).status);
    run("s'être mis en mouvement met fin à sa furtivité", false, unitById(result.state, 1).hidden);
    run("le bleu 2 découvert", false, unitById(result.state, 2).hidden);
    run.same("le journal rouge : l'embuscade seule", ["ambush"], kinds(result.state.journals.red).slice(-1));
    run("pas de déplacement raconté", false, result.state.journals.red.some((event) => event.kind === "move"));
    run("un état valide", "valide", validity(result.state));
  });

  run.section("blocage", () => {
    // Le cerf-volant rouge veut se poser sur le bleu 2, furtif en (4, 1).
    const start = hiding(scene([["blue", 4, 1]], [], "kite"), 2);
    const result = moveUnit(start, content, 1, 4, 1);
    run("accepté", "ok", result.status);
    run("un blocage", "blocked", result.stop);
    run("l'unité heurtée : le bleu 2", 2, result.obstacle);
    run.same("arrêté en (3, 1)", { x: 3, y: 1 }, at(result.state, 1));
    run("il ne se déplace plus", "moved", unitById(result.state, 1).status);
    run.same("il garde son action : attaquer le bleu 2", ["attack"], availableActions(result.state, content, 1).filter((action) => action !== "wait" && action !== "pass"));
    run("le bleu 2 découvert", false, unitById(result.state, 2).hidden);
    run("le journal rouge le raconte", "block", result.state.journals.red.at(-1).kind);
    run("le journal bleu aussi", "block", result.state.journals.blue.at(-1).kind);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("survol et passage sous une unité de l'autre couche", () => {
    // Le cerf-volant survole le bleu 2 furtif en (4, 1) sans rien en savoir.
    const flown = moveUnit(hiding(scene([["blue", 4, 1]], [], "kite"), 2), content, 1, 6, 1);
    run("survol : arrivé", "arrived", flown.stop);
    run("aucune unité heurtée", null, flown.obstacle);
    run("le bleu 2 reste furtif", true, unitById(flown.state, 2).hidden);
    // Un éclaireur passe sous un cerf-volant bleu caché (une capacité à
    // venir) en (4, 1).
    const under = moveUnit(hiding(scene([["blue", 4, 1, "kite"]]), 2), content, 1, 6, 1);
    run("passage dessous : arrivé", "arrived", under.stop);
    run("aucune unité heurtée", null, under.obstacle);
  });

  run.section("validation", () => {
    const invalid = (label, edit) => {
      const state = scene();
      edit(state.units[0]);
      run(`refusé : ${label}`, false, validateGameState(state, content).success);
    };
    invalid("points dépensés négatifs", (unit) => (unit.spent = -1));
    invalid("plus de points dépensés que son mouvement", (unit) => (unit.spent = 9));
    invalid("halted ni vrai ni faux", (unit) => (unit.halted = "yes"));
  });
}
