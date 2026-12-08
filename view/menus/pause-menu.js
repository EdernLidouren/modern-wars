// Menu pause, ouvert par Échap depuis l'écran de partie (view/game-screen.js).
// Il porte aussi « Finir le tour » : un geste rare et engageant, rangé dans
// un menu plutôt que sur une touche.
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
// `unitsLeft()` : combien d'unités de la faction qui joue peuvent encore agir ;
// `endTurn()` : finit le tour (view/game-screen.js), appelé AVANT que ce menu
// ne se referme, pour que l'écran révélé annonce le nouveau tour.
export function openPauseMenu(app, { quitToMainMenu, unitsLeft, endTurn }) {
  const finishTurn = () => {
    endTurn();
    popScreen(); // ce menu pause
  };
  const menu = {
    title: "menu.pause.title",
    closable: true, // Échap referme le menu : identique à « Reprendre »
    entries: [
      { label: "menu.pause.resume", onActivate: () => popScreen() },
      {
        // Des unités peuvent encore agir : confirmation, qui dit combien.
        label: "menu.pause.end_turn",
        onActivate: () => {
          const count = unitsLeft();
          if (count === 0) finishTurn();
          else openConfirmation("menu.pause.end_turn_confirm_title", finishTurn, { titleParams: { count } });
        },
      },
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
