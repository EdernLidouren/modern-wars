// Vérifications du core — domaine « content ». La validation du contenu
// (core/content.js/validateContent) sur de petits contenus construits ici :
// ce qu'elle accepte, ce qu'elle refuse ; puis le VRAI contenu du jeu
// (data/content/), chargé et validé, avec le nom traduit de chaque entrée dans
// chaque langue. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js content`).

import { validateContent } from "../content.js";
import { throws } from "../../lib/check.js";
import { CONTENT } from "../../data/content/index.js";
import { LOCALE_TABLES } from "../../data/i18n/index.js";

// Le plus petit contenu complet : une locomotion de chaque couche, un
// terrain, une unité. Chaque cas de refus en dérive par une seule retouche.
function minimal() {
  return {
    locomotions: { foot: { layer: "surface" }, rotor: { layer: "air" } },
    terrains: { field: { moveCosts: { foot: 1, rotor: 1 } }, cliff: { moveCosts: {} } },
    units: { scout: { locomotion: "foot", movement: 3 } },
  };
}

export default function checkContent(run) {
  run.section("accepté", () => {
    const content = validateContent(minimal());
    run.same("contenu minimal : rendu tel quel", minimal(), content);
    run("registre gelé : une table", true, Object.isFrozen(content.terrains));
    run("registre gelé : une entrée en profondeur", true, Object.isFrozen(content.terrains.field.moveCosts));
    run("terrain impraticable pour tous : permis", true, Object.keys(content.terrains.cliff.moveCosts).length === 0);
    const raw = minimal();
    validateContent(raw);
    run("le contenu brut n'est pas gelé (copie)", false, Object.isFrozen(raw.terrains));
  });

  run.section("refusé", () => {
    // `edit` retouche un contenu minimal ; la validation doit lever.
    const refused = (label, edit) => {
      const raw = minimal();
      edit(raw);
      run(`refusé : ${label}`, true, throws(() => validateContent(raw)));
    };
    run("refusé : rien", true, throws(() => validateContent(null)));
    refused("table absente", (raw) => delete raw.units);
    refused("table inconnue à la racine", (raw) => (raw.weapons = {}));
    refused("table en tableau", (raw) => (raw.units = []));
    refused("identifiant en majuscules", (raw) => (raw.units.Scout = raw.units.scout));
    refused("identifiant à tiret", (raw) => (raw.units["light-tank"] = raw.units.scout));
    refused("entrée qui n'est pas un objet", (raw) => (raw.units.scout = 3));
    refused("couche inconnue", (raw) => (raw.locomotions.foot.layer = "underwater"));
    refused("champ inconnu (faute de frappe)", (raw) => (raw.units.scout.movment = 3));
    refused("terrain sans moveCosts", (raw) => delete raw.terrains.field.moveCosts);
    refused("coût d'une locomotion inconnue", (raw) => (raw.terrains.field.moveCosts.wheels = 1));
    refused("coût hérité du prototype", (raw) => (raw.terrains.field.moveCosts = JSON.parse('{"toString": 1}')));
    refused("coût nul", (raw) => (raw.terrains.field.moveCosts.foot = 0));
    refused("coût non entier", (raw) => (raw.terrains.field.moveCosts.foot = 1.5));
    refused("unité sur une locomotion inconnue", (raw) => (raw.units.scout.locomotion = "wheels"));
    refused("unité sur une locomotion du prototype", (raw) => (raw.units.scout.locomotion = "toString"));
    refused("mouvement nul", (raw) => (raw.units.scout.movement = 0));
    refused("mouvement absent", (raw) => delete raw.units.scout.movement);
  });

  run.section("contenu du jeu", () => {
    // L'import de data/content/index.js a déjà validé : un contenu faux
    // aurait fait échouer ce domaine entier au chargement.
    run("chargé : au moins une unité", true, Object.keys(CONTENT.units).length > 0);
    // Chaque entrée a son nom dans chaque langue : `<préfixe>.<id>.name`
    // (doc/content.md/"Noms traduits").
    const PREFIXES = { locomotions: "locomotion", terrains: "terrain", units: "unit" };
    const missing = [];
    for (const [table, prefix] of Object.entries(PREFIXES)) {
      for (const id of Object.keys(CONTENT[table])) {
        for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
          if (texts[`${prefix}.${id}.name`] === undefined) missing.push(`${locale} : ${prefix}.${id}.name`);
        }
      }
    }
    run.same("noms traduits : aucun manquant", [], missing);
  });
}
