// Sous-menu Partie (Options > Partie) : les réglages du déroulé d'une partie,
// lus par l'écran de partie (view/game-screen.js) à chaque usage. Bornes et
// défauts : config/preferences.js, jamais redéfinis ici.

import { popScreen } from "../../lib/screens.js";
import { PREF_CONSTRAINTS } from "../../config/preferences.js";

function toggle(prefKey, labelKey) {
  return { kind: "toggle", labelKey, descriptionKey: `${labelKey}.description`, prefKey, default: PREF_CONSTRAINTS[prefKey].default };
}

export function createGameOptionsMenu() {
  return {
    title: "game.options.title",
    closable: true,
    entries: [
      toggle("turnStartCursor", "game.options.turn_start_cursor"),
      toggle("endTurnReview", "game.options.end_turn_review"),
      { label: "menu.options.back", onActivate: () => popScreen() },
    ],
  };
}
