// Le contenu du jeu (factions, équipes, classes, terrains, zones, locomotions, armes, unités) : un JSON pur par table
// (data/content/<table>.json, format dans doc/content.md), chargé par fetch
// comme les textes (data/i18n/index.js), puis VALIDÉ par le core
// (core/content.js/validateContent). POINT D'ACCÈS UNIQUE au registre : main.js
// le lit et l'INJECTE au core, qui ne l'importe jamais.
// `await` au niveau module : un contenu invalide fait échouer cet import, donc
// le démarrage, avec un message qui nomme la table, l'entrée et la faute.

import { loadJson } from "../../lib/i18n.js";
import { validateContent } from "../../core/content.js";

const [factions, teams, classes, locomotions, terrains, zones, weapons, units] = await Promise.all([
  loadJson("data/content/factions.json"),
  loadJson("data/content/teams.json"),
  loadJson("data/content/classes.json"),
  loadJson("data/content/locomotions.json"),
  loadJson("data/content/terrains.json"),
  loadJson("data/content/zones.json"),
  loadJson("data/content/weapons.json"),
  loadJson("data/content/units.json"),
]);

export const CONTENT = validateContent({ factions, teams, classes, locomotions, terrains, zones, weapons, units });
