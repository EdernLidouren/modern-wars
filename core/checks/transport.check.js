// Vérifications du core — domaine « transport ». Le chargement des
// transports (doc/rules.md/"Transport d'unités") : sa forme dans l'état
// (core/game.js, `cargo`), celle d'une carte, les ids et numéros qu'il
// partage avec la carte, le transport neutralisé avec son chargement, le
// réapprovisionnement qui passe au chargement (core/upkeep.js), et les
// gestes : embarquer, débarquer (core/transport.js, core/turn.js), avec le
// débarquement d'un transport interrompu. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js transport`).

import { createGame, validateGameState, unitById, allUnits, freeUnitNumber } from "../game.js";
import { stateMigrations } from "../migrations.js";
import { attackUnit, endTurn, embarkUnit, unloadUnit, launchUnit, availableActions } from "../turn.js";
import { embarkTargets, unloadOptions, launchOptions } from "../transport.js";
import { validateContent } from "../content.js";
import { RULES } from "../../config/rules.js";
import { MAPS } from "../../data/maps/index.js";
import { gameFromMap } from "../setup.js";
import { CONTENT } from "../../data/content/index.js";

// Un contenu à part : un soldat à pied, armé d'un fusil qui coûte une
// munition ; un camion qui porte un soldat ; une barge navale qui en porte
// deux, soldats ou camions ; un ravitailleur qui porte un soldat et
// réapprovisionne ; une canonnière qui coule une barge d'un tir ; une rampe
// qui fait décoller deux soldats ; un bac qui répare le soldat à son bord.
const content = validateContent({
  factions: { red: {}, blue: {} },
  classes: { troop: {}, wheel: {}, boat: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, wheels: { layer: "surface", family: "land" }, hull: { layer: "surface", family: "sea" } },
  terrains: {
    field: { moveCosts: { foot: 1, wheels: 1 }, cover: 0 },
    water: { moveCosts: { hull: 1 }, cover: 0 },
    shore: { moveCosts: { foot: 1, wheels: 1, hull: 1 }, cover: 0, landing: true },
  },
  zones: {
    // Répare et réapprovisionne soldats et camions.
    depot: { class: "structure", moveCosts: { foot: 1, wheels: 1 }, cover: 0, repairs: ["troop", "wheel"], resupplies: ["troop", "wheel"] },
    // Ne réapprovisionne que les soldats.
    camp: { class: "structure", moveCosts: { foot: 1, wheels: 1 }, cover: 0, resupplies: ["troop"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 10 } },
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { boat: 100 } },
  },
  units: {
    soldier: { class: "troop", locomotion: "foot", movement: 3, ammo: 2, weapons: { primary: "rifle" }, cost: 100 },
    truck: { class: "wheel", locomotion: "wheels", movement: 5, transport: { capacity: 1, locomotions: ["foot"] }, cost: 200 },
    barge: { class: "boat", locomotion: "hull", movement: 5, transport: { capacity: 2, locomotions: ["foot", "wheels"], naval: true } },
    supplier: { class: "wheel", locomotion: "wheels", movement: 5, resupplies: ["troop", "wheel", "boat"], transport: { capacity: 1, locomotions: ["foot"] } },
    gunboat: { class: "boat", locomotion: "hull", movement: 5, ammo: 3, weapons: { primary: "cannon" } },
    ramp: { class: "wheel", locomotion: "wheels", movement: 5, transport: { capacity: 2, locomotions: ["foot"], launch: true } },
    ferry: { class: "wheel", locomotion: "wheels", movement: 5, transport: { capacity: 1, locomotions: ["foot"], repairs: true } },
  },
});

// Une rangée de 8 cases : du champ de 0 à 3, une rive en 4, de l'eau de 5 à
// 7. `units` : les unités de la carte ; un soldat bleu, en `blue` ((3, 0) par
// défaut), garde le bleu en jeu.
function scene(units, zones = [], { fog = false, blue = 3 } = {}) {
  return createGame(
    {
      terrain: [["field", "field", "field", "field", "shore", "water", "water", "water"]],
      fog,
      factions: [{ id: "red" }, { id: "blue" }],
      units: [...units, { type: "soldier", faction: "blue", x: blue, y: 0 }],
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
    run.same("à bord : l'id 3, le soldat rouge 2, indemne et armé", { id: 3, type: "soldier", faction: "red", number: 2, integrity: 100, ammo: 2, materials: 0, level: 0, experience: 0 }, carried);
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
    run.same("raconté à la case du transport", { kind: "resupply", unit: { faction: "red", type: "soldier", number: 1 }, at: { x: 1, y: 0 }, grounds: { at: { type: "depot", faction: "red" } } }, onDepot.journals.red.find((event) => event.kind === "resupply"));
    const onCamp = nextRedTurn([truck(1)], [{ type: "camp", x: 1, y: 0, faction: "red" }]);
    run("sur un camp qui ne réapprovisionne pas le transport : non", 0, aboard(onCamp, 1));
    const besideSupplier = nextRedTurn([truck(1), { type: "supplier", faction: "red", x: 2, y: 0 }]);
    run("à côté d'un ravitailleur : réapprovisionné", 2, aboard(besideSupplier, 1));
    const selfSupplied = nextRedTurn([{ type: "supplier", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]);
    run("à bord d'un ravitailleur : réapprovisionné par lui", 2, aboard(selfSupplied, 1));
    const alone = nextRedTurn([truck(1)]);
    run("seul sur un champ : non", 0, aboard(alone, 1));

    // La réparation d'une zone ne passe pas au chargement.
    const damaged = scene([truck(1)], [{ type: "depot", x: 1, y: 0, faction: "red" }]);
    damaged.units[0].integrity = 50;
    damaged.units[0].cargo[0].integrity = 50;
    const repaired = endTurn(endTurn(damaged, content).state, content).state;
    run("le transport est réparé", 70, unitById(repaired, 1).integrity);
    run("son chargement non", 50, unitById(repaired, 1).cargo[0].integrity);
  });

  run.section("réparation du chargement", () => {
    // Au début du tour rouge suivant, avec `funds`, sans revenu : un soldat
    // à 50 à bord, 10 la tranche (10 % de ses 100).
    const rules = { ...RULES, baseIncome: 0 };
    const nextRedTurn = (type, funds) => {
      const state = scene([{ type, faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]);
      state.units[0].cargo[0].integrity = 50;
      state.factions[0].funds = funds;
      return endTurn(endTurn(state, content, rules).state, content, rules).state;
    };
    const repaired = nextRedTurn("ferry", 100);
    run("à bord d'un bac : +20", 70, unitById(repaired, 1).cargo[0].integrity);
    run("deux tranches, payées par sa faction", 80, repaired.factions[0].funds);
    run.same(
      "raconté à la case du bac",
      { kind: "repair", unit: { faction: "red", type: "soldier", number: 1 }, at: { x: 1, y: 0 }, before: 50, after: 70, cost: 20, grounds: { at: null } },
      repaired.journals.red.find((event) => event.kind === "repair")
    );
    run("un état valide", "valide", validity(repaired));
    run("de quoi payer une tranche : +10", 60, unitById(nextRedTurn("ferry", 15), 1).cargo[0].integrity);
    run("à bord d'un camion : non", 50, unitById(nextRedTurn("truck", 100), 1).cargo[0].integrity);
  });

  run.section("où embarquer", () => {
    const soldier = (x) => ({ type: "soldier", faction: "red", x, y: 0 });
    const truck = (x, cargo) => ({ type: "truck", faction: "red", x, y: 0, ...(cargo ? { cargo } : {}) });
    const targets = (units, options) => embarkTargets(scene(units, [], options), content, 1);
    run.same("un soldat à côté d'un camion vide", [2], targets([soldier(0), truck(1)]));
    run.same("pas à deux cases", [], targets([soldier(0), truck(2)]));
    run.same("pas dans un camion plein", [], targets([soldier(0), truck(1, [{ type: "soldier" }])]));
    run.same("pas dans un camion d'une autre faction", [], targets([soldier(0), { type: "truck", faction: "blue", x: 1, y: 0 }]));
    run.same("pas une locomotion refusée : un camion dans un camion", [], targets([truck(0), truck(1)]));
    // La barge navale : sur la rive (4, 0), oui ; sur l'eau (5, 0), non.
    const barge = (x) => ({ type: "barge", faction: "red", x, y: 0 });
    run.same("dans une barge sur la rive", [2], targets([soldier(3), barge(4)], { blue: 0 }));
    run.same("pas dans une barge sur l'eau", [], targets([{ type: "truck", faction: "red", x: 4, y: 0 }, barge(5)], { blue: 0 }));
    run.same("un camion vide dans une barge sur la rive", [2], targets([truck(3), barge(4)], { blue: 0 }));
    run.same("pas un camion chargé : rien ne s'imbrique", [], targets([truck(3, [{ type: "soldier" }]), barge(4)], { blue: 0 }));
    const finished = scene([soldier(0), truck(1)]);
    finished.units[0].status = "done";
    run.same("pas une unité au tour fini", [], embarkTargets(finished, content, 1));
  });

  run.section("embarquer", () => {
    // Le soldat rouge 1 en (0, 0) embarque dans le camion 2 en (1, 0).
    const start = scene([{ type: "soldier", faction: "red", x: 0, y: 0 }, { type: "truck", faction: "red", x: 1, y: 0 }]);
    const result = embarkUnit(start, content, 1, 2);
    run("accepté", "ok", result.status);
    run("il quitte la carte", null, unitById(result.state, 1));
    run.same("à bord, ce qui dure", [{ id: 1, type: "soldier", faction: "red", number: 1, integrity: 100, ammo: 2, materials: 0, level: 0, experience: 0 }], unitById(result.state, 2).cargo);
    run("le camion a fini son tour", "done", unitById(result.state, 2).status);
    run.same("raconté", { kind: "embark", unit: { faction: "red", type: "soldier", number: 1 }, at: { x: 0, y: 0 }, transport: { faction: "red", type: "truck", number: 1 }, transportAt: { x: 1, y: 0 }, grounds: { at: null, transportAt: null } }, result.state.journals.red.at(-1));
    run("un état valide", "valide", validity(result.state));
    run("refusé : un transport qui ne convient pas", "cannot_embark", embarkUnit(start, content, 1, 3).status);
    run("refusé : déjà à bord (plus sur la carte)", "unknown_unit", embarkUnit(result.state, content, 1, 2).status);
    run("refusé : pas son tour", "not_your_turn", embarkUnit(start, content, 3, 2).status);
    const finished = structuredClone(start);
    finished.units[0].status = "done";
    run("refusé : tour fini", "already_done", embarkUnit(finished, content, 1, 2).status);
    run("un refus rend le même état", start, embarkUnit(start, content, 1, 3).state);
  });

  run.section("où débarquer", () => {
    // Le camion rouge 1 en (1, 0) porte le soldat 2.
    const loadedTruck = (others = [], zones = [], options) => scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }, ...others], zones, options);
    run.same("à l'ouest et à l'est", [{ unitId: 2, cells: [{ x: 2, y: 0 }, { x: 0, y: 0 }] }], unloadOptions(loadedTruck(), content, 1));
    run.same("pas sur une unité vue", [{ x: 0, y: 0 }], unloadOptions(loadedTruck([{ type: "soldier", faction: "red", x: 2, y: 0 }]), content, 1)[0].cells);
    run.same("pas sur une zone ennemie", [{ x: 2, y: 0 }], unloadOptions(loadedTruck([], [{ type: "camp", x: 0, y: 0, faction: "blue" }]), content, 1)[0].cells);
    run.same("sur une zone neutre, oui", 2, unloadOptions(loadedTruck([], [{ type: "camp", x: 0, y: 0 }]), content, 1)[0].cells.length);
    const finished = loadedTruck();
    finished.units[0].status = "done";
    run.same("pas d'un transport au tour fini", [], unloadOptions(finished, content, 1));
    // La barge : sur la rive, le soldat descend sur le champ (3, 0), pas
    // dans l'eau (5, 0) ; sur l'eau, rien.
    const barge = (x) => scene([{ type: "barge", faction: "red", x, y: 0, cargo: [{ type: "soldier" }] }], [], { blue: 0 });
    run.same("d'une barge sur la rive : le champ", [{ unitId: 2, cells: [{ x: 3, y: 0 }] }], unloadOptions(barge(4), content, 1));
    run.same("d'une barge sur l'eau : rien", [], unloadOptions(barge(5), content, 1));
  });

  run.section("débarquer", () => {
    const start = scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]);
    const result = unloadUnit(start, content, 1, 2, 2, 0);
    run("accepté", "ok", result.status);
    run("débarqué", true, result.unloaded);
    const soldier = unitById(result.state, 2);
    run.same("posé en (2, 0), tour fini, visible", [2, 0, "done", false], [soldier.x, soldier.y, soldier.status, soldier.hidden]);
    run.same("le camion vide, tour fini", [[], "done"], [unitById(result.state, 1).cargo, unitById(result.state, 1).status]);
    run.same("raconté", { kind: "unload", unit: { faction: "red", type: "truck", number: 1 }, at: { x: 1, y: 0 }, cargo: { faction: "red", type: "soldier", number: 1 }, to: { x: 2, y: 0 }, grounds: { at: null, to: null } }, result.state.journals.red.at(-1));
    run("un état valide", "valide", validity(result.state));
    run.same("les unités de la carte, triées par id", [1, 2, 3], result.state.units.map((unit) => unit.id));
    run("refusé : pas à bord", "not_aboard", unloadUnit(start, content, 1, 3, 2, 0).status);
    run("refusé : une case qui ne convient pas", "cannot_unload", unloadUnit(start, content, 1, 2, 3, 0).status);
    run("refusé : tour fini", "already_done", unloadUnit(result.state, content, 1, 2, 0, 0).status);
  });

  run.section("débarquer : arrêt et débusquage", () => {
    // Sous le brouillard. Le camion rouge 1, interrompu en (1, 0), porte le
    // soldat 2 ; le soldat bleu 3, furtif, est à côté de lui en (2, 0).
    const ambushed = scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true, blue: 2 });
    ambushed.units[0].halted = true;
    ambushed.units[1].hidden = true;
    run("un état valide : un interrompu peut côtoyer un furtif", "valide", validity(ambushed));
    run("la case du soldat bleu paraît libre", true, unloadOptions(ambushed, content, 1)[0].cells.some((cell) => cell.x === 2));
    const failed = unloadUnit(ambushed, content, 1, 2, 2, 0);
    run("accepté", "ok", failed.status);
    run("pas débarqué", false, failed.unloaded);
    run.same("l'arrêt du camion débusque le soldat bleu", [3], failed.revealed);
    run.same("le soldat rouge reste à bord", [2], unitById(failed.state, 1).cargo.map((unit) => unit.id));
    run.same("le camion a fini son tour, arrêté", ["done", false], [unitById(failed.state, 1).status, unitById(failed.state, 1).halted]);
    run("un état valide", "valide", validity(failed.state));
    // Vers l'autre case, libre : débarqué, et le soldat bleu débusqué quand
    // même par l'arrêt du camion.
    const elsewhere = unloadUnit(ambushed, content, 1, 2, 0, 0);
    run.same("ailleurs : débarqué, le soldat bleu débusqué", [true, [3]], [elsewhere.unloaded, elsewhere.revealed]);

    // L'unité débarquée débusque à son tour : le soldat bleu 3, furtif en
    // (3, 0), à côté de la case (2, 0), loin du camion.
    const beyond = scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true, blue: 3 });
    beyond.units[1].hidden = true;
    const flushed = unloadUnit(beyond, content, 1, 2, 2, 0);
    run.same("l'unité posée débusque sa voisine", [true, [3]], [flushed.unloaded, flushed.revealed]);
  });

  run.section("les actions proposées", () => {
    // Le soldat rouge 1 en (0, 0), le camion rouge 2 en (1, 0), qui porte
    // le soldat 3.
    const start = scene([
      { type: "soldier", faction: "red", x: 0, y: 0 },
      { type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] },
    ]);
    run.same("le camion porte déjà un soldat : le premier ne peut pas embarquer", ["move", "pass"], availableActions(start, content, 1));
    run.same("le camion peut débarquer", ["move", "unload", "pass"], availableActions(start, content, 2));
    const unloaded = unloadUnit(start, content, 2, 3, 2, 0).state;
    run.same("une fois débarqué, le camion n'a plus rien à faire", [], availableActions(unloaded, content, 2));
    run.same("ni le soldat débarqué", [], availableActions(unloaded, content, 3));
    const empty = scene([{ type: "soldier", faction: "red", x: 0, y: 0 }, { type: "truck", faction: "red", x: 1, y: 0 }]);
    run.same("un camion vide à côté : embarquer", ["move", "embark", "pass"], availableActions(empty, content, 1));
    // Chaque action proposée est acceptée par sa transaction.
    run("embarquer, proposé puis accepté", "ok", embarkUnit(empty, content, 1, 2).status);
  });

  run.section("ce qu'en voit l'ennemi", () => {
    // Sous le brouillard, le soldat bleu en (3, 0) voit à 1 : la case (2, 0),
    // pas (1, 0).
    const units = [{ type: "soldier", faction: "red", x: 2, y: 0 }, { type: "truck", faction: "red", x: 1, y: 0 }];
    const embarked = embarkUnit(scene(units, [], { fog: true }), content, 1, 2);
    run.same(
      "il voit le soldat embarquer, pas dans quoi",
      { kind: "embark", unit: { faction: "red", type: "soldier", number: 1 }, at: { x: 2, y: 0 }, transport: null, transportAt: null, grounds: { at: null } },
      embarked.state.journals.blue.at(-1)
    );
    run("un journal ainsi réduit est valide", "valide", validity(embarked.state));
    const unloaded = unloadUnit(scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true }), content, 1, 2, 2, 0);
    run.same(
      "il voit le soldat apparaître, pas d'où",
      { kind: "unload", unit: null, at: null, cargo: { faction: "red", type: "soldier", number: 1 }, to: { x: 2, y: 0 }, grounds: { to: null } },
      unloaded.state.journals.blue.at(-1)
    );
    const west = unloadUnit(scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true }), content, 1, 2, 0, 0);
    run("débarqué hors de sa vue : il n'en sait rien", false, west.state.journals.blue.some((event) => event.kind === "unload"));
    // Le décollage se voit de qui voit le transport : la rampe en (2, 0),
    // vue ; en (1, 0), pas.
    const launchedFrom = (x) => launchUnit(scene([{ type: "ramp", faction: "red", x, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true }), content, 1, 2, x - 1, 0).state;
    run("il voit la rampe faire décoller", true, launchedFrom(2).journals.blue.some((event) => event.kind === "launch"));
    run("un journal qui le raconte est valide", "valide", validity(launchedFrom(2)));
    run("une rampe hors de sa vue : il n'en sait rien", false, launchedFrom(1).journals.blue.some((event) => event.kind === "launch"));
  });

  run.section("la zone des entrées de journal", () => {
    // Un camp neutre en (2, 0), un camp rouge en (1, 0).
    const zones = [{ type: "camp", x: 2, y: 0 }, { type: "camp", x: 1, y: 0, faction: "red" }];
    const unloaded = unloadUnit(scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], zones), content, 1, 2, 2, 0);
    run.same("débarquer sur une zone : la zone", { type: "camp", faction: null }, unloaded.state.journals.red.at(-1).grounds.to);
    const units = [{ type: "soldier", faction: "red", x: 0, y: 0 }, { type: "truck", faction: "red", x: 1, y: 0 }];
    const embarked = embarkUnit(scene(units, zones), content, 1, 2);
    run.same("embarquer dans un transport sur une zone : la zone", { type: "camp", faction: "red" }, embarked.state.journals.red.at(-1).grounds.transportAt);
    run("un état valide", "valide", validity(embarked.state));
    const broken = structuredClone(embarked.state);
    Object.assign(broken.journals.red.at(-1), { transport: null, transportAt: null });
    run("un transport non vu n'a pas de sol", "invalide", validity(broken) === "valide" ? "valide" : "invalide");

    // La migration 16 -> 17 : l'ancien `ground` devient le sol de la case
    // qu'il nommait, et les autres cases citées reçoivent la zone
    // d'aujourd'hui.
    const v16 = structuredClone(embarked.state);
    const entry = v16.journals.red.at(-1);
    delete entry.grounds;
    entry.ground = { type: "camp", faction: "blue" };
    const migrated = stateMigrations(content)[16](v16);
    run.same(
      "16 -> 17 : la zone gardée, et celle d'aujourd'hui pour l'autre case",
      { at: null, transportAt: { type: "camp", faction: "blue" } },
      migrated.journals.red.at(-1).grounds
    );
    run("16 -> 17 : plus de `ground`", false, Object.hasOwn(migrated.journals.red.at(-1), "ground"));
    run("16 -> 17 : l'état d'origine n'est pas modifié", true, Object.hasOwn(entry, "ground"));
    run("16 -> 17 : valide", "valide", validity(migrated));
  });

  run.section("où décoller", () => {
    // La rampe rouge 1 en (1, 0) porte le soldat 2 ; le soldat bleu 3 en
    // (3, 0) barre le reste de la rangée.
    const start = scene([{ type: "ramp", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]);
    const cells = (option) => option.cells.map(({ x, y, cost }) => [x, y, cost]);
    run.same("depuis la case de la rampe, pas sur elle", [[0, 0, 1], [2, 0, 1]], cells(launchOptions(start, content, 1)[0]));
    run.same("une rampe ne débarque pas", [], unloadOptions(start, content, 1));
    run.same("un camion ne fait pas décoller", [], launchOptions(scene([{ type: "truck", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }]), content, 1));
    run.same("les actions de la rampe", ["move", "launch", "pass"], availableActions(start, content, 1));
    const finished = structuredClone(start);
    finished.units[0].status = "done";
    run.same("pas d'une rampe au tour fini", [], launchOptions(finished, content, 1));
  });

  run.section("décoller", () => {
    const start = scene([{ type: "ramp", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }, { type: "soldier" }] }]);
    const result = launchUnit(start, content, 1, 2, 2, 0);
    run("accepté", "ok", result.status);
    run.same("parti, arrivé", [true, "arrived", [{ x: 2, y: 0 }]], [result.launched, result.stop, result.path]);
    const soldier = unitById(result.state, 2);
    run.same("en (2, 0), déplacé, un point dépensé", [2, 0, "moved", 1], [soldier.x, soldier.y, soldier.status, soldier.spent]);
    run.same("la rampe a fini son tour, l'autre soldat à bord", ["done", [3]], [unitById(result.state, 1).status, unitById(result.state, 1).cargo.map((unit) => unit.id)]);
    run.same(
      "raconté : le décollage, puis le trajet",
      ["launch", "move"],
      result.state.journals.red.slice(-2).map((event) => event.kind)
    );
    run.same("le décollage", { kind: "launch", unit: { faction: "red", type: "ramp", number: 1 }, at: { x: 1, y: 0 }, cargo: { faction: "red", type: "soldier", number: 1 }, grounds: { at: null } }, result.state.journals.red.at(-2));
    run("un état valide", "valide", validity(result.state));
    // Il agit ensuite : attaquer le soldat bleu, ou remonter à bord (permis
    // le même tour), ou passer.
    run.same("ce qui lui reste à faire", ["attack", "embark", "pass"], availableActions(result.state, content, 2));
    run("remonter à bord, accepté", "ok", embarkUnit(result.state, content, 2, 1).status);
    run.same("la rampe n'a plus rien à faire", [], availableActions(result.state, content, 1));
    run("refusé : pas à bord", "not_aboard", launchUnit(start, content, 1, 4, 2, 0).status);
    run("refusé : une case hors d'atteinte", "cannot_launch", launchUnit(start, content, 1, 2, 3, 0).status);
    run("refusé : sa propre case", "cannot_launch", launchUnit(start, content, 1, 2, 1, 0).status);
    run("refusé : tour fini", "already_done", launchUnit(result.state, content, 1, 3, 0, 0).status);
  });

  run.section("décoller : embuscade et débusquage", () => {
    // Sous le brouillard, le soldat bleu 3, furtif, en (0, 0) à côté de la
    // rampe rouge 1, interrompue en (1, 0), qui porte le soldat 2.
    const hidden = (blue) => {
      const state = scene([{ type: "ramp", faction: "red", x: 1, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true, blue });
      state.units[0].halted = true;
      state.units[1].hidden = true;
      return state;
    };
    run("la case du soldat bleu paraît accessible", true, launchOptions(hidden(0), content, 1)[0].cells.some((cell) => cell.x === 0));
    // L'arrêt de la rampe le débusque : la case n'est plus libre, le
    // décollage est manqué.
    const failed = launchUnit(hidden(0), content, 1, 2, 0, 0);
    run.same("manqué, le soldat bleu débusqué", ["ok", false, [3]], [failed.status, failed.launched, failed.revealed]);
    run.same("le soldat rouge reste à bord, la rampe a fini", [[2], "done"], [unitById(failed.state, 1).cargo.map((unit) => unit.id), unitById(failed.state, 1).status]);
    run("pas de décollage raconté", false, failed.state.journals.red.some((event) => event.kind === "launch"));
    run("un état valide", "valide", validity(failed.state));
    // Plus loin : le soldat bleu, furtif en (3, 0), hors de portée de
    // l'arrêt de la rampe ; le soldat rouge s'arrête à côté et le débusque.
    const beyond = launchUnit(hidden(3), content, 1, 2, 2, 0);
    run.same("parti, et il débusque sa voisine", [true, [3]], [beyond.launched, beyond.revealed]);
    run("un état valide", "valide", validity(beyond.state));
  });

  run.section("décoller : embuscade en chemin", () => {
    // Sous le brouillard, le soldat bleu 3, furtif en (0, 0), à deux cases
    // de la rampe rouge 1 en (2, 0) : l'arrêt de la rampe ne le débusque
    // pas. Le soldat rouge part vers lui et le heurte : une embuscade, en
    // (1, 0), mais il a quitté la rampe.
    const state = scene([{ type: "ramp", faction: "red", x: 2, y: 0, cargo: [{ type: "soldier" }] }], [], { fog: true, blue: 0 });
    state.units[1].hidden = true;
    const result = launchUnit(state, content, 1, 2, 0, 0);
    run.same("parti, arrêté en (1, 0), tour fini", [true, "ambushed", [{ x: 1, y: 0 }], "done"], [result.launched, result.stop, result.path, unitById(result.state, 2).status]);
    run("un état valide", "valide", validity(result.state));
  });

  run.section("la carte de test", () => {
    // Le vrai contenu : chaque chaland part avec une infanterie à bord.
    const state = gameFromMap(MAPS.test, CONTENT);
    const loaded = state.units.filter((unit) => unit.cargo.length > 0);
    run.same("deux chalands chargés d'une infanterie", [["landing_craft", "infantry"], ["landing_craft", "infantry"]], loaded.map((unit) => [unit.type, unit.cargo[0].type]));
    run("valide", true, validateGameState(state, CONTENT).success);
  });
}
