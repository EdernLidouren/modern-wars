// LE PAYSAGE SONORE de la carte — tout ce qui sonne autour du curseur et dure :
// les présences (view/presences.js), les déplacements (view/movements.js) et
// leurs pas (view/footsteps.js),
// entendus depuis la même écoute, qui glisse vers le curseur
// (view/spatial.js). L'écran de partie n'a affaire qu'à lui.
//
// Ne plante jamais : sans son, le jeu reste jouable.

import { visibleUnits } from "../core/visibility.js";
import { movementsVolumeFactor, presencesVolumeFactor } from "./audio-volumes.js";
import { makeEar } from "./spatial.js";
import { makeUnitVoices, preloadUnitLoops, hasUnitSound } from "./unit-sounds.js";
import { footstepGround, playFootfall, preloadFootsteps } from "./footsteps.js";
import { presencesAround, audibleUnits } from "./presences.js";
import { makeMovements } from "./movements.js";

export function makeSoundscape({ content }) {
  const ear = makeEar();
  const voices = makeUnitVoices();
  const movements = makeMovements({ content });
  // Muet jusqu'à ce que l'écran le réveille (wake).
  let asleep = true;
  // L'heure des dérives, la même pour une présence et un déplacement.
  let timeMs = 0;
  // L'état suivi et ses unités à entendre, recalculées quand il change : la
  // vision d'une faction coûte trop pour chaque frame. Une comparaison
  // d'identité suffit, un état est remplacé, jamais modifié.
  let followed = { state: null, units: [] };
  preloadUnitLoops();
  preloadFootsteps();

  function attempt(action) {
    try {
      action();
    } catch (error) {
      console.warn(`paysage sonore indisponible : ${error.message}`);
    }
  }

  function follow(state) {
    if (state === followed.state) return;
    const seen = visibleUnits(state, content, state.currentFaction);
    followed = { state, units: audibleUnits(seen, content) };
    const ids = new Set(seen.map(({ id }) => id));
    movements.keep((id) => ids.has(id));
  }

  return {
    // À chaque frame du jeu, même sous un menu : suit l'état et le curseur.
    onFrame(deltaMs, state, cursor) {
      if (asleep) return;
      attempt(() => {
        timeMs += deltaMs;
        follow(state);
        const place = ear.follow(deltaMs, cursor);
        const restVolume = presencesVolumeFactor();
        const groundAt = (cell) => footstepGround(state, cell);
        const { voices: moving, footfalls } = movements.step(deltaMs, { ear: place, timeMs, volume: movementsVolumeFactor(), restVolume, groundAt });
        for (const footfall of footfalls) playFootfall(footfall);
        // Une unité en route ne s'entend pas encore à son arrivée.
        const still = restVolume > 0 ? followed.units.filter(({ id }) => !movements.isMoving(id)) : [];
        const present = presencesAround(still, place, timeMs).map(({ level, ...voice }) => ({ ...voice, gain: level * restVolume }));
        voices.step(deltaMs, [...moving, ...present]);
      });
    },

    // Une unité vient de se déplacer : voir view/movements.js/start. Sans
    // aucune boucle, ou les déplacements coupés, rien : sa présence
    // est aussitôt à l'arrivée.
    move(unit, cells, options) {
      attempt(() => {
        if (movementsVolumeFactor() > 0 && hasUnitSound(unit.type)) movements.start(unit, cells, options);
      });
    },

    // Le joueur à qui est le tour est au clavier : tout peut sonner.
    wake() {
      asleep = false;
    },

    // Tout se tait, jusqu'au prochain wake().
    silence() {
      asleep = true;
      ear.reset();
      movements.stop();
      voices.stop();
    },
  };
}
