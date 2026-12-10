// Sous-menu Partie (Options > Partie) : les réglages du déroulé d'une partie
// et de ce que dit la carte, lus par l'écran de partie (view/game-screen.js)
// à chaque usage. Bornes et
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
      toggle("historyAtTurnStart", "game.options.history_at_turn_start"),
      toggle("historyGrounds", "game.options.history_grounds"),
      toggle("attackCursorOnTarget", "game.options.attack_cursor_on_target"),
      toggle("confirmTargets", "game.options.confirm_targets"),
      toggle("omitFullIntegrity", "game.options.omit_full_integrity"),
      toggle("rowsFromBottom", "game.options.rows_from_bottom"),
      { label: "menu.options.back", onActivate: () => popScreen() },
    ],
  };
}
