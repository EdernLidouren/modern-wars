// LE JOURNAL DE L'IA au terminal, avec Node : ce que chaque faction voit,
// craint et vise au début de la partie (ai/journal.js, doc/ai.md/"Le
// journal"), pour régler l'IA sans le navigateur et la lire au lecteur
// d'écran. Jamais chargé par le jeu.
//
//   node tools/ai-journal.js                -> la plaine rase
//   node tools/ai-journal.js passes test    -> ces cartes
//   node tools/ai-journal.js --fog passes   -> avec le brouillard
//   node tools/ai-journal.js --turns 10     -> une partie de 10 tours, toutes
//                                              les factions jouées par l'IA :
//                                              le journal et les gestes de
//                                              chaque tour, puis le bilan
//   --brief                                 -> avec --turns, les gestes
//                                              seulement
//   --set chemin=valeur                     -> un réglage de l'IA
//                                              (ai/tuning.js), posé le
//                                              temps du journal ;
//                                              répétable
//
// Les noms sont ceux du jeu, en français ; les coordonnées, celles du jeu
// par défaut (colonnes en lettres, lignes comptées depuis le haut).

import { installFileFetch } from "./node-fetch.js";
import { formatCoordinate } from "../lib/coordinate-label.js";
import { parseOverride, withTuning, describeOverrides } from "./tuning-overrides.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap, defaultSetup } = await import("../core/setup.js");
const { aiJournal, playComputerTurns, reportLines } = await import("../ai/index.js");
const { t, nameRef, setLocale } = await import("../data/i18n/index.js");
const { TUNING } = await import("../ai/tuning.js");

setLocale("fr");
const args = process.argv.slice(2);
const fog = args.includes("--fog");
const brief = args.includes("--brief");
const turnsAt = args.indexOf("--turns");
const turns = turnsAt === -1 ? 0 : Number(args[turnsAt + 1]);
if (turnsAt !== -1 && !(Number.isInteger(turns) && turns > 0)) {
  console.log("--turns attend un nombre de tours, entier, au moins 1.");
  process.exit(1);
}
// Les réglages (--set), et les arguments qu'ils prennent.
const overrides = [];
const taken = new Set([turnsAt + 1]);
args.forEach((arg, i) => {
  if (arg !== "--set") return;
  taken.add(i + 1);
  overrides.push(
    parseOverride(TUNING, args[i + 1] ?? "", (message) => {
      console.log(message);
      process.exit(1);
    })
  );
});
const wanted = args.filter((arg, i) => !arg.startsWith("--") && !taken.has(i));
const unknown = wanted.filter((id) => !(id in MAPS));
if (unknown.length > 0) {
  console.log(`Carte inconnue : ${unknown.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);
  process.exitCode = 1;
}

if (overrides.length > 0) console.log(`Réglages : ${describeOverrides(overrides)}.`);
withTuning(TUNING, overrides, () => {
  for (const id of wanted.length > 0 ? wanted.filter((id) => id in MAPS) : ["flatland"]) {
    const map = MAPS[id];
    const setup = defaultSetup(map, CONTENT);
    // Une partie jouée : toutes les factions à l'ordinateur. Toutes
    // équilibrées, sans tirage : le même journal d'une fois sur l'autre.
    const factions = (turns > 0 ? setup.factions.map((faction) => ({ ...faction, controller: "computer" })) : setup.factions).map((faction) => ({ ...faction, temper: "balanced" }));
    let state = gameFromMap(map, CONTENT, { ...setup, factions, fog });
    const height = state.terrain.length;
    const names = {
      faction: (faction) => t(`faction.${faction}.name`),
      unit: (unit) => t("game.unit_number", { unit: t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), number: unit.number }),
      type: (type) => t(`unit.${type}.name`),
      zone: (zone) => {
        const noun = nameRef(`zone.${zone.type}.name`);
        return zone.faction === null ? t("zone.neutral", { noun }) : t(`faction.${zone.faction}.member`, { noun });
      },
      cell: (x, y) => formatCoordinate(x, y, height, { alphaX: true, invertY: true }),
    };
    console.log(`Carte ${id}${fog ? ", brouillard" : ""}.`);
    if (turns === 0) {
      for (const faction of state.factions) {
        console.log("");
        for (const line of aiJournal(state, CONTENT, faction.id, names)) console.log(line);
      }
      console.log("");
      continue;
    }
    // Un tour de jeu de chaque faction à la fois : playComputerTurns s'arrête
    // après un tour par faction, faute de joueur au clavier.
    let winner = null;
    while (winner === null && state.turn <= turns) {
      const round = playComputerTurns(state, CONTENT);
      for (const report of round.reports) {
        console.log("");
        const lines = reportLines(CONTENT, report, names);
        const shown = brief ? [lines[0], ...lines.slice(lines.findIndex((line) => line.startsWith("Gestes")))] : lines;
        for (const line of shown) console.log(line);
      }
      for (const faction of round.defeated) console.log(`${names.faction(faction)} est éliminée.`);
      state = round.state;
      winner = round.winner;
      if (round.played === 0) break;
    }
    console.log("");
    const victors = state.factions.filter((faction) => faction.team === winner && !faction.defeated).map((faction) => names.faction(faction.id));
    console.log(winner === null ? `Fin au tour ${state.turn}, sans vainqueur.` : `Victoire de ${victors.join(" et ")}, au tour ${state.turn}.`);
    const zonesOf = (faction) => state.zones.filter((zone) => zone.faction === faction).length;
    for (const faction of state.factions) {
      const units = state.units.filter((unit) => unit.faction === faction.id).length;
      console.log(`${names.faction(faction.id)} : ${units} ${units > 1 ? "unités" : "unité"}, ${zonesOf(faction.id)} ${zonesOf(faction.id) > 1 ? "zones" : "zone"}, fonds ${faction.funds}.`);
    }
    console.log("");
  }
});
