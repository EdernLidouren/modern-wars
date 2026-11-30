// Vérifications de lib/ — domaine « save-store ». Le magasin de sauvegarde
// générique (lib/save-store.js) : écriture et relecture, obscurcissement,
// migrations, validation, et sa résistance à une donnée corrompue ou à un
// stockage absent. Un faux stockage en mémoire ; l'export et l'import d'un
// fichier (fenêtre native, FileReader) restent hors de portée d'un terminal,
// mais l'import passe par readText, vérifié ici. Lancées par
// core/checks/index.js/runChecks.

import { createSaveStore } from "../save-store.js";
import { throws } from "../check.js";

// Un stockage en mémoire, au contrat de localStorage.
function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    raw: (key) => items.get(key),
  };
}

// Un état valide : { cursor: entier, marked: [entiers] }.
function validate(data) {
  if (!data || !Number.isInteger(data.cursor) || !Array.isArray(data.marked)) return { success: false, reason: "invalid" };
  return { success: true, data };
}

function storeOn(storage, options = {}) {
  return createSaveStore({ storageKey: "save", version: 1, validate, fileName: "save.json", fileDescription: "Partie", storage, ...options });
}

// Les avertissements attendus sont tus le temps de l'appel.
function quietly(fn) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
}

export default function checkSaveStore(run) {
  const state = { cursor: 3, marked: [1, 4], name: "épée « courte »" };

  run.section("écriture et relecture", () => {
    const storage = memoryStorage();
    const store = storeOn(storage);
    run("sauvegarde : rien au départ", false, store.has());
    run("sauvegarde : rien au départ -> absent", "absent", store.load().reason);
    run("sauvegarde : écriture réussie", true, store.save(state).success);
    run("sauvegarde : présente après écriture", true, store.has());
    run.same("sauvegarde : relue à l'identique, accents compris", state, store.load().data);
    run.same("sauvegarde : format { version, data } en clair sans clé", { version: 1, data: state }, JSON.parse(storage.raw("save")));
    run("sauvegarde : effacée", false, (store.clear(), store.has()));
  });

  run.section("obscurcissement", () => {
    const storage = memoryStorage();
    const store = storeOn(storage, { obfuscationKey: "clé-du-jeu" });
    store.save(state);
    run("obscurcie : préfixe en clair", true, storage.raw("save").startsWith("OBF1:"));
    run("obscurcie : aucun texte de l'état en clair", false, storage.raw("save").includes("cursor"));
    run.same("obscurcie : relue à l'identique", state, store.load().data);
    const clear = storeOn(memoryStorage({ save: JSON.stringify({ version: 1, data: state }) }), { obfuscationKey: "clé-du-jeu" });
    run.same("obscurcie : un texte en clair reste lisible", state, clear.load().data);
    const otherKey = storeOn(memoryStorage({ save: storage.raw("save") }), { obfuscationKey: "autre clé" });
    run("obscurcie : mauvaise clé -> refus, jamais une lecture approximative", false, quietly(() => otherKey.load()).success);
    const noKey = storeOn(memoryStorage({ save: storage.raw("save") }));
    run("obscurcie : sans clé -> obfuscation", "obfuscation", noKey.load().reason);
  });

  run.section("migrations", () => {
    const old = memoryStorage({ save: JSON.stringify({ version: 1, data: { position: 2 } }) });
    const migrations = {
      1: (data) => ({ cursor: data.position, marked: [] }),
      2: (data) => ({ ...data, marked: [...data.marked, 0] }),
    };
    const store = storeOn(old, { version: 3, migrations });
    run.same("migrations : 1 -> 2 -> 3, une étape à la fois", { cursor: 2, marked: [0] }, store.load().data);
    const gap = storeOn(old, { version: 3, migrations: { 2: migrations[2] } });
    run("migrations : une étape manquante -> version", "version", gap.load().reason);
    const newer = storeOn(memoryStorage({ save: JSON.stringify({ version: 5, data: state }) }));
    run("migrations : une sauvegarde plus récente que le jeu -> version", "version", newer.load().reason);
    const failing = storeOn(old, { version: 2, migrations: { 1: () => { throw new Error("casse"); } } });
    run("migrations : une migration qui lève -> version, sans lever", "version", quietly(() => failing.load()).reason);
  });

  run.section("donnée suspecte", () => {
    const store = storeOn(memoryStorage());
    run("suspecte : JSON invalide -> parse", "parse", store.readText("{ pas du JSON").reason);
    run("suspecte : sans enveloppe -> format", "format", store.readText(JSON.stringify(state)).reason);
    run("suspecte : version non entière -> format", "format", store.readText(JSON.stringify({ version: "1", data: state })).reason);
    run("suspecte : refusée par la validation du jeu", "invalid", store.readText(JSON.stringify({ version: 1, data: { cursor: "a" } })).reason);
    const throwing = storeOn(memoryStorage({ save: JSON.stringify({ version: 1, data: null }) }), {
      validate: (data) => ({ success: true, data: data.cursor }),
    });
    run("suspecte : une validation qui lève -> invalid, sans lever", "invalid", quietly(() => throwing.load()).reason);
    const absent = storeOn(undefined);
    run("sans stockage : rien de présent", false, absent.has());
    run("sans stockage : écrire échoue sans lever", false, quietly(() => absent.save(state)).success);
  });

  run.section("création", () => {
    run("création : version invalide refusée", true, throws(() => storeOn(memoryStorage(), { version: 0 })));
    run("création : validate obligatoire", true, throws(() => storeOn(memoryStorage(), { validate: undefined })));
    run("création : clé d'obscurcissement vide refusée", true, throws(() => storeOn(memoryStorage(), { obfuscationKey: "" })));
  });
}
