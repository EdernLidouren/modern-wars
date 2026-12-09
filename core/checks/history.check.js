// Vérifications du core — domaine « history ». Les journaux de chaque
// faction (core/history.js) : ce que chaque geste du tour y écrit
// (core/turn.js), les en-têtes de tour, ce qui s'efface au début du tour
// d'une faction ; sous le brouillard, ce que chaque faction voit d'un
// déplacement ou d'une attaque ; et la validation de journaux relus.
// Lancées par core/checks/index.js/runChecks (`node tools/run-checks.js
// history`).

import { pruneHistory } from "../history.js";
import { moveUnit, attackUnit, captureZone, recruitUnit, passUnit, endTurn } from "../turn.js";
import { createGame, validateGameState, zoneAt } from "../game.js";
import { stateMigrations } from "../migrations.js";
import { validateContent } from "../content.js";

// Un contenu à part : un fantassin qui capture et se bat, un tank qui le
// neutralise d'un coup ; un camp qui recrute, une ville. Pour le
// brouillard : un coureur qui va loin, une vigie qui voit à 2, un tireur qui
// touche à 2 ou 3 cases.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0 },
    camp: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50 } },
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 100 } },
    gun: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50 } },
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
    runner: { class: "troop", locomotion: "foot", movement: 9 },
    lookout: { class: "troop", locomotion: "foot", movement: 3, vision: 2 },
    sniper: { class: "troop", locomotion: "foot", movement: 3, weapons: { secondary: "gun" } },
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

// Une partie sous le brouillard, sur trois lignes de dix champs, entre trois
// factions ennemies. `units` : [type, faction, x, y], ids dans cet ordre.
function foggy(units, zones = []) {
  return createGame(
    {
      terrain: Array.from({ length: 3 }, () => Array(10).fill("field")),
      fog: true,
      factions: [{ id: "red" }, { id: "green" }, { id: "blue" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones,
    },
    content
  );
}

// Les évènements ajoutés par un geste au journal de `faction` : ceux de
// `after` au-delà de `before`.
const added = (before, after, faction = "red") => after.journals[faction].slice(before.journals[faction].length);
const validity = (state) => validateGameState(state, content).detail ?? "valide";
const grunt = (faction, number = 1) => ({ faction, type: "grunt", number });
const cell = (x, y) => ({ x, y });

export default function checkHistory(run) {
  run.section("ce que chaque geste raconte", () => {
    const start = scene();
    const headers = [{ kind: "round", turn: 1 }, { kind: "turn", faction: "red" }];
    run.same("création : les en-têtes du premier tour, dans chaque journal", { red: headers, green: headers }, start.journals);

    const moved = moveUnit(start, content, 1, 1, 0).state;
    const town = { type: "town", faction: null };
    const move = { kind: "move", unit: grunt("red"), from: cell(0, 0), to: cell(1, 0), start: true, end: true, grounds: { from: null, to: town } };
    run.same("déplacement : l'unité, d'où, où, le sol de chaque case, vu de bout en bout", [move], added(start, moved));
    run.same("sans brouillard, l'ennemi le voit pareil", [move], added(start, moved, "green"));
    run.same("déplacement sur un terrain : pas de zone", { from: null, to: null }, added(start, moveUnit(start, content, 3, 1, 1).state)[0].grounds);
    run("l'état reste valide", "valide", validity(moved));

    // Le fantassin rouge, déplacé en (1, 0), attaque le vert en (2, 0) : 50
    // dégâts, puis la riposte, de 25.
    const fight = attackUnit(moved, content, 1, 2).state;
    run.same(
      "attaque puis riposte, chacune son entrée",
      [
        { kind: "attack", unit: grunt("red"), from: cell(1, 0), target: grunt("green"), to: cell(2, 0), before: 100, after: 50, grounds: { from: town, to: null } },
        { kind: "riposte", unit: grunt("green"), from: cell(2, 0), target: grunt("red"), to: cell(1, 0), before: 100, after: 75, grounds: { from: null, to: town } },
      ],
      added(moved, fight)
    );
    run("l'état reste valide", "valide", validity(fight));

    const captured = captureZone(passUnit(moved, 1).state, content, 1).state;
    run.same(
      "capture en cours : l'unité, la zone, la jauge",
      [{ kind: "capture", unit: grunt("red"), at: cell(1, 0), zone: { type: "town", faction: null }, progress: 100, threshold: 200 }],
      added(moved, captured)
    );
    const nearly = structuredClone(moved);
    zoneAt(nearly, 1, 0).capture = 100;
    run.same(
      "zone prise : la zone d'avant, et sa nouvelle faction",
      [{ kind: "taken", at: cell(1, 0), zone: { type: "town", faction: null }, faction: "red" }],
      added(nearly, captureZone(nearly, content, 1).state)
    );

    const recruited = recruitUnit(start, content, 5, 0, "grunt").state;
    run.same(
      "recrutement : la zone et l'unité recrutée, avec son numéro",
      [{ kind: "recruit", at: cell(5, 0), zone: { type: "camp", faction: "red" }, unit: grunt("red", 2) }],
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
        { kind: "attack", unit: { faction: "red", type: "tank", number: 1 }, from: cell(2, 1), target: grunt("green"), to: cell(2, 0), before: 100, after: 0, grounds: { from: null, to: null } },
        { kind: "levelUp", unit: { faction: "red", type: "tank", number: 1 }, at: cell(2, 1), level: 1, grounds: { at: null } },
        { kind: "defeat", faction: "green" },
      ],
      added(close, won)
    );
    run.same("une faction éliminée n'a plus de journal", [], won.journals.green);
    run("un geste refusé ne raconte rien", start.journals, moveUnit(start, content, 2, 3, 0).state.journals);
  });

  run.section("tours et ce qui s'efface", () => {
    const start = scene();
    const red1 = moveUnit(start, content, 1, 1, 0).state;
    const green1 = endTurn(red1, content).state;
    run.same(
      "au tour du vert : le tour du rouge reste, puis l'en-tête du vert",
      ["round", "turn", "move", "turn"],
      green1.journals.green.map((event) => event.kind)
    );
    const green1moved = moveUnit(green1, content, 2, 3, 0).state;
    const red2 = endTurn(green1moved, content).state;
    run.same(
      "au tour 2 du rouge : son tour 1 s'est effacé ; le tour du vert, puis les en-têtes du tour 2",
      [{ kind: "turn", faction: "green" }, "move", { kind: "round", turn: 2 }, { kind: "turn", faction: "red" }],
      red2.journals.red.map((event) => (event.kind === "move" ? "move" : event))
    );
    run("le journal du vert, lui, garde son tour 1 jusqu'à son tour 2", 7, red2.journals.green.length);
    run("l'état reste valide", "valide", validity(red2));
    const green2 = endTurn(red2, content).state;
    run.same(
      "au tour 2 du vert : son tour 1 s'est effacé à son tour",
      [{ kind: "round", turn: 2 }, { kind: "turn", faction: "red" }, { kind: "turn", faction: "green" }],
      green2.journals.green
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
      round2.journals.red
    );
  });

  run.section("un déplacement vu à travers le brouillard", () => {
    // La vigie verte en (5, 0) voit à 2 : sur la ligne 1, de (4, 1) à
    // (6, 1) ; sur la ligne 2, (5, 2) seulement. Le coureur rouge (id 1)
    // part de `x`, `y`, et va en `toX`. Un fantassin bleu, loin, garde le
    // bleu en jeu. La vigie est furtive : le coureur ne la repère pas en
    // passant à côté, et va au bout de son trajet (core/turn.js/moveUnit).
    const seenBy = (x, y, toX) => {
      const state = foggy([["runner", "red", x, y], ["lookout", "green", 5, 0], ["grunt", "blue", 9, 0]]);
      state.units[1].hidden = true;
      const result = moveUnit(state, content, 1, toX, y);
      run("le déplacement a lieu", "ok", result.status);
      // Un arrivant à côté de la vigie la débusque : seul le déplacement
      // compte ici.
      return added(state, result.state, "green").filter((event) => event.kind === "move");
    };
    const runner = { faction: "red", type: "runner", number: 1 };
    const move = (from, to, start, end) => ({ kind: "move", unit: runner, from, to, start, end, grounds: { from: null, to: null } });
    run.same("jamais vu : rien", [], seenBy(0, 1, 3));
    run.same("tout vu", [move(cell(4, 1), cell(6, 1), true, true)], seenBy(4, 1, 6));
    run.same("vu partir, puis perdu", [move(cell(4, 1), cell(6, 1), true, false)], seenBy(4, 1, 9));
    run.same("vu partir seulement", [move(cell(6, 1), cell(6, 1), true, false)], seenBy(6, 1, 9));
    run.same("vu arriver, sorti du brouillard", [move(cell(4, 1), cell(5, 1), false, true)], seenBy(0, 1, 5));
    run.same("vu arriver seulement", [move(cell(4, 1), cell(4, 1), false, true)], seenBy(0, 1, 4));
    run.same("vu passer", [move(cell(4, 1), cell(6, 1), false, false)], seenBy(0, 1, 9));
    run.same("vu sur une seule case", [move(cell(5, 2), cell(5, 2), false, false)], seenBy(0, 2, 9));
    const own = foggy([["runner", "red", 0, 1], ["lookout", "green", 5, 0], ["grunt", "blue", 9, 0]]);
    run(
      "le mouvement de sa propre unité se voit en entier, même loin de toute vue",
      true,
      added(own, moveUnit(own, content, 1, 3, 1).state)[0].start
    );
    run("l'état reste valide", "valide", validity(moveUnit(own, content, 1, 9, 1).state));
  });

  run.section("une attaque vue à moitié", () => {
    // Le tireur rouge en (2, 1) touche le fantassin vert en (4, 1), à 2
    // cases : le vert ne voit qu'à 1, il ne voit pas le tireur. La vigie
    // rouge en (6, 1) lui montre sa cible. La vigie bleue en (0, 1) voit le
    // tireur, à 2, mais pas le fantassin, à 4.
    const state = foggy([["sniper", "red", 2, 1], ["grunt", "green", 4, 1], ["lookout", "blue", 0, 1], ["lookout", "red", 6, 1]]);
    const fired = attackUnit(state, content, 1, 2);
    run("l'attaque a lieu", "ok", fired.status);
    const sniper = { faction: "red", type: "sniper", number: 1 };
    run.same(
      "le tireur la voit en entier",
      [{ kind: "attack", unit: sniper, from: cell(2, 1), target: grunt("green"), to: cell(4, 1), before: 100, after: 50, grounds: { from: null, to: null } }],
      added(state, fired.state, "red")
    );
    run.same(
      "la cible : le tireur réduit à son type, sans case",
      [{ kind: "attack", unit: { type: "sniper" }, from: null, target: grunt("green"), to: cell(4, 1), before: 100, after: 50, grounds: { to: null } }],
      added(state, fired.state, "green")
    );
    run.same(
      "un témoin qui ne voit que le tireur : ni cible, ni case, ni dégâts",
      [{ kind: "attack", unit: sniper, from: cell(2, 1), target: null, to: null, before: null, after: null, grounds: { from: null } }],
      added(state, fired.state, "blue")
    );
    run("l'état reste valide", "valide", validity(fired.state));
    const far = foggy([["sniper", "red", 2, 1], ["grunt", "green", 4, 1], ["lookout", "blue", 9, 2], ["lookout", "red", 6, 1]]);
    run.same("un témoin qui ne voit rien : rien", [], added(far, attackUnit(far, content, 1, 2).state, "blue"));
  });

  run.section("le reste, sous le brouillard", () => {
    // Un camp rouge en (0, 0), loin de la vigie verte en (9, 2).
    const camp = [{ type: "camp", x: 0, y: 0, faction: "red" }];
    const state = foggy([["lookout", "green", 9, 2], ["grunt", "blue", 9, 0]], camp);
    const recruited = recruitUnit(state, content, 0, 0, "grunt").state;
    run("un recrutement loin de sa vue : rien", 0, added(state, recruited, "green").length);
    run("le recruteur, lui, le garde", 1, added(state, recruited).length);
    const watched = foggy([["lookout", "green", 1, 1], ["grunt", "blue", 9, 0]], camp);
    run("un recrutement en vue : raconté", "recruit", added(watched, recruitUnit(watched, content, 0, 0, "grunt").state, "green")[0]?.kind);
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
    run("des journaux racontés sont valides", "valide", validity(fine()));
    // Un déplacement de la version 16 : sa zone d'arrivée, gardée, devient
    // le sol de `to` ; `from` reçoit celui d'aujourd'hui.
    const v16 = fine();
    const moved = v16.journals.red[2];
    delete moved.grounds;
    moved.ground = { type: "town", faction: "green" };
    const migrated = stateMigrations(content)[16](v16).journals.red[2];
    run.same("16 -> 17 : la zone d'arrivée gardée", { from: null, to: { type: "town", faction: "green" } }, migrated.grounds);
    // Un tir écrit à la main, avec le sol (un terrain) de chaque case citée.
    const shot = (changes) => (state) => {
      const event = { kind: "attack", unit: grunt("green"), from: cell(2, 0), target: grunt("red"), to: cell(1, 0), before: 100, after: 50, ...changes };
      event.grounds = Object.fromEntries(["from", "to"].filter((field) => event[field] !== null).map((field) => [field, null]));
      state.journals.red.push(event);
    };
    const accepted = fine();
    shot({ unit: { type: "tank" }, from: null })(accepted);
    run("accepté : un tireur réduit à son type, sans case", "valide", validity(accepted));
    invalid("journaux absents", (state) => delete state.journals);
    invalid("pas un objet", (state) => (state.journals = []));
    invalid("une faction sans journal", (state) => delete state.journals.green);
    invalid("un journal d'une faction inconnue", (state) => (state.journals.pink = []));
    invalid("un journal qui n'est pas une liste", (state) => (state.journals.red = {}));
    invalid("sorte inconnue", (state) => state.journals.red.push({ kind: "dance" }));
    invalid("champ inconnu", (state) => (state.journals.red[2].note = "x"));
    invalid("champ manquant", (state) => delete state.journals.red[2].start);
    invalid("sol absent", (state) => delete state.journals.red[2].grounds);
    invalid("case hors du plateau", (state) => (state.journals.red[2].to = cell(9, 0)));
    invalid("unité d'un type inconnu", (state) => (state.journals.red[2].unit = { faction: "red", type: "ghost", number: 1 }));
    invalid("unité sans numéro", (state) => delete state.journals.red[2].unit.number);
    invalid("faction inconnue", (state) => (state.journals.red[1].faction = "pink"));
    invalid("zone d'un type inconnu", (state) => (state.journals.red[2].grounds.to = { type: "castle", faction: null }));
    invalid("le sol d'une case manquant", (state) => delete state.journals.red[2].grounds.from);
    invalid("le sol d'une case qui n'est pas citée", (state) => (state.journals.red[2].grounds.at = null));
    invalid("un sol sur une sorte qui n'en a pas", (state) => (state.journals.red[0].grounds = {}));
    invalid("tour à 0", (state) => (state.journals.red[0].turn = 0));
    invalid("tireur réduit à son type, mais avec sa case", shot({ unit: { type: "tank" } }));
    invalid("tireur vu, sans sa case", shot({ from: null }));
    invalid("le sol d'une case non vue", (state) => {
      shot({ unit: { type: "tank" }, from: null })(state);
      state.journals.red.at(-1).grounds.from = null;
    });
    invalid("cible à moitié vue", shot({ to: null }));
    invalid("ni tireur ni cible vus", shot({ unit: { type: "tank" }, from: null, target: null, to: null, before: null, after: null }));
    invalid("une faction vaincue qui garde un journal", (state) => {
      state.factions[1].defeated = true;
      state.units = state.units.filter((unit) => unit.faction !== "green");
    });
  });
}
