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
export const MAP_BINDINGS = defineBindings("map", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  act: { keys: ["Enter", " "], mods: [] },
  whereAmI: { keys: ["Backspace"], mods: [] },
  pause: { keys: ["Escape"], mods: [] },
});

// Le même écran quand il faut VISER une case (la destination d'un
// déplacement ; plus tard la cible d'une attaque, d'un débarquement...) : les
// mêmes touches pour le curseur, Entrée choisit, Échap annule. Une table à
// part, pour que l'aide (F1) dise ce que font Entrée et Échap ICI.
export const TARGET_BINDINGS = defineBindings("target", {
  up: { keys: ["ArrowUp"], mods: [] },
  down: { keys: ["ArrowDown"], mods: [] },
  left: { keys: ["ArrowLeft"], mods: [] },
  right: { keys: ["ArrowRight"], mods: [] },
  confirm: { keys: ["Enter", " "], mods: [] },
  whereAmI: { keys: ["Backspace"], mods: [] },
  cancel: { keys: ["Escape"], mods: [] },
});
