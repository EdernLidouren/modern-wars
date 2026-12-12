// Vérifications du core — domaine « recruit ». Ce que la faction qui joue peut
// recruter sur une case (core/recruit.js/recruitOptions) et la transaction
// (core/turn.js/recruitUnit) : zone qui recrute, à elle, libre de toute unité
// (ennemie, alliée ou sienne), fonds suffisants ; l'unité recrutée, son id,
// son coût, son tour fini (doc/rules.md/"Recrutement") ; une zone qui passe
// son tour (core/turn.js/passZone) et celles qui attendent un ordre
// (zonesWithSomethingToDo). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js recruit`).

import { recruitOptions } from "../recruit.js";
import { recruitUnit, endTurn, availableActions, unitsAbleToAct, passZone, zonePassed, zonesWithSomethingToDo } from "../turn.js";
import { createGame, validateGameState, unitById } from "../game.js";
import { validateContent } from "../content.js";

// Un contenu à part : un camp qui recrute un fantassin (qui capture) et un
// tank armé, une ville qui ne recrute rien, un dépôt qui fait son prix.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    camp: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt", "tank"] },
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0 },
    // Un dépôt qui fait le tank moins cher que son coût.
    depot: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["tank"], prices: { tank: 200 } },
  },
  weapons: { cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50 } } },
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, capture: true, cost: 100 },
    tank: {
      class: "armor",
      locomotion: "tread",
      movement: 3,
      ammo: 2,
      cost: 300,
      weapons: { primary: "cannon" },
    },
  },
});

// Une partie sur deux lignes de six champs, le rouge et le bleu alliés, le
// vert ennemi. Le rouge joue avec 250 de fonds. Les camps : rouge en (0, 0),
// bleu en (1, 0), vert en (2, 0), neutre en (3, 0) ; une ville rouge en
// (4, 0). `units` : [type, faction, x, y], ids dans cet ordre.
function scene(units = []) {
  const state = createGame(
    {
      terrain: [Array(6).fill("field"), Array(6).fill("field")],
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: [["grunt", "red", 5, 1], ["grunt", "green", 4, 1], ["grunt", "blue", 3, 1], ...units].map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: [
        { type: "camp", x: 0, y: 0, faction: "red" },
        { type: "camp", x: 1, y: 0, faction: "blue" },
        { type: "camp", x: 2, y: 0, faction: "green" },
        { type: "camp", x: 3, y: 0 },
        { type: "town", x: 4, y: 0, faction: "red" },
      ],
    },
    content
  );
  state.factions[0].funds = 250;
  return state;
}

const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkRecruit(run) {
  run.section("ce qu'une case permet", () => {
    run("l'état de départ est valide", "valide", validity(scene()));
    run.same(
      "son camp libre : les types du camp, dans l'ordre, et s'ils sont dans ses fonds",
      { status: "ok", options: [{ type: "grunt", cost: 100, affordable: true }, { type: "tank", cost: 300, affordable: false }] },
      recruitOptions(scene(), content, 0, 0)
    );
    run("une case sans zone", "no_recruitment", recruitOptions(scene(), content, 0, 1).status);
    run("une zone qui ne recrute pas", "no_recruitment", recruitOptions(scene(), content, 4, 0).status);
    run("un camp allié", "not_your_zone", recruitOptions(scene(), content, 1, 0).status);
    run("un camp ennemi", "not_your_zone", recruitOptions(scene(), content, 2, 0).status);
    run("un camp neutre", "not_your_zone", recruitOptions(scene(), content, 3, 0).status);
    run("occupé par une de ses unités", "zone_occupied", recruitOptions(scene([["tank", "red", 0, 0]]), content, 0, 0).status);
    run("occupé par une unité alliée", "zone_occupied", recruitOptions(scene([["grunt", "blue", 0, 0]]), content, 0, 0).status);
    // Un fantassin ennemi peut se tenir sur une zone ennemie : il capture.
    const invaded = scene([["grunt", "green", 0, 0]]);
    run("l'état envahi est valide", "valide", validity(invaded));
    run("occupé par un fantassin ennemi", "zone_occupied", recruitOptions(invaded, content, 0, 0).status);
  });

  run.section("recruter", () => {
    const start = scene();
    const result = recruitUnit(start, content, 0, 0, "grunt");
    run("accepté", "ok", result.status);
    run("l'id : le prochain", 4, result.unitId);
    run.same(
      "l'unité apparaît sur la zone, indemne, armée, son tour fini",
      { id: 4, type: "grunt", faction: "red", number: 2, x: 0, y: 0, status: "done", passed: false, captured: false, integrity: 100, ammo: 0, materials: 0, level: 0, experience: 0, hidden: false, spent: 0, halted: false, cargo: [] },
      unitById(result.state, 4)
    );
    run("le prochain id avance", 5, result.state.nextUnitId);
    // Le prix de la zone remplace le coût de l'unité, à l'affiche comme à
    // la caisse : la ville rouge en (4, 0) devient un dépôt.
    const depot = scene();
    depot.zones = depot.zones.map((zone) => (zone.x === 4 && zone.y === 0 ? { ...zone, type: "depot" } : zone));
    run.same("un dépôt : son prix, dans les fonds", [{ type: "tank", cost: 200, affordable: true }], recruitOptions(depot, content, 4, 0).options);
    run("un dépôt : son prix payé", 50, recruitUnit(depot, content, 4, 0, "tank").state.factions[0].funds);
    // Les fantassins rouges 1 et 3 : la recrue prend le 2, laissé libre.
    const gap = scene([["grunt", "red", 0, 1]]);
    gap.units[3].number = 3;
    run("le numéro : le plus petit libre de sa faction et de son type", 2, unitById(recruitUnit(gap, content, 0, 0, "grunt").state, 5).number);
    run("le numéro : un premier tank est le 1", 1, unitById(recruitUnit({ ...scene(), factions: scene().factions.map((f) => ({ ...f, funds: 300 })) }, content, 0, 0, "tank").state, 4).number);
    run("le coût est retiré des fonds", 150, result.state.factions[0].funds);
    run("les fonds des autres ne bougent pas", start.factions[2].funds, result.state.factions[2].funds);
    run("l'état reste valide", "valide", validity(result.state));
    run("l'état d'origine n'est pas modifié", 3, start.units.length);
    run.same("elle ne peut rien faire ce tour", [], availableActions(result.state, content, 4));
    run("elle ne compte pas parmi les unités en attente", false, unitsAbleToAct(result.state).some((unit) => unit.id === 4));
    run("la zone est désormais occupée", "zone_occupied", recruitUnit(result.state, content, 0, 0, "grunt").status);
    const tank = scene();
    tank.factions[0].funds = 300;
    const armed = recruitUnit(tank, content, 0, 0, "tank");
    run("tout juste les fonds : accepté, fonds à 0", 0, armed.state.factions[0].funds);
    run("munitions pleines", 2, unitById(armed.state, 4).ammo);
    const round = endTurn(endTurn(endTurn(result.state, content).state, content).state, content).state;
    run("au tour suivant de sa faction, elle est prête", "ready", unitById(round, 4).status);
  });

  run.section("refusé", () => {
    const refused = (label, status, state, x, y, type) => {
      const result = recruitUnit(state, content, x, y, type);
      run(`${label} : ${status}`, status, result.status);
      run(`${label} : l'état est rendu tel quel`, state, result.state);
    };
    refused("fonds insuffisants", "insufficient_funds", scene(), 0, 0, "tank");
    refused("un type que la zone ne recrute pas", "not_recruitable", scene(), 0, 0, "jet");
    refused("une case sans zone", "no_recruitment", scene(), 0, 1, "grunt");
    refused("un camp allié", "not_your_zone", scene(), 1, 0, "grunt");
    refused("un camp ennemi", "not_your_zone", scene(), 2, 0, "grunt");
    refused("occupé par une de ses unités", "zone_occupied", scene([["tank", "red", 0, 0]]), 0, 0, "grunt");
    refused("occupé par une unité alliée", "zone_occupied", scene([["grunt", "blue", 0, 0]]), 0, 0, "grunt");
    refused("occupé par un fantassin ennemi", "zone_occupied", scene([["grunt", "green", 0, 0]]), 0, 0, "grunt");
    const won = scene();
    won.factions[1].defeated = true;
    won.units = won.units.filter((unit) => unit.faction !== "green");
    won.zones = won.zones.map((zone) => (zone.faction === "green" ? { ...zone, faction: null } : zone));
    refused("partie gagnée", "game_over", won, 0, 0, "grunt");
  });

  run.section("une zone qui passe son tour", () => {
    const cells = (zones) => zones.map((zone) => `${zone.x},${zone.y}`);
    run.same("en attente : son camp libre, qu'elle peut payer", ["0,0"], cells(zonesWithSomethingToDo(scene(), content)));
    const broke = scene();
    broke.factions[0].funds = 50;
    run.same("en attente : rien, sans les fonds du moins cher", [], cells(zonesWithSomethingToDo(broke, content)));
    run.same("en attente : rien, le camp occupé", [], cells(zonesWithSomethingToDo(scene([["grunt", "red", 0, 0]]), content)));
    const passed = passZone(scene(), content, 0, 0);
    run("passer : accepté", "ok", passed.status);
    run.same("passer : la marque, sa case", [{ x: 0, y: 0 }], passed.state.passedZones);
    run("passer : l'état reste valide", "valide", validity(passed.state));
    run("passer : la zone l'a passé", true, zonePassed(passed.state, 0, 0));
    run.same("passer : elle n'attend plus d'ordre", [], cells(zonesWithSomethingToDo(passed.state, content)));
    run("passer : elle peut toujours recruter", "ok", recruitUnit(passed.state, content, 0, 0, "grunt").status);
    run("passer deux fois : refusé", "already_passed", passZone(passed.state, content, 0, 0).status);
    run("passer : une zone qui ne recrute pas", "no_recruitment", passZone(scene(), content, 4, 0).status);
    run("passer : un camp allié", "not_your_zone", passZone(scene(), content, 1, 0).status);
    run("passer : un camp occupé", "zone_occupied", passZone(scene([["grunt", "red", 0, 0]]), content, 0, 0).status);
    const later = endTurn(endTurn(endTurn(passed.state, content).state, content).state, content).state;
    run.same("la fin du tour efface la marque", [], endTurn(passed.state, content).state.passedZones);
    run.same("au tour suivant, le camp attend de nouveau un ordre", ["0,0"], cells(zonesWithSomethingToDo(later, content)));
    const invalid = (label, passedZones) => run(label, true, validity({ ...scene(), passedZones }) !== "valide");
    invalid("invalide : un camp d'une autre faction", [{ x: 2, y: 0 }]);
    invalid("invalide : une zone qui ne recrute pas", [{ x: 4, y: 0 }]);
    invalid("invalide : deux fois la même", [{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    invalid("invalide : un champ de trop", [{ x: 0, y: 0, z: 1 }]);
  });
}
