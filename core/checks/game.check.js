// Vérifications du core — domaine « game ». L'état de partie (core/game.js) :
// création depuis une carte et ses refus, validation d'un état relu et ses
// refus, sérialisabilité ; puis les VRAIES cartes du jeu (data/maps/).
// Lancées par core/checks/index.js/runChecks (`node tools/run-checks.js game`).

import { RULES } from "../../config/rules.js";
import { createGame, validateGameState, STATE_VERSION, MAX_INTEGRITY, zoneAt, groundAt, captureThreshold, incomeOf, collectIncome, freeUnitNumber } from "../game.js";
import { stateMigrations } from "../migrations.js";
import { validateContent } from "../content.js";
import { throws, auditNonSerializable } from "../../lib/check.js";
import { MAPS } from "../../data/maps/index.js";

// Un petit contenu à part, construit ici : le domaine ne dépend pas des
// valeurs du vrai contenu, qui changeront.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, hull: { layer: "surface", family: "sea" } },
  terrains: { field: { moveCosts: { foot: 1 }, cover: 0 }, water: { moveCosts: { hull: 1 }, cover: 0 } },
  zones: { town: { class: "structure", moveCosts: { foot: 1 }, cover: 20, production: 30 }, dock: { class: "structure", moveCosts: { foot: 1, hull: 1 }, cover: 0 } },
  weapons: {},
  // L'éclaireur capture ; le bateau, non.
  units: { scout: { class: "troop", locomotion: "foot", movement: 3, capture: true }, boat: { class: "troop", locomotion: "hull", movement: 4, ammo: 3 } },
});

// Une carte de 3 sur 2 : de l'eau à l'est, un éclaireur par faction, un
// bateau (le seul type qui porte des munitions).
function smallMap() {
  return {
    terrain: [
      ["field", "field", "water"],
      ["field", "field", "water"],
    ],
    factions: [{ id: "red" }, { id: "blue" }],
    units: [
      { type: "scout", faction: "red", x: 0, y: 0 },
      { type: "boat", faction: "red", x: 2, y: 1 },
      { type: "scout", faction: "blue", x: 1, y: 1 },
    ],
  };
}

export default function checkGame(run) {
  const fresh = createGame(smallMap(), content);

  run.section("création", () => {
    run.same(
      "partie neuve : ids dans l'ordre de la carte, unités prêtes, indemnes et pleinement armées, tour 1, première faction",
      {
        terrain: smallMap().terrain,
        fog: false,
        baseIncome: 100,
        flares: [],
        factions: [
          // La première faction a touché son revenu : son premier tour a commencé.
          { id: "red", team: "red", controller: "human", temper: "balanced", defeated: false, funds: 100 },
          { id: "blue", team: "blue", controller: "human", temper: "balanced", defeated: false, funds: 0 },
        ],
        units: [
          { id: 1, type: "scout", faction: "red", number: 1, x: 0, y: 0, status: "ready", passed: false, captured: false, integrity: 100, ammo: 0, materials: 0, level: 0, experience: 0, hidden: false, spent: 0, halted: false, cargo: [] },
          { id: 2, type: "boat", faction: "red", number: 1, x: 2, y: 1, status: "ready", passed: false, captured: false, integrity: 100, ammo: 3, materials: 0, level: 0, experience: 0, hidden: false, spent: 0, halted: false, cargo: [] },
          { id: 3, type: "scout", faction: "blue", number: 1, x: 1, y: 1, status: "ready", passed: false, captured: false, integrity: 100, ammo: 0, materials: 0, level: 0, experience: 0, hidden: false, spent: 0, halted: false, cargo: [] },
        ],
        zones: [],
        passedZones: [],
        journals: {
          red: [
            { kind: "round", turn: 1 },
            { kind: "turn", faction: "red" },
          ],
          blue: [
            { kind: "round", turn: 1 },
            { kind: "turn", faction: "red" },
          ],
        },
        notes: {},
        nextUnitId: 4,
        turn: 1,
        currentFaction: "red",
      },
      fresh
    );
    const crowded = smallMap();
    crowded.units.push({ type: "scout", faction: "blue", x: 1, y: 0 }, { type: "scout", faction: "red", x: 0, y: 1 });
    run.same(
      "numéros : par faction et par type, dans l'ordre de la carte",
      [1, 1, 1, 2, 2],
      createGame(crowded, content).units.map((unit) => unit.number)
    );
    const gap = structuredClone(fresh);
    gap.units[0].number = 2;
    run("numéro libre : le plus petit", 1, freeUnitNumber(gap, "red", "scout"));
    run("numéro libre : après les pris", 2, freeUnitNumber(fresh, "red", "scout"));
    run("numéro libre : un type absent commence à 1", 1, freeUnitNumber(fresh, "blue", "boat"));
    const map = smallMap();
    const state = createGame(map, content);
    state.terrain[0][0] = "water";
    state.units[0].x = 1;
    run("l'état ne partage rien avec la carte : terrain", "field", map.terrain[0][0]);
    run("l'état ne partage rien avec la carte : unités", 0, map.units[0].x);
    const allied = createGame({ ...smallMap(), factions: [{ id: "red", team: "west" }, { id: "green", team: "west" }, { id: "blue" }] }, content);
    run.same("équipes déclarées : gardées, les autres font équipe seules", ["west", "west", "blue"], allied.factions.map((faction) => faction.team));
    const findings = [];
    auditNonSerializable(fresh, "état", new Set(), findings);
    run.same("sérialisable : aucune donnée qui ne survivrait pas au JSON", [], findings);
  });

  run.section("carte refusée", () => {
    // `edit` retouche une petite carte valide ; la création doit lever.
    const refused = (label, edit) => {
      const map = smallMap();
      edit(map);
      run(`carte refusée : ${label}`, true, throws(() => createGame(map, content)));
    };
    run("carte refusée : rien", true, throws(() => createGame(null, content)));
    refused("champ inconnu", (map) => (map.name = "test"));
    refused("unité avec un champ inconnu", (map) => (map.units[0].id = 7));
    refused("grille vide", (map) => (map.terrain = []));
    refused("ligne trop courte", (map) => map.terrain[1].pop());
    refused("terrain inconnu", (map) => (map.terrain[0][0] = "lava"));
    refused("case de terrain en liste", (map) => (map.terrain[0][0] = ["field"]));
    refused("une seule faction", (map) => (map.factions = [{ id: "red" }]));
    refused("deux factions de la même équipe seulement", (map) => (map.factions = [{ id: "red", team: "a" }, { id: "blue", team: "a" }]));
    refused("faction en double", (map) => map.factions.push({ id: "red" }));
    refused("faction sans identifiant", (map) => (map.factions[0] = {}));
    refused("faction hors de la palette", (map) => (map.factions[0].id = "purple"));
    refused("identifiant de faction en majuscules", (map) => (map.factions[0].id = "Red"));
    refused("pilote donné par la carte", (map) => (map.factions[0].controller = "human"));
    refused("unité d'une faction inconnue", (map) => (map.units[0].faction = "green"));
    refused("unité d'un type inconnu", (map) => (map.units[0].type = "dragon"));
    refused("unité hors du plateau", (map) => (map.units[0].x = 3));
    refused("unité à une position non entière", (map) => (map.units[0].y = 0.5));
    refused("deux unités sur la même case", (map) => {
      map.units[2].x = 0;
      map.units[2].y = 0;
    });
    refused("unité sur un terrain impraticable", (map) => (map.units[1].x = 1));
  });

  run.section("état relu", () => {
    run.same("valide : un état neuf", fresh, validateGameState(fresh, content).data);
    const relu = JSON.parse(JSON.stringify(fresh));
    run.same("valide : un état sérialisé puis relu, identique", fresh, validateGameState(relu, content).data);
    run("valide : rend une copie", false, validateGameState(fresh, content).data === fresh);
    // `edit` retouche une copie de l'état neuf ; la validation doit refuser.
    const invalid = (label, edit) => {
      const state = structuredClone(fresh);
      edit(state);
      const result = validateGameState(state, content);
      run(`refusé : ${label}`, "invalid", result.reason);
    };
    run("refusé : rien", "invalid", validateGameState(null, content).reason);
    run("refusé : la faute est décrite", true, typeof validateGameState(null, content).detail === "string");
    invalid("champ inconnu", (state) => (state.cursor = { x: 0, y: 0 }));
    invalid("champ manquant", (state) => delete state.turn);
    invalid("ids d'unité non triés", (state) => state.units.reverse());
    invalid("id d'unité en double", (state) => (state.units[1].id = 1));
    invalid("id d'unité nul", (state) => (state.units[0].id = 0));
    invalid("nextUnitId déjà pris", (state) => (state.nextUnitId = 3));
    invalid("tour 0", (state) => (state.turn = 0));
    invalid("faction courante inconnue", (state) => (state.currentFaction = "green"));
    invalid("équipe absente", (state) => delete state.factions[0].team);
    invalid("pilote absent", (state) => delete state.factions[0].controller);
    invalid("pilote inconnu", (state) => (state.factions[0].controller = "robot"));
    invalid("tempérament absent", (state) => delete state.factions[0].temper);
    invalid("tempérament inconnu", (state) => (state.factions[0].temper = "furious"));
    invalid("zones qui ont passé leur tour absentes", (state) => delete state.passedZones);
    invalid("zone qui a passé son tour sans zone sur la case", (state) => (state.passedZones = [{ x: 0, y: 0 }]));
    run("valide : piloté par l'ordinateur", true, validateGameState({ ...fresh, factions: fresh.factions.map((faction, i) => (i === 0 ? { ...faction, controller: "computer" } : faction)) }, content).success);
    invalid("unité sans position", (state) => delete state.units[0].x);
    invalid("statut d'unité inconnu", (state) => (state.units[0].status = "sleeping"));
    invalid("statut d'unité absent", (state) => delete state.units[0].status);
    invalid("marque de tour passé absente", (state) => delete state.units[0].passed);
    invalid("marque de tour passé qui n'est pas vrai ou faux", (state) => (state.units[0].passed = 1));
    invalid("tour passé sur une unité au tour fini", (state) => {
      state.units[0].status = "done";
      state.units[0].passed = true;
    });
    invalid("intégrité absente", (state) => delete state.units[0].integrity);
    invalid("intégrité nulle : l'unité aurait dû être retirée", (state) => (state.units[0].integrity = 0));
    invalid("intégrité au-dessus du maximum", (state) => (state.units[0].integrity = MAX_INTEGRITY + 1));
    invalid("intégrité non entière", (state) => (state.units[0].integrity = 50.5));
    invalid("munitions absentes", (state) => delete state.units[1].ammo);
    invalid("munitions négatives", (state) => (state.units[1].ammo = -1));
    invalid("munitions au-delà de la réserve du type", (state) => (state.units[1].ammo = 4));
    invalid("carnets absents", (state) => delete state.notes);
    invalid("le carnet d'une faction inconnue", (state) => (state.notes.ghost = {}));
    invalid("un carnet qui n'est pas un objet", (state) => (state.notes.red = [1, 2]));
    invalid("un carnet qui n'est pas du JSON", (state) => (state.notes.red = { seen: Infinity }));
    run("valide : un carnet JSON quelconque", true, validateGameState({ ...structuredClone(fresh), notes: { blue: { seen: [1, "a", null, { deep: true }] } } }, content).success);
    invalid("munitions sur un type qui n'en porte pas", (state) => (state.units[0].ammo = 1));
    invalid("niveau absent", (state) => delete state.units[0].level);
    invalid("niveau négatif", (state) => (state.units[0].level = -1));
    invalid("niveau au-delà du maximum", (state) => (state.units[0].level = 4));
    invalid("expérience qui aurait dû faire monter : 1 au niveau 0", (state) => (state.units[0].experience = 1));
    invalid("expérience au niveau maximum", (state) => Object.assign(state.units[0], { level: 3, experience: 1 }));
    invalid("expérience non entière", (state) => Object.assign(state.units[0], { level: 2, experience: 0.5 }));
    run("niveau 2, 2 d'expérience : valide", true, validateGameState({ ...fresh, units: fresh.units.map((unit, i) => (i === 0 ? { ...unit, level: 2, experience: 2 } : unit)) }, content).success);
    invalid("marque de défaite absente", (state) => delete state.factions[0].defeated);
    invalid("numéro absent", (state) => delete state.units[0].number);
    invalid("numéro à 0", (state) => (state.units[0].number = 0));
    invalid("numéro non entier", (state) => (state.units[0].number = 1.5));
    invalid("numéro en double pour une faction et un type", (state) => {
      state.units[1].type = "scout";
      state.units[1].x = 1;
      state.units[1].y = 0;
    });
    run(
      "accepté : même numéro, types différents",
      true,
      validateGameState(fresh, content).success && fresh.units[0].number === fresh.units[1].number
    );
    invalid("fonds absents", (state) => delete state.factions[0].funds);
    invalid("fonds négatifs", (state) => (state.factions[0].funds = -1));
    invalid("fonds non entiers", (state) => (state.factions[0].funds = 10.5));
    invalid("marque de défaite qui n'est pas vrai ou faux", (state) => (state.factions[0].defeated = 0));
    invalid("la faction qui joue a perdu", (state) => (state.factions[0].defeated = true));
    invalid("une unité d'une faction qui a perdu", (state) => (state.factions[1].defeated = true));
    invalid("deux unités sur la même case", (state) => {
      state.units[2].x = 0;
      state.units[2].y = 0;
    });
    invalid("unité sur un terrain impraticable", (state) => (state.units[0].x = 2));
    const damaged = structuredClone(fresh);
    damaged.units[0].integrity = 1;
    damaged.units[1].ammo = 0;
    damaged.units.pop();
    damaged.factions[1].defeated = true;
    damaged.journals.blue = [];
    run("valide : abîmée, à court de munitions, une faction qui ne joue pas a perdu, sans unité", true, validateGameState(damaged, content).success);
  });

  run.section("zones", () => {
    // La petite carte, avec une ville bleue en (1, 0) et une ville neutre en
    // (0, 1), données dans le désordre.
    const zonedMap = () => ({
      ...smallMap(),
      zones: [
        { type: "town", x: 0, y: 1 },
        { type: "town", x: 1, y: 0, faction: "blue" },
      ],
    });
    const zoned = createGame(zonedMap(), content);
    run.same(
      "créées intactes, sans capture, dans l'ordre de lecture ; neutre sans faction",
      [
        { x: 1, y: 0, type: "town", faction: "blue", integrity: 100, capture: 0, known: { red: "blue", blue: "blue" } },
        { x: 0, y: 1, type: "town", faction: null, integrity: 100, capture: 0, known: { red: null, blue: null } },
      ],
      zoned.zones
    );
    run("ce que savent les factions : la carte entière, propriétaires compris", true, validateGameState(zoned, content).success);
    run("valide", true, validateGameState(zoned, content).success);
    run("une zone par sa case", zoned.zones[1], zoneAt(zoned, 0, 1));
    run("aucune zone : null", null, zoneAt(zoned, 2, 0));
    run("le sol d'une zone : la zone", content.zones.town, groundAt(zoned, content, 1, 0));
    run("le sol sans zone : le terrain", content.terrains.water, groundAt(zoned, content, 2, 0));
    run("seuil de capture : 100 plus l'intégrité", 160, captureThreshold({ integrity: 60 }));
    run("revenu : la base, plus la production de ses zones", 130, incomeOf(zoned, content, "blue"));
    run("revenu : une zone neutre ne rapporte rien", 100, incomeOf(zoned, content, "red"));
    const rules = { ...RULES, baseIncome: 10, maxFunds: 150 };
    run("revenu : le revenu de base de la partie", 40, incomeOf({ ...zoned, baseIncome: 10 }, content, "blue"));
    run("création : la première faction touche son revenu, selon les règles reçues", 10, createGame(zonedMap(), content, rules).factions[0].funds);
    const rich = structuredClone(zoned);
    rich.factions[1].funds = 120;
    run("plafond : le surplus est perdu", 150, collectIncome(rich, content, "blue", rules).factions[1].funds);
    run("plafond : sous le plafond, tout s'ajoute", 250, collectIncome(rich, content, "blue").factions[1].funds);
    run("le revenu ne touche que sa faction", 100, collectIncome(rich, content, "blue").factions[0].funds);

    const refused = (label, edit) => {
      const map = zonedMap();
      edit(map);
      run(`carte refusée : ${label}`, true, throws(() => createGame(map, content)));
    };
    refused("zones qui ne sont pas une liste", (map) => (map.zones = {}));
    refused("zone d'un type inconnu", (map) => (map.zones[0].type = "castle"));
    refused("zone hors du plateau", (map) => (map.zones[0].x = 3));
    refused("deux zones sur la même case", (map) => map.zones.push({ type: "town", x: 0, y: 1, faction: "red" }));
    refused("zone d'une faction absente de la carte", (map) => (map.zones[1].faction = "green"));
    refused("zone avec un champ inconnu", (map) => (map.zones[0].integrity = 50));
    refused("unité sur une zone impraticable pour elle", (map) => map.zones.push({ type: "town", x: 2, y: 1 }));
    refused("unité qui ne capture pas, arrêtée sur une zone ennemie", (map) => map.zones.push({ type: "dock", x: 2, y: 1, faction: "blue" }));
    run("acceptée : une unité qui capture, sur une zone ennemie", true, !throws(() => createGame({ ...zonedMap(), zones: [{ type: "town", x: 0, y: 0, faction: "blue" }] }, content)));

    const invalid = (label, edit) => {
      const state = structuredClone(zoned);
      edit(state);
      run(`refusé : ${label}`, "invalid", validateGameState(state, content).reason);
    };
    invalid("zones hors de l'ordre de lecture", (state) => state.zones.reverse());
    invalid("intégrité au-dessus du maximum", (state) => (state.zones[0].integrity = 101));
    invalid("intégrité négative", (state) => (state.zones[0].integrity = -1));
    invalid("faction absente", (state) => delete state.zones[0].faction);
    invalid("jauge de capture au plus haut seuil : la zone aurait été capturée", (state) => {
      state.units[0].x = 1;
      state.zones[0].capture = 200;
    });
    // Une zone rasée après une capture commencée : la jauge a atteint le
    // seuil actuel, l'unité conclura à sa prochaine capture.
    const razed = structuredClone(zoned);
    razed.units[0].x = 1;
    razed.zones[0].integrity = 0;
    razed.zones[0].capture = 150;
    run("acceptée : une jauge au-delà du seuil d'une zone endommagée depuis", true, validateGameState(razed, content).success);
    invalid("capture en cours sans unité sur la case", (state) => (state.zones[0].capture = 50));
    invalid("capture en cours par une unité alliée", (state) => {
      state.units[0].x = 1;
      state.zones[0].faction = "red";
      state.zones[0].capture = 50;
    });
    invalid("capture en cours par une unité qui ne capture pas", (state) => {
      state.zones.push({ x: 2, y: 1, type: "dock", faction: null, integrity: 100, capture: 10 });
    });
    invalid("zone d'une faction qui a perdu", (state) => {
      state.units.pop();
      state.factions[1].defeated = true;
    });
    const capturing = structuredClone(zoned);
    capturing.units[0].x = 1;
    capturing.zones[0].capture = 199;
    capturing.zones[1].integrity = 0;
    run("valide : une capture en cours sous le seuil, une zone rasée", true, validateGameState(capturing, content).success);
  });

  run.section("migrations de la sauvegarde", () => {
    // Chaque version a sa migration vers la suivante, sauf la 1 (le plateau
    // de démonstration), qui n'en a pas.
    const migrations = stateMigrations(content);
    const versions = Object.keys(migrations).map(Number).sort((a, b) => a - b);
    run.same("une migration par version, de 2 à la précédente de STATE_VERSION", Array.from({ length: STATE_VERSION - 2 }, (_, i) => i + 2), versions);
    // Un état de la version 22 : sans zones qui passent leur tour.
    const v22 = structuredClone(fresh);
    delete v22.passedZones;
    // Un état de la version 21 : sans tempéraments non plus.
    const v21 = structuredClone(v22);
    for (const faction of v21.factions) delete faction.temper;
    // Un état de la version 20 : sans carnets non plus.
    const v20 = structuredClone(v21);
    delete v20.notes;
    // Un état de la version 19 : sans revenu de base non plus.
    const v19 = structuredClone(v20);
    delete v19.baseIncome;
    // Un état de la version 18 : sans matériaux non plus.
    const v18 = structuredClone(v19);
    for (const unit of v18.units) delete unit.materials;
    // Un état de la version 17 : sans fusées éclairantes non plus.
    const v17 = structuredClone(v18);
    delete v17.flares;
    // Un état de la version 14 : sans transport non plus.
    const v14 = structuredClone(v17);
    for (const unit of v14.units) delete unit.cargo;
    // Un état de la version 13 : sans interruption non plus.
    const v13 = structuredClone(v14);
    for (const unit of v13.units) {
      delete unit.spent;
      delete unit.halted;
    }
    // Un état de la version 12 : sans furtivité non plus.
    const v12 = structuredClone(v13);
    for (const unit of v12.units) delete unit.hidden;
    // Un état de la version 11 : un historique commun au lieu des journaux.
    const v11 = structuredClone(v12);
    v11.history = v11.journals.red;
    delete v11.journals;
    // Un état de la version 10 : sans brouillard non plus. (Ses zones, sans
    // `known`, sont vérifiées à part, plus bas : l'état neuf n'en a pas.)
    const v10 = structuredClone(v11);
    delete v10.fog;
    // Un état de la version 9 : sans niveaux non plus.
    const v9 = structuredClone(v10);
    for (const unit of v9.units) {
      delete unit.level;
      delete unit.experience;
    }
    // Un état de la version 8 : sans historique non plus.
    const v8 = structuredClone(v9);
    delete v8.history;
    // Un état de la version 7 : sans numéros non plus.
    const v7 = structuredClone(v8);
    for (const unit of v7.units) delete unit.number;
    // Un état de la version 6 : sans marque de capture non plus.
    const v6 = structuredClone(v7);
    for (const unit of v6.units) delete unit.captured;
    // Un état de la version 5 : sans fonds non plus.
    const v5 = structuredClone(v6);
    for (const faction of v5.factions) delete faction.funds;
    // Un état de la version 4 : sans zones non plus.
    const v4 = structuredClone(v5);
    delete v4.zones;
    // Un état de la version 3 : sans intégrité, munitions ni défaite.
    const v3 = structuredClone(v4);
    for (const unit of v3.units) {
      delete unit.integrity;
      delete unit.ammo;
    }
    for (const faction of v3.factions) delete faction.defeated;
    // Un état de la version 2 : sans `passed` non plus.
    const v2 = structuredClone(v3);
    for (const unit of v2.units) delete unit.passed;
    const to3 = migrations[2](v2);
    run.same("2 -> 3 : un état neuf de la version 2 devient l'état neuf de la version 3", v3, to3);
    run("2 -> 3 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v2.units[0], "passed"));
    run("2 -> 3 : une donnée incomprise est rendue telle quelle", "x", migrations[2]("x"));
    const to4 = migrations[3](v3);
    run.same("3 -> 4 : un état neuf de la version 3 devient l'état neuf de la version 4, munitions du contenu", v4, to4);
    run("3 -> 4 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v3.units[0], "integrity"));
    run("3 -> 4 : une donnée incomprise est rendue telle quelle", "x", migrations[3]("x"));
    const to5 = migrations[4](v4);
    run.same("4 -> 5 : sans zones", v5, to5);
    run("4 -> 5 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v4, "zones"));
    run("4 -> 5 : une donnée incomprise est rendue telle quelle", "x", migrations[4]("x"));
    // Les fonds partent de 0, même pour la faction qui joue : son revenu de
    // ce tour-ci n'a jamais été touché, il le sera au prochain.
    const broke = (state) => {
      const copy = structuredClone(state);
      for (const faction of copy.factions) faction.funds = 0;
      return copy;
    };
    const to6 = migrations[5](v5);
    run.same("5 -> 6 : fonds à 0", broke(v6), to6);
    run("5 -> 6 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v5.factions[0], "funds"));
    run("5 -> 6 : une donnée incomprise est rendue telle quelle", "x", migrations[5]("x"));
    const to7 = migrations[6](v6);
    run.same("6 -> 7 : personne n'a capturé", v7, to7);
    run("6 -> 7 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v6.units[0], "captured"));
    run("6 -> 7 : une donnée incomprise est rendue telle quelle", "x", migrations[6]("x"));
    const to8 = migrations[7](v7);
    run.same("7 -> 8 : numérotées dans l'ordre des ids, par faction et par type", v8, to8);
    run("7 -> 8 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v7.units[0], "number"));
    run("7 -> 8 : une donnée incomprise est rendue telle quelle", "x", migrations[7]("x"));
    const twins = structuredClone(v7);
    twins.units[1].type = "scout";
    run.same("7 -> 8 : deux unités du même type se suivent", [1, 2, 1], migrations[7](twins).units.map((unit) => unit.number));
    // L'historique d'une partie migrée commence vide.
    const empty = (state) => ({ ...state, history: [] });
    const to9 = migrations[8](v8);
    run.same("8 -> 9 : un historique vide", empty(v9), to9);
    run("8 -> 9 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v8, "history"));
    run("8 -> 9 : une donnée incomprise est rendue telle quelle", "x", migrations[8]("x"));
    const to10 = migrations[9](v9);
    run.same("9 -> 10 : niveau 0, sans expérience", v10, to10);
    run("9 -> 10 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v9.units[0], "level"));
    run("9 -> 10 : une donnée incomprise est rendue telle quelle", "x", migrations[9]("x"));
    const to11 = migrations[10](v10);
    run.same("10 -> 11 : sans brouillard", v11, to11);
    run("10 -> 11 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v10, "fog"));
    run("10 -> 11 : une donnée incomprise est rendue telle quelle", "x", migrations[10]("x"));
    // Des zones : chaque faction sait leur vrai propriétaire.
    const zonedV10 = createGame({ ...smallMap(), zones: [{ type: "town", x: 1, y: 0, faction: "blue" }, { type: "town", x: 0, y: 1 }] }, content);
    delete zonedV10.fog;
    for (const zone of zonedV10.zones) delete zone.known;
    zonedV10.history = zonedV10.journals.red;
    delete zonedV10.journals;
    const zonedTo11 = migrations[10](zonedV10);
    run.same(
      "10 -> 11 : chaque faction connaît le propriétaire de chaque zone",
      [{ red: "blue", blue: "blue" }, { red: null, blue: null }],
      zonedTo11.zones.map((zone) => zone.known)
    );
    const zonedTo12 = migrations[11](zonedTo11);
    run("10 -> ... -> 14 : des zones, valide", "valide", validateGameState(migrations[13](migrations[12](zonedTo12)), content).detail ?? "valide");
    const to12 = migrations[11](v11);
    run.same("11 -> 12 : l'historique commun, recopié dans le journal de chaque faction", v12, to12);
    run("11 -> 12 : l'état d'origine n'est pas modifié", true, Object.hasOwn(v11, "history"));
    run("11 -> 12 : une donnée incomprise est rendue telle quelle", "x", migrations[11]("x"));
    const lost = structuredClone(v11);
    lost.factions[1].defeated = true;
    run.same("11 -> 12 : une faction vaincue, un journal vide", [], migrations[11](lost).journals.blue);
    const to13 = migrations[12](v12);
    run.same("12 -> 13 : personne n'est furtif", v13, to13);
    const to14 = migrations[13](v13);
    run.same("13 -> 14 : aucun point dépensé, aucune interruption", v14, to14);
    const to15 = migrations[14](v14);
    run.same("14 -> 15 : personne ne transporte rien", v17, to15);
    run("14 -> 15 : valide, une fois les fusées, les matériaux et le revenu ajoutés", true, validateGameState(migrations[22](migrations[21](migrations[20](migrations[19](migrations[18](migrations[17](to15)))))), content).success);
    run("14 -> 15 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v14.units[0], "cargo"));
    run("14 -> 15 : une donnée incomprise est rendue telle quelle", "x", migrations[14]("x"));
    run.same("15 -> 16 : sans embarquement ni débarquement, rien ne change", to15, migrations[15](to15));
    run("15 -> 16 : une donnée incomprise est rendue telle quelle", "x", migrations[15]("x"));
    run.same("16 -> 17 : un journal sans entrée à sol, rien ne change", to15, migrations[16](to15));
    run("16 -> 17 : une donnée incomprise est rendue telle quelle", "x", migrations[16]("x"));
    run.same("17 -> 18 : aucune fusée allumée", v18, migrations[17](v17));
    run("17 -> 18 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v17, "flares"));
    run("17 -> 18 : une donnée incomprise est rendue telle quelle", "x", migrations[17]("x"));
    run.same("18 -> 19 : chaque unité, sa réserve de matériaux pleine", v19, migrations[18](v18));
    run("18 -> 19 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v18.units[0], "materials"));
    run.same(
      "18 -> 19 : à bord aussi",
      [0, 0],
      (() => {
        const unit = migrations[18]({ units: [{ type: "boat", cargo: [{ type: "scout" }] }] }).units[0];
        return [unit.materials, unit.cargo[0].materials];
      })()
    );
    run("18 -> 19 : une donnée incomprise est rendue telle quelle", "x", migrations[18]("x"));
    run.same("19 -> 20 : le revenu de base d'alors, 100", v20, migrations[19](v19));
    run("19 -> 20 : une donnée incomprise est rendue telle quelle", "x", migrations[19]("x"));
    run.same("20 -> 21 : aucun carnet", v21, migrations[20](v20));
    run.same("21 -> 22 : l'ordinateur jouait sans style, équilibré", v22, migrations[21](v21));
    run.same("22 -> 23 : aucune zone n'avait passé son tour", fresh, migrations[22](v22));
    run("22 -> 23 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v22, "passedZones"));
    run("22 -> 23 : une donnée incomprise est rendue telle quelle", "x", migrations[22]("x"));
    run("21 -> 22 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v21.factions[0], "temper"));
    run("21 -> 22 : une donnée incomprise est rendue telle quelle", "x", migrations[21]("x"));
    run("20 -> 21 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v20, "notes"));
    run("20 -> 21 : une donnée incomprise est rendue telle quelle", "x", migrations[20]("x"));
    run("13 -> 14 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v13.units[0], "spent"));
    run("13 -> 14 : une donnée incomprise est rendue telle quelle", "x", migrations[13]("x"));
    run("12 -> 13 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v12.units[0], "hidden"));
    run("12 -> 13 : une donnée incomprise est rendue telle quelle", "x", migrations[12]("x"));
    // De bout en bout, l'historique vide de la version 9 devient des journaux
    // vides.
    const all = migrations[22](migrations[21](migrations[20](migrations[19](migrations[18](migrations[17](migrations[16](migrations[15](migrations[14](migrations[13](migrations[12](migrations[11](migrations[10](migrations[9](migrations[8](migrations[7](migrations[6](migrations[5](migrations[4](migrations[3](migrations[2](v2)))))))))))))))))))));
    run.same("2 -> ... -> 23 : de bout en bout", { ...broke(fresh), journals: { red: [], blue: [] } }, all);
    run("de bout en bout : valide", true, validateGameState(all, content).success);
  });

  run.section("cartes du jeu", () => {
    // L'import de data/maps/index.js a déjà validé chaque carte : une carte
    // fausse aurait fait échouer ce domaine entier au chargement.
    run("chargées : au moins une carte", true, Object.keys(MAPS).length > 0);
  });
}
