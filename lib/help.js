// Brique portable : AIDE DES TOUCHES, GÉNÉRÉE. Aucun écran d'aide n'est
// écrit à la main : tout vient des tables de bindings déclarées par
// lib/input.js/defineBindings, et de la description de chaque action,
// rangée à la clé i18n "help.<table>.<action>" (voir helpKey). Ajouter un
// raccourci = sa ligne dans sa table + sa phrase ; l'aide le montre
// d'elle-même, et une vérification de contenu signale une phrase manquante.
//
// CONTEXTUELLE : l'aide montre les raccourcis de l'écran au sommet de la
// pile, et lui seul. Un écran le déclare par un champ optionnel
// `helpSections()` -> [{ id, include?, without? }] : les tables qui
// s'appliquent à lui (`id`, celui passé à defineBindings), dans l'ordre où
// les lire, avec un filtre de pertinence facultatif (`include(action)`, ex.
// un raccourci de debug hors mode debug, un ajustement dans un menu sans
// réglage), et l'id d'une table qui l'emporte sur elle (`without`) : les
// touches qu'elle prend avec les mêmes modificateurs ne se disent pas ici,
// et une action qui n'en garde aucune disparaît (lib/input.js/
// withoutClaimedKeys). Les
// raccourcis GLOBAUX (disponibles partout) sont ajoutés à la suite par
// l'appelant (`globalSections`). Un écran sans helpSections (ex. l'écran
// vide qui gèle le jeu pendant une transition) n'ouvre pas d'aide : la
// transition fermerait l'aide à la place de son propre écran.
//
// Un écran peut aussi fournir `wrapOverlay(screen)`, appliqué à l'écran
// d'aide avant de l'empiler (ex. le jeu fait taire ses balises sous un
// menu) — ce module ignore tout de ce que l'écran couvert en fait.
//
// L'écran d'aide est un MENU ordinaire (./menu.js) en lecture seule : une
// entrée par action, « <action> : <touches> », jamais une action exécutée
// depuis l'aide. Il hérite de tout ce qu'a un menu (position, étoile de
// limite, Début/Fin, cyclage) ; Échap le referme et l'écran couvert se
// réannonce.
//
// Contrat i18n (la langue les fournit, comme menu.position) :
//   "help.title"  — titre de l'écran d'aide ;
//   "help.entry"  — une ligne, {action} (sa description) et {keys} (la
//                   liste des touches, à rendre en alternative :
//                   {keys, list, or}, voir lib/i18n/message.js) ;
//   "help.<table>.<action>" — la description de chaque action ;
//   "key.<Touche>" / "key.mod.<mod>" — noms de touches (voir
//                   ./input.js/describeBinding).

import { activeScreen, pushScreen } from "./screens.js";
import { makeMenuScreen } from "./menu.js";
import { bindingTable, describeBinding, withoutClaimedKeys } from "./input.js";

// Clé i18n de la description d'une action.
export function helpKey(tableId, action) {
  return `help.${tableId}.${action}`;
}

// Entrées de l'aide pour des sections [{ id, include?, without? }], dans leur ordre
// puis dans celui des actions de chaque table. Une table inconnue est une
// erreur de programmation (un id mal recopié), jamais une section muette.
// Pure (lit seulement le registre des tables) : exportée pour les
// vérifications (lib/checks/help.check.js).
export function helpEntries(sections, t) {
  const entries = [];
  const tableOf = (id) => {
    const table = bindingTable(id);
    if (!table) throw new Error(`lib/help: table de bindings "${id}" inconnue (voir lib/input.js/defineBindings).`);
    return table;
  };
  for (const { id, include, without } of sections) {
    const table = tableOf(id);
    const claimed = without === undefined ? null : tableOf(without);
    for (const [action, binding] of Object.entries(table)) {
      if (include && !include(action)) continue;
      const shown = claimed ? withoutClaimedKeys(binding, claimed) : binding;
      if (shown.keys.length === 0) continue;
      entries.push({
        label: "help.entry",
        labelParams: { action: t(helpKey(id, action)), keys: describeBinding(shown, t) },
        // Lecture seule, sans onActivate : Entrée n'y fait rien (son "block",
        // voir lib/menu.js).
      });
    }
  }
  return entries;
}

// Ouvre l'aide de l'écran actif, suivie des sections globales. Rend false
// (sans rien ouvrir) si l'écran actif ne déclare pas d'aide, ou s'il est
// déjà une aide : jamais une aide de l'aide empilée par un second appui.
// `covered` (facultatif) : l'écran dont dire les touches, au lieu de l'écran
// actif (un menu d'aide propre à un écran, qui ouvre celle de ses touches par
// une de ses entrées) ; l'aide s'empile quand même au sommet.
export function openHelp(t, { globalSections = [], covered = activeScreen() } = {}) {
  if (!covered || covered.isHelpScreen || typeof covered.helpSections !== "function") return false;

  const entries = helpEntries([...covered.helpSections(), ...globalSections], t);
  let screen = makeMenuScreen({ title: "help.title", closable: true, entries }, t);
  if (typeof covered.wrapOverlay === "function") screen = covered.wrapOverlay(screen);
  // Après l'habillage : un wrapOverlay qui rendrait un nouvel objet ne doit
  // pas perdre la marque (sinon une aide de l'aide redeviendrait possible).
  screen.isHelpScreen = true;
  pushScreen(screen);
  return true;
}
