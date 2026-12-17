// Sous-menu Audio (Options > Audio) : un slider par catégorie de volume, tous
// persistés par config/preferences.js (mécanisme générique de slider :
// lib/menu.js). min/max/default viennent de PREF_CONSTRAINTS, jamais
// redéfinis ici : même source que la validation de persistance.

import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMessageScreen } from "../../lib/menu.js";
import { setMasterVolume } from "../../lib/audio.js";
import { t } from "../../data/i18n/index.js";
import { setPref, PREF_CONSTRAINTS } from "../../config/preferences.js";
import { applyVolumePreferences } from "../audio-volumes.js";
import { playMenuSound } from "../menu-sounds.js";

// Un slider de volume en pourcentage : flèches gauche/droite d'un cran,
// Ctrl+flèches de cinq, maintien qui répète après un délai (lib/menu.js).
function volumeSlider(prefKey, labelKey, onChange) {
  const constraint = PREF_CONSTRAINTS[prefKey];
  return {
    kind: "slider",
    labelKey,
    descriptionKey: `${labelKey}.description`,
    prefKey,
    min: constraint.min,
    max: constraint.max,
    step: 1,
    bigStep: 5,
    unit: "%",
    default: constraint.default,
    onChange,
  };
}

export function createAudioMenu() {
  const sliders = [
    // Gain de sortie GLOBAL : re-multiplie INSTANTANÉMENT tout ce qui joue
    // déjà — d'où le rappel immédiat, et sa place en tête.
    volumeSlider("masterVolume", "audio.master_volume", (value) => setMasterVolume(value / 100)),
    // Sons ponctuels, jamais déjà en cours : la préférence est relue à chaque
    // son (view/audio-volumes.js), rien à rafraîchir.
    volumeSlider("effectsVolume", "audio.effects_volume"),
    volumeSlider("iconsVolume", "audio.icons_volume"),
    // Des boucles, peut-être en train de jouer sous ce menu : elles relisent
    // la préférence à chaque frame, le réglage s'entend aussitôt.
    volumeSlider("presencesVolume", "audio.presences_volume"),
    volumeSlider("movementsVolume", "audio.movements_volume"),
    volumeSlider("interfaceVolume", "audio.interface_volume"),
  ];

  // Remet UNIQUEMENT les clés de ce sous-menu à leur défaut (pas
  // resetAllPrefs, global) : moins destructif, pas de confirmation.
  function resetToDefaults() {
    for (const slider of sliders) setPref(slider.prefKey, slider.default);
    playMenuSound("reset");
    applyVolumePreferences();
    // Écran-message plutôt qu'une simple annonce : le résultat doit être
    // entendu en entier, jamais écrasé par la ré-annonce de la ligne de menu
    // courante (lib/menu.js/makeMessageScreen).
    pushScreen(makeMessageScreen("menu.audio.reset_done", t));
  }

  return {
    title: "menu.audio.title",
    closable: true,
    entries: [...sliders, { label: "menu.audio.reset", onActivate: resetToDefaults }, { label: "menu.options.back", onActivate: () => popScreen() }],
  };
}
