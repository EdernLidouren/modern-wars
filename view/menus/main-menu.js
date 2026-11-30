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
import { openConfirmation } from "./confirmation.js";
import { createOptionsMenu } from "./options-menu.js";
import { hasSave } from "../save-storage.js";

// Une sauvegarde PRÉSENTE (même illisible) sera écrasée par la prochaine
// sauvegarde : confirmation d'abord. Absente : rien à confirmer. Volontairement
// différent de « Continuer », qui exige une sauvegarde CHARGEABLE : une
// sauvegarde corrompue n'offre jamais de reprise, mais reste un risque
// d'écrasement à confirmer.
function activateNewGame(startNewGame) {
  if (hasSave()) openConfirmation("menu.main.new_game_confirm_title", startNewGame);
  else startNewGame();
}

// canContinue, continueGame, startNewGame, app ({ getSession,
// adoptImportedGame }) : fournis par main.js.
export function createMainMenu({ canContinue, continueGame, startNewGame, app }) {
  const entries = [];
  if (canContinue) entries.push({ label: "menu.main.continue", onActivate: continueGame });
  entries.push({ label: "menu.main.new_game", onActivate: () => activateNewGame(startNewGame) });
  entries.push({ label: "menu.main.options", onActivate: () => pushScreen(makeMenuScreen(createOptionsMenu(app), t)) });
  return { title: "menu.main.title", closable: false, entries };
}
