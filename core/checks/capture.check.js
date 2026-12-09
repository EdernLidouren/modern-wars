// Vérifications du core — domaine « capture ». La prévision d'une capture
// (core/capture.js), la transaction (core/turn.js/captureZone), la jauge qui
// se vide (unité partie, neutralisée, ou qui n'a pas capturé de son tour), la
// prise d'un quartier général et la défaite d'une faction : unités retirées,
// zones neutres, quartier général changé en son type de repli ; la défaite
// par épuisement, après chaque geste et au début d'un tour
// (doc/rules.md/"Capture", "Victoire et défaite"). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js capture`).

import { captureForecast } from "../capture.js";
import { captureZone, moveUnit, passUnit, attackUnit, endTurn, availableActions } from "../turn.js";
import { createGame, validateGameState, unitById, zoneAt } from "../game.js";
import { validateContent } from "../content.js";

// Un contenu à part : un fantassin qui capture, un tank qui ne capture pas
// et neutralise un fantassin d'un coup (sans couverture nulle part) ; un
// camp, la seule zone qui recrute.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 10 },
    keep: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, production: 20, headquarters: true, fallback: "town" },
    camp: { class: "structure", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"] },
  },
  weapons: {
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 10 } },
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

// Une partie sur deux lignes de six champs. `units` : [type, faction, x, y,
// changes?], ids dans cet ordre ; `zones` : [type, x, y, faction?, changes?].
// `changes` retouche l'unité ou la zone après la création (intégrité,
// jauge...). `factions` : les ids, chacune son équipe, sauf mention.
function scene({ units, zones = [], factions = [{ id: "red" }, { id: "green" }] }) {
  const state = createGame(
    {
      terrain: [Array(6).fill("field"), Array(6).fill("field")],
      factions,
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: zones.map(([type, x, y, faction]) => (faction ? { type, x, y, faction } : { type, x, y })),
    },
    content
  );
  units.forEach(([, , , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  for (const [, x, y, , changes] of zones) Object.assign(zoneAt(state, x, y), changes ?? {});
  return state;
}

// La jauge de la zone en (x, y).
const gauge = (state, x, y) => zoneAt(state, x, y).capture;
// L'état est-il valide ? La validation rend la faute, plus parlante qu'un
// simple faux dans le rapport d'échec.
const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkCapture(run) {
  run.section("prévision", () => {
    const state = scene({
      units: [
        ["grunt", "red", 0, 0],
        ["grunt", "red", 1, 0, { integrity: 60 }],
        ["tank", "red", 2, 0],
        ["grunt", "red", 3, 0],
        ["grunt", "red", 4, 0],
        ["grunt", "green", 5, 1],
      ],
      zones: [
        ["town", 0, 0],
        ["town", 1, 0, "green", { integrity: 50 }],
        ["town", 2, 0],
        ["town", 3, 0, "red"],
        ["keep", 4, 0, "green", { capture: 150 }],
        ["keep", 5, 1, "green"],
      ],
    });
    // La jauge de (4, 0) suppose l'unité 5 dessus : c'est le cas.
    run("l'état de départ est valide", "valide", validity(state));
    run.same(
      "zone neutre intacte : l'intégrité de l'unité, sur 200",
      { progress: 100, threshold: 200, complete: false },
      (({ progress, threshold, complete }) => ({ progress, threshold, complete }))(captureForecast(state, content, 1))
    );
    run.same(
      "unité abîmée sur une zone abîmée : 60 sur 150",
      { progress: 60, threshold: 150, complete: false },
      (({ progress, threshold, complete }) => ({ progress, threshold, complete }))(captureForecast(state, content, 2))
    );
    run("la zone rendue est celle d'avant", zoneAt(state, 0, 0), captureForecast(state, content, 1).zone);
    run("une unité qui ne capture pas : rien", null, captureForecast(state, content, 3));
    run("sa propre zone : rien", null, captureForecast(state, content, 4));
    run.same(
      "au seuil : prise, la jauge bornée au seuil",
      { progress: 200, complete: true },
      (({ progress, complete }) => ({ progress, complete }))(captureForecast(state, content, 5))
    );
    run("sa propre zone, unité ennemie : rien", null, captureForecast(state, content, 6));
    run("unité inconnue : rien", null, captureForecast(state, content, 99));
    const ally = scene({
      units: [["grunt", "red", 0, 0], ["grunt", "green", 5, 1]],
      zones: [["town", 0, 0, "blue"]],
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
    });
    run("une zone alliée : rien", null, captureForecast(ally, content, 1));
    const bare = scene({ units: [["grunt", "red", 1, 1], ["grunt", "green", 5, 1]] });
    run("une case sans zone : rien", null, captureForecast(bare, content, 1));
  });

  run.section("capturer", () => {
    const start = () =>
      scene({
        units: [["grunt", "red", 0, 0], ["grunt", "green", 5, 1], ["grunt", "red", 1, 1]],
        zones: [["town", 0, 0, "green"], ["town", 2, 1]],
      });
    const first = captureZone(start(), content, 1);
    run("accepté", "ok", first.status);
    run.same(
      "le compte rendu : la zone d'avant, la jauge, le seuil, pas de prise",
      { zone: zoneAt(start(), 0, 0), progress: 100, threshold: 200, complete: false, defeated: [], winner: null },
      (({ zone, progress, threshold, complete, defeated, winner }) => ({ zone, progress, threshold, complete, defeated, winner }))(first)
    );
    run("la jauge est montée", 100, gauge(first.state, 0, 0));
    run.same(
      "l'unité a fini son tour, marquée",
      { status: "done", passed: false, captured: true },
      (({ status, passed, captured }) => ({ status, passed, captured }))(unitById(first.state, 1))
    );
    run("l'état reste valide", "valide", validity(first.state));
    run("refusé : déjà fini son tour", "already_done", captureZone(first.state, content, 1).status);
    run("refusé : pas une unité de la faction qui joue", "not_your_turn", captureZone(start(), content, 2).status);
    run("refusé : unité inconnue", "unknown_unit", captureZone(start(), content, 99).status);
    const refused = captureZone(start(), content, 3);
    run("refusé : rien à capturer de sa case", "cannot_capture", refused.status);

    // Le tour suivant de la même unité achève la capture.
    const back = endTurn(endTurn(first.state, content).state, content).state;
    run("la jauge a survécu aux fins de tour", 100, gauge(back, 0, 0));
    run("la marque de capture s'est effacée", false, unitById(back, 1).captured);
    const second = captureZone(back, content, 1);
    run("deuxième capture : prise", true, second.complete);
    run.same(
      "la zone passe à la faction de l'unité, jauge vidée, intégrité gardée",
      { x: 0, y: 0, type: "town", faction: "red", integrity: 100, capture: 0, known: { red: "red", green: "red" } },
      zoneAt(second.state, 0, 0)
    );
    run("l'état reste valide", "valide", validity(second.state));

    // Capturer après s'être déplacé.
    const moved = moveUnit(start(), content, 3, 2, 1).state;
    run.same("après un déplacement : capturer est proposé", ["capture", "pass"], availableActions(moved, content, 3));
    run("après un déplacement : accepté", "ok", captureZone(moved, content, 3).status);
    run.same("sur une zone : déplacer, capturer, puis passer", ["move", "capture", "pass"], availableActions(start(), content, 1));
  });

  run.section("la jauge se vide", () => {
    // Une capture en cours en (0, 0) par l'unité 1 ; un tank vert à côté.
    const start = () =>
      scene({
        units: [["grunt", "red", 0, 0], ["tank", "green", 1, 0], ["grunt", "green", 5, 1]],
        zones: [["town", 0, 0, "green", { capture: 100 }]],
      });
    run("l'état de départ est valide", "valide", validity(start()));
    const left = moveUnit(start(), content, 1, 0, 1);
    run("l'unité quitte la case : tout de suite", 0, gauge(left.state, 0, 0));
    run("et l'état reste valide", "valide", validity(left.state));
    const idle = endTurn(start(), content).state;
    run("fin de son tour sans avoir capturé", 0, gauge(idle, 0, 0));
    run("fin de son tour en ayant passé le sien", 0, gauge(endTurn(passUnit(start(), 1).state, content).state, 0, 0));
    // L'unité rouge n'a pas capturé, mais c'est le tour du vert qui finit.
    const greenTurn = start();
    greenTurn.currentFaction = "green";
    run("la fin du tour d'une autre faction n'y touche pas", 100, gauge(endTurn(greenTurn, content).state, 0, 0));
    const shot = attackUnit(greenTurn, content, 2, 1);
    run("l'unité est neutralisée : tout de suite", 0, gauge(shot.state, 0, 0));
    run("et l'état reste valide", "valide", validity(shot.state));
  });

  run.section("quartier général et défaite", () => {
    // Trois factions ennemies. Le rouge est à un pas de prendre le quartier
    // général vert ; le vert capture une ville bleue et possède une autre
    // ville ; le bleu a son propre quartier général.
    const start = () =>
      scene({
        units: [["grunt", "red", 0, 0], ["grunt", "green", 3, 0], ["grunt", "green", 5, 1], ["grunt", "blue", 5, 0]],
        zones: [
          ["keep", 0, 0, "green", { capture: 100 }],
          ["town", 3, 0, "blue", { capture: 100 }],
          ["town", 4, 0, "green", { integrity: 40 }],
          ["keep", 1, 1, "blue"],
        ],
        factions: [{ id: "red" }, { id: "green" }, { id: "blue" }],
      });
    run("l'état de départ est valide", "valide", validity(start()));
    const taken = captureZone(start(), content, 1);
    run.same("la faction du quartier général perd", ["green"], taken.defeated);
    run("le bleu reste : pas de vainqueur", null, taken.winner);
    run.same(
      "le quartier général devient une ville du preneur",
      { x: 0, y: 0, type: "town", faction: "red", integrity: 100, capture: 0, known: { red: "red", green: "red", blue: "red" } },
      zoneAt(taken.state, 0, 0)
    );
    run("le compte rendu nomme le quartier général d'avant", "keep", taken.zone.type);
    run.same("ses unités sont retirées", [1, 4], taken.state.units.map((unit) => unit.id));
    run.same(
      "ses zones deviennent neutres, intégrité gardée",
      { faction: null, integrity: 40 },
      (({ faction, integrity }) => ({ faction, integrity }))(zoneAt(taken.state, 4, 0))
    );
    run("les jauges qu'elle remplissait se vident", 0, gauge(taken.state, 3, 0));
    run("elle est marquée vaincue", true, taken.state.factions[1].defeated);
    run("le tour du rouge continue", "red", taken.state.currentFaction);
    run("l'état reste valide", "valide", validity(taken.state));
    // Le vert vaincu est sauté : le bleu joue après le rouge.
    run("la faction vaincue est sautée", "blue", endTurn(taken.state, content).state.currentFaction);

    const duel = scene({
      units: [["grunt", "red", 0, 0], ["grunt", "green", 5, 1]],
      zones: [["keep", 0, 0, "green", { capture: 100 }]],
    });
    run("dernier adversaire : victoire", "red", captureZone(duel, content, 1).winner);
    run("une fois gagnée, plus de capture", "game_over", captureZone(captureZone(duel, content, 1).state, content, 1).status);
  });

  run.section("défaite par élimination", () => {
    // Le tank rouge neutralise la dernière unité verte : ses zones, quartier
    // général compris, deviennent neutres.
    const start = scene({
      units: [["tank", "red", 0, 0], ["grunt", "green", 1, 0]],
      zones: [["keep", 3, 0, "red"], ["keep", 5, 1, "green"], ["town", 4, 1, "green", { integrity: 70 }]],
    });
    const result = attackUnit(start, content, 1, 2);
    run.same("le vert est éliminé", ["green"], result.defeated);
    run.same(
      "son quartier général devient une ville neutre",
      { type: "town", faction: null, integrity: 100 },
      (({ type, faction, integrity }) => ({ type, faction, integrity }))(zoneAt(result.state, 5, 1))
    );
    run("ses autres zones deviennent neutres", null, zoneAt(result.state, 4, 1).faction);
    run("le quartier général du vainqueur ne change pas", "keep", zoneAt(result.state, 3, 0).type);
    run("l'état reste valide", "valide", validity(result.state));
  });

  run.section("défaite par épuisement", () => {
    // Le tank rouge neutralise le dernier fantassin vert, en (1, 0) ; le vert
    // a un camp en (5, 1), où se tient `occupant` s'il y en a un.
    const lastStand = (occupant, factions) =>
      scene({
        units: [["tank", "red", 0, 0], ["grunt", "green", 1, 0], ...(occupant ? [occupant] : [])],
        zones: [["camp", 5, 1, "green"]],
        factions,
      });
    const free = attackUnit(lastStand(), content, 1, 2);
    run.same("sans unité, mais un camp libre : toujours en jeu", [], free.defeated);
    run("pas de vainqueur", null, free.winner);
    run("l'état reste valide", "valide", validity(free.state));
    const held = attackUnit(lastStand(["grunt", "red", 5, 1]), content, 1, 2);
    run.same("son camp occupé par un ennemi : éliminée", ["green"], held.defeated);
    run("le rouge gagne", "red", held.winner);
    const allies = [{ id: "red" }, { id: "green", team: "east" }, { id: "blue", team: "east" }];
    const guarded = attackUnit(lastStand(["grunt", "blue", 5, 1], allies), content, 1, 2);
    run.same("son camp occupé par un allié : toujours en jeu", [], guarded.defeated);

    // Le vert n'a plus d'unité, seulement son camp en (2, 0).
    const empty = () =>
      scene({ units: [["grunt", "red", 0, 0], ["grunt", "red", 5, 1]], zones: [["camp", 2, 0, "green"]] });
    run("une faction sans unité avec un camp : l'état est valide", "valide", validity(empty()));
    const stepped = moveUnit(empty(), content, 1, 2, 0);
    run.same("un ennemi se pose sur son dernier camp : éliminée", ["green"], stepped.defeated);
    run("le déplacement dit le vainqueur", "red", stepped.winner);
    run("son camp devient neutre", null, zoneAt(stepped.state, 2, 0).faction);
    const besieged = empty();
    Object.assign(besieged.units[0], { x: 2, y: 0 });
    besieged.currentFaction = "green";
    run("le camp assiégé, au tour du vert : l'état est valide", "valide", validity(besieged));
    // Au tour suivant, celui du rouge, le vert est déjà sauté : il a perdu au
    // passage, au début du tour.
    const turn = endTurn(besieged, content);
    run.same("au début du tour : la vérification élimine le vert", ["green"], turn.defeated);
    run("et la fin de tour dit le vainqueur", "red", turn.winner);
    const taken = empty();
    Object.assign(taken.units[0], { x: 2, y: 0 });
    zoneAt(taken, 2, 0).capture = 100;
    const capture = captureZone(taken, content, 1);
    run.same("son dernier camp capturé : éliminée", ["green"], capture.defeated);

    // Trois factions : le vert, épuisé au début du tour, est sauté.
    const three = scene({
      units: [["grunt", "red", 2, 0], ["grunt", "blue", 5, 1]],
      zones: [["camp", 2, 0, "green"]],
      factions: [{ id: "red" }, { id: "green" }, { id: "blue" }],
    });
    three.currentFaction = "blue";
    const skipped = endTurn(three, content);
    run.same("trois factions : le vert éliminé au passage", ["green"], skipped.defeated);
    run("le rouge reprend la main, le vert sauté", "red", skipped.state.currentFaction);
    run("pas encore de vainqueur", null, skipped.winner);
    run("l'état reste valide", "valide", validity(skipped.state));

    // L'attaquant rouge, sa dernière unité, tombe à la riposte ; son camp
    // libre le garde en jeu, et son tour continue.
    const riposte = scene({
      units: [["grunt", "red", 0, 0, { integrity: 5 }], ["grunt", "green", 1, 0], ["grunt", "green", 5, 1]],
      zones: [["camp", 3, 1, "red"]],
    });
    const fallen = attackUnit(riposte, content, 1, 2);
    run("l'attaquant est tombé", null, unitById(fallen.state, 1));
    run.same("sa faction garde un camp : toujours en jeu", [], fallen.defeated);
    run("son tour continue", null, fallen.turnEnded);
  });

  run.section("validation", () => {
    const fine = () => scene({ units: [["grunt", "red", 0, 0], ["grunt", "green", 5, 1]], zones: [["town", 0, 0, "green"]] });
    const invalid = (label, edit) => {
      const state = fine();
      edit(state);
      run(`refusé : ${label}`, false, validateGameState(state, content).success);
    };
    invalid("marque de capture absente", (state) => delete state.units[0].captured);
    invalid("marque de capture non booléenne", (state) => (state.units[0].captured = 1));
    invalid("marque de capture sur une unité qui n'a pas fini son tour", (state) => (state.units[0].captured = true));
    invalid("marque de capture hors du tour de sa faction", (state) => Object.assign(state.units[1], { status: "done", captured: true }));
    const marked = fine();
    Object.assign(marked.units[0], { status: "done", captured: true });
    run("accepté : marque sur une unité au tour fini de la faction qui joue", "valide", validity(marked));
    invalid("quartier général neutre", (state) => (state.zones[0] = { ...state.zones[0], type: "keep", faction: null }));
    let thrown = null;
    try {
      scene({ units: [["grunt", "red", 0, 0], ["grunt", "green", 5, 1]], zones: [["keep", 2, 0]] });
    } catch (error) {
      thrown = error.message;
    }
    run("une carte avec un quartier général neutre est refusée", true, typeof thrown === "string" && thrown.startsWith("Carte :"));
  });
}
