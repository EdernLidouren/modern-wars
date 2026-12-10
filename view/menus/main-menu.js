// Menu principal : la racine de la pile, jamais fermable (rien en dessous vers
// quoi revenir). Ne contient aucune règle de jeu : de la structure de menu et
// des rappels fournis par main.js, seul propriétaire de la partie.
//
// Composition DYNAMIQUE : « Continuer » n'apparaît que si une sauvegarde
// CHARGEABLE existe. main.js recalcule ça à chaque (ré)affichage du menu et
// reconstruit les entrées ; createMainMenu ne fait que traduire un état déjà
// connu en entrées.

import { pushScreen } from "../../lib/screens.js";
import { makeMenuScreen } from "../../lib/menu.js";
import { t } from "../../data/i18n/index.js";
import { createOptionsMenu } from "./options-menu.js";
import { createClassicMenu } from "./classic-menu.js";

// canContinue, continueGame, app ({ getSession, adoptImportedGame }), et pour
// le mode classique `classic` ({ maps, content, startGame },
// view/menus/classic-menu.js) : fournis par main.js. Une sauvegarde présente,
// qu'une nouvelle partie écraserait, se confirme au moment de la commencer.
export function createMainMenu({ canContinue, continueGame, classic, app }) {
  const entries = [];
  if (canContinue) entries.push({ label: "menu.main.continue", onActivate: continueGame });
  entries.push({ label: "menu.main.classic", onActivate: () => pushScreen(makeMenuScreen(createClassicMenu(classic), t)) });
  entries.push({ label: "menu.main.options", onActivate: () => pushScreen(makeMenuScreen(createOptionsMenu(app), t)) });
  return { title: "menu.main.title", closable: false, entries };
}
