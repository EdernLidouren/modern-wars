// Menu pause, ouvert par Échap depuis l'écran de jeu (view/board-screen.js).
// Empilé par-dessus : le jeu dessous ne reçoit plus ni clavier ni tick tant
// qu'il est ouvert (lib/screens.js), rien à figer à la main. Fermé, l'écran de
// jeu révélé se réannonce.

import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMenuScreen, makeMessageScreen } from "../../lib/menu.js";
import { t } from "../../data/i18n/index.js";
import { saveGame } from "../save-storage.js";
import { openConfirmation } from "./confirmation.js";
import { createOptionsMenu } from "./options-menu.js";

// `app` : { getSession, adoptImportedGame } (main.js). `quitToMainMenu()` :
// retire l'écran de jeu, le menu principal révélé se réannonce.
export function openPauseMenu(app, { quitToMainMenu }) {
  const menu = {
    title: "menu.pause.title",
    closable: true, // Échap referme le menu : identique à « Reprendre »
    entries: [
      { label: "menu.pause.resume", onActivate: () => popScreen() },
      {
        // Le résultat en écran-message : il doit être lu en entier, et
        // jamais par le son seul (le son de sauvegarde est désactivable).
        label: "save.now",
        onActivate: () => {
          const { success } = saveGame(app.getSession());
          pushScreen(makeMessageScreen(success ? "save.done" : "save.failed", t));
        },
      },
      { label: "menu.pause.options", onActivate: () => pushScreen(makeMenuScreen(createOptionsMenu(app), t)) },
      {
        // Quitter perd ce qui n'est pas sauvegardé : confirmation.
        label: "menu.pause.main_menu",
        onActivate: () =>
          openConfirmation("menu.pause.main_menu_confirm_title", () => {
            popScreen(); // ce menu pause
            quitToMainMenu();
          }),
      },
    ],
  };
  pushScreen(makeMenuScreen(menu, t));
}
