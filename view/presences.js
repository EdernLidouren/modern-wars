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
// Les appareils aériens DÉRIVENT autour de leur case (config/sounds.js/
// presences.drift) : leur son vient d'un point qui bouge, le reste (volume,
// côté, timbre) en découle.
//
// Deux étages :
//   - presencesAround : d'après les unités, l'écoute et l'heure, les voix qui
//     DEVRAIENT sonner, leur volume, leur côté, leur rangée. Pure, comme
//     driftAt et depthFilters, et vérifiée au terminal (core/checks/presences.check.js) ;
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
// `drift` : le réglage de sa dérive, absent pour une unité qui tient en place.
export function audibleUnits(state, content, sounds = SOUNDS.units, drifts = SOUNDS.presences.drift) {
  return visibleUnits(state, content, state.currentFaction)
    .filter((unit) => sounds[unit.type]?.presence)
    .map(({ id, type, x, y }) => ({ id, x, y, sound: sounds[type].presence, drift: drifts[content.units[type].locomotion] }));
}

// Les voix qui devraient sonner depuis `ear` ({ x, y }, pas forcément
// entiers) à l'instant `timeMs`, la plus forte d'abord :
// [{ key, sound, level, pan, row, rate, bend, drifting }].
// `key` reste la même tant que c'est la même voix ; `level` de 0 à 1, avant le
// volume du joueur ; `row` : l'écart de rangées, négatif au nord ; `rate` : la
// vitesse de l'unité, fixe, et `bend` ce que la dérive y fait (1 : rien).
// `units` : audibleUnits. Une voix par unité, même quand plusieurs ont le même son.
export function presencesAround(units, ear, timeMs = 0, settings = SOUNDS.presences) {
  const voices = [];
  for (const { id, x, y, sound, drift } of units) {
    // La portée se juge sur la CASE de l'unité : un avion hors de portée ne
    // s'y glisse pas par moments en dérivant.
    if (levelAt(settings.levels, Math.abs(x - ear.x) + Math.abs(y - ear.y)) === 0) continue;
    const offset = drift ? driftAt(id, timeMs, drift) : STILL;
    const dx = x + offset.x - ear.x;
    const row = y + offset.y - ear.y;
    voices.push({
      key: `${id}:${sound}`,
      sound,
      level: levelAt(settings.levels, Math.abs(dx) + Math.abs(row)),
      pan: clamp(dx * settings.panPerColumn, -1, 1),
      row,
      rate: detunedRate(id, settings.detune),
      bend: offset.bend,
      drifting: Boolean(drift),
    });
  }
  // Le tri est stable : à volume égal, l'ordre des unités, donc toujours les
  // mêmes voix gardées pour la même case.
  return voices.sort((a, b) => b.level - a.level).slice(0, settings.maxVoices);
}

const STILL = { x: 0, y: 0, bend: 1 };

// Où en est la dérive d'une unité à l'instant `timeMs` : son écart à sa case,
// en cases, et ce que sa vitesse de lecture devient. Un cercle, déformé par
// des ondes plus rapides dont aucune durée n'est multiple d'une autre : le
// trajet ne se répète pas, sans tirer au sort ni rien retenir d'une frame à
// l'autre. Chaque unité a son départ, son allure et son sens : deux avions
// voisins ne volent jamais en formation.
export function driftAt(unitId, timeMs, { radius, turnMs, pitch }) {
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

// Un nombre propre à une unité, toujours le même, entre 0 et 1. Le nombre d'or
// étale les numéros voisins loin l'un de l'autre : deux unités produites à la
// suite ne sonnent jamais presque pareil.
const spread = (unitId) => (unitId * 0.618034) % 1;

// La vitesse propre à une unité, entre 1 - detune et 1 + detune.
const detunedRate = (unitId, detune) => 1 + (spread(unitId) * 2 - 1) * detune;

// Avance de `step` au plus vers `target`, et l'atteint exactement.
const approach = (value, target, step) => (Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step);

// Les voix d'un écran de partie. Ne plante jamais : sans son, le jeu reste
// jouable.
export function makePresences({ content }) {
  // clé de voix -> { handle, playing, settled, level, pan, row, bend, target }. Une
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
  // L'heure des dérives, et si une voix en cours dérive : il faut alors
  // recalculer à chaque frame, curseur immobile ou non.
  let clockMs = 0;
  let drifting = false;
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
    voice.handle.setRateFactor(voice.bend);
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
    for (const { key, sound, level, pan, row, rate, bend } of wanted) {
      if (!hasAsset(unitLoopKey(sound))) continue;
      const voice = voices.get(key);
      const target = { level, pan, row };
      if (!voice) {
        const handle = createPositionedSound(resolveAsset(unitLoopKey(sound)), { rate, cacheKey: key });
        // Elle naît déjà à sa place : seul son volume monte.
        voices.set(key, { handle, playing: true, settled: false, level: 0, pan, row, bend, target });
        continue;
      }
      Object.assign(voice, { target, bend, settled: false });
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
        clockMs += deltaMs;
        if (changed || moved || drifting) {
          const wanted = presencesAround(followed.units, ear, clockMs);
          drifting = wanted.some((voice) => voice.drifting);
          setTargets(wanted);
        }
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
