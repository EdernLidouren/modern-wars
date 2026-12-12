// Vérifications du contenu — domaine « i18n-content ». Les VRAIES tables de
// textes du jeu (data/i18n/) passées au moteur de lib/i18n.js : grammaire
// déclarée pour chaque langue, mêmes paramètres d'une langue à l'autre,
// réglage de langue aligné sur les langues chargées, une phrase d'aide et un
// nom de touche pour chaque raccourci, et le rendu de quelques gabarits. Le
// moteur lui-même est vérifié à part, sur des tables de test
// (lib/checks/i18n.check.js). Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js i18n-content`).

import { parseMessage, normalizeGrammar, messageParams } from "../../lib/i18n/message.js";
import { bindingTableIds, bindingTable, needsKeyName, keyNameKey } from "../../lib/input.js";
import { helpKey } from "../../lib/help.js";
import { LOCALE_TABLES, GRAMMAR, t, setLocale, getLocale, availableLocales } from "../../data/i18n/index.js";
import { PREF_CONSTRAINTS } from "../../config/preferences.js";
// Les tables de raccourcis s'enregistrent à l'import de leur module
// (lib/input.js/defineBindings) : importées ici pour que la vérification les
// voie TOUTES. Une table déclarée dans un autre module ajoute son import ici.
import "../../lib/menu.js";
import "../../view/input.js";

// Espace insécable : avant « : » dans les textes français (posée par
// tools/check_i18n_parity.py --sort, voir doc/i18n.md/"Typographie et ponctuation").
const NBSP = " ";
// Espace fine insécable : avant « ? », « ! » et « ; » (même outil).
const NNBSP = " ";

export default function checkI18nContent(run) {
  run.same("grammaire déclarée : langues", Object.keys(LOCALE_TABLES).sort(), Object.keys(GRAMMAR).sort());
  run("tables du jeu : une clé se rend", true, typeof t("menu.position", { index: 1, total: 2 }) === "string");

  // Parité des PARAMÈTRES entre langues : une même clé utilise les mêmes noms
  // de paramètres dans chaque langue (un « {cout} » au lieu de « {count} »
  // passerait le chargement, puis s'annoncerait tel quel). Référence : le
  // français, comme tools/check_i18n_parity.py.
  {
    const paramsByLocale = {};
    for (const [locale, table] of Object.entries(LOCALE_TABLES)) {
      const grammar = normalizeGrammar(GRAMMAR[locale]);
      paramsByLocale[locale] = {};
      for (const [key, value] of Object.entries(table)) {
        if (typeof value === "string") paramsByLocale[locale][key] = messageParams(parseMessage(value, { locale, grammar }));
      }
    }
    const mismatches = [];
    for (const [locale, keys] of Object.entries(paramsByLocale)) {
      if (locale === "fr") continue;
      for (const [key, reference] of Object.entries(paramsByLocale.fr)) {
        const other = keys[key];
        if (other !== undefined && other.join(",") !== reference.join(",")) {
          mismatches.push(`${key} : fr {${reference.join(", ")}} / ${locale} {${other.join(", ")}}`);
        }
      }
    }
    run.same("tables du jeu : mêmes paramètres dans chaque langue", [], mismatches);
  }

  // Réglage de langue (Options > Langue) : "auto" puis exactement les langues
  // chargées, chacune avec son libellé dans chaque langue — une langue ajoutée
  // sans son entrée de réglage, ou l'inverse, échoue ici.
  run.same("réglage de langue : auto + langues chargées", ["auto", ...availableLocales()].sort(), [...PREF_CONSTRAINTS.locale.values].sort());
  run(
    "réglage de langue : libellés présents",
    true,
    PREF_CONSTRAINTS.locale.values.every((value) => Object.values(LOCALE_TABLES).every((table) => typeof table[`menu.options.language.${value}`] === "string"))
  );

  // Aide des touches (lib/help.js) : générée des tables, elle n'a besoin que
  // d'une phrase par action et d'un nom par touche ; une phrase d'aide sans
  // raccourci est un reste à retirer.
  {
    const missing = [];
    const helpTexts = new Set(["help.title", "help.entry"]);
    for (const id of bindingTableIds()) {
      for (const [action, binding] of Object.entries(bindingTable(id))) {
        const keys = [helpKey(id, action), ...binding.mods.map((mod) => `key.mod.${mod}`)];
        for (const key of binding.keys) if (needsKeyName(key)) keys.push(keyNameKey(key));
        helpTexts.add(helpKey(id, action));
        for (const key of keys) {
          for (const [lang, table] of Object.entries(LOCALE_TABLES)) if (table[key] === undefined) missing.push(`${lang} ${key} (${id}.${action})`);
        }
      }
    }
    run.same("aide des touches : chaque raccourci a sa phrase et ses noms de touches", [], missing);
    const orphans = [];
    for (const [lang, table] of Object.entries(LOCALE_TABLES)) {
      for (const key of Object.keys(table)) if (key.startsWith("help.") && !helpTexts.has(key)) orphans.push(`${lang} ${key}`);
    }
    run.same("aide des touches : aucune phrase sans raccourci", [], orphans);
  }

  // Quelques vrais gabarits, rendus dans chaque langue (la langue du jeu est
  // toujours remise comme avant).
  const previousLocale = getLocale();
  try {
    const render = (locale, key, params) => {
      setLocale(locale);
      return t(key, params);
    };
    run("fr : 1 élément ignoré", "1 élément ignoré", render("fr", "menu.skipped", { count: 1 }));
    run("en : 3 items skipped", "3 items skipped", render("en", "menu.skipped", { count: 3 }));
    run("fr : ligne décrite", `Langue, Français${NBSP}: x`, render("fr", "menu.described", { text: "Langue, Français", description: "x" }));
    run("fr : début de tour", "Tour 2, faction verte, joueur.", render("fr", "game.turn_start", { turn: 2, faction: "faction verte", controller: "human" }));
    run("en : turn start", "Turn 2, green faction, player.", render("en", "game.turn_start", { turn: 2, faction: "green faction", controller: "human" }));
    run("fr : case visée, 1 point", "plaine en B - 3, 1 point", render("fr", "game.target.cost", { cell: "plaine en B - 3", cost: 1 }));
    run("en : case visée, 2 points", "plain at B - 3, 2 points", render("en", "game.target.cost", { cell: "plain at B - 3", cost: 2 }));
    run("fr : case vide", "forêt en C - 4", render("fr", "game.cell", { ground: "forêt", coordinate: "C - 4", fog: "no" }));
    run("fr : case occupée, unité prête", "tank léger vert en C - 4, forêt", render("fr", "game.cell_occupied", { unit: "tank léger vert", coordinate: "C - 4", ground: "forêt", status: "ready", hidden: "no" }));
    run("fr : case occupée, unité au tour fini", "infanterie rouge en A - 1, plaine, tour fini", render("fr", "game.cell_occupied", { unit: "infanterie rouge", coordinate: "A - 1", ground: "plaine", status: "done", hidden: "no" }));
    run("en : occupied cell, turn skipped", "red infantry at A - 1, plain, turn skipped", render("en", "game.cell_occupied", { unit: "red infantry", coordinate: "A - 1", ground: "plain", status: "passed", hidden: "no" }));
    run("fr : unité furtive, déplacement interrompu", "infanterie rouge en D - 1, forêt, furtivité, déplacement interrompu", render("fr", "game.cell_occupied", { unit: "infanterie rouge", coordinate: "D - 1", ground: "forêt", status: "interrupted", hidden: "yes" }));
    run("fr : intégrité, sans coupure", `tank léger vert (70${NBSP}%)`, render("fr", "game.unit_integrity", { unit: "tank léger vert", integrity: 70 }));
    run("en : integrity", "green light tank (70%)", render("en", "game.unit_integrity", { unit: "green light tank", integrity: 70 }));
    run("fr : capture en cours", "ville rouge, capture 120 sur 200", render("fr", "game.zone_capture", { zone: "ville rouge", progress: 120, threshold: 200 }));
    run("fr : fin de tour, 2 unités", "2 unités peuvent encore agir.", render("fr", "game.end_turn.units", { count: 2 }));
    run("en : end turn, 1 unit", "One unit can still act.", render("en", "game.end_turn.units", { count: 1 }));
    run("fr : fin de tour, 1 zone", "Une zone peut recruter.", render("fr", "game.end_turn.zones", { count: 1 }));
    run("fr : fin de tour, la question", `Finir votre tour${NNBSP}? 2 unités peuvent encore agir.`, render("fr", "game.end_turn.question", { waiting: render("fr", "game.end_turn.units", { count: 2 }) }));
    run("fr : unité en attente, déplacée", "infanterie rouge en D - 7, plaine, déplacement fait", render("fr", "game.end_turn.unit", { unit: "infanterie rouge", coordinate: "D - 7", ground: "plaine", status: "moved" }));
    run("fr : nom d'unité seul, sans couleur", "tank léger", render("fr", "unit.light_tank.name"));
    run("en : waiting unit, ready", "red infantry at D - 7, plain", render("en", "game.end_turn.unit", { unit: "red infantry", coordinate: "D - 7", ground: "plain", status: "ready" }));
  } finally {
    setLocale(previousLocale);
  }
}
