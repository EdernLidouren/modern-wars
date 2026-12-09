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
});

// L'écran de partie (view/game-screen.js), en exploration : le curseur
// parcourt la carte, Entrée ouvre les actions de l'unité de la case.
// Une INFORMATION peut tenir sur une touche seule (H ; celles de la case,
// INFO_BINDINGS) ; un geste qui engage
// la partie demande un modificateur (Maj+F, Maj+S), pour qu'une touche frappée par
// erreur ne joue rien. Jamais Ctrl pour un geste : le navigateur garde la
// plupart des Ctrl+lettre (Ctrl+F cherche dans la page). Ctrl+flèches, lui,
// ne sert au navigateur que dans un champ de texte : il fait sauter le
// curseur de plusieurs cases (config/interface.js/cursorJump), ici comme en
// visant.
// Virgule, point-virgule et deux-points : provisoires, choisis sur un clavier
// AZERTY, où les trois se suivent et se tapent sans Maj ; sur un clavier
// QWERTY, les deux-points demandent Maj et ne répondent donc pas
// (modificateurs exacts, lib/input.js).
export const MAP_BINDINGS = defineBindings("map", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  jumpUp: { keys: ["ArrowUp"], mods: ["ctrl"] },
  jumpDown: { keys: ["ArrowDown"], mods: ["ctrl"] },
  jumpLeft: { keys: ["ArrowLeft"], mods: ["ctrl"] },
  jumpRight: { keys: ["ArrowRight"], mods: ["ctrl"] },
  act: { keys: ["Enter", " "], mods: [] },
  previousUnit: { keys: [","], mods: [] },
  nextUnit: { keys: [":"], mods: [] },
  goToUnit: { keys: [";"], mods: [] },
  history: { keys: ["h"], mods: [] },
  endTurn: { keys: ["f"], mods: ["shift"] },
  save: { keys: ["s"], mods: ["shift"] },
  pause: { keys: ["Escape"], mods: [] },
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
  funds: { keys: ["r"], mods: [] },
});

// Le même écran quand il faut VISER une case (la destination d'un
// déplacement) : les mêmes touches
// pour le curseur, Entrée choisit, Échap annule. Une table à part, pour que
// l'aide (F1) dise ce que font Entrée et Échap ICI.
export const TARGET_BINDINGS = defineBindings("target", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  jumpUp: { keys: ["ArrowUp"], mods: ["ctrl"] },
  jumpDown: { keys: ["ArrowDown"], mods: ["ctrl"] },
  jumpLeft: { keys: ["ArrowLeft"], mods: ["ctrl"] },
  jumpRight: { keys: ["ArrowRight"], mods: ["ctrl"] },
  confirm: { keys: ["Enter", " "], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});

// Viser où débarquer : comme TARGET_BINDINGS, plus Tab, qui ouvre la liste
// des cases de débarquement. Une table à part pour que l'aide dise ce que
// liste Tab ici.
export const UNLOAD_BINDINGS = defineBindings("unload", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  jumpUp: { keys: ["ArrowUp"], mods: ["ctrl"] },
  jumpDown: { keys: ["ArrowDown"], mods: ["ctrl"] },
  jumpLeft: { keys: ["ArrowLeft"], mods: ["ctrl"] },
  jumpRight: { keys: ["ArrowRight"], mods: ["ctrl"] },
  confirm: { keys: ["Enter", " "], mods: [] },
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
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  jumpUp: { keys: ["ArrowUp"], mods: ["ctrl"] },
  jumpDown: { keys: ["ArrowDown"], mods: ["ctrl"] },
  jumpLeft: { keys: ["ArrowLeft"], mods: ["ctrl"] },
  jumpRight: { keys: ["ArrowRight"], mods: ["ctrl"] },
  confirm: { keys: ["Enter", " "], mods: [] },
  targetList: { keys: ["Tab"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});
