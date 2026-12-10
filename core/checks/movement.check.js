// Vérifications du core — domaine « movement ». Les cases accessibles et le
// chemin suivi (core/movement.js) : coûts de terrain, terrain impraticable,
// traversée des unités amies, alliées et ennemies selon la couche, départage
// des chemins à coût égal ; puis des propriétés vérifiées sur la vraie carte
// de test. Et la vue de faction (core/visibility.js), qui les alimente.
// Lancées par core/checks/index.js/runChecks (`node tools/run-checks.js movement`).

import { reachableCells, movementLeft } from "../movement.js";
import { visibleUnits } from "../visibility.js";
import { createGame, groundAt } from "../game.js";
import { validateContent, moveCost } from "../content.js";
import { auditNonSerializable } from "../../lib/check.js";
import { CONTENT } from "../../data/content/index.js";
import { MAPS } from "../../data/maps/index.js";
import { gameFromMap } from "../setup.js";

// Un contenu à part : des coûts choisis pour les cas à vérifier, qui ne
// bougeront pas avec les valeurs du vrai contenu.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" }, rotor: { layer: "air", family: "air" } },
  terrains: {
    field: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, tread: 2, rotor: 1 }, cover: 0 },
    swamp: { moveCosts: { foot: 3, rotor: 1 }, cover: 0 },
    water: { moveCosts: { rotor: 1 }, cover: 0 },
  },
  // Une ville : 2 pour l'infanterie (là où le champ coûte 1), impraticable
  // pour les chenilles.
  zones: { town: { class: "structure", moveCosts: { foot: 2, rotor: 1 }, cover: 20 } },
  weapons: {},
  units: {
    soldier: { class: "troop", locomotion: "foot", movement: 3 },
    walker: { class: "troop", locomotion: "foot", movement: 7 },
    tank: { class: "troop", locomotion: "tread", movement: 3 },
    copter: { class: "troop", locomotion: "rotor", movement: 3 },
    grunt: { class: "troop", locomotion: "foot", movement: 3, capture: true },
  },
});

// Lettres des grilles de test.
const TERRAIN = { ".": "field", w: "wood", s: "swamp", "~": "water" };

// Une partie depuis une grille en lettres (« ..~ »), une liste d'unités
// [type, faction, x, y] et une liste de villes [faction ou null, x, y]. Le
// rouge et le vert sont ennemis ; le bleu est l'allié du rouge.
function game(rows, units, towns = []) {
  return createGame(
    {
      terrain: rows.map((row) => [...row].map((letter) => TERRAIN[letter])),
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: towns.map(([faction, x, y]) => ({ type: "town", x, y, ...(faction ? { faction } : {}) })),
    },
    content
  );
}

// Les destinations, en « x,y » dans l'ordre rendu.
const cellsOf = (reach) => reach.map((cell) => `${cell.x},${cell.y}`);
// Le chemin vers (x, y), en « x,y », ou null si la case n'est pas accessible.
function pathTo(reach, x, y) {
  const cell = reach.find((c) => c.x === x && c.y === y);
  return cell ? cell.path.map((step) => `${step.x},${step.y}`) : null;
}

export default function checkMovement(run) {
  run.section("portée et coûts", () => {
    const open = reachableCells(game([".....", ".....", ".....", ".....", "....."], [["soldier", "red", 2, 2]]), content, 1);
    run("terrain dégagé : un losange de rayon 3 (25 cases moins les 4 coins)", 21, open.length);
    run.same("la case de départ en fait partie, à coût 0, chemin vide", { x: 2, y: 2, cost: 0, path: [] }, open.find((c) => c.x === 2 && c.y === 2));
    run.same("ordre de lecture : du nord au sud, d'ouest en est", ["1,0", "2,0", "3,0", "0,1"], cellsOf(open).slice(0, 4));
    const wood = reachableCells(game([".w.."], [["tank", "red", 0, 0]]), content, 1);
    run.same("la forêt coûte 2 au tank : jusqu'à 3 points, pas au-delà", ["0,0", "1,0", "2,0"], cellsOf(wood));
    run.same("coûts cumulés", [0, 2, 3], wood.map((c) => c.cost));
    const soldierWood = reachableCells(game([".w.."], [["soldier", "red", 0, 0]]), content, 1);
    run("la forêt coûte 1 au fantassin : il va au bout", 4, soldierWood.length);
    run.same("le terrain de départ ne compte pas", [0, 1, 2], reachableCells(game(["w.."], [["tank", "red", 0, 0]]), content, 1).map((c) => c.cost));
  });

  run.section("terrain impraticable", () => {
    run.same("l'eau arrête le fantassin", ["0,0"], cellsOf(reachableCells(game([".~."], [["soldier", "red", 0, 0]]), content, 1)));
    run.same("l'hélicoptère la survole", ["0,0", "1,0", "2,0"], cellsOf(reachableCells(game([".~."], [["copter", "red", 0, 0]]), content, 1)));
  });

  run.section("traversée des unités", () => {
    const through = (label, other, expected) => {
      const reach = reachableCells(game(["...."], [["soldier", "red", 0, 0], other]), content, 1);
      run.same(label, expected, cellsOf(reach));
    };
    through("une unité de sa faction : traversée, pas d'arrêt", ["soldier", "red", 1, 0], ["0,0", "2,0", "3,0"]);
    through("une unité alliée : traversée, pas d'arrêt", ["soldier", "blue", 1, 0], ["0,0", "2,0", "3,0"]);
    through("un ennemi de sa couche : bloque", ["soldier", "green", 1, 0], ["0,0"]);
    through("un ennemi d'une autre couche : traversé, pas d'arrêt", ["copter", "green", 1, 0], ["0,0", "2,0", "3,0"]);
    const over = reachableCells(game(["...."], [["copter", "red", 0, 0], ["soldier", "green", 1, 0]]), content, 1);
    run.same("l'hélicoptère survole un fantassin ennemi, sans s'y poser", ["0,0", "2,0", "3,0"], cellsOf(over));
    run.same("le chemin passe bien par la case occupée", ["1,0", "2,0"], pathTo(over, 2, 0));
  });

  run.section("départage des chemins", () => {
    const open = reachableCells(game(["...", "...", "..."], [["walker", "red", 0, 0]]), content, 1);
    run.same("à virages égaux : est avant sud", ["1,0", "1,1"], pathTo(open, 1, 1));
    run.same("en ligne droite d'abord, est avant sud", ["1,0", "2,0", "2,1", "2,2"], pathTo(open, 2, 2));
    run.same("vers le nord-ouest : nord avant ouest", ["2,1", "2,0", "1,0", "0,0"], pathTo(reachableCells(game(["...", "...", "..."], [["walker", "red", 2, 2]]), content, 1), 0, 0));
    // Est-sud-est (2 virages) passe avant sud-est-est (1 virage) dans
    // l'ordre des directions ; le nombre de virages l'emporte.
    const blocked = reachableCells(game(["..~", "..."], [["soldier", "red", 0, 0]]), content, 1);
    run.same("moins de virages avant l'ordre des directions", ["0,1", "1,1", "2,1"], pathTo(blocked, 2, 1));
    // Tout droit par le marais : 3 + 3 + 1 = 7 ; le détour par le sud :
    // 5, malgré ses deux virages.
    const swamp = reachableCells(game([".ss.", "...."], [["walker", "red", 0, 0]]), content, 1);
    run.same("le coût l'emporte sur les virages", ["0,1", "1,1", "2,1", "3,1", "3,0"], pathTo(swamp, 3, 0));
    run("coût du détour", 5, swamp.find((c) => c.x === 3 && c.y === 0).cost);
    const again = reachableCells(game([".ss.", "...."], [["walker", "red", 0, 0]]), content, 1);
    run.same("déterministe : même situation, même résultat", swamp, again);
  });

  run.section("zones", () => {
    const line = (unitType, towns, rules) => reachableCells(game(["....."], [[unitType, "red", 0, 0]], towns), content, 1, rules);
    const at = (reach, x) => reach.find((cell) => cell.x === x && cell.y === 0) ?? null;
    // Une ville neutre en 1 : elle remplace le champ, et coûte 2.
    run("le coût de la zone remplace celui du terrain", 2, at(line("soldier", [[null, 1, 0]]), 1).cost);
    run("au-delà : 2 + 1", 3, at(line("soldier", [[null, 1, 0]]), 2).cost);
    run("une zone impraticable pour la locomotion : ni traversée ni arrêt", null, at(line("tank", [[null, 1, 0]]), 2));
    run("zone alliée : traversée et arrêt", true, at(line("soldier", [["blue", 1, 0]]), 1) !== null);
    // Une ville VERTE (ennemie) en 1.
    const enemy = [["green", 1, 0]];
    run("zone ennemie, unité de surface : pas d'arrêt", null, at(line("soldier", enemy), 1));
    run("zone ennemie, unité de surface : pas de traversée", null, at(line("soldier", enemy), 2));
    run("zone ennemie, unité qui capture : arrêt", 2, at(line("grunt", enemy), 1).cost);
    run("zone ennemie, unité qui capture : traversée", 3, at(line("grunt", enemy), 2).cost);
    run("zone ennemie, unité aérienne : pas d'arrêt", null, at(line("copter", enemy), 1));
    run("zone ennemie, unité aérienne : survol", 2, at(line("copter", enemy), 2).cost);
    // La règle réglable, désactivée : la surface traverse, sans s'arrêter.
    const open = { enemyZonesBlock: false };
    run("règle désactivée : traversée", 3, at(line("soldier", enemy, open), 2).cost);
    run("règle désactivée : toujours pas d'arrêt", null, at(line("soldier", enemy, open), 1));
    run("règle activée, explicitement : pas de traversée", null, at(line("soldier", enemy, { enemyZonesBlock: true }), 2));
  });

  run.section("vue de faction", () => {
    const state = game(["...."], [["soldier", "red", 0, 0], ["soldier", "green", 3, 0]]);
    run("sans brouillard : chaque faction voit toutes les unités", 2, visibleUnits(state, content, "red").length);
  });

  run.section("carte de test", () => {
    // Sur la vraie carte et le vrai contenu, pour chaque unité : les
    // propriétés qui doivent toujours tenir, quelles que soient les valeurs.
    const problems = [];
    for (const [mapId, map] of Object.entries(MAPS)) {
      const state = gameFromMap(map, CONTENT);
      const width = state.terrain[0].length;
      for (const unit of state.units) {
        const reach = reachableCells(state, CONTENT, unit.id);
        const where = `${mapId}, unité ${unit.id}`;
        const keys = reach.map((c) => c.y * width + c.x);
        if (keys.some((key, i) => i > 0 && key <= keys[i - 1])) problems.push(`${where} : ordre de lecture rompu`);
        for (const cell of reach) {
          const at = `${where} vers ${cell.x},${cell.y}`;
          if (cell.cost > CONTENT.units[unit.type].movement) problems.push(`${at} : coût au-delà du mouvement`);
          // Libre d'après ce que la faction en voit : sous le brouillard,
          // une unité cachée ne compte pas (core/turn.js/moveUnit la heurte).
          const occupant = visibleUnits(state, CONTENT, unit.faction).find((other) => other.x === cell.x && other.y === cell.y);
          if (occupant && occupant.id !== unit.id) problems.push(`${at} : destination occupée`);
          let x = unit.x;
          let y = unit.y;
          let cost = 0;
          for (const step of cell.path) {
            if (Math.abs(step.x - x) + Math.abs(step.y - y) !== 1) problems.push(`${at} : pas non adjacent`);
            cost += moveCost(CONTENT, unit.type, groundAt(state, CONTENT, step.x, step.y)) ?? Infinity;
            x = step.x;
            y = step.y;
          }
          if (cost !== cell.cost) problems.push(`${at} : le coût annoncé n'est pas celui du chemin`);
          if (x !== cell.x || y !== cell.y) problems.push(`${at} : le chemin n'arrive pas à destination`);
        }
      }
    }
    run.same("chaque unité : ordre, coûts, destinations libres, chemins continus", [], problems);
    const findings = [];
    auditNonSerializable(reachableCells(gameFromMap(MAPS.test, CONTENT), CONTENT, 1), "cases", new Set(), findings);
    run.same("résultat sérialisable", [], findings);
  });

  run.section("mouvement restant", () => {
    // La carte de test : l'infanterie rouge 1 (3 de mouvement) et
    // l'infanterie bleue (id 5) ; le rouge joue.
    const state = gameFromMap(MAPS.test, CONTENT);
    const red = state.units[0];
    const green = state.units[4];
    run("prête : tout son mouvement", 3, movementLeft(state, CONTENT, red));
    run("déplacée : plus rien", 0, movementLeft(state, CONTENT, { ...red, status: "moved" }));
    run("tour fini : plus rien", 0, movementLeft(state, CONTENT, { ...red, status: "done" }));
    run("tour passé sans bouger : tout, elle peut encore se déplacer", 3, movementLeft(state, CONTENT, { ...red, passed: true }));
    run("une autre faction : tout, quel que soit son statut", 3, movementLeft(state, CONTENT, { ...green, status: "done" }));
  });
}
