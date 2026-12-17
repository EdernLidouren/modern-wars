// VOLUMES des préférences (Options > Audio, view/menus/audio-menu.js), un par
// catégorie. Stockés en pourcentage [0,100] comme les sliders, rendus ici en
// facteur [0,1] — appliqué PAR-DESSUS le volume propre d'un son, jamais à sa
// place. Relus à chaque appel : un changement de préférence prend effet
// aussitôt pour le prochain son. Repli : le défaut de la préférence
// (config/preferences.js/PREF_CONSTRAINTS).
//
// Ajouter une catégorie (ex. la musique, lib/audio/music.js) : sa préférence,
// son slider, son facteur ici, et son application dans applyVolumePreferences
// si elle règle un son DÉJÀ en cours (un canal global : setGlobalVolume ; des
// voix que la vue tient elle-même : followVolumes).

import { setMasterVolume } from "../lib/audio.js";
import { getPref, PREF_CONSTRAINTS } from "../config/preferences.js";

function factor(prefKey) {
  return getPref(prefKey, PREF_CONSTRAINTS[prefKey].default) / 100;
}

// Sons du jeu : tout ce qui n'a pas sa propre catégorie ci-dessous.
export function effectsVolumeFactor() {
  return factor("effectsVolume");
}

// Icônes sonores de la case du curseur (view/cell-icons.js).
export function iconsVolumeFactor() {
  return factor("iconsVolume");
}

// Présences : les boucles des unités autour du curseur (view/presences.js).
export function presencesVolumeFactor() {
  return factor("presencesVolume");
}

// Sons d'interface : menus, sauvegarde.
export function interfaceVolumeFactor() {
  return factor("interfaceVolume");
}

// Ce qui tient des voix en cours et doit les remettre au niveau quand un
// volume change, ex. pendant qu'on règle le slider : `apply()` est rappelée à
// chaque application des volumes. -> la fonction qui l'oublie.
const followers = new Set();
export function followVolumes(apply) {
  followers.add(apply);
  return () => followers.delete(apply);
}

// Applique ce qui agit sur des sons DÉJÀ en cours : le gain principal (Howler,
// en bout de chaîne) et les voix tenues par la vue (followVolumes). Les
// catégories ponctuelles (effets, icônes, interface) n'ont
// rien à rafraîchir, elles sont relues à chaque son. Appelée au démarrage,
// après une remise aux défauts et après un import de préférences.
export function applyVolumePreferences() {
  setMasterVolume(factor("masterVolume"));
  for (const apply of followers) apply();
}
