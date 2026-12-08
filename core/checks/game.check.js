// Vérifications du core — domaine « game ». L'état de partie (core/game.js) :
// création depuis une carte et ses refus, validation d'un état relu et ses
// refus, sérialisabilité ; puis les VRAIES cartes du jeu (data/maps/).
// Lancées par core/checks/index.js/runChecks (`node tools/run-checks.js game`).

import { createGame, validateGameState, STATE_VERSION, stateMigrations, MAX_INTEGRITY, zoneAt, groundAt, captureThreshold } from "../game.js";
import { validateContent } from "../content.js";
import { throws, auditNonSerializable } from "../../lib/check.js";
import { MAPS } from "../../data/maps/index.js";

// Un petit contenu à part, construit ici : le domaine ne dépend pas des
// valeurs du vrai contenu, qui changeront.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface" }, hull: { layer: "surface" } },
  terrains: { field: { moveCosts: { foot: 1 }, cover: 0 }, water: { moveCosts: { hull: 1 }, cover: 0 } },
  zones: { town: { moveCosts: { foot: 1 }, cover: 20 }, dock: { moveCosts: { foot: 1, hull: 1 }, cover: 0 } },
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
        factions: [
          { id: "red", team: "red", controller: "human", defeated: false },
          { id: "blue", team: "blue", controller: "human", defeated: false },
        ],
        units: [
          { id: 1, type: "scout", faction: "red", x: 0, y: 0, status: "ready", passed: false, integrity: 100, ammo: 0 },
          { id: 2, type: "boat", faction: "red", x: 2, y: 1, status: "ready", passed: false, integrity: 100, ammo: 3 },
          { id: 3, type: "scout", faction: "blue", x: 1, y: 1, status: "ready", passed: false, integrity: 100, ammo: 0 },
        ],
        zones: [],
        nextUnitId: 4,
        turn: 1,
        currentFaction: "red",
      },
      fresh
    );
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
    invalid("pilote pas encore permis : l'ordinateur, sans IA", (state) => (state.factions[0].controller = "computer"));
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
    invalid("munitions sur un type qui n'en porte pas", (state) => (state.units[0].ammo = 1));
    invalid("marque de défaite absente", (state) => delete state.factions[0].defeated);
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
        { x: 1, y: 0, type: "town", faction: "blue", integrity: 100, capture: 0 },
        { x: 0, y: 1, type: "town", faction: null, integrity: 100, capture: 0 },
      ],
      zoned.zones
    );
    run("valide", true, validateGameState(zoned, content).success);
    run("une zone par sa case", zoned.zones[1], zoneAt(zoned, 0, 1));
    run("aucune zone : null", null, zoneAt(zoned, 2, 0));
    run("le sol d'une zone : la zone", content.zones.town, groundAt(zoned, content, 1, 0));
    run("le sol sans zone : le terrain", content.terrains.water, groundAt(zoned, content, 2, 0));
    run("seuil de capture : 100 plus l'intégrité", 160, captureThreshold({ integrity: 60 }));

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
    invalid("jauge de capture au seuil : la zone aurait été capturée", (state) => {
      state.units[0].x = 1;
      state.zones[0].capture = 200;
    });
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
    // Un état de la version 4 : sans zones.
    const v4 = structuredClone(fresh);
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
    run.same("4 -> 5 : sans zones", fresh, to5);
    run("4 -> 5 : valide", true, validateGameState(to5, content).success);
    run("4 -> 5 : l'état d'origine n'est pas modifié", false, Object.hasOwn(v4, "zones"));
    run("4 -> 5 : une donnée incomprise est rendue telle quelle", "x", migrations[4]("x"));
    run.same("2 -> 3 -> 4 -> 5 : de bout en bout", fresh, migrations[4](migrations[3](migrations[2](v2))));
  });

  run.section("cartes du jeu", () => {
    // L'import de data/maps/index.js a déjà validé chaque carte : une carte
    // fausse aurait fait échouer ce domaine entier au chargement.
    run("chargées : au moins une carte", true, Object.keys(MAPS).length > 0);
  });
}
