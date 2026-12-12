// L'ÉTAT DE PARTIE — sa forme, sa création depuis une carte, et la validation
// d'un état relu (sauvegarde, fichier importé). Headless : aucun accès au DOM,
// à l'audio ni au réseau. Le contenu du jeu (core/content.js) est REÇU en
// paramètre, jamais importé.
//
// ÉTAT (doc/maps.md/"L'état de partie") — un objet plat et sérialisable, qui
// EST la sauvegarde :
//   terrain        : lignes de la grille, du nord au sud ; chaque ligne, d'ouest
//                    en est, un identifiant de terrain par case. La taille du
//                    plateau s'en déduit (terrain.length lignes de
//                    terrain[0].length cases) : elle n'est écrite nulle part
//                    ailleurs, donc jamais en désaccord avec la grille.
//   factions       : [{ id, team, controller, temper, defeated, funds }], dans l'ORDRE DE
//                    JEU (doc/rules.md/"Déroulement d'un tour"). `id` : une
//                    couleur de la palette du contenu (« red »), qui la nomme
//                    dans les annonces (« infanterie rouge »). Même `team` =
//                    alliées. `controller` : qui la pilote (CONTROLLERS
//                    ci-dessous). `temper` : son tempérament, un profil de
//                    config/tempers.js, celui que l'ordinateur joue s'il la
//                    pilote (doc/ai.md/"Le tempérament") ; tiré au lancement
//                    si la configuration le voulait aléatoire, jamais dit au
//                    joueur. `defeated` : la faction a perdu
//                    (doc/rules.md/"Victoire et défaite") ; elle ne joue
//                    plus, et le reste pour toute la partie. `funds` : ses
//                    fonds de guerre, un entier >= 0 (le plafond,
//                    config/rules.js, s'applique quand ils s'ajoutent : une
//                    sauvegarde reste lisible si on le baisse).
//   units          : [{ id, type, faction, number, x, y, status, passed,
//                    captured, integrity, ammo, level, experience, hidden,
//                    spent, halted, cargo }], les unités SUR LA CARTE, triées
//                    par id croissant.
//                    `number` : son numéro dans les annonces (« tank léger
//                    vert 3 »), propre à sa faction et à son type, à partir
//                    de 1, unique entre les unités de même faction et de même
//                    type ; une recrue prend le plus petit libre
//                    (freeUnitNumber). L'id, lui, n'est jamais annoncé. x = colonne
//                    (0 à l'ouest), y = ligne (0 au nord). `status` : où en
//                    est l'unité dans le tour de sa faction (UNIT_STATUSES
//                    ci-dessous). `passed` : le joueur a passé son tour (voir
//                    UNIT_STATUSES). `captured` : l'unité a capturé pendant ce
//                    tour (voir UNIT_STATUSES). `integrity` : de 1 à MAX_INTEGRITY ; à 0,
//                    l'unité est retirée de la partie. `ammo` : ses munitions,
//                    de 0 à la réserve de son type (core/content.js).
//                    `level` : son niveau, de 0 au dernier de
//                    config/rules.js (`levels`) ; `experience` : ses
//                    neutralisations depuis, de 0 à `level` (la suivante
//                    la fait monter), toujours 0 au niveau maximum
//                    (doc/rules.md/"Niveaux et expérience"). `hidden`,
//                    `spent`, `halted` : voir UNIT_STATUSES. `cargo` : les
//                    unités qu'elle transporte (doc/rules.md/"Transport
//                    d'unités"), triées par id croissant, au plus la
//                    capacité de son type ([] pour une unité qui ne
//                    transporte rien). Une unité à bord n'a que ce qui dure
//                    d'un tour à l'autre : { id, type, faction, number,
//                    integrity, ammo, materials, level, experience }
//                    (CARGO_FIELDS) —
//                    ni case, ni statut de tour, ni chargement à elle :
//                    elle n'existe qu'à un seul endroit de l'état, et rien
//                    ne s'imbrique. Elle est de la faction de son
//                    transport, d'une locomotion qu'il accepte. Ses ids et
//                    numéros comptent avec ceux des unités de la carte.
//   baseIncome     : le revenu de base de chaque faction à chaque début de
//                    tour, entier >= 0 (doc/rules.md/"Déroulement d'un
//                    tour"), choisi à la configuration de la partie ;
//   fog            : le brouillard de guerre est actif (doc/rules.md/
//                    "Visibilité") : vrai ou faux, recopié de la carte. Ce
//                    que chaque faction voit et sait s'en déduit
//                    (core/visibility.js).
//   flares         : [{ faction, x, y, radius }], les fusées éclairantes
//                    encore allumées (doc/rules.md/"Fusées éclairantes"),
//                    dans l'ordre où elles ont été tirées : la faction qui
//                    l'a tirée, encore en jeu, la case visée, sur le
//                    plateau, et le rayon éclairé, recopié du contenu au
//                    tir (un entier >= 0). Une fusée s'éteint au début du
//                    tour suivant de sa faction (core/turn.js).
//   zones          : [{ x, y, type, faction, integrity, capture, known }], triées dans
//                    l'ordre de lecture (ligne par ligne du nord au sud,
//                    d'ouest en est), une au plus par case. `type` : une
//                    entrée de la table `zones` du contenu. `faction` : la
//                    faction qui la contrôle, ou null pour une zone neutre.
//                    `integrity` : de 0 à MAX_INTEGRITY (une zone rasée
//                    reste sur la carte, à 0). `capture` : la jauge de
//                    capture (doc/rules.md/"Capture"), 0 sans capture en
//                    cours, au plus le plus haut seuil moins 1 (199). Elle
//                    peut avoir atteint le seuil sans que la zone soit
//                    prise : une attaque a fait baisser son intégrité, donc
//                    le seuil, et l'unité qui capture conclura à sa
//                    prochaine capture. Un quartier général (core/content.js) appartient
//                    toujours à une faction : neutre, il serait devenu son
//                    type de repli. `known` : ce que chaque faction sait de
//                    son propriétaire, { <id de faction>: faction ou null },
//                    une entrée par faction de la partie : le dernier
//                    qu'elle a vu, toujours le vrai là où elle devrait le
//                    savoir (core/visibility.js/refreshKnowledge). Une
//                    faction citée peut avoir perdu depuis.
//   passedZones    : [{ x, y }], les zones de recrutement de la faction qui
//                    joue qui ont passé leur tour (core/turn.js/passZone),
//                    dans l'ordre de lecture : chacune une zone qui recrute,
//                    à elle. Vide à chaque début de tour : seule la faction
//                    qui joue peut en avoir.
//   journals       : ce que chaque faction a vu de la partie, { <id de
//                    faction>: [évènements] }, une entrée par faction, vide
//                    pour une faction vaincue (core/history.js, qui en
//                    décrit la forme).
//   notes          : le CARNET de chaque faction, { <id de faction>: objet
//                    JSON }, une entrée au plus par faction de la partie,
//                    aucune à la création : ce qu'elle a choisi de noter
//                    pour plus tard (core/turn.js/writeNotes). Le core n'en
//                    lit jamais l'intérieur, il vérifie seulement que c'est
//                    un objet JSON (isJsonValue) : l'IA y garde sa mémoire,
//                    dans un format qui n'appartient qu'à elle (doc/ai.md/
//                    "La mémoire") ;
//   nextUnitId     : le prochain id d'unité, jamais réutilisé, même après la
//                    disparition d'une unité : un id désigne toujours la même.
//   turn           : le tour global, à partir de 1.
//   currentFaction : l'id de la faction qui joue.
//
// Une seule écriture possible pour un même état (unités triées, pas de champ
// facultatif) : deux états égaux se comparent tels quels.
//
// Seuls existent les champs dont une règle a déjà besoin ; chaque étape
// ajoute les siens (intégrité avec le combat, fonds avec le recrutement...),
// avec leur validation et, une fois le jeu publié, une migration
// (doc/save.md/"Changer la forme de l'état").

import { rejectUnknownFields } from "../lib/validate.js";
import { RULES } from "../config/rules.js";
import { TEMPERS } from "../config/tempers.js";
import { findJournalsProblem } from "./history.js";
import { refreshKnowledge, findKnowledgeProblem } from "./visibility.js";

// Identifiant d'équipe : même écriture que les identifiants du contenu
// (core/content.js), pour la même raison (valeur sauvegardée). Une équipe
// n'est jamais annoncée : elle ne dit que qui est allié de qui.
const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

// Une chaîne d'abord : RegExp.test convertirait `undefined` en « undefined »,
// qui passerait le motif.
function isId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

// Une clé d'une table du contenu. Une chaîne d'abord : Object.hasOwn
// convertirait une liste ["plain"] en « plain », qui passerait.
export function isContentId(table, value) {
  return typeof value === "string" && Object.hasOwn(table, value);
}

const STATE_FIELDS = ["terrain", "fog", "baseIncome", "flares", "factions", "units", "zones", "passedZones", "journals", "notes", "nextUnitId", "turn", "currentFaction"];
const FLARE_FIELDS = ["faction", "x", "y", "radius"];
const ZONE_FIELDS = ["x", "y", "type", "faction", "integrity", "capture", "known"];
// Une zone de carte : neutre si `faction` est absent.
const MAP_ZONE_FIELDS = ["type", "x", "y", "faction"];
const FACTION_FIELDS = ["id", "team", "controller", "temper", "defeated", "funds"];
// Une carte ne dit pas qui pilote ses factions : c'est un choix de la partie.
const MAP_FACTION_FIELDS = ["id", "team"];

// Qui pilote une faction : un joueur au clavier (« human ») ou l'ordinateur
// (« computer »), choisi à la configuration de la partie (core/setup.js).
// En attendant l'IA (doc/rules.md/"Extensions prévues"), une faction de
// l'ordinateur passe son tour (view/game-screen.js). Ajouter une valeur ne
// change pas la forme de l'état : les sauvegardes déjà écrites restent
// valides.
const CONTROLLERS = ["human", "computer"];
const UNIT_FIELDS = ["id", "type", "faction", "number", "x", "y", "status", "passed", "captured", "integrity", "ammo", "materials", "level", "experience", "hidden", "spent", "halted", "cargo"];
// Une unité à bord d'un transport : ce qui dure d'un tour à l'autre, rien de
// ce qui tient à une case ou au tour en cours (voir l'en-tête).
const CARGO_FIELDS = ["id", "type", "faction", "number", "integrity", "ammo", "materials", "level", "experience"];

// Ce qui dure d'une unité d'un tour à l'autre (CARGO_FIELDS), dans cet
// ordre : ce qu'elle garde en montant à bord d'un transport.
export function lastingPart(unit) {
  return Object.fromEntries(CARGO_FIELDS.map((field) => [field, unit[field]]));
}

// L'intégrité d'une unité indemne (doc/rules.md/"Les unités") : un invariant
// des règles, sur lequel la formule des dégâts est bâtie (un pourcentage).
export const MAX_INTEGRITY = 100;

// Où en est une unité dans le tour de sa faction (doc/rules.md/"Plateau,
// actions et déplacements") — UN champ plutôt que deux booléens « a bougé »
// et « a agi », pour qu'aucune combinaison absurde ne soit écrivable :
//   ready : peut se déplacer puis agir ;
//   moved : s'est déplacée, peut encore agir, plus se déplacer ;
//   done  : a fini son tour (une action qui y met fin, ou recrutée ce tour).
// Remis à « ready » pour toutes les unités d'une faction au début de son tour.
//
// `passed` dit autre chose : le joueur a mis l'unité de côté (« passer le
// tour », doc/rules.md). Aucun effet sur les règles : elle ne compte plus
// parmi les unités qui peuvent agir, mais garde ce que son statut lui permet,
// et le premier geste qu'elle fait efface la marque. Une unité au tour fini
// n'a plus rien à mettre de côté : `passed` y est toujours faux, sans quoi un
// même état aurait deux écritures.
//
// `captured` : l'unité a utilisé l'action capturer pendant ce tour. La jauge
// d'une zone se vide en fin de tour si l'unité posée dessus n'a PAS capturé
// (doc/rules.md/"Capture") : le statut ne suffit pas à le savoir, une unité
// qui attaque depuis la zone finit aussi son tour. La marque ne vit que le
// temps du tour : capturer finit le tour de l'unité (`status` « done »), et
// la fin du tour de sa faction l'efface. Elle n'est donc vraie que sur une
// unité au tour fini de la faction qui joue.
//
// `spent` : les points de mouvement dépensés pendant le tour de sa faction.
// Une unité interrompue (doc/rules.md/"Événements pendant un déplacement")
// reste « ready » et repart avec ce qui lui reste. `halted` : l'unité est là
// où une interruption l'a laissée, sans s'y être arrêtée : elle ne débusque
// pas les unités furtives à côté d'elle (core/stealth.js) avant de repartir
// et de s'arrêter, ou le début du prochain tour de sa faction. Les deux se
// remettent à zéro au début de son tour.
const UNIT_STATUSES = ["ready", "moved", "done"];

// L'unité s'est-elle déplacée pendant ce tour ? Un déplacement fini
// (« moved »), ou une interruption (des points dépensés). Ce que regarde une
// arme qui ne tire pas après un déplacement.
export function hasMoved(unit) {
  return unit.status === "moved" || unit.spent > 0;
}

// --- Version de l'état sauvegardé ----------------------------------------------

// Version de la FORME de l'état (doc/save.md/"Changer la forme de l'état"),
// écrite avec chaque sauvegarde (view/save-storage.js) :
//   1 : le plateau de démonstration du kit (curseur et cases marquées) ;
//   2 : la partie ;
//   3 : chaque unité porte `passed` ;
//   4 : chaque unité porte `integrity` et `ammo`, chaque faction `defeated` ;
//   5 : les zones ;
//   6 : chaque faction porte `funds` ;
//   7 : chaque unité porte `captured` ;
//   8 : chaque unité porte `number` ;
//   9 : l'historique ;
//  10 : chaque unité porte `level` et `experience` ;
//  11 : le brouillard (`fog`), et ce que chaque faction sait des zones
//       (`known`) ;
//  12 : un journal par faction (`journals`) au lieu d'un historique commun ;
//  13 : chaque unité porte `hidden` (la furtivité) ;
//  14 : chaque unité porte `spent` et `halted` (l'interruption) ;
//  15 : chaque unité porte `cargo` (le transport) ;
//  16 : les entrées « embark » et « unload » des journaux portent `ground` ;
//  17 : les entrées des journaux gardent le sol de chaque case citée
//       (`grounds`, core/history.js/GROUND_FIELDS) au lieu de `ground` ;
//  18 : les fusées éclairantes allumées (`flares`) ;
//  19 : chaque unité porte `materials`, à bord comme sur la carte ;
//  20 : le revenu de base de la partie (`baseIncome`) ;
//  21 : le carnet de chaque faction (`notes`) ;
//  22 : le tempérament de chaque faction (`temper`) ;
//  23 : les zones de recrutement qui ont passé leur tour (`passedZones`).
// Les migrations d'une version à la suivante : core/migrations.js.
export const STATE_VERSION = 23;

// Une partie neuve depuis une CARTE (format : doc/maps.md/"Le format des
// cartes"). Les unités reçoivent les ids 1, 2, 3... dans l'ordre de la carte,
// chaque transport suivi de son chargement ;
// la première faction de la liste joue le tour 1. Toutes les factions sont
// pilotées au clavier : core/setup.js/gameFromMap pose ensuite le pilote que
// la configuration a choisi. La carte reçue ici est « résolue » : ses
// factions sont nommées par leur couleur (le fichier d'une carte les numérote,
// core/setup.js).
// Une carte est une donnée de CONTENU : invalide, elle LÈVE une Error claire,
// préfixée « Carte : » (CLAUDE.md, échouer au chargement), au lieu de rendre
// un refus comme pour une sauvegarde.
// `rules` : les valeurs des règles (config/rules.js), celles du jeu par
// défaut ; les vérifications passent les leurs.
export function createGame(map, content, rules = RULES) {
  const fail = (message) => {
    throw new Error(`Carte : ${message}`);
  };
  if (!isPlainObject(map)) fail("la carte est absente ou n'est pas un objet.");
  rejectUnknownFields(map, ["terrain", "fog", "baseIncome", "factions", "units", "zones"], "racine", fail);
  const baseIncome = map.baseIncome ?? rules.baseIncome;
  if (!Number.isInteger(baseIncome) || baseIncome < 0) fail("baseIncome doit être un entier >= 0.");
  if (!Array.isArray(map.factions)) fail("factions absent ou n'est pas une liste.");
  if (!Array.isArray(map.units)) fail("units absent ou n'est pas une liste.");
  map.factions.forEach((faction, i) => {
    if (!isPlainObject(faction)) fail(`factions[${i}] n'est pas un objet.`);
    rejectUnknownFields(faction, MAP_FACTION_FIELDS, `factions[${i}]`, fail);
  });
  map.units.forEach((unit, i) => {
    if (!isPlainObject(unit)) fail(`units[${i}] n'est pas un objet.`);
    rejectUnknownFields(unit, ["type", "faction", "x", "y", "cargo"], `units[${i}]`, fail);
    // Le chargement est facultatif : un transport part vide.
    if (unit.cargo === undefined) return;
    if (!Array.isArray(unit.cargo)) fail(`units[${i}].cargo n'est pas une liste.`);
    unit.cargo.forEach((carried, j) => {
      if (!isPlainObject(carried)) fail(`units[${i}].cargo[${j}] n'est pas un objet.`);
      rejectUnknownFields(carried, ["type"], `units[${i}].cargo[${j}]`, fail);
    });
  });
  // Les zones sont facultatives : une carte n'en a pas forcément.
  const mapZones = map.zones ?? [];
  if (!Array.isArray(mapZones)) fail("zones n'est pas une liste.");
  mapZones.forEach((zone, i) => {
    if (!isPlainObject(zone)) fail(`zones[${i}] n'est pas un objet.`);
    rejectUnknownFields(zone, MAP_ZONE_FIELDS, `zones[${i}]`, fail);
  });

  // Une copie profonde : l'état ne partage rien avec la carte, qu'on peut
  // relancer autant de fois qu'on veut.
  // Ce que chaque faction sait d'une zone au départ : la carte est connue de
  // tous, propriétaires compris.
  const knownAtStart = (faction) => Object.fromEntries(map.factions.map((other) => [other.id, faction]));
  const state = structuredClone({
    terrain: map.terrain,
    // Sans brouillard si la carte ne le demande pas.
    fog: map.fog ?? false,
    // Le revenu de base des règles, si la configuration n'en dit rien.
    baseIncome,
    // Aucune fusée allumée.
    flares: [],
    // Sans équipe déclarée, une faction fait équipe seule : l'équipe par
    // défaut est son propre id.
    // Sans fonds : la première faction touche son revenu juste après, au
    // début de son premier tour.
    factions: map.factions.map((faction) => ({ id: faction.id, team: faction.team ?? faction.id, controller: "human", temper: TEMPERS.fallback, defeated: false, funds: 0 })),
    units: mapUnitsOf(map.units, content),
    // Intactes, sans capture en cours (doc/rules.md/"Les zones"), dans
    // l'ordre de lecture, quel que soit celui de la carte : une seule
    // écriture.
    zones: mapZones
      .map((zone) => ({
        x: zone.x,
        y: zone.y,
        type: zone.type,
        faction: zone.faction ?? null,
        integrity: MAX_INTEGRITY,
        capture: 0,
        known: knownAtStart(zone.faction ?? null),
      }))
      .sort((a, b) => a.y - b.y || a.x - b.x),
    // Aucune zone n'a encore passé son tour.
    passedZones: [],
    // Le premier tour commence : ses en-têtes, publics, ouvrent le journal
    // de chaque faction.
    journals: Object.fromEntries(
      map.factions.map((faction) => [
        faction.id,
        [
          { kind: "round", turn: 1 },
          { kind: "turn", faction: map.factions[0]?.id },
        ],
      ])
    ),
    // Aucune note : rien n'a encore été vu.
    notes: {},
    nextUnitId: map.units.reduce((count, unit) => count + 1 + (unit.cargo?.length ?? 0), 0) + 1,
    turn: 1,
    currentFaction: map.factions[0]?.id,
  });
  const problem = findStateProblem(state, content);
  if (problem) fail(problem);
  // Le premier tour commence : la première faction touche son revenu, comme
  // au début de chacun de ses tours (core/turn.js). Ce que chacune sait des
  // zones est déjà juste : elle les connaît toutes.
  return collectIncome(refreshKnowledge(state, content), content, state.currentFaction, rules);
}

// Les unités d'une carte (déjà vérifiée en forme), telles que l'état les
// porte : indemnes et pleinement armées (un type inconnu reçoit 0 munition le
// temps que la validation, juste après, le refuse), numérotées et
// identifiées dans l'ordre de la carte, chaque transport suivi de son
// chargement, qui est de sa faction.
function mapUnitsOf(units, content) {
  const flat = units.flatMap((unit) => [unit, ...(unit.cargo ?? []).map((carried) => ({ type: carried.type, faction: unit.faction }))]);
  // Ce qui dure, pour chacune, dans l'ordre de CARGO_FIELDS.
  const lasting = numberUnits(flat).map((unit, i) => ({
    id: i + 1,
    type: unit.type,
    faction: unit.faction,
    number: unit.number,
    integrity: MAX_INTEGRITY,
    ammo: isContentId(content.units, unit.type) ? content.units[unit.type].ammo : 0,
    materials: isContentId(content.units, unit.type) ? content.units[unit.type].materials : 0,
    level: 0,
    experience: 0,
  }));
  let next = 0;
  return units.map((unit) => {
    const { id, type, faction, number, integrity, ammo, materials, level, experience } = lasting[next];
    const cargo = lasting.slice(next + 1, next + 1 + (unit.cargo?.length ?? 0));
    next += 1 + cargo.length;
    // Dans l'ordre de UNIT_FIELDS : une seule écriture.
    return { id, type, faction, number, x: unit.x, y: unit.y, status: "ready", passed: false, captured: false, integrity, ammo, materials, level, experience, hidden: false, spent: 0, halted: false, cargo };
  });
}

// Validation d'un état relu (sauvegarde, fichier importé : donnée SUSPECTE,
// voir lib/save-store.js). -> { success: true, data } (une copie) |
// { success: false, reason: "invalid", detail }. Jamais de réparation
// silencieuse : un état faux est refusé en bloc. `detail` (la faute précise,
// en français) sert au développeur et aux vérifications ; le joueur, lui,
// entend seulement que la partie est illisible.
export function validateGameState(data, content) {
  const problem = findStateProblem(data, content);
  if (problem) return { success: false, reason: "invalid", detail: problem };
  return { success: true, data: structuredClone(data) };
}

// --- Numéros des unités ------------------------------------------------------

// Le plus petit numéro libre pour une nouvelle unité de `type` dans la
// faction `factionId` (doc/rules.md/"Les unités") : celui d'une unité
// disparue resert, pour que les numéros restent courts.
export function freeUnitNumber(state, factionId, type) {
  const taken = new Set(allUnits(state).filter((unit) => unit.faction === factionId && unit.type === type).map((unit) => unit.number));
  let number = 1;
  while (taken.has(number)) number += 1;
  return number;
}

// Les unités reçues, chacune avec un `number` : 1, 2, 3... par faction et par
// type, dans l'ordre de la liste. Une unité qui n'est pas un objet est rendue
// telle quelle (la validation la refusera).
export function numberUnits(units) {
  const counts = new Map();
  return units.map((unit) => {
    if (!isPlainObject(unit)) return unit;
    const key = `${unit.faction}/${unit.type}`;
    const number = (counts.get(key) ?? 0) + 1;
    counts.set(key, number);
    return { ...unit, number };
  });
}

// --- Lectures de l'état --------------------------------------------------

// Toutes les unités de la partie : celles de la carte, chacune suivie de son
// chargement. Ce qui compte les unités sans regarder où elles sont (ids,
// numéros) lit celle-ci ; tout ce qui tient à la carte lit `state.units`, où
// une unité à bord n'est pas.
export function allUnits(state) {
  return state.units.flatMap((unit) => [unit, ...unit.cargo]);
}

// L'unité d'id `id` SUR LA CARTE, ou null (une unité à bord n'y est pas).
export function unitById(state, id) {
  return state.units.find((unit) => unit.id === id) ?? null;
}

// Deux factions sont alliées quand elles sont de la même équipe ; une faction
// est l'alliée d'elle-même. Les règles disent « alliée ou de sa faction » :
// ce seul test couvre les deux.
export function areAllied(state, factionA, factionB) {
  const teamOf = (id) => state.factions.find((faction) => faction.id === id)?.team;
  return teamOf(factionA) === teamOf(factionB);
}

// La zone en (x, y), ou null, telle qu'elle EST. Une zone reste sur la
// carte, brouillard ou non (doc/rules.md/"Visibilité"), mais son
// propriétaire, une faction le sait par `known` (core/visibility.js) :
// la vue d'une faction lit celui-là.
export function zoneAt(state, x, y) {
  return state.zones.find((zone) => zone.x === x && zone.y === y) ?? null;
}

// Le SOL de la case (x, y) : la zone s'il y en a une, qui remplace le terrain
// pour les coûts de mouvement et la couverture, sinon le terrain
// (doc/rules.md/"Plateau, actions et déplacements"). -> une entrée du
// contenu, { moveCosts, cover }.
export function groundAt(state, content, x, y) {
  const zone = zoneAt(state, x, y);
  return zone ? content.zones[zone.type] : content.terrains[state.terrain[y][x]];
}

// Le seuil de capture d'une zone : 100 plus son intégrité actuelle
// (doc/rules.md/"Capture"). Il suit l'intégrité à chaque instant.
export function captureThreshold(zone) {
  return 100 + zone.integrity;
}

// Le revenu d'une faction à chaque début de tour, s'il commençait maintenant :
// le revenu de base de la partie (`baseIncome`), plus la production des
// zones qu'elle contrôle (doc/rules.md/"Déroulement d'un tour"). Sans le
// plafond, que seul l'ajout applique.
export function incomeOf(state, content, factionId) {
  const production = state.zones.filter((zone) => zone.faction === factionId).reduce((sum, zone) => sum + content.zones[zone.type].production, 0);
  return state.baseIncome + production;
}

// La faction `factionId` touche son revenu (incomeOf), sans dépasser le
// plafond des fonds : le surplus est perdu. -> le nouvel état.
// `rules` : les valeurs des règles (le plafond), celles du jeu par défaut.
export function collectIncome(state, content, factionId, rules = RULES) {
  const income = incomeOf(state, content, factionId);
  return {
    ...state,
    factions: state.factions.map((faction) =>
      faction.id === factionId ? { ...faction, funds: Math.min(rules.maxFunds, faction.funds + income) } : faction
    ),
  };
}

// L'équipe gagnante, ou null tant que la partie continue : une partie est
// gagnée quand toutes les factions encore en jeu sont d'une même équipe
// (doc/rules.md/"Victoire et défaite").
export function winningTeam(state) {
  const teams = new Set(state.factions.filter((faction) => !faction.defeated).map((faction) => faction.team));
  return teams.size === 1 ? [...teams][0] : null;
}

// --- Validation -------------------------------------------------------------

// LA vérification de forme, partagée par la carte et la sauvegarde : rend la
// première faute trouvée (une phrase), ou null si l'état est valide. Ne lève
// jamais, quoi qu'on lui passe.
function findStateProblem(state, content) {
  if (!isPlainObject(state)) return "l'état est absent ou n'est pas un objet.";
  const unknown = Object.keys(state).filter((field) => !STATE_FIELDS.includes(field));
  if (unknown.length > 0) return `champ(s) inconnu(s) : ${unknown.join(", ")}.`;

  // --- Terrain : un rectangle non vide de terrains connus.
  const { terrain } = state;
  if (!Array.isArray(terrain) || terrain.length === 0) return "terrain : la grille doit être une liste de lignes non vide.";
  if (!Array.isArray(terrain[0]) || terrain[0].length === 0) return "terrain : la première ligne doit être une liste non vide.";
  const width = terrain[0].length;
  const height = terrain.length;
  for (let y = 0; y < height; y += 1) {
    const row = terrain[y];
    if (!Array.isArray(row) || row.length !== width) return `terrain : la ligne ${y} n'a pas ${width} cases.`;
    for (let x = 0; x < width; x += 1) {
      if (!isContentId(content.terrains, row[x])) return `terrain : « ${row[x]} » inconnu en x=${x}, y=${y}.`;
    }
  }

  if (typeof state.fog !== "boolean") return "fog : doit être vrai ou faux.";
  if (!Number.isInteger(state.baseIncome) || state.baseIncome < 0) return "baseIncome : doit être un entier >= 0.";

  // --- Factions : au moins deux équipes, sinon il n'y a personne à vaincre.
  const { factions } = state;
  if (!Array.isArray(factions)) return "factions : ce doit être une liste.";
  const factionIds = new Set();
  for (const [i, faction] of factions.entries()) {
    if (!isPlainObject(faction)) return `factions[${i}] n'est pas un objet.`;
    const extra = Object.keys(faction).filter((field) => !FACTION_FIELDS.includes(field));
    if (extra.length > 0) return `factions[${i}] : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    if (!isContentId(content.factions, faction.id)) return `factions[${i}] : « ${faction.id} » n'est pas une faction de la palette (data/content/factions.json).`;
    if (!isId(faction.team)) return `factions[${i}] : équipe « ${faction.team} » invalide.`;
    if (!CONTROLLERS.includes(faction.controller)) return `factions[${i}] : pilote « ${faction.controller} » inconnu (${CONTROLLERS.join(", ")}).`;
    if (!TEMPERS.profiles.includes(faction.temper)) return `factions[${i}] : tempérament « ${faction.temper} » inconnu (${TEMPERS.profiles.join(", ")}).`;
    if (typeof faction.defeated !== "boolean") return `factions[${i}] : defeated doit être vrai ou faux.`;
    if (!Number.isInteger(faction.funds) || faction.funds < 0) return `factions[${i}] : funds doit être un entier >= 0.`;
    if (factionIds.has(faction.id)) return `factions : « ${faction.id} » en double.`;
    factionIds.add(faction.id);
  }
  if (new Set(factions.map((faction) => faction.team)).size < 2) return "factions : il faut au moins deux équipes.";

  // --- Fusées éclairantes : d'une faction encore en jeu, sur le plateau.
  if (!Array.isArray(state.flares)) return "flares : ce doit être une liste.";
  for (const [i, flare] of state.flares.entries()) {
    if (!isPlainObject(flare)) return `flares[${i}] n'est pas un objet.`;
    const extra = Object.keys(flare).filter((field) => !FLARE_FIELDS.includes(field));
    if (extra.length > 0) return `flares[${i}] : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    if (!factionIds.has(flare.faction)) return `flares[${i}] : faction « ${flare.faction} » inconnue.`;
    if (factions.find((faction) => faction.id === flare.faction).defeated) return `flares[${i}] : sa faction « ${flare.faction} » a perdu, ses fusées sont éteintes.`;
    if (!Number.isInteger(flare.x) || !Number.isInteger(flare.y) || flare.x < 0 || flare.y < 0 || flare.x >= width || flare.y >= height) {
      return `flares[${i}] : case x=${flare.x}, y=${flare.y} hors du plateau.`;
    }
    if (!Number.isInteger(flare.radius) || flare.radius < 0) return `flares[${i}] : radius doit être un entier >= 0.`;
  }

  // --- Unités : triées par id, sur le plateau, une par case, sur un terrain
  // que leur locomotion permet d'occuper.
  const { units } = state;
  if (!Array.isArray(units)) return "units : ce doit être une liste.";
  const occupied = new Set();
  const numbers = new Set();
  const ids = new Set();
  // Ce que toute unité porte, sur la carte comme à bord : un id jamais vu,
  // un type, une faction en jeu, un numéro libre, l'intégrité, les
  // munitions, le niveau et l'expérience. -> la faute, ou null.
  const lastingProblem = (unit, where) => {
    if (ids.has(unit.id)) return `${where} : l'id ${unit.id} est déjà pris.`;
    ids.add(unit.id);
    if (!isContentId(content.units, unit.type)) return `${where} : type « ${unit.type} » inconnu.`;
    if (!factionIds.has(unit.faction)) return `${where} : faction « ${unit.faction} » inconnue.`;
    if (factions.find((faction) => faction.id === unit.faction).defeated) return `${where} : sa faction « ${unit.faction} » a perdu, ses unités sont retirées.`;
    if (!Number.isInteger(unit.number) || unit.number < 1) return `${where} : numéro ${unit.number} invalide (un entier à partir de 1).`;
    const numberKey = `${unit.faction}/${unit.type}/${unit.number}`;
    if (numbers.has(numberKey)) return `${where} : le numéro ${unit.number} est déjà pris par une autre unité « ${unit.type} » de sa faction.`;
    numbers.add(numberKey);
    if (!Number.isInteger(unit.integrity) || unit.integrity < 1 || unit.integrity > MAX_INTEGRITY) {
      return `${where} : intégrité ${unit.integrity} hors de 1 à ${MAX_INTEGRITY}.`;
    }
    const maxAmmo = content.units[unit.type].ammo;
    if (!Number.isInteger(unit.ammo) || unit.ammo < 0 || unit.ammo > maxAmmo) return `${where} : munitions ${unit.ammo} hors de 0 à ${maxAmmo}.`;
    const maxMaterials = content.units[unit.type].materials;
    if (!Number.isInteger(unit.materials) || unit.materials < 0 || unit.materials > maxMaterials) return `${where} : matériaux ${unit.materials} hors de 0 à ${maxMaterials}.`;
    const maxLevel = RULES.levels.length - 1;
    if (!Number.isInteger(unit.level) || unit.level < 0 || unit.level > maxLevel) return `${where} : niveau ${unit.level} hors de 0 à ${maxLevel}.`;
    const maxExperience = unit.level === maxLevel ? 0 : unit.level;
    if (!Number.isInteger(unit.experience) || unit.experience < 0 || unit.experience > maxExperience) {
      return `${where} : expérience ${unit.experience} hors de 0 à ${maxExperience} au niveau ${unit.level}.`;
    }
    return null;
  };
  let previousId = 0;
  let highestId = 0;
  for (const [i, unit] of units.entries()) {
    if (!isPlainObject(unit)) return `units[${i}] n'est pas un objet.`;
    const extra = Object.keys(unit).filter((field) => !UNIT_FIELDS.includes(field));
    if (extra.length > 0) return `units[${i}] : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    const where = `unité ${unit.id}`;
    if (!Number.isInteger(unit.id) || unit.id <= previousId) return `units[${i}] : id ${unit.id} invalide (entiers croissants à partir de 1, sans doublon).`;
    previousId = unit.id;
    highestId = Math.max(highestId, unit.id);
    const lasting = lastingProblem(unit, where);
    if (lasting) return lasting;
    if (!UNIT_STATUSES.includes(unit.status)) return `${where} : statut « ${unit.status} » inconnu (${UNIT_STATUSES.join(", ")}).`;
    if (typeof unit.passed !== "boolean") return `${where} : passed doit être vrai ou faux.`;
    if (unit.passed && unit.status === "done") return `${where} : une unité au tour fini ne peut pas avoir passé son tour.`;
    if (typeof unit.captured !== "boolean") return `${where} : captured doit être vrai ou faux.`;
    if (unit.captured && unit.status !== "done") return `${where} : une unité qui a capturé a fini son tour.`;
    // Furtive ou non : la dissimulation naturelle a ses conditions
    // (core/stealth.js), mais des capacités pourront rendre furtive sans
    // elles. Seule la forme se vérifie ici.
    if (typeof unit.hidden !== "boolean") return `${where} : hidden doit être vrai ou faux.`;
    const movement = content.units[unit.type].movement;
    if (!Number.isInteger(unit.spent) || unit.spent < 0 || unit.spent > movement) return `${where} : mouvement dépensé ${unit.spent} hors de 0 à ${movement}.`;
    if (typeof unit.halted !== "boolean") return `${where} : halted doit être vrai ou faux.`;
    if (!Number.isInteger(unit.x) || !Number.isInteger(unit.y) || unit.x < 0 || unit.y < 0 || unit.x >= width || unit.y >= height) {
      return `${where} : position x=${unit.x}, y=${unit.y} hors du plateau.`;
    }
    const cell = unit.y * width + unit.x;
    if (occupied.has(cell)) return `${where} : la case x=${unit.x}, y=${unit.y} est déjà occupée.`;
    occupied.add(cell);
    // Le chargement : de sa faction, d'une locomotion acceptée, sans
    // dépasser la capacité, trié par id, rien d'autre que ce qui dure.
    if (!Array.isArray(unit.cargo)) return `${where} : cargo doit être une liste.`;
    const transport = content.units[unit.type].transport;
    const capacity = transport?.capacity ?? 0;
    if (unit.cargo.length > capacity) return `${where} : ${unit.cargo.length} unité(s) à bord, pour ${capacity} place(s).`;
    let previousCargoId = 0;
    for (const [j, carried] of unit.cargo.entries()) {
      const aboard = `${where}, à bord`;
      if (!isPlainObject(carried)) return `${aboard} : cargo[${j}] n'est pas un objet.`;
      const unknown = Object.keys(carried).filter((field) => !CARGO_FIELDS.includes(field));
      if (unknown.length > 0) return `${aboard} : cargo[${j}] : champ(s) inconnu(s) : ${unknown.join(", ")}.`;
      if (!Number.isInteger(carried.id) || carried.id <= previousCargoId) return `${aboard} : cargo[${j}] : id ${carried.id} invalide (entiers croissants, sans doublon).`;
      previousCargoId = carried.id;
      highestId = Math.max(highestId, carried.id);
      const problem = lastingProblem(carried, `unité ${carried.id} (${aboard})`);
      if (problem) return problem;
      if (carried.faction !== unit.faction) return `unité ${carried.id} : à bord d'un transport d'une autre faction.`;
      const locomotion = content.units[carried.type].locomotion;
      if (!transport.locomotions.includes(locomotion)) return `unité ${carried.id} : sa locomotion « ${locomotion} » n'est pas acceptée par son transport.`;
    }
  }
  if (!Number.isInteger(state.nextUnitId) || state.nextUnitId <= highestId) {
    return `nextUnitId : ${state.nextUnitId} doit être un entier supérieur à tous les ids d'unité.`;
  }

  // --- Zones : triées dans l'ordre de lecture (donc une au plus par case),
  // sur le plateau, d'un type connu, neutres ou à une faction encore en jeu
  // (celles d'une faction vaincue sont redevenues neutres).
  const { zones } = state;
  if (!Array.isArray(zones)) return "zones : ce doit être une liste.";
  let previousCell = -1;
  for (const [i, zone] of zones.entries()) {
    if (!isPlainObject(zone)) return `zones[${i}] n'est pas un objet.`;
    const extra = Object.keys(zone).filter((field) => !ZONE_FIELDS.includes(field));
    if (extra.length > 0) return `zones[${i}] : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    if (!Number.isInteger(zone.x) || !Number.isInteger(zone.y) || zone.x < 0 || zone.y < 0 || zone.x >= width || zone.y >= height) {
      return `zones[${i}] : position x=${zone.x}, y=${zone.y} hors du plateau.`;
    }
    const where = `zone en x=${zone.x}, y=${zone.y}`;
    const cell = zone.y * width + zone.x;
    if (cell <= previousCell) return `${where} : zones hors de l'ordre de lecture, ou deux zones sur la même case.`;
    previousCell = cell;
    if (!isContentId(content.zones, zone.type)) return `${where} : type « ${zone.type} » inconnu.`;
    if (zone.faction !== null) {
      if (!factionIds.has(zone.faction)) return `${where} : faction « ${zone.faction} » inconnue.`;
      if (factions.find((faction) => faction.id === zone.faction).defeated) return `${where} : sa faction « ${zone.faction} » a perdu, ses zones sont neutres.`;
    } else if (content.zones[zone.type].headquarters) {
      return `${where} : un quartier général neutre (il appartient toujours à une faction).`;
    }
    if (!Number.isInteger(zone.integrity) || zone.integrity < 0 || zone.integrity > MAX_INTEGRITY) {
      return `${where} : intégrité ${zone.integrity} hors de 0 à ${MAX_INTEGRITY}.`;
    }
    // Le plus haut seuil, celui d'une zone intacte, n'est jamais atteint :
    // la capture qui l'atteint prend la zone. Le seuil ACTUEL, lui, peut
    // l'être (voir l'en-tête, `capture`).
    const highest = captureThreshold({ integrity: MAX_INTEGRITY });
    if (!Number.isInteger(zone.capture) || zone.capture < 0 || zone.capture >= highest) {
      return `${where} : jauge de capture ${zone.capture} hors de 0 à ${highest - 1}.`;
    }
    // Ce que savent les factions : une entrée par faction, une faction de la
    // partie ou null. Qu'elles sachent juste où il le faut se vérifie plus
    // bas, une fois les unités validées.
    if (!isPlainObject(zone.known)) return `${where} : known doit être un objet.`;
    const knownIds = Object.keys(zone.known);
    if (knownIds.length !== factionIds.size || !knownIds.every((id) => factionIds.has(id))) {
      return `${where} : known doit avoir une entrée par faction de la partie, et rien d'autre.`;
    }
    const wrong = knownIds.find((id) => zone.known[id] !== null && !factionIds.has(zone.known[id]));
    if (wrong) return `${where} : la faction « ${wrong} » la croit à « ${zone.known[wrong]} », inconnue.`;
  }

  // --- Zones qui ont passé leur tour : des zones qui recrutent, à la
  // faction qui joue, dans l'ordre de lecture, une fois chacune.
  if (!Array.isArray(state.passedZones)) return "passedZones : ce doit être une liste.";
  let previousPassed = -1;
  for (const [i, cell] of state.passedZones.entries()) {
    if (!isPlainObject(cell)) return `passedZones[${i}] n'est pas un objet.`;
    const extra = Object.keys(cell).filter((field) => !["x", "y"].includes(field));
    if (extra.length > 0) return `passedZones[${i}] : champ(s) inconnu(s) : ${extra.join(", ")}.`;
    const zone = zones.find((z) => z.x === cell.x && z.y === cell.y);
    if (!zone || content.zones[zone.type].recruits.length === 0) return `passedZones[${i}] : aucune zone qui recrute en x=${cell.x}, y=${cell.y}.`;
    if (zone.faction !== state.currentFaction) return `passedZones[${i}] : la zone en x=${cell.x}, y=${cell.y} n'est pas à la faction qui joue.`;
    const order = cell.y * width + cell.x;
    if (order <= previousPassed) return `passedZones[${i}] : hors de l'ordre de lecture, ou en double.`;
    previousPassed = order;
  }

  // --- Chaque unité sur un sol (terrain ou zone) que sa locomotion peut
  // occuper, et jamais arrêtée sur une zone ennemie si elle ne capture pas
  // (doc/rules.md/"Empilement et traversée"). Une capture en cours demande
  // sur la case une unité qui capture, ennemie de la zone.
  for (const unit of units) {
    const where = `unité ${unit.id}`;
    const locomotion = content.units[unit.type].locomotion;
    const zone = zones.find((z) => z.x === unit.x && z.y === unit.y);
    const ground = zone ? `la zone « ${zone.type} »` : `le terrain « ${terrain[unit.y][unit.x]} »`;
    const { moveCosts } = zone ? content.zones[zone.type] : content.terrains[terrain[unit.y][unit.x]];
    if (!Object.hasOwn(moveCosts, locomotion)) return `${where} : ${ground} est impraticable pour la locomotion « ${locomotion} ».`;
    const enemyZone = zone && zone.faction !== null && teamOf(factions, zone.faction) !== teamOf(factions, unit.faction);
    if (enemyZone && !content.units[unit.type].capture) return `${where} : arrêtée sur ${ground} ennemie, sans capturer.`;
  }
  for (const zone of zones) {
    if (zone.capture === 0) continue;
    const unit = units.find((u) => u.x === zone.x && u.y === zone.y);
    const where = `zone en x=${zone.x}, y=${zone.y}`;
    if (!unit || !content.units[unit.type].capture) return `${where} : une capture en cours sans unité qui capture sur la case.`;
    if (zone.faction !== null && teamOf(factions, zone.faction) === teamOf(factions, unit.faction)) return `${where} : une capture en cours par une unité alliée.`;
  }
  // --- Ce que savent les factions (core/visibility.js).
  const knowledgeProblem = findKnowledgeProblem(state, content);
  if (knowledgeProblem) return knowledgeProblem;

  // --- Journaux (core/history.js).
  const journalsProblem = findJournalsProblem(state.journals, { content, factions, width, height });
  if (journalsProblem) return journalsProblem;

  // --- Carnets : un objet JSON par faction qui en a un, jamais lu ici.
  if (!isPlainObject(state.notes)) return "notes : ce doit être un objet { <faction>: objet }.";
  for (const [factionId, notes] of Object.entries(state.notes)) {
    if (!factionIds.has(factionId)) return `notes : « ${factionId} » n'est pas une faction de la partie.`;
    if (!isPlainObject(notes) || !isJsonValue(notes)) return `notes.${factionId} : ce doit être un objet JSON.`;
  }

  // --- Tour.
  if (!Number.isInteger(state.turn) || state.turn < 1) return `turn : ${state.turn} doit être un entier >= 1.`;
  if (!factionIds.has(state.currentFaction)) return `currentFaction : « ${state.currentFaction} » n'est pas une faction de la partie.`;
  if (factions.find((faction) => faction.id === state.currentFaction).defeated) return `currentFaction : « ${state.currentFaction} » a perdu, elle ne joue plus.`;
  // La marque de capture ne survit pas au tour de sa faction.
  const stale = units.find((unit) => unit.captured && unit.faction !== state.currentFaction);
  if (stale) return `unité ${stale.id} : marquée comme ayant capturé hors du tour de sa faction.`;
  return null;
}

// L'équipe d'une faction, dans une liste de factions déjà validée.
function teamOf(factions, factionId) {
  return factions.find((faction) => faction.id === factionId).team;
}

// Une valeur JSON : null, un booléen, une chaîne, un nombre fini, ou une
// liste ou un objet littéral de valeurs JSON (rien qui ne survive pas à
// JSON.stringify puis JSON.parse à l'identique).
export function isJsonValue(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  return isPlainObject(value) && Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(isJsonValue);
}

// Objet littéral (ni tableau, ni null).
export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
