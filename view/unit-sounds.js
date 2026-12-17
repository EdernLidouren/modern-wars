// LES BOUCLES DES UNITÉS — ce que la présence d'une unité (view/presences.js)
// et son déplacement (view/movements.js) ont en commun : son fichier, sa
// hauteur à elle, sa dérive si elle vole. C'est parce qu'ils les partagent
// qu'on passe de l'un à l'autre sans rien remarquer.
//
// Quel type a quelle boucle, pour quel usage : config/sounds.js/units. Un
// fichier absent se tait, sans gêner le jeu (tools/missing-sounds.js).

import { preloadOneShot } from "../lib/audio.js";
import { hasAsset, resolveAsset, assetKeyMembers } from "../lib/assets.js";
import { SOUNDS } from "../config/sounds.js";
import { makeVoice } from "./spatial-voice.js";

// La clé de pool du manifeste d'une boucle d'unité.
export const unitLoopKey = (name) => `assets/sounds/units/loops/${name}`;

// Décode d'avance toutes les boucles d'unité : lue à froid, la première
// entrerait en retard.
export function preloadUnitLoops() {
  const sounds = new Set(Object.values(SOUNDS.units).flatMap((uses) => Object.values(uses)));
  for (const sound of sounds) for (const path of assetKeyMembers(unitLoopKey(sound))) preloadOneShot(path);
}

// Les voix d'un usage (« presence » ou « move »), gardées même muettes, pour
// reprendre où elles en étaient.
export function makeUnitVoices(use) {
  // « id:son » -> voix. Le son fait partie de la clé : dans une autre partie,
  // le même id désigne une autre unité.
  const voices = new Map();
  return {
    // Une frame de plus. `wanted` : les voix qui devraient sonner,
    // [{ id, sound, level, pan, row, bend }] ; toute autre s'éteint.
    step(deltaMs, wanted, volume) {
      const heard = new Set();
      for (const voice of wanted) {
        const path = unitLoopKey(voice.sound);
        if (!hasAsset(path)) continue;
        const key = `${voice.id}:${voice.sound}`;
        if (!voices.has(key)) voices.set(key, makeVoice(resolveAsset(path), { key: `${use}:${voice.id}`, rate: unitRate(voice.id) }));
        voices.get(key).aim(voice);
        heard.add(key);
      }
      for (const [key, voice] of voices) {
        if (!heard.has(key)) voice.release();
        voice.step(deltaMs, volume);
      }
    },
    stop() {
      for (const voice of voices.values()) voice.stop();
    },
  };
}

// Un nombre propre à une unité, toujours le même, entre 0 et 1. Le nombre d'or
// étale les numéros voisins loin l'un de l'autre : deux unités produites à la
// suite ne sonnent jamais presque pareil.
const spread = (unitId) => (unitId * 0.618034) % 1;

// La vitesse de lecture propre à une unité, entre 1 - detune et 1 + detune.
export const unitRate = (unitId, detune = SOUNDS.loops.detune) => 1 + (spread(unitId) * 2 - 1) * detune;

const STILL = { x: 0, y: 0, bend: 1 };

// Où en est la dérive d'une unité à l'instant `timeMs` : son écart à sa place,
// en cases, et ce que sa vitesse de lecture devient. `drift` : son réglage
// (config/sounds.js/loops.drift) ; absent, l'unité tient en place.
// Un cercle, déformé par des ondes plus rapides dont aucune durée n'est
// multiple d'une autre : le trajet ne se répète pas, sans tirer au sort ni rien
// retenir d'une frame à l'autre. Chaque unité a son départ, son allure et son
// sens : deux avions voisins ne volent jamais en formation.
export function driftAt(unitId, timeMs, drift) {
  if (!drift) return STILL;
  const { radius, turnMs, pitch } = drift;
  const own = spread(unitId);
  const turns = (timeMs / turnMs) * (0.85 + 0.3 * own);
  const wave = (speed, start) => Math.sin(2 * Math.PI * (turns * speed + start));
  const side = unitId % 2 === 0 ? 1 : -1;
  return {
    x: radius * (0.7 * wave(side, own) + 0.3 * wave(1.63, own * 3)),
    y: radius * (0.7 * wave(side, own + 0.25) + 0.3 * wave(2.31, own * 5)),
    bend: 1 + pitch * (0.6 * wave(1.37, own * 7) + 0.4 * wave(2.73, own * 11)),
  };
}
