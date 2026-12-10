// Vérifications du core — domaine « upkeep ». Le début de tour d'une faction
// (core/upkeep.js) : la réparation de ses unités puis de ses zones, payée
// par elle, par tranches, dans l'ordre de lecture, tant que les fonds
// suffisent ; puis le réapprovisionnement de ses unités, par les zones et par
// les unités qui ont l'aptitude ; ce qui s'en inscrit dans l'historique
// (doc/rules.md/"Réparation et réapprovisionnement"). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js upkeep`).

import { startTurnUpkeep } from "../upkeep.js";
import { endTurn } from "../turn.js";
import { createGame, validateGameState, zoneAt } from "../game.js";
import { validateContent } from "../content.js";
import { RULES } from "../../config/rules.js";

// Un contenu à part : un fantassin (sans munitions, il capture), un tank (4
// munitions, 300 de coût : 30 la tranche), un camion qui réapprovisionne.
// Une ville répare et réapprovisionne fantassins et blindés, 20 la tranche ;
// un quai ne fait rien.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, repairCost: 20, repairs: ["troop", "armor"], resupplies: ["troop", "armor"] },
    dock: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0 },
  },
  weapons: { cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 50 } } },
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, capture: true, cost: 100 },
    tank: { class: "armor", locomotion: "tread", movement: 3, ammo: 4, cost: 300, weapons: { primary: "cannon" } },
    truck: { class: "armor", locomotion: "tread", movement: 3, cost: 50, resupplies: ["troop", "armor"] },
    medic: { class: "troop", locomotion: "foot", movement: 3, cost: 50, resupplies: ["troop"] },
  },
});

// Une partie sur trois lignes de six champs, le rouge et le bleu alliés, le
// vert ennemi ; le rouge joue, avec `funds`. Les zones : une ville rouge en
// (0, 0), une ville bleue en (1, 0), une ville verte en (2, 0), une ville
// neutre en (3, 0), un quai rouge en (4, 0). Chaque faction garde un
// fantassin loin de tout, en ligne 2, pour rester en jeu. `units` :
// [type, faction, x, y, changes?], ids dans cet ordre à partir de 4 ;
// `changes` retouche l'unité (intégrité, munitions).
function scene(units = [], funds = 1000) {
  const state = createGame(
    {
      terrain: [Array(6).fill("field"), Array(6).fill("field"), Array(6).fill("field")],
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: [["grunt", "red", 0, 2], ["grunt", "green", 3, 2], ["grunt", "blue", 5, 2], ...units].map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: [
        { type: "town", x: 0, y: 0, faction: "red" },
        { type: "town", x: 1, y: 0, faction: "blue" },
        { type: "town", x: 2, y: 0, faction: "green" },
        { type: "town", x: 3, y: 0 },
        { type: "dock", x: 4, y: 0, faction: "red" },
      ],
    },
    content
  );
  units.forEach(([, , , , changes = {}], i) => Object.assign(state.units[3 + i], changes));
  state.factions[0].funds = funds;
  return state;
}

const upkeep = (state, rules = RULES) => startTurnUpkeep(state, content, "red", rules);
const funds = (state) => state.factions[0].funds;
const unit = (state, id) => state.units.find((other) => other.id === id);
// Ce que le rouge a vu s'ajouter à son journal.
const added = (before, after) => after.journals.red.slice(before.journals.red.length);
const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkUpkeep(run) {
  run.section("réparer ses unités", () => {
    const start = scene([["tank", "red", 0, 0, { integrity: 50 }]]);
    const repaired = upkeep(start);
    run("sur sa ville : +20", 70, unit(repaired, 4).integrity);
    run("deux tranches de 30, payées par sa faction", 940, funds(repaired));
    run.same(
      "inscrit dans l'historique",
      [{ kind: "repair", unit: { faction: "red", type: "tank", number: 1 }, at: { x: 0, y: 0 }, before: 50, after: 70, cost: 60, grounds: { at: { type: "town", faction: "red" } } }],
      added(start, repaired)
    );
    run("l'état reste valide", "valide", validity(repaired));
    run("l'état d'origine n'est pas modifié", 50, unit(start, 4).integrity);
    const nearlyFull = upkeep(scene([["tank", "red", 0, 0, { integrity: 95 }]]));
    run("jusqu'à 100 seulement : +5", 100, unit(nearlyFull, 4).integrity);
    run("une tranche incomplète coûte une tranche", 970, funds(nearlyFull));
    run.same("intacte : rien, pas même dans l'historique", [], added(scene([["tank", "red", 0, 0]]), upkeep(scene([["tank", "red", 0, 0]]))));
    run("sur une ville alliée : réparée", 70, unit(upkeep(scene([["tank", "red", 1, 0, { integrity: 50 }]])), 4).integrity);
    run("sur une ville alliée : c'est sa faction qui paie", 940, funds(upkeep(scene([["tank", "red", 1, 0, { integrity: 50 }]]))));
    run("sur une ville ennemie (il capture) : rien", 50, unit(upkeep(scene([["grunt", "red", 2, 0, { integrity: 50 }]])), 4).integrity);
    run("sur une ville neutre : rien", 50, unit(upkeep(scene([["grunt", "red", 3, 0, { integrity: 50 }]])), 4).integrity);
    run("sur une zone qui ne répare pas sa classe : rien", 50, unit(upkeep(scene([["tank", "red", 4, 0, { integrity: 50 }]])), 4).integrity);
    run("en plein champ : rien", 50, unit(upkeep(scene([["tank", "red", 5, 1, { integrity: 50 }]])), 4).integrity);
    const ally = upkeep(scene([["tank", "blue", 0, 0, { integrity: 50 }]]));
    run("une unité alliée sur sa ville : pas à son tour", 50, unit(ally, 4).integrity);
    run("une unité alliée sur sa ville : rien de payé", 1000, funds(ally));
    const blueTurn = scene([["tank", "blue", 0, 0, { integrity: 50 }]]);
    blueTurn.factions[2].funds = 100;
    const blueRepaired = startTurnUpkeep(blueTurn, content, "blue");
    run("au tour de la faction alliée, elle l'est", 70, unit(blueRepaired, 4).integrity);
    run.same("et c'est la faction alliée qui paie", [1000, 40], [funds(blueRepaired), blueRepaired.factions[2].funds]);
  });

  run.section("les fonds", () => {
    const one = upkeep(scene([["tank", "red", 0, 0, { integrity: 50 }]], 40));
    run("de quoi payer une tranche : +10", 60, unit(one, 4).integrity);
    run("une tranche payée", 10, funds(one));
    const none = upkeep(scene([["tank", "red", 0, 0, { integrity: 50 }]], 20));
    run("pas de quoi payer une tranche : rien", 50, unit(none, 4).integrity);
    run("pas de quoi payer une tranche : fonds intacts", 20, funds(none));
    // Deux tanks abîmés, de quoi payer une tranche : le premier dans l'ordre
    // de lecture. Le tank 4 est sur la ville alliée (1, 0), le tank 5 sur la
    // sienne (0, 0), plus à l'ouest sur la même ligne : le 5 passe d'abord.
    const order = upkeep(scene([["tank", "red", 1, 0, { integrity: 50 }], ["tank", "red", 0, 0, { integrity: 50 }]], 30));
    run.same("fonds courts : l'ordre de lecture, pas l'ordre des ids", [50, 60], [unit(order, 4).integrity, unit(order, 5).integrity]);
    // Le fantassin (10 la tranche) passe quand le tank (30) ne passe plus.
    const cheaper = upkeep(scene([["tank", "red", 0, 0, { integrity: 50 }], ["grunt", "red", 1, 0, { integrity: 50 }]], 70));
    run.same("une unité trop chère n'arrête pas les suivantes", [70, 60], [unit(cheaper, 4).integrity, unit(cheaper, 5).integrity]);
    const free = upkeep(scene([["truck", "red", 0, 0, { integrity: 50 }]], 0));
    run("le camion, 50 de coût : 5 la tranche, rien sans fonds", 50, unit(free, 4).integrity);
  });

  run.section("réparer ses zones", () => {
    const damaged = (integrity, faction = "red", x = 0) => {
      const state = scene([], 1000);
      zoneAt(state, x, 0).integrity = integrity;
      return state;
    };
    const repaired = upkeep(damaged(50));
    run("sa ville : +20", 70, zoneAt(repaired, 0, 0).integrity);
    run("deux tranches de son coût de réparation", 960, funds(repaired));
    run.same(
      "inscrit dans l'historique",
      [{ kind: "zoneRepair", at: { x: 0, y: 0 }, zone: { type: "town", faction: "red" }, before: 50, after: 70, cost: 40 }],
      added(damaged(50), repaired)
    );
    run("rasée, toujours à elle : se répare depuis 0", 20, zoneAt(upkeep(damaged(0)), 0, 0).integrity);
    run("l'état reste valide", "valide", validity(repaired));
    run("une ville alliée : rien", 50, zoneAt(upkeep(damaged(50, "blue", 1)), 1, 0).integrity);
    run("une ville neutre : rien", 50, zoneAt(upkeep(damaged(50, null, 3)), 3, 0).integrity);
    // Les unités passent avant les zones : 30 de fonds, le tank les prend.
    const first = scene([["tank", "red", 0, 0, { integrity: 50 }]], 30);
    zoneAt(first, 0, 0).integrity = 50;
    const after = upkeep(first);
    run.same("les unités d'abord", [60, 50], [unit(after, 4).integrity, zoneAt(after, 0, 0).integrity]);
  });

  run.section("réapprovisionner", () => {
    const start = scene([["tank", "red", 0, 0, { ammo: 1 }]]);
    const supplied = upkeep(start);
    run("sur sa ville : munitions pleines", 4, unit(supplied, 4).ammo);
    run("gratuit", 1000, funds(supplied));
    run.same("inscrit dans l'historique", [{ kind: "resupply", unit: { faction: "red", type: "tank", number: 1 }, at: { x: 0, y: 0 }, grounds: { at: { type: "town", faction: "red" } } }], added(start, supplied));
    run("l'état reste valide", "valide", validity(supplied));
    run("sur une ville alliée : oui", 4, unit(upkeep(scene([["tank", "red", 1, 0, { ammo: 1 }]])), 4).ammo);
    run("sur une zone qui ne réapprovisionne pas sa classe : non", 1, unit(upkeep(scene([["tank", "red", 4, 0, { ammo: 1 }]])), 4).ammo);
    run("à côté de son camion : oui", 4, unit(upkeep(scene([["tank", "red", 5, 1, { ammo: 1 }], ["truck", "red", 4, 1]])), 4).ammo);
    run("à côté d'un camion allié : oui", 4, unit(upkeep(scene([["tank", "red", 5, 1, { ammo: 1 }], ["truck", "blue", 4, 1]])), 4).ammo);
    run("à côté d'un camion ennemi : non", 1, unit(upkeep(scene([["tank", "red", 5, 1, { ammo: 1 }], ["truck", "green", 4, 1]])), 4).ammo);
    run("en diagonale d'un camion : non", 1, unit(upkeep(scene([["tank", "red", 5, 1, { ammo: 1 }], ["truck", "red", 4, 0]])), 4).ammo);
    run("à côté d'une source qui ne réapprovisionne pas sa classe : non", 1, unit(upkeep(scene([["tank", "red", 5, 1, { ammo: 1 }], ["medic", "red", 4, 1]])), 4).ammo);
    run("une unité alliée à côté de son camion : pas à son tour", 1, unit(upkeep(scene([["tank", "blue", 5, 1, { ammo: 1 }], ["truck", "red", 4, 1]])), 4).ammo);
    run.same("munitions déjà pleines : rien dans l'historique", [], added(scene([["tank", "red", 0, 0]]), upkeep(scene([["tank", "red", 0, 0]]))));
    // Le même tick répare et réapprovisionne : réparation d'abord.
    const both = scene([["tank", "red", 0, 0, { integrity: 50, ammo: 0 }]]);
    run.same("réparation puis réapprovisionnement", ["repair", "resupply"], added(both, upkeep(both)).map((event) => event.kind));
  });

  run.section("au passage du tour", () => {
    // Le rouge finit, le vert puis le bleu jouent, et le rouge reprend la
    // main : son tank, posé sur sa ville, est réparé et réapprovisionné.
    const start = scene([["tank", "red", 0, 0, { integrity: 50, ammo: 1 }]], 0);
    const round = endTurn(endTurn(endTurn(start, content).state, content).state, content).state;
    run("le rouge a repris la main", "red", round.currentFaction);
    run("réparé à son tour", 70, unit(round, 4).integrity);
    run("réapprovisionné à son tour", 4, unit(round, 4).ammo);
    run("payé sur le revenu du tour, touché avant", 100 + 0 - 60, funds(round));
    const tail = round.journals.red.slice(round.journals.red.findLastIndex((event) => event.kind === "turn"));
    run.same("dans son journal, juste après l'en-tête de son tour", ["turn", "repair", "resupply"], tail.map((event) => event.kind));
    run("l'état reste valide", "valide", validity(round));
  });
}
