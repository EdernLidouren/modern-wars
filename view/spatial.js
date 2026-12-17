// LA SPATIALISATION — de la place d'une source sur la carte à ce qu'on en
// entend : volume, côté, timbre (doc/audio.md/"Spatialisation"). Les mêmes
// règles pour tout ce qui sonne sur la carte : les présences
// (view/presences.js), les déplacements (view/movements.js). Aucun son ici,
// des nombres seulement, vérifiés au terminal (core/checks/soundscape.check.js).
//
// L'ÉCOUTE est un point de la carte, celui d'où l'on entend. Elle suit le
// curseur en GLISSANT d'une case à l'autre, en coordonnées à virgule : les
// sons passent autour du joueur comme s'il avançait, au lieu de sauter d'un
// côté à l'autre.

import { clamp } from "../lib/math.js";
import { SOUNDS } from "../config/sounds.js";

// L'écoute : `follow(deltaMs, cursor)` à chaque frame la rapproche du curseur
// et rend sa place, { x, y } ; `reset()` la fait se poser d'un coup sur le
// prochain curseur.
export function makeEar(settings = SOUNDS.space) {
  let ear = null;
  // La case du curseur vers laquelle elle glisse.
  let goal = null;
  return {
    // Vite d'abord, puis de plus en plus doucement. Des flèches enchaînées
    // l'entraînent sans à-coup, là où un trajet de durée fixe repartirait de
    // zéro à chaque case.
    follow(deltaMs, cursor) {
      const far = !goal || cellsBetween(cursor, goal) > settings.maxGlideCells;
      goal = cursor;
      // Le dernier centième de case, imperceptible, se franchit d'un coup.
      if (far || cellsBetween(cursor, ear) < 0.01) {
        ear = { x: cursor.x, y: cursor.y };
        return ear;
      }
      // Trois constantes de temps font 95 % du chemin.
      const share = 1 - Math.exp((-3 * deltaMs) / settings.glideMs);
      ear = { x: ear.x + (cursor.x - ear.x) * share, y: ear.y + (cursor.y - ear.y) * share };
      return ear;
    },
    reset() {
      goal = null;
    },
  };
}

// La distance en cases, comptée comme un déplacement.
export const cellsBetween = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Ce qu'on entend, depuis `ear`, d'une source en `source` ({ x, y }, pas
// forcément entiers) : { level, pan, row }. `level` de 0 à 1, selon `levels`
// (voir levelAt) ; `pan` de -1 (gauche) à 1 ; `row`, l'écart de rangées,
// négatif au nord, d'où vient le timbre (depthFilters).
export function placeSource(source, ear, levels, settings = SOUNDS.space) {
  return {
    level: levelAt(levels, cellsBetween(source, ear)),
    pan: clamp((source.x - ear.x) * settings.panPerColumn, -1, 1),
    row: source.y - ear.y,
  };
}

// Le volume à `distance` cases d'après `levels`, un par case entière ; entre
// deux, il se fond de l'un à l'autre ; une case après le dernier, 0.
export function levelAt(levels, distance) {
  const cell = Math.floor(distance);
  const from = levels[cell] ?? 0;
  const to = levels[cell + 1] ?? 0;
  return from + (to - from) * (distance - cell);
}

// Le timbre d'une source à `row` rangées (négatif au nord) : les deux
// fréquences de coupure, dont une seule agit à la fois.
export function depthFilters(row, settings = SOUNDS.space) {
  return {
    lowpassHz: frequencyAt(settings.southLowpassHz, Math.max(row, 0)),
    highpassHz: frequencyAt(settings.northHighpassHz, Math.max(-row, 0)),
  };
}

// Comme levelAt pour une fréquence, en progression LOGARITHMIQUE, comme
// l'oreille ; au-delà du dernier point, il vaut toujours.
function frequencyAt(points, distance) {
  const cell = Math.min(Math.floor(distance), points.length - 1);
  const from = points[cell];
  const to = points[cell + 1] ?? from;
  return from * Math.pow(to / from, distance - cell);
}
