// Vérifications du core — domaine « turn ». Les gestes du tour
// (core/turn.js) : déplacer, passer son tour, attaquer, finir le tour, avec
// chacun de leurs refus ; la défaite et la victoire ; les actions proposées à une unité ; l'état reste valide après chaque geste, et une même suite de gestes
// donne toujours le même état. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js turn`).

import { RULES } from "../../config/rules.js";
import { moveUnit, passUnit, attackUnit, endTurn, availableActions, unitsAbleToAct, unitsWithSomethingToDo, writeNotes } from "../turn.js";
import { createGame, validateGameState, unitById, winningTeam } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1 }, cover: 0 }, water: { moveCosts: {}, cover: 0 } },
  zones: {},
  weapons: {
    cannon: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 60 } },
    rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 30 } },
  },
  units: {
    soldier: { class: "troop", locomotion: "foot", movement: 2 },
    // Une arme principale qui coûte sa seule munition, une secondaire
    // gratuite et plus faible.
    fighter: {
      class: "troop",
      locomotion: "foot",
      movement: 2,
      ammo: 1,
      weapons: { primary: "cannon", secondary: "rifle" },
    },
  },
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

// Un duel sur deux lignes de 5 champs : un combattant rouge en (0, 0)
// (id 1) face à un combattant vert en (1, 0) (id 2) ; avec `blue`, un
// soldat bleu loin d'eux en (4, 1) (id 3), une troisième équipe. `green`
// retouche le combattant vert (intégrité...), `red` le rouge.
function duel({ blue = true, red = {}, green = {} } = {}) {
  const state = createGame(
    {
      terrain: [Array(5).fill("field"), Array(5).fill("field")],
      factions: [{ id: "red" }, { id: "green" }, ...(blue ? [{ id: "blue" }] : [])],
      units: [
        { type: "fighter", faction: "red", x: 0, y: 0 },
        { type: "fighter", faction: "green", x: 1, y: 0 },
        ...(blue ? [{ type: "soldier", faction: "blue", x: 4, y: 1 }] : []),
      ],
    },
    content
  );
  Object.assign(state.units[0], red);
  Object.assign(state.units[1], green);
  return state;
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
    run.same("l'unité est à destination, déplacée", { id: 2, type: "soldier", faction: "red", number: 2, x: 2, y: 0, status: "moved", passed: false, captured: false, integrity: 100, ammo: 0, materials: 0, level: 0, experience: 0, hidden: false, spent: 1, halted: false, cargo: [] }, unitById(result.state, 2));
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

  run.section("écrire son carnet", () => {
    const state = fresh();
    const written = writeNotes(state, { seen: [3] });
    run.same("la faction qui joue écrit le sien", { status: "ok", notes: { red: { seen: [3] } } }, { status: written.status, notes: written.state.notes });
    run.same("il remplace l'ancien", { other: 1 }, writeNotes(written.state, { other: 1 }).state.notes.red);
    run("rien d'autre ne change", true, JSON.stringify({ ...written.state, notes: {} }) === JSON.stringify(state));
    run("l'état reste valide", true, validateGameState(written.state, content).success);
    const refusedWith = (notes) => (({ state: after, status }) => (after === state ? status : "changé"))(writeNotes(state, notes));
    run("refusé : pas un objet", "invalid_notes", refusedWith([1]));
    run("refusé : pas du JSON", "invalid_notes", refusedWith({ when: NaN }));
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

  run.section("attaquer", () => {
    const start = duel();
    const result = attackUnit(start, content, 1, 2);
    run("accepté", "ok", result.status);
    // 60 de la principale ; la riposte, de la principale aussi, à 40
    // d'intégrité : 60 × 0,40 = 24.
    run.same("l'attaque : la principale, 60 dégâts", { slot: "primary", damage: 60, before: 100, after: 40 }, result.attack);
    run.same("la riposte : 24 dégâts", { slot: "primary", damage: 24, before: 100, after: 76 }, result.riposte);
    run.same(
      "l'attaquant : tour fini, abîmé, sa munition tirée",
      { status: "done", passed: false, integrity: 76, ammo: 0 },
      (({ status, passed, integrity, ammo }) => ({ status, passed, integrity, ammo }))(unitById(result.state, 1))
    );
    run.same("la cible : abîmée, sa munition tirée en riposte", { status: "ready", integrity: 40, ammo: 0 }, (({ status, integrity, ammo }) => ({ status, integrity, ammo }))(unitById(result.state, 2)));
    run.same("personne n'a perdu, la partie continue", { defeated: [], winner: null, turnEnded: null }, { defeated: result.defeated, winner: result.winner, turnEnded: result.turnEnded });
    run("l'état reste valide", true, validateGameState(result.state, content).success);
    run("l'état d'origine n'est pas modifié", 100, unitById(start, 2).integrity);
    run("les autres unités ne sont pas recopiées", unitById(start, 3), unitById(result.state, 3));
    const passedFirst = attackUnit(passUnit(start, 1).state, content, 1, 2);
    run("après avoir passé son tour : accepté, la marque s'efface", false, unitById(passedFirst.state, 1).passed);
    const moved = moveUnit(duel({ green: { x: 2, y: 1 } }), content, 1, 1, 1);
    run("après un déplacement : accepté", "ok", attackUnit(moved.state, content, 1, 2).status);
    const dry = attackUnit(duel({ red: { ammo: 0 } }), content, 1, 2);
    run.same("sans munitions : l'arme gratuite, plus faible", { slot: "secondary", damage: 30, before: 100, after: 70 }, dry.attack);
    run("sans munitions : rien n'est prélevé", 0, unitById(dry.state, 1).ammo);
  });

  run.section("attaquer : refus", () => {
    const start = duel();
    const refused = (label, expected, result) => {
      run(`refusé : ${label}`, expected, result.status);
      run(`refusé : ${label}, même état`, start, result.state);
    };
    refused("attaquant inconnu", "unknown_unit", attackUnit(start, content, 99, 2));
    refused("attaquant d'une autre faction", "not_your_turn", attackUnit(start, content, 2, 1));
    refused("cible inconnue", "cannot_attack", attackUnit(start, content, 1, 99));
    refused("cible hors de portée", "cannot_attack", attackUnit(start, content, 1, 3));
    refused("cible de sa faction", "cannot_attack", attackUnit(start, content, 1, 1));
    const done = attackUnit(start, content, 1, 2).state;
    run("refusé : tour fini", "already_done", attackUnit(done, content, 1, 2).status);
    run("refusé : un soldat sans arme", "cannot_attack", attackUnit(endTurn(endTurn(start, content).state, content).state, content, 3, 2).status);
  });

  run.section("défaite et victoire", () => {
    // Le vert, à 50, tombe sous les 60 de l'attaque : il est retiré, sans
    // riposte, et sa faction, sans plus aucune unité, a perdu.
    const lethal = attackUnit(duel({ green: { integrity: 50 } }), content, 1, 2);
    run.same("neutralisée : 0, pas de riposte", { after: 0, riposte: null }, { after: lethal.attack.after, riposte: lethal.riposte });
    run("neutralisée : retirée de la partie", null, unitById(lethal.state, 2));
    run.same("sa faction a perdu", ["green"], lethal.defeated);
    run("marquée dans l'état", true, lethal.state.factions[1].defeated);
    run("deux équipes restent : pas de vainqueur", null, lethal.winner);
    run("l'état reste valide", true, validateGameState(lethal.state, content).success);
    const toBlue = endTurn(lethal.state, content);
    run("fin du tour : la faction qui a perdu est sautée", "blue", toBlue.state.currentFaction);
    const toRed = endTurn(toBlue.state, content);
    run.same("puis retour au rouge, tour 2", { faction: "red", newRound: true, turn: 2 }, { faction: toRed.state.currentFaction, newRound: toRed.newRound, turn: toRed.state.turn });

    // Le dernier adversaire tombe : la partie est gagnée.
    const won = attackUnit(duel({ blue: false, green: { integrity: 50 } }), content, 1, 2);
    run("victoire : l'équipe du rouge", "red", won.winner);
    run("victoire : l'état la dit aussi", "red", winningTeam(won.state));
    run("victoire : l'état reste valide", true, validateGameState(won.state, content).success);
    run("partie gagnée : plus de déplacement", "game_over", moveUnit(won.state, content, 1, 0, 1).status);
    run("partie gagnée : plus de tour passé", "game_over", passUnit(won.state, 1).status);
    run("partie gagnée : plus d'attaque", "game_over", attackUnit(won.state, content, 1, 2).status);
    run("partie gagnée : plus de fin de tour", "game_over", endTurn(won.state, content).status);
    run("partie gagnée : même état", won.state, endTurn(won.state, content).state);
    run.same("partie gagnée : plus aucune action", [], availableActions(won.state, content, 1));
    run("partie en cours : pas de vainqueur", null, winningTeam(duel()));

    // L'attaquant, à 10, tombe à la riposte (56 dégâts) : sa faction, qui
    // jouait, a perdu, et son tour passe à la suivante.
    const fallen = attackUnit(duel({ red: { integrity: 10 } }), content, 1, 2);
    run.same("l'attaquant tombe à la riposte", { riposteAfter: 0, attacker: null }, { riposteAfter: fallen.riposte.after, attacker: unitById(fallen.state, 1) });
    run.same("sa faction a perdu", ["red"], fallen.defeated);
    run.same("son tour s'est fini de lui-même", { newRound: false }, fallen.turnEnded);
    run("la suivante joue", "green", fallen.state.currentFaction);
    run("deux équipes restent : pas de vainqueur", null, fallen.winner);
    run("l'état reste valide", true, validateGameState(fallen.state, content).success);
    const fallenAlone = attackUnit(duel({ blue: false, red: { integrity: 10 } }), content, 1, 2);
    run("seul contre seul : l'équipe de la cible gagne", "green", fallenAlone.winner);
    run("seul contre seul : la faction courante n'est jamais une faction vaincue", "green", fallenAlone.state.currentFaction);
    run("seul contre seul : l'état reste valide", true, validateGameState(fallenAlone.state, content).success);
  });

  run.section("finir le tour", () => {
    const played = passUnit(finished(moveUnit(fresh(), content, 2, 2, 0).state, 1), 2).state;
    const second = endTurn(played, content);
    run("accepté", "ok", second.status);
    run("la faction suivante joue", "green", second.state.currentFaction);
    run("pas de nouveau tour global", false, second.newRound);
    run("le tour global ne change pas", 1, second.state.turn);
    run("les unités de la faction finie gardent leur statut", "done", unitById(second.state, 1).status);
    run("et leur marque de tour passé", true, unitById(second.state, 2).passed);
    const third = endTurn(second.state, content);
    run("puis la troisième", "blue", third.state.currentFaction);
    const back = endTurn(third.state, content);
    run("après la dernière : retour à la première", "red", back.state.currentFaction);
    run("après la dernière : nouveau tour global", true, back.newRound);
    run("après la dernière : tour 2", 2, back.state.turn);
    run.same(
      "ses unités redeviennent prêtes, sans marque",
      [{ status: "ready", passed: false }, { status: "ready", passed: false }],
      back.state.units.filter((unit) => unit.faction === "red").map((unit) => ({ status: unit.status, passed: unit.passed }))
    );
    run("l'état reste valide", true, validateGameState(back.state, content).success);
    // Le revenu : 100 de base (aucune zone ici) au début de chaque tour de la
    // faction ; le rouge a touché le sien à la création.
    run.same(
      "chaque faction touche son revenu au début de son tour",
      { red: 200, green: 100, blue: 100 },
      Object.fromEntries(back.state.factions.map((faction) => [faction.id, faction.funds]))
    );
    const capped = { ...RULES, baseIncome: 100, maxFunds: 150 };
    const roundCapped = endTurn(endTurn(endTurn(fresh(), content, capped).state, content, capped).state, content, capped);
    run("le plafond retient le surplus", 150, roundCapped.state.factions[0].funds);
    const origin = fresh();
    const untouched = endTurn(endTurn(endTurn(origin, content).state, content).state, content);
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
    const armed = duel();
    run.same("un ennemi à portée : attaquer, entre se déplacer et passer", ["move", "attack", "pass"], availableActions(armed, content, 1));
    run.same("sans ennemi à portée : pas d'attaque", ["move", "pass"], availableActions(duel({ green: { x: 3, y: 0 } }), content, 1));
    const closed = moveUnit(duel({ green: { x: 2, y: 0 } }), content, 1, 1, 0).state;
    run.same("déplacée au contact : attaquer, passer", ["attack", "pass"], availableActions(closed, content, 1));
    run("proposée puis jouée : attaquer", "ok", attackUnit(closed, content, 1, 2).status);
    run.same("une unité sans arme : jamais d'attaque", ["move", "pass"], availableActions(endTurn(endTurn(armed, content).state, content).state, content, 3));
    // Une action proposée est toujours acceptée par sa transaction.
    run("proposée puis jouée : passer son tour", "ok", passUnit(moved, 2).status);
    run.same("à jouer : les unités de la faction qui joue, ni finies ni passées", [1, 2], unitsAbleToAct(start).map((unit) => unit.id));
    run.same("à jouer : une unité qui a passé son tour n'en est plus", [1], unitsAbleToAct(passUnit(moved, 2).state).map((unit) => unit.id));
    run.same("à jouer : une unité finie n'en est plus", [1], unitsAbleToAct(finished(start, 2)).map((unit) => unit.id));
    run.same("à jouer : une unité déplacée en est encore", [1, 2], unitsAbleToAct(moved).map((unit) => unit.id));
    // Quelque chose à faire : une action autre que passer son tour.
    const toDo = (state) => unitsWithSomethingToDo(state, content).map((unit) => unit.id);
    run.same("à faire : les deux unités prêtes", [1, 2], toDo(start));
    run.same("à faire : déplacée sans rien autour, plus rien", [1], toDo(moved));
    run.same("à faire : prête mais sans case où aller, rien", [], toDo(blocked()).filter((id) => id === 1));
    run.same("à faire : déplacée au contact d'un ennemi, encore", [1], toDo(closed).filter((id) => id === 1));
    const struck = attackUnit(closed, content, 1, 2).state;
    run.same("à faire : l'attaque jouée, plus rien", [], toDo(struck).filter((id) => id === 1));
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
      state = step(endTurn(state, content));
      state = step(passUnit(state, 3));
      state = step(endTurn(state, content));
      state = step(endTurn(state, content));
      state = step(moveUnit(state, content, 2, 1, 0));
      return state;
    };
    const first = play();
    run.same("chaque geste de la suite est accepté", Array(7).fill("ok"), statuses);
    // Avec des combats : attaque, riposte, puis contre-attaque du vert.
    const fight = () => {
      let state = duel();
      state = step(attackUnit(state, content, 1, 2));
      state = step(endTurn(state, content));
      state = step(attackUnit(state, content, 2, 1));
      state = step(endTurn(state, content));
      return state;
    };
    statuses.length = 0;
    const fought = fight();
    run.same("chaque combat de la suite est accepté", Array(4).fill("ok"), statuses);
    run("mêmes combats, même sauvegarde", JSON.stringify(fought), JSON.stringify(fight()));
    run("même suite de gestes, même sauvegarde", JSON.stringify(first), JSON.stringify(play()));
    run.same("état final : tour 2, l'unité revenue en arrière", { turn: 2, x: 1, status: "moved" }, { turn: first.turn, x: unitById(first, 2).x, status: unitById(first, 2).status });
  });
}
