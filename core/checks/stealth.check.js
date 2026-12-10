// Vérifications du core — domaine « stealth ». La furtivité
// (core/stealth.js) : quand une unité se dissimule en finissant son
// déplacement, ce que les ennemis n'en voient plus (cases, cibles, riposte,
// journaux), et quand elle est découverte. Lancées par core/checks/index.js/
// runChecks (`node tools/run-checks.js stealth`).

import { canConceal, isExposed, revealExposed } from "../stealth.js";
import { visibleUnits, canSee } from "../visibility.js";
import { attackTargets } from "../combat.js";
import { createGame, validateGameState, unitById } from "../game.js";
import { moveUnit, attackUnit, endTurn } from "../turn.js";
import { validateContent } from "../content.js";

// Un contenu à part : un bois qui cache, un champ qui ne cache pas ; un
// camp aveugle (vision 0) ; un éclaireur, un guetteur qui voit loin, un
// mortier qui tire de 2 à 3 cases, un cerf-volant qui vole, un plongeur
// qui plonge.
const content = validateContent({
  factions: { red: {}, blue: {}, green: {} },
  classes: { troop: {}, flyer: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, wing: { layer: "air", family: "air" } },
  terrains: {
    field: { moveCosts: { foot: 1, wing: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, wing: 1 }, cover: 0, conceals: true },
  },
  zones: { camp: { class: "structure", moveCosts: { foot: 1, wing: 1 }, cover: 0, vision: 0 } },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50, flyer: 50 } },
    mortar: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 30 } },
  },
  units: {
    scout: { class: "troop", locomotion: "foot", movement: 3, vision: 1, weapons: { secondary: "rifle" } },
    lookout: { class: "troop", locomotion: "foot", movement: 3, vision: 3, weapons: { secondary: "rifle" } },
    gunner: { class: "troop", locomotion: "foot", movement: 3, vision: 1, ammo: 5, weapons: { primary: "mortar" } },
    kite: { class: "flyer", locomotion: "wing", movement: 3, vision: 1 },
    diver: { class: "troop", locomotion: "foot", movement: 3, vision: 1, dives: true, weapons: { secondary: "rifle" } },
  },
});

// Un champ de 9 sur 3, un bois en (3, 1). L'unité rouge 1 part de (0, 1) ;
// les autres sont celles de `others` ; `zones`, celles de la carte.
function scene({ mover = "scout", others = [], zones = [], fog = true } = {}) {
  const terrain = Array.from({ length: 3 }, () => Array(9).fill("field"));
  terrain[1][3] = "wood";
  return createGame(
    {
      terrain,
      fog,
      factions: [{ id: "red" }, { id: "blue" }, { id: "green" }],
      units: [{ type: mover, faction: "red", x: 0, y: 1 }, ...others, { type: "scout", faction: "green", x: 8, y: 2 }],
      zones,
    },
    content
  );
}

// L'unité rouge 1 va au bois.
const toWood = (state) => moveUnit(state, content, 1, 3, 1);
const ids = (state, faction) => visibleUnits(state, content, faction).map((unit) => unit.id);

export default function checkStealth(run) {
  run.section("se dissimuler", () => {
    const blue = { type: "scout", faction: "blue", x: 8, y: 0 };
    const hid = toWood(scene({ others: [blue] }));
    run("hors de vue, au bois : elle se dissimule", true, hid.concealed);
    run("elle est furtive", true, unitById(hid.state, 1).hidden);
    run("un état avec une unité furtive est valide", true, validateGameState(hid.state, content).success);
    run("sur un champ : non", false, moveUnit(scene({ others: [blue] }), content, 1, 2, 1).concealed);
    run("une unité aérienne : non", false, toWood(scene({ mover: "kite", others: [blue] })).concealed);
    run("sans brouillard : non", false, toWood(scene({ others: [blue], fog: false })).concealed);
    // Le guetteur bleu en (5, 0) voit le bois, à 3 pas.
    const watched = toWood(scene({ others: [{ type: "lookout", faction: "blue", x: 5, y: 0 }] }));
    run("vue d'un ennemi : non", false, watched.concealed);
    // Une zone de vision 0 ne voit rien, mais un camp ennemi à côté expose.
    run("un camp ennemi à côté : non", false, toWood(scene({ others: [blue], zones: [{ type: "camp", x: 3, y: 0, faction: "blue" }] })).concealed);
    run("un camp neutre à côté : oui", true, toWood(scene({ others: [blue], zones: [{ type: "camp", x: 3, y: 0 }] })).concealed);
    run("un camp à elle à côté : oui", true, toWood(scene({ others: [blue], zones: [{ type: "camp", x: 3, y: 0, faction: "red" }] })).concealed);
    // canConceal lu seul : l'unité de la carte, posée au bois.
    const placed = scene({ others: [blue] });
    placed.units[0].x = 3;
    run("canConceal : l'unité posée au bois", true, canConceal(placed, content, placed.units[0]));
  });

  run.section("ce que l'ennemi n'en voit plus", () => {
    const hid = toWood(scene({ others: [{ type: "scout", faction: "blue", x: 8, y: 0 }] })).state;
    // Le guetteur bleu vient en (5, 1) : il voit le bois, à 2 pas, sans
    // être à côté.
    const near = structuredClone(hid);
    near.units[1] = { ...near.units[1], type: "lookout", x: 5, y: 1 };
    run("le bleu voit la case du bois", true, canSee(near, content, "blue", 3, 1));
    run("mais pas l'unité furtive", false, ids(near, "blue").includes(1));
    run("le rouge, lui, la voit", true, ids(near, "red").includes(1));
    run.same("un mortier bleu ne peut pas la viser", [], attackTargets({ ...structuredClone(near), currentFaction: "blue" }, content, 2));
    const open = structuredClone(near);
    open.units[0].hidden = false;
    run("non furtive, il la verrait", true, ids(open, "blue").includes(1));
    // Sans brouillard, une unité furtive (par une capacité à venir) reste
    // cachée.
    const clear = structuredClone(near);
    clear.fog = false;
    run("sans brouillard, une unité furtive reste cachée", false, ids(clear, "blue").includes(1));
  });

  run.section("tirer sans se découvrir", () => {
    // Le mortier rouge, furtif au bois, tire sur le guetteur bleu en (5, 1),
    // qui voit sa case mais pas lui. Un guetteur rouge en (7, 0) voit la
    // cible.
    const start = scene({
      mover: "gunner",
      others: [
        { type: "lookout", faction: "blue", x: 5, y: 1 },
        { type: "lookout", faction: "red", x: 7, y: 0 },
      ],
    });
    start.units[0] = { ...start.units[0], x: 3, hidden: true };
    const result = attackUnit(start, content, 1, 2);
    run("accepté", "ok", result.status);
    run("pas de riposte : le bleu ne voit pas le tireur", null, result.riposte);
    run("le tireur reste furtif", true, unitById(result.state, 1).hidden);
    const told = result.state.journals.blue.at(-1);
    run.same("le journal bleu : un tireur réduit à son type, sans case", { type: "gunner" }, told.unit);
    run("… sans case", null, told.from);
    run("le journal rouge : le tireur nommé", 1, result.state.journals.red.at(-1).unit.number);
  });

  run.section("se dissimuler à la fin de son tour", () => {
    // L'unité rouge 1, posée au bois par la carte, n'a pas bougé.
    const posed = (others) => {
      const state = scene({ others });
      state.units[0].x = 3;
      return state;
    };
    const blue = { type: "scout", faction: "blue", x: 8, y: 0 };
    const ended = endTurn(posed([blue]), content).state;
    run("sans bouger, hors de vue : furtive à la fin du tour rouge", true, unitById(ended, 1).hidden);
    run("un état ainsi obtenu est valide", true, validateGameState(ended, content).success);
    const watched = endTurn(posed([{ type: "lookout", faction: "blue", x: 5, y: 0 }]), content).state;
    run("vue d'un ennemi : non", false, unitById(watched, 1).hidden);
    // L'unité bleue au bois ne se cache pas à la fin du tour ROUGE.
    const blueInWood = posed([{ type: "scout", faction: "blue", x: 8, y: 0 }]);
    blueInWood.units[0].x = 0;
    blueInWood.units[1] = { ...blueInWood.units[1], x: 3, y: 1 };
    run("une unité d'une autre faction : pas à la fin du tour rouge", false, unitById(endTurn(blueInWood, content).state, 2).hidden);
  });

  run.section("se déplacer met fin à la furtivité", () => {
    const hid = toWood(scene({ others: [{ type: "scout", faction: "blue", x: 8, y: 0 }] })).state;
    const passed = endTurn(endTurn(endTurn(hid, content).state, content).state, content).state;
    run("de retour au tour rouge, toujours furtive", true, unitById(passed, 1).hidden);
    const left = moveUnit(passed, content, 1, 2, 1);
    run("sortie du bois : plus furtive", false, unitById(left.state, 1).hidden);
    run("rien à dire de sa dissimulation", false, left.concealed);
  });

  run.section("découverte", () => {
    // Le bleu, en (6, 1), ne voit pas le bois ; à son tour, il vient en
    // (4, 1), à côté.
    const hid = toWood(scene({ others: [{ type: "scout", faction: "blue", x: 6, y: 1 }] }));
    run("dissimulée", true, hid.concealed);
    const blueTurn = endTurn(hid.state, content).state;
    const passing = moveUnit(blueTurn, content, 2, 4, 0);
    run.same("en (4, 0), en diagonale : rien de découvert", [], passing.revealed);
    const arrived = moveUnit(blueTurn, content, 2, 4, 1);
    run.same("en (4, 1), à côté : l'unité rouge 1 découverte", [1], arrived.revealed);
    run("elle n'est plus furtive", false, unitById(arrived.state, 1).hidden);
    run("le bleu la voit", true, ids(arrived.state, "blue").includes(1));
    run.same("le journal rouge le raconte", { kind: "reveal", unit: { faction: "red", type: "scout", number: 1 }, at: { x: 3, y: 1 }, grounds: { at: null } }, arrived.state.journals.red.at(-1));
    run("le journal bleu aussi", "reveal", arrived.state.journals.blue.at(-1).kind);
    run("le vert, qui ne voit rien, n'en sait rien", false, arrived.state.journals.green.some((event) => event.kind === "reveal"));
    run("un état après découverte est valide", true, validateGameState(arrived.state, content).success);

    // Les règles d'exposition, lues seules.
    const state = arrived.state;
    run("isExposed : l'unité rouge, le bleu à côté", true, isExposed(state, unitById(state, 1)));
    run("isExposed : le vert, loin de tout", false, isExposed(state, unitById(state, 3)));
    run("revealExposed : rien à découvrir, le même objet", state, revealExposed(state).state);
  });

  run.section("plonger", () => {
    // Le plongeur rouge 1 part de (0, 1) ; un éclaireur bleu plus loin, en
    // (5, 1). Sans brouillard, sur un champ : il plonge quand même.
    const far = { type: "scout", faction: "blue", x: 5, y: 1 };
    const dived = moveUnit(scene({ mover: "diver", others: [far], fog: false }), content, 1, 2, 1);
    run("sans brouillard, sur un champ : il plonge", true, dived.concealed);
    run("le bleu ne le voit plus", false, ids(dived.state, "blue").includes(1));
    run("ni ne peut le viser", false, attackTargets(dived.state, content, 2).some((unit) => unit.id === 1));
    run("un état valide", true, validateGameState(dived.state, content).success);
    // Sous le brouillard, sous les yeux du guetteur bleu en (5, 0), à 3
    // pas de (2, 0) : il plonge aussi.
    const watched = moveUnit(scene({ mover: "diver", others: [{ type: "lookout", faction: "blue", x: 5, y: 0 }] }), content, 1, 2, 0);
    run("vu de l'ennemi : il plonge quand même", true, watched.concealed);
    // Une unité ennemie à côté, ou une zone ennemie : non.
    const beside = moveUnit(scene({ mover: "diver", others: [{ type: "scout", faction: "blue", x: 3, y: 1 }], fog: false }), content, 1, 2, 1);
    run("une unité ennemie à côté : non", false, beside.concealed);
    const nearCamp = moveUnit(scene({ mover: "diver", others: [far], zones: [{ type: "camp", x: 2, y: 2, faction: "blue" }], fog: false }), content, 1, 2, 1);
    run("une zone ennemie à côté : non", false, nearCamp.concealed);

    // À la fin de son tour, sans avoir bougé.
    const ended = endTurn(scene({ mover: "diver", others: [far], fog: false }), content).state;
    run("sans bouger : plongé à la fin du tour rouge", true, unitById(ended, 1).hidden);
    run("un état ainsi obtenu est valide", true, validateGameState(ended, content).success);

    // Débusqué par adjacence : l'éclaireur bleu, à son tour, vient en
    // (3, 1), à côté du plongeur en (2, 1).
    const blueTurn = endTurn(dived.state, content).state;
    const flushed = moveUnit(blueTurn, content, 2, 3, 1);
    run.same("débusqué par une unité ennemie arrêtée à côté", [1], flushed.revealed);
    run("un état valide", true, validateGameState(flushed.state, content).success);

    // Tirer à bout portant le découvre ; la cible encore à côté l'empêche
    // de replonger à la fin du tour.
    const close = scene({ mover: "diver", others: [{ type: "scout", faction: "blue", x: 1, y: 1 }], fog: false });
    close.units[0].hidden = true;
    const shot = attackUnit(close, content, 1, 2);
    run("à bout portant : découvert", false, unitById(shot.state, 1).hidden);
    run("la cible à côté : pas de nouvelle plongée à la fin du tour", false, unitById(endTurn(shot.state, content).state, 1).hidden);
  });
}
