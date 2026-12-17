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
// départ et de l'arrivée. Un navire y ajoute un REMOUS : arrêté, l'eau qu'il a
// poussée enfle une dernière fois, puis retombe (washAt).

import { clamp, mix } from "../lib/math.js";
import { SOUNDS } from "../config/sounds.js";
import { placeSource, cellsBetween } from "./spatial.js";
import { driftAt } from "./unit-sounds.js";

// Le temps d'un déplacement de `length` cases, pour un type à `movement`
// points : { rampMs, peak, totalMs }. Un déplacement COMPLET prend le même
// temps à tous (fullMoveMs), navires à part : moins une unité a de points, plus elle passe de
// temps sur chaque case. L'accélération aussi est la même : un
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

// Une rampe en S de 0 à 1, sans cassure au départ ni au sommet.
const smooth = (u) => u * u * (3 - 2 * u);

// Où en est un déplacement après `elapsedMs` : `progress`, la part du chemin
// parcourue, et `regime`, la vitesse, de 0 (à l'arrêt) à 1.
export function motionAt({ rampMs, peak, totalMs }, elapsedMs) {
  const time = clamp(elapsedMs, 0, totalMs);
  const left = totalMs - time;
  // Le chemin que fait une rampe (son aire), compté en temps de pleine
  // vitesse.
  const distance = (u) => rampMs * (u ** 3 - u ** 4 / 2);
  const full = totalMs - rampMs;
  if (time < rampMs) return { progress: distance(time / rampMs) / full, regime: peak * smooth(time / rampMs) };
  if (left < rampMs) return { progress: 1 - distance(left / rampMs) / full, regime: peak * smooth(left / rampMs) };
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

// Le remous d'un navire, `sinceMs` après son arrivée (négatif avant) : comme un
// regain de régime, de 0 à `peak`, mais sur place. Il enfle AVANT l'arrivée
// (leadMs), pendant que le navire ralentit encore : le son se creuse sans se
// taire, remonte, puis s'éteint. Sans réglage `wash`, rien.
export function washAt(wash, sinceMs) {
  if (!wash) return 0;
  const time = sinceMs + wash.leadMs;
  const rising = time < wash.riseMs;
  const share = rising ? time / wash.riseMs : 1 - (time - wash.riseMs) / wash.fallMs;
  return wash.peak * smooth(clamp(share, 0, 1));
}

// Combien de temps un remous dure encore après l'arrivée.
const washTail = (wash) => (wash ? wash.riseMs + wash.fallMs - wash.leadMs : 0);

export function makeMovements({ content }) {
  // id d'unité -> { type, points, length, timing, elapsedMs, boards }.
  const running = new Map();

  const profileOf = (type) => SOUNDS.movements.profiles[content.units[type].locomotion];

  const whereIs = ({ points, length, timing, elapsedMs }) => {
    const { progress, regime } = motionAt(timing, elapsedMs);
    return { ...pointOnPath(points, progress * length), regime };
  };

  return {
    // L'unité `unit` ({ id, type }), d'un type qui a une boucle de
    // déplacement, parcourt `cells`, départ compris. `boards` : elle monte dans
    // un transport, et n'est plus sur la carte.
    start(unit, cells, { boards = false } = {}) {
      if (cells.length < 2) return;
      // Encore en route (interrompue, elle repart) : elle finit d'abord son
      // chemin, de là où elle en est.
      const before = running.get(unit.id);
      const rest = before && whereIs(before);
      const points = rest ? [rest.point, ...rest.ahead, ...cells.slice(1)] : cells;
      const length = pathLength(points);
      // Un profil peut avoir son allure à lui (fullMoveMs, rampMs).
      const timing = moveTiming(length, content.units[unit.type].movement, { ...SOUNDS.movements, ...profileOf(unit.type) });
      running.set(unit.id, { type: unit.type, points, length, timing, elapsedMs: 0, boards });
    },

    // En route, pas encore à sa case. Un navire arrivé ne l'est plus, même si
    // son remous s'entend encore.
    isMoving: (unitId) => running.has(unitId) && running.get(unitId).elapsedMs < running.get(unitId).timing.totalMs,

    // Les unités dont `stays(id)` est faux ont quitté la carte (détruites) :
    // leur déplacement s'arrête là. Pas celui d'une unité qui embarque.
    keep(stays) {
      for (const [id, { boards }] of running) if (!boards && !stays(id)) running.delete(id);
    },

    // Une frame de plus, entendue depuis `ear` à l'instant `timeMs` : les voix
    // des unités en route, [{ id, sound, gain, pan, row, bend }]. `volume` :
    // celui des déplacements ; `restVolume` : celui des présences.
    step(deltaMs, { ear, timeMs, volume, restVolume }) {
      const voices = [];
      for (const [id, move] of running) {
        move.elapsedMs += deltaMs;
        const { type, timing } = move;
        const profile = profileOf(type);
        const sinceMs = move.elapsedMs - timing.totalMs;
        if (sinceMs >= washTail(profile.wash)) {
          running.delete(id);
          continue;
        }
        const { point, regime } = whereIs(move);
        // Un court trajet, où le navire n'a pas pris toute sa vitesse, pousse
        // moins d'eau.
        const effort = Math.max(regime, timing.peak * washAt(profile.wash, sinceMs));
        // Un appareil aérien dérive aussi en route : il arrive là où sa
        // présence le fait déjà dériver.
        const drift = driftAt(id, timeMs, SOUNDS.loops.drift[content.units[type].locomotion]);
        const source = { x: point.x + drift.x, y: point.y + drift.y };
        const { level, pan, row } = placeSource(source, ear, SOUNDS.movements.levels);
        // À l'arrêt, une unité sonne EXACTEMENT comme sa présence, quels que
        // soient la distance et les deux volumes du joueur : la même voix
        // passe de l'un à l'autre sans creux ni saut. Sans présence, ou si
        // c'est un autre son, elle part du silence et y retourne.
        const { move: sound, presence } = SOUNDS.units[type];
        const restGain = presence === sound ? restVolume * placeSource(source, ear, SOUNDS.presences.levels).level : 0;
        voices.push({
          id,
          sound,
          pan,
          row,
          gain: mix(restGain, volume * level, effort),
          bend: drift.bend * mix(profile.restRate, profile.cruiseRate, effort),
        });
      }
      return voices;
    },

    stop() {
      running.clear();
    },
  };
}
