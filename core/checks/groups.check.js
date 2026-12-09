// Vérifications du core — domaine « groups ». Les groupes d'unités
// (core/groups.js) : de proche en proche à la distance de liaison, par
// faction, d'après ce que voit la faction qui regarde, avec leur centre et
// leur rectangle, dans un ordre qui ne dépend que des positions. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js groups`).

import { unitGroups, groupOf } from "../groups.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: {
    plain: { moveCosts: { foot: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1 }, cover: 30, conceals: true },
  },
  zones: {},
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Une partie sur une ligne de `width` cases (des bois en `woods`), avec des
// fantassins : [faction, x, y?, changes?]. Le rouge joue.
function scene(units, { width = 12, height = 1, woods = [], fog = false } = {}) {
  const state = createGame(
    {
      terrain: Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (woods.includes(`${x},${y}`) ? "wood" : "plain"))),
      fog,
      factions: [{ id: "red" }, { id: "green" }],
      units: units.map(([faction, x, y = 0]) => ({ type: "grunt", faction, x, y })),
      zones: [],
    },
    content
  );
  units.forEach(([, , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  return state;
}

const shape = (groups) => groups.map((group) => `${group.faction}:${group.units.join(",")}`);

export default function checkGroups(run) {
  run.section("former les groupes", () => {
    // Rouges en 0, 2, 4 (de proche en proche), 7 (à 3 de 4) ; verts en 5, 6.
    const state = scene([["red", 0], ["red", 2], ["red", 4], ["red", 7], ["green", 5], ["green", 6]]);
    run.same("de proche en proche, par faction", ["red:1,2,3", "green:5,6", "red:4"], shape(unitGroups(state, content, "red")));
    run.same("une distance de liaison plus courte coupe le groupe", ["red:1", "red:2", "red:3", "green:5,6", "red:4"], shape(unitGroups(state, content, "red", { link: 1 })));
    run.same("le groupe d'une unité", [1, 2, 3], groupOf(unitGroups(state, content, "red"), 2).units);
    run.same("une unité isolée : un groupe d'une seule", [4], groupOf(unitGroups(state, content, "red"), 4).units);
  });

  run.section("centre et rectangle", () => {
    const state = scene([["red", 0], ["red", 2], ["red", 4], ["green", 11]]);
    const [group] = unitGroups(state, content, "red");
    run.same("le centre : l'unité la plus proche de la moyenne", { x: 2, y: 0 }, group.center);
    run.same("le rectangle", { minX: 0, minY: 0, maxX: 4, maxY: 0 }, group.box);
    // Deux unités : la moyenne tombe entre elles, la première l'emporte.
    const pair = unitGroups(scene([["red", 3], ["red", 5], ["green", 11]]), content, "red")[0];
    run.same("à égalité, la première dans l'ordre de lecture", { x: 3, y: 0 }, pair.center);
    // Sur deux lignes : la distance compte les deux sens.
    const square = scene([["red", 0, 0], ["red", 1, 1], ["red", 3, 1], ["green", 11, 0]], { height: 2 });
    run.same("la distance en cases, dans les deux sens", ["red:1,2,3", "green:4"], shape(unitGroups(square, content, "red")));
  });

  run.section("ce que voit la faction", () => {
    const hidden = scene([["red", 0], ["green", 3, 0, { hidden: true }], ["green", 5]], { woods: ["3,0"] });
    run.same("une unité furtive cachée n'entre dans aucun groupe ennemi", ["red:1", "green:3"], shape(unitGroups(hidden, content, "red")));
    run.same("sa faction la voit", ["red:1", "green:2,3"], shape(unitGroups(hidden, content, "green")));
  });
}
