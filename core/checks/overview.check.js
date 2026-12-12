// Vérifications du core — domaine « overview ». La vue d'ensemble d'une carte
// (core/overview.js) : les neuf régions, la symétrie, ce qui se recrute, et
// les secteurs (core/sectors.js) qu'elle situe. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js overview`).

import { AREAS, areaOf, symmetryOf, mapOverview, landscapeOf } from "../overview.js";
import { sectorsOf } from "../sectors.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";
import { throws } from "../../lib/check.js";
import { CONTENT } from "../../data/content/index.js";
import { ANALYSIS } from "../../config/analysis.js";

// Un fort (QG), un camp qui recrute sur terre, un quai qui recrute sur mer,
// déclaré AVANT le camp (l'ordre de la vue d'ensemble va par famille, pas
// par contenu), et une ville.
const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { troop: {}, ship: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, hull: { layer: "surface", family: "sea" }, wing: { layer: "air", family: "air" } },
  terrains: {
    plain: { moveCosts: { foot: 1, wing: 1 }, cover: 0 },
    sea: { moveCosts: { hull: 1, wing: 1 }, cover: 0 },
    rock: { moveCosts: { wing: 1 }, cover: 0 },
  },
  zones: {
    dock: { class: "structure", moveCosts: { foot: 1, hull: 1 }, cover: 0, recruits: ["boat"] },
    camp: { class: "structure", moveCosts: { foot: 1, wing: 1 }, cover: 0, recruits: ["grunt"] },
    keep: { class: "structure", moveCosts: { foot: 1, wing: 1 }, cover: 0, headquarters: true, fallback: "town" },
    town: { class: "structure", moveCosts: { foot: 1, wing: 1 }, cover: 0 },
  },
  weapons: {},
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, cost: 100 },
    boat: { class: "ship", locomotion: "hull", movement: 5, cost: 300 },
    jet: { class: "ship", locomotion: "wing", movement: 6 },
  },
});

// Une carte d'après des lignes de lettres : . plaine, ~ mer, # rocher.
// Une unité de chaque faction en (0, 0) et (1, 0) ; `zones` : [type, x, y,
// faction ?].
function board(rows, zones = []) {
  return createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => ({ "~": "sea", "#": "rock" })[letter] ?? "plain")),
      fog: false,
      factions: [{ id: "red" }, { id: "green" }],
      units: [{ type: "grunt", faction: "red", x: 0, y: 0 }, { type: "grunt", faction: "green", x: 1, y: 0 }],
      zones: zones.map(([type, x, y, faction]) => ({ type, x, y, ...(faction ? { faction } : {}) })),
    },
    content
  );
}

// La vue d'ensemble avec les types d'unité de ce contenu.
const overviewOf = (state, options = {}) => mapOverview(state, content, { capturer: "grunt", models: ["grunt", "jet"], ...options });

const sectorKeys = (state, options) => sectorsOf(state, content, undefined, { locomotion: "foot", ...options }).sectors.map((sector) => sector.key);

export default function checkOverview(run) {
  run.section("les neuf régions", () => {
    run.same("neuf, dans l'ordre de lecture", ["northwest", "north", "northeast", "west", "center", "east", "southwest", "south", "southeast"], AREAS);
    run("le coin nord-ouest", "northwest", areaOf(0, 0, 9, 9));
    run("le coin sud-est", "southeast", areaOf(8, 8, 9, 9));
    run("le milieu", "center", areaOf(4, 4, 9, 9));
    // Sur 14 colonnes : 5, 5 et 4 (les tiers arrondis vers le bas).
    run("14 colonnes : la 5e colonne est encore à l'ouest", "west", areaOf(4, 1, 14, 3));
    run("14 colonnes : la 6e, au centre", "center", areaOf(5, 1, 14, 3));
    run("14 colonnes : la 11e, à l'est", "east", areaOf(10, 1, 14, 3));
  });

  run.section("la symétrie", () => {
    run.same("un demi-tour exact", { kind: "half", exact: true }, symmetryOf(board(["....#", ".....", "#...."])));
    run.same("un miroir d'ouest en est", { kind: "westEast", exact: true }, symmetryOf(board([".....", "#...#", "#...#"])));
    run.same("un miroir du nord au sud", { kind: "northSouth", exact: true }, symmetryOf(board(["...#.", ".....", "...#."])));
    run.same("les deux miroirs", { kind: "mirrors", exact: true }, symmetryOf(board([".....", "#...#", "....."])));
    run.same("un quart de tour, sur une carte carrée", { kind: "quarter", exact: true }, symmetryOf(board(["...", ".#.", "..."])));
    run.same("la diagonale", { kind: "diagonal", exact: true }, symmetryOf(board(["...", "..#", ".#~"])));
    run.same("le type des zones compte", null, symmetryOf(board(["......", "......"], [["keep", 0, 0, "red"], ["camp", 5, 1, "green"]]), { near: 1 }));
    run.same("pas le propriétaire", { kind: "half", exact: true }, symmetryOf(board(["......", "......"], [["keep", 0, 0, "red"], ["keep", 5, 1, "green"]])));
    const almost = board(["..........", "..........", "..........", ".........~", "##########"]);
    run.same("deux cases qui diffèrent sur cinquante : presque", { kind: "westEast", exact: false }, symmetryOf(almost, { near: 0.9 }));
    run.same("en dessous du seuil : rien", null, symmetryOf(almost, { near: 0.99 }));
    run.same("sans symétrie", null, symmetryOf(board(["...##", "#....", "....."])));
  });

  run.section("les secteurs", () => {
    const forts = (zones) => board([".........", ".........", "........."], zones);
    run.same("un secteur autour de chaque QG", ["0,1", "8,1"], sectorKeys(forts([["keep", 0, 1, "red"], ["keep", 8, 1, "green"]])));
    run.same("une base à 3 pas de son QG : le même secteur", ["0,1", "8,1"], sectorKeys(forts([["keep", 0, 1, "red"], ["camp", 2, 2, "red"], ["keep", 8, 1, "green"]])));
    run.same("à 4 pas : un secteur à elle", ["0,1", "8,1", "3,2"], sectorKeys(forts([["keep", 0, 1, "red"], ["camp", 3, 2, "red"], ["keep", 8, 1, "green"]])));
    run.same("réglable", ["0,1", "8,1"], sectorKeys(forts([["keep", 0, 1, "red"], ["camp", 3, 2, "red"], ["keep", 8, 1, "green"]]), { merge: 4 }));
    // Une île d'une ville au milieu de la mer : son propre secteur.
    const island = board(["...~~~...", "...~.~...", "...~~~..."], [["keep", 0, 1, "red"], ["town", 4, 1], ["keep", 8, 1, "green"]]);
    run.same("une île sans base : son propre secteur", ["0,1", "4,1", "8,1"], sectorKeys(island));
    const { at } = sectorsOf(island, content, undefined, { locomotion: "foot" });
    run("une case va à l'ancre la plus proche de sa région", "0,1", at(2, 1).key);
    run("la mer, à l'ancre la plus proche tout court", "4,1", at(3, 0).key);
    run("sans aucune zone : aucun secteur", 0, sectorsOf(board(["...", "..."]), content).sectors.length);
  });

  run.section("la vue d'ensemble", () => {
    const state = board([".........", ".........", "........."], [["keep", 0, 1, "red"], ["camp", 1, 1, "red"], ["town", 4, 1], ["camp", 7, 1, "green"], ["keep", 8, 1, "green"]]);
    const overview = overviewOf(state, { capturer: "grunt" });
    run("la taille", "9x3", `${overview.width}x${overview.height}`);
    run("les factions en jeu", 2, overview.factions);
    run.same("la symétrie : les deux miroirs, la rangée des zones au milieu", { kind: "mirrors", exact: true }, overview.symmetry);
    run.same("ce qui se recrute : la terre avant la mer, 0 compris", [{ type: "camp", count: 2 }, { type: "dock", count: 0 }], overview.recruiting);
    run.same("chaque secteur dans la région de son QG", ["west", "east"], overview.sectors.map((sector) => sector.area));
    run.same("ses propriétaires", [["red"], ["green"]], overview.sectors.map((sector) => sector.owners));
    run.same("ses ancres, avec leur propriétaire", [{ x: 0, y: 1, type: "keep", owner: "red" }, { x: 1, y: 1, type: "camp", owner: "red" }], overview.sectors[0].anchors);
    // Un secteur sans QG : la région du centre de ses ancres.
    const lone = board(["...........", "...........", "..........."], [["keep", 0, 1, "red"], ["camp", 4, 2], ["camp", 6, 2], ["keep", 10, 1, "green"]]);
    run.same("sans QG : le centre de ses ancres", ["west", "east", "south"], overviewOf(lone, { capturer: "grunt" }).sectors.map((sector) => sector.area));
    run.same("une base neutre", [null], overviewOf(lone, { capturer: "grunt" }).sectors[2].owners);
  });

  run.section("les distances", () => {
    const models = ["grunt", "jet"];
    const plain = board([".........", ".........", "........."], [["keep", 0, 1, "red"], ["camp", 1, 1, "red"], ["keep", 8, 1, "green"]]);
    const seen = overviewOf(plain, { viewer: "red", models });
    run.same("rien pour le secteur de son QG", null, seen.sectors[0].distance);
    run.same("le secteur se mesure depuis son QG", { x: 8, y: 1 }, seen.sectors[1].seat);
    run("en cases, à vol d'oiseau", 8, seen.sectors[1].distance.cells);
    run.same(
      "puis en tours, modèle par modèle : 3 de mouvement, puis 6",
      [{ type: "grunt", turns: 3, reason: null, passages: [] }, { type: "jet", turns: 2, reason: null, passages: [] }],
      seen.sectors[1].distance.models
    );
    const before = overviewOf(plain, { models });
    run("vue par une faction : d'elle", "red", seen.from);
    run.same("sans faction qui regarde : depuis la première en jeu", ["red", null, 8], [before.from, before.sectors[0].distance, before.sectors[1].distance.cells]);
    plain.factions[0].defeated = true;
    run.same("la première battue : la suivante", ["green", 8, null], (() => {
      const after = overviewOf(plain, { models });
      return [after.from, after.sectors[0].distance.cells, after.sectors[1].distance];
    })());
    // Deux terres reliées par une case : le passage se dit par la case où
    // le chemin y entre, son entrée ouest.
    const bridge = board(["....~....", ".........", "....~...."], [["keep", 0, 1, "red"], ["keep", 8, 1, "green"]]);
    const crossing = overviewOf(bridge, { viewer: "red", models }).sectors[1].distance.models;
    run.same("les passages que le chemin emprunte", [[{ x: 3, y: 1 }], []], crossing.map((model) => model.passages));
    const strait = board(["....~....", "....~....", "....~...."], [["keep", 0, 1, "red"], ["keep", 8, 1, "green"]]);
    run.same(
      "de l'eau entre les deux : un transport, sauf par les airs",
      ["grunt:null:region", "jet:2:null"],
      overviewOf(strait, { viewer: "red", models }).sectors[1].distance.models.map((model) => `${model.type}:${model.turns}:${model.reason}`)
    );
    run.same("les modèles du réglage existent dans le contenu du jeu", [], [...ANALYSIS.models, ANALYSIS.capturer].filter((type) => !(type in CONTENT.units)));
    run("un modèle inconnu du contenu : refusé", true, throws(() => overviewOf(plain, { viewer: "red", models: ["ghost"] })));
  });

  run.section("les zones neutres", () => {
    const race = board([".........", ".........", "........."], [["keep", 0, 1, "red"], ["keep", 8, 1, "green"], ["town", 6, 0], ["town", 2, 1], ["town", 4, 1], ["camp", 4, 2, "green"]]);
    const { neutral } = overviewOf(race, { capturer: "grunt" });
    run.same("par type, sans les zones qui ont un propriétaire", [{ type: "town", count: 3 }], neutral.counts);
    run.same("dans l'ordre de lecture", ["6,0", "2,1", "4,1"], neutral.zones.map((zone) => `${zone.x},${zone.y}`));
    run.same("les tours à pied depuis chaque QG", { red: 3, green: 1 }, neutral.zones[0].turns);
    run.same("le QG le plus proche, ou les deux à égalité", [["green"], ["red"], ["red", "green"]], neutral.zones.map((zone) => zone.nearest));
    // Une ville sur une île : aucun QG ne l'atteint à pied.
    const island = board(["...~~~...", "...~.~...", "...~~~..."], [["keep", 0, 1, "red"], ["town", 4, 1], ["keep", 8, 1, "green"]]);
    const [far] = overviewOf(island, { capturer: "grunt" }).neutral.zones;
    run.same("hors d'atteinte à pied : aucun QG", [{ red: null, green: null }, []], [far.turns, far.nearest]);
    run.same("une faction battue ne court plus", ["red"], (() => {
      const beaten = board([".........", ".........", "........."], [["keep", 0, 1, "red"], ["keep", 8, 1, "green"], ["town", 4, 1]]);
      beaten.factions[1].defeated = true;
      return Object.keys(overviewOf(beaten, { capturer: "grunt" }).neutral.zones[0].turns);
    })());
    run.same("sans zone neutre : rien", { counts: [], zones: [] }, overviewOf(board(["...", "..."])).neutral);
  });

  run.section("le paysage", () => {
    const options = { gap: 2, min: 3, share: 0.1, span: 0.5, area: 0.1, count: 8 };
    // Une mer du nord au sud, coupée d'une case de plaine (un pont), un
    // rocher de 4 cases au coin, un rocher seul.
    const map = board(["....~..##", "....~..##", "....~....", ".........", "....~....", "#...~...."]);
    const { terrains, masses } = landscapeOf(map, options);
    run.same("chaque terrain, du plus répandu au moins répandu, l'ordre de lecture à égalité", ["plain:44", "sea:5", "rock:5"], terrains.map(({ terrain, cells }) => `${terrain}:${cells}`));
    run.same(
      "une case d'écart ne coupe pas la masse, qui traverse la carte ; le petit rocher ne compte pas",
      [{ terrain: "sea", cells: 5, areas: ["north", "center", "south"], span: "northSouth" }],
      masses
    );
    run.same("jamais le fond de la carte", [], landscapeOf(board(["...", "..."]), { ...options, min: 1, share: 0 }).masses);
    const apart = board(["..#..#..", "........"]);
    run.same("deux cases d'écart : deux masses", [1, 1], landscapeOf(apart, { ...options, min: 1, share: 0 }).masses.map((mass) => mass.cells));
    run.same("au plus `count`", 1, landscapeOf(apart, { ...options, min: 1, share: 0, count: 1 }).masses.length);
    run.same("une masse d'ouest en est", "westEast", landscapeOf(board(["......", "######", "......", "......"]), options).masses[0].span);
    run.same("une grande masse sans traverser : ses régions", { span: null, areas: ["northwest", "north", "west", "center", "southwest", "south"] }, (() => {
      const [lake] = landscapeOf(board(["......", "~~~...", "~~~...", "~~~..."]), options).masses;
      return { span: lake.span, areas: lake.areas };
    })());
  });
}
