// Sous-menu Navigation (Options > Navigation) : bascules oui/non qui gouvernent
// le comportement générique des menus eux-mêmes (lib/menu.js) — cyclage
// haut/bas, étoile de limite, position (« 2 sur 5 »). Lues par lib/menu.js via
// les préférences injectées une fois (configureMenuPreferences, main.js) ; ce
// fichier ne fait que les exposer au réglage.

import { popScreen } from "../../lib/screens.js";
import { PREF_CONSTRAINTS } from "../../config/preferences.js";

function toggle(prefKey, labelKey) {
  return { kind: "toggle", labelKey, descriptionKey: `${labelKey}.description`, prefKey, default: PREF_CONSTRAINTS[prefKey].default };
}

export function createNavigationMenu() {
  return {
    title: "menu.navigation.title",
    closable: true,
    entries: [
      toggle("menuCycling", "menu.navigation.cycling"),
      toggle("menuStarPrefix", "menu.navigation.star_prefix"),
      toggle("menuIndexSuffix", "menu.navigation.index_suffix"),
      // Pas un réglage des menus, mais de la grille : il vit ici tant qu'il
      // est le seul réglage de navigation sur la carte.
      toggle("rowsFromBottom", "menu.navigation.rows_from_bottom"),
      { label: "menu.options.back", onActivate: () => popScreen() },
    ],
  };
}
