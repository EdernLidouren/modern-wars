// UNE VOIX PLACÉE SUR LA CARTE — une boucle qui joue quelque part autour de
// l'écoute (view/spatial.js). On lui dit où elle devrait être (aim), elle s'en
// rapproche à chaque frame (step). Pendant un glissement, le but avance moins
// vite que ces pas, qui ne se sentent pas ; ils n'adoucissent que ce qui change
// d'un coup (une unité détruite ou repérée).

import { createPositionedSound } from "../lib/audio.js";
import { SOUNDS } from "../config/sounds.js";
import { depthFilters } from "./spatial.js";

// Avance de `step` au plus vers `target`, et l'atteint exactement.
const approach = (value, target, step) => (Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step);

// La voix du fichier `path`, muette jusqu'à son premier aim(). `key` : celle
// de la voix dans le moteur, unique ; `rate` : sa vitesse de lecture.
export function makeVoice(path, { key, rate }) {
  const handle = createPositionedSound(path, { rate, cacheKey: key });
  let playing = true;
  // Elle (re)commence : elle naît à sa place, seul son volume monte.
  let fresh = true;
  let target = null;
  let now = { level: 0, pan: 0, row: 0, bend: 1 };
  // Le dernier réglage envoyé au moteur, pour ne rien lui redire.
  let applied = null;

  return {
    // Où la voix devrait être : { level, pan, row, bend }, une place
    // (view/spatial.js/placeSource) et ce qui multiplie sa vitesse de lecture.
    aim({ level, pan, row, bend }) {
      target = { level, pan, row, bend };
      if (!playing) {
        playing = true;
        fresh = true;
        handle.resume();
      }
      if (fresh) now = { ...target, level: now.level };
      fresh = false;
    },
    // Elle n'a plus lieu d'être : elle se tait là où elle est, puis se met en
    // PAUSE. Réveillée, elle reprend où elle en était, au lieu de redonner
    // l'attaque de sa boucle.
    release() {
      target = null;
    },
    // Une frame plus tard, au volume `volume` choisi par le joueur.
    step(deltaMs, volume) {
      if (!playing) return;
      const step = deltaMs / SOUNDS.space.fadeMs;
      const goal = target ?? { ...now, level: 0 };
      now = {
        level: approach(now.level, goal.level, step),
        pan: approach(now.pan, goal.pan, step),
        // Une rangée compte plus large que le volume ou le côté, de 0 à 1.
        row: approach(now.row, goal.row, step * 2),
        bend: goal.bend,
      };
      const setting = [now.level * volume, now.pan, now.row, now.bend].join();
      if (setting !== applied) {
        const { lowpassHz, highpassHz } = depthFilters(now.row);
        handle.setCutoff(lowpassHz);
        handle.setHighpass(highpassHz);
        handle.setRateFactor(now.bend);
        handle.update(now.pan, now.level * volume);
        // Une boucle encore en train de se charger n'a pas reçu ses filtres :
        // on y revient à la frame suivante.
        applied = handle.isStuck() ? null : setting;
      }
      if (!target && now.level === 0) {
        playing = false;
        handle.pause();
      }
    },
    // Se tait sans attendre les frames. Réveillée aussitôt, elle repart.
    stop() {
      handle.stop(playing ? SOUNDS.space.fadeOutMs : 0);
      playing = false;
      target = null;
      applied = null;
      now = { ...now, level: 0 };
    },
  };
}
