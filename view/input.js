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
// Une INFORMATION peut tenir sur une touche seule (T, R, H) ; un geste qui engage
// la partie demande un modificateur (Maj+F, Maj+S), pour qu'une touche frappée par
// erreur ne joue rien. Jamais Ctrl pour un geste : le navigateur garde la
// plupart des Ctrl+lettre (Ctrl+F cherche dans la page). Ctrl+flèches, lui,
// ne sert au navigateur que dans un champ de texte : il fait sauter le
// curseur de plusieurs cases (config/interface.js/cursorJump), ici comme en
// visant.
// Virgule et deux-points : provisoires, choisis sur un clavier AZERTY, où
// tous deux se tapent sans Maj ; sur un clavier QWERTY, les deux-points
// demandent Maj et ne répondent donc pas (modificateurs exacts, lib/input.js).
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
  whereAmI: { keys: ["Backspace"], mods: [] },
  turnInfo: { keys: ["t"], mods: [] },
  funds: { keys: ["r"], mods: [] },
  history: { keys: ["h"], mods: [] },
  endTurn: { keys: ["f"], mods: ["shift"] },
  save: { keys: ["s"], mods: ["shift"] },
  pause: { keys: ["Escape"], mods: [] },
});

// Le même écran quand il faut VISER une case (la destination d'un
// déplacement ; plus tard celle d'un débarquement...) : les mêmes touches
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
  whereAmI: { keys: ["Backspace"], mods: [] },
  turnInfo: { keys: ["t"], mods: [] },
  funds: { keys: ["r"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});

// Le menu de l'historique (view/game-screen.js), en plus de la navigation
// des menus (lib/menu.js) : Tab et Maj+Tab vont à l'en-tête de tour suivant
// ou précédent.
export const HISTORY_BINDINGS = defineBindings("history", {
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
  whereAmI: { keys: ["Backspace"], mods: [] },
  turnInfo: { keys: ["t"], mods: [] },
  funds: { keys: ["r"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});
