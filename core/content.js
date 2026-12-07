// LE CONTENU DU JEU — validation des données brutes (data/content/*.json) et
// construction du REGISTRE que le core reçoit en paramètre. Headless : aucun
// accès au DOM, à l'audio ni au réseau ; le chargement des fichiers vit dans
// data/content/index.js, qui appelle validateContent.
//
// Pourquoi un registre INJECTÉ plutôt qu'importé par le core : le core se
// vérifie alors sur de petits contenus de test construits à la main, et le
// jeu peut un jour charger un autre contenu (extension, mod) sans toucher aux
// règles (CLAUDE.md/"Architecture").
//
// Format (détaillé dans doc/content.md) — quatre tables, chacune un objet
// { id: entrée } :
//   factions    : {} — la PALETTE des factions possibles, une couleur par
//                 entrée (rouge, vert...). Une carte y choisit ses factions.
//                 Aucun champ pour l'instant : l'entrée n'existe que pour son
//                 identifiant et ses textes.
//   locomotions : { layer: "surface" | "air" }
//   terrains    : { moveCosts: { <locomotion>: coût entier >= 1 } }
//                 une locomotion ABSENTE de moveCosts ne peut ni traverser
//                 ni occuper ce terrain (doc/rules.md/"Empilement et traversée").
//   units       : { locomotion: <locomotion>, movement: entier >= 1 }
// Les noms affichés ne sont PAS ici : ils vivent dans les textes traduits
// (`<table>.<id>.name`, voir doc/content.md), le contenu ne porte que des
// identifiants.
//
// Seuls les champs dont une règle du jeu a déjà besoin existent : chaque
// étape ajoute les siens (classe et armes avec le combat, coût avec le
// recrutement...), avec leur validation.

import { rejectUnknownFields } from "../lib/validate.js";

// Les couches (doc/rules.md/"Vocabulaire") : un invariant STRUCTUREL des
// règles, pas une donnée — les règles de traversée et d'embuscade en
// dépendent. Une troisième couche (sous-marin en plongée) changerait ces
// règles, donc ce fichier.
const LAYERS = ["surface", "air"];

// Un identifiant de contenu : minuscules ASCII, chiffres et soulignés, une
// lettre en tête. Il sert de morceau de clé de texte (`unit.<id>.name`) et
// de valeur dans les sauvegardes : une seule écriture possible.
const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

// Les tables attendues, dans l'ordre où elles se valident (une table ne
// cite que des tables validées AVANT elle).
const TABLES = ["factions", "locomotions", "terrains", "units"];

// Valide le contenu brut et rend le registre : une copie PROFONDÉMENT GELÉE,
// pour qu'aucune règle ne puisse le modifier par mégarde (il est partagé par
// tous les états de toutes les parties). Lève une Error claire à la première
// faute, préfixée « Contenu : » : le jeu ne démarre pas sur un contenu faux
// (CLAUDE.md/"Conventions de code", échouer au chargement).
export function validateContent(raw) {
  const fail = (message) => {
    throw new Error(`Contenu : ${message}`);
  };
  if (!isPlainObject(raw)) fail("l'objet de contenu est absent ou n'est pas un objet.");
  rejectUnknownFields(raw, TABLES, "racine", fail);
  for (const table of TABLES) {
    if (!isPlainObject(raw[table])) fail(`table « ${table} » absente ou n'est pas un objet.`);
    for (const id of Object.keys(raw[table])) {
      if (!ID_PATTERN.test(id)) fail(`${table} : identifiant « ${id} » invalide (minuscules, chiffres, soulignés, une lettre en tête).`);
      if (!isPlainObject(raw[table][id])) fail(`${table}.${id} : l'entrée n'est pas un objet.`);
    }
  }

  const factions = {};
  for (const [id, entry] of Object.entries(raw.factions)) {
    rejectUnknownFields(entry, [], `factions.${id}`, fail);
    factions[id] = {};
  }

  const locomotions = {};
  for (const [id, entry] of Object.entries(raw.locomotions)) {
    const where = `locomotions.${id}`;
    rejectUnknownFields(entry, ["layer"], where, fail);
    if (!LAYERS.includes(entry.layer)) fail(`${where} : couche « ${entry.layer} » inconnue (${LAYERS.join(", ")}).`);
    locomotions[id] = { layer: entry.layer };
  }

  const terrains = {};
  for (const [id, entry] of Object.entries(raw.terrains)) {
    const where = `terrains.${id}`;
    rejectUnknownFields(entry, ["moveCosts"], where, fail);
    if (!isPlainObject(entry.moveCosts)) fail(`${where} : moveCosts absent ou n'est pas un objet.`);
    const moveCosts = {};
    for (const [locomotion, cost] of Object.entries(entry.moveCosts)) {
      if (!Object.hasOwn(locomotions, locomotion)) fail(`${where}.moveCosts : locomotion « ${locomotion} » inconnue.`);
      if (!Number.isInteger(cost) || cost < 1) fail(`${where}.moveCosts.${locomotion} : le coût doit être un entier >= 1 (absent = impraticable).`);
      moveCosts[locomotion] = cost;
    }
    terrains[id] = { moveCosts };
  }

  const units = {};
  for (const [id, entry] of Object.entries(raw.units)) {
    const where = `units.${id}`;
    rejectUnknownFields(entry, ["locomotion", "movement"], where, fail);
    if (!Object.hasOwn(locomotions, entry.locomotion)) fail(`${where} : locomotion « ${entry.locomotion} » inconnue.`);
    if (!Number.isInteger(entry.movement) || entry.movement < 1) fail(`${where} : movement doit être un entier >= 1.`);
    units[id] = { locomotion: entry.locomotion, movement: entry.movement };
  }

  return deepFreeze({ factions, locomotions, terrains, units });
}

// --- Lectures du registre -------------------------------------------------

// La couche (« surface » ou « air ») d'un type d'unité, déduite de sa
// locomotion (doc/rules.md/"Vocabulaire").
export function layerOf(content, unitType) {
  return content.locomotions[content.units[unitType].locomotion].layer;
}

// Le coût, en points de mouvement, pour qu'un type d'unité ENTRE sur un
// terrain ; null si le terrain lui est impraticable.
export function moveCost(content, unitType, terrainId) {
  const cost = content.terrains[terrainId].moveCosts[content.units[unitType].locomotion];
  return cost ?? null;
}

// Objet littéral (ni tableau, ni null) : la forme de chaque table et de
// chaque entrée.
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function deepFreeze(value) {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === "object") deepFreeze(child);
  }
  return Object.freeze(value);
}
