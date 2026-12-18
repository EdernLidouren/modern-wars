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
// départ et de l'arrivée. Un navire y ajoute son SILLAGE, l'eau qu'il pousse,
// qui le rattrape quand il s'arrête (wakeLevelAt). Une unité à pied n'a pas de
// moteur : ses PAS tombent le long du chemin, à intervalle de distance, donc
// au rythme de la même courbe.

import { clamp, mix } from "../lib/math.js";
import { SOUNDS } from "../config/sounds.js";
import { placeSource, cellsBetween } from "./spatial.js";
import { driftAt, engineKey, wakeKey } from "./unit-sounds.js";
import { strideOf } from "./footsteps.js";

// Le temps d'un déplacement de `length` cases, pour un type à `movement`
// points : { rampMs, peak, totalMs }. Un déplacement COMPLET prend le même
// temps à tous (fullMoveMs), navires à part : moins une unité a de points, plus
// elle passe de temps sur chaque case. L'accélération aussi est la même : un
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

// Le volume du sillage, de 0 à 1, après `elapsedMs`. Il monte avec la vitesse ;
// mais quand le navire ralentit, l'eau, elle, garde son élan : au lieu de
// baisser, il monte jusqu'à un petit pic, atteint à l'arrêt, puis s'éteint sur
// place. Un court trajet, sans toute la vitesse (`peak`), en soulève moins.
export function wakeLevelAt(timing, { cruiseLevel, surgeLevel, fallMs }, elapsedMs) {
  const { rampMs, peak, totalMs } = timing;
  const slowingMs = elapsedMs - (totalMs - rampMs);
  if (slowingMs <= 0) return cruiseLevel * motionAt(timing, elapsedMs).regime;
  const surge = mix(cruiseLevel, surgeLevel, smooth(clamp(slowingMs / rampMs, 0, 1)));
  return peak * surge * (1 - smooth(clamp((elapsedMs - totalMs) / fallMs, 0, 1)));
}

// Les pas que l'unité `move` a faits depuis la dernière fois, [{ point,
// ground }], et la suite retenue dans `move` (nextStep, lastStep). Chaque pas
// tombe une foulée après le précédent, la foulée de son sol (strideOf) : une
// brasse est plus ample qu'un pas. Arrivée, l'unité ramène son pied : un
// dernier pas, s'il ne suit pas l'avant-dernier de trop près.
export function stepsTaken(move, groundAt) {
  const { points, length, timing, elapsedMs } = move;
  const travelled = motionAt(timing, elapsedMs).progress * length;
  const taken = [];
  const take = (distance) => {
    const { point } = pointOnPath(points, distance);
    const ground = groundAt({ x: Math.round(point.x), y: Math.round(point.y) });
    taken.push({ point, ground });
    move.lastStep = distance;
    return ground;
  };
  // Une foulée de moins un millième : la dernière tombe pile à l'arrivée, sans
  // qu'une erreur d'arrondi la repousse au-delà.
  while (move.nextStep <= travelled + 1e-3 && move.nextStep <= length) move.nextStep += strideOf(take(move.nextStep));
  if (elapsedMs >= timing.totalMs && move.nextStep !== Infinity) {
    const last = taken.at(-1)?.ground ?? groundAt(points.at(-1));
    if (length - move.lastStep > strideOf(last) * 0.4) take(length);
    move.nextStep = Infinity;
  }
  return taken;
}

export function makeMovements({ content }) {
  // id d'unité -> { type, points, length, timing, elapsedMs, boards }.
  const running = new Map();

  const profileOf = (type) => SOUNDS.movements.profiles[content.units[type].locomotion];

  const whereIs = ({ points, length, timing, elapsedMs }) => {
    const { progress, regime } = motionAt(timing, elapsedMs);
    return { ...pointOnPath(points, progress * length), regime };
  };

  return {
    // L'unité `unit` ({ id, type }), d'un type qui a au moins une boucle,
    // parcourt `cells`, départ compris. `boards` : elle monte dans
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
      // `nextStep` : à combien de cases du départ tombe le prochain pas ;
      // `lastStep`, le précédent. Le premier, au départ.
      running.set(unit.id, { type: unit.type, points, length, timing, elapsedMs: 0, boards, nextStep: 0, lastStep: null });
    },

    // En route, pas encore à sa case. Un navire arrivé ne l'est plus, même si
    // son sillage s'entend encore.
    isMoving: (unitId) => running.has(unitId) && running.get(unitId).elapsedMs < running.get(unitId).timing.totalMs,

    // Les unités dont `stays(id)` est faux ont quitté la carte (détruites) :
    // leur déplacement s'arrête là. Pas celui d'une unité qui embarque.
    keep(stays) {
      for (const [id, { boards }] of running) if (!boards && !stays(id)) running.delete(id);
    },

    // Une frame de plus, entendue depuis `ear` à l'instant `timeMs` :
    // { voices, footfalls }. `voices` : les boucles des unités en route, [{ id,
    // sound, gain, pan, row, bend }], leur moteur, leur sillage ; `footfalls` :
    // les pas tombés pendant cette frame, [{ ground, gain, pan, row }], à jouer
    // une fois (view/footsteps.js/playFootfall). `volume` : celui des
    // déplacements ; `restVolume` : celui des présences ; `groundAt(cell)` : le
    // jeu de pas d'une case (view/footsteps.js/footstepGround).
    step(deltaMs, { ear, timeMs, volume, restVolume, groundAt = () => SOUNDS.footsteps.fallback }) {
      const voices = [];
      const footfalls = [];
      for (const [id, move] of running) {
        move.elapsedMs += deltaMs;
        const { type, timing, elapsedMs } = move;
        const { engine, wake, steps } = SOUNDS.units[type];
        const profile = profileOf(type);
        const arrived = elapsedMs >= timing.totalMs;
        if (steps) {
          for (const { point, ground } of stepsTaken(move, groundAt)) {
            const { level, pan, row } = placeSource(point, ear, SOUNDS.movements.levels);
            footfalls.push({ ground, gain: volume * SOUNDS.footsteps.gain * level, pan, row });
          }
        }
        if (elapsedMs >= timing.totalMs + (wake ? profile.wake.fallMs : 0)) {
          running.delete(id);
          continue;
        }
        const { point, regime } = whereIs(move);
        // Un appareil aérien dérive aussi en route : il arrive là où sa
        // présence le fait déjà dériver.
        const drift = driftAt(id, timeMs, SOUNDS.loops.drift[content.units[type].locomotion]);
        const source = { x: point.x + drift.x, y: point.y + drift.y };
        const { level, pan, row } = placeSource(source, ear, SOUNDS.movements.levels);
        // Le moteur. À l'arrêt, il sonne EXACTEMENT comme la présence de
        // l'unité, quels que soient la distance et les deux volumes du joueur :
        // la même voix passe de l'un à l'autre sans creux ni saut. Arrivée,
        // c'est la présence qui la reprend.
        if (engine && !arrived) {
          const restGain = restVolume * placeSource(source, ear, SOUNDS.presences.levels).level;
          voices.push({
            id,
            sound: engineKey(engine),
            pan,
            row,
            gain: mix(restGain, volume * level * profile.cruiseLevel, regime),
            bend: drift.bend * mix(1, profile.cruiseRate, regime),
          });
        }
        // Le sillage, parti du silence et qui y retourne.
        if (wake) {
          const wakeLevel = wakeLevelAt(timing, profile.wake, elapsedMs);
          const { restRate, cruiseRate, cruiseLevel } = profile.wake;
          voices.push({
            id,
            sound: wakeKey(wake),
            pan,
            row,
            gain: volume * level * wakeLevel,
            bend: mix(restRate, cruiseRate, Math.min(wakeLevel / cruiseLevel, 1)),
          });
        }
      }
      return { voices, footfalls };
    },

    stop() {
      running.clear();
    },
  };
}
