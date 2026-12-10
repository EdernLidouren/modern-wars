// LA CONFIGURATION D'UNE PARTIE — d'une CARTE, telle qu'écrite dans son
// fichier (doc/maps.md/"Le format des cartes"), et des choix faits avant de
// jouer (doc/maps.md/"La configuration"), à une partie neuve.
//
// Le fichier d'une carte ne nomme pas ses factions par leur couleur : ses
// unités et ses zones les désignent par leur NUMÉRO, 1 pour la première, dans
// l'ordre de jeu. La couleur, le pilote, l'équipe, le brouillard et le
// revenu de base sont des choix de la partie, dont la carte ne propose que
// les valeurs par défaut :
//   - la couleur : celle que la carte impose (une carte de scénario le fera),
//     sinon la suivante de la palette (rouge, bleu, jaune, vert... : l'ordre
//     de data/content/factions.json), sans reprendre une couleur imposée ;
//   - l'équipe : celle que la carte propose, un nom de la palette des
//     équipes, sinon aucune (la faction fait équipe seule) ;
//   - le brouillard : celui de la carte, désactivé si elle n'en dit rien ;
//   - le revenu de base : celui des règles (config/rules.js), dans
//     l'intervalle `baseIncomeRange` ;
//   - le pilote : un joueur au clavier.
// L'état de partie, lui, nomme toujours les factions par leur couleur
// (core/game.js) : gameFromMap traduit la carte en carte « résolue », puis
// appelle createGame.

import { createGame, isPlainObject } from "./game.js";
import { rejectUnknownFields } from "../lib/validate.js";
import { RULES } from "../config/rules.js";
import { TEMPERS } from "../config/tempers.js";
import { createSeed, drawIntInRange } from "../lib/rng.js";

// Le plus de factions qu'une carte peut compter. Assez pour toute partie, et
// la palette en a davantage : chacune garde toujours une couleur à elle.
export const MAX_FACTIONS = 8;

// Qui peut piloter une faction (core/game.js/CONTROLLERS) : un joueur au
// clavier, ou l'ordinateur.
export const SETUP_CONTROLLERS = ["human", "computer"];

// Les tempéraments qu'une configuration peut demander : aléatoire (un
// profil tiré au lancement, que le joueur ne connaîtra pas), puis chaque
// profil de config/tempers.js.
export const SETUP_TEMPERS = ["random", ...TEMPERS.profiles];

// Les champs d'une faction dans le fichier d'une carte, tous facultatifs.
const MAP_FACTION_FIELDS = ["team", "color"];

// La configuration par défaut d'une carte : -> { factions: [{ color,
// controller, team, temper }], fog, baseIncome, seed }, une faction par
// faction de la carte, dans l'ordre ; `team` : un nom de la palette des
// équipes, ou null (seule) ; `temper` : un de SETUP_TEMPERS, aléatoire par
// défaut ; `seed` : la graine des tirages du lancement (le tempérament
// aléatoire), que la vue change à chaque partie : 0 par défaut, pour qu'une
// partie lancée sans elle reste la même.
// `temper` et `seed` sont facultatifs dans une configuration : sans eux,
// le tempérament de repli (config/tempers.js) et la graine 0.
export function defaultSetup(map, content) {
  const fail = (message) => {
    throw new Error(`Carte : ${message}`);
  };
  checkMapFactions(map, content, fail);
  const imposed = new Set(map.factions.map((faction) => faction.color).filter(Boolean));
  const free = Object.keys(content.factions).filter((color) => !imposed.has(color));
  let next = 0;
  return {
    factions: map.factions.map((faction) => ({
      color: faction.color ?? free[next++],
      controller: "human",
      team: faction.team ?? null,
      temper: "random",
    })),
    fog: map.fog ?? false,
    baseIncome: RULES.baseIncome,
    seed: 0,
  };
}

// Ce qui empêche de commencer la partie avec `setup`, ou null :
//   no_human : aucune faction n'est pilotée au clavier ;
//   one_team : toutes les factions sont dans la même équipe.
// Une configuration mal FORMÉE (une couleur en double, une valeur inconnue)
// n'est pas un refus : c'est une faute de programme, que gameFromMap lève.
export function setupProblem(setup) {
  if (!setup.factions.some((faction) => faction.controller === "human")) return "no_human";
  const sides = new Set(setup.factions.map((faction, i) => faction.team ?? `alone:${i}`));
  if (sides.size < 2) return "one_team";
  return null;
}

// La partie neuve de la carte `map` (son fichier) selon `setup`
// (defaultSetup par défaut). Lève une Error « Carte : … » sur une carte ou
// une configuration fausse, comme createGame.
export function gameFromMap(map, content, setup = defaultSetup(map, content)) {
  const fail = (message) => {
    throw new Error(`Carte : ${message}`);
  };
  checkMapFactions(map, content, fail);
  checkSetup(map, setup, content, fail);
  const colorOf = (number, where) => {
    if (!Number.isInteger(number) || number < 1 || number > map.factions.length) fail(`${where} : faction « ${number} » inconnue (de 1 à ${map.factions.length}).`);
    return setup.factions[number - 1].color;
  };
  const resolved = {
    terrain: map.terrain,
    fog: setup.fog,
    baseIncome: setup.baseIncome,
    factions: setup.factions.map((faction) => (faction.team === null ? { id: faction.color } : { id: faction.color, team: faction.team })),
    units: (Array.isArray(map.units) ? map.units : []).map((unit, i) => (isPlainObject(unit) ? { ...unit, faction: colorOf(unit.faction, `units[${i}]`) } : unit)),
  };
  if (map.zones !== undefined) {
    resolved.zones = Array.isArray(map.zones)
      ? map.zones.map((zone, i) => (isPlainObject(zone) && zone.faction !== undefined ? { ...zone, faction: colorOf(zone.faction, `zones[${i}]`) } : zone))
      : map.zones;
  }
  const state = createGame(resolved, content);
  const tempers = drawTempers(setup);
  return { ...state, factions: state.factions.map((faction, i) => ({ ...faction, controller: setup.factions[i].controller, temper: tempers[i] })) };
}

// Le tempérament de chaque faction de `setup` : celui demandé, ou, pour un
// aléatoire, un profil tiré par la graine de la configuration, les
// factions dans l'ordre (un tirage par faction aléatoire). Même graine,
// mêmes tempéraments.
export function drawTempers(setup) {
  let rngState = createSeed(setup.seed ?? 0);
  return setup.factions.map((faction) => {
    const temper = faction.temper ?? TEMPERS.fallback;
    if (temper !== "random") return temper;
    const draw = drawIntInRange({ min: 0, max: TEMPERS.profiles.length - 1 }, rngState);
    rngState = draw.rngState;
    return TEMPERS.profiles[draw.value];
  });
}

// Les factions du fichier d'une carte : une liste de 2 à MAX_FACTIONS
// objets, chacun avec au plus une équipe de la palette et une couleur imposée
// de la palette, jamais deux fois la même.
function checkMapFactions(map, content, fail) {
  if (!isPlainObject(map)) fail("la carte est absente ou n'est pas un objet.");
  if (!Array.isArray(map.factions)) fail("factions absent ou n'est pas une liste.");
  if (map.factions.length < 2 || map.factions.length > MAX_FACTIONS) fail(`factions : de 2 à ${MAX_FACTIONS} factions, et non ${map.factions.length}.`);
  const colors = new Set();
  map.factions.forEach((faction, i) => {
    if (!isPlainObject(faction)) fail(`factions[${i}] n'est pas un objet.`);
    rejectUnknownFields(faction, MAP_FACTION_FIELDS, `factions[${i}]`, fail);
    if (faction.team !== undefined && !(faction.team in content.teams)) fail(`factions[${i}] : équipe « ${faction.team} » inconnue (${Object.keys(content.teams).join(", ")}).`);
    if (faction.color === undefined) return;
    if (!(faction.color in content.factions)) fail(`factions[${i}] : couleur « ${faction.color} » inconnue.`);
    if (colors.has(faction.color)) fail(`factions[${i}] : couleur « ${faction.color} » déjà prise.`);
    colors.add(faction.color);
  });
}

// Une configuration bien formée pour la carte : une entrée par faction, des
// couleurs de la palette sans doublon (une couleur imposée gardée), des
// pilotes connus, des équipes de la palette ou null, un brouillard oui ou non,
// un revenu de base entier dans l'intervalle des règles.
function checkSetup(map, setup, content, fail) {
  if (!isPlainObject(setup) || !Array.isArray(setup.factions)) fail("configuration absente.");
  if (setup.factions.length !== map.factions.length) fail(`configuration : ${setup.factions.length} factions pour ${map.factions.length}.`);
  if (typeof setup.fog !== "boolean") fail("configuration : brouillard ni oui ni non.");
  const { min, max } = RULES.baseIncomeRange;
  if (!Number.isInteger(setup.baseIncome) || setup.baseIncome < min || setup.baseIncome > max) fail(`configuration : revenu de base ${setup.baseIncome} hors de ${min} à ${max}.`);
  if (setup.seed !== undefined && !Number.isInteger(setup.seed)) fail(`configuration : graine ${setup.seed} qui n'est pas un entier.`);
  const colors = new Set();
  setup.factions.forEach((faction, i) => {
    const where = `configuration, faction ${i + 1}`;
    if (!(faction.color in content.factions)) fail(`${where} : couleur « ${faction.color} » inconnue.`);
    if (colors.has(faction.color)) fail(`${where} : couleur « ${faction.color} » déjà prise.`);
    colors.add(faction.color);
    if (map.factions[i].color !== undefined && map.factions[i].color !== faction.color) fail(`${where} : la carte impose la couleur « ${map.factions[i].color} ».`);
    if (!SETUP_CONTROLLERS.includes(faction.controller)) fail(`${where} : pilote « ${faction.controller} » inconnu.`);
    if (faction.team !== null && !(faction.team in content.teams)) fail(`${where} : équipe « ${faction.team} » inconnue.`);
    if (faction.temper !== undefined && !SETUP_TEMPERS.includes(faction.temper)) fail(`${where} : tempérament « ${faction.temper} » inconnu (${SETUP_TEMPERS.join(", ")}).`);
  });
}
