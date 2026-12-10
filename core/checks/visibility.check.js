// Vérifications du core — domaine « visibility ». La vue de faction
// (core/visibility.js) : les cases et les unités qu'une faction voit, avec ou
// sans brouillard, la vision partagée entre alliés, et ce que chaque faction
// sait du propriétaire des zones, mis à jour par les gestes du tour et
// vérifié à la relecture d'un état. Lancées par core/checks/index.js/
// runChecks (`node tools/run-checks.js visibility`).

import { visibleCells, visibleUnits, canSee, cellIndex, refreshKnowledge, knownFaction, unitVision } from "../visibility.js";
import { createGame, validateGameState, zoneAt } from "../game.js";
import { moveUnit } from "../turn.js";
import { validateContent } from "../content.js";

// Un contenu à part : un éclaireur qui voit à 2, une sentinelle à 1, un
// drone à 2 (une autre classe) ; une tour qui voit à 2, une cabane aveugle ;
// un sommet, où la troupe voit 2 cases plus loin.
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, machine: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1 }, cover: 0 }, peak: { moveCosts: { foot: 1 }, cover: 0, visionBonus: { troop: 2 } } },
  zones: {
    tower: { class: "structure", moveCosts: { foot: 1 }, cover: 0, vision: 2 },
    hut: { class: "structure", moveCosts: { foot: 1 }, cover: 0, vision: 0 },
  },
  weapons: {},
  units: {
    scout: { class: "troop", locomotion: "foot", movement: 3, vision: 2 },
    sentry: { class: "troop", locomotion: "foot", movement: 3, vision: 1 },
    drone: { class: "machine", locomotion: "foot", movement: 3, vision: 2 },
  },
});

// Un champ de 9 sur 3. Le rouge et le bleu sont alliés, le vert est seul.
//   éclaireur rouge en (0, 1), sentinelle bleue en (8, 1), sentinelle verte
//   en (4, 1) ;
//   tour rouge en (4, 2) (elle voit la sentinelle verte), cabane rouge en
//   (6, 0) (aveugle), tour verte en (2, 0), cabane neutre en (8, 2).
function scene({ fog = true } = {}) {
  return createGame(
    {
      terrain: Array.from({ length: 3 }, () => Array(9).fill("field")),
      fog,
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: [
        { type: "scout", faction: "red", x: 0, y: 1 },
        { type: "sentry", faction: "blue", x: 8, y: 1 },
        { type: "sentry", faction: "green", x: 4, y: 1 },
      ],
      zones: [
        { type: "tower", x: 2, y: 0, faction: "green" },
        { type: "hut", x: 6, y: 0, faction: "red" },
        { type: "tower", x: 4, y: 2, faction: "red" },
        { type: "hut", x: 8, y: 2 },
      ],
    },
    content
  );
}

const sees = (state, faction, x, y) => canSee(state, content, faction, x, y);
const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkVisibility(run) {
  run.section("sans brouillard", () => {
    const state = scene({ fog: false });
    run("toutes les cases", 27, visibleCells(state, content, "red").size);
    run("toutes les unités", 3, visibleUnits(state, content, "red").length);
    run("par défaut, une carte est sans brouillard", false, createGame(mapOf(scene()), content).fog);
  });

  run.section("cases vues sous le brouillard", () => {
    const state = scene();
    run("à portée de l'éclaireur, en pas : (2, 1)", true, sees(state, "red", 2, 1));
    run("à portée en deux sens : (1, 0)", true, sees(state, "red", 1, 0));
    run("jamais en diagonale au-delà de la portée : (2, 0)", false, sees(state, "red", 2, 0));
    run("hors de toute portée : (3, 0)", false, sees(state, "red", 3, 0));
    run("la vision d'un allié est partagée : (7, 1)", true, sees(state, "red", 7, 1));
    run("une zone voit à sa portée : (4, 0)", true, sees(state, "red", 4, 0));
    run("une zone de vision 0 ne voit pas même sa case : (6, 0)", false, sees(state, "red", 6, 0));
    run("la cabane neutre, vue grâce à la sentinelle bleue : (8, 2)", true, sees(state, "red", 8, 2));
    run("le vert voit avec sa tour : (1, 0)", true, sees(state, "green", 1, 0));
    run("le vert ne voit pas l'éclaireur rouge", false, sees(state, "green", 0, 1));
    run("l'index d'une case : ligne × largeur + colonne", 13, cellIndex(state, 4, 1));
  });

  run.section("unités vues sous le brouillard", () => {
    const state = scene();
    const ids = (faction) => visibleUnits(state, content, faction).map((unit) => unit.id);
    run.same("le rouge : la sienne, l'alliée, et la verte que sa tour voit", [1, 2, 3], ids("red"));
    run.same("le vert : la sienne seulement", [3], ids("green"));
    const far = structuredClone(state);
    far.zones[2].faction = "green";
    far.zones[2].known = { red: "green", green: "green", blue: "green" };
    run.same("sans la tour, le rouge ne voit plus la verte", [1, 2], visibleUnits(far, content, "red").map((unit) => unit.id));
    run("une alliée se voit toujours, même hors de toute vision", true, visibleUnits(state, content, "blue").some((unit) => unit.id === 1));
  });

  run.section("ce que savent les factions des zones", () => {
    const state = scene();
    run("au départ, la carte est connue : la tour verte, pour le rouge", "green", knownFaction(zoneAt(state, 2, 0), "red"));
    run("rien à apprendre : le même objet", state, refreshKnowledge(state, content));

    // Des prises que personne n'a encore racontées : on change la zone,
    // puis chaque faction apprend ce qu'elle doit.
    const changed = structuredClone(state);
    zoneAt(changed, 8, 2).faction = "green"; // vue par la sentinelle bleue
    zoneAt(changed, 2, 0).faction = null; // dans le brouillard du rouge
    zoneAt(changed, 6, 0).faction = "green"; // la cabane rouge, aveugle
    const learned = refreshKnowledge(changed, content);
    run("une zone vue : le rouge apprend son propriétaire", "green", knownFaction(zoneAt(learned, 8, 2), "red"));
    run("une zone dans son brouillard : le rouge garde le dernier vu", "green", knownFaction(zoneAt(learned, 2, 0), "red"));
    run("une zone qu'il croyait à lui : il apprend la perte, même sans la voir", "green", knownFaction(zoneAt(learned, 6, 0), "red"));
    run("son allié aussi : la zone était à son équipe", "green", knownFaction(zoneAt(learned, 6, 0), "blue"));
    run("le vert voit sa tour : il sait qu'elle est neutre", null, knownFaction(zoneAt(learned, 2, 0), "green"));
    run("un état mis à jour est valide", "valide", validity(learned));

    // Un geste du tour met à jour : l'éclaireur avance, voit la tour.
    const moved = moveUnit(changed, content, 1, 1, 1).state;
    run("après un déplacement, la tour vue : le rouge sait qu'elle est neutre", null, knownFaction(zoneAt(moved, 2, 0), "red"));
  });

  run.section("vision donnée par le sol", () => {
    // L'éclaireur rouge, une troupe, sur un sommet en (0, 1) : il voit à 4.
    const state = scene();
    state.terrain[1][0] = "peak";
    run("l'éclaireur au sommet voit à 2 + 2", 4, unitVision(state, content, state.units[0]));
    run("rien ne voit (3, 0) depuis le champ", false, sees(scene(), "red", 3, 0));
    run("depuis le sommet, il voit (3, 0), à 4 pas", true, sees(state, "red", 3, 0));
    const drone = structuredClone(state);
    drone.units[0].type = "drone";
    run("un drone, d'une autre classe, n'y gagne rien", 2, unitVision(drone, content, drone.units[0]));
    // La tour verte en (2, 0) remplace le sommet posé dessous.
    const zone = structuredClone(state);
    zone.terrain[0][2] = "peak";
    Object.assign(zone.units[0], { x: 2, y: 0 });
    run("sur une zone, le terrain dessous ne compte pas", 2, unitVision(zone, content, zone.units[0]));
  });

  run.section("validation", () => {
    const invalid = (label, edit) => {
      const state = scene();
      edit(state);
      run(`refusé : ${label}`, false, validateGameState(state, content).success);
    };
    run("un état neuf sous brouillard est valide", "valide", validity(scene()));
    const stale = scene();
    zoneAt(stale, 2, 0).faction = null;
    zoneAt(stale, 2, 0).known.green = null;
    run("accepté : une zone dans le brouillard, crue à son ancien propriétaire", "valide", validity(stale));
    invalid("brouillard ni vrai ni faux", (state) => (state.fog = "yes"));
    invalid("known absent", (state) => delete state.zones[0].known);
    invalid("known sans une faction", (state) => delete state.zones[0].known.blue);
    invalid("known avec une faction inconnue", (state) => (state.zones[0].known.pink = null));
    invalid("crue à une faction inconnue", (state) => (state.zones[0].known.red = "pink"));
    invalid("fausse sur une case vue", (state) => (zoneAt(state, 4, 2).known.green = null));
    invalid("fausse sur une zone de son équipe", (state) => (zoneAt(state, 6, 0).known.blue = null));
  });
}

// La carte d'un état neuf, pour en créer une variante.
function mapOf(state) {
  return {
    terrain: state.terrain,
    factions: state.factions.map(({ id, team }) => ({ id, team })),
    units: state.units.map(({ type, faction, x, y }) => ({ type, faction, x, y })),
  };
}
