// LES PRÉSENCES — les boucles des unités qui entourent le curseur (un moteur,
// un rotor) : ce qui se trouve sur la case et tout près, sans avoir à y aller
// (doc/audio.md/"Les présences"). Elles doublent l'annonce et l'icône de la
// case (view/cell-icons.js), ne les remplacent jamais.
//
// Les appareils aériens DÉRIVENT autour de leur case (view/unit-sounds.js/
// driftAt) : leur son vient d'un point qui bouge, le reste (volume, côté,
// timbre) en découle.
//
// Rien à prévenir quand une unité bouge, meurt ou apparaît : tout se
// recalcule d'après l'état, à chaque frame (view/soundscape.js).

import { SOUNDS } from "../config/sounds.js";
import { presencesVolumeFactor } from "./audio-volumes.js";
import { placeSource, cellsBetween, levelAt } from "./spatial.js";
import { makeUnitVoices, driftAt } from "./unit-sounds.js";

// Celles de `units` qui ont une présence. Que des unités que VOIT la faction
// qui joue (core/visibility.js/visibleUnits) : une unité cachée que l'on
// entendrait serait trahie. `drift` : le réglage de sa dérive, absent pour une
// unité qui tient en place.
export function audibleUnits(units, content, sounds = SOUNDS.units, drifts = SOUNDS.loops.drift) {
  return units
    .filter((unit) => sounds[unit.type]?.presence)
    .map(({ id, type, x, y }) => ({ id, x, y, sound: sounds[type].presence, drift: drifts[content.units[type].locomotion] }));
}

// Les voix qui devraient sonner depuis `ear` ({ x, y }, pas forcément
// entiers) à l'instant `timeMs`, la plus forte d'abord :
// [{ id, sound, level, pan, row, bend }]. `level` de 0 à 1, avant le volume du
// joueur ; `bend` : ce que la dérive fait de la vitesse de lecture (1 : rien).
// `units` : audibleUnits. Une voix par unité, même quand plusieurs ont le même
// son.
export function presencesAround(units, ear, timeMs = 0, settings = SOUNDS.presences, space = SOUNDS.space) {
  const voices = [];
  for (const { id, x, y, sound, drift } of units) {
    // La portée se juge sur la CASE de l'unité : un avion hors de portée ne
    // s'y glisse pas par moments en dérivant.
    if (levelAt(settings.levels, cellsBetween({ x, y }, ear)) === 0) continue;
    const offset = driftAt(id, timeMs, drift);
    voices.push({ id, sound, bend: offset.bend, ...placeSource({ x: x + offset.x, y: y + offset.y }, ear, settings.levels, space) });
  }
  // Le tri est stable : à volume égal, l'ordre des unités, donc toujours les
  // mêmes voix gardées pour la même case.
  return voices.sort((a, b) => b.level - a.level).slice(0, settings.maxVoices);
}

export function makePresences() {
  const voices = makeUnitVoices("presence");
  return {
    // Une frame de plus. `units` : audibleUnits.
    step(deltaMs, { units, ear, timeMs }) {
      voices.step(deltaMs, presencesAround(units, ear, timeMs), presencesVolumeFactor());
    },
    stop: voices.stop,
  };
}
