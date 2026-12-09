// Vérifications de lib/ — domaine « input ». Moteur d'entrée (lib/input.js) :
// registre des tables (defineBindings) et noms de touches pour l'aide
// (describeBinding, needsKeyName, keyNameKey). Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js input`).

import { defineBindings, bindingTable, removeBindings, describeBinding, needsKeyName, keyNameKey, withoutClaimedKeys } from "../input.js";
import { throws } from "../check.js";

// Noms de touches de test : la clé elle-même, entre crochets, pour voir
// quel nom l'aide a demandé.
const t = (key) => `[${key}]`;

export default function checkInput(run) {
  // --- Registre : une table se retrouve par son id, un id ne sert qu'une fois.
  // Table d'essai retirée en fin de passe, quoi qu'il arrive.
  try {
    const table = defineBindings("checks.input.sample", { act: { keys: ["a"], mods: [] } });
    run("registre : la table rendue est celle déclarée", table, bindingTable("checks.input.sample"));
    run("registre : id déjà pris refusé", true, throws(() => defineBindings("checks.input.sample", {})));
    run("registre : id inconnu -> undefined", undefined, bindingTable("checks.input.absent"));
  } finally {
    removeBindings("checks.input.sample");
  }
  run("registre : table d'essai retirée", undefined, bindingTable("checks.input.sample"));

  // --- Forme d'une table : une faute de frappe échoue à la déclaration,
  // jamais un binding qui ne correspondrait jamais. Aucune table refusée ne
  // reste au registre.
  const refused = (table) => {
    try {
      return throws(() => defineBindings("checks.input.shape", table));
    } finally {
      removeBindings("checks.input.shape");
    }
  };
  run("forme : modificateur inconnu refusé", true, refused({ act: { keys: ["a"], mods: ["control"] } }));
  run("forme : keys absent refusé", true, refused({ act: { mods: [] } }));
  run("forme : keys vide refusé", true, refused({ act: { keys: [], mods: [] } }));
  run("forme : touche vide refusée", true, refused({ act: { keys: [""], mods: [] } }));
  run("forme : mods absent refusé", true, refused({ act: { keys: ["a"] } }));
  run("forme : modificateur en double refusé", true, refused({ act: { keys: ["a"], mods: ["shift", "shift"] } }));
  run("forme : table correcte acceptée", false, refused({ act: { keys: ["a", "ArrowUp"], mods: ["ctrl", "shift"] } }));

  // --- Touches à nommer : lettres, chiffres et touches de fonction
  // s'écrivent telles quelles, tout le reste a un nom de la langue.
  run("lettre : écrite telle quelle", false, needsKeyName("q"));
  run("chiffre : écrit tel quel", false, needsKeyName("5"));
  run("touche de fonction : écrite telle quelle", false, needsKeyName("F1"));
  run("flèche : nommée", true, needsKeyName("ArrowUp"));
  run("espace : nommée", true, needsKeyName(" "));
  run("espace : clé key.Space", "key.Space", keyNameKey(" "));
  run("touche nommée : clé key.<touche>", "key.Escape", keyNameKey("Escape"));

  // --- Description d'un binding : une chaîne par touche, modificateurs
  // en tête, dans l'ordre Ctrl, Alt, Maj.
  run.same("plusieurs touches", ["[key.ArrowLeft]", "Q", "A"], describeBinding({ keys: ["ArrowLeft", "q", "a"], mods: [] }, t));
  run.same("lettre avec Maj", ["[key.mod.shift]+S"], describeBinding({ keys: ["s"], mods: ["shift"] }, t));
  run.same("ordre des modificateurs", ["[key.mod.ctrl]+[key.mod.shift]+[key.ArrowUp]"], describeBinding({ keys: ["ArrowUp"], mods: ["shift", "ctrl"] }, t));
  run.same("touche de fonction", ["F1"], describeBinding({ keys: ["F1"], mods: [] }, t));
  run.same("espace", ["[key.Space]"], describeBinding({ keys: [" "], mods: [] }, t));

  // --- Les touches qu'une table prioritaire prend déjà.
  const confirm = { keys: ["Enter", " "], mods: [] };
  run.same("touche prise, mêmes modificateurs : retirée", ["Enter"], withoutClaimedKeys(confirm, { sheet: { keys: [" "], mods: [] } }).keys);
  run.same("autres modificateurs : gardée", ["Enter", " "], withoutClaimedKeys(confirm, { sheet: { keys: [" "], mods: ["shift"] } }).keys);
  run.same("lettre, casse ignorée", [], withoutClaimedKeys({ keys: ["s"], mods: [] }, { other: { keys: ["S"], mods: [] } }).keys);
  run.same("binding d'origine intact", ["Enter", " "], confirm.keys);
}
