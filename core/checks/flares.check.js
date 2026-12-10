// Vérifications du core — domaine « flares ». Les fusées éclairantes
// (core/flares.js, core/turn.js/fireFlare) : où tirer, ce qu'une fusée
// éclaire et débusque, la furtivité qu'elle interdit, jusqu'à quand elle
// reste allumée, et ce qu'en disent les journaux. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js flares`).

import { flareTargets } from "../flares.js";
import { canSee, visibleUnits } from "../visibility.js";
import { createGame, validateGameState, unitById } from "../game.js";
import { fireFlare, endTurn, availableActions } from "../turn.js";
import { validateContent } from "../content.js";

// Un contenu à part : un champ, un bois qui cache ; une lanterne qui tire
// des fusées à 4 pas, qui éclairent à 1 pas, deux munitions ; un éclaireur
// qui voit à 1 pas ; un plongeur.
const content = validateContent({
  factions: { red: {}, blue: {}, green: {} },
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: {
    field: { moveCosts: { foot: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1 }, cover: 0, conceals: true },
  },
  zones: {},
  weapons: { rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50 } } },
  units: {
    lamp: { class: "troop", locomotion: "foot", movement: 3, vision: 1, ammo: 2, flare: { range: 4, radius: 1 }, weapons: { secondary: "rifle" } },
    scout: { class: "troop", locomotion: "foot", movement: 3, vision: 1, weapons: { secondary: "rifle" } },
    diver: { class: "troop", locomotion: "foot", movement: 3, vision: 1, dives: true },
  },
});

// Un champ de 9 sur 3 sous le brouillard, un bois en (3, 1). La lanterne
// rouge 1 en (0, 1) ; `others`, les unités suivantes ; un éclaireur vert,
// loin, en (8, 2), qui ne voit rien de ce qui se passe à l'ouest.
function scene(others = []) {
  const terrain = Array.from({ length: 3 }, () => Array(9).fill("field"));
  terrain[1][3] = "wood";
  return createGame(
    {
      terrain,
      fog: true,
      factions: [{ id: "red" }, { id: "blue" }, { id: "green" }],
      units: [{ type: "lamp", faction: "red", x: 0, y: 1 }, ...others, { type: "scout", faction: "green", x: 8, y: 2 }],
      zones: [],
    },
    content
  );
}

const valid = (state) => validateGameState(state, content).detail ?? "valide";
const has = (cells, x, y) => cells.some((cell) => cell.x === x && cell.y === y);

export default function checkFlares(run) {
  run.section("où tirer", () => {
    const start = scene([{ type: "scout", faction: "blue", x: 6, y: 1 }]);
    const cells = flareTargets(start, content, 1);
    run.same("à 4 pas, à 5 pas, sur elle-même", [true, false, false], [has(cells, 4, 1), has(cells, 5, 1), has(cells, 0, 1)]);
    run("par une diagonale comptée en pas : (3, 0), à 4 pas", true, has(cells, 3, 0));
    run.same("une unité sans fusée", [], flareTargets(start, content, 2));
    const empty = structuredClone(start);
    empty.units[0].ammo = 0;
    run.same("sans munition", [], flareTargets(empty, content, 1));
    const finished = structuredClone(start);
    finished.units[0].status = "done";
    run.same("au tour fini", [], flareTargets(finished, content, 1));
    run.same("l'action proposée", ["move", "flare", "pass"], availableActions(start, content, 1));
  });

  run.section("tirer", () => {
    // L'éclaireur bleu 2 en (5, 1), hors de la vue rouge.
    const start = scene([{ type: "scout", faction: "blue", x: 5, y: 1 }]);
    run("avant : le rouge ne voit pas (5, 1)", false, canSee(start, content, "red", 5, 1));
    const result = fireFlare(start, content, 1, 4, 1);
    run("accepté", "ok", result.status);
    const lamp = unitById(result.state, 1);
    run.same("tour fini, une munition de moins", ["done", 1], [lamp.status, lamp.ammo]);
    run.same("la fusée allumée", [{ faction: "red", x: 4, y: 1, radius: 1 }], result.state.flares);
    run.same("le rouge voit l'éclairé : (5, 1) et (4, 0), pas (6, 1)", [true, true, false], [[5, 1], [4, 0], [6, 1]].map(([x, y]) => canSee(result.state, content, "red", x, y)));
    run("il voit l'éclaireur bleu", true, visibleUnits(result.state, content, "red").some((unit) => unit.id === 2));
    run.same("rien à débusquer", [], result.revealed);
    run("un état valide", "valide", valid(result.state));
    run("refusé : hors de portée", "cannot_flare", fireFlare(start, content, 1, 5, 1).status);
    run("refusé : une unité d'une autre faction", "not_your_turn", fireFlare(start, content, 2, 1, 1).status);
    run("refusé : tour fini", "already_done", fireFlare(result.state, content, 1, 3, 1).status);
  });

  run.section("débusquer", () => {
    // L'éclaireur bleu 2, furtif au bois en (3, 1).
    const start = scene([{ type: "scout", faction: "blue", x: 3, y: 1 }]);
    start.units[1].hidden = true;
    const result = fireFlare(start, content, 1, 4, 1);
    run.same("débusqué", [2], result.revealed);
    run("plus furtif", false, unitById(result.state, 2).hidden);
    run.same("le journal rouge : la fusée, puis la découverte", ["flare", "reveal"], result.state.journals.red.slice(-2).map((event) => event.kind));
    run("un état valide", "valide", valid(result.state));
    // Une fusée qui tombe à côté, sans l'éclairer : il reste furtif.
    run.same("hors du rayon : rien", [], fireFlare(start, content, 1, 1, 0).revealed);
  });

  run.section("la lumière interdit la furtivité", () => {
    // L'éclaireur bleu 2 au bois en (3, 1), un plongeur bleu 3 en (4, 2) :
    // la fusée sur (4, 1) les éclaire tous deux.
    const start = scene([
      { type: "scout", faction: "blue", x: 3, y: 1 },
      { type: "diver", faction: "blue", x: 4, y: 2 },
    ]);
    const lit = fireFlare(start, content, 1, 4, 1).state;
    const blueTurn = endTurn(lit, content).state;
    run("le tour bleu : la fusée rouge brille encore", 1, blueTurn.flares.length);
    const blueDone = endTurn(blueTurn, content).state;
    run("au bois, éclairé : pas de dissimulation à la fin du tour bleu", false, unitById(blueDone, 2).hidden);
    run("le plongeur éclairé ne plonge pas", false, unitById(blueDone, 3).hidden);
    run("un état valide", "valide", valid(blueDone));
    // Sans fusée, tous deux se seraient cachés.
    const dark = endTurn(endTurn(start, content).state, content).state;
    run.same("sans fusée : tous deux furtifs", [true, true], [unitById(dark, 2).hidden, unitById(dark, 3).hidden]);
  });

  run.section("jusqu'au tour suivant", () => {
    const lit = fireFlare(scene([{ type: "scout", faction: "blue", x: 6, y: 1 }]), content, 1, 4, 1).state;
    const blueTurn = endTurn(lit, content).state;
    run("pendant le tour bleu, le rouge voit toujours (5, 1)", true, canSee(blueTurn, content, "red", 5, 1));
    const greenTurn = endTurn(blueTurn, content).state;
    run("pendant le tour vert aussi", 1, greenTurn.flares.length);
    const redAgain = endTurn(greenTurn, content).state;
    run.same("au tour rouge suivant : éteinte", [], redAgain.flares);
    run("le rouge ne voit plus (5, 1)", false, canSee(redAgain, content, "red", 5, 1));
    run("un état valide", "valide", valid(redAgain));
  });

  run.section("ce qu'en disent les journaux", () => {
    const result = fireFlare(scene([{ type: "scout", faction: "blue", x: 5, y: 1 }]), content, 1, 4, 1);
    run.same(
      "le rouge : tout",
      { kind: "flare", unit: { faction: "red", type: "lamp", number: 1 }, at: { x: 0, y: 1 }, to: { x: 4, y: 1 }, grounds: { at: null, to: null } },
      result.state.journals.red.at(-1)
    );
    run.same("le vert, qui ne voit pas le tireur : la fusée seule", { kind: "flare", unit: null, at: null, to: { x: 4, y: 1 }, grounds: { to: null } }, result.state.journals.green.at(-1));
    run("un état ainsi raconté est valide", "valide", valid(result.state));
  });

  run.section("validation de l'état", () => {
    const state = scene();
    const flared = (flare) => ({ ...structuredClone(state), flares: [flare] });
    run("une fusée valide", "valide", valid(flared({ faction: "blue", x: 2, y: 2, radius: 2 })));
    run("hors du plateau : refusée", true, valid(flared({ faction: "blue", x: 9, y: 0, radius: 2 })) !== "valide");
    run("d'une faction inconnue : refusée", true, valid(flared({ faction: "pink", x: 1, y: 1, radius: 2 })) !== "valide");
    run("un rayon négatif : refusée", true, valid(flared({ faction: "blue", x: 1, y: 1, radius: -1 })) !== "valide");
    run("un champ inconnu : refusée", true, valid(flared({ faction: "blue", x: 1, y: 1, radius: 1, color: "red" })) !== "valide");
    const beaten = flared({ faction: "blue", x: 2, y: 2, radius: 2 });
    beaten.factions[1].defeated = true;
    run("d'une faction vaincue : refusée", true, valid(beaten) !== "valide");
  });
}
