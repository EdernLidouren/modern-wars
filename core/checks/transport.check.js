// Vérifications du core — domaine « transport ». Le chargement des
// transports (doc/rules.md/"Transport d'unités") : sa forme dans l'état
// (core/game.js, `cargo`), celle d'une carte, les ids et numéros qu'il
// partage avec la carte, le transport neutralisé avec son chargement, et le
// réapprovisionnement qui passe au chargement (core/upkeep.js). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js transport`).

import { createGame, validateGameState, unitById, allUnits, freeUnitNumber } from "../game.js";
import { attackUnit, endTurn } from "../turn.js";
import { validateContent } from "../content.js";
import { MAPS } from "../../data/maps/index.js";
import { CONTENT } from "../../data/content/index.js";

// Un contenu à part : un soldat à pied, armé d'un fusil qui coûte une
// munition ; un camion qui porte un soldat ; une barge navale qui en porte
// deux, soldats ou camions ; un ravitailleur qui porte un soldat et
// réapprovisionne ; une canonnière qui coule une barge d'un tir.
const content = validateContent({
  factions: { red: {}, blue: {} },
  classes: { troop: {}, wheel: {}, boat: {} },
  locomotions: { foot: { layer: "surface" }, wheels: { layer: "surface" }, hull: { layer: "surface" } },
  terrains: {
    field: { moveCosts: { foot: 1, wheels: 1 }, cover: 0 },
    water: { moveCosts: { hull: 1 }, cover: 0 },
    shore: { moveCosts: { foot: 1, wheels: 1, hull: 1 }, cover: 0, landing: true },
  },
  zones: {
    // Répare et réapprovisionne soldats et camions.
    depot: { moveCosts: { foot: 1, wheels: 1 }, cover: 0, repairs: ["troop", "wheel"], resupplies: ["troop", "wheel"] },
    // Ne réapprovisionne que les soldats.
    camp: { moveCosts: { foot: 1, wheels: 1 }, cover: 0, resupplies: ["troop"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 10 } },
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { boat: 100 } },
  },
  units: {
    soldier: { class: "troop", locomotion: "foot", movement: 3, ammo: 2, weapons: { primary: "rifle" }, cost: 100 },
    truck: { class: "wheel", locomotion: "wheels", movement: 5, transport: { capacity: 1, locomotions: ["foot"] }, cost: 200 },
    barge: { class: "boat", locomotion: "hull", movement: 5, transport: { capacity: 2, locomotions: ["foot", "wheels"], naval: true } },
    supplier: { class: "wheel", locomotion: "wheels", movement: 5, resupply: true, transport: { capacity: 1, locomotions: ["foot"] } },
    gunboat: { class: "boat", locomotion: "hull", movement: 5, ammo: 3, weapons: { primary: "cannon" } },
  },
});

// Une rangée de 8 cases : du champ de 0 à 3, une rive en 4, de l'eau de 5 à
// 7. `units` : les unités de la carte ; un soldat bleu, loin en (3, 0),
// garde le bleu en jeu.
function scene(units, zones = []) {
  return createGame(
    {
      terrain: [["field", "field", "field", "field", "shore", "water", "water", "water"]],
      factions: [{ id: "red" }, { id: "blue" }],
      units: [...units, { type: "soldier", faction: "blue", x: 3, y: 0 }],
      zones,
    },
    content
  );
}

const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkTransport(run) {
  run.section("chargement déclaré par la carte", () => {
    // Un soldat, un camion chargé d'un soldat, un autre soldat : chaque
    // transport suivi de son chargement, dans l'ordre de la carte.
    const state = scene([
      { type: "soldier", faction: "red", x: 0, y: 0 },
      { type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] },
      { type: "soldier", faction: "red", x: 2, y: 0 },
    ]);
    run("valide", "valide", validity(state));
    run.same("sur la carte : les ids 1, 2, 4, 5", [1, 2, 4, 5], state.units.map((unit) => unit.id));
    const carried = unitById(state, 2).cargo[0];
    run.same("à bord : l'id 3, le soldat rouge 2, indemne et armé", { id: 3, type: "soldier", faction: "red", number: 2, integrity: 100, ammo: 2, level: 0, experience: 0 }, carried);
    run("le soldat suivant prend le numéro 3", 3, unitById(state, 4).number);
    run("le prochain id passe après le chargement", 6, state.nextUnitId);
    run("une unité à bord n'est pas sur la carte", null, unitById(state, 3));
    run.same("allUnits : chaque transport suivi de son chargement", [1, 2, 3, 4, 5], allUnits(state).map((unit) => unit.id));
    run("une recrue prend le numéro libre suivant, chargement compté", 4, freeUnitNumber(state, "red", "soldier"));
    run("sans chargement déclaré, un transport part vide", 0, scene([{ type: "truck", faction: "red", x: 1, y: 0 }]).units[0].cargo.length);

    const refusedMap = (label, cargo) => {
      let failed = false;
      try {
        scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo }]);
      } catch {
        failed = true;
      }
      run(`carte refusée : ${label}`, true, failed);
    };
    refusedMap("chargement qui n'est pas une liste", { type: "soldier" });
    refusedMap("unité à bord avec une case", [{ type: "soldier", x: 1 }]);
    refusedMap("plus d'unités que de places", [{ type: "soldier" }, { type: "soldier" }]);
    refusedMap("une locomotion que le transport n'accepte pas", [{ type: "truck" }]);
  });

  run.section("forme du chargement dans l'état", () => {
    // La barge rouge 1, en (5, 0), porte le soldat 2 et le camion 3.
    const loaded = () => scene([{ type: "barge", faction: "red", x: 5, y: 0, cargo: [{ type: "soldier" }, { type: "truck" }] }]);
    run("une barge pleine : valide", "valide", validity(loaded()));
    const refused = (label, edit) => {
      const state = loaded();
      edit(state, state.units[0]);
      run(`refusé : ${label}`, false, validateGameState(state, content).success);
    };
    refused("chargement qui n'est pas une liste", (state, barge) => (barge.cargo = null));
    refused("chargement sur une unité qui ne transporte pas", (state) => (state.units[1].cargo = [{ ...state.units[0].cargo[0], id: 9 }]));
    refused("plus d'unités que de places", (state, barge) => barge.cargo.push({ ...barge.cargo[0], id: 9, number: 7 }));
    refused("à bord, une locomotion refusée", (state, barge) => (barge.cargo[1].type = "gunboat"));
    refused("à bord, une autre faction", (state, barge) => (barge.cargo[0].faction = "blue"));
    refused("à bord, avec une case", (state, barge) => (barge.cargo[0].x = 5));
    refused("à bord, avec un statut de tour", (state, barge) => (barge.cargo[0].status = "ready"));
    refused("à bord, un chargement à lui (imbrication)", (state, barge) => (barge.cargo[1].cargo = []));
    refused("à bord, l'id d'une unité de la carte", (state, barge) => (barge.cargo[0].id = 1));
    refused("à bord, des ids hors d'ordre", (state, barge) => barge.cargo.reverse());
    refused("à bord, le numéro d'un autre soldat rouge", (state, barge) => (barge.cargo[0].number = 1) && (state.units[1].faction = "red"));
    refused("à bord, une intégrité nulle", (state, barge) => (barge.cargo[0].integrity = 0));
    refused("à bord, plus de munitions que la réserve", (state, barge) => (barge.cargo[0].ammo = 3));
    refused("le prochain id déjà pris à bord", (state) => (state.nextUnitId = 3));
  });

  run.section("un transport neutralisé emporte son chargement", () => {
    // La canonnière bleue en (6, 0) coule la barge rouge chargée en (5, 0).
    const start = scene([
      { type: "barge", faction: "red", x: 5, y: 0, cargo: [{ type: "soldier" }, { type: "truck" }] },
      { type: "soldier", faction: "red", x: 0, y: 0 },
      { type: "gunboat", faction: "blue", x: 6, y: 0 },
    ]);
    const blueTurn = endTurn(start, content).state;
    const result = attackUnit(blueTurn, content, 5, 1);
    run("accepté", "ok", result.status);
    run("la barge est coulée", 0, result.attack.after);
    run.same("son chargement aussi : il ne reste que le soldat rouge 4", [4], allUnits(result.state).filter((unit) => unit.faction === "red").map((unit) => unit.id));
    const gunboat = unitById(result.state, 5);
    run.same("un seul point d'expérience : niveau 1, expérience 0", [1, 0], [gunboat.level, gunboat.experience]);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("réapprovisionnement du chargement", () => {
    // Au début du tour rouge suivant : chaque soldat à bord, sans munition.
    const nextRedTurn = (units, zones = []) => {
      const state = scene(units, zones);
      for (const unit of state.units) for (const carried of unit.cargo) carried.ammo = 0;
      return endTurn(endTurn(state, content).state, content).state;
    };
    const aboard = (state, transportId) => unitById(state, transportId).cargo[0].ammo;
    const truck = (x) => ({ type: "truck", faction: "red", x, y: 0, cargo: [{ type: "soldier" }] });

    const onDepot = nextRedTurn([truck(1)], [{ type: "depot", x: 1, y: 0, faction: "red" }]);
    run("transport sur un dépôt qui réapprovisionne lui et son chargement : réapprovisionné", 2, aboard(onDepot, 1));
    run.same("raconté à la case du transport", { kind: "resupply", unit: { faction: "red", type: "soldier", number: 1 }, at: { x: 1, y: 0 } }, onDepot.journals.red.find((event) => event.kind === "resupply"));
    const onCamp = nextRedTurn([truck(1)], [{ type: "camp", x: 1, y: 0, faction: "red" }]);
    run("sur un camp qui ne réapprovisionne pas le transport : non", 0, aboard(onCamp, 1));
    const besideSupplier = nextRedTurn([truck(1), { type: "supplier", faction: "red", x: 2, y: 0 }]);
    run("à côté d'un ravitailleur : réapprovisionné", 2, aboard(besideSupplier, 1));
    const selfSupplied = nextRedTurn([{ type: "supplier", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]);
    run("à bord d'un ravitailleur : réapprovisionné par lui", 2, aboard(selfSupplied, 1));
    const alone = nextRedTurn([truck(1)]);
    run("seul sur un champ : non", 0, aboard(alone, 1));

    // La réparation ne passe pas au chargement.
    const damaged = scene([truck(1)], [{ type: "depot", x: 1, y: 0, faction: "red" }]);
    damaged.units[0].integrity = 50;
    damaged.units[0].cargo[0].integrity = 50;
    const repaired = endTurn(endTurn(damaged, content).state, content).state;
    run("le transport est réparé", 70, unitById(repaired, 1).integrity);
    run("son chargement non", 50, unitById(repaired, 1).cargo[0].integrity);
  });

  run.section("la carte de test", () => {
    // Le vrai contenu : chaque chaland part avec une infanterie à bord.
    const state = createGame(MAPS.test, CONTENT);
    const loaded = state.units.filter((unit) => unit.cargo.length > 0);
    run.same("deux chalands chargés d'une infanterie", [["landing_craft", "infantry"], ["landing_craft", "infantry"]], loaded.map((unit) => [unit.type, unit.cargo[0].type]));
    run("valide", true, validateGameState(state, CONTENT).success);
  });
}
