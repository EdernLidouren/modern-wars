// Vérifications du core — domaine « regions ». Le graphe de la grille
// (core/grid.js) et les régions d'accès (core/regions.js) : une région par
// ensemble de cases qu'une locomotion rejoint de proche en proche, des
// numéros dans l'ordre de lecture, les zones qu'elle contient, et les
// locomotions qui partagent la même, regroupées. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js regions`).

import { gridNeighbors, gridNeighborsWithCorners, gridComponents, gridRegions } from "../grid.js";
import { accessRegions, regionOf, regionsAt, recruitRegions, isIsland, terrainRegions, terrainRegionAt } from "../regions.js";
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
    // La caserne recrute l'infanterie et les chenilles.
    barracks: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 20, production: 0, recruits: ["grunt", "tank"] },
    city: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 20, production: 0 },
    // Le port : sur la côte, aux navires comme aux unités terrestres.
    port: { class: "structure", moveCosts: { foot: 1, tread: 1, ship: 1, rotor: 1 }, cover: 20, production: 0 },
  },
  weapons: {},
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, cost: 100 },
    tank: { class: "troop", locomotion: "tread", movement: 3, cost: 300 },
  },
});

// Une carte d'après des lignes de lettres : . plaine, ^ montagne, ~ mer ;
// `zones` : [type, x, y, faction?]. Une unité rouge et une verte, pour que la partie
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
      zones: zones.map(([type, x, y, faction]) => (faction ? { type, x, y, faction } : { type, x, y })),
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
    // en deux (data/maps/classic/regions.json en grand).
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

  run.section("les îles", () => {
    // La caserne rouge à l'ouest ; une vallée fermée aux chenilles à l'est,
    // avec une ville ; au sud, la mer, où le rouge ne recrute rien.
    const state = board(["..^..", "..^..", "~~~~~"], [["barracks", 0, 0, "red"], ["city", 4, 0]], [[1, 0], [0, 1]]);
    const analysis = accessRegions(state, content);
    const red = recruitRegions(state, content, analysis, "red");
    run.same("où le rouge recrute : une région par locomotion recrutée", { foot: [0], tread: [0] }, Object.fromEntries(Object.entries(red).map(([locomotion, ids]) => [locomotion, [...ids]])));
    run.same("la vallée, avec une zone, hors de ses régions : une île pour les chenilles", true, isIsland(red, regionOf(analysis, "tread", 4, 0)));
    run.same("l'infanterie y va à pied : pas une île pour elle", false, isIsland(red, regionOf(analysis, "foot", 4, 0)));
    run.same("une locomotion qu'il ne recrute nulle part : la question ne se pose pas", null, isIsland(red, regionOf(analysis, "ship", 0, 2)));
    run.same("le vert ne recrute rien : jamais d'île", {}, recruitRegions(state, content, analysis, "green"));
    // Sans zone, une région n'est pas une île : rien à y prendre.
    const empty = board(["..^..", "..^..", "~~~~~"], [["barracks", 0, 0, "red"]], [[1, 0], [0, 1]]);
    const emptyAnalysis = accessRegions(empty, content);
    run.same("une région sans zone n'est pas une île", false, isIsland(recruitRegions(empty, content, emptyAnalysis, "red"), regionOf(emptyAnalysis, "tread", 4, 0)));
  });

  run.section("les régions par clé", () => {
    run.same("les 8 voisines d'une case du milieu", [0, 1, 2, 3, 5, 6, 7, 8], gridNeighborsWithCorners(4, 3, 3));
    run.same("les voisines d'un coin, coins compris", [1, 3, 4], gridNeighborsWithCorners(0, 3, 3));
    // Un damier de 2 sur 2 : a b / b a.
    const checker = (x, y) => ((x + y) % 2 === 0 ? "a" : "b");
    run.same("sans les coins : quatre régions", 4, gridRegions(2, 2, checker).regions.length);
    run.same("avec les coins : deux", [["a", [0, 3]], ["b", [1, 2]]], gridRegions(2, 2, checker, { diagonals: true }).regions.map((region) => [region.key, region.cells]));
    run.same("une clé nulle : hors de toute région", [-1, 0], [...gridRegions(2, 1, (x) => (x === 0 ? null : "a")).labels]);
  });

  run.section("les régions de terrain", () => {
    // Deux bois qui se touchent par un coin, une montagne seule, la mer.
    const state = board(["^...", ".^..", "~~~~"]);
    const landscape = terrainRegions(state);
    run.same("par terrain, coins compris", ["mountain:0,5", "plain:1,2,3,4,6,7", "sea:8,9,10,11"], landscape.regions.map((region) => `${region.terrain}:${region.cells.join(",")}`));
    run.same("la région d'une case", "mountain", terrainRegionAt(landscape, 1, 1).terrain);
    run.same("son rectangle", { minX: 0, minY: 0, maxX: 1, maxY: 1 }, terrainRegionAt(landscape, 0, 0).box);
    // Une zone sur la case ne change pas son terrain.
    const zoned = terrainRegions(board(["....", "~~~~"], [["city", 1, 0]]));
    run.same("le terrain sous les zones", 4, terrainRegionAt(zoned, 1, 0).cells.length);
  });
}
