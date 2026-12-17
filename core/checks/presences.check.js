// Vérifications — domaine « presences » : les boucles des unités autour du
// curseur (view/presences.js), ce qui DEVRAIT sonner et non le son lui-même,
// et le tableau des boucles de chaque type (config/sounds.js/units). Lancées
// par core/checks/index.js/runChecks (`node tools/run-checks.js presences`).

import { presencesAround, audibleUnits, depthFilters } from "../../view/presences.js";
import { SOUNDS } from "../../config/sounds.js";
import { CONTENT } from "../../data/content/index.js";
import { createGame } from "../game.js";
import { validateContent } from "../content.js";

// Un contenu à part : deux véhicules au même moteur, un autre moteur, une
// troupe silencieuse, un éclaireur furtif.
const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { machine: {} },
  locomotions: { wheels: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { wheels: 1 }, cover: 0 } },
  zones: {},
  weapons: {},
  units: {
    truck: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    van: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    tank: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    squad: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
  },
});
const sounds = { truck: { presence: "engine" }, van: { presence: "engine" }, tank: { presence: "tracks", move: "other" }, squad: { move: "boots" } };
const settings = { levels: [1, 0.5, 0.25], panPerColumn: 0.4, southLowpassHz: [20000, 500, 300], northHighpassHz: [20, 180, 300], maxVoices: 12, detune: 0.04 };

// Un champ de 9 sur 5, le rouge joue. `units` : [type, x, y, faction = red].
function scene(units, { fog = false } = {}) {
  return createGame(
    {
      terrain: Array.from({ length: 5 }, () => Array(9).fill("field")),
      fog,
      factions: [{ id: "red" }, { id: "green" }],
      // Une troupe silencieuse par faction, au loin : une faction sans unité
      // serait éliminée.
      units: [["squad", 8, 4], ["squad", 8, 3, "green"], ...units].map(([type, x, y, faction = "red"]) => ({ type, faction, x, y })),
      zones: [],
    },
    content
  );
}

const around = (state, x, y, changes = {}) => presencesAround(audibleUnits(state, content, sounds), { x, y }, { ...settings, ...changes });
// L'essentiel d'une voix, arrondi : « son volume côté ».
const brief = (voices) => voices.map(({ sound, level, pan }) => `${sound} ${level} ${Math.round(pan * 100) / 100}`);

export default function checkPresences(run) {
  run.section("le tableau des sons", () => {
    run.same("chaque type d'unité du jeu a sa ligne, et elle seule", Object.keys(CONTENT.units).sort(), Object.keys(SOUNDS.units).sort());
    const uses = new Set(Object.values(SOUNDS.units).flatMap((entry) => Object.keys(entry)));
    run.same("seulement des usages connus", ["move", "presence"], [...uses].sort());
  });

  run.section("le volume et le côté", () => {
    const state = scene([["truck", 3, 2]]);
    run.same("sur la case : plein volume, au centre", ["engine 1 0"], brief(around(state, 3, 2)));
    run.same("une case à gauche de l'unité : moitié, à droite", ["engine 0.5 0.4"], brief(around(state, 2, 2)));
    run.same("deux cases à droite de l'unité : un quart, à gauche", ["engine 0.25 -0.8"], brief(around(state, 5, 2)));
    run.same("en diagonale : deux cases", ["engine 0.25 0.4"], brief(around(state, 2, 1)));
    run.same("au-dessus : au centre", ["engine 0.5 0"], brief(around(state, 3, 1)));
    run.same("à trois cases : rien", [], around(state, 0, 2));
    run.same("le côté ne dépasse jamais un bord", ["engine 0.25 1"], brief(around(state, 1, 2, { panPerColumn: 0.8 })));
    run.same("un type sans présence se tait, même avec un déplacement", [], around(scene([["squad", 3, 2]]), 3, 2));
  });

  run.section("entre deux cases, pendant un glissement", () => {
    const state = scene([["truck", 3, 2]]);
    run.same("à mi-chemin : le volume et le côté à mi-chemin", ["engine 0.75 0.2"], brief(around(state, 2.5, 2)));
    run.same("une unité entre dans la portée depuis le silence", ["engine 0.125 1"], brief(around(state, 0.5, 2)));
    run.same("la rangée, négative au nord", [-0.5, 0.5], [around(state, 3, 2.5)[0].row, around(state, 3, 1.5)[0].row]);
  });

  run.section("la profondeur", () => {
    const hz = (row) => {
      const { lowpassHz, highpassHz } = depthFilters(row, settings);
      return [Math.round(lowpassHz), Math.round(highpassHz)];
    };
    run.same("sur la rangée du curseur : le son intact", [20000, 20], hz(0));
    run.same("au sud : sans ses aigus, de plus en plus", [[500, 20], [300, 20]], [hz(1), hz(2)]);
    run.same("au nord : sans ses graves, de plus en plus", [[20000, 180], [20000, 300]], [hz(-1), hz(-2)]);
    run.same("entre deux rangées : à mi-chemin pour l'oreille (logarithmique)", [[3162, 20], [20000, 60]], [hz(0.5), hz(-0.5)]);
    run.same("plus loin que la courbe : sa dernière valeur", [[300, 20], [20000, 300]], [hz(4), hz(-4)]);
  });

  run.section("plusieurs unités", () => {
    const state = scene([["truck", 2, 2], ["van", 4, 2], ["tank", 3, 1]]);
    const voices = around(state, 3, 2);
    run.same("une voix par unité, même au même son, chacune de son côté", ["engine 0.5 -0.4", "engine 0.5 0.4", "tracks 0.5 0"], brief(voices));
    run.same("des clés toutes différentes", 3, new Set(voices.map(({ key }) => key)).size);
    run.same("deux unités au même son n'ont pas la même vitesse", true, voices[0].rate !== voices[1].rate);
    run.same("la vitesse reste dans l'écart réglé", true, voices.every(({ rate }) => Math.abs(rate - 1) <= settings.detune));
    run.same("au plus le nombre de voix réglé, les plus fortes", ["engine 1 0"], brief(around(state, 2, 2, { maxVoices: 1 })));
  });

  run.section("le brouillard", () => {
    const hidden = scene([["truck", 1, 2], ["tank", 4, 2, "green"]], { fog: true });
    run.same("une unité adverse hors de vue ne s'entend pas", [], around(hidden, 4, 2));
    const seen = scene([["truck", 3, 2], ["tank", 4, 2, "green"]], { fog: true });
    run.same("en vue, elle s'entend", ["tracks 1 0", "engine 0.5 -0.4"], brief(around(seen, 4, 2)));
  });
}
