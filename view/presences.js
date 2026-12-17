// LES PRÉSENCES — les boucles des unités qui entourent le curseur (un moteur,
// un rotor) : ce qui se trouve sur la case et tout près, sans avoir à y aller
// (doc/audio.md/"Les présences"). Elles doublent l'annonce et l'icône de la
// case (view/cell-icons.js), ne les remplacent jamais.
//
// L'ÉCOUTE est un point de la carte, celui d'où l'on entend. Elle suit le
// curseur en GLISSANT d'une case à l'autre, en coordonnées à virgule : les
// sons passent autour du joueur comme s'il avançait, au lieu de sauter d'un
// côté à l'autre.
//
// Deux étages :
//   - presencesAround : d'après les unités et l'écoute, les voix qui
//     DEVRAIENT sonner, leur volume, leur côté, leur rangée. Pure, comme
//     depthFilters, et vérifiée au terminal (core/checks/presences.check.js) ;
//   - makePresences : l'écoute qui glisse, et les voix qui la suivent.
// Rien à prévenir quand une unité bouge, meurt ou apparaît : tout se
// recalcule d'après l'état.
//
// Quel type a une boucle, et laquelle : config/sounds.js/units. Un fichier
// absent se tait, sans gêner le jeu (tools/missing-sounds.js).

import { createPositionedSound, preloadOneShot } from "../lib/audio.js";
import { hasAsset, resolveAsset, assetKeyMembers } from "../lib/assets.js";
import { clamp } from "../lib/math.js";
import { visibleUnits } from "../core/visibility.js";
import { SOUNDS } from "../config/sounds.js";
import { presencesVolumeFactor, followVolumes } from "./audio-volumes.js";

// La clé de pool du manifeste d'une boucle d'unité (config/sounds.js/units).
export const unitLoopKey = (name) => `assets/sounds/units/loops/${name}`;

// Les unités qui ont une présence, parmi celles que VOIT la faction qui joue :
// une unité cachée que l'on entendrait serait trahie.
export function audibleUnits(state, content, sounds = SOUNDS.units) {
  return visibleUnits(state, content, state.currentFaction)
    .filter((unit) => sounds[unit.type]?.presence)
    .map(({ id, type, x, y }) => ({ id, x, y, sound: sounds[type].presence }));
}

// Les voix qui devraient sonner depuis `ear` ({ x, y }, pas forcément
// entiers), la plus forte d'abord : [{ key, sound, level, pan, row, rate }].
// `key` reste la même tant que c'est la même voix ; `level` de 0 à 1, avant le
// volume du joueur ; `row` : l'écart de rangées, négatif au nord. `units` :
// audibleUnits. Une voix par unité, même quand plusieurs ont le même son.
export function presencesAround(units, ear, settings = SOUNDS.presences) {
  const voices = [];
  for (const { id, x, y, sound } of units) {
    const dx = x - ear.x;
    const row = y - ear.y;
    const level = levelAt(settings.levels, Math.abs(dx) + Math.abs(row));
    if (level === 0) continue;
    voices.push({ key: `${id}:${sound}`, sound, level, pan: clamp(dx * settings.panPerColumn, -1, 1), row, rate: detunedRate(id, settings.detune) });
  }
  // Le tri est stable : à volume égal, l'ordre des unités, donc toujours les
  // mêmes voix gardées pour la même case.
  return voices.sort((a, b) => b.level - a.level).slice(0, settings.maxVoices);
}

// Le timbre d'une source à `row` rangées (négatif au nord) : les deux
// fréquences de coupure, dont une seule agit à la fois.
export function depthFilters(row, settings = SOUNDS.presences) {
  return {
    lowpassHz: frequencyAt(settings.southLowpassHz, Math.max(row, 0)),
    highpassHz: frequencyAt(settings.northHighpassHz, Math.max(-row, 0)),
  };
}

// La valeur de la courbe `points` (une par case entière) à `distance`, par
// interpolation ; une case après le dernier point, 0.
function levelAt(points, distance) {
  const cell = Math.floor(distance);
  const from = points[cell] ?? 0;
  const to = points[cell + 1] ?? 0;
  return from + (to - from) * (distance - cell);
}

// Pareil pour une fréquence, en progression LOGARITHMIQUE, comme l'oreille ;
// au-delà du dernier point, il vaut toujours.
function frequencyAt(points, distance) {
  const cell = Math.min(Math.floor(distance), points.length - 1);
  const from = points[cell];
  const to = points[cell + 1] ?? from;
  return from * Math.pow(to / from, distance - cell);
}

// La vitesse propre à une unité, toujours la même, entre 1 - detune et
// 1 + detune. Le nombre d'or étale les numéros voisins loin l'un de l'autre :
// deux unités produites à la suite ne sonnent jamais presque pareil.
function detunedRate(unitId, detune) {
  const spread = (unitId * 0.618034) % 1;
  return 1 + (spread * 2 - 1) * detune;
}

// Avance de `step` au plus vers `target`, et l'atteint exactement.
const approach = (value, target, step) => (Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step);

// Les voix d'un écran de partie. Ne plante jamais : sans son, le jeu reste
// jouable.
export function makePresences({ content }) {
  // clé de voix -> { handle, playing, settled, level, pan, row, target }. Une
  // voix qui s'éloigne est mise en PAUSE et gardée : revenue, elle reprend où
  // elle en était, au lieu de redonner l'attaque de sa boucle à chaque
  // passage. `settled` : son but est atteint ET appliqué, plus rien à faire.
  const voices = new Map();
  // L'état suivi et ses unités à entendre, recalculées quand il change (la
  // vision d'une faction coûte trop pour chaque frame). Une comparaison
  // d'identité suffit : un état est remplacé, jamais modifié.
  let followed = { state: null, units: [] };
  // L'écoute, et la case du curseur vers laquelle elle glisse.
  let ear = null;
  let goal = null;
  // Muettes jusqu'à ce que l'écran les réveille (wake).
  let asleep = true;

  // Décodées d'avance : une boucle lue à froid entrerait en retard.
  for (const sound of new Set(Object.values(SOUNDS.units).map(({ presence }) => presence))) {
    if (sound) for (const path of assetKeyMembers(unitLoopKey(sound))) preloadOneShot(path);
  }

  function applyVoice(voice) {
    const { lowpassHz, highpassHz } = depthFilters(voice.row);
    voice.handle.setCutoff(lowpassHz);
    voice.handle.setHighpass(highpassHz);
    voice.handle.update(voice.pan, voice.level * presencesVolumeFactor());
  }

  // Le joueur règle le volume : les voix en cours le suivent aussitôt, même
  // celles qui n'ont plus rien à faire.
  const forgetVolumes = followVolumes(() => {
    for (const voice of voices.values()) if (voice.playing) applyVoice(voice);
  });

  // Rapproche l'écoute du curseur : vite d'abord, puis de plus en plus
  // doucement. Des flèches enchaînées l'entraînent sans à-coup, là où un
  // trajet de durée fixe repartirait de zéro à chaque case.
  // -> vrai si elle a bougé.
  function moveEar(deltaMs, cursor) {
    const { glideMs, maxGlideCells } = SOUNDS.presences;
    const far = !goal || Math.abs(cursor.x - goal.x) + Math.abs(cursor.y - goal.y) > maxGlideCells;
    goal = cursor;
    if (far) {
      ear = { x: cursor.x, y: cursor.y };
      return true;
    }
    const dx = cursor.x - ear.x;
    const dy = cursor.y - ear.y;
    if (dx === 0 && dy === 0) return false;
    // Trois constantes de temps font 95 % du chemin ; le dernier centième de
    // case, imperceptible, se franchit d'un coup.
    const share = 1 - Math.exp((-3 * deltaMs) / glideMs);
    ear = Math.abs(dx) + Math.abs(dy) < 0.01 ? { x: cursor.x, y: cursor.y } : { x: ear.x + dx * share, y: ear.y + dy * share };
    return true;
  }

  function setTargets(wanted) {
    for (const voice of voices.values()) {
      if (voice.target) voice.settled = false;
      voice.target = null;
    }
    for (const { key, sound, level, pan, row, rate } of wanted) {
      if (!hasAsset(unitLoopKey(sound))) continue;
      const voice = voices.get(key);
      const target = { level, pan, row };
      if (!voice) {
        const handle = createPositionedSound(resolveAsset(unitLoopKey(sound)), { rate, cacheKey: key });
        // Elle naît déjà à sa place : seul son volume monte.
        voices.set(key, { handle, playing: true, settled: false, level: 0, pan, row, target });
        continue;
      }
      Object.assign(voice, { target, settled: false });
      if (!voice.playing) {
        Object.assign(voice, { playing: true, pan, row });
        voice.handle.resume();
      }
    }
  }

  // Rapproche une voix de son but. Pendant un glissement, le but avance moins
  // vite que ces pas, qui ne se sentent pas ; ils n'adoucissent que ce qui
  // change d'un coup.
  function stepVoice(voice, step) {
    // Une voix qui se tait reste où elle est en partant.
    const { level, pan, row } = voice.target ?? { level: 0, pan: voice.pan, row: voice.row };
    voice.level = approach(voice.level, level, step);
    voice.pan = approach(voice.pan, pan, step);
    // Une rangée compte plus large que le volume ou le côté, de 0 à 1.
    voice.row = approach(voice.row, row, step * 2);
    applyVoice(voice);
    if (!voice.target && voice.level === 0) {
      voice.playing = false;
      voice.handle.pause();
    }
    // Une boucle encore en train de se charger n'a pas reçu ses filtres : on
    // y revient à la frame suivante.
    voice.settled = voice.level === level && voice.pan === pan && voice.row === row && !voice.handle.isStuck();
  }

  // Tout se tait, jusqu'au prochain wake(). Les voix sont gardées, arrêtées :
  // réveillées aussitôt, elles repartent sans qu'un arrêt en fondu les coupe
  // après coup.
  function silence() {
    asleep = true;
    for (const voice of voices.values()) {
      voice.handle.stop(voice.playing ? SOUNDS.presences.fadeOutMs : 0);
      Object.assign(voice, { playing: false, level: 0, target: null });
    }
    followed = { state: null, units: [] };
    goal = null;
  }

  return {
    // À chaque frame du jeu, même sous un menu : suit l'état et le curseur.
    onFrame(deltaMs, state, cursor) {
      if (asleep) return;
      try {
        const changed = state !== followed.state;
        if (changed) followed = { state, units: audibleUnits(state, content) };
        const moved = moveEar(deltaMs, cursor);
        if (changed || moved) setTargets(presencesAround(followed.units, ear));
        const step = deltaMs / SOUNDS.presences.fadeMs;
        for (const voice of voices.values()) if (voice.playing && !voice.settled) stepVoice(voice, step);
      } catch (error) {
        console.warn(`présences indisponibles : ${error.message}`);
      }
    },

    silence,

    // Le joueur à qui est le tour est au clavier : elles peuvent sonner.
    wake() {
      asleep = false;
    },

    // L'écran de partie se ferme : plus rien à suivre.
    close() {
      silence();
      forgetVolumes();
    },
  };
}
