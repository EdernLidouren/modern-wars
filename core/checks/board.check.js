// Vérifications du core — domaine « board ». Le plateau de démonstration
// (core/board.js) : état neuf, transactions et leurs refus, validation d'un
// état relu. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js board`).

import { createBoardState, moveCursor, toggleMark, isMarked, validateBoardState } from "../board.js";

export default function checkBoard(run) {
  const fresh = createBoardState({ width: 3, height: 2 });
  run.same("plateau neuf : curseur en haut à gauche, rien de marqué", { width: 3, height: 2, cursor: { x: 0, y: 0 }, marked: [] }, fresh);

  run.section("déplacement", () => {
    const right = moveCursor(fresh, 1, 0);
    run("déplacement : accepté dans le plateau", true, right.moved);
    run.same("déplacement : le curseur suit", { x: 1, y: 0 }, right.state.cursor);
    run.same("déplacement : l'état d'origine n'est pas modifié", { x: 0, y: 0 }, fresh.cursor);
    const left = moveCursor(fresh, -1, 0);
    run("bord : refusé", false, left.moved);
    run("bord : le refus rend le MÊME état", fresh, left.state);
    run("bord haut : refusé", false, moveCursor(fresh, 0, -1).moved);
    run("bas : accepté", true, moveCursor(fresh, 0, 1).moved);
  });

  run.section("marquage", () => {
    const first = toggleMark(moveCursor(fresh, 2, 0).state);
    run("marquer : la case l'est", true, first.marked);
    run("marquer : lu par isMarked", true, isMarked(first.state, 2, 0));
    const second = toggleMark(moveCursor(first.state, -2, 1).state);
    run.same("marquer : index triés", [2, 3], second.state.marked);
    const undone = toggleMark(second.state);
    run("démarquer : la case ne l'est plus", false, undone.marked);
    run.same("démarquer : retirée de la liste", [2], undone.state.marked);
  });

  run.section("validation", () => {
    run.same("valide : un état neuf", fresh, validateBoardState(fresh).data);
    const marked = toggleMark(fresh).state;
    run("valide : un état sérialisé puis relu", true, validateBoardState(JSON.parse(JSON.stringify(marked))).success);
    const invalid = (label, data) => run(`refusé : ${label}`, "invalid", validateBoardState(data).reason);
    invalid("rien", null);
    invalid("taille nulle", { ...fresh, width: 0 });
    invalid("curseur hors du plateau", { ...fresh, cursor: { x: 3, y: 0 } });
    invalid("case marquée hors du plateau", { ...fresh, marked: [6] });
    invalid("cases non triées", { ...fresh, marked: [2, 1] });
    invalid("case en double", { ...fresh, marked: [1, 1] });
  });
}
