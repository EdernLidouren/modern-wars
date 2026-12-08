// Menu Options, ouvert depuis le menu principal (hors partie : getSession()
// rend null) et depuis le menu pause (en partie). Fermable : Échap ou
// « Retour » ramènent à l'écran précédent, qui se réannonce.
//
// title et les libellés d'entrées sont des CLÉS de traduction, jamais des
// chaînes déjà traduites : lib/menu.js les résout au moment de l'annonce.

import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMenuScreen, makeMessageScreen } from "../../lib/menu.js";
import { t } from "../../data/i18n/index.js";
import { resetAllPrefs, PREF_CONSTRAINTS } from "../../config/preferences.js";
import { playMenuSound } from "../menu-sounds.js";
import { applyVolumePreferences } from "../audio-volumes.js";
import { applyLocalePreference } from "../locale.js";
import { openConfirmation } from "./confirmation.js";
import { createAudioMenu } from "./audio-menu.js";
import { createNavigationMenu } from "./navigation-menu.js";
import { createGameOptionsMenu } from "./game-options-menu.js";
import { createSaveMenu } from "./save-menu.js";

// Remise aux défauts de TOUTES les préférences : destructif, donc
// confirmation d'abord. Ne touche jamais à la partie ni à sa sauvegarde.
function openResetAllConfirmation() {
  openConfirmation("menu.options.reset_all_confirm_title", () => {
    resetAllPrefs();
    playMenuSound("reset");
    applyVolumePreferences();
    applyLocalePreference();
    pushScreen(makeMessageScreen("menu.options.reset_all_done", t));
  });
}

// `app` : { getSession, adoptImportedGame } (main.js), transmis à Sauvegarde,
// seule catégorie qui en a besoin.
export function createOptionsMenu(app) {
  return {
    title: "menu.options.title",
    closable: true,
    entries: [
      {
        // En TÊTE : un joueur qui ne comprend pas la langue affichée tombe
        // dessus dès l'ouverture. Chaque langue est nommée dans sa propre
        // langue (« Français », « English »), lisible quelle que soit celle
        // de l'interface.
        kind: "choice",
        labelKey: "menu.options.language",
        descriptionKey: "menu.options.language.description",
        prefKey: "locale",
        default: PREF_CONSTRAINTS.locale.default,
        choices: PREF_CONSTRAINTS.locale.values.map((value) => ({ value, labelKey: `menu.options.language.${value}` })),
        onChange: applyLocalePreference,
      },
      { label: "menu.options.audio", onActivate: () => pushScreen(makeMenuScreen(createAudioMenu(), t)) },
      { label: "menu.options.navigation", onActivate: () => pushScreen(makeMenuScreen(createNavigationMenu(), t)) },
      { label: "menu.options.game", onActivate: () => pushScreen(makeMenuScreen(createGameOptionsMenu(), t)) },
      { label: "menu.options.save", onActivate: () => pushScreen(makeMenuScreen(createSaveMenu(app), t)) },
      { label: "menu.options.reset_all", onActivate: openResetAllConfirmation },
      { label: "menu.options.back", onActivate: () => popScreen() },
    ],
  };
}
