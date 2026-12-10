// L'ANALYSE D'UNE CARTE au terminal, avec Node : ce que le core reconnaît de
// sa géographie (doc/map-analysis.md), en texte, pour la vérifier sans le
// navigateur et la lire au lecteur d'écran. Jamais chargé par le jeu.
//
//   node tools/analyze-map.js          -> toutes les cartes de data/maps/
//   node tools/analyze-map.js test     -> seulement ces cartes
//
// Pour chaque carte : ses régions d'accès (core/regions.js), les locomotions
// dont la région est la même regroupées, avec leur taille, leur étendue et
// leurs zones ; puis ses régions de terrain, par terrain, de la plus grande
// à la plus petite ; puis ses passages (core/passages.js), les locomotions
// au même passage regroupées ; puis ses groupes d'unités au départ, vus par
// la première faction de la carte (core/groups.js). Les coordonnées sont celles du jeu par défaut (colonnes en
// lettres, lignes comptées depuis le haut).

import { installFileFetch } from "./node-fetch.js";
import { formatCoordinate } from "../lib/coordinate-label.js";

installFileFetch();
const { CONTENT } = await import("../data/content/index.js");
const { MAPS } = await import("../data/maps/index.js");
const { gameFromMap } = await import("../core/setup.js");
const { accessRegions, terrainRegions } = await import("../core/regions.js");
const { unitGroups } = await import("../core/groups.js");
const { passages } = await import("../core/passages.js");
const { allUnits } = await import("../core/game.js");

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !(id in MAPS));
if (unknown.length > 0) {
  console.log(`Carte inconnue : ${unknown.join(", ")}. Cartes : ${Object.keys(MAPS).join(", ")}.`);
  process.exitCode = 1;
}

for (const id of wanted.length > 0 ? wanted.filter((id) => id in MAPS) : Object.keys(MAPS)) {
  const map = MAPS[id];
  const state = gameFromMap(map, CONTENT);
  const analysis = accessRegions(state, CONTENT);
  const at = (x, y) => formatCoordinate(x, y, analysis.height, { alphaX: true, invertY: true });
  // Les zones et leur propriétaire au départ, lus sur la carte (la région ne
  // connaît que leur type et leur place).
  // Le fichier numérote ses factions : « faction 2 », ou « neutre ».
  const ownerAt = (x, y) => {
    const number = map.zones.find((zone) => zone.x === x && zone.y === y)?.faction;
    return number === undefined ? "neutre" : `faction ${number}`;
  };

  console.log(`Carte ${id} : ${analysis.width} colonnes sur ${analysis.height} lignes.`);
  console.log("Régions d'accès :");
  // Une région par ensemble de cases distinct, avec toutes les locomotions qui
  // la partagent.
  const distinct = [];
  for (const [locomotion, { regions }] of Object.entries(analysis.byLocomotion)) {
    for (const region of regions) {
      const key = region.cells.join(",");
      const same = distinct.find((entry) => entry.key === key);
      if (same) same.locomotions.push(locomotion);
      else distinct.push({ key, locomotions: [locomotion], region });
    }
  }
  for (const { locomotions, region } of distinct) {
    const { minX, minY, maxX, maxY } = region.box;
    const zones = region.zones.map((zone) => `${zone.type} ${ownerAt(zone.x, zone.y)} en ${at(zone.x, zone.y)}`);
    console.log(
      `- ${locomotions.join(", ")} : ${region.cells.length} ${region.cells.length > 1 ? "cases" : "case"}, de ${at(minX, minY)} à ${at(maxX, maxY)}` +
        (zones.length > 0 ? `, ${zones.length} ${zones.length > 1 ? "zones" : "zone"} : ${zones.join(" ; ")}.` : ", aucune zone.")
    );
  }
  console.log("Régions de terrain :");
  const landscape = terrainRegions(state);
  const byTerrain = {};
  for (const region of landscape.regions) (byTerrain[region.terrain] ??= []).push(region);
  for (const [terrain, regions] of Object.entries(byTerrain).sort(([a], [b]) => a.localeCompare(b))) {
    const sizes = [...regions]
      .sort((a, b) => b.cells.length - a.cells.length || a.id - b.id)
      .map((region) => {
        const { minX, minY, maxX, maxY } = region.box;
        return region.cells.length === 1 ? `1 case en ${at(minX, minY)}` : `${region.cells.length} cases de ${at(minX, minY)} à ${at(maxX, maxY)}`;
      });
    console.log(`- ${terrain}, ${regions.length} ${regions.length > 1 ? "régions" : "région"} : ${sizes.join(" ; ")}.`);
  }
  console.log("Passages :");
  const found = passages(state, CONTENT, analysis);
  const shared = [];
  for (const [locomotion, list] of Object.entries(found.byLocomotion)) {
    for (const passage of list) {
      const key = `${passage.cells.join(",")}|${passage.sides.map((side) => `${side.cells}:${side.zones}`).join(",")}`;
      const same = shared.find((entry) => entry.key === key);
      if (same) same.locomotions.push(locomotion);
      else shared.push({ key, locomotions: [locomotion], passage });
    }
  }
  if (shared.length === 0) console.log("- aucun.");
  for (const { locomotions, passage } of shared) {
    const cells = passage.cells.map((cell) => at(cell % analysis.width, Math.floor(cell / analysis.width))).join(", ");
    const sides = passage.sides.map((side) => `${side.cells} cases et ${side.zones} ${side.zones > 1 ? "zones" : "zone"}`).join(" / ");
    console.log(`- ${locomotions.join(", ")} : ${passage.width} ${passage.width > 1 ? "cases" : "case"} de large, en ${cells} ; sépare ${sides}.`);
  }
  const viewer = state.factions[0].id;
  console.log(`Groupes d'unités au départ, vus par ${viewer} :`);
  for (const group of unitGroups(state, CONTENT, viewer)) {
    const types = group.units.map((id) => allUnits(state).find((unit) => unit.id === id).type);
    console.log(`- ${group.faction}, ${group.units.length} ${group.units.length > 1 ? "unités" : "unité"} autour de ${at(group.center.x, group.center.y)} : ${types.join(", ")}.`);
  }
  console.log("");
}
