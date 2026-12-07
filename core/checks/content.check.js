// Vérifications du core — domaine « content ». La validation du contenu
// (core/content.js/validateContent) sur de petits contenus construits ici :
// ce qu'elle accepte, ce qu'elle refuse ; puis le VRAI contenu du jeu
// (data/content/), chargé et validé, avec le nom traduit de chaque entrée dans
// chaque langue. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js content`).

import { validateContent } from "../content.js";
import { throws } from "../../lib/check.js";
import { CONTENT } from "../../data/content/index.js";
import { LOCALE_TABLES, GRAMMAR, t, nameRef, setLocale, getLocale, setI18nWarningHandler } from "../../data/i18n/index.js";

// Le plus petit contenu complet : une locomotion de chaque couche, un
// terrain, une unité. Chaque cas de refus en dérive par une seule retouche.
function minimal() {
  return {
    factions: { red: {} },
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
    refused("faction avec un champ", (raw) => (raw.factions.red.color = "#f00"));
  });

  run.section("contenu du jeu", () => {
    // L'import de data/content/index.js a déjà validé : un contenu faux
    // aurait fait échouer ce domaine entier au chargement.
    run("chargé : au moins une unité", true, Object.keys(CONTENT.units).length > 0);
    // Chaque entrée a son nom dans chaque langue : `<préfixe>.<id>.name`
    // (doc/content.md/"Noms traduits").
    const PREFIXES = { factions: "faction", locomotions: "locomotion", terrains: "terrain", units: "unit" };
    const missing = [];
    for (const [table, prefix] of Object.entries(PREFIXES)) {
      for (const id of Object.keys(CONTENT[table])) {
        for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
          if (texts[`${prefix}.${id}.name`] === undefined) missing.push(`${locale} : ${prefix}.${id}.name`);
        }
      }
    }
    // Une faction nomme aussi ce qui lui appartient (« infanterie verte ») :
    // son gabarit `.member` en plus de son nom.
    for (const id of Object.keys(CONTENT.factions)) {
      for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
        if (texts[`faction.${id}.member`] === undefined) missing.push(`${locale} : faction.${id}.member`);
      }
    }
    run.same("noms traduits : aucun manquant", [], missing);
  });

  run.section("noms des unités d'une faction", () => {
    // Le genre manquant ne se remarque pas au rendu (repli sur « other », le
    // masculin) : chaque nom d'unité le déclare, dans chaque langue dont la
    // grammaire connaît le genre (data/i18n/grammar.json).
    const genderless = [];
    for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
      if (!GRAMMAR[locale]?.attributes?.gender) continue;
      for (const id of Object.keys(CONTENT.units)) {
        if (texts[`unit.${id}.name`]?.gender === undefined) genderless.push(`${locale} : unit.${id}.name`);
      }
    }
    run.same("noms d'unité : genre déclaré", [], genderless);
    // Chaque couleur avec chaque unité, dans chaque langue, sans un seul
    // avertissement de rendu : en français, la couleur s'accorde au genre du
    // nom, qui doit donc être déclaré.
    const previousLocale = getLocale();
    const warnings = [];
    setI18nWarningHandler((message) => warnings.push(message));
    try {
      for (const locale of Object.keys(LOCALE_TABLES)) {
        setLocale(locale);
        for (const faction of Object.keys(CONTENT.factions)) {
          for (const unit of Object.keys(CONTENT.units)) t(`faction.${faction}.member`, { noun: nameRef(`unit.${unit}.name`) });
        }
      }
      run.same("toutes les combinaisons : aucun avertissement", [], warnings);
      setLocale("fr");
      run("fr : accord au féminin", "infanterie verte", t("faction.green.member", { noun: nameRef("unit.infantry.name") }));
      run("fr : accord au masculin", "tank léger vert", t("faction.green.member", { noun: nameRef("unit.light_tank.name") }));
      run("fr : nom de faction", "faction verte", t("faction.green.name"));
      setLocale("en");
      run("en : couleur devant le nom", "green light tank", t("faction.green.member", { noun: nameRef("unit.light_tank.name") }));
    } finally {
      // Retour au gestionnaire par défaut de lib/i18n.js (la console).
      setI18nWarningHandler((message) => console.warn(`i18n: ${message}`));
      setLocale(previousLocale);
    }
  });
}
