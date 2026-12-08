// Menu pause, ouvert par Échap depuis l'écran de partie (view/game-screen.js).
// Il porte aussi « Finir le tour », le même geste que Maj+F.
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
// `requestEndTurn()` : la fin du tour de l'écran de partie
// (view/game-screen.js), qui referme ce menu ou ouvre par-dessus le menu de
// fin de tour.
export function openPauseMenu(app, { quitToMainMenu, requestEndTurn }) {
  const menu = {
    title: "menu.pause.title",
    closable: true, // Échap referme le menu : identique à « Reprendre »
    entries: [
      { label: "menu.pause.resume", onActivate: () => popScreen() },
      { label: "menu.pause.end_turn", onActivate: () => requestEndTurn() },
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
