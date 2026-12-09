// Vérifications du core — domaine « regions ». Le graphe de la grille
// (core/grid.js) et les régions d'accès (core/regions.js) : une région par
// ensemble de cases qu'une locomotion rejoint de proche en proche, des
// numéros dans l'ordre de lecture, les zones qu'elle contient, et les
// locomotions qui partagent la même, regroupées. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js regions`).

import { gridNeighbors, gridComponents } from "../grid.js";
import { accessRegions, regionOf, regionsAt } from "../regions.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: {
    foot: { layer: "surface", family: "land" },
    tread: { layer: "surface", family: "land" },
    ship: { layer: "surface", family: "sea" },
    rotor: { layer: "air", family: "air" },
  },
  terrains: {
    plain: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    // La montagne : l'infanterie la franchit, les chenilles non.
    mountain: { moveCosts: { foot: 2, rotor: 1 }, cover: 40 },
    sea: { moveCosts: { ship: 1, rotor: 1 }, cover: 0 },
  },
  zones: {
    city: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 20, production: 0 },
    // Le port : sur la côte, aux navires comme aux unités terrestres.
    port: { class: "structure", moveCosts: { foot: 1, tread: 1, ship: 1, rotor: 1 }, cover: 20, production: 0 },
  },
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Une carte d'après des lignes de lettres : . plaine, ^ montagne, ~ mer ;
// `zones` : [type, x, y]. Une unité rouge et une verte, pour que la partie
// soit valide, posées sur les cases `at` (par défaut (0, 0) et (1, 0)) : les
// régions ne les regardent pas.
const LETTERS = { ".": "plain", "^": "mountain", "~": "sea" };
function board(rows, zones = [], at = [[0, 0], [1, 0]]) {
  return createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => LETTERS[letter])),
      fog: false,
      factions: [{ id: "red" }, { id: "green" }],
      units: ["red", "green"].map((faction, i) => ({ type: "grunt", faction, x: at[i][0], y: at[i][1] })),
      zones: zones.map(([type, x, y]) => ({ type, x, y })),
    },
    content
  );
}

// Les régions de `locomotion` en texte : leurs cases, "x,y" séparées par un
// espace, une région par entrée.
function cellsOf(analysis, locomotion) {
  return analysis.byLocomotion[locomotion].regions.map((region) =>
    region.cells.map((index) => `${index % analysis.width},${Math.floor(index / analysis.width)}`).join(" ")
  );
}

export default function checkRegions(run) {
  run.section("le graphe de la grille", () => {
    run.same("les voisines d'un coin, dans l'ordre de lecture", [1, 3], gridNeighbors(0, 3, 2));
    run.same("les voisines d'une case du milieu", [1, 3, 5, 7], gridNeighbors(4, 3, 3));
    // Une grille de 3 sur 2 dont la colonne du milieu est interdite.
    const { labels, components } = gridComponents(3, 2, (x) => x !== 1);
    run.same("deux composantes séparées par une colonne interdite", [[0, 3], [2, 5]], components.map((component) => component.cells));
    run.same("les numéros par case, -1 pour une case interdite", [0, -1, 1, 0, -1, 1], [...labels]);
    // La première case de la composante du bas précède en lecture celle de
    // droite : c'est elle qui prend le numéro 0.
    const order = gridComponents(3, 3, (x, y) => (y === 2 && x === 0) || (y === 0 && x === 2));
    run.same("les numéros suivent la première case dans l'ordre de lecture", [[2], [6]], order.components.map((component) => component.cells));
  });

  run.section("les régions d'accès", () => {
    // Une vallée à l'est, fermée par une colonne de montagnes ; la mer au
    // sud, avec un port qui la relie à la côte.
    const state = board(["..^..", "..^..", "~~~~~"], [["port", 1, 1], ["city", 4, 0]]);
    const analysis = accessRegions(state, content);
    run.same("les chenilles : deux régions, de part et d'autre des montagnes", ["0,0 1,0 0,1 1,1", "3,0 4,0 3,1 4,1"], cellsOf(analysis, "tread"));
    run.same("l'infanterie franchit les montagnes : une seule région", 1, analysis.byLocomotion.foot.regions.length);
    run.same("les navires : la mer et le port", ["1,1 0,2 1,2 2,2 3,2 4,2"], cellsOf(analysis, "ship"));
    run.same("les airs : toute la carte", 15, analysis.byLocomotion.rotor.regions[0].cells.length);
    run.same("une case impraticable n'a pas de région", null, regionOf(analysis, "tread", 2, 0));
    run.same("la région d'une case", 1, regionOf(analysis, "tread", 4, 1).id);
    run.same("le rectangle d'une région", { minX: 3, minY: 0, maxX: 4, maxY: 1 }, regionOf(analysis, "tread", 3, 0).box);
    run.same("les zones d'une région, sans propriétaire", [{ x: 4, y: 0, type: "city" }], regionOf(analysis, "tread", 3, 0).zones);
    run.same("le port est dans la région des navires", [{ x: 1, y: 1, type: "port" }], regionOf(analysis, "ship", 0, 2).zones);
    // Une île au milieu d'une mer, et une langue de terre qui coupe la mer
    // en deux (data/maps/regions.json en grand).
    const islands = accessRegions(board(["~~~~~", "~.~.~", "~~~~~", ".....", "~~~~~"], [], [[0, 3], [1, 3]]), content);
    run.same("une île : une région terrestre à elle seule", 1, regionOf(islands, "foot", 3, 1).cells.length);
    run.same("deux îles, deux régions", [true], [regionOf(islands, "foot", 1, 1) !== regionOf(islands, "foot", 3, 1)]);
    run.same("une langue de terre coupe la mer en deux", 2, islands.byLocomotion.ship.regions.length);
    run.same("les airs passent partout", 1, islands.byLocomotion.rotor.regions.length);
  });

  run.section("les régions regroupées", () => {
    const state = board(["..^..", "..^..", "~~~~~"], [["port", 1, 1]]);
    const analysis = accessRegions(state, content);
    const at = (x, y) => regionsAt(analysis, x, y).map((group) => group.locomotions.join("+"));
    // Sur la côte ouest : l'infanterie va plus loin que les chenilles.
    run.same("régions différentes : un groupe par locomotion", ["foot", "tread", "rotor"], at(0, 0));
    run.same("sur le port : aussi la région des navires", ["foot", "tread", "ship", "rotor"], at(1, 1));
    run.same("sur la montagne : l'infanterie et les airs", ["foot", "rotor"], at(2, 0));
    // Sans montagnes, l'infanterie et les chenilles partagent tout.
    const open = accessRegions(board(["...", "~~~"]), content);
    run.same("les mêmes cases : un seul groupe", ["foot+tread", "rotor"], regionsAt(open, 0, 0).map((group) => group.locomotions.join("+")));
  });
}
