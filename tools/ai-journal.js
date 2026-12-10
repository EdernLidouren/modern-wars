// LE JOURNAL DE L'IA au terminal, avec Node : ce que chaque faction voit,
// craint et vise au début de la partie (ai/journal.js, doc/ai.md/"Le
// journal"), pour régler l'IA sans le navigateur et la lire au lecteur
// d'écran. Jamais chargé par le jeu.
//
//   node tools/ai-journal.js                -> la plaine rase
//   node tools/ai-journal.js passes test    -> ces cartes
//   node tools/ai-journal.js --fog passes   -> avec le brouillard
//
// Les noms sont ceux du jeu, en français ; les coordonnées, celles du jeu
// par défaut (colonnes en lettres, lignes comptées depuis le haut).

import { installFileFetch } from "./node-fetch.js";
import { formatCoordinate } from "../lib/coordinate-label.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { aiJournal } = await import("../ai/index.js");
const { t, nameRef, setLocale } = await import("../data/i18n/index.js");

setLocale("fr");
const args = process.argv.slice(2);
const fog = args.includes("--fog");
const wanted = args.filter((arg) => !arg.startsWith("--"));
const unknown = wanted.filter((id) => !(id in MAPS));
if (unknown.length > 0) {
  console.log(`Carte inconnue : ${unknown.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);
  process.exitCode = 1;
}

for (const id of wanted.length > 0 ? wanted.filter((id) => id in MAPS) : ["flatland"]) {
  const map = MAPS[id];
  const setup = defaultSetup(map, CONTENT);
  const state = gameFromMap(map, CONTENT, { ...setup, fog });
  const height = state.terrain.length;
  const names = {
    faction: (faction) => t(`faction.${faction}.name`),
    unit: (unit) => t("game.unit_number", { unit: t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), number: unit.number }),
    zone: (zone) => {
      const noun = nameRef(`zone.${zone.type}.name`);
      return zone.faction === null ? t("zone.neutral", { noun }) : t(`faction.${zone.faction}.member`, { noun });
    },
    cell: (x, y) => formatCoordinate(x, y, height, { alphaX: true, invertY: true }),
  };
  console.log(`Carte ${id}${fog ? ", brouillard" : ""}.`);
  for (const faction of state.factions) {
    console.log("");
    for (const line of aiJournal(state, CONTENT, faction.id, names)) console.log(line);
  }
  console.log("");
}
