// Vérifications du core — domaine « bonuses ». Les sources de bonus d'une
// unité (core/bonuses.js) : formation, vétérance, couverture ; leurs totaux
// contre une classe, et leur rangement par catégorie, ce que disent les
// touches B et Maj+B. Que le combat en fasse la somme est vérifié par le
// domaine « combat ». Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js bonuses`).

import { unitBonuses, zoneBonuses, bonusTotal, bonusCategories } from "../bonuses.js";
import { createGame, zoneAt } from "../game.js";
import { validateContent } from "../content.js";
import { RULES } from "../../config/rules.js";

// Un contenu à part : un vétéran aux bonus de formation variés, un
// hélicoptère, sans bonus ; une forêt couvrante, un abri plus encore.
const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { troop: {}, armor: {}, copter: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, rotor: { layer: "air", family: "air" } },
  terrains: {
    field: { moveCosts: { foot: 1, rotor: 1 }, cover: 0 },
    forest: { moveCosts: { foot: 1, rotor: 1 }, cover: 30 },
  },
  zones: {
    bunker: { class: "structure", moveCosts: { foot: 1, rotor: 1 }, cover: 50 },
    // Des fortifications : un bonus contre toute classe, un malus contre
    // une, et une valeur nulle, qui ne compte pas.
    fort: { class: "structure", moveCosts: { foot: 1 }, cover: 10, defenseBonus: { copter: -10, all: 25, armor: 0 } },
    // Un relais : des bonus pour toute la faction qui le contrôle.
    relay: { class: "structure", moveCosts: { foot: 1 }, cover: 0, factionAttackBonus: { all: 5, armor: 3 }, factionDefenseBonus: { all: 5 } },
  },
  weapons: {},
  units: {
    // Un bonus offensif contre toute classe, un malus contre une classe, et
    // un bonus défensif qui annule exactement la couverture de la forêt
    // contre les blindés.
    veteran: {
      class: "troop",
      locomotion: "foot",
      movement: 3,
      attackBonus: { copter: 10, all: 5, troop: -10 },
      defenseBonus: { armor: -30 },
    },
    copter: { class: "copter", locomotion: "rotor", movement: 3 },
  },
});

// Deux lignes : un champ, une forêt, un champ ; un abri en (2, 0). `units` :
// [type, x, level?, y?], toutes rouges, ids dans cet ordre.
function scene(units) {
  const state = createGame(
    {
      terrain: [
        ["field", "forest", "field"],
        ["field", "forest", "field"],
      ],
      factions: [{ id: "red" }, { id: "green" }],
      units: units.map(([type, x, , y]) => ({ type, faction: "red", x, y: y ?? 0 })),
      zones: [{ type: "bunker", x: 2, y: 0 }],
    },
    content
  );
  units.forEach(([, , level], i) => (state.units[i].level = level ?? 0));
  return state;
}

export default function checkBonuses(run) {
  run.section("les sources d'une unité", () => {
    const state = scene([["veteran", 0], ["veteran", 1, 3], ["copter", 1, 3, 1], ["veteran", 2]]);
    const [rookie, veteran, copter, sheltered] = state.units;
    run.same(
      "au niveau 0, en plaine : la formation seule, contre toute classe d'abord, puis dans l'ordre du contenu",
      [
        { source: "training", kind: "attack", against: "all", value: 5 },
        { source: "training", kind: "attack", against: "troop", value: -10 },
        { source: "training", kind: "attack", against: "copter", value: 10 },
        { source: "training", kind: "defense", against: "armor", value: -30 },
      ],
      unitBonuses(state, content, rookie)
    );
    run.same(
      "au niveau 3, en forêt : la vétérance, puis la couverture",
      [
        { source: "veterancy", kind: "attack", against: "all", value: RULES.levels[3].attack },
        { source: "veterancy", kind: "defense", against: "all", value: RULES.levels[3].defense },
        { source: "cover", kind: "defense", against: "all", value: 30 },
      ],
      unitBonuses(state, content, veteran).filter((source) => source.source !== "training")
    );
    run.same(
      "une unité aérienne n'a pas de couverture",
      ["veterancy", "veterancy"],
      unitBonuses(state, content, copter).map((source) => source.source)
    );
    run(
      "sur une zone : la couverture de la zone",
      50,
      unitBonuses(state, content, sheltered).find((source) => source.source === "cover").value
    );
    run(
      "sans couverture (une unité à bord) : aucune source de couverture",
      false,
      unitBonuses(state, content, sheltered, { withCover: false }).some((source) => source.source === "cover")
    );
    const level1 = { ...RULES, levels: [{ attack: 0, defense: 0 }, { attack: 7, defense: -3 }] };
    run.same(
      "les valeurs de vétérance viennent des règles reçues",
      [7, -3],
      unitBonuses(state, content, { ...rookie, level: 1 }, {}, level1)
        .filter((source) => source.source === "veterancy")
        .map((source) => source.value)
    );
    run.same("une zone sans fortifications n'a pas de bonus, sa couverture ne compte pas", [], zoneBonuses(content, zoneAt(state, 2, 0)));
    run.same(
      "les fortifications d'une zone : toute classe d'abord, puis l'ordre du contenu, sans valeur nulle",
      [
        { source: "fortification", kind: "defense", against: "all", value: 25 },
        { source: "fortification", kind: "defense", against: "copter", value: -10 },
      ],
      zoneBonuses(content, { x: 0, y: 0, type: "fort", faction: "red", integrity: 100, capture: 0 })
    );
  });

  run.section("les zones de la faction", () => {
    // Un relais en (0, 1) et un en (2, 1), à la faction donnée.
    const withRelays = (first, second) =>
      createGame(
        {
          terrain: [
            ["field", "forest", "field"],
            ["field", "forest", "field"],
          ],
          factions: [{ id: "red" }, { id: "green" }],
          units: [{ type: "copter", faction: "red", x: 1, y: 0 }],
          zones: [
            { type: "relay", x: 0, y: 1, faction: first },
            { type: "relay", x: 2, y: 1, faction: second },
          ],
        },
        content
      );
    const zoneSources = (state) => unitBonuses(state, content, state.units[0]).filter((source) => source.source === "zones");
    run.same(
      "un relais de sa faction : ses bonus, toute classe d'abord, puis l'ordre du contenu",
      [
        { source: "zones", kind: "attack", against: "all", value: 5 },
        { source: "zones", kind: "attack", against: "armor", value: 3 },
        { source: "zones", kind: "defense", against: "all", value: 5 },
      ],
      zoneSources(withRelays("red", "green"))
    );
    run.same("deux relais : les bonus s'additionnent", [10, 6, 10], zoneSources(withRelays("red", "red")).map((source) => source.value));
    run.same("un relais ennemi ou neutre : rien", [], zoneSources(withRelays(null, "green")));
    // Un vétéran en forêt : toutes les sources sauf la formation.
    const relayed = withRelays("red", null);
    const veteran = { ...relayed.units[0], type: "veteran", level: 3 };
    const order = unitBonuses({ ...relayed, units: [veteran] }, content, veteran)
      .map((source) => source.source)
      .filter((source, i, all) => source !== "training" && all.indexOf(source) === i);
    run.same("dans l'ordre : vétérance, zones, couverture", ["veterancy", "zones", "cover"], order);
  });

  run.section("totaux et catégories", () => {
    // Une vétérance défensive qui annule la couverture de la forêt.
    const rules = { ...RULES, levels: [{ attack: 0, defense: 0 }, { attack: 7, defense: -30 }] };
    const state = scene([["veteran", 1, 1]]);
    const sources = unitBonuses(state, content, state.units[0], {}, rules);
    const vet = 7;
    run("offensif contre une classe : toute classe plus la sienne", 5 - 10 + vet, bonusTotal(sources, "attack", "troop"));
    run("offensif contre une classe sans bonus propre", 5 + vet, bonusTotal(sources, "attack", "armor"));
    run("défensif : couverture comprise, malus déduits", -30, bonusTotal(sources, "defense", "armor"));
    run("des sources qui s'annulent : 0", 0, bonusTotal(sources, "defense", "troop"));
    run("sans source : 0", 0, bonusTotal([], "defense", "troop"));
    run.same(
      "rangées par catégorie : offensif puis défensif, global d'abord, puis l'ordre du contenu ; un total nul reste",
      [
        ["attack", "all", 5 + vet, ["training", "veterancy"]],
        ["attack", "troop", -10, ["training"]],
        ["attack", "copter", 10, ["training"]],
        ["defense", "all", 0, ["veterancy", "cover"]],
        ["defense", "armor", -30, ["training"]],
      ],
      bonusCategories(content, sources).map(({ kind, against, total, sources: own }) => [kind, against, total, own.map((source) => source.source)])
    );
    run.same("sans source : aucune catégorie", [], bonusCategories(content, []));
  });
}
