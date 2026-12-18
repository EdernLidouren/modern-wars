// LES PAS des unités à pied : quel jeu de sons pour quel sol, et comment un pas
// se joue (doc/audio.md/"Les pas"). OÙ et QUAND tombe un pas, c'est le
// déplacement qui le dit (view/movements.js), d'après sa courbe de vitesse.
//
// Le tableau des sols et les réglages : config/sounds.js/footsteps. Un jeu
// sans fichier passe à son remplaçant, puis au jeu par défaut : le jeu tourne
// avec des sons en moins (tools/missing-sounds.js).

import { playOneShot, preloadOneShot } from "../lib/audio.js";
import { hasAsset, resolveAsset, assetKeyMembers } from "../lib/assets.js";
import { zoneAt } from "../core/game.js";
import { SOUNDS } from "../config/sounds.js";
import { depthFilters } from "./spatial.js";

// La clé de pool du manifeste du jeu de pas `name`.
export const footstepKey = (name) => `assets/sounds/units/footsteps/${name}`;

// Le jeu de pas de la case `cell` ({ x, y }, entiers) : celui de sa zone s'il y
// en a une, sinon celui de son terrain, sinon le jeu par défaut. Une zone
// sans entrée ne laisse pas passer le terrain dessous : on marche sur ses
// pavés, pas dans l'herbe.
export function footstepGround(state, { x, y }, settings = SOUNDS.footsteps) {
  const zone = zoneAt(state, x, y);
  const ground = zone ? settings.zones[zone.type] : settings.terrains[state.terrain[y]?.[x]];
  return ground ?? settings.fallback;
}

// Combien de cases entre deux pas sur ce sol.
export function strideOf(ground, settings = SOUNDS.footsteps) {
  return 1 / (settings.gaits[ground]?.perCell ?? settings.perCell);
}

// Tous les jeux que le tableau nomme, remplaçants compris.
export function footstepPools(settings = SOUNDS.footsteps) {
  const standIns = Object.values(settings.gaits).map(({ standIn }) => standIn);
  return [...new Set([...Object.values(settings.zones), ...Object.values(settings.terrains), settings.fallback, ...standIns].filter(Boolean))];
}

// Décode d'avance tous les pas : lu à froid, le premier tomberait en retard.
export function preloadFootsteps() {
  for (const name of footstepPools()) for (const path of assetKeyMembers(footstepKey(name))) preloadOneShot(path);
}

// Un pas peut-il s'entendre, au moins le jeu par défaut ?
export const hasFootsteps = () => hasAsset(footstepKey(SOUNDS.footsteps.fallback));

// Ce qui joue vraiment pour le sol `ground` : { key, rate }, ou null.
function soundOf(ground) {
  const { gaits, fallback } = SOUNDS.footsteps;
  const gait = gaits[ground];
  if (hasAsset(footstepKey(ground))) return { key: footstepKey(ground), rate: 1 };
  if (gait?.standIn && hasAsset(footstepKey(gait.standIn))) return { key: footstepKey(gait.standIn), rate: gait.standInRate ?? 1 };
  if (hasAsset(footstepKey(fallback))) return { key: footstepKey(fallback), rate: 1 };
  return null;
}

// Joue un pas : { ground, gain, pan, row }, comme view/movements.js le rend.
// Hauteur et volume varient un peu d'un pas à l'autre.
export function playFootfall({ ground, gain, pan, row }) {
  const sound = soundOf(ground);
  if (!sound || gain <= 0) return;
  const { pitchSpread, gainSpread } = SOUNDS.footsteps;
  const spread = (width) => 1 + (Math.random() * 2 - 1) * width;
  const { lowpassHz, highpassHz } = depthFilters(row);
  playOneShot(resolveAsset(sound.key), { volume: gain * spread(gainSpread), stereo: pan, rate: sound.rate * spread(pitchSpread), lowpassHz, highpassHz });
}
