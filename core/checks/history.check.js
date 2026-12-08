// Vérifications du core — domaine « history ». L'historique des évènements
// (core/history.js) : ce que chaque geste du tour y écrit (core/turn.js), les
// en-têtes de tour, ce qui s'efface au début du tour d'une faction, et la
// validation d'un historique relu. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js history`).

import { pruneHistory } from "../history.js";
import { moveUnit, attackUnit, captureZone, recruitUnit, passUnit, endTurn } from "../turn.js";
import { createGame, validateGameState, zoneAt } from "../game.js";
import { validateContent } from "../content.js";

// Un contenu à part : un fantassin qui capture et se bat, un tank qui le
// neutralise d'un coup ; un camp qui recrute, une ville.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {} },
  locomotions: { foot: { layer: "surface" }, tread: { layer: "surface" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    town: { moveCosts: { foot: 1, tread: 1 }, cover: 0 },
    camp: { moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50 } },
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 100 } },
  },
  units: {
    grunt: {
      class: "troop",
      locomotion: "foot",
      movement: 3,
      capture: true,
      cost: 100,
      weapons: { secondary: "rifle" },
    },
    tank: {
      class: "armor",
      locomotion: "tread",
      movement: 3,
      weapons: { secondary: "cannon" },
    },
  },
});

// Une partie sur deux lignes de six champs : un fantassin rouge en (0, 0),
// un fantassin vert en (2, 0), un tank rouge en (0, 1) ; une ville neutre en
// (1, 0), un camp rouge en (5, 0). `factions` : les ids, chacune son équipe.
function scene(factions = [{ id: "red" }, { id: "green" }]) {
  return createGame(
    {
      terrain: [Array(6).fill("field"), Array(6).fill("field")],
      factions,
      units: [
        { type: "grunt", faction: "red", x: 0, y: 0 },
        { type: "grunt", faction: "green", x: 2, y: 0 },
        { type: "tank", faction: "red", x: 0, y: 1 },
        ...factions.slice(2).map((faction, i) => ({ type: "grunt", faction: faction.id, x: 3 + i, y: 1 })),
      ],
      zones: [
        { type: "town", x: 1, y: 0 },
        { type: "camp", x: 5, y: 0, faction: "red" },
      ],
    },
    content
  );
}

// Les évènements ajoutés par un geste : ceux de `after` au-delà de `before`.
const added = (before, after) => after.history.slice(before.history.length);
const validity = (state) => validateGameState(state, content).detail ?? "valide";
const grunt = (faction, number = 1) => ({ faction, type: "grunt", number });

export default function checkHistory(run) {
  run.section("ce que chaque geste raconte", () => {
    const start = scene();
    run.same("création : les en-têtes du premier tour", [{ kind: "round", turn: 1 }, { kind: "turn", faction: "red" }], start.history);

    const moved = moveUnit(start, content, 1, 1, 0).state;
    run.same(
      "déplacement : l'unité, d'où, où, et la zone d'arrivée",
      [{ kind: "move", unit: grunt("red"), from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, ground: { type: "town", faction: null } }],
      added(start, moved)
    );
    run("déplacement sur un terrain : pas de zone", null, added(start, moveUnit(start, content, 3, 1, 1).state)[0].ground);
    run("l'état reste valide", "valide", validity(moved));

    // Le fantassin rouge, déplacé en (1, 0), attaque le vert en (2, 0) : 50
    // dégâts, puis la riposte, de 25.
    const fight = attackUnit(moved, content, 1, 2).state;
    run.same(
      "attaque puis riposte, chacune son entrée",
      [
        { kind: "attack", unit: grunt("red"), from: { x: 1, y: 0 }, target: grunt("green"), to: { x: 2, y: 0 }, before: 100, after: 50 },
        { kind: "riposte", unit: grunt("green"), from: { x: 2, y: 0 }, target: grunt("red"), to: { x: 1, y: 0 }, before: 100, after: 75 },
      ],
      added(moved, fight)
    );
    run("l'état reste valide", "valide", validity(fight));

    const captured = captureZone(passUnit(moved, 1).state, content, 1).state;
    run.same(
      "capture en cours : l'unité, la zone, la jauge",
      [{ kind: "capture", unit: grunt("red"), at: { x: 1, y: 0 }, zone: { type: "town", faction: null }, progress: 100, threshold: 200 }],
      added(moved, captured)
    );
    const nearly = structuredClone(moved);
    zoneAt(nearly, 1, 0).capture = 100;
    run.same(
      "zone prise : la zone d'avant, et sa nouvelle faction",
      [{ kind: "taken", at: { x: 1, y: 0 }, zone: { type: "town", faction: null }, faction: "red" }],
      added(nearly, captureZone(nearly, content, 1).state)
    );

    const recruited = recruitUnit(start, content, 5, 0, "grunt").state;
    run.same(
      "recrutement : la zone et l'unité recrutée, avec son numéro",
      [{ kind: "recruit", at: { x: 5, y: 0 }, zone: { type: "camp", faction: "red" }, unit: grunt("red", 2) }],
      added(start, recruited)
    );
    run("l'état reste valide", "valide", validity(recruited));

    // Le tank rouge neutralise le dernier fantassin vert, sans zone : le vert
    // est éliminé.
    const close = moveUnit(start, content, 3, 2, 1).state;
    const won = attackUnit(close, content, 3, 2).state;
    run.same(
      "neutralisation, montée de niveau et élimination",
      [
        { kind: "attack", unit: { faction: "red", type: "tank", number: 1 }, from: { x: 2, y: 1 }, target: grunt("green"), to: { x: 2, y: 0 }, before: 100, after: 0 },
        { kind: "levelUp", unit: { faction: "red", type: "tank", number: 1 }, at: { x: 2, y: 1 }, level: 1 },
        { kind: "defeat", faction: "green" },
      ],
      added(close, won)
    );
    run("un geste refusé ne raconte rien", start.history, moveUnit(start, content, 2, 3, 0).state.history);
  });

  run.section("tours et ce qui s'efface", () => {
    const start = scene();
    const red1 = moveUnit(start, content, 1, 1, 0).state;
    const green1 = endTurn(red1, content).state;
    run.same(
      "au tour du vert : le tour du rouge reste, puis l'en-tête du vert",
      ["round", "turn", "move", "turn"],
      green1.history.map((event) => event.kind)
    );
    const green1moved = moveUnit(green1, content, 2, 3, 0).state;
    const red2 = endTurn(green1moved, content).state;
    run.same(
      "au tour 2 du rouge : son tour 1 s'est effacé ; le tour du vert, puis les en-têtes du tour 2",
      [{ kind: "turn", faction: "green" }, "move", { kind: "round", turn: 2 }, { kind: "turn", faction: "red" }],
      red2.history.map((event) => (event.kind === "move" ? "move" : event))
    );
    run("l'état reste valide", "valide", validity(red2));
    const green2 = endTurn(red2, content).state;
    run.same(
      "au tour 2 du vert : son tour 1 s'est effacé à son tour",
      [{ kind: "round", turn: 2 }, { kind: "turn", faction: "red" }, { kind: "turn", faction: "green" }],
      green2.history
    );

    // Trois factions : au tour 2 du rouge, les tours du vert et du bleu.
    const three = scene([{ id: "red" }, { id: "green" }, { id: "blue" }]);
    const round2 = endTurn(endTurn(endTurn(three, content).state, content).state, content).state;
    run.same(
      "trois factions : les tours des deux autres depuis le sien",
      [
        { kind: "turn", faction: "green" },
        { kind: "turn", faction: "blue" },
        { kind: "round", turn: 2 },
        { kind: "turn", faction: "red" },
      ],
      round2.history
    );
  });

  run.section("pruneHistory", () => {
    const history = [
      { kind: "round", turn: 1 },
      { kind: "turn", faction: "red" },
      { kind: "defeat", faction: "blue" },
      { kind: "turn", faction: "green" },
      { kind: "defeat", faction: "red" },
    ];
    run.same("coupé à l'en-tête qui suit son tour", history.slice(3), pruneHistory(history, "red"));
    run("sans tour précédent : inchangé", history, pruneHistory(history, "blue"));
    run.same("son tour est le dernier : tout s'efface", [], pruneHistory(history, "green"));
  });

  run.section("validation", () => {
    const fine = () => moveUnit(scene(), content, 1, 1, 0).state;
    const invalid = (label, edit) => {
      const state = fine();
      edit(state);
      run(`refusé : ${label}`, false, validateGameState(state, content).success);
    };
    run("un historique raconté est valide", "valide", validity(fine()));
    invalid("historique absent", (state) => delete state.history);
    invalid("pas une liste", (state) => (state.history = {}));
    invalid("sorte inconnue", (state) => state.history.push({ kind: "dance" }));
    invalid("champ inconnu", (state) => (state.history[2].note = "x"));
    invalid("champ manquant", (state) => delete state.history[2].ground);
    invalid("case hors du plateau", (state) => (state.history[2].to = { x: 9, y: 0 }));
    invalid("unité d'un type inconnu", (state) => (state.history[2].unit = { faction: "red", type: "ghost", number: 1 }));
    invalid("unité sans numéro", (state) => delete state.history[2].unit.number);
    invalid("faction inconnue", (state) => (state.history[1].faction = "pink"));
    invalid("zone d'un type inconnu", (state) => (state.history[2].ground = { type: "castle", faction: null }));
    invalid("tour à 0", (state) => (state.history[0].turn = 0));
  });
}
