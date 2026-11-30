// L'ÉCRAN DE DÉMONSTRATION : un plateau en grille parcouru au curseur. Un
// écran qui n'est PAS un menu, écrit à la main sur le contrat de
// lib/screens.js ({ onEnter, onExit, onKeyDown, helpSections }), pour montrer
// ce que le vrai jeu fera :
//   - sa table de touches à lui (view/input.js/BOARD_BINDINGS), résolue par
//     resolveAction, jamais par event.key ;
//   - un geste = une transaction du core (core/board.js), puis l'annonce de
//     ce que la transaction a FAIT (déplacé ou refusé au bord) ;
//   - le même comportement aux bornes que les menus (son "block", ligne
//     étoilée : lib/menu.js/announceMenuLine), sans le recopier ;
//   - Retour arrière : « où suis-je » ; Échap : le menu pause, qui fige
//     l'écran dessous par construction (seul le sommet de la pile reçoit le
//     clavier et le tick) ;
//   - helpSections : l'aide F1 montre les touches de CET écran.
//
// Aucun état ici : la partie vit dans main.js (getSession/setSession), ce
// module ne fait que la lire et poser celle que rend une transaction.

import { announce, joinSentences } from "../lib/announce.js";
import { resolveAction } from "../lib/input.js";
import { announceMenuLine } from "../lib/menu.js";
import { formatCoordinate } from "../lib/coordinate-label.js";
import { t } from "../data/i18n/index.js";
import { getPref, PREF_CONSTRAINTS } from "../config/preferences.js";
import { moveCursor, toggleMark, isMarked } from "../core/board.js";
import { BOARD_BINDINGS } from "./input.js";
import { playMenuSound } from "./menu-sounds.js";

const MOVES = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

// « B - 3 » : colonnes en lettres, lignes comptées depuis le haut, ou depuis
// le bas si le joueur l'a choisi (préférence rowsFromBottom). La préférence
// est relue à chaque annonce : un changement dans les options vaut tout de
// suite. Dans lib/coordinate-label.js, invertY vrai veut dire « ligne du haut
// = 1 », d'où la négation.
function coordinateOf(state) {
  const rowsFromBottom = getPref("rowsFromBottom", PREF_CONSTRAINTS.rowsFromBottom.default);
  return formatCoordinate(state.cursor.x, state.cursor.y, state.height, { alphaX: true, invertY: !rowsFromBottom });
}

// La case du curseur : « B - 3, marquée ».
function cellText(state) {
  const { x, y } = state.cursor;
  return t("board.cell", { coordinate: coordinateOf(state), state: isMarked(state, x, y) ? "marked" : "free" });
}

// `getSession()` / `setSession(state)` : la partie, possédée par main.js.
// `openPause()` : le menu pause (view/menus/pause-menu.js), ouvert par-dessus.
export function makeBoardScreen({ getSession, setSession, openPause }) {
  // Phrase dite UNE fois avant l'annonce d'entrée, puis oubliée (ex. « Partie
  // importée. ») : sinon l'annonce d'entrée l'écraserait. Même rôle que
  // menu.notice (lib/menu.js).
  let notice = null;

  const screen = {
    // Entrée, ou retour après un menu refermé : où l'on est.
    onEnter() {
      const entered = joinSentences(t("board.title"), cellText(getSession()));
      announce(notice ? joinSentences(notice, entered) : entered, { assertive: true });
      notice = null;
    },

    onKeyDown(event) {
      const action = resolveAction(BOARD_BINDINGS, event.key, event.mods);
      if (!action) return;
      // Les flèches et l'espace ne doivent jamais faire défiler la page.
      event.preventDefault();

      const state = getSession();
      if (MOVES[action]) {
        const [dx, dy] = MOVES[action];
        const result = moveCursor(state, dx, dy);
        if (result.moved) {
          setSession(result.state);
          announce(cellText(result.state), { assertive: true });
        } else {
          // Refus au bord : la butée s'entend ET se lit (étoile), jamais le
          // son seul.
          playMenuSound("block");
          announceMenuLine(cellText(state), true);
        }
        return;
      }

      if (action === "mark") {
        const result = toggleMark(state);
        setSession(result.state);
        playMenuSound("toggle");
        announce(t("board.toggled", { coordinate: coordinateOf(result.state), state: result.marked ? "marked" : "free" }), { assertive: true });
        return;
      }

      if (action === "whereAmI") {
        const summary = t("board.marked_count", { count: state.marked.length });
        announce(joinSentences(joinSentences(t("board.title"), cellText(state)), summary), { assertive: true });
        return;
      }

      if (action === "pause") openPause();
    },

    // Aide des touches (lib/help.js) : la table de cet écran ; les touches
    // globales sont ajoutées par main.js.
    helpSections: () => [{ id: "board" }],

    setNotice(text) {
      notice = text;
    },
  };
  return screen;
}
