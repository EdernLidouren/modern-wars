// Vérifications du core — domaine « threats ». La carte des menaces
// (core/threats.js) : la portée d'une arme qui tire après un déplacement
// (mouvement + portée) ou non (portée seule, minimum compris), les
// munitions, la classe visée, la couverture du sujet, les trajets bloqués,
// le côté (ennemis, alliés), et le savoir de la faction (brouillard,
// furtivité). Lancées par core/checks/index.js/runChecks (`node
// tools/run-checks.js threats`).

import { threatMap, threatsAt, safestCell } from "../threats.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

const melee = (damage) => ({ minRange: 1, maxRange: 1, afterMove: true, damage });
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, air: {}, structure: { zone: true } },
  locomotions: {
    foot: { layer: "surface", family: "land" },
    tread: { layer: "surface", family: "land" },
    rotor: { layer: "air", family: "air" },
  },
  terrains: {
    field: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    wood: { moveCosts: { foot: 1, tread: 2, rotor: 1 }, cover: 50, conceals: true },
  },
  zones: {},
  weapons: {
    rifle: melee({ troop: 40, armor: 10 }),
    // L'artillerie : de 2 à 3 pas, jamais après un déplacement.
    shell: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50, armor: 50 } },
    // La défense antiaérienne : rien contre ce qui est au sol.
    flak: melee({ air: 70 }),
  },
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 2, weapons: { secondary: "rifle" } },
    artillery: { class: "armor", locomotion: "tread", movement: 2, ammo: 1, weapons: { primary: "shell" } },
    flak: { class: "armor", locomotion: "tread", movement: 2, ammo: 1, weapons: { primary: "flak" } },
    copter: { class: "air", locomotion: "rotor", movement: 3 },
  },
});

// Une partie sur une seule ligne de `width` cases (des champs, sauf
// `woods`, les colonnes boisées). Le rouge et le bleu sont alliés, le vert
// est leur ennemi ; le rouge joue. `units` : [type, faction, x, changes?],
// toutes sur la ligne 0, ids dans cet ordre.
function scene(units, { width = 9, woods = [], fog = false } = {}) {
  const state = createGame(
    {
      terrain: [Array.from({ length: width }, (_, x) => (woods.includes(x) ? "wood" : "field"))],
      fog,
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x]) => ({ type, faction, x, y: 0 })),
      zones: [],
    },
    content
  );
  units.forEach(([, , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  return state;
}

// Les colonnes de la ligne 0 que menace l'unité `unitId`, vues du rouge.
function struck(state, unitId, viewer = "red") {
  const map = threatMap(state, content, viewer);
  return map.cells.flatMap((list, x) => (list.some((threat) => threat.unitId === unitId) ? [x] : []));
}

export default function checkThreats(run) {
  run.section("portée des armes", () => {
    // L'artillerie verte en 4 : de 2 à 3 pas, sans bouger.
    run.same("sans tir après déplacement : la portée depuis sa case, minimum compris", [1, 2, 6, 7], struck(scene([["grunt", "red", 0], ["artillery", "green", 4]]), 2));
    // Le fantassin vert en 0 : 2 cases de mouvement, puis 1 de portée.
    run.same("tir après déplacement : le mouvement, puis la portée", [0, 1, 2, 3], struck(scene([["grunt", "red", 8], ["grunt", "green", 0]]), 2));
    run.same("sans munitions : aucune menace", [], struck(scene([["grunt", "red", 0], ["artillery", "green", 4, { ammo: 0 }]]), 2));
    // Un état où l'unité a déjà servi : à son prochain tour, tout son mouvement.
    run.same(
      "unité qui a servi : tout son mouvement quand même",
      [0, 1, 2, 3],
      struck(scene([["grunt", "red", 8], ["grunt", "green", 0, { status: "done", spent: 2 }]]), 2)
    );
  });

  run.section("trajets", () => {
    // Le fantassin rouge en 1 barre la route au fantassin vert en 0, qui ne
    // frappe alors que depuis sa case.
    run.same("un ennemi visible bloque : la menace s'arrête à lui", [1], struck(scene([["grunt", "red", 1], ["grunt", "green", 0]]), 2));
    // Caché dans le bois, le rouge ne bloque rien : le vert ne le voit pas.
    run.same(
      "une unité furtive cachée ne bloque pas l'ennemi, qui ne la voit pas",
      [0, 1, 2, 3],
      struck(scene([["grunt", "red", 1, { hidden: true }], ["grunt", "green", 0]], { woods: [1] }), 2)
    );
  });

  run.section("ce que sait la faction", () => {
    const blind = scene([["grunt", "red", 0], ["grunt", "green", 8]], { width: 9, fog: true });
    run.same("sous le brouillard : un ennemi hors de vue ne menace pas", [], struck(blind, 2));
    const hidden = scene([["grunt", "red", 0], ["grunt", "green", 2, { hidden: true }]], { woods: [2] });
    run.same("une unité furtive cachée ne menace pas", [], struck(hidden, 2));
  });

  run.section("lire une case", () => {
    // Le rouge en 0, un fantassin vert en 3, un engin antiaérien vert en 4,
    // une artillerie bleue en 7, un bois en 6. Le fantassin vert peut finir
    // en 1, 2, 3 ou 5 (4 est occupé) ; l'antiaérien en 2, 4 ou 5 (le bois
    // coûte 2 aux chenilles).
    const state = scene([["grunt", "red", 0], ["grunt", "green", 3], ["flak", "green", 4], ["artillery", "blue", 7]], { woods: [6] });
    const map = threatMap(state, content, "red");
    const at = (x, options) => threatsAt(state, content, map, x, 0, options).map((threat) => `${threat.unitId}:${threat.slot}:${threat.damage}`);
    run.same("sans sujet : les ennemis, par id, sans dégâts", ["2:null:null", "3:null:null"], at(3));
    run.same("les armes qui atteignent la case", ["secondary"], threatsAt(state, content, map, 2, 0)[0].slots);
    run.same("côté allié : les siens et ses alliés", ["4:null:null"], at(5, { side: "allied" }));
    const grunt = state.units[0];
    run.same("un sujet : seules les armes qui visent sa classe, avec les dégâts", ["2:secondary:40"], at(2, { subject: grunt }));
    // En 6, un bois : la couverture de 50 % divise les dégâts.
    run.same("la couverture de la case du sujet compte", ["2:secondary:20"], at(6, { subject: grunt }));
    const copter = { ...grunt, id: 99, type: "copter" };
    run.same("un sujet aérien : l'antiaérien, pas le fusil", ["3:primary:70"], at(5, { subject: copter }));
    // En 4, l'antiaérien vert sous le feu bleu : côté allié, avec lui pour
    // sujet, l'artillerie bleue (3 pas).
    run.same("côté allié, un ennemi pour sujet : ce qu'on peut lui infliger", ["4:primary:50"], at(4, { side: "allied", subject: state.units[2] }));
  });

  run.section("la case sûre la plus proche", () => {
    // Sur 12 cases : le rouge en 0, le fantassin vert en 3, qui frappe de 0
    // à 6 (le rouge lui barre la route) ; l'artillerie bleue en 11 couvre 8
    // et 9 ; un bois en 2.
    const state = scene([["grunt", "red", 0], ["grunt", "green", 3], ["artillery", "blue", 11]], { width: 12, woods: [2] });
    const map = threatMap(state, content, "red");
    const grunt = state.units[0];
    const pick = (options) => {
      const found = safestCell(state, content, map, { x: 0, y: 0 }, options);
      return found && `${found.x}:${found.safe}:${found.level}:${found.count}`;
    };
    run("la plus proche hors de toute menace", "7:true:0:0", pick({ subject: grunt }));
    run("à l'abri ET couverte par les siens", "8:true:0:0", pick({ subject: grunt, covered: true }));
    // Parmi 1 et 2 seulement, toutes deux menacées : le bois de 2, où le fusil
    // ne fait que 20, l'emporte sur 1, plus proche, où il fait 40.
    run("aucune sûre : la moins menacée, la couverture comprise", "2:false:20:1", pick({ subject: grunt, cells: [{ x: 1, y: 0 }, { x: 2, y: 0 }] }));
    run("sans sujet : la plus proche sans aucune menace", "7:true:0:0", pick({}));
    // Le sujet ne se couvre pas lui-même : seul, sans allié, rien n'est couvert.
    const alone = scene([["artillery", "red", 0], ["grunt", "green", 9]], { width: 12 });
    run(
      "aucune case couverte : null (le sujet ne se couvre pas lui-même)",
      null,
      safestCell(alone, content, threatMap(alone, content, "red"), { x: 0, y: 0 }, { subject: alone.units[0], covered: true })
    );
    // Une case occupée n'est pas une place pour le sujet.
    const crowded = scene([["grunt", "red", 0], ["grunt", "green", 3], ["grunt", "red", 7]], { width: 12 });
    const blocked = safestCell(crowded, content, threatMap(crowded, content, "red"), { x: 0, y: 0 }, { subject: crowded.units[0] });
    run("une case occupée n'est pas candidate", 8, blocked.x);
  });
}
