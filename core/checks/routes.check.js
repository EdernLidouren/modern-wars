// Vérifications du core — domaine « routes ». Les itinéraires
// (core/routes.js) : en combien de tours une unité rejoint une case, le coût
// d'une case qui ne se coupe pas entre deux tours, le tour qui lui reste,
// et ce qui l'en empêche, en géographie seule ou avec ce que sait sa
// faction. Lancées par core/checks/index.js/runChecks (`node
// tools/run-checks.js routes`).

import { turnsTo, turnsField } from "../routes.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: {
    foot: { layer: "surface", family: "land" },
    tread: { layer: "surface", family: "land" },
    rotor: { layer: "air", family: "air" },
  },
  terrains: {
    plain: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    // La montagne : 2 points pour l'infanterie, fermée aux chenilles.
    mountain: { moveCosts: { foot: 2, rotor: 1 }, cover: 40 },
    sea: { moveCosts: { rotor: 1 }, cover: 0 },
  },
  zones: {
    town: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
  },
  weapons: {},
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 2 },
    tank: { class: "troop", locomotion: "tread", movement: 3 },
    copter: { class: "troop", locomotion: "rotor", movement: 3 },
  },
});

// Une carte d'après des lignes de lettres : . plaine, ^ montagne, ~ mer.
// Le rouge et le bleu sont alliés, le vert est leur ennemi ; le rouge joue.
// `units` : [type, faction, x, y, changes?], ids dans cet ordre ; `zones` :
// [type, x, y, faction?].
const LETTERS = { ".": "plain", "^": "mountain", "~": "sea" };
function board(rows, units, zones = [], { fog = false } = {}) {
  const state = createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => LETTERS[letter])),
      fog,
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: zones.map(([type, x, y, faction]) => (faction ? { type, x, y, faction } : { type, x, y })),
    },
    content
  );
  units.forEach(([, , , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  return state;
}

// Les tours (ou la raison) pour l'unité d'id `unitId` jusqu'à (x, y).
function route(state, unitId, x, y, options) {
  const result = turnsTo(state, content, state.units.find((unit) => unit.id === unitId), { x, y }, options);
  return result.turns ?? result.reason;
}

export default function checkRoutes(run) {
  run.section("compter les tours", () => {
    const line = board([".........", "~~~~~~~~~"], [["grunt", "red", 0, 0], ["grunt", "green", 8, 0]]);
    run.same("sa propre case : 0 tour", 0, route(line, 1, 0, 0));
    run.same("à portée de son mouvement : ce tour-ci", 1, route(line, 1, 2, 0));
    run.same("au-delà : au tour suivant", 2, route(line, 1, 3, 0));
    run.same("deux mouvements plus loin : 3 tours", 3, route(line, 1, 5, 0));
    // La montagne en 2 coûte 2 ; il ne reste qu'un point après la plaine.
    const ridge = board(["..^..", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "green", 4, 0]]);
    run.same("le coût d'une case ne se coupe pas entre deux tours", 2, route(ridge, 1, 2, 0));
    run.same("la case d'après, au même tour suivant", 3, route(ridge, 1, 3, 0));
    const unit = line.units[0];
    run.same("le chemin : départ exclu, cible comprise", [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], turnsTo(line, content, unit, { x: 3, y: 0 }).path);
    run.same("sur place : un chemin vide", [], turnsTo(line, content, unit, { x: 0, y: 0 }).path);
    run.same("sans y arriver : aucun chemin", null, turnsTo(line, content, unit, { x: 3, y: 1 }).path);
    // Contourner la montagne par le sud coûte 4 cases, comme la franchir en
    // 1 + 2 + 1, mais le chemin donné arrive au même tour que le plus rapide.
    const around = board(["..^..", ".....", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "green", 4, 1]]);
    const detour = turnsTo(around, content, around.units[0], { x: 4, y: 0 });
    const field = turnsField(line, content, { id: null, type: "grunt", faction: null, x: 0, y: 0 });
    run.same("le champ : toutes les cases d'un coup, 0 au départ", [0, 1, 2, 3, undefined], [field.get(0), field.get(2), field.get(3), field.get(5), field.get(9)]);
    run.same("un chemin qui arrive en autant de tours", [detour.turns, detour.path.length >= 4, detour.path.at(-1)], [3, true, { x: 4, y: 0 }]);
    const tired = board([".........", "~~~~~~~~~"], [["grunt", "red", 0, 0, { spent: 1 }], ["grunt", "green", 8, 0]]);
    run.same("une interruption a déjà pris un point : ce qui reste ce tour-ci", 2, route(tired, 1, 2, 0));
    const done = board([".........", "~~~~~~~~~"], [["grunt", "red", 0, 0, { status: "done" }], ["grunt", "green", 8, 0]]);
    run.same("une unité qui a fini son tour : rien avant le suivant", 2, route(done, 1, 1, 0));
    run.same("l'unité d'une autre faction : tout son mouvement", 1, route(line, 2, 6, 0));
  });

  run.section("ce qui empêche, en géographie", () => {
    const state = board(["..^..", "..^..", "~~~~~"], [["tank", "red", 0, 0], ["grunt", "green", 4, 1], ["copter", "red", 0, 2]]);
    run.same("un sol impraticable", "ground", route(state, 1, 0, 2));
    run.same("une autre région : il faut un transport", "region", route(state, 1, 4, 0));
    run.same("les airs passent", 2, route(state, 3, 4, 0));
    run.same("la géographie ignore les unités", 1, route(state, 2, 3, 0));
  });

  run.section("avec ce que sait la faction", () => {
    const state = board([".....", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "green", 2, 0], ["grunt", "blue", 1, 0]]);
    run.same("en géographie, l'ennemi ne compte pas", 2, route(state, 1, 4, 0));
    run.same("un ennemi de sa couche barre la route", "blocked", route(state, 1, 4, 0, { known: true }));
    run.same("une case occupée n'est pas une arrivée", "occupied", route(state, 1, 2, 0, { known: true }));
    // L'allié bleu en 2 se traverse, mais on ne peut pas y finir un tour :
    // vers 4, la géographie s'arrête en 2 (2 tours), le savoir doit
    // s'arrêter en 1, puis en 3 (3 tours).
    const ally = board([".....", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "blue", 2, 0], ["copter", "green", 4, 1]]);
    run.same("un allié se traverse", 1, route(ally, 1, 1, 0, { known: true }));
    run.same("au-delà d'un allié, en géographie", 2, route(ally, 1, 4, 0));
    run.same("on ne finit pas un tour sur un allié", 3, route(ally, 1, 4, 0, { known: true }));
    const above = board([".....", "~~~~~"], [["grunt", "red", 0, 0], ["copter", "green", 1, 0]]);
    run.same("un ennemi d'une autre couche ne bloque pas", 1, route(above, 1, 2, 0, { known: true }));
    // Sous le brouillard, le vert ne voit pas le fantassin rouge qui lui
    // barre la route ; le rouge, si : l'itinéraire du vert vu par le rouge
    // le compte.
    const fog = board(["^......", "~~~~~~~"], [["grunt", "green", 0, 0], ["grunt", "red", 4, 0], ["copter", "red", 6, 1]], [], { fog: true });
    run.same("par défaut, le savoir de sa propre faction", 3, route(fog, 1, 6, 0, { known: true }));
    run.same("vu par une autre faction, son savoir à elle", "blocked", route(fog, 1, 6, 0, { known: true, viewer: "red" }));
    const zone = board([".....", "~~~~~"], [["tank", "red", 0, 0], ["copter", "green", 4, 1]], [["town", 2, 0, "green"], ["town", 4, 0, "green"]]);
    run.same("une zone ennemie connue bloque une unité de surface", "blocked", route(zone, 1, 3, 0, { known: true }));
    run.same("on ne finit pas sur une zone ennemie", "zone", route(zone, 1, 4, 0, { known: true }));
  });

  run.section("au plus près d'une cible inaccessible", () => {
    const near = (state, unitId, x, y, options) =>
      turnsTo(state, content, state.units.find((unit) => unit.id === unitId), { x, y }, options).nearest?.map((place) => `${place.x},${place.y}:${place.steps}:${place.turns}`) ?? null;
    const valley = board(["..^..", "..^..", "~~~~~"], [["tank", "red", 0, 0], ["grunt", "green", 4, 1]]);
    run.same("atteinte : pas de case au plus près", null, near(valley, 1, 1, 0));
    run.same("un sol impraticable : la côte", ["0,1:1:1"], near(valley, 1, 0, 2));
    run.same("une autre région : le bord de la sienne", ["1,0:3:1"], near(valley, 1, 4, 0));
    const line = board([".....", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "green", 2, 0], ["copter", "blue", 4, 1]]);
    run.same("un ennemi sur la cible : la case devant lui", ["1,0:1:1"], near(line, 1, 2, 0, { known: true }));
    // L'allié bleu en 2 se traverse : les deux cases autour de lui sont à
    // égale distance, la plus vite atteinte d'abord.
    const ally = board([".....", "~~~~~"], [["grunt", "red", 0, 0], ["grunt", "blue", 2, 0], ["copter", "green", 4, 1]]);
    run.same("plusieurs cases à égale distance : la plus vite atteinte d'abord", ["1,0:1:1", "3,0:1:2"], near(ally, 1, 2, 0, { known: true }));
    const stuck = board(["~.~", "~~~"], [["grunt", "red", 1, 0], ["copter", "green", 0, 1]]);
    run.same("déjà au plus près : sa propre case, 0 tour", ["1,0:1:0"], near(stuck, 1, 1, 1));
  });
}
