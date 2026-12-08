// Vérifications du core — domaine « turn ». Les gestes du tour
// (core/turn.js) : déplacer, passer son tour, finir le tour, avec chacun de leurs
// refus ; les actions proposées à une unité ; l'état reste valide après chaque geste, et une même suite de gestes
// donne toujours le même état. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js turn`).

import { moveUnit, passUnit, endTurn, availableActions, unitsAbleToAct } from "../turn.js";
import { createGame, validateGameState, unitById } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface" } },
  terrains: { field: { moveCosts: { foot: 1 }, cover: 0 }, water: { moveCosts: {}, cover: 0 } },
  units: { soldier: { class: "troop", locomotion: "foot", movement: 2 } },
});

// Une ligne de 5 champs puis de l'eau : rouge en 0 et 1, vert en 4, bleu en
// 3. Trois factions dans l'ordre rouge, vert, bleu.
function fresh() {
  return createGame(
    {
      terrain: [["field", "field", "field", "field", "field", "water"]],
      factions: [{ id: "red" }, { id: "green" }, { id: "blue" }],
      units: [
        { type: "soldier", faction: "red", x: 0, y: 0 },
        { type: "soldier", faction: "red", x: 1, y: 0 },
        { type: "soldier", faction: "green", x: 4, y: 0 },
        { type: "soldier", faction: "blue", x: 3, y: 0 },
      ],
    },
    content
  );
}

// Une unité rouge coincée en 0 entre le bord et une unité verte en 1 (un
// ennemi de sa couche, qui bloque) : elle n'a aucune case où aller.
function blocked() {
  return createGame(
    {
      terrain: [["field", "field", "field"]],
      factions: [{ id: "red" }, { id: "green" }],
      units: [
        { type: "soldier", faction: "red", x: 0, y: 0 },
        { type: "soldier", faction: "green", x: 1, y: 0 },
      ],
    },
    content
  );
}

// Une copie de `state` où l'unité `unitId` a fini son tour. Aucun geste ne
// le fait encore (viendront l'attaque, la capture...) : la vérification le
// pose à la main.
function finished(state, unitId) {
  const copy = structuredClone(state);
  copy.units.find((unit) => unit.id === unitId).status = "done";
  return copy;
}

export default function checkTurn(run) {
  run.section("déplacer", () => {
    const start = fresh();
    const result = moveUnit(start, content, 2, 2, 0);
    run("accepté", "ok", result.status);
    run.same("l'unité est à destination, déplacée", { id: 2, type: "soldier", faction: "red", x: 2, y: 0, status: "moved", passed: false, integrity: 100, ammo: 0 }, unitById(result.state, 2));
    run.same("le chemin suivi", [{ x: 2, y: 0 }], result.path);
    run("raison de l'arrêt : arrivée", "arrived", result.stop);
    run.same("aucune unité révélée", [], result.revealed);
    run("les autres unités ne bougent pas", true, unitById(result.state, 1) === unitById(start, 1));
    run("l'état d'origine n'est pas modifié", 1, unitById(start, 2).x);
    run("l'état reste valide", true, validateGameState(result.state, content).success);
    const through = moveUnit(start, content, 1, 2, 0);
    run.same("une unité de sa faction se traverse", [{ x: 1, y: 0 }, { x: 2, y: 0 }], through.path);
  });

  run.section("déplacer : refus", () => {
    const start = fresh();
    const refused = (label, expected, result) => {
      run(`refusé : ${label}`, expected, result.status);
      run(`refusé : ${label}, même état`, start, result.state);
    };
    refused("unité inconnue", "unknown_unit", moveUnit(start, content, 99, 2, 0));
    refused("unité d'une autre faction", "not_your_turn", moveUnit(start, content, 3, 5, 0));
    refused("case de départ", "same_cell", moveUnit(start, content, 2, 1, 0));
    refused("case occupée", "unreachable", moveUnit(start, content, 2, 3, 0));
    refused("trop loin", "unreachable", moveUnit(start, content, 1, 3, 0));
    refused("terrain impraticable", "unreachable", moveUnit(start, content, 2, 5, 0));
    refused("hors du plateau", "unreachable", moveUnit(start, content, 2, -1, 0));
    const moved = moveUnit(start, content, 2, 2, 0).state;
    run("refusé : déjà déplacée", "cannot_move", moveUnit(moved, content, 2, 1, 0).status);
    run("refusé : tour fini", "cannot_move", moveUnit(finished(start, 2), content, 2, 2, 0).status);
  });

  run.section("passer son tour", () => {
    const start = fresh();
    const before = passUnit(start, 1);
    run("avant de bouger : accepté", "ok", before.status);
    run.same("avant de bouger : marquée, toujours prête", { status: "ready", passed: true }, { status: unitById(before.state, 1).status, passed: unitById(before.state, 1).passed });
    const afterMove = passUnit(moveUnit(start, content, 2, 2, 0).state, 2);
    run("après un déplacement : accepté", "ok", afterMove.status);
    run.same("après un déplacement : marquée, toujours déplacée", { status: "moved", passed: true }, { status: unitById(afterMove.state, 2).status, passed: unitById(afterMove.state, 2).passed });
    run("l'état reste valide", true, validateGameState(afterMove.state, content).success);
    // Changer d'avis : l'unité qui a passé son tour peut encore se déplacer,
    // et son déplacement efface la marque.
    const changed = moveUnit(before.state, content, 1, 0, 0);
    run("changer d'avis : elle se déplace encore", "ok", moveUnit(passUnit(start, 2).state, content, 2, 2, 0).status);
    run("changer d'avis : le déplacement efface la marque", false, unitById(moveUnit(passUnit(start, 2).state, content, 2, 2, 0).state, 2).passed);
    run("refusé : déjà passé", "already_passed", passUnit(before.state, 1).status);
    run("refusé : tour fini", "already_done", passUnit(finished(start, 1), 1).status);
    run("refusé : unité d'une autre faction", "not_your_turn", passUnit(start, 3).status);
    run("refusé : unité inconnue", "unknown_unit", passUnit(start, 99).status);
    run("refusé : même état", start, passUnit(start, 3).state);
    run("refusé : case de départ, même après avoir passé", "same_cell", changed.status);
  });

  run.section("finir le tour", () => {
    const played = passUnit(finished(moveUnit(fresh(), content, 2, 2, 0).state, 1), 2).state;
    const second = endTurn(played);
    run("accepté", "ok", second.status);
    run("la faction suivante joue", "green", second.state.currentFaction);
    run("pas de nouveau tour global", false, second.newRound);
    run("le tour global ne change pas", 1, second.state.turn);
    run("les unités de la faction finie gardent leur statut", "done", unitById(second.state, 1).status);
    run("et leur marque de tour passé", true, unitById(second.state, 2).passed);
    const third = endTurn(second.state);
    run("puis la troisième", "blue", third.state.currentFaction);
    const back = endTurn(third.state);
    run("après la dernière : retour à la première", "red", back.state.currentFaction);
    run("après la dernière : nouveau tour global", true, back.newRound);
    run("après la dernière : tour 2", 2, back.state.turn);
    run.same(
      "ses unités redeviennent prêtes, sans marque",
      [{ status: "ready", passed: false }, { status: "ready", passed: false }],
      back.state.units.filter((unit) => unit.faction === "red").map((unit) => ({ status: unit.status, passed: unit.passed }))
    );
    run("l'état reste valide", true, validateGameState(back.state, content).success);
    const origin = fresh();
    const untouched = endTurn(endTurn(endTurn(origin).state).state);
    run("une unité prête et sans marque n'est pas recopiée", unitById(origin, 1), unitById(untouched.state, 1));
  });

  run.section("actions proposées", () => {
    const start = fresh();
    run.same("prête : se déplacer, passer son tour", ["move", "pass"], availableActions(start, content, 2));
    run.same("prête mais sans case où aller : passer son tour seulement", ["pass"], availableActions(blocked(), content, 1));
    const moved = moveUnit(start, content, 2, 2, 0).state;
    run.same("déplacée : passer son tour seulement", ["pass"], availableActions(moved, content, 2));
    run.same("prête, tour passé : se déplacer encore", ["move"], availableActions(passUnit(start, 2).state, content, 2));
    run.same("déplacée, tour passé : rien", [], availableActions(passUnit(moved, 2).state, content, 2));
    run.same("tour fini : rien", [], availableActions(finished(start, 2), content, 2));
    run.same("unité d'une autre faction : rien", [], availableActions(start, content, 3));
    run.same("unité inconnue : rien", [], availableActions(start, content, 99));
    // Une action proposée est toujours acceptée par sa transaction.
    run("proposée puis jouée : passer son tour", "ok", passUnit(moved, 2).status);
    run.same("à jouer : les unités de la faction qui joue, ni finies ni passées", [1, 2], unitsAbleToAct(start).map((unit) => unit.id));
    run.same("à jouer : une unité qui a passé son tour n'en est plus", [1], unitsAbleToAct(passUnit(moved, 2).state).map((unit) => unit.id));
    run.same("à jouer : une unité finie n'en est plus", [1], unitsAbleToAct(finished(start, 2)).map((unit) => unit.id));
    run.same("à jouer : une unité déplacée en est encore", [1, 2], unitsAbleToAct(moved).map((unit) => unit.id));
  });

  run.section("déterminisme", () => {
    // Une même suite de gestes, jouée deux fois : le même état, et sa
    // sérialisation identique, octet pour octet.
    // Chaque geste doit être ACCEPTÉ : une suite de refus donnerait deux
    // fois le même état sans rien prouver.
    const statuses = [];
    const step = (result) => {
      statuses.push(result.status);
      return result.state;
    };
    const play = () => {
      let state = fresh();
      state = step(moveUnit(state, content, 2, 2, 0));
      state = step(passUnit(state, 2));
      state = step(endTurn(state));
      state = step(passUnit(state, 3));
      state = step(endTurn(state));
      state = step(endTurn(state));
      state = step(moveUnit(state, content, 2, 1, 0));
      return state;
    };
    const first = play();
    run.same("chaque geste de la suite est accepté", Array(7).fill("ok"), statuses);
    run("même suite de gestes, même sauvegarde", JSON.stringify(first), JSON.stringify(play()));
    run.same("état final : tour 2, l'unité revenue en arrière", { turn: 2, x: 1, status: "moved" }, { turn: first.turn, x: unitById(first, 2).x, status: unitById(first, 2).status });
  });
}
