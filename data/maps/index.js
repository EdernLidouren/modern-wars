// Les cartes du jeu : un JSON pur par carte (data/maps/<id>.json, format dans
// doc/maps.md), chargées par fetch comme le contenu (data/content/index.js).
// POINT D'ACCÈS UNIQUE : main.js y prend la carte d'une nouvelle partie et la
// passe au core (core/game.js/createGame).
// Chaque carte est VALIDÉE au chargement, en créant une partie à blanc : une
// carte fausse fait échouer cet import, donc le démarrage, avec un message qui
// nomme la carte et la faute — jamais au moment où un joueur la choisit.

import { loadJson } from "../../lib/i18n.js";
import { createGame } from "../../core/game.js";
import { CONTENT } from "../content/index.js";

// Les cartes, par identifiant (le nom du fichier sans .json).
const MAP_IDS = ["test", "regions"];

const loaded = await Promise.all(MAP_IDS.map((id) => loadJson(`data/maps/${id}.json`)));

export const MAPS = {};
MAP_IDS.forEach((id, i) => {
  try {
    createGame(loaded[i], CONTENT);
  } catch (error) {
    throw new Error(`${error.message} (data/maps/${id}.json)`);
  }
  MAPS[id] = loaded[i];
});
