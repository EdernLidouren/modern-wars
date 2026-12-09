// Vérifications du core — domaine « passages ». Les goulots de la carte
// (core/passages.js) : une case qui coupe seule une région d'accès, deux
// cases proches qui la coupent ensemble, les cases qui se touchent en un seul
// passage, les côtés qui comptent, et les locomotions regroupées. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js passages`).

import { passages, passagesAt } from "../passages.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: {
    foot: { layer: "surface", family: "land" },
    tread: { layer: "surface", family: "land" },
    rotor: { layer: "air", family: "air" },
  },
  terrains: {
    plain: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    sea: { moveCosts: { rotor: 1 }, cover: 0 },
  },
  zones: { town: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 } },
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Une carte d'après des lignes de lettres : . plaine, ~ mer. Deux unités en
// (0, 0) et (1, 0), pour que la partie soit valide ; `zones` : [type, x, y].
function board(rows, zones = []) {
  return createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => (letter === "~" ? "sea" : "plain"))),
      fog: false,
      factions: [{ id: "red" }, { id: "green" }],
      units: [{ type: "grunt", faction: "red", x: 0, y: 0 }, { type: "grunt", faction: "green", x: 1, y: 0 }],
      zones: zones.map(([type, x, y]) => ({ type, x, y })),
    },
    content
  );
}

// Les passages de `locomotion` en texte : « largeur:cases(x,y):côtés ».
function shape(found, locomotion) {
  return found.byLocomotion[locomotion].map(
    (passage) =>
      `${passage.width}:${passage.cells.map((cell) => `${cell % found.width},${Math.floor(cell / found.width)}`).join(" ")}:${passage.sides.map((side) => side.cells).join("/")}`
  );
}

export default function checkPassages(run) {
  run.section("une case de large", () => {
    // Deux terres de 9 cases, reliées par une seule case. Ses deux entrées,
    // de part et d'autre, coupent aussi la région : le passage les comprend.
    const bridge = board(["...~...", ".......", "...~..."], [["town", 5, 0]]);
    const found = passages(bridge, content);
    run.same("une case qui coupe seule la région : un passage", ["1:2,1 3,1 4,1:8/8"], shape(found, "foot"));
    run.same("les zones de chaque côté", [0, 1], found.byLocomotion.foot[0].sides.map((side) => side.zones).sort());
    run.same("pas pour les airs : la mer ne les arrête pas", [], shape(found, "rotor"));
    run.same("un côté trop petit ne compte pas", [], shape(passages(bridge, content, null, { minSide: 10 }), "foot"));
    // Un couloir de trois cases et ses deux entrées : un seul passage.
    const corridor = board(["...~~~...", ".........", "...~~~..."]);
    run.same("les cases de passage qui se touchent : un seul passage", ["1:2,1 3,1 4,1 5,1 6,1:8/8"], shape(passages(corridor, content), "foot"));
  });

  run.section("deux cases de large", () => {
    const wide = board(["...~...", ".......", ".......", "...~..."]);
    run.same("deux cases proches qui coupent ensemble", ["2:2,1 3,1 4,1 2,2 3,2 4,2:10/10"], shape(passages(wide, content), "foot"));
    // Une plaine ouverte : aucun goulot.
    run.same("une plaine ouverte : aucun passage", [], shape(passages(board([".....", ".....", ".....", "....."]), content), "foot"));
  });

  run.section("les passages regroupés", () => {
    const found = passages(board(["...~...", ".......", "...~..."]), content);
    run.same("les locomotions au même passage : ensemble", ["foot+tread"], passagesAt(found, 3, 1).map((group) => group.locomotions.join("+")));
    run.same("une case hors de tout passage", [], passagesAt(found, 0, 0));
  });
}
