// Vérifications — domaine « soundscape » : ce qui sonne sur la carte, les
// nombres et non le son lui-même : les présences des unités autour du curseur
// (view/presences.js), l'animation d'un déplacement (view/movements.js), leur
// place à l'oreille (view/spatial.js), et le tableau des boucles de chaque
// type (config/sounds.js/units). Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js soundscape`).

import { presencesAround, audibleUnits } from "../../view/presences.js";
import { moveTiming, motionAt, wakeLevelAt, pathLength, pointOnPath, makeMovements, stepsTaken } from "../../view/movements.js";
import { depthFilters, makeEar } from "../../view/spatial.js";
import { driftAt, unitRate } from "../../view/unit-sounds.js";
import { footstepGround, strideOf } from "../../view/footsteps.js";
import { SOUNDS } from "../../config/sounds.js";
import { CONTENT } from "../../data/content/index.js";
import { createGame } from "../game.js";
import { visibleUnits } from "../visibility.js";
import { validateContent } from "../content.js";

// Un contenu à part : deux véhicules au même moteur, un autre moteur, une
// troupe silencieuse, un éclaireur furtif.
const content = validateContent({
  factions: { red: {}, green: {} },
  classes: { machine: {} },
  locomotions: { wheels: { layer: "surface", family: "land" }, wings: { layer: "air", family: "air" } },
  terrains: { field: { moveCosts: { wheels: 1, wings: 1 }, cover: 0 } },
  zones: {},
  weapons: {},
  units: {
    truck: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    van: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    tank: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    squad: { class: "machine", locomotion: "wheels", movement: 3, vision: 1 },
    jet: { class: "machine", locomotion: "wings", movement: 3, vision: 1 },
  },
});
const sounds = { truck: { engine: "engine" }, van: { engine: "engine" }, tank: { engine: "tracks", wake: "other" }, squad: {}, jet: { engine: "jet" } };
const drifts = { wings: { radius: 0.4, turnMs: 8000, pitch: 0.02 } };
const space = { panPerColumn: 0.4, southLowpassHz: [20000, 500, 300], northHighpassHz: [20, 180, 300] };
const settings = { levels: [1, 0.5, 0.25], maxVoices: 12 };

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

const heardFrom = (state) => audibleUnits(visibleUnits(state, content, state.currentFaction), content, sounds, drifts);
const around = (state, x, y, changes = {}, timeMs = 0) => presencesAround(heardFrom(state), { x, y }, timeMs, { ...settings, ...changes }, space);
// L'essentiel d'une voix, arrondi : « son volume côté ».
const brief = (voices) => voices.map(({ sound, level, pan }) => `${sound.split("/").pop()} ${level} ${Math.round(pan * 100) / 100}`);

export default function checkSoundscape(run) {
  run.section("le tableau des sons", () => {
    run.same("chaque type d'unité du jeu a sa ligne, et elle seule", Object.keys(CONTENT.units).sort(), Object.keys(SOUNDS.units).sort());
    const uses = new Set(Object.values(SOUNDS.units).flatMap((entry) => Object.keys(entry)));
    run.same("seulement des usages connus", ["engine", "steps", "wake"], [...uses].sort());
    const profileOf = (type) => SOUNDS.movements.profiles[CONTENT.units[type].locomotion];
    const having = (use) => Object.keys(SOUNDS.units).filter((type) => SOUNDS.units[type][use]);
    run.same("chaque type qui a un moteur ou des pas a son profil", [], [...having("engine"), ...having("steps")].filter((type) => !profileOf(type)));
    run.same("chaque type qui a un sillage a son réglage", [], having("wake").filter((type) => !profileOf(type)?.wake));
  });

  run.section("le volume et le côté", () => {
    const state = scene([["truck", 3, 2]]);
    run.same("sur la case : plein volume, au centre", ["engine 1 0"], brief(around(state, 3, 2)));
    run.same("une case à gauche de l'unité : moitié, à droite", ["engine 0.5 0.4"], brief(around(state, 2, 2)));
    run.same("deux cases à droite de l'unité : un quart, à gauche", ["engine 0.25 -0.8"], brief(around(state, 5, 2)));
    run.same("en diagonale : deux cases", ["engine 0.25 0.4"], brief(around(state, 2, 1)));
    run.same("au-dessus : au centre", ["engine 0.5 0"], brief(around(state, 3, 1)));
    run.same("à trois cases : rien", [], around(state, 0, 2));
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
      const { lowpassHz, highpassHz } = depthFilters(row, space);
      return [Math.round(lowpassHz), Math.round(highpassHz)];
    };
    run.same("sur la rangée du curseur : le son intact", [20000, 20], hz(0));
    run.same("au sud : sans ses aigus, de plus en plus", [[500, 20], [300, 20]], [hz(1), hz(2)]);
    run.same("au nord : sans ses graves, de plus en plus", [[20000, 180], [20000, 300]], [hz(-1), hz(-2)]);
    run.same("entre deux rangées : à mi-chemin pour l'oreille (logarithmique)", [[3162, 20], [20000, 60]], [hz(0.5), hz(-0.5)]);
    run.same("plus loin que la courbe : sa dernière valeur", [[300, 20], [20000, 300]], [hz(4), hz(-4)]);
  });

  run.section("la dérive des appareils aériens", () => {
    run.same("seulement des locomotions du jeu", [], Object.keys(SOUNDS.loops.drift).filter((id) => !CONTENT.locomotions[id]));
    run.same("moins d'une demi-case : l'appareil reste au plus près de la sienne", true, Object.values(SOUNDS.loops.drift).every(({ radius }) => radius < 0.5));
    // Dix minutes, un relevé tous les quarts de seconde, pour deux unités.
    const track = (id) => Array.from({ length: 2400 }, (_, i) => driftAt(id, i * 250, drifts.wings));
    const [first, second] = [track(1), track(2)];
    run.same("jamais au-delà du rayon, dans aucun sens", true, [...first, ...second].every(({ x, y }) => Math.abs(x) <= 0.4 && Math.abs(y) <= 0.4));
    run.same("la hauteur reste dans l'écart réglé", true, [...first, ...second].every(({ bend }) => Math.abs(bend - 1) <= 0.02));
    run.same("il passe de chaque côté de sa case, au nord comme au sud", true, [1, -1].every((sign) => first.some(({ x }) => x * sign > 0.25) && first.some(({ y }) => y * sign > 0.25)));
    run.same("deux appareils ne volent pas en formation", true, first.some(({ x }, i) => Math.abs(x - second[i].x) > 0.4));

    const state = scene([["jet", 3, 2], ["truck", 3, 2 + 1]]);
    const levels = (x, y) => Array.from({ length: 40 }, (_, i) => around(state, x, y, {}, i * 500));
    run.same("sur sa case, il s'entend toujours mieux que d'une case voisine", true, levels(3, 2).every(([jet]) => jet.sound.endsWith("/jet") && jet.level > 0.5));
    run.same("une unité au sol ne bouge pas", 1, new Set(levels(3, 3).map((voices) => voices.find(({ sound }) => sound.endsWith("/engine"))).map(({ level, pan, row, bend }) => [level, pan, row, bend].join())).size);
    run.same("à trois cases, il ne s'entend jamais", true, levels(0, 2).every((voices) => voices.length === 0));
  });

  run.section("plusieurs unités", () => {
    const state = scene([["truck", 2, 2], ["van", 4, 2], ["tank", 3, 1]]);
    const voices = around(state, 3, 2);
    run.same("une voix par unité, même au même son, chacune de son côté", ["engine 0.5 -0.4", "engine 0.5 0.4", "tracks 0.5 0"], brief(voices));
    run.same("deux unités voisines n'ont pas la même vitesse", true, Math.abs(unitRate(1, 0.04) - unitRate(2, 0.04)) > 0.01);
    run.same("la vitesse reste dans l'écart réglé", true, Array.from({ length: 200 }, (_, id) => unitRate(id, 0.04)).every((rate) => Math.abs(rate - 1) <= 0.0401));
    run.same("au plus le nombre de voix réglé, les plus fortes", ["engine 1 0"], brief(around(state, 2, 2, { maxVoices: 1 })));
  });

  run.section("le brouillard", () => {
    const hidden = scene([["truck", 1, 2], ["tank", 4, 2, "green"]], { fog: true });
    run.same("une unité adverse hors de vue ne s'entend pas", [], around(hidden, 4, 2));
    const seen = scene([["truck", 3, 2], ["tank", 4, 2, "green"]], { fog: true });
    run.same("en vue, elle s'entend", ["tracks 1 0", "engine 0.5 -0.4"], brief(around(seen, 4, 2)));
  });

  run.section("l'écoute", () => {
    const ear = makeEar({ glideMs: 200, maxGlideCells: 5 });
    run.same("posée d'abord sur le curseur", { x: 2, y: 2 }, ear.follow(16, { x: 2, y: 2 }));
    const cursor = { x: 3, y: 2 };
    const first = ear.follow(16, cursor);
    run.same("puis elle glisse : partie, pas arrivée", true, first.x > 2 && first.x < 3 && first.y === 2);
    let place = first;
    for (let ms = 16; ms < 200; ms += 16) place = ear.follow(16, cursor);
    run.same("presque arrivée au temps réglé", true, place.x > 2.94);
    for (let ms = 0; ms < 400; ms += 16) place = ear.follow(16, cursor);
    run.same("puis arrivée, exactement", cursor, place);
    run.same("un trajet trop long ne glisse pas", { x: 8, y: 4 }, ear.follow(16, { x: 8, y: 4 }));
    ear.reset();
    run.same("remise à zéro, elle se pose d'un coup", { x: 7, y: 4 }, ear.follow(16, { x: 7, y: 4 }));
  });

  run.section("la courbe d'un déplacement", () => {
    const pace = { fullMoveMs: 1400, rampMs: 400 };
    const long = moveTiming(7, 7, pace);
    run.same("un déplacement complet : son temps, plus une rampe", { rampMs: 400, peak: 1, totalMs: 1800 }, long);
    run.same("le même pour une unité lente", long, moveTiming(4, 4, pace));
    run.same("à chemin égal, une unité lente met plus longtemps", true, moveTiming(3, 4, pace).totalMs > moveTiming(3, 9, pace).totalMs);
    const short = moveTiming(1, 9, pace);
    run.same("une seule case : un régime partiel", true, short.peak > 0.5 && short.peak < 1);
    for (const [name, timing] of [["long", long], ["court", short]]) {
      const samples = Array.from({ length: 201 }, (_, i) => motionAt(timing, (timing.totalMs * i) / 200));
      run.same(`${name} : du départ à l'arrivée, à l'arrêt aux deux bouts`, [0, 0, 1, 0], [samples[0].progress, samples[0].regime, samples.at(-1).progress, samples.at(-1).regime]);
      run.same(`${name} : jamais en arrière, jamais un bond`, true, samples.slice(1).every(({ progress }, i) => progress >= samples[i].progress && progress - samples[i].progress < 0.02));
      run.same(`${name} : le régime culmine où il faut`, true, Math.abs(Math.max(...samples.map(({ regime }) => regime)) - timing.peak) < 0.01);
      run.same(`${name} : à mi-temps, à mi-chemin`, 0.5, Math.round(samples[100].progress * 1e6) / 1e6);
    }
    run.same("après la fin, toujours à l'arrivée", { progress: 1, regime: 0 }, motionAt(long, 5000));
  });

  run.section("le trajet", () => {
    const path = [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 3 }];
    run.same("sa longueur en cases", 3, pathLength(path));
    run.same("un point en chemin, et ce qui reste devant", { point: { x: 2, y: 1.5 }, ahead: path.slice(2) }, pointOnPath(path, 1.5));
    run.same("au bout", { point: path[3], ahead: [] }, pointOnPath(path, 3));
  });

  run.section("le sillage", () => {
    const wake = { cruiseLevel: 0.7, surgeLevel: 1, fallMs: 1000 };
    const timing = moveTiming(5, 5, { fullMoveMs: 2000, rampMs: 600 });
    const at = (ms) => Math.round(wakeLevelAt(timing, wake, ms) * 1000) / 1000;
    const { totalMs, rampMs } = timing;
    run.same("silence, pleine vitesse, pic à l'arrêt, silence", [0, 0.7, 1, 0], [0, totalMs / 2, totalMs, totalMs + 1000].map(at));
    const slowing = Array.from({ length: 50 }, (_, i) => at(totalMs - rampMs + (rampMs * i) / 49));
    run.same("aucun creux pendant qu'il ralentit", true, slowing.slice(1).every((level, i) => level >= slowing[i]));
    const short = moveTiming(1, 9, { fullMoveMs: 2000, rampMs: 600 });
    run.same("un pic moindre après un court trajet", true, wakeLevelAt(short, wake, short.totalMs) < 0.8);
  });

  run.section("de la présence au déplacement, et retour", () => {
    const volumes = { volume: 0.4, restVolume: 0.3 };
    // Toutes les frames d'un trajet de trois cases vers l'est, entendues
    // depuis `ear`.
    const travel = (type, ear) => {
      const movements = makeMovements({ content: CONTENT });
      movements.start({ id: 1, type }, [0, 1, 2, 3].map((x) => ({ x, y: 0 })));
      const frames = [];
      for (let timeMs = 0; timeMs < 10000; timeMs += 5) {
        const heard = movements.step(5, { ear, timeMs, ...volumes }).voices;
        if (heard.length === 0) break;
        const gainOf = (folder) => heard.find(({ sound }) => sound.includes(folder))?.gain;
        frames.push({ gain: gainOf("/loops/"), wake: gainOf("/moves/") });
      }
      return frames;
    };
    const presenceGain = (type, x, ear) => {
      const [voice] = presencesAround(audibleUnits([{ id: 1, type, x, y: 0 }], CONTENT), ear);
      return (voice?.level ?? 0) * volumes.restVolume;
    };
    const near = (a, b) => Math.abs(a - b) < 0.005;
    for (const [where, ear] of [["sur l'arrivée", { x: 3, y: 0 }], ["à une case", { x: 3, y: 1 }], ["au loin", { x: 3, y: 4 }]]) {
      const frames = travel("scout", ear);
      run.same(`${where} : pas de sillage sur terre`, true, frames.every(({ wake }) => wake === undefined));
      run.same(`${where} : part du volume de sa présence`, true, near(frames[0].gain, presenceGain("scout", 0, ear)));
      run.same(`${where} : y revient`, true, near(frames.at(-1).gain, presenceGain("scout", 3, ear)));
      run.same(`${where} : sans saut`, true, frames.slice(1).every(({ gain }, i) => Math.abs(gain - frames[i].gain) < 0.01));
    }
    const ship = travel("corvette", { x: 3, y: 0 });
    const arrival = ship.findIndex(({ gain }) => gain === undefined);
    run.same("un navire : le moteur aussi part de sa présence et y revient", true, near(ship[0].gain, presenceGain("corvette", 0, { x: 3, y: 0 })) && near(ship[arrival - 1].gain, volumes.restVolume));
    run.same("son sillage part du silence et y retourne", true, ship[0].wake < 0.01 && ship.at(-1).wake < 0.01);
    run.same("au plus fort à l'arrivée, il s'entend encore après", true, ship[arrival].wake > 0.3 && ship.length - arrival > 150);
    run.same("un moteur et un sillage du même nom sont deux sons", 2, (() => {
      const movements = makeMovements({ content: CONTENT });
      movements.start({ id: 1, type: "submarine" }, [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
      return new Set(movements.step(5, { ear: { x: 0, y: 0 }, timeMs: 0, ...volumes }).voices.map(({ sound }) => sound)).size;
    })());
  });

  run.section("les pas", () => {
    const settings = { perCell: 3, terrains: { field: "grass", lake: "swim" }, zones: { city: "stone" }, fallback: "boots", gaits: { swim: { perCell: 1.5 } } };
    const state = { terrain: [["field", "lake", "road"]], zones: [{ type: "city", x: 0, y: 0 }, { type: "port", x: 2, y: 0 }] };
    const at = (x, changes = {}) => footstepGround({ ...state, ...changes }, { x, y: 0 }, settings);
    run.same("la zone d'abord, sinon le terrain", ["stone", "swim"], [at(0), at(1)]);
    run.same("une zone sans entrée : le jeu par défaut, pas le terrain dessous", "boots", at(2));
    run.same("un terrain sans entrée : le jeu par défaut", "boots", at(2, { zones: [] }));
    run.same("une brasse vaut deux pas", strideOf("grass", settings) * 2, strideOf("swim", settings));

    // Les pas de l'infanterie sur trois cases, et l'heure de chacun.
    const walk = (groundAt) => {
      const timing = moveTiming(3, 3, { fullMoveMs: 2100, rampMs: 300 });
      const move = { points: [0, 1, 2, 3].map((x) => ({ x, y: 0 })), length: 3, timing, elapsedMs: 0, nextStep: 0, lastStep: null };
      const steps = [];
      for (; move.elapsedMs <= timing.totalMs + 100; move.elapsedMs += 5) for (const step of stepsTaken(move, groundAt)) steps.push({ ...step, ms: move.elapsedMs });
      return steps;
    };
    const steps = walk(() => SOUNDS.footsteps.fallback);
    const gaps = steps.slice(1).map(({ ms }, i) => ms - steps[i].ms);
    run.same("trois pas par case, le premier au départ, le dernier à l'arrivée", [10, 0, 3], [steps.length, steps[0].point.x, steps.at(-1).point.x]);
    run.same("espacés au départ et à l'arrêt, serrés en route", true, gaps[0] > gaps[4] && gaps.at(-1) > gaps[4]);
    const swimming = walk(({ x }) => (x >= 2 ? "swim" : SOUNDS.footsteps.fallback));
    run.same("dans l'eau, il nage : moins de brasses que de pas", true, swimming.length < steps.length && swimming.at(-1).ground === "swim");
    run.same("chaque pas a le sol de sa case", ["boots_walk", "swim"], [...new Set(swimming.map(({ ground }) => ground))]);
  });
}
