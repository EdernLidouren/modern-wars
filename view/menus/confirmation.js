// CONFIRMATION d'une action destructive ou engageante (nouvelle partie qui
// écrasera la sauvegarde, remise aux défauts, import, retour au menu
// principal...) : un menu « Annuler » / « Confirmer », toujours dans cet ordre
// — « Annuler » est l'entrée par défaut, une pression rapide ou accidentelle
// d'Entrée reste sans effet. Échap annule aussi. Des lignes à lire avant de
// répondre (ce que l'action engage) peuvent précéder ces deux entrées : en
// lecture seule, le curseur s'y ouvre, et Entrée y reste sans effet.

import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMenuScreen } from "../../lib/menu.js";
import { t } from "../../data/i18n/index.js";

// Les entrées d'une confirmation, dans l'ordre du modèle. `lines` : les lignes
// à lire d'abord, chacune { key, params }.
function confirmationEntries(onConfirm, lines = []) {
  return [
    ...lines.map(({ key, params }) => ({ label: key, labelParams: params })),
    { label: "menu.confirm.cancel", onActivate: () => popScreen() },
    {
      label: "menu.confirm.confirm",
      onActivate: () => {
        popScreen();
        onConfirm();
      },
    },
  ];
}

// `title` : clé i18n de la question, `titleParams` ses valeurs de gabarit.
// « Confirmer » retire la confirmation PUIS appelle `onConfirm` : l'action
// s'exécute depuis l'écran d'où la question a été posée (elle peut retirer
// d'autres écrans, annoncer son résultat...). `lines` : voir
// confirmationEntries. `wrap(screen)` (facultatif) : habille l'écran avant de
// l'empiler — ex. un jeu qui fait taire ses sons continus sous un menu
// (composeHook de lib/screens.js sur onEnter/onExit).
export function openConfirmation(title, onConfirm, { titleParams, lines, wrap } = {}) {
  const screen = makeMenuScreen({ title, titleParams, closable: true, entries: confirmationEntries(onConfirm, lines) }, t);
  pushScreen(wrap ? wrap(screen) : screen);
}
