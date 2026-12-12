// Tables de raccourcis du JEU (lib/input.js/defineBindings) : la sémantique
// des touches, déclarée ici, jamais comparée à event.key ailleurs. Chaque
// écran résout SA table (resolveAction) ; les tables des menus génériques
// vivent dans lib/menu.js.
//
// Chaque action a sa phrase d'aide, rangée à "help.<table>.<action>"
// (data/i18n/<langue>/help.json) : l'aide des touches (F1, Maj+H) en est
// GÉNÉRÉE (lib/help.js, doc/getting-started.md/"Ajouter une table de touches"),
// et core/checks/i18n-content.check.js échoue sur une phrase manquante.
//
// Modificateurs : Ctrl et Maj seulement. Alt seul déplace le focus vers la
// barre de menus du navigateur et sert au lecteur d'écran : jamais un
// raccourci du jeu.

import { defineBindings } from "../lib/input.js";

// Raccourcis GLOBAUX : résolus avant l'écran actif, disponibles partout
// (lib/input.js/onGlobalPress, câblés dans main.js). F1 est la touche d'aide
// usuelle ; Maj+H la double si un navigateur ou une configuration prend F1.
// Mode debug : voir doc/getting-started.md/"Rajouter un mode debug" (une
// action toggleDebug ici, Ctrl+D).
export const GLOBAL_BINDINGS = defineBindings("global", {
  openHelp: { keys: ["F1"], mods: [] },
  openHelpAlt: { keys: ["h"], mods: ["shift"] },
  // Le mode debug (config/debug.js) : Ctrl, jamais Alt (Alt ouvre les menus
  // du navigateur).
  toggleDebug: { keys: ["d"], mods: ["ctrl"] },
});

// Le CURSEUR de l'écran de partie (view/game-screen.js), le même dans tous
// les modes : les flèches le déplacent d'une case, Ctrl+flèches le font
// sauter de plusieurs (config/interface.js/cursorJump). Ctrl+flèches ne sert
// au navigateur que dans un champ de texte. Résolue AVANT la table du mode,
// comme INFO_BINDINGS : déclarée une fois, et l'aide (F1) la donne dans sa
// propre section.
export const CURSOR_BINDINGS = defineBindings("cursor", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  jumpUp: { keys: ["ArrowUp"], mods: ["ctrl"] },
  jumpDown: { keys: ["ArrowDown"], mods: ["ctrl"] },
  jumpLeft: { keys: ["ArrowLeft"], mods: ["ctrl"] },
  jumpRight: { keys: ["ArrowRight"], mods: ["ctrl"] },
});

// L'écran de partie, en exploration : le curseur parcourt la carte, Entrée
// ouvre les actions de l'unité de la case.
// Une INFORMATION peut tenir sur une touche seule (H ; celles de la case,
// INFO_BINDINGS) ; un geste qui engage
// la partie demande un modificateur (Maj+F, Maj+S), pour qu'une touche frappée par
// erreur ne joue rien. Jamais Ctrl pour un geste : le navigateur garde la
// plupart des Ctrl+lettre (Ctrl+F cherche dans la page).
// Virgule, point-virgule et deux-points : provisoires, choisis sur un clavier
// AZERTY, où les trois se suivent et se tapent sans Maj ; sur un clavier
// QWERTY, les deux-points demandent Maj et ne répondent donc pas
// (modificateurs exacts, lib/input.js).
export const MAP_BINDINGS = defineBindings("map", {
  act: { keys: ["Enter"], mods: [] },
  previousUnit: { keys: [","], mods: [] },
  nextUnit: { keys: [":"], mods: [] },
  goToUnit: { keys: [";"], mods: [] },
  // Tab et Maj+Tab : désigner ET y aller d'un coup. Ctrl+Tab et
  // Ctrl+Maj+Tab (changer d'onglet) ne correspondent pas : le navigateur les
  // garde.
  nextPlayable: { keys: ["Tab"], mods: [] },
  previousPlayable: { keys: ["Tab"], mods: ["shift"] },
  history: { keys: ["h"], mods: [] },
  endTurn: { keys: ["f"], mods: ["shift"] },
  save: { keys: ["s"], mods: ["shift"] },
  pause: { keys: ["Escape"], mods: [] },
  // En mode debug seulement (config/debug.js) : l'aide le tait sans lui.
  debugAiJournal: { keys: ["j"], mods: [] },
});

// Le SCANNER (view/scanner.js, doc/interface.md/"Le scanner") : repérer
// ce que la faction connaît de la carte et y sauter, sans aucune action de
// jeu. Le même dans tous les modes, résolu AVANT la table du mode, avec sa
// propre section d'aide. Les quatre niveaux sur la même paire de touches,
// chacun son modificateur : Ctrl+Maj les catégories (Ctrl+PageUp et
// Ctrl+PageDown changent d'onglet dans le navigateur, qui ne les laisse pas
// à la page), Maj les sous-catégories, rien les éléments, Alt les
// exemplaires.
export const SCANNER_BINDINGS = defineBindings("scanner", {
  nextCategory: { keys: ["PageDown"], mods: ["ctrl", "shift"] },
  previousCategory: { keys: ["PageUp"], mods: ["ctrl", "shift"] },
  nextSubcategory: { keys: ["PageDown"], mods: ["shift"] },
  previousSubcategory: { keys: ["PageUp"], mods: ["shift"] },
  nextElement: { keys: ["PageDown"], mods: [] },
  previousElement: { keys: ["PageUp"], mods: [] },
  nextCopy: { keys: ["PageDown"], mods: ["alt"] },
  previousCopy: { keys: ["PageUp"], mods: ["alt"] },
  jump: { keys: ["Home"], mods: [] },
  jumpBack: { keys: ["Home"], mods: ["shift"] },
  steps: { keys: ["End"], mods: [] },
  straight: { keys: ["End"], mods: ["shift"] },
});

// Le RADAR (view/radar.js, doc/interface.md/"Le radar") : ce qui entoure le
// curseur, dans un rayon réglable, parmi les cibles choisies. Le même dans
// tous les modes, résolu AVANT la table du mode, avec sa propre section
// d'aide. Sous la main gauche : E balaie, Z règle le rayon, Q les cibles.
export const RADAR_BINDINGS = defineBindings("radar", {
  sweep: { keys: ["e"], mods: [] },
  sweepMenu: { keys: ["e"], mods: ["shift"] },
  widen: { keys: ["z"], mods: [] },
  narrow: { keys: ["z"], mods: ["shift"] },
  targets: { keys: ["q"], mods: [] },
});

// La VISION TACTIQUE (view/threats.js, doc/interface.md/"Les menaces") : C
// change le mode, qui ajoute la menace à l'annonce des cases ; Maj+C cherche
// la case sûre la plus proche ; X dit les
// menaces de la case, Maj+X en fait un menu. Le même dans tous les modes,
// résolu AVANT la table du mode, avec sa propre section d'aide.
export const THREAT_BINDINGS = defineBindings("threats", {
  cycleMode: { keys: ["c"], mods: [] },
  safeCell: { keys: ["c"], mods: ["shift"] },
  list: { keys: ["x"], mods: [] },
  listMenu: { keys: ["x"], mods: ["shift"] },
});

// Le menu des menaces d'une case, en plus de la navigation des menus
// (lib/menu.js, `menu.keys`) : Espace ouvre la fiche de l'unité, Entrée y
// amène le curseur.
defineBindings("threatList", {
  sheet: { keys: [" "], mods: [] },
});

// Le menu des résultats du radar, en plus de la navigation des menus
// (lib/menu.js, `menu.keys`) : Espace ouvre la fiche de la case du
// résultat, Entrée y amène le curseur.
defineBindings("radarResults", {
  sheet: { keys: [" "], mods: [] },
});

// Les INFORMATIONS sur la case du curseur et sur la partie, les mêmes en
// explorant comme en visant : résolues AVANT la table du mode (view/
// game-screen.js), elles ne sont déclarées qu'une fois, et l'aide (F1) les
// donne dans leur propre section. Rien n'y engage la partie : une touche
// seule suffit, sous la main gauche pour les plus fréquentes, que la main
// droite ne quitte pas les flèches.
export const INFO_BINDINGS = defineBindings("info", {
  whereAmI: { keys: ["Backspace"], mods: [] },
  faction: { keys: ["f"], mods: [] },
  integrity: { keys: ["v"], mods: [] },
  ammo: { keys: ["a"], mods: [] },
  vision: { keys: ["s"], mods: [] },
  movement: { keys: ["d"], mods: [] },
  level: { keys: ["l"], mods: [] },
  weapons: { keys: ["w"], mods: [] },
  weaponsMenu: { keys: ["w"], mods: ["shift"] },
  bonuses: { keys: ["b"], mods: [] },
  bonusesMenu: { keys: ["b"], mods: ["shift"] },
  turnInfo: { keys: ["t"], mods: [] },
  geography: { keys: ["g"], mods: [] },
  landscape: { keys: ["g"], mods: ["shift"] },
  overview: { keys: ["m"], mods: [] },
  group: { keys: ["u"], mods: [] },
  groupsMenu: { keys: ["u"], mods: ["shift"] },
  route: { keys: ["i"], mods: [] },
  routeKnown: { keys: ["i"], mods: ["shift"] },
  funds: { keys: ["r"], mods: [] },
  // Espace informe, Entrée agit : la fiche de la case (view/sheets.js).
  sheet: { keys: [" "], mods: [] },
});

// Le menu de recrutement, en plus de la navigation des menus (lib/menu.js,
// `menu.keys`, qui la résout d'abord) : Espace ouvre la fiche du type
// sélectionné au lieu de le recruter, comme partout Espace informe et Entrée
// agit. L'aide des menus tait alors Espace pour valider.
defineBindings("recruit", {
  sheet: { keys: [" "], mods: [] },
});

// Le même écran quand il faut VISER une case (la destination d'un
// déplacement) : le curseur (CURSOR_BINDINGS), Entrée choisit, Échap
// annule. Une table à part, pour que
// l'aide (F1) dise ce que font Entrée et Échap ICI.
export const TARGET_BINDINGS = defineBindings("target", {
  confirm: { keys: ["Enter"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});

// Viser où débarquer : comme TARGET_BINDINGS, plus Tab, qui ouvre la liste
// des cases de débarquement. Une table à part pour que l'aide dise ce que
// liste Tab ici.
export const UNLOAD_BINDINGS = defineBindings("unload", {
  confirm: { keys: ["Enter"], mods: [] },
  targetList: { keys: ["Tab"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});

// Les menus à en-têtes (view/heading-menu.js : l'historique, les armes), en
// plus de la navigation des menus (lib/menu.js) : Tab et Maj+Tab vont à
// l'en-tête suivant ou précédent.
export const HEADING_BINDINGS = defineBindings("headings", {
  nextHeading: { keys: ["Tab"], mods: [] },
  previousHeading: { keys: ["Tab"], mods: ["shift"] },
});

// Viser la cible d'une attaque : comme TARGET_BINDINGS, plus Tab, qui ouvre
// la liste des cibles valides. Une table à part : Tab ne veut rien dire en
// visant une destination, et l'aide ne doit pas le proposer là.
export const ATTACK_BINDINGS = defineBindings("attack", {
  confirm: { keys: ["Enter"], mods: [] },
  targetList: { keys: ["Tab"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});
