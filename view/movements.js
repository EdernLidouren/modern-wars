// LES DÉPLACEMENTS — l'animation sonore d'une unité qui se déplace : son moteur
// part de sa case, monte en régime, traverse la carte autour du joueur et
// ralentit à l'arrivée (doc/audio.md/"Les déplacements").
//
// Une ANIMATION, pas une règle : quand elle commence, l'état dit déjà l'unité
// arrivée, et l'annonce est faite. Rien ne l'attend : le joueur bouge son
// curseur et joue pendant ce temps, et plusieurs peuvent se croiser.
//
// Une seule courbe de vitesse (motionAt) commande tout : où est l'unité, la
// hauteur de son moteur et son volume. C'est d'elle que viennent les rampes du
// départ et de l'arrivée.

import { hasAsset } from "../lib/assets.js";
import { SOUNDS } from "../config/sounds.js";
import { movementsVolumeFactor } from "./audio-volumes.js";
import { placeSource, cellsBetween } from "./spatial.js";
import { makeUnitVoices, driftAt, unitLoopKey } from "./unit-sounds.js";

// Le temps d'un déplacement de `length` cases, pour un type à `movement`
// points : { rampMs, peak, totalMs }. Un déplacement COMPLET prend le même
// temps à tous (fullMoveMs) : moins une unité a de points, plus elle passe de
// temps sur chaque case. L'accélération aussi est la même pour tous : un
// trajet trop court pour atteindre la pleine vitesse n'en atteint qu'une part,
// `peak` (de 0 à 1), en une rampe d'autant plus courte.
export function moveTiming(length, movement, settings = SOUNDS.movements) {
  const cruiseMs = (length * settings.fullMoveMs) / movement;
  const peak = Math.min(1, Math.sqrt(cruiseMs / settings.rampMs));
  const rampMs = settings.rampMs * peak;
  // Les deux rampes ne font ensemble que le chemin d'une seule à pleine
  // vitesse : d'où une rampe de plus que le trajet lui-même.
  return { rampMs, peak, totalMs: cruiseMs / peak + rampMs };
}

// Où en est un déplacement après `elapsedMs` : `progress`, la part du chemin
// parcourue, et `regime`, la vitesse, de 0 (à l'arrêt) à 1.
export function motionAt({ rampMs, peak, totalMs }, elapsedMs) {
  const time = Math.min(Math.max(elapsedMs, 0), totalMs);
  const left = totalMs - time;
  // Une rampe en S, sans cassure au départ ni au sommet, et le chemin qu'elle
  // fait (son aire), compté en temps de pleine vitesse.
  const speed = (u) => u * u * (3 - 2 * u);
  const distance = (u) => rampMs * (u ** 3 - u ** 4 / 2);
  const full = totalMs - rampMs;
  if (time < rampMs) return { progress: distance(time / rampMs) / full, regime: peak * speed(time / rampMs) };
  if (left < rampMs) return { progress: 1 - distance(left / rampMs) / full, regime: peak * speed(left / rampMs) };
  return { progress: (time - rampMs / 2) / full, regime: peak };
}

// La longueur d'un trajet, en cases.
export const pathLength = (points) => points.slice(1).reduce((sum, point, i) => sum + cellsBetween(points[i], point), 0);

// Le point à `travelled` cases du départ, et les points qui restent devant.
export function pointOnPath(points, travelled) {
  let left = travelled;
  for (let i = 1; i < points.length; i += 1) {
    const [from, to] = [points[i - 1], points[i]];
    const length = cellsBetween(from, to);
    if (left < length) {
      const share = left / length;
      return { point: { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }, ahead: points.slice(i) };
    }
    left -= length;
  }
  return { point: points.at(-1), ahead: [] };
}

// Ce que la vitesse fait du moteur : son volume (de 0 à 1) et ce qui multiplie
// sa vitesse de lecture, d'après le profil de sa locomotion
// (config/sounds.js/movements.profiles).
export function engineAt(regime, { restRate, cruiseRate, restLevel }) {
  return { level: restLevel + (1 - restLevel) * regime, bend: restRate + (cruiseRate - restRate) * regime };
}

export function makeMovements({ content }) {
  // id d'unité -> { sound, locomotion, points, length, timing, elapsedMs,
  // boards }.
  const running = new Map();
  const voices = makeUnitVoices("move");

  const whereIs = ({ points, length, timing, elapsedMs }) => {
    const { progress, regime } = motionAt(timing, elapsedMs);
    return { ...pointOnPath(points, progress * length), regime };
  };

  return {
    // L'unité `unit` ({ id, type }) parcourt `cells`, départ compris. Sans
    // boucle de déplacement, ou les déplacements coupés, rien : sa présence
    // est simplement à l'arrivée. `boards` : elle monte dans un transport, et
    // n'est plus sur la carte.
    start(unit, cells, { boards = false } = {}) {
      const sound = SOUNDS.units[unit.type]?.move;
      if (!sound || !hasAsset(unitLoopKey(sound)) || cells.length < 2 || movementsVolumeFactor() === 0) return;
      const { locomotion, movement } = content.units[unit.type];
      // Encore en route (interrompue, elle repart) : elle finit d'abord son
      // chemin, de là où elle en est.
      const before = running.get(unit.id);
      const rest = before && whereIs(before);
      const points = rest ? [rest.point, ...rest.ahead, ...cells.slice(1)] : cells;
      const length = pathLength(points);
      running.set(unit.id, { sound, locomotion, points, length, timing: moveTiming(length, movement), elapsedMs: 0, boards });
    },

    isMoving: (unitId) => running.has(unitId),

    // Les unités dont `stays(id)` est faux ont quitté la carte (détruites) :
    // leur déplacement s'arrête là. Pas celui d'une unité qui embarque.
    keep(stays) {
      for (const [id, { boards }] of running) if (!boards && !stays(id)) running.delete(id);
    },

    // Une frame de plus.
    step(deltaMs, { ear, timeMs }) {
      const wanted = [];
      for (const [id, move] of running) {
        move.elapsedMs += deltaMs;
        if (move.elapsedMs >= move.timing.totalMs) {
          running.delete(id);
          continue;
        }
        const { point, regime } = whereIs(move);
        const engine = engineAt(regime, SOUNDS.movements.profiles[move.locomotion]);
        // Un appareil aérien dérive aussi en route : il arrive là où sa
        // présence le fait déjà dériver.
        const drift = driftAt(id, timeMs, SOUNDS.loops.drift[move.locomotion]);
        const place = placeSource({ x: point.x + drift.x, y: point.y + drift.y }, ear, SOUNDS.movements.levels);
        wanted.push({ id, sound: move.sound, ...place, level: place.level * engine.level, bend: drift.bend * engine.bend });
      }
      voices.step(deltaMs, wanted, movementsVolumeFactor());
    },

    stop() {
      running.clear();
      voices.stop();
    },
  };
}
