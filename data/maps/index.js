// Les cartes du jeu : un JSON pur par carte, rangé par mode
// (data/maps/<mode>/<id>.json, format dans doc/maps.md), chargées par fetch
// comme le contenu (data/content/index.js). Chaque dossier de mode a son
// `index.json`, la liste ordonnée de ses cartes : un site statique ne sait pas
// lister un dossier. Pour l'instant, un seul mode : le mode classique.
// POINT D'ACCÈS UNIQUE : main.js y prend la carte d'une nouvelle partie et la
// passe au core (core/setup.js/gameFromMap).
// Chaque carte est VALIDÉE au chargement, en créant une partie à blanc avec
// sa configuration par défaut : une carte fausse fait échouer cet import, donc
// le démarrage, avec un message qui nomme la carte et la faute, jamais au
// moment où un joueur la choisit.

import { loadJson } from "../../lib/i18n.js";
import { gameFromMap } from "../../core/setup.js";
import { CONTENT } from "../content/index.js";

// Les identifiants des cartes classiques, dans l'ordre de leur liste (le nom
// du fichier sans .json).
export const CLASSIC_MAP_IDS = await loadJson("data/maps/classic/index.json");

const loaded = await Promise.all(CLASSIC_MAP_IDS.map((id) => loadJson(`data/maps/classic/${id}.json`)));

// Les cartes classiques, par identifiant, telles qu'écrites dans leur fichier.
export const MAPS = {};
CLASSIC_MAP_IDS.forEach((id, i) => {
  try {
    gameFromMap(loaded[i], CONTENT);
  } catch (error) {
    throw new Error(`${error.message} (data/maps/classic/${id}.json)`);
  }
  MAPS[id] = loaded[i];
});
