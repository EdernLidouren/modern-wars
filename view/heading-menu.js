// UN MENU À EN-TÊTES — un menu ordinaire (lib/menu.js) dont certaines lignes
// sont des en-têtes, des intercalaires en lecture seule : Tab et Maj+Tab
// (HEADING_BINDINGS, view/input.js) y amènent le curseur, à l'en-tête suivant
// ou précédent, et le disent. lib/menu.js n'a pas cette navigation : l'écran
// du menu est enveloppé ici, sans toucher au kit. Sert à l'historique et au
// menu des armes (view/game-screen.js, doc/interface.md).

import { joinSentences } from "../lib/announce.js";
import { resolveAction } from "../lib/input.js";
import { makeMenuScreen, announceMenuLine, formatMenuPosition } from "../lib/menu.js";
import { HEADING_BINDINGS } from "./input.js";
import { playMenuSound } from "./menu-sounds.js";

// L'écran d'un menu (même forme que pour makeMenuScreen) dont les entrées
// d'index `headings` (croissants) sont des en-têtes. À poser par pushScreen.
export function makeHeadingMenuScreen(menu, headings, t) {
  const inner = makeMenuScreen(menu, t);
  // La ligne d'une entrée, comme le menu la dit : son texte, puis sa
  // position.
  const line = () => {
    const entry = menu.entries[menu.cursor];
    const text = t(entry.label, entry.labelParams);
    const position = formatMenuPosition(menu.cursor, menu.entries.length, t);
    return position ? joinSentences(text, position) : text;
  };
  // L'en-tête suivant (delta 1) ou précédent (-1). Sans en-tête dans ce
  // sens : le curseur ne bouge pas, son « block » et ligne étoilée, comme
  // au bout d'un menu.
  const jump = (delta) => {
    const target = delta > 0 ? headings.find((i) => i > menu.cursor) : headings.findLast((i) => i < menu.cursor);
    if (target === undefined) {
      playMenuSound("block");
      announceMenuLine(line(), true);
      return;
    }
    menu.cursor = target;
    announceMenuLine(line());
  };
  return {
    ...inner,
    onKeyDown(event) {
      const action = resolveAction(HEADING_BINDINGS, event.key, event.mods);
      if (action) {
        event.preventDefault();
        jump(action === "nextHeading" ? 1 : -1);
        return;
      }
      inner.onKeyDown(event);
    },
    helpSections: () => [...inner.helpSections(), { id: "headings" }],
  };
}
