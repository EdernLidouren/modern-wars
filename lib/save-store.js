// MAGASIN DE SAUVEGARDE : garde UN état de partie (un objet sérialisable en
// JSON) dans le stockage local, et l'exporte ou l'importe à la main (un
// fichier). Mécanisme générique, sur le patron de ./preferences.js : un jeu le
// crée avec SA version, SES migrations et SA validation (createSaveStore), et
// n'en voit que save/load/has/clear/exportFile/importFile. Aucun autre module
// n'a à connaître le format sur disque.
//
// FORMAT : { version, data }, JSON. `data` est l'état du jeu tel quel : l'état
// EST la sauvegarde, rien n'est recalculé à l'écriture. Avec une clé
// d'obscurcissement (`obfuscationKey`), le texte écrit est un PRÉFIXE EN CLAIR
// ("OBF1:") suivi du JSON obscurci (./obfuscate.js : décourage l'édition à la
// main, ne protège rien). Deux versions à ne jamais confondre : ce préfixe dit
// comment le texte est ENCODÉ, `version` dit la FORME de l'état ; monter l'une
// n'implique rien pour l'autre. Un texte sans préfixe est lu comme du JSON en
// clair (une sauvegarde écrite sans obscurcissement reste lisible).
//
// RELECTURE : une donnée lue (stockage ou fichier) est SUSPECTE par définition
// (corrompue, périmée, trafiquée). Elle passe, dans l'ordre :
//   1. le désobscurcissement si elle porte le préfixe ;
//   2. le JSON ;
//   3. l'enveloppe { version (entier), data } ;
//   4. les MIGRATIONS, une version à la fois (1 -> 2 -> 3, jamais en sautant
//      une étape) : `migrations[n](data)` rend l'état de la version n + 1. Une
//      étape manquante, ou une version plus récente que celle du jeu, est un
//      refus ("version"), jamais une lecture approximative ;
//   5. la VALIDATION du jeu, `validate(data)` -> { success: true, data, ... }
//      (l'état, éventuellement réparé, et tout ce que le jeu veut remonter, ex.
//      la liste de ses réparations) ou { success: false, reason }.
// Rien ne lève : chaque échec rend { success: false, reason }, pour que
// l'appelant décide quoi annoncer. reason ∈ "absent" (rien de sauvegardé),
// "storage" (stockage illisible), "read" (fichier illisible), "obfuscation",
// "parse", "format", "version", ou la raison rendue par `validate`.
//
// IMPORT : rend un état CANDIDAT, ne remplace jamais rien lui-même. Remplacer
// la partie en cours est destructif : à l'appelant de demander confirmation.

import { obfuscate, deobfuscate } from "./obfuscate.js";
import { saveTextFile } from "./download.js";

const OBFUSCATION_PREFIX = "OBF1:";

// Crée le magasin.
//   storageKey        la clé du stockage ;
//   version           la version COURANTE de la forme de l'état (entier >= 1) ;
//   migrations        (facultatif) { [n]: (data) => data de la version n + 1 } ;
//   validate          (data) -> { success: true, data, ... } | { success: false, reason } ;
//   obfuscationKey    (facultatif) chaîne non vide, propre au jeu, JAMAIS
//                     changée ensuite (toute sauvegarde existante deviendrait
//                     illisible) ; absente : écriture en clair ;
//   fileName, fileDescription  le nom proposé et la description du fichier exporté ;
//   storage           (facultatif) localStorage par défaut ; un faux pour les
//                     vérifications.
export function createSaveStore({
  storageKey,
  version,
  migrations = {},
  validate,
  obfuscationKey = null,
  fileName,
  fileDescription,
  storage = globalThis.localStorage,
}) {
  if (!Number.isInteger(version) || version < 1) throw new Error(`save-store : version invalide (${version}), entier >= 1 attendu.`);
  if (typeof validate !== "function") throw new Error("save-store : validate (data) -> { success, ... } est obligatoire.");
  if (obfuscationKey !== null && (typeof obfuscationKey !== "string" || obfuscationKey === "")) {
    throw new Error("save-store : obfuscationKey doit être une chaîne non vide, ou absente.");
  }

  function encode(data) {
    const json = JSON.stringify({ version, data });
    return obfuscationKey === null ? json : OBFUSCATION_PREFIX + obfuscate(json, obfuscationKey);
  }

  // Étapes 1 à 5 de l'en-tête, sur un texte brut (stockage ou fichier).
  function readText(raw) {
    let json = raw;
    if (raw.startsWith(OBFUSCATION_PREFIX)) {
      if (obfuscationKey === null) return { success: false, reason: "obfuscation" };
      try {
        json = deobfuscate(raw.slice(OBFUSCATION_PREFIX.length), obfuscationKey);
      } catch {
        return { success: false, reason: "obfuscation" };
      }
    }

    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch {
      return { success: false, reason: "parse" };
    }
    if (!parsed || typeof parsed !== "object" || !Number.isInteger(parsed.version) || !("data" in parsed)) {
      return { success: false, reason: "format" };
    }
    if (parsed.version < 1 || parsed.version > version) return { success: false, reason: "version" };

    let data = parsed.data;
    for (let from = parsed.version; from < version; from++) {
      const migrate = migrations[from];
      if (typeof migrate !== "function") return { success: false, reason: "version" };
      try {
        data = migrate(data);
      } catch (error) {
        console.warn(`save-store : migration ${from} -> ${from + 1} en échec.`, error);
        return { success: false, reason: "version" };
      }
    }

    // La validation du jeu peut lever sur une donnée vraiment étrangère :
    // c'est alors un refus comme un autre, jamais une exception qui remonte.
    let result;
    try {
      result = validate(data);
    } catch (error) {
      console.warn("save-store : la validation a levé.", error);
      return { success: false, reason: "invalid" };
    }
    if (!result || typeof result.success !== "boolean") throw new Error("save-store : validate doit rendre { success, ... }.");
    return result;
  }

  // Écrit l'état. Ne lève jamais : { success } (quota, mode privé, stockage
  // désactivé, état non sérialisable -> false et un avertissement). Le retour
  // sensoriel (son, annonce) reste à l'appelant, et seulement sur un succès.
  function save(data) {
    try {
      storage.setItem(storageKey, encode(data));
      return { success: true };
    } catch (error) {
      console.warn("save-store : écriture impossible, partie non sauvegardée.", error);
      return { success: false };
    }
  }

  function load() {
    let raw;
    try {
      raw = storage?.getItem(storageKey) ?? null;
    } catch (error) {
      console.warn("save-store : lecture du stockage impossible.", error);
      return { success: false, reason: "storage" };
    }
    if (raw === null) return { success: false, reason: "absent" };
    return readText(raw);
  }

  function has() {
    try {
      return (storage?.getItem(storageKey) ?? null) !== null;
    } catch {
      return false;
    }
  }

  function clear() {
    try {
      storage.removeItem(storageKey);
      return { success: true };
    } catch (error) {
      console.warn("save-store : effacement impossible.", error);
      return { success: false };
    }
  }

  // Fichier au même format que le stockage, donc ré-importable tel quel. Rend
  // la promesse de ./download.js/saveTextFile ("saved" | "cancelled" |
  // "downloaded"), que l'appelant annonce. À appeler directement depuis le
  // geste de l'utilisateur (la fenêtre native exige une activation récente).
  function exportFile(data) {
    return saveTextFile(fileName, encode(data), { description: fileDescription });
  }

  // Lit un File -> même résultat que load (un état CANDIDAT), ou
  // { success: false, reason: "read" }.
  function importFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve({ success: false, reason: "read" });
      reader.onload = () => resolve(readText(String(reader.result)));
      reader.readAsText(file);
    });
  }

  return { save, load, has, clear, exportFile, importFile, readText };
}
