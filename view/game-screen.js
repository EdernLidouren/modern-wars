// L'ÉCRAN DE PARTIE — la carte parcourue au curseur, les actions d'une unité,
// le choix d'une destination ou d'une cible, les tours qui s'enchaînent entre
// factions jouées sur le même clavier, jusqu'à la victoire. Un écran écrit à la main sur le contrat de
// lib/screens.js ({ onEnter, onKeyDown, helpSections }).
//
// Aucune règle de jeu ici : ce que l'unité peut faire, où elle peut aller, ce
// qu'une attaque donnerait et ce que donne un geste viennent du core
// (core/turn.js, core/movement.js, core/combat.js, core/capture.js).
// L'écran appelle la transaction, pose l'état rendu (setSession) et annonce
// d'après ce qu'elle a FAIT.
//
// Deux MODES, chacun sa table de touches (view/input.js) :
//   map    : explorer. Les flèches déplacent le curseur, qui dit l'unité de
//            la case (son intégrité si elle est abîmée, son statut si elle est
//            de la faction qui joue et a déjà servi), le terrain et la
//            coordonnée. Entrée sur une unité de la
//            faction qui joue ouvre le menu de ses actions ; sur une unité qui
//            n'a plus rien à faire, le dit ; ailleurs, ne fait rien (le son
//            de refus, sans annonce). Passer sur une de ses unités qui ne peut plus agir
//            joue le son de refus : l'information arrive même en parcourant vite
//            la carte. Virgule et deux-points désignent l'unité en attente
//            précédente ou suivante, sans bouger le curseur, et point-virgule
//            y amène le curseur ; Maj+F finit le tour ; Échap ouvre le menu
//            pause.
//   target : viser une case : la destination d'un déplacement (chaque case
//            dit son coût, « sur place » pour la case de départ, ou « hors de
//            portée » avec le son de refus), ou la cible d'une attaque (table
//            `attack` : chaque cible valide dit la prévision du combat ; toute
//            autre case, unité ou non, « hors de portée » hors de la portée
//            des armes, ou « cible invalide » à portée, avec le son de refus ;
//            Tab ouvre la liste des cibles valides, d'où Entrée attaque).
//            Entrée choisit, Échap annule.
//
// VICTOIRE : quand une attaque ou une capture laisse une seule équipe en
// jeu, un menu le dit, et sa seule entrée ramène au menu principal.
//
// PASSAGE DU CLAVIER : sous le brouillard, quand plusieurs factions encore en
// jeu se jouent au clavier, un tour commence par un écran de passage (« Au
// tour de la faction verte », une seule entrée, « Commencer le tour ») : rien
// de ce que voit la faction ne se dit avant Entrée, le temps que le joueur
// précédent passe la main. Aussi à l'entrée en jeu (nouvelle partie, partie
// reprise) : personne ne sait qui est au clavier.
//
// FIN DU TOUR (Maj+F, ou le menu pause) : s'il reste des unités en attente
// (ni fini ni passé leur tour), un menu les liste, chacune y menant le
// curseur, avec « Confirmer la fin de tour » en bas ; la préférence
// endTurnReview (Options > Partie) le saute.
//
// Ce que l'écran garde (`ui`) est de la PRÉSENTATION, jamais sauvegardé : la
// position du curseur, le mode, l'unité qui vise et ce qu'elle vise. Au début
// d'un tour, le curseur reste où il était, ou va sur la première unité en
// attente si le joueur l'a choisi (préférence turnStartCursor). À l'entrée en
// jeu ou quand la partie est remplacée (import), sans position à garder, il
// part du coin A - 1, ou de cette première unité.

import { announce, joinSentences } from "../lib/announce.js";
import { resolveAction } from "../lib/input.js";
import { pushScreen, popScreen, activeScreen } from "../lib/screens.js";
import { makeMenuScreen, announceMenuLine } from "../lib/menu.js";
import { formatCoordinate } from "../lib/coordinate-label.js";
import { t, nameRef } from "../data/i18n/index.js";
import { getPref, PREF_CONSTRAINTS } from "../config/preferences.js";
import { unitById, zoneAt, captureThreshold, incomeOf, areAllied, MAX_INTEGRITY } from "../core/game.js";
import { RULES } from "../config/rules.js";
import { WEAPON_SLOTS, ALL_CLASSES } from "../core/content.js";
import { unitBonuses, zoneBonuses, bonusCategories, BONUS_KINDS } from "../core/bonuses.js";
import { INTERFACE } from "../config/interface.js";
import { visibleUnits, canSee, knownFaction, unitVision, zoneVision } from "../core/visibility.js";
import { reachableCells, movementLeft } from "../core/movement.js";
import { forecast, attackTargets, inWeaponRange } from "../core/combat.js";
import { captureForecast } from "../core/capture.js";
import { recruitOptions } from "../core/recruit.js";
import { moveUnit, passUnit, attackUnit, captureZone, recruitUnit, embarkUnit, unloadUnit, endTurn, availableActions, unitsAbleToAct } from "../core/turn.js";
import { embarkTargets, unloadOptions } from "../core/transport.js";
import { HEADER_KINDS } from "../core/history.js";
import { saveGame } from "./save-storage.js";
import { MAP_BINDINGS, TARGET_BINDINGS, ATTACK_BINDINGS, UNLOAD_BINDINGS, INFO_BINDINGS } from "./input.js";
import { makeHeadingMenuScreen } from "./heading-menu.js";
import { playMenuSound } from "./menu-sounds.js";

// Les déplacements du curseur : [dx, dy, cases]. Un saut (Ctrl+flèche) va de
// INTERFACE.cursorJump cases, arrêté au bord de la carte.
const MOVES = {
  up: [0, -1, 1],
  down: [0, 1, 1],
  left: [-1, 0, 1],
  right: [1, 0, 1],
  jumpUp: [0, -1, INTERFACE.cursorJump],
  jumpDown: [0, 1, INTERFACE.cursorJump],
  jumpLeft: [-1, 0, INTERFACE.cursorJump],
  jumpRight: [1, 0, INTERFACE.cursorJump],
};

// --- Textes ------------------------------------------------------------------

// « infanterie rouge 2 » : le nom de l'unité accordé à la couleur de sa
// faction (doc/content.md/"Nommer par la couleur de faction"), puis son
// numéro, toujours dit, même quand elle est seule de son type : le nom d'une
// unité ne change jamais en cours de partie.
function unitName(unit) {
  return numbered(t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), unit);
}

// Un nom d'unité déjà composé (avec ou sans couleur), suivi de son numéro.
function numbered(name, unit) {
  return t("game.unit_number", { unit: name, number: unit.number });
}

// « C - 4 » : colonnes en lettres, lignes comptées depuis le haut, ou depuis
// le bas si le joueur l'a choisi (préférence rowsFromBottom, relue à chaque
// annonce). Dans lib/coordinate-label.js, invertY vrai veut dire « ligne du
// haut = 1 », d'où la négation.
function coordinateOf(state, x, y) {
  const rowsFromBottom = getPref("rowsFromBottom", PREF_CONSTRAINTS.rowsFromBottom.default);
  return formatCoordinate(x, y, state.terrain.length, { alphaX: true, invertY: !rowsFromBottom });
}

// L'unité que la faction qui joue voit en (x, y), ou null. Toujours d'après
// la vue de faction : une unité cachée ne s'annonce jamais.
function unitAt(state, content, x, y) {
  return visibleUnits(state, content, state.currentFaction).find((unit) => unit.x === x && unit.y === y) ?? null;
}

// Où en est une unité, pour les annonces : « ready », « interrupted »
// (prête, mais un déplacement interrompu l'a laissée là : doc/rules.md/
// "Vocabulaire"), « moved », « passed » ou « done ». Le tour passé l'emporte
// sur le déplacement : c'est ce que le joueur a décidé en dernier.
function unitProgress(unit) {
  if (unit.passed) return "passed";
  return unit.status === "ready" && unit.halted ? "interrupted" : unit.status;
}

// Le son de chaque façon dont un déplacement s'achève (core/turn.js/
// moveUnit, `stop`), pour qu'on la reconnaisse avant le message.
// Interruption, embuscade et blocage empruntent pour l'instant des sons
// d'interface (doc/audio.md/"Sons à fournir").
const STOP_SOUNDS = { arrived: "select", interrupted: "block", ambushed: "refusal", blocked: "cancel" };

// Le nom d'une unité ou d'une zone suivi de son intégrité entre parenthèses :
// « tank léger vert (70 %) ». Des parenthèses plutôt qu'une virgule : le
// lecteur d'écran les lit d'un trait, sans pause. L'intégrité pleine se tait
// si le joueur l'a choisi (préférence omitFullIntegrity). `name` : le nom
// déjà composé (avec ou sans couleur de faction) ; `thing` : l'unité ou la
// zone.
function withIntegrity(name, thing) {
  if (thing.integrity === MAX_INTEGRITY && pref("omitFullIntegrity")) return name;
  return t("game.unit_integrity", { unit: name, integrity: thing.integrity });
}

// Le nom d'une zone : par la couleur de sa faction (« ville rouge ») ou
// neutre (« port neutre »).
function zoneName(zone) {
  const noun = nameRef(`zone.${zone.type}.name`);
  return zone.faction === null ? t("zone.neutral", { noun }) : t(`faction.${zone.faction}.member`, { noun });
}

// Une zone telle que la case la dit : son nom, son intégrité, et la jauge
// d'une capture en cours (« base verte (60 %), capture 120 sur 160 »).
function zoneText(zone) {
  const text = withIntegrity(zoneName(zone), zone);
  if (zone.capture === 0) return text;
  return t("game.zone_capture", { zone: text, progress: zone.capture, threshold: captureThreshold(zone) });
}

// La zone en (x, y) telle que la faction qui joue la connaît, ou null : son
// propriétaire est le dernier qu'elle a vu (core/visibility.js/
// knownFaction), le vrai sur une case qu'elle voit.
function knownZoneAt(state, x, y) {
  const zone = zoneAt(state, x, y);
  return zone && { ...zone, faction: knownFaction(zone, state.currentFaction) };
}

// La faction qui joue voit-elle la case (x, y) ? Sans brouillard, toujours.
function inSight(state, content, x, y) {
  return canSee(state, content, state.currentFaction, x, y);
}

// Le sol de la case, tel qu'il se dit : la zone s'il y en a une (elle
// remplace le terrain, doc/rules.md), sinon le terrain. Une zone dans le
// brouillard se dit par son seul nom, sa dernière faction connue : son
// intégrité et sa jauge de capture changent sans qu'on le voie.
function groundText(state, content, x, y) {
  const zone = knownZoneAt(state, x, y);
  if (!zone) return t(`terrain.${state.terrain[y][x]}.name`);
  return inSight(state, content, x, y) ? zoneText(zone) : zoneName(zone);
}

// Une case, sur un seul modèle : d'abord ce qui l'occupe, puis « en » et la
// coordonnée, puis le sol (zone ou terrain) s'il reste à dire, et enfin où en
// est l'unité.
//   « forêt en C - 4 », « ville rouge (60 %) en C - 4 » ;
//   « tank léger vert (70 %) en C - 4, forêt » ;
//   « infanterie rouge en A - 1, ville verte, capture 100 sur 200, tour fini » ;
//   « chaland rouge 1 en K - 2, plage, transporte infanterie rouge 2 (70 %) ».
// Ce que porte un transport ne se dit qu'à sa faction et à ses alliés
// (doc/rules.md/"Transport d'unités") : l'ennemi voit le transport, jamais
// son chargement.
// Le statut (« déplacement fait », « tour passé », « tour fini ») n'est dit
// que pour une unité de la faction qui joue qui a déjà servi : celui d'une
// unité adverse reste celui de la fin de son propre tour, il n'apprend rien.
// Il vient en dernier : le son de refus signale déjà, dès l'arrivée sur la
// case, une unité qui ne peut plus agir.
function cellText(state, content, x, y) {
  const ground = groundText(state, content, x, y);
  const coordinate = coordinateOf(state, x, y);
  const unit = unitAt(state, content, x, y);
  // Une case occupée par une unité qu'on voit est toujours en vue : seule
  // une case vide peut être dans le brouillard.
  if (!unit) return t("game.cell", { ground, coordinate, fog: inSight(state, content, x, y) ? "no" : "yes" });
  const progress = unitProgress(unit);
  const status = unit.faction === state.currentFaction ? progress : "ready";
  // « furtivité » : seules les unités de son camp peuvent l'être ici, une
  // unité ennemie furtive ne se voit pas (core/visibility.js).
  const cargo = areAllied(state, unit.faction, state.currentFaction) ? unit.cargo.map((carried) => withIntegrity(unitName(carried), carried)) : [];
  return t("game.cell_occupied", {
    unit: withIntegrity(unitName(unit), unit),
    ground,
    coordinate,
    status,
    hidden: unit.hidden ? "yes" : "no",
    loaded: cargo.length > 0 ? "yes" : "no",
    cargo: cargo.length > 0 ? t("game.cargo", { units: cargo }) : "",
  });
}

// L'ordre de lecture : ligne par ligne du nord au sud, d'ouest en est.
function byReadingOrder(units) {
  return [...units].sort((a, b) => a.y - b.y || a.x - b.x);
}

// Les unités de la faction qui joue encore en attente (core/turn.js/
// unitsAbleToAct), dans l'ordre de lecture : celui du cycle des unités et du
// menu de fin de tour.
function waitingUnits(state) {
  return byReadingOrder(unitsAbleToAct(state));
}

// Les dégâts reçus par une unité, pour le compte rendu d'une attaque :
// « tank léger vert : 70 % à 25 % », ou « ..., hors de combat ».
function damageParams(unit, { before, after }) {
  return { unit: unitName(unit), before, after, destroyed: after === 0 ? "yes" : "no" };
}

// « Faction verte éliminée. », une phrase par faction qui vient de perdre,
// dans l'ordre de jeu ; null s'il n'y en a pas.
function defeatsText(factionIds) {
  return factionIds.map((id) => t("game.defeated", { faction: t(`faction.${id}.name`) })).reduce(withSentence, null);
}

// `text` suivi de la phrase `extra`, si elle existe ; l'un ou l'autre peut
// manquer (null).
function withSentence(text, extra) {
  if (!extra) return text;
  return text ? joinSentences(text, extra) : extra;
}

// Une unité de la faction qui joue qui ne peut plus agir (finie ou passée).
function isSpentOwnUnit(state, unit) {
  return unit !== null && unit.faction === state.currentFaction && !unitsAbleToAct(state).some((other) => other.id === unit.id);
}

// Une préférence booléenne, relue à chaque usage.
function pref(key) {
  return getPref(key, PREF_CONSTRAINTS[key].default);
}

// Faut-il un écran de passage au début du tour ? Sous le brouillard, et
// seulement si plusieurs factions encore en jeu sont pilotées au clavier :
// un joueur ne doit pas entendre ce que voit l'autre. Contre l'ordinateur,
// le seul joueur humain n'a personne à qui cacher quoi que ce soit.
function needsHandover(state) {
  return state.fog && state.factions.filter((faction) => !faction.defeated && faction.controller === "human").length > 1;
}

// « Tour 2, faction verte, joueur. »
function turnText(state) {
  const faction = state.factions.find((f) => f.id === state.currentFaction);
  return t("game.turn_start", { turn: state.turn, faction: t(`faction.${faction.id}.name`), controller: faction.controller });
}

// Ce que le début du tour de la faction qui joue a réparé et réapprovisionné
// (core/upkeep.js), d'après son journal, où ces évènements suivent l'en-tête
// de son tour : « 2 réparations, coût 120. 1 réapprovisionnement. », ou null
// s'il n'y a rien eu. Dit avec l'annonce du tour qui commence.
const UPKEEP_KINDS = ["repair", "zoneRepair", "resupply"];
function upkeepText(state) {
  const journal = journalOf(state);
  const start = journal.findLastIndex((event) => event.kind === "turn" && event.faction === state.currentFaction);
  const upkeep = [];
  for (const event of journal.slice(start + 1)) {
    if (!UPKEEP_KINDS.includes(event.kind)) break;
    upkeep.push(event);
  }
  const repairs = upkeep.filter((event) => event.kind !== "resupply");
  const resupplies = upkeep.length - repairs.length;
  const cost = repairs.reduce((sum, event) => sum + event.cost, 0);
  const repairText = repairs.length > 0 ? t("game.upkeep.repairs", { count: repairs.length, cost }) : null;
  return withSentence(repairText, resupplies > 0 ? t("game.upkeep.resupplies", { count: resupplies }) : null);
}

// Le tour qui commence : son annonce, puis ce que son début a réparé et
// réapprovisionné.
function turnStartText(state) {
  return withSentence(turnText(state), upkeepText(state));
}

// « Fonds de guerre 1200 sur 3000 : +250 en début de tour. » Ceux de la
// faction qui joue : le clavier est le sien. L'estimation est ce que
// rapporteraient ses zones actuelles (core/game.js/incomeOf), sans le
// plafond : le joueur entend ce qu'il perdrait à rester au maximum.
function fundsText(state, content) {
  const faction = state.factions.find((f) => f.id === state.currentFaction);
  return t("game.funds", { funds: faction.funds, max: RULES.maxFunds, income: incomeOf(state, content, faction.id) });
}

// --- Les informations d'une case -------------------------------------------------

// Ce que disent les touches d'information (table `info`, view/input.js) sur la
// case (x, y) : l'unité que la faction qui joue y voit, et la zone. Chaque
// fonction rend le texte, ou null quand l'information n'a pas de sens ici (pas
// d'unité pour les munitions...) : la touche joue alors le son de refus seul,
// comme Entrée sur une case sans rien à faire (doc/interface.md).

// La relation d'une faction à celle qui joue : la sienne, une alliée, une
// ennemie. Le clavier est celui de la faction qui joue.
function relationOf(state, factionId) {
  if (factionId === state.currentFaction) return "own";
  return areAllied(state, factionId, state.currentFaction) ? "ally" : "enemy";
}

// F : « Faction verte, ennemie. », « Sans faction. » pour une zone neutre ;
// l'unité d'abord, puis la zone si elle n'est pas de la même faction :
// « Faction rouge, à vos ordres. Ville : sans faction. »
function factionInfo(state, unit, zone) {
  const of = (factionId) => ({ faction: t(`faction.${factionId}.name`), relation: relationOf(state, factionId) });
  const zonePart = (key) => (zone.faction === null ? t(`${key}_none`, { zone: nameRef(`zone.${zone.type}.name`) }) : t(key, { zone: nameRef(`zone.${zone.type}.name`), ...of(zone.faction) }));
  if (!unit) return zone.faction === null ? t("game.info.faction_none") : t("game.info.faction", of(zone.faction));
  const text = t("game.info.faction", of(unit.faction));
  return zone && zone.faction !== unit.faction ? joinSentences(text, zonePart("game.info.zone_faction")) : text;
}

// V : l'intégrité, et la classe de l'unité, qui décide des dégâts qu'elle
// reçoit. Unité et zone : chacune nommée, l'unité par son seul type (la case
// l'a déjà nommée en entier), la zone par sa couleur, comme sur la case.
function integrityInfo(content, unit, zone) {
  if (!unit) return t("game.info.integrity_zone", { integrity: zone.integrity });
  const unitClass = nameRef(`class.${content.units[unit.type].class}.name`);
  if (!zone) return t("game.info.integrity_unit", { integrity: unit.integrity, class: unitClass });
  return t("game.info.integrity_both", {
    unit: nameRef(`unit.${unit.type}.name`),
    unitIntegrity: unit.integrity,
    class: unitClass,
    zone: zoneName(zone),
    zoneIntegrity: zone.integrity,
  });
}

// A : « 2 sur 3 munitions. » ; « Aucune munition particulière. » pour une
// unité sans réserve (« aucune munition » laisserait croire à une réserve
// vide). Une zone n'en a pas.
function ammoInfo(content, unit) {
  if (!unit) return null;
  const max = content.units[unit.type].ammo;
  return max === 0 ? t("game.info.no_ammo") : t("game.info.ammo", { ammo: unit.ammo, max });
}

// S : le champ de vision, de l'unité, de la zone, ou des deux, tel que le
// core le calcule (core/visibility.js).
function visionInfo(state, content, unit, zone) {
  if (!unit) return t("game.info.vision", { vision: zoneVision(state, content, zone) });
  const ownVision = unitVision(state, content, unit);
  if (!zone) return t("game.info.vision", { vision: ownVision });
  return t("game.info.vision_both", { unit: nameRef(`unit.${unit.type}.name`), unitVision: ownVision, zone: zoneName(zone), zoneVision: zoneVision(state, content, zone) });
}

// D : « 3 sur 7 mouvement, chenilles, déplacement possible. » Le mouvement
// restant vient du core (core/movement.js/movementLeft). Le statut ne se dit
// que pour une unité de la faction qui joue (voir cellText).
function movementInfo(state, content, unit) {
  if (!unit) return null;
  const type = content.units[unit.type];
  return t("game.info.movement", {
    left: movementLeft(state, content, unit),
    max: type.movement,
    locomotion: nameRef(`locomotion.${type.locomotion}.name`),
    status: unit.faction === state.currentFaction ? unitProgress(unit) : "none",
  });
}

// L : « Niveau 2, 1 sur 3 expérience. » ; au niveau maximal, le niveau seul,
// puisque l'expérience ne s'y accumule plus. Il faut level + 1
// neutralisations pour monter (doc/rules.md/"Niveaux et expérience").
function levelInfo(unit) {
  if (!unit) return null;
  if (unit.level === RULES.levels.length - 1) return t("game.info.level_max", { level: unit.level });
  return t("game.info.level", { level: unit.level, experience: unit.experience, next: unit.level + 1 });
}

// W : l'arme principale, puis la secondaire, chacune avec sa portée, ou son
// absence ; « Aucun armement. » sans aucune arme. Une portée minimale de 1 se
// tait (« portée 3 ») ; sinon « portée 2 à 4 », ou « portée 2 exactement ».
function weaponsInfo(content, unit) {
  if (!unit) return null;
  const weapons = content.units[unit.type].weapons;
  if (WEAPON_SLOTS.every((slot) => !weapons[slot])) return t("game.info.no_weapons");
  const MISSING = { primary: "game.info.no_primary", secondary: "game.info.no_secondary" };
  return WEAPON_SLOTS.map((slot) => {
    const weapon = weapons[slot];
    if (!weapon) return t(MISSING[slot]);
    const range = weapon.minRange === 1 ? "simple" : weapon.minRange === weapon.maxRange ? "exact" : "span";
    return t("game.info.weapon", { weapon: nameRef(`weapon.${weapon.id}.name`), range, min: weapon.minRange, max: weapon.maxRange });
  }).reduce(withSentence, null);
}

// --- Les bonus ------------------------------------------------------------------

// Ce dont B et Maj+B parlent : une chose de la case, { unit } ou { zone }.

// Ses sources de bonus (core/bonuses.js), celles que le combat additionne.
function subjectBonuses(state, content, subject) {
  return subject.unit ? unitBonuses(state, content, subject.unit) : zoneBonuses(subject.zone);
}

// Son nom, comme sur la case.
function subjectName(subject) {
  return subject.unit ? unitName(subject.unit) : zoneName(subject.zone);
}

// Contre quoi vaut une catégorie : « global », ou le nom d'une classe.
function againstName(against) {
  return against === ALL_CLASSES ? t("game.bonus.all") : t(`class.${against}.name`);
}

// Un pourcentage signé : « +10 », « −10 », « 0 ». Le vrai signe moins
// (U+2212), collé au nombre : le lecteur d'écran et le braille le lisent
// « moins », là où le trait d'union se tait ou se lit « tiret ».
const MINUS_SIGN = String.fromCharCode(0x2212);
function signed(value) {
  if (value === 0) return "0";
  return value > 0 ? `+${value}` : `${MINUS_SIGN}${-value}`;
}

// B : le total de chaque catégorie, sans celles qui font 0, offensif puis
// défensif : « Offensif : global +10 %, tank +20 %. Défensif : global
// +5 %. » ; « Aucun bonus. » sans rien à dire.
function bonusInfo(state, content, subject) {
  const categories = bonusCategories(content, subjectBonuses(state, content, subject)).filter((category) => category.total !== 0);
  if (categories.length === 0) return t("game.bonus.none");
  return BONUS_KINDS.map((kind) => {
    const own = categories.filter((category) => category.kind === kind);
    if (own.length === 0) return null;
    // Des virgules, pas une liste du gabarit : elle finirait par « et », et
    // chaque total se lit comme un élément à part.
    const entries = own.map((category) => t("game.bonus.entry", { against: againstName(category.against), value: signed(category.total) })).join(", ");
    return t("game.bonus.kind", { kind, entries });
  }).reduce(withSentence, null);
}

// --- L'historique ---------------------------------------------------------------

// Le journal de la faction qui joue (core/history.js) : ce qu'elle a vu, et
// rien d'autre. C'est lui que l'historique lit.
function journalOf(state) {
  return state.journals[state.currentFaction];
}

// Un déplacement tel que la faction l'a vu (core/history.js, `move`) : la
// clé de sa phrase, selon qu'elle a vu le départ (`start`), l'arrivée
// (`end`), et plus d'une case (`from` et `to` différentes).
//   tout vu          : « Tank léger vert 2 en A - 3, route, se déplace en
//                      C - 2, plaine. »
//   vu partir        : « … quitte A - 3, route, et disparaît dans le
//                      brouillard après B - 3, forêt. », ou « … quitte
//                      A - 3, route, et disparaît dans le brouillard. »
//   vu arriver       : « … sort du brouillard en B - 3, forêt, et s'arrête
//                      en C - 2, plaine. », ou « … sort du brouillard et
//                      s'arrête en C - 2, plaine. »
//   vu passer        : « … passe de B - 3, forêt, à B - 5, plaine. », ou
//                      « … passe en B - 3, forêt. »
function moveKey(event) {
  const single = event.from.x === event.to.x && event.from.y === event.to.y;
  if (event.start && event.end) return "history.move";
  if (event.start) return single ? "history.move_vanish" : "history.move_out";
  if (event.end) return single ? "history.move_emerge" : "history.move_in";
  return single ? "history.move_glimpse" : "history.move_through";
}

// Ce que dit une entrée de l'historique (core/history.js), rendue au moment
// de la lire : la langue, les coordonnées (préférence rowsFromBottom) sont
// celles du moment. Les unités et les zones sont nommées telles qu'elles
// étaient (photographies de l'évènement), et chaque coordonnée suivie de
// son sol : « Tank léger vert 2 en A - 3, route, se déplace en C - 2,
// plage. »
function historyText(state, event) {
  const at = (cell) => coordinateOf(state, cell.x, cell.y);
  // Le sol d'une case citée (core/history.js, `grounds`) : la zone telle
  // qu'elle était, ou le terrain, qui ne change pas. Il suit chaque
  // coordonnée, ou seulement celle où une unité arrive (préférence
  // historyGrounds) : chaque gabarit le choisit d'après `grounds`, « all »
  // ou « arrival ».
  const mode = pref("historyGrounds") ? "all" : "arrival";
  const say = (key, params) => t(key, { ...params, grounds: mode });
  const ground = (field) => {
    const zone = event.grounds[field];
    const cell = event[field];
    return zone ? zoneName(zone) : t(`terrain.${state.terrain[cell.y][cell.x]}.name`);
  };
  // Une unité, sa coordonnée et son sol : « infanterie verte 1 en D - 3,
  // forêt ».
  const placed = (unit, field) => say("history.unit_at", { unit: unitName(unit), coordinate: at(event[field]), ground: ground(field) });
  const factionName = (id) => t(`faction.${id}.name`);
  switch (event.kind) {
    case "round":
      return say("history.round", { turn: event.turn });
    case "turn":
      return say("history.turn", { faction: factionName(event.faction) });
    case "move":
      return say(moveKey(event), {
        unit: unitName(event.unit),
        from: at(event.from),
        fromGround: ground("from"),
        to: at(event.to),
        toGround: ground("to"),
      });
    case "attack":
    case "riposte": {
      const outcome = { before: event.before, after: event.after, destroyed: event.after === 0 ? "yes" : "no" };
      // Un tireur qu'on n'a pas vu : nommé par son seul type, ce que trahit
      // son arme (« Tank léger invisible attaque infanterie rouge 1 en
      // B - 1, plaine : … »).
      if (event.from === null) {
        return say(`history.${event.kind}_unseen`, {
          target: unitName(event.target),
          to: at(event.to),
          toGround: ground("to"),
          attacker: nameRef(`unit.${event.unit.type}.name`),
          ...outcome,
        });
      }
      // Une cible qu'on n'a pas vue : ni sa case, ni ses dégâts.
      if (event.target === null) {
        return say(`history.${event.kind}_blind`, { unit: unitName(event.unit), from: at(event.from), fromGround: ground("from") });
      }
      return say(`history.${event.kind}`, {
        unit: unitName(event.unit),
        from: at(event.from),
        fromGround: ground("from"),
        target: unitName(event.target),
        to: at(event.to),
        toGround: ground("to"),
        ...outcome,
      });
    }
    // Une capture, une zone prise, un recrutement, la réparation d'une zone
    // nomment déjà la zone de leur case : pas de sol à ajouter.
    case "capture":
      return say("history.capture", { unit: unitName(event.unit), coordinate: at(event.at), zone: zoneName(event.zone), progress: event.progress, threshold: event.threshold });
    case "taken":
      return t("game.capture.taken", { zone: zoneName(event.zone), coordinate: at(event.at), faction: factionName(event.faction) });
    case "recruit":
      return say("history.recruit", { zone: zoneName(event.zone), coordinate: at(event.at), unit: nameRef(`unit.${event.unit.type}.name`) });
    case "defeat":
      return t("game.defeated", { faction: factionName(event.faction) });
    case "repair":
    case "zoneRepair":
      return say("history.repair", {
        thing: event.kind === "repair" ? placed(event.unit, "at") : t("game.unit_at", { unit: zoneName(event.zone), coordinate: at(event.at) }),
        before: event.before,
        after: event.after,
        cost: event.cost,
      });
    case "resupply":
      return say("history.resupply", { unit: placed(event.unit, "at") });
    case "levelUp":
      return say("history.levelUp", { unit: unitName(event.unit), coordinate: at(event.at), ground: ground("at"), level: event.level });
    case "reveal":
      return say("history.reveal", { unit: placed(event.unit, "at") });
    // Un transport qu'on n'a pas vu : l'unité embarque, ou sort, d'un
    // transport hors de vue.
    case "embark": {
      const params = { unit: unitName(event.unit), at: at(event.at), atGround: ground("at") };
      return event.transport === null
        ? say("history.embark_unseen", params)
        : say("history.embark", { ...params, transport: unitName(event.transport), transportAt: at(event.transportAt), transportGround: ground("transportAt") });
    }
    case "unload": {
      const params = { cargo: unitName(event.cargo), to: at(event.to), toGround: ground("to") };
      return event.unit === null
        ? say("history.unload_unseen", params)
        : say("history.unload", { ...params, unit: unitName(event.unit), at: at(event.at), atGround: ground("at") });
    }
    case "ambush":
    case "block":
      return say(`history.${event.kind}`, { unit: placed(event.unit, "at"), enemy: placed(event.enemy, "enemyAt") });
    default:
      throw new Error(`game-screen : évènement d'historique « ${event.kind} » sans texte.`);
  }
}

// La case où Entrée amène le curseur depuis une entrée de l'historique :
// celle de l'unité qui a agi, là où elle était (l'arrivée d'un
// déplacement), ou celle de la zone. null pour un en-tête ou une
// élimination, qui n'ont pas de case.
function historyCell(event) {
  switch (event.kind) {
    case "move":
      return event.to;
    case "attack":
    case "riposte":
      // Le tireur, s'il a été vu ; sinon sa cible.
      return event.from ?? event.to;
    case "capture":
    case "taken":
    case "recruit":
    case "repair":
    case "zoneRepair":
    case "resupply":
    case "levelUp":
    case "reveal":
    case "ambush":
    case "block":
      return event.at;
    // Le transport, s'il a été vu ; sinon la case où l'unité a embarqué.
    case "embark":
      return event.transportAt ?? event.at;
    // Là où l'unité est apparue.
    case "unload":
      return event.to;
    default:
      return null;
  }
}

// Y a-t-il quelque chose à lire, au-delà des en-têtes ?
function hasHistoryEvents(state) {
  return journalOf(state).some((event) => !HEADER_KINDS.includes(event.kind));
}

// Rendu par une action du menu d'actions qui a ouvert son propre écran
// par-dessus le menu (voir ACTIONS dans makeGameScreen).
const OPENED_SCREEN = Symbol("opened-screen");

// --- L'écran -------------------------------------------------------------------

// `content` : le contenu du jeu (data/content/), passé au core.
// `getSession()` / `setSession(state)` : la partie, possédée par main.js.
// `openPause({ requestEndTurn })` : ouvre le menu pause par-dessus, avec de
// quoi y finir le tour (view/menus/pause-menu.js).
// `endGame()` : quitte la partie gagnée, vers le menu principal.
export function makeGameScreen({ content, getSession, setSession, openPause, endGame }) {
  // La présentation, jamais sauvegardée (voir l'en-tête).
  //   game   : le dernier état posé ou vu par cet écran. Un état différent à
  //            l'entrée veut dire que la partie a été remplacée sous lui
  //            (import) : tout se recalcule.
  //   target : en mode « viser », sinon null :
  //            { kind: "move", unitId, cells } (les cases accessibles,
  //            core/movement.js), { kind: "attack", unitId, targetIds }
  //            (les unités attaquables, core/combat.js), ou { kind:
  //            "unload", unitId, cargoId, cells } (le transport, l'unité à
  //            débarquer et ses cases, core/transport.js/unloadOptions).
  // `cursors` : la case où chaque faction a laissé le curseur à la fin de son
  // tour, et `cursorOwner` celle à qui est le curseur actuel. Chacune
  // retrouve le sien : sous le brouillard, le curseur laissé par l'une
  // trahirait à l'autre où était son unité.
  // `picked` : l'unité en attente que virgule et deux-points ont désignée
  // ({ faction, id, x, y }, sa case quand elle l'a été), où point-virgule
  // amène le curseur ; null en début de tour. Elle peut avoir agi depuis :
  // sa case sert alors de repère pour la suivante.
  const ui = { game: null, cursor: { x: 0, y: 0 }, cursors: {}, cursorOwner: null, target: null, picked: null };

  // Phrase dite UNE fois avant l'annonce d'entrée, puis oubliée : le
  // résultat d'un geste fait depuis un menu qui vient de se refermer, qui
  // serait sinon écrasé par la réannonce de l'écran (doc/accessibility.md/
  // "Parler").
  let notice = null;
  // Ce que fait l'écran à son prochain retour au sommet, AU LIEU de redire
  // la case : le geste choisi dans un menu de choix qui vient de se
  // refermer (voir onBonusAction). null : le retour ordinaire.
  let onReturn = null;
  // Le début d'un tour reste à annoncer, à la prochaine entrée.
  let turnPending = true;
  // Le tour dont l'écran de passage a déjà été franchi (« tour:faction »),
  // pour ne l'ouvrir qu'une fois par tour : refermé, il révèle l'écran, qui
  // annonce alors le tour.
  let handedOver = null;
  // L'historique s'ouvrira de lui-même à la prochaine entrée : un tour
  // vient de commencer, et il y a de quoi lire (préférence
  // historyAtTurnStart).
  let historyPending = false;
  // Le nombre d'entrées de l'écran (onEnter) : revealSelf s'arrête dès que
  // l'écran a été révélé, même s'il vient d'ouvrir l'historique par-dessus.
  let enterCount = 0;

  // Pose un nouvel état de partie, rendu par une transaction.
  function commit(state) {
    setSession(state);
    ui.game = state;
  }

  // Le curseur au début d'un tour : sur la première unité en attente si le
  // joueur l'a choisi (et qu'il y en a une), sinon là où la faction qui joue
  // l'avait laissé à la fin de son tour précédent (le coin A - 1 pour son
  // premier), ramené dans les limites de la carte (une partie importée peut
  // être plus petite).
  function placeCursorForTurn(state) {
    if (ui.cursorOwner !== null) ui.cursors[ui.cursorOwner] = ui.cursor;
    ui.cursor = ui.cursors[state.currentFaction] ?? { x: 0, y: 0 };
    ui.cursorOwner = state.currentFaction;
    ui.picked = null;
    const first = waitingUnits(state)[0];
    if (first && pref("turnStartCursor")) {
      ui.cursor = { x: first.x, y: first.y };
      return;
    }
    ui.cursor = {
      x: Math.min(ui.cursor.x, state.terrain[0].length - 1),
      y: Math.min(ui.cursor.y, state.terrain.length - 1),
    };
  }

  // L'écran redevient le sommet de la pile et s'annonce (onEnter) : en
  // refermant les menus ouverts par-dessus (menu de fin de tour, menu pause),
  // ou tout de suite s'il y est déjà.
  function revealSelf() {
    if (activeScreen() === screen) {
      screen.onEnter();
      return;
    }
    const before = enterCount;
    while (enterCount === before && activeScreen() && activeScreen() !== screen) popScreen();
  }

  // Ce que dit la case du curseur dans le mode courant.
  function currentLine(state) {
    const { x, y } = ui.cursor;
    const base = cellText(state, content, x, y);
    if (!ui.target) return base;
    if (ui.target.kind === "attack") {
      const target = attackTargetAt(state, x, y);
      if (target) return forecastText(state, target);
      return t(isInAttackRange(state, x, y) ? "game.attack.invalid" : "game.attack.out_of_range", { cell: base });
    }
    if (ui.target.kind === "unload") return targetCell(x, y) ? base : t("game.unload.invalid", { cell: base });
    const cell = targetCell(x, y);
    if (!cell) return t("game.target.out_of_range", { cell: base });
    if (cell.cost === 0) return t("game.target.stay", { cell: base });
    return t("game.target.cost", { cell: base, cost: cell.cost });
  }

  // La case accessible (x, y) du déplacement en cours, ou la case de
  // débarquement (x, y), ou null.
  function targetCell(x, y) {
    return ui.target?.cells.find((cell) => cell.x === x && cell.y === y) ?? null;
  }

  // L'unité attaquable en (x, y) de l'attaque en cours, ou null.
  function attackTargetAt(state, x, y) {
    const unit = unitAt(state, content, x, y);
    return unit && ui.target.targetIds.includes(unit.id) ? unit : null;
  }

  // La case de la cible `target` suivie de la prévision du combat : « tank
  // léger vert, forêt, C - 4 : 45 dégâts, riposte 12 ». La prévision est
  // exacte : l'attaque fera ce qu'elle dit. Dite au survol comme dans la
  // liste des cibles.
  function forecastText(state, target) {
    const plan = forecast(state, content, ui.target.unitId, target.id);
    return t("game.attack.forecast", {
      cell: cellText(state, content, target.x, target.y),
      damage: plan.damage,
      lethal: plan.lethal ? "yes" : "no",
      riposte: plan.riposte ? "some" : "none",
      riposteDamage: plan.riposte?.damage ?? 0,
    });
  }

  // La case (x, y) est-elle à la portée des armes de l'unité qui attaque ?
  function isInAttackRange(state, x, y) {
    return inWeaponRange(content, unitById(state, ui.target.unitId), x, y);
  }

  // La case du curseur peut-elle être choisie dans le mode « viser » ?
  function isAimable(state, x, y) {
    return ui.target.kind === "attack" ? attackTargetAt(state, x, y) !== null : targetCell(x, y) !== null;
  }

  // Le menu des actions de l'unité : une entrée par action que le core
  // propose, dans son ordre. « Capturer » dit ce que la capture donnera
  // (« Capturer : 100 sur 200 », « Capturer : prise »). Chaque entrée fait
  // son geste PUIS referme le menu : l'écran révélé annonce alors le
  // résultat (notice), sans être écrasé ; sauf si le geste a ouvert son
  // propre écran par-dessus (la victoire). `menuNotice` : dit avant le titre du menu (« Arrivée en C - 4. »).
  // Sans action à proposer (une unité qui a passé son tour après s'être
  // déplacée) : pas de menu vide, l'écran dit que l'unité n'a plus rien à
  // faire.
  function openActionMenu(unit, actions, menuNotice = null) {
    if (actions.length === 0) {
      const text = t("game.no_action", { unit: unitName(unit), status: unitProgress(unit) });
      announce(menuNotice ? joinSentences(menuNotice, text) : text, { assertive: true });
      return;
    }
    const menu = {
      title: "game.unit_number",
      titleParams: { unit: t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), number: unit.number },
      closable: true,
      notice: menuNotice,
      entries: actions.map((action) => ({
        label: `game.action.${action}`,
        ...(action === "capture" ? { labelParams: captureLabelParams(getSession(), unit.id) } : {}),
        onActivate: () => {
          if (ACTIONS[action](unit.id) !== OPENED_SCREEN) popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // La prévision d'une capture, pour son entrée du menu d'actions.
  function captureLabelParams(state, unitId) {
    const plan = captureForecast(state, content, unitId);
    return { progress: plan.progress, threshold: plan.threshold, complete: plan.complete ? "yes" : "no" };
  }

  // Ce que fait chaque action choisie dans le menu, avant que le menu ne se
  // referme. Une action sans cible joue sa transaction ; une action à cible
  // passe en mode « viser ». Une action qui ouvre son propre écran par-dessus
  // le menu (la victoire) rend OPENED_SCREEN : le menu reste dessous, et
  // revenir au menu principal les refermera tous.
  const ACTIONS = {
    move(unitId) {
      const state = getSession();
      ui.target = { kind: "move", unitId, cells: reachableCells(state, content, unitId) };
      notice = t("game.target.prompt");
    },
    // Le curseur reste sur l'unité qui attaque : le joueur mesure sa zone
    // d'action en s'en éloignant, et Tab liste les cibles. Avec la préférence
    // attackCursorOnTarget, il part sur la première cible, dans l'ordre de
    // lecture, et la prévision s'entend tout de suite.
    attack(unitId) {
      const state = getSession();
      const targets = byReadingOrder(attackTargets(state, content, unitId));
      const unit = unitById(state, unitId);
      ui.target = { kind: "attack", unitId, targetIds: targets.map((target) => target.id) };
      const start = pref("attackCursorOnTarget") ? targets[0] : unit;
      ui.cursor = { x: start.x, y: start.y };
      notice = t("game.attack.prompt");
    },
    // La liste des transports, chacun dit par sa case, au-dessus du menu
    // d'actions : Échap y revient. Toujours, même pour un seul : le joueur
    // entend dans quoi il monte avant de le faire, et un geste qui finit le
    // tour du transport ne se joue pas sans qu'il l'ait choisi.
    embark(unitId) {
      const state = getSession();
      const transports = byReadingOrder(embarkTargets(state, content, unitId).map((id) => unitById(state, id)));
      const menu = {
        title: "game.embark.list.title",
        closable: true,
        entries: transports.map((transport) => ({
          label: "game.entry",
          labelParams: { text: cellText(state, content, transport.x, transport.y) },
          onActivate: () => {
            embark(getSession(), unitId, transport.id);
            revealSelf();
          },
        })),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    // L'unité à débarquer, s'il n'y en a qu'une qui le peut ; sinon la liste
    // des unités à bord qui le peuvent, avec leur intégrité. Puis le mode
    // « viser » sur ses cases de débarquement.
    unload(transportId) {
      const state = getSession();
      const options = unloadOptions(state, content, transportId);
      if (options.length === 1) return aimUnload(state, transportId, options[0]);
      const transport = unitById(state, transportId);
      const menu = {
        title: "game.unload.choose.title",
        closable: true,
        entries: options.map((option) => {
          const carried = transport.cargo.find((unit) => unit.id === option.unitId);
          return {
            label: "game.entry",
            labelParams: { text: withIntegrity(unitName(carried), carried) },
            onActivate: () => {
              aimUnload(getSession(), transportId, option);
              revealSelf();
            },
          };
        }),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    pass(unitId) {
      const state = getSession();
      const result = passUnit(state, unitId);
      if (result.status !== "ok") return refuseUnexpected(result.status);
      commit(result.state);
      notice = t("game.passed", { unit: unitName(unitById(result.state, unitId)) });
    },
    // Le compte rendu : la jauge atteinte (« Capture : 100 sur 200. »), ou la
    // zone prise, nommée d'après son propriétaire d'AVANT (« Ville verte en
    // A - 2 appartient désormais à la faction rouge ! »), puis les factions
    // éliminées. Le curseur, resté sur l'unité, redit ensuite sa case.
    capture(unitId) {
      const state = getSession();
      const unit = unitById(state, unitId);
      const result = captureZone(state, content, unitId);
      if (result.status !== "ok") return refuseUnexpected(result.status);
      commit(result.state);
      playMenuSound("select");
      const { zone } = result;
      let report = result.complete
        ? t("game.capture.taken", { zone: zoneName(zone), coordinate: coordinateOf(state, zone.x, zone.y), faction: t(`faction.${unit.faction}.name`) })
        : t("game.capture.progress", { progress: result.progress, threshold: result.threshold });
      report = withSentence(report, defeatsText(result.defeated));
      if (result.winner !== null) {
        openVictoryMenu(result.state, result.winner, report);
        return OPENED_SCREEN;
      }
      notice = report;
    },
  };

  // L'unité `unitId` embarque dans le transport `transportId`. Le curseur
  // part sur le transport : l'unité n'a plus de case, et la ligne du
  // transport la dit à bord.
  function embark(state, unitId, transportId) {
    const unit = unitById(state, unitId);
    const result = embarkUnit(state, content, unitId, transportId);
    if (result.status !== "ok") return refuseUnexpected(result.status);
    commit(result.state);
    playMenuSound("select");
    const transport = unitById(result.state, transportId);
    ui.cursor = { x: transport.x, y: transport.y };
    notice = t("game.embark.done", { unit: unitName(unit), transport: unitName(transport) });
  }

  // Le mode « viser » d'un débarquement : le curseur reste sur le transport,
  // ses cases de débarquement sont autour, et Tab les liste.
  function aimUnload(state, transportId, option) {
    const transport = unitById(state, transportId);
    const carried = transport.cargo.find((unit) => unit.id === option.unitId);
    ui.target = { kind: "unload", unitId: transportId, cargoId: option.unitId, cells: option.cells };
    ui.cursor = { x: transport.x, y: transport.y };
    notice = t("game.unload.prompt", { unit: unitName(carried) });
  }

  // Un geste proposé par le core et pourtant refusé : un défaut du jeu, pas
  // du joueur. Il l'entend quand même (son de refus), et la console le
  // signale au développeur.
  function refuseUnexpected(status) {
    console.error(`game-screen : geste proposé puis refusé par le core (${status}).`);
    playMenuSound("refusal");
  }

  // --- Touches d'information, dans tous les modes ------------------------------

  // Les touches de la table `info` : la case (Retour arrière), ce qu'elle
  // porte (F, V, A, S, D, L, W, B), le tour (T) et les fonds (R). Sans rien à dire
  // ici : le son de refus seul.
  function onInfoAction(action, state) {
    const { x, y } = ui.cursor;
    const unit = unitAt(state, content, x, y);
    // La zone telle que la faction la connaît ; dans le brouillard, ce qui
    // change sans qu'on le voie (l'intégrité) ne se dit pas.
    const zone = knownZoneAt(state, x, y);
    const zoneInSight = zone && inSight(state, content, x, y) ? zone : null;
    if (action === "weaponsMenu") {
      openWeaponsMenu(unit);
      return;
    }
    if (action === "bonuses" || action === "bonusesMenu") {
      onBonusAction(action, unit, zone);
      return;
    }
    const texts = {
      whereAmI: () => currentLine(state),
      turnInfo: () => turnText(state),
      funds: () => fundsText(state, content),
      faction: () => (unit || zone ? factionInfo(state, unit, zone) : null),
      integrity: () => (unit || zoneInSight ? integrityInfo(content, unit, zoneInSight) : null),
      vision: () => (unit || zone ? visionInfo(state, content, unit, zone) : null),
      ammo: () => ammoInfo(content, unit),
      movement: () => movementInfo(state, content, unit),
      level: () => levelInfo(unit),
      weapons: () => weaponsInfo(content, unit),
    };
    const text = texts[action]();
    if (text === null) {
      playMenuSound("refusal");
      return;
    }
    announce(text, { assertive: true });
  }

  // B et Maj+B (doc/interface.md/"Informations"). Une seule chose sur la
  // case : B dit ses bonus, Maj+B en ouvre le détail. Une unité ET une zone :
  // un menu de choix d'abord ; Entrée sur l'une le referme, puis fait ce que
  // la touche aurait fait sur elle seule. Rien sur la case : le son de refus.
  function onBonusAction(action, unit, zone) {
    const subjects = [];
    if (unit) subjects.push({ unit });
    if (zone) subjects.push({ zone });
    if (subjects.length === 0) {
      playMenuSound("refusal");
      return;
    }
    const act =
      action === "bonuses" ? (subject) => announce(bonusInfo(getSession(), content, subject), { assertive: true }) : (subject) => openBonusMenu(subject);
    if (subjects.length === 1) {
      act(subjects[0]);
      return;
    }
    const menu = {
      title: "game.bonus.choice.title",
      closable: true,
      entries: subjects.map((subject) => ({
        label: "game.bonus.choice.entry",
        labelParams: { name: subjectName(subject) },
        // Le menu se referme, et l'écran de partie, revenu au sommet, fait
        // ce geste AU LIEU de redire la case (voir onReturn).
        onActivate: () => {
          onReturn = () => act(subject);
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Maj+B : le détail des bonus d'une chose de la case, un menu à en-têtes
  // (view/heading-menu.js). Un en-tête par catégorie, avec son total
  // (« Offensif, global : +15 % »), suivi de chacune de ses sources
  // (« Vétérance : +5 % ») ; une catégorie dont les sources s'annulent y
  // reste, à 0. Sans aucun bonus : le son de refus et « Aucun bonus. ».
  function openBonusMenu(subject) {
    const categories = bonusCategories(content, subjectBonuses(getSession(), content, subject));
    if (categories.length === 0) {
      playMenuSound("refusal");
      announce(t("game.bonus.none"), { assertive: true });
      return;
    }
    const entries = [];
    const headings = [];
    for (const category of categories) {
      headings.push(entries.length);
      entries.push({
        label: "game.bonus_menu.heading",
        labelParams: { kind: category.kind, against: againstName(category.against), total: signed(category.total) },
      });
      for (const source of category.sources) {
        entries.push({ label: "game.bonus_menu.source", labelParams: { source: source.source, value: signed(source.value) } });
      }
    }
    const menu = { title: "game.bonus_menu.title", titleParams: { name: subjectName(subject) }, closable: true, entries };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // Maj+W : le détail des armes de l'unité de la case (doc/interface.md/
  // "Informations"). Un en-tête par arme, la principale puis la
  // secondaire, suivi de sa portée, de son tir après un déplacement, de ses
  // dégâts de base contre chaque classe qu'elle peut viser (dans l'ordre du
  // contenu), puis des classes qu'elle ne peut pas viser. Ce qu'une arme
  // coûte en munitions ne se dit pas : l'emplacement le dit déjà
  // (doc/rules.md/"Les unités"). Des lignes en lecture seule ; Échap
  // referme. Sans unité : le son de refus ; sans arme : le refus, et « Aucun
  // armement. ».
  function openWeaponsMenu(unit) {
    if (!unit) {
      playMenuSound("refusal");
      return;
    }
    const weapons = content.units[unit.type].weapons;
    if (WEAPON_SLOTS.every((slot) => !weapons[slot])) {
      playMenuSound("refusal");
      announce(t("game.info.no_weapons"), { assertive: true });
      return;
    }
    const line = (label, labelParams) => ({ label, labelParams });
    const entries = [];
    const headings = [];
    for (const slot of WEAPON_SLOTS) {
      const weapon = weapons[slot];
      if (!weapon) continue;
      headings.push(entries.length);
      entries.push(line("game.weapons_menu.heading", { slot, weapon: nameRef(`weapon.${weapon.id}.name`) }));
      const range = weapon.minRange === 1 ? "simple" : weapon.minRange === weapon.maxRange ? "exact" : "span";
      entries.push(line("game.weapons_menu.range", { range, min: weapon.minRange, max: weapon.maxRange }));
      entries.push(line("game.weapons_menu.after_move", { afterMove: weapon.afterMove ? "yes" : "no" }));
      const classes = Object.keys(content.classes);
      const targets = classes.filter((classId) => (weapon.damage[classId] ?? 0) > 0);
      for (const classId of targets) {
        entries.push(line("game.weapons_menu.damage", { class: nameRef(`class.${classId}.name`), damage: weapon.damage[classId] }));
      }
      const untargetable = classes.filter((classId) => !targets.includes(classId));
      if (untargetable.length > 0) {
        entries.push(line("game.weapons_menu.no_target", { classes: untargetable.map((classId) => t(`class.${classId}.name`)) }));
      }
    }
    const menu = { title: "game.weapons_menu.title", titleParams: { unit: unitName(unit) }, closable: true, entries };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // --- Touches, mode « explorer » --------------------------------------------

  function onMapAction(action, state) {
    if (action === "act") {
      const { x, y } = ui.cursor;
      const unit = unitAt(state, content, x, y);
      if (!unit || unit.faction !== state.currentFaction) {
        // Sa zone de recrutement, libre : le menu de recrutement. Occupée
        // par une unité alliée ou ennemie : le refus, dit.
        const recruitment = recruitOptions(state, content, x, y);
        if (recruitment.status === "ok") {
          openRecruitMenu(state, x, y, recruitment.options);
          return;
        }
        if (recruitment.status === "zone_occupied") {
          playMenuSound("refusal");
          announce(t("game.recruit.occupied"), { assertive: true });
          return;
        }
        // Rien à faire ici (case vide, unité adverse ou alliée) : le son de
        // refus seul, sans un mot. La case vient d'être dite en y arrivant ;
        // la redire ne ferait que couper ce qui se lisait.
        playMenuSound("refusal");
        return;
      }
      const actions = availableActions(state, content, unit.id);
      // Plus rien à faire : le son de refus double la phrase.
      if (actions.length === 0) playMenuSound("refusal");
      openActionMenu(unit, actions);
      return;
    }
    if (action === "previousUnit" || action === "nextUnit") {
      cycleWaitingUnit(state, action === "nextUnit" ? 1 : -1);
      return;
    }
    if (action === "goToUnit") {
      goToPickedUnit(state);
      return;
    }
    if (action === "endTurn") {
      requestEndTurn();
      return;
    }
    // La même sauvegarde que « Sauvegarder » du menu pause, sans quitter la
    // carte : le résultat se dit, le son de sauvegarde (désactivable) ne
    // fait que le doubler.
    if (action === "history") {
      openHistoryMenu(state);
      return;
    }
    if (action === "save") {
      const { success } = saveGame(getSession());
      if (!success) playMenuSound("refusal");
      announce(t(success ? "save.done" : "save.failed"), { assertive: true });
      return;
    }
    if (action === "pause") openPause({ requestEndTurn });
  }

  // Le menu de recrutement de la zone en (x, y), libre et à la faction qui
  // joue : titré de ses fonds, une entrée par type que la zone recrute
  // (core/recruit.js/recruitOptions), avec son coût, et « fonds
  // insuffisants » s'il le faut. Une entrée trop chère reste dans la liste,
  // pour que le joueur sache ce que la zone propose : Entrée y est refusé. Un
  // recrutement referme le menu sur son compte rendu (« Recrutement :
  // infanterie rouge. Fonds de guerre : 450. »), puis la case.
  function openRecruitMenu(state, x, y, options) {
    const faction = state.factions.find((f) => f.id === state.currentFaction);
    const menu = {
      title: "game.recruit.title",
      titleParams: { funds: faction.funds },
      closable: true,
      entries: options.map((option) => ({
        label: "game.recruit.entry",
        labelParams: { unit: nameRef(`unit.${option.type}.name`), cost: option.cost, affordable: option.affordable ? "yes" : "no" },
        onActivate: () => recruit(x, y, option.type),
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  function recruit(x, y, unitType) {
    const result = recruitUnit(getSession(), content, x, y, unitType);
    if (result.status === "insufficient_funds") {
      playMenuSound("refusal");
      announce(t("game.recruit.insufficient_funds"), { assertive: true });
      return;
    }
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    playMenuSound("select");
    const unit = unitById(result.state, result.unitId);
    const { funds } = result.state.factions.find((f) => f.id === unit.faction);
    notice = t("game.recruit.done", { unit: unitName(unit), funds });
    popScreen();
  }

  // Plus aucune unité en attente : le son de refus et la phrase qui le dit.
  // -> vrai s'il n'y en a plus.
  function refuseNoWaitingUnit(waiting) {
    if (waiting.length > 0) return false;
    playMenuSound("refusal");
    announce(t("game.no_waiting_unit"), { assertive: true });
    return true;
  }

  // L'unité désignée (ui.picked), si elle est de la faction qui joue : son
  // repère, la case où elle est encore, ou celle où elle a été désignée
  // (neutralisée depuis). null sinon : le repère est alors le curseur.
  function pickedSpot(state) {
    const picked = ui.picked;
    if (!picked || picked.faction !== state.currentFaction) return null;
    const unit = unitById(state, picked.id);
    return unit ? { x: unit.x, y: unit.y } : { x: picked.x, y: picked.y };
  }

  // L'unité en attente suivante (direction 1) ou précédente (-1) dans
  // `waiting` (non vide), dans l'ordre de lecture, à partir de l'unité
  // désignée, ou du curseur s'il n'y en a pas : la première après, ou la
  // dernière avant ; au bout de la liste, l'autre bout. -> { unit, wrapped }.
  function nextWaitingUnit(state, waiting, direction) {
    const width = state.terrain[0].length;
    const from = pickedSpot(state) ?? ui.cursor;
    const here = from.y * width + from.x;
    const indexOf = (unit) => unit.y * width + unit.x;
    const unit = direction > 0 ? waiting.find((other) => indexOf(other) > here) : waiting.findLast((other) => indexOf(other) < here);
    if (unit) return { unit, wrapped: false };
    return { unit: direction > 0 ? waiting[0] : waiting[waiting.length - 1], wrapped: true };
  }

  function pick(unit) {
    ui.picked = { faction: unit.faction, id: unit.id, x: unit.x, y: unit.y };
  }

  // Virgule et deux-points : désignent l'unité en attente précédente ou
  // suivante et disent sa case, SANS bouger le curseur : on parcourt la
  // liste en gardant sa place sur la carte, et point-virgule y va. Au bout
  // de la liste, elle repart de l'autre bout, avec le son « wrap » et
  // l'étoile, comme un menu qui boucle.
  function cycleWaitingUnit(state, direction) {
    const waiting = waitingUnits(state);
    if (refuseNoWaitingUnit(waiting)) return;
    const { unit, wrapped } = nextWaitingUnit(state, waiting, direction);
    pick(unit);
    const line = cellText(state, content, unit.x, unit.y);
    if (wrapped) {
      playMenuSound("wrap");
      announceMenuLine(line, true);
      return;
    }
    announce(line, { assertive: true });
  }

  // Point-virgule : le curseur sur l'unité désignée, et sa case. Si elle ne
  // peut plus agir (ou qu'aucune ne l'est encore), sur la suivante en
  // attente, qu'elle devient.
  function goToPickedUnit(state) {
    const waiting = waitingUnits(state);
    if (refuseNoWaitingUnit(waiting)) return;
    const picked = pickedSpot(state) && waiting.find((unit) => unit.id === ui.picked.id);
    const unit = picked ?? nextWaitingUnit(state, waiting, 1).unit;
    pick(unit);
    ui.cursor = { x: unit.x, y: unit.y };
    announce(currentLine(state), { assertive: true });
  }

  // --- Touches, mode « viser » -----------------------------------------------

  function onTargetAction(action, state) {
    const { unitId, kind } = ui.target;
    if (action === "cancel") {
      const unit = unitById(state, unitId);
      ui.target = null;
      ui.cursor = { x: unit.x, y: unit.y };
      playMenuSound("cancel");
      const cancelled = t({ attack: "game.attack.cancelled", unload: "game.unload.cancelled", move: "game.move_cancelled" }[kind]);
      announce(joinSentences(cancelled, currentLine(state)), { assertive: true });
      return;
    }
    if (action === "targetList") {
      if (kind === "unload") openUnloadList(state);
      else openTargetList(state);
      return;
    }
    if (action !== "confirm") return;
    if (kind === "attack") confirmAttack(state);
    else if (kind === "unload") confirmUnload(state);
    else confirmMove(state);
  }

  // Entrée sur une case, en visant une destination.
  function confirmMove(state) {
    const { unitId } = ui.target;
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.target.refused"), { assertive: true });
      return;
    }
    ui.target = null;
    const unit = unitById(state, unitId);
    // La case de départ : rester sur place, c'est passer à l'action sans se
    // déplacer (doc/rules.md/"Cases accessibles") ; aucun déplacement n'est
    // joué, et le menu ne propose plus de se déplacer.
    if (cell.cost === 0) {
      playMenuSound("select");
      openActionMenu(unit, availableActions(state, content, unitId).filter((a) => a !== "move"), t("game.stayed"));
      return;
    }
    const result = moveUnit(state, content, unitId, cell.x, cell.y);
    if (result.status !== "ok") {
      ui.target = { kind: "move", unitId, cells: reachableCells(state, content, unitId) };
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    playMenuSound(STOP_SOUNDS[result.stop]);
    // Pas d'annulation (doc/rules.md). Une fois arrivée, l'écran revient en
    // exploration, le curseur sur elle : ce qui s'est passé, puis sa case.
    // Entrée sur elle rouvre le menu de ce qui lui reste à faire : après une
    // interruption, se déplacer encore.
    // Se poser sur la dernière zone de recrutement d'une faction sans unité
    // l'élimine (épuisement) : dit à la suite de l'arrivée, ou la victoire.
    const moved = unitById(result.state, unitId);
    ui.cursor = { x: moved.x, y: moved.y };
    const where = (thing) => coordinateOf(result.state, thing.x, thing.y);
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: where(unit) });
    };
    // Une interruption, une embuscade, un blocage commencent par ce qui les
    // a causés (le repérage, la zone qui barre le chemin, l'unité heurtée),
    // puis où l'unité s'est arrêtée ; une arrivée, par l'arrivée, puis ce
    // qu'elle a repéré en se posant. Puis les unités furtives qu'elle
    // débusque (core/stealth.js).
    const spotted = result.spotted.length > 0 ? t("game.spotted", { units: result.spotted.map(unitHere) }) : null;
    const barred = result.barred && t("game.barred", { zone: zoneName(knownZoneAt(result.state, result.barred.x, result.barred.y)), coordinate: where(result.barred) });
    const struck = result.obstacle !== null ? t(result.stop === "ambushed" ? "game.ambush" : "game.block", { unit: unitHere(result.obstacle) }) : null;
    const coordinate = where(moved);
    const parts = {
      arrived: () => [t("game.moved", { coordinate }), spotted],
      interrupted: () => [spotted, barred, t("game.interrupted", { coordinate })],
      ambushed: () => [spotted, struck, t("game.stopped", { coordinate })],
      blocked: () => [spotted, struck, t("game.stopped", { coordinate })],
    }[result.stop]();
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    const arrival = withSentence([...parts, ...flushed].filter(Boolean).reduce(joinSentences), defeatsText(result.defeated));
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, arrival);
      return;
    }
    announce(joinSentences(arrival, currentLine(result.state)), { assertive: true });
  }

  // Entrée sur une case, en visant une cible : l'attaque si la case porte une
  // cible valide, sinon le refus, qui dit pourquoi.
  function confirmAttack(state) {
    const { x, y } = ui.cursor;
    const target = attackTargetAt(state, x, y);
    if (!target) {
      playMenuSound("refusal");
      announce(t(isInAttackRange(state, x, y) ? "game.attack.refused_invalid" : "game.attack.refused_range"), { assertive: true });
      return;
    }
    performAttack(state, target);
  }

  // La liste des cibles valides (Tab), dans l'ordre de lecture : chacune dit
  // sa case et la prévision, comme au survol, et Entrée l'attaque. Échap
  // revient à la carte, toujours en visant, le curseur où il était.
  function openTargetList(state) {
    const targets = byReadingOrder(ui.target.targetIds.map((id) => unitById(state, id)));
    const menu = {
      title: "game.attack.list.title",
      closable: true,
      entries: targets.map((target) => ({
        // Un texte déjà composé, passé tel quel par un gabarit qui ne fait
        // que le recopier.
        label: "game.attack.list.entry",
        labelParams: { text: forecastText(state, target) },
        onActivate: () => performAttack(getSession(), target),
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // L'attaque est jouée sur `target`, et son compte rendu dit les dégâts
  // reçus de part et d'autre, puis les factions éliminées. Le curseur revient
  // sur la case de l'unité qui a attaqué. Si la faction qui joue a perdu, le
  // tour suivant s'annonce ensuite ; si la partie est gagnée, le menu de
  // victoire s'ouvre (par-dessus la liste des cibles s'il en vient : revenir
  // au menu principal les referme tous).
  function performAttack(state, target) {
    const { unitId } = ui.target;
    const attacker = unitById(state, unitId);
    const result = attackUnit(state, content, unitId, target.id);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = { x: attacker.x, y: attacker.y };
    commit(result.state);
    playMenuSound("select");
    // Les noms d'après l'état d'AVANT : une unité neutralisée n'est plus
    // dans le nouveau.
    let report = t("game.attack.hit", damageParams(target, result.attack));
    if (result.riposte) report = joinSentences(report, t("game.attack.riposte", damageParams(attacker, result.riposte)));
    // La montée de niveau de celle qui a neutralisé l'autre : elle a survécu,
    // donc le nouvel état la nomme.
    if (result.promoted) {
      const promoted = unitById(result.state, result.promoted.unitId);
      report = joinSentences(report, t("game.attack.promoted", { unit: unitName(promoted), level: result.promoted.level }));
    }
    report = withSentence(report, defeatsText(result.defeated));
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return;
    }
    if (result.turnEnded) {
      placeCursorForTurn(result.state);
      turnPending = true;
      historyPending = pref("historyAtTurnStart") && hasHistoryEvents(result.state);
    }
    notice = report;
    revealSelf();
  }

  // Entrée sur une case, en visant où débarquer : le débarquement si c'en est
  // une, sinon le refus.
  function confirmUnload(state) {
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.unload.refused"), { assertive: true });
      return;
    }
    performUnload(state, cell);
  }

  // La liste des cases de débarquement (Tab), dans l'ordre de lecture,
  // chacune dite comme au survol ; Entrée y débarque. Échap revient à la
  // carte, toujours en visant.
  function openUnloadList(state) {
    const menu = {
      title: "game.unload.list.title",
      closable: true,
      entries: byReadingOrder(ui.target.cells).map((cell) => ({
        label: "game.entry",
        labelParams: { text: cellText(state, content, cell.x, cell.y) },
        onActivate: () => performUnload(getSession(), cell),
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Le débarquement est joué en `cell`. Le compte rendu : l'unité débarquée,
  // puis les unités furtives débusquées, par l'arrêt du transport ou par
  // elle ; ou, si la case cachait une unité ennemie, son débusquage puis
  // l'échec (« Débusquage : infanterie verte 1 en C - 9. Débarquement
  // impossible. »), avec le son de refus, comme une embuscade. Le curseur va
  // sur l'unité débarquée, ou, après un échec, revient sur le transport ; le
  // transport a fini son tour dans les deux cas.
  function performUnload(state, cell) {
    const { unitId: transportId, cargoId } = ui.target;
    const transport = unitById(state, transportId);
    const carried = transport.cargo.find((unit) => unit.id === cargoId);
    const result = unloadUnit(state, content, transportId, cargoId, cell.x, cell.y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = result.unloaded ? { x: cell.x, y: cell.y } : { x: transport.x, y: transport.y };
    commit(result.state);
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: coordinateOf(result.state, unit.x, unit.y) });
    };
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    playMenuSound(result.unloaded ? "select" : "refusal");
    const parts = result.unloaded
      ? [t("game.unload.done", { unit: unitName(carried), coordinate: coordinateOf(result.state, cell.x, cell.y) }), ...flushed]
      : [...flushed, t("game.unload.failed")];
    const report = withSentence(parts.reduce(joinSentences), defeatsText(result.defeated));
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return;
    }
    notice = report;
    revealSelf();
  }

  // La partie est gagnée : un menu qui ne se ferme pas, le compte rendu du
  // geste (attaque ou capture) dit avant lui, la victoire en titre (les factions de l'équipe
  // gagnante encore en jeu : une équipe n'est jamais nommée), et une entrée
  // qui ramène au menu principal.
  function openVictoryMenu(state, team, report) {
    const winners = state.factions.filter((faction) => faction.team === team && !faction.defeated);
    const menu = {
      title: "game.victory",
      titleParams: { factions: winners.map((faction) => t(`faction.${faction.id}.name`)) },
      closable: false,
      notice: report,
      entries: [{ label: "game.victory.quit", onActivate: () => endGame() }],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // --- Fin du tour -------------------------------------------------------------

  // Maj+F ou « Finir le tour » du menu pause. Sans unité en attente, ou si le
  // joueur a coupé le menu de fin de tour : le tour se finit tout de suite.
  // Sinon : le menu de fin de tour.
  function requestEndTurn() {
    const waiting = waitingUnits(getSession());
    if (waiting.length === 0 || !pref("endTurnReview")) {
      if (!endTurnNow()) revealSelf();
      return;
    }
    openEndTurnMenu(waiting);
  }

  // Le menu de fin de tour : la question et le nombre d'unités en attente (en
  // lecture seule : le curseur s'y ouvre, un Entrée trop rapide ne fait
  // rien), une entrée par unité en attente, qui referme tout et y mène le
  // curseur, puis « Confirmer la fin de tour ». Les unités y sont nommées
  // sans leur couleur : toutes sont de la faction qui joue.
  function openEndTurnMenu(waiting) {
    const state = getSession();
    const unitEntry = (unit) => ({
      label: "game.end_turn.unit",
      labelParams: {
        unit: withIntegrity(numbered(t(`unit.${unit.type}.name`), unit), unit),
        coordinate: coordinateOf(state, unit.x, unit.y),
        ground: groundText(state, content, unit.x, unit.y),
        status: unitProgress(unit),
      },
      onActivate: () => {
        ui.cursor = { x: unit.x, y: unit.y };
        revealSelf();
      },
    });
    const menu = {
      title: "game.end_turn.title",
      closable: true,
      entries: [
        { label: "game.end_turn.question", labelParams: { count: waiting.length } },
        ...waiting.map(unitEntry),
        {
          label: "game.end_turn.confirm",
          onActivate: () => {
            if (!endTurnNow()) revealSelf();
          },
        },
      ],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Finit le tour ; la prochaine annonce de l'écran dira le nouveau, précédé
  // des factions éliminées au passage (épuisement, vérifié au début du tour).
  // -> vrai si la partie est gagnée : le menu de victoire est alors ouvert,
  // par-dessus les menus d'où la fin de tour a été demandée (revenir au menu
  // principal les referme tous), et l'écran n'a rien à redire.
  function endTurnNow() {
    const result = endTurn(getSession(), content);
    commit(result.state);
    ui.target = null;
    const report = defeatsText(result.defeated);
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return true;
    }
    placeCursorForTurn(result.state);
    turnPending = true;
    historyPending = pref("historyAtTurnStart") && hasHistoryEvents(result.state);
    notice = report;
    return false;
  }

  // L'écran de passage (voir needsHandover) : un menu qui ne se ferme pas,
  // le tour qui commence en titre, sa seule entrée le commence. Refermé, il
  // révèle l'écran de partie, qui annonce alors le tour (et ouvre
  // l'historique s'il y a lieu). `intro` : dit avant le titre.
  function openHandover(state, intro) {
    const menu = {
      title: "game.handover.title",
      titleParams: { faction: t(`faction.${state.currentFaction}.name`) },
      closable: false,
      notice: intro,
      entries: [{ label: "game.handover.start", onActivate: () => popScreen() }],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // --- L'historique ----------------------------------------------------------

  // Le menu de l'historique (core/history.js) : une entrée par évènement,
  // dans l'ordre chronologique, rendue par historyText. Les en-têtes de tour
  // sont des lignes en lecture seule ; Entrée sur un évènement qui a une
  // case referme le menu et y amène le curseur. Tab et Maj+Tab vont à
  // l'en-tête suivant ou précédent (view/heading-menu.js).
  //   notice : dit avant le titre (l'annonce du tour qui commence) ;
  //   atStart : le curseur part de la première entrée (le début de ce qui
  //             s'est passé depuis son tour), sinon de la plus récente.
  function openHistoryMenu(state, { notice: intro = null, atStart = false } = {}) {
    const events = journalOf(state);
    if (events.length === 0) {
      playMenuSound("refusal");
      announce(t("history.empty"), { assertive: true });
      return;
    }
    const headings = events.flatMap((event, i) => (HEADER_KINDS.includes(event.kind) ? [i] : []));
    const menu = {
      title: "history.title",
      closable: true,
      notice: intro,
      cursor: atStart ? 0 : events.length - 1,
      entries: events.map((event) => {
        const cell = historyCell(event);
        const entry = { label: "history.entry", labelParams: { text: historyText(state, event) } };
        if (cell) {
          entry.onActivate = () => {
            ui.cursor = { x: cell.x, y: cell.y };
            revealSelf();
          };
        }
        return entry;
      }),
    };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // --- Le contrat d'écran --------------------------------------------------------

  const screen = {
    // Entrée en jeu, ou retour après un menu refermé : où l'on est, précédé
    // du nouveau tour s'il vient de commencer, et du résultat du dernier
    // geste s'il y en a un.
    onEnter() {
      enterCount += 1;
      const state = getSession();
      if (state !== ui.game) {
        // Première entrée, ou partie remplacée sous l'écran (import) : aucune
        // position à garder, le curseur part du coin.
        ui.game = state;
        ui.target = null;
        ui.cursor = { x: 0, y: 0 };
        ui.cursors = {};
        ui.cursorOwner = null;
        placeCursorForTurn(state);
        turnPending = true;
      }
      // Un tour qui commence sous le brouillard, entre joueurs au clavier :
      // l'écran de passage d'abord, rien d'autre. Le compte rendu du geste
      // qui a fini le tour précédent (ou les éliminations qu'il a causées)
      // se dit avec lui : il est pour le joueur qui passe la main.
      const turnKey = `${state.turn}:${state.currentFaction}`;
      if (turnPending && handedOver !== turnKey && needsHandover(state)) {
        handedOver = turnKey;
        const intro = notice;
        notice = null;
        openHandover(state, intro);
        return;
      }
      // Un tour qui commence, avec de quoi lire : l'historique s'ouvre, précédé
      // de ce que l'écran aurait dit avant la case.
      if (historyPending) {
        historyPending = false;
        const intro = notice ? joinSentences(notice, turnStartText(state)) : turnStartText(state);
        notice = null;
        turnPending = false;
        openHistoryMenu(state, { notice: intro, atStart: true });
        return;
      }
      if (onReturn) {
        const reply = onReturn;
        onReturn = null;
        reply();
        return;
      }
      let text = currentLine(state);
      if (turnPending) text = joinSentences(turnStartText(state), text);
      if (notice) text = joinSentences(notice, text);
      announce(text, { assertive: true });
      notice = null;
      turnPending = false;
    },

    onKeyDown(event) {
      const state = getSession();
      // Les informations d'abord : les mêmes dans tous les modes.
      const info = resolveAction(INFO_BINDINGS, event.key, event.mods);
      if (info) {
        event.preventDefault();
        onInfoAction(info, state);
        return;
      }
      const bindings = !ui.target ? MAP_BINDINGS : { attack: ATTACK_BINDINGS, unload: UNLOAD_BINDINGS, move: TARGET_BINDINGS }[ui.target.kind];
      const action = resolveAction(bindings, event.key, event.mods);
      if (!action) return;
      // Les flèches et l'espace ne doivent jamais faire défiler la page.
      event.preventDefault();

      if (MOVES[action]) {
        const [dx, dy, steps] = MOVES[action];
        // Un saut s'arrête au bord : il avance de ce qu'il peut.
        const clamp = (value, size) => Math.min(Math.max(value, 0), size - 1);
        const x = clamp(ui.cursor.x + dx * steps, state.terrain[0].length);
        const y = clamp(ui.cursor.y + dy * steps, state.terrain.length);
        if (x === ui.cursor.x && y === ui.cursor.y) {
          // Déjà au bord : la butée s'entend ET se lit (étoile), jamais le son seul.
          playMenuSound("block");
          announceMenuLine(currentLine(state), true);
          return;
        }
        ui.cursor = { x, y };
        // Le son de refus double le texte : hors de portée en visant ; en
        // explorant, sur une de ses unités qui ne peut plus agir, ou sur une
        // case dans le brouillard (un son à lui viendra).
        const refused = ui.target
          ? !isAimable(state, x, y)
          : isSpentOwnUnit(state, unitAt(state, content, x, y)) || !inSight(state, content, x, y);
        if (refused) playMenuSound("refusal");
        announce(currentLine(state), { assertive: true });
        return;
      }
      if (ui.target) onTargetAction(action, state);
      else onMapAction(action, state);
    },

    // Aide des touches (lib/help.js) : la table du mode courant ; les touches
    // globales sont ajoutées par main.js.
    helpSections: () => [{ id: !ui.target ? "map" : { attack: "attack", unload: "unload", move: "target" }[ui.target.kind] }, { id: "info" }],

    setNotice(text) {
      notice = text;
    },
  };
  return screen;
}
