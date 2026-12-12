// L'IMPORT D'UNE CARTE DE L'ANCIEN PORTAGE au terminal, avec Node : lit un
// fichier .awcm (le YAML qu'écrivait l'éditeur de cartes de l'ancienne
// version, en Python) et écrit la carte à notre format (doc/maps.md/"Le
// format des cartes"). Jamais chargé par le jeu (doc/tools.md).
//
//   node tools/import-awcm.js <fichier.awcm> <id>   -> écrit
//                                                      data/maps/classic/<id>.json
//   --print                                        -> l'affiche au lieu de
//                                                      l'écrire
//
// Il n'ajoute ni l'identifiant à data/maps/classic/index.json, ni le nom de
// la carte aux textes (data/i18n/<langue>/maps.json) : il le rappelle.
//
// Ce qu'il lit, et seulement cela (le reste est ignoré : les commandants,
// la météo, les fonds, qui ne sont pas à notre échelle) :
//   startingTiles   : { (x, y): [terrain, faction?] }, x de 1 à `width`
//                     (la colonne), y de 1 à `height` (la ligne) ; une case
//                     absente est une plaine, comme dans l'ancien moteur ;
//                     une zone porte sa faction, 0 pour neutre ;
//   startingUnits   : { (x, y): [unité, faction] } ;
//   factionNumber   : le nombre de factions ;
//   factionAlliances: { alliance: { faction: null } } : une alliance d'au
//                     moins deux factions devient une équipe (gold, silver...,
//                     dans l'ordre) ; une faction seule n'a pas d'équipe ;
//   isFogOfWarEnabled : le brouillard proposé.
// Un terrain, une zone ou une unité sans correspondance chez nous arrête
// l'import avec un message qui le nomme, plutôt que d'être deviné. La carte
// écrite est validée comme au chargement du jeu (core/setup.js/gameFromMap).

import { readFileSync, writeFileSync } from "node:fs";
import { installFileFetch } from "./node-fetch.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { gameFromMap } = await import("../core/setup.js");

// Les correspondances, de l'ancien identifiant (sans son suffixe _tile ou
// _unit) au nôtre ; un identifiant absent garde son nom, s'il existe chez
// nous. La base militaire est notre base ; les hauts-fonds, notre plage.
const RENAMED_TILES = { military_base: "base", shoals: "beach" };
const RENAMED_UNITS = {};
// Le terrain sous une zone : la zone a ses propres coûts de déplacement, la
// grille veut tout de même un terrain sur chaque case (comme nos cartes).
const UNDER_ZONE = "plain";

function fail(message) {
  console.log(message);
  process.exit(1);
}

// --- La lecture du YAML de l'ancienne version --------------------------------

// Un bloc `{ (x, y): [valeurs] }` du fichier, écrit par PyYAML :
//   ? !!python/tuple
//   - 8
//   - 1
//   : - headquarters_tile
//     - 1
// -> [{ x, y, values }], ou [] pour `{}`.
function readCoordinateBlock(lines, key) {
  const start = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (start === -1) fail(`Bloc ${key} absent du fichier.`);
  if (lines[start].trim() === `${key}: {}`) return [];
  const entries = [];
  let i = start + 1;
  while (i < lines.length && lines[i].startsWith("  ")) {
    if (lines[i].trim() !== "? !!python/tuple") fail(`${key}, ligne ${i + 1} : « ${lines[i].trim()} » inattendu.`);
    const x = Number(lines[i + 1].trim().slice(2));
    const y = Number(lines[i + 2].trim().slice(2));
    if (!lines[i + 3].trim().startsWith(": - ")) fail(`${key}, ligne ${i + 4} : valeur attendue.`);
    const values = [lines[i + 3].trim().slice(4)];
    i += 4;
    while (i < lines.length && lines[i].startsWith("    - ")) {
      values.push(lines[i].trim().slice(2));
      i += 1;
    }
    entries.push({ x, y, values });
  }
  return entries;
}

// La valeur d'une clé simple (`width: 15`).
function readScalar(lines, key) {
  const line = lines.find((candidate) => candidate.startsWith(`${key}:`));
  if (line === undefined) fail(`Clé ${key} absente du fichier.`);
  return line.slice(key.length + 1).trim();
}

// Les alliances : [[factions]], chacune la liste de ses numéros.
function readAlliances(lines) {
  const start = lines.findIndex((line) => line.startsWith("factionAlliances:"));
  if (start === -1) return [];
  const alliances = [];
  for (let i = start + 1; i < lines.length && lines[i].startsWith("  "); i += 1) {
    if (/^  \S/.test(lines[i])) alliances.push([]);
    else if (/^    \d+: null$/.test(lines[i])) alliances.at(-1).push(Number(lines[i].trim().split(":")[0]));
  }
  return alliances;
}

// --- La conversion -------------------------------------------------------------

function convert(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const width = Number(readScalar(lines, "width"));
  const height = Number(readScalar(lines, "height"));
  const count = Number(readScalar(lines, "factionNumber"));
  const terrain = Array.from({ length: height }, () => Array(width).fill("plain"));
  const zones = [];
  const inside = ({ x, y }) => x >= 1 && y >= 1 && x <= width && y <= height;

  for (const { x, y, values } of readCoordinateBlock(lines, "startingTiles")) {
    if (!inside({ x, y })) fail(`Case (${x}, ${y}) hors de la carte de ${width} sur ${height}.`);
    const old = values[0].replace(/_tile$/, "");
    const id = RENAMED_TILES[old] ?? old;
    if (id in CONTENT.zones) {
      const faction = Number(values[1] ?? 0);
      if (!(faction >= 0 && faction <= count)) fail(`Zone ${old} en (${x}, ${y}) : faction ${values[1]} inconnue.`);
      terrain[y - 1][x - 1] = UNDER_ZONE;
      zones.push(faction === 0 ? { type: id, x: x - 1, y: y - 1 } : { type: id, x: x - 1, y: y - 1, faction });
    } else if (id in CONTENT.terrains) terrain[y - 1][x - 1] = id;
    else fail(`Terrain ou zone inconnu chez nous : ${old} (en ${x}, ${y}). Ajouter sa correspondance à RENAMED_TILES.`);
  }

  const units = [];
  for (const { x, y, values } of readCoordinateBlock(lines, "startingUnits")) {
    if (!inside({ x, y })) fail(`Unité en (${x}, ${y}) hors de la carte.`);
    const old = values[0].replace(/_unit$/, "");
    const type = RENAMED_UNITS[old] ?? old;
    if (!(type in CONTENT.units)) fail(`Unité inconnue chez nous : ${old} (en ${x}, ${y}). Ajouter sa correspondance à RENAMED_UNITS.`);
    units.push({ type, faction: Number(values[1]), x: x - 1, y: y - 1 });
  }

  // Les équipes : les alliances d'au moins deux factions, dans l'ordre.
  const teams = Object.keys(CONTENT.teams);
  const factions = Array.from({ length: count }, () => ({}));
  const allied = readAlliances(lines).filter((members) => members.length >= 2);
  if (allied.length > teams.length) fail(`${allied.length} alliances, pour ${teams.length} équipes possibles.`);
  allied.forEach((members, i) => {
    for (const member of members) factions[member - 1].team = teams[i];
  });

  // Les zones et les unités dans l'ordre de lecture, comme nos cartes.
  const reading = (a, b) => a.y - b.y || a.x - b.x;
  const map = { terrain, factions, units: units.sort(reading), zones: zones.sort(reading) };
  if (readScalar(lines, "isFogOfWarEnabled") === "true") map.fog = true;
  return map;
}

// Le JSON de nos cartes : une ligne par ligne de grille, par unité, par zone.
function format(map) {
  const row = (values) => `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
  const object = (entry) => `{ ${Object.entries(entry).map(([key, value]) => `"${key}": ${JSON.stringify(value)}`).join(", ")} }`;
  const list = (entries) => (entries.length === 0 ? "[]" : `[\n${entries.map((entry) => `    ${object(entry)}`).join(",\n")}\n  ]`);
  const parts = [
    `  "terrain": [\n${map.terrain.map((line) => `    ${row(line)}`).join(",\n")}\n  ]`,
    ...(map.fog ? [`  "fog": true`] : []),
    `  "factions": [${map.factions.map((faction) => (Object.keys(faction).length === 0 ? "{}" : object(faction))).join(", ")}]`,
    `  "units": ${list(map.units)}`,
    `  "zones": ${list(map.zones)}`,
  ];
  return `{\n${parts.join(",\n")}\n}\n`;
}

// --- La commande ---------------------------------------------------------------

const args = process.argv.slice(2);
const print = args.includes("--print");
const [source, id] = args.filter((arg) => !arg.startsWith("--"));
if (source === undefined || id === undefined) fail("Usage : node tools/import-awcm.js <fichier.awcm> <id> [--print]");
if (!/^[a-z][a-z0-9_]*$/.test(id)) fail(`Identifiant ${id} : en minuscules, chiffres et soulignés, comme le nom de son fichier.`);

const map = convert(readFileSync(source, "utf8"));
try {
  gameFromMap(map, CONTENT);
} catch (error) {
  fail(`La carte convertie est refusée : ${error.message}`);
}
const text = format(map);
if (print) {
  process.stdout.write(text);
} else {
  const target = new URL(`../data/maps/classic/${id}.json`, import.meta.url);
  writeFileSync(target, text);
  console.log(`Écrite : data/maps/classic/${id}.json (${map.terrain[0].length} sur ${map.terrain.length}, ${map.factions.length} factions, ${map.zones.length} zones, ${map.units.length} unités).`);
  console.log(`Reste à ajouter « ${id} » à data/maps/classic/index.json et son nom (map.classic.${id}.name) aux textes, puis node tools/verify.js.`);
}
