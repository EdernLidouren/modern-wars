// LA VUE D'ENSEMBLE DES CARTES au terminal, avec Node : ce que dit le menu de
// la vue d'ensemble (core/overview.js, view/overview.js,
// doc/map-analysis.md/"La vue d'ensemble") pour chaque carte, pour juger à
// l'oreille ce qu'elle apprend sans ouvrir le navigateur. Jamais chargé par
// le jeu.
//
//   node tools/map-overview.js                 -> toutes les cartes, sans
//                                                 « vous » (avant la partie)
//   node tools/map-overview.js crossroads      -> ces cartes
//   node tools/map-overview.js --as red passes -> vue par la faction rouge
//
// Les en-têtes sont précédés de « ## » ; les textes sont ceux du jeu, en
// français, sans la majuscule que leur ajoute l'annonce.

import { installFileFetch } from "./node-fetch.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { overviewLines } = await import("../view/overview.js");
const { setLocale } = await import("../data/i18n/index.js");

setLocale("fr");
const args = process.argv.slice(2);
const asAt = args.indexOf("--as");
const viewer = asAt === -1 ? null : args[asAt + 1];
const wanted = args.filter((arg, i) => !arg.startsWith("--") && (asAt === -1 || i !== asAt + 1));
const unknown = wanted.filter((id) => !(id in MAPS));
if (unknown.length > 0) {
  console.log(`Carte inconnue : ${unknown.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);
  process.exitCode = 1;
}

for (const id of wanted.length > 0 ? wanted.filter((id) => id in MAPS) : Object.keys(MAPS)) {
  const map = MAPS[id];
  const state = gameFromMap(map, CONTENT, defaultSetup(map, CONTENT));
  if (viewer !== null && !state.factions.some((faction) => faction.id === viewer)) {
    console.log(`${id} : pas de faction « ${viewer} ».`);
    continue;
  }
  console.log(`=== ${id}`);
  for (const line of overviewLines(state, CONTENT, viewer)) console.log(line.heading ? `## ${line.text}` : `   ${line.text}`);
  console.log("");
}
