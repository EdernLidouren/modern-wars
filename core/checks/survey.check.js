// Vérifications du core — domaine « survey ». Le relevé (core/survey.js) : ce
// qu'une faction connaît de la carte, rangé en catégories, sous-catégories
// et éléments, sans rien trahir du brouillard ni de la furtivité ; le
// classement par distance ; la géométrie (distance en pas, à vol d'oiseau,
// direction). Lancées par core/checks/index.js/runChecks (`node
// tools/run-checks.js survey`).

import { surveyOf, surveyTree, surveyAround, zoneGroup, stepDistance, straightDistance, directionOf, geographyOf, nearestCell } from "../survey.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: {
    foot: { layer: "surface", family: "land" },
    rotor: { layer: "air", family: "air" },
    hull: { layer: "surface", family: "sea" },
  },
  terrains: {
    field: { moveCosts: { foot: 1, rotor: 1, hull: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, rotor: 1 }, cover: 0, conceals: true },
    water: { moveCosts: { rotor: 1, hull: 1 }, cover: 0 },
  },
  zones: {
    camp: { class: "structure", moveCosts: { foot: 1, rotor: 1 }, cover: 0, recruits: ["grunt"] },
    keep: { class: "structure", moveCosts: { foot: 1, rotor: 1 }, cover: 0, headquarters: true, fallback: "town" },
    town: { class: "structure", moveCosts: { foot: 1, rotor: 1 }, cover: 0 },
  },
  weapons: {},
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, cost: 100 },
    copter: { class: "troop", locomotion: "rotor", movement: 3 },
    boat: { class: "troop", locomotion: "hull", movement: 3 },
  },
});

// Une partie sur trois lignes de huit champs, un bois en (7, 2). Le rouge et
// le bleu sont alliés, le vert est leur ennemi ; le rouge joue. Les zones :
// un camp rouge en (0, 0), le QG rouge en (1, 0), une ville bleue en (2, 0),
// une ville verte en (6, 0), un camp vert en (7, 0), une ville neutre en
// (4, 2). `units` : [type, faction, x, y, changes?], ids dans cet ordre.
function scene(units, { fog = false } = {}) {
  const state = createGame(
    {
      terrain: [Array(8).fill("field"), Array(8).fill("field"), [...Array(7).fill("field"), "wood"]],
      fog,
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: [
        { type: "camp", x: 0, y: 0, faction: "red" },
        { type: "keep", x: 1, y: 0, faction: "red" },
        { type: "town", x: 2, y: 0, faction: "blue" },
        { type: "town", x: 6, y: 0, faction: "green" },
        { type: "camp", x: 7, y: 0, faction: "green" },
        { type: "town", x: 4, y: 2 },
      ],
    },
    content
  );
  units.forEach(([, , , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  return state;
}

// Une carte pour la géographie, d'après des lignes de lettres : . champ,
// w bois, ~ eau. Un camp rouge en (0, 0) et une ville neutre en (4, 6),
// sur l'îlot ; un fantassin de chaque camp.
function geoScene(rows) {
  return createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => ({ ".": "field", w: "wood", "~": "water" })[letter])),
      fog: false,
      factions: [{ id: "red" }, { id: "green" }],
      units: [{ type: "grunt", faction: "red", x: 0, y: 1 }, { type: "grunt", faction: "green", x: 11, y: 1 }],
      zones: [{ type: "camp", x: 0, y: 0, faction: "red" }, { type: "town", x: 4, y: 6 }],
    },
    content
  );
}

// Un relevé réduit à ce qui se lit : « catégorie/sous-catégorie/élément@x,y ».
const flat = (entries) => entries.map((item) => `${item.category}/${item.subcategory}/${item.element}@${item.x},${item.y}`);

export default function checkSurvey(run) {
  run.section("géométrie", () => {
    run("en pas : orthogonaux", 5, stepDistance({ x: 0, y: 0 }, { x: 2, y: 3 }));
    run("à vol d'oiseau", 5, straightDistance({ x: 0, y: 0 }, { x: 3, y: 4 }));
    run("même case : aucune direction", null, directionOf({ x: 2, y: 2 }, { x: 2, y: 2 }));
    run("le nord est en haut", "north", directionOf({ x: 2, y: 2 }, { x: 2, y: 0 }));
    run("le sud en bas", "south", directionOf({ x: 2, y: 2 }, { x: 2, y: 5 }));
    run("l'est à droite", "east", directionOf({ x: 2, y: 2 }, { x: 6, y: 2 }));
    run("nord-ouest", "northWest", directionOf({ x: 2, y: 2 }, { x: 0, y: 0 }));
    run("sud-est", "southEast", directionOf({ x: 0, y: 0 }, { x: 3, y: 3 }));
    run("presque à l'est : l'est (moins de 22,5 degrés)", "east", directionOf({ x: 0, y: 0 }, { x: 5, y: -2 }));
    run("au-delà de 22,5 degrés : nord-est", "northEast", directionOf({ x: 0, y: 0 }, { x: 5, y: -3 }));
  });

  run.section("ce que connaît une faction", () => {
    const state = scene([
      ["grunt", "red", 0, 1],
      ["copter", "red", 3, 1],
      ["boat", "blue", 5, 1],
      ["grunt", "green", 6, 1],
    ]);
    run.same(
      "unités d'abord (par id), puis zones (ordre de lecture), chacune dans sa catégorie et sa sous-catégorie",
      [
        "ownUnits/land/unit:red:grunt@0,1",
        "ownUnits/air/unit:red:copter@3,1",
        "alliedUnits/sea/unit:blue:boat@5,1",
        "enemyUnits/land/unit:green:grunt@6,1",
        "ownZones/base/zone:red:camp@0,0",
        "ownZones/strategic/zone:red:keep@1,0",
        "alliedZones/economic/zone:blue:town@2,0",
        "enemyZones/economic/zone:green:town@6,0",
        "enemyZones/base/zone:green:camp@7,0",
        "neutralZones/economic/zone:null:town@4,2",
      ],
      flat(surveyOf(state, content, "red"))
    );
    run("vu du vert : le rouge est l'ennemi", "enemyUnits", surveyOf(state, content, "green")[0].category);
    run.same("une zone : sa fonction déduite des données", ["base", "strategic", "economic"], ["camp", "keep", "town"].map((type) => zoneGroup(content, type)));

    // Sous le brouillard : le fantassin rouge en (6, 2) voit le fantassin
    // vert en (6, 1) ; le fantassin vert caché dans le bois, à côté de lui,
    // ne se voit pas.
    const fog = scene(
      [
        ["grunt", "red", 0, 1],
        ["grunt", "green", 6, 1],
        ["grunt", "red", 6, 2],
        ["grunt", "green", 7, 2, { hidden: true }],
      ],
      { fog: true }
    );
    const seen = flat(surveyOf(fog, content, "red")).filter((line) => line.startsWith("enemyUnits"));
    run.same("sous le brouillard : seulement l'ennemi vu, jamais l'unité furtive cachée", ["enemyUnits/land/unit:green:grunt@6,1"], seen);
    const blind = scene([["grunt", "red", 0, 1], ["grunt", "green", 6, 1]], { fog: true });
    run.same("un ennemi hors de vue n'existe pas pour elle", [], surveyOf(blind, content, "red").filter((item) => item.category === "enemyUnits"));
    // Une zone prise dans le brouillard : la faction la croit encore à son
    // ancien propriétaire.
    const stale = scene([["grunt", "red", 0, 1]], { fog: true });
    stale.zones.find((zone) => zone.x === 4 && zone.y === 2).faction = "green";
    run("une zone prise hors de vue : son propriétaire connu, neutre", "neutralZones", surveyOf(stale, content, "red").find((item) => item.x === 4 && item.y === 2).category);
  });

  run.section("rangé depuis une case", () => {
    const state = scene([
      ["grunt", "red", 0, 1],
      ["grunt", "green", 3, 2],
      ["copter", "green", 5, 1],
      ["grunt", "green", 7, 1],
      ["boat", "green", 4, 1],
    ]);
    const tree = surveyTree(state, content, "red", { x: 7, y: 2 });
    run.same(
      "les catégories non vides, dans l'ordre",
      ["ownUnits", "enemyUnits", "ownZones", "alliedZones", "enemyZones", "neutralZones"],
      tree.map((node) => node.category)
    );
    const enemies = tree.find((node) => node.category === "enemyUnits");
    run.same("la globale d'abord, puis les sous-catégories non vides, dans l'ordre", [null, "land", "air", "sea"], enemies.subcategories.map((node) => node.subcategory));
    const all = enemies.subcategories[0].elements;
    // Depuis (7, 2) : le fantassin en (7, 1) est le plus proche, ce qui range
    // son élément d'abord, même si l'autre fantassin est loin.
    run.same("éléments rangés par leur exemplaire le plus proche", ["unit:green:grunt", "unit:green:copter", "unit:green:boat"], all.map((node) => node.element));
    run.same("exemplaires du plus proche au plus loin", [{ x: 7, y: 1 }, { x: 3, y: 2 }], all[0].entries.map(({ x, y }) => ({ x, y })));
    run.same("une sous-catégorie ne garde que les siens", ["unit:green:copter"], enemies.subcategories[2].elements.map((node) => node.element));
    // Depuis (4, 0) : la ville verte à 2 cases, le camp vert à 3.
    const towns = surveyTree(state, content, "red", { x: 4, y: 0 }).find((node) => node.category === "enemyZones").subcategories[0].elements;
    run.same("les factions ne se mêlent pas, un élément par type", ["zone:green:town", "zone:green:camp"], towns.map((node) => node.element));
    const tie = surveyTree(scene([["grunt", "red", 0, 1], ["grunt", "green", 3, 2], ["grunt", "green", 5, 2]]), content, "red", { x: 4, y: 2 });
    run.same("à égalité, l'ordre de lecture", [{ x: 3, y: 2 }, { x: 5, y: 2 }], tie.find((node) => node.category === "enemyUnits").subcategories[0].elements[0].entries.map(({ x, y }) => ({ x, y })));
  });

  run.section("la géographie", () => {
    // Deux terres reliées par une case en (4, 2), un lac de deux cases au
    // nord, la mer au sud avec un îlot et sa ville en (4, 6), un bois en
    // (11, 0).
    const state = geoScene([
      "....~......w",
      "....~.......",
      "............",
      "....~.......",
      "....~.......",
      "~~~~~~~~~~~~",
      "~~~~.~~~~~~~",
      "~~~~~~~~~~~~",
      "~~~~~~~~~~~~",
    ]);
    const width = 12;
    const geography = geographyOf(state, content, "red");
    const read = (item) => `${item.element}:${item.cells.map((cell) => `${cell % width},${Math.floor(cell / width)}`).join(" ")}`;
    run.same(
      "le paysage sans le terrain de fond, puis les passages, puis les îles",
      ["landscape:water:4,0 4,1", "landscape:wood:11,0", "passages:foot:3,2 4,2 5,2", "islands:foot:4,6"],
      geography.filter((item) => item.subcategory !== "landscape" || item.cells.length < 10).map(read)
    );
    run("la mer, d'un seul tenant, par un coin compris", 49, geography.find((item) => item.type === "water" && item.cells.length > 2).cells.length);
    run.same("un passage : ses locomotions et sa largeur", [["foot"], 1], [geography.find((item) => item.subcategory === "passages").locomotions, geography.find((item) => item.subcategory === "passages").wide]);
    run("une île : ses zones", 1, geography.find((item) => item.subcategory === "islands").zones);
    run.same("pas d'île pour qui ne recrute pas la locomotion", [], geographyOf(state, content, "green").filter((item) => item.subcategory === "islands"));

    run.same("la case la plus proche d'un ensemble", { x: 2, y: 2 }, nearestCell([26, 27, 28], width, { x: 0, y: 2 }));
    run.same("à égalité, la première dans l'ordre de lecture", { x: 0, y: 0 }, nearestCell([0, 2], width, { x: 1, y: 0 }));
    const tree = surveyTree(state, content, "red", { x: 0, y: 2 }, { geography });
    const node = tree.at(-1);
    run("la géographie, en dernière catégorie", "geography", node.category);
    run.same("ses sous-catégories, les seules non vides", [null, "landscape", "passages", "islands"], node.subcategories.map((sub) => sub.subcategory));
    run.same(
      "ses éléments rangés par leur case la plus proche",
      ["passages:foot@3,2", "landscape:water@0,5", "islands:foot@4,6", "landscape:wood@11,0"],
      node.subcategories[0].elements.map((element) => `${element.element}@${element.entries[0].x},${element.entries[0].y}`)
    );
    run("sans géographie demandée, pas de catégorie", false, surveyTree(state, content, "red", { x: 0, y: 2 }).some((other) => other.category === "geography"));
  });

  run.section("autour d'une case", () => {
    const state = scene([
      ["grunt", "red", 0, 1],
      ["grunt", "green", 3, 2],
      ["copter", "green", 5, 1],
      ["grunt", "green", 7, 1],
    ]);
    const around = (center, range, categories) => surveyAround(state, content, "red", center, range, categories).map((item) => `${item.type}@${item.x},${item.y}:${item.steps}`);
    run.same("dans le rayon, en pas, du plus proche au plus loin", ["copter@5,1:1", "grunt@3,2:2", "grunt@7,1:3"], around({ x: 4, y: 1 }, 3, ["enemyUnits"]));
    run.same("le rayon borne : au-delà, rien", ["copter@5,1:1"], around({ x: 4, y: 1 }, 1, ["enemyUnits"]));
    run.same("la case même : à 0 pas", ["grunt@0,1:0"], around({ x: 0, y: 1 }, 0, ["ownUnits"]));
    // Depuis (5, 1) : deux fantassins à 2 pas, (3, 1) en ligne droite (2 à
    // vol d'oiseau) et (6, 2) en diagonale (1,4) ; la diagonale d'abord, bien
    // que (3, 1) la précède dans l'ordre de lecture.
    const tie = scene([["grunt", "red", 0, 1], ["grunt", "green", 3, 1], ["grunt", "green", 6, 2]]);
    run.same(
      "à égalité de pas, la plus proche à vol d'oiseau",
      ["6,2", "3,1"],
      surveyAround(tie, content, "red", { x: 5, y: 1 }, 2, ["enemyUnits"]).map((item) => `${item.x},${item.y}`)
    );
    // Depuis (4, 1), à 1 pas : l'hélicoptère vert et la ville neutre en (4, 2).
    run.same("toutes les catégories par défaut", ["enemyUnits", "neutralZones"], surveyAround(state, content, "red", { x: 4, y: 1 }, 1).map((item) => item.category));
  });
}
