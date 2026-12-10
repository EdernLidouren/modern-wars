// LES INFORMATIONS D'UNE CASE — ce que disent les touches d'information
// (table `info`, view/input.js) sur une case : la faction, l'intégrité, les
// munitions, la vision, le mouvement, le niveau, les armes, et les bonus (B,
// Maj+B). Des fonctions pures, appelées par l'écran de partie
// (view/game-screen.js), qui joue le son de refus quand l'une rend null.

import { joinSentences } from "../lib/announce.js";
import { t, nameRef } from "../data/i18n/index.js";
import { areAllied } from "../core/game.js";
import { RULES } from "../config/rules.js";
import { WEAPON_SLOTS, ALL_CLASSES } from "../core/content.js";
import { unitBonuses, zoneBonuses, bonusCategories, BONUS_KINDS } from "../core/bonuses.js";
import { unitVision, zoneVision, groundVisionBonus } from "../core/visibility.js";
import { movementLeft } from "../core/movement.js";
import { unitName, unitProgress, zoneName, withSentence } from "./game-texts.js";

// La relation d'une faction à celle qui joue : la sienne, une alliée, une
// ennemie. Le clavier est celui de la faction qui joue.
function relationOf(state, factionId) {
  if (factionId === state.currentFaction) return "own";
  return areAllied(state, factionId, state.currentFaction) ? "ally" : "enemy";
}

// F : « Faction verte, ennemie. », « Sans faction. » pour une zone neutre ;
// l'unité d'abord, puis la zone si elle n'est pas de la même faction :
// « Faction rouge, à vos ordres. Ville : sans faction. »
export function factionInfo(state, unit, zone) {
  const of = (factionId) => ({ faction: t(`faction.${factionId}.name`), relation: relationOf(state, factionId) });
  const zonePart = (key) => (zone.faction === null ? t(`${key}_none`, { zone: nameRef(`zone.${zone.type}.name`) }) : t(key, { zone: nameRef(`zone.${zone.type}.name`), ...of(zone.faction) }));
  if (!unit) return zone.faction === null ? t("game.info.faction_none") : t("game.info.faction", of(zone.faction));
  const text = t("game.info.faction", of(unit.faction));
  return zone && zone.faction !== unit.faction ? joinSentences(text, zonePart("game.info.zone_faction")) : text;
}

// V : l'intégrité, et la classe de l'unité, qui décide des dégâts qu'elle
// reçoit. Unité et zone : chacune nommée, l'unité par son seul type (la case
// l'a déjà nommée en entier), la zone par sa couleur, comme sur la case.
export function integrityInfo(content, unit, zone) {
  const zoneClass = zone && nameRef(`class.${content.zones[zone.type].class}.name`);
  if (!unit) return t("game.info.integrity_zone", { integrity: zone.integrity, class: zoneClass });
  const unitClass = nameRef(`class.${content.units[unit.type].class}.name`);
  if (!zone) return t("game.info.integrity_unit", { integrity: unit.integrity, class: unitClass });
  return t("game.info.integrity_both", {
    unit: nameRef(`unit.${unit.type}.name`),
    unitIntegrity: unit.integrity,
    class: unitClass,
    zone: zoneName(zone),
    zoneIntegrity: zone.integrity,
    zoneClass,
  });
}

// A : « 2 sur 3 munitions. » ; « Aucune munition particulière. » pour une
// unité sans réserve (« aucune munition » laisserait croire à une réserve
// vide). Une zone n'en a pas.
export function ammoInfo(content, unit) {
  if (!unit) return null;
  const max = content.units[unit.type].ammo;
  return max === 0 ? t("game.info.no_ammo") : t("game.info.ammo", { ammo: unit.ammo, max });
}

// S : le champ de vision, de l'unité, de la zone, ou des deux, tel que le
// core le calcule (core/visibility.js). Celui d'une unité dit la part que
// lui donne le sol de sa case : « Vision 4, dont 2 du terrain. »
export function visionInfo(state, content, unit, zone) {
  if (!unit) return t("game.info.vision", { vision: zoneVision(state, content, zone) });
  const ownVision = unitVision(state, content, unit);
  const bonus = groundVisionBonus(state, content, unit);
  if (!zone) return bonus > 0 ? t("game.info.vision_ground", { vision: ownVision, bonus }) : t("game.info.vision", { vision: ownVision });
  return t("game.info.vision_both", { unit: nameRef(`unit.${unit.type}.name`), unitVision: ownVision, zone: zoneName(zone), zoneVision: zoneVision(state, content, zone) });
}

// D : « 3 sur 7 mouvement, chenilles, déplacement possible. » Le mouvement
// restant vient du core (core/movement.js/movementLeft). Le statut ne se dit
// que pour une unité de la faction qui joue (voir cellText).
export function movementInfo(state, content, unit) {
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
export function levelInfo(unit) {
  if (!unit) return null;
  if (unit.level === RULES.levels.length - 1) return t("game.info.level_max", { level: unit.level });
  return t("game.info.level", { level: unit.level, experience: unit.experience, next: unit.level + 1 });
}

// W : l'arme principale, puis la secondaire, chacune avec sa portée, ou son
// absence ; « Aucun armement. » sans aucune arme. Une portée minimale de 1 se
// tait (« portée 3 ») ; sinon « portée 2 à 4 », ou « portée 2 exactement ».
export function weaponsInfo(content, unit) {
  if (!unit) return null;
  return weaponLines(content, unit.type).reduce(withSentence, null);
}

// Les phrases de W pour un type d'unité, une par emplacement (« Aucune arme
// secondaire. » comprise), ou la seule « Aucun armement. ». Aussi lues ligne
// à ligne par les fiches (view/sheets.js).
export function weaponLines(content, unitType) {
  const weapons = content.units[unitType].weapons;
  if (WEAPON_SLOTS.every((slot) => !weapons[slot])) return [t("game.info.no_weapons")];
  const MISSING = { primary: "game.info.no_primary", secondary: "game.info.no_secondary" };
  return WEAPON_SLOTS.map((slot) => {
    const weapon = weapons[slot];
    if (!weapon) return t(MISSING[slot]);
    const range = weapon.minRange === 1 ? "simple" : weapon.minRange === weapon.maxRange ? "exact" : "span";
    return t("game.info.weapon", { weapon: nameRef(`weapon.${weapon.id}.name`), range, min: weapon.minRange, max: weapon.maxRange });
  });
}



// Ce dont B, Maj+B et les fiches parlent : { unit, aboard? } ou { zone }.
// `aboard` : une unité à bord d'un transport, sans case à elle.

// Ses sources de bonus (core/bonuses.js), celles que le combat additionne.
// Une unité à bord ne prend la couverture d'aucun sol : ses bonus sont ses
// seuls bonus propres (entraînement, vétérance).
export function subjectBonuses(state, content, subject) {
  if (subject.zone) return zoneBonuses(content, subject.zone);
  if (subject.aboard) return unitBonuses(state, content, subject.unit, { withCover: false });
  return unitBonuses(state, content, subject.unit);
}

// Son nom, comme sur la case.
export function subjectName(subject) {
  return subject.unit ? unitName(subject.unit) : zoneName(subject.zone);
}

// Contre quoi vaut une catégorie : « global », ou le nom d'une classe.
export function againstName(against) {
  return against === ALL_CLASSES ? t("game.bonus.all") : t(`class.${against}.name`);
}

// Un pourcentage signé : « +10 », « −10 », « 0 ». Le vrai signe moins
// (U+2212), collé au nombre : le lecteur d'écran et le braille le lisent
// « moins », là où le trait d'union se tait ou se lit « tiret ».
const MINUS_SIGN = String.fromCharCode(0x2212);

export function signed(value) {
  if (value === 0) return "0";
  return value > 0 ? `+${value}` : `${MINUS_SIGN}${-value}`;
}

// B : le total de chaque catégorie, sans celles qui font 0, offensif puis
// défensif : « Offensif : global +10 %, tank +20 %. Défensif : global
// +5 %. » ; « Aucun bonus. » sans rien à dire.
export function bonusInfo(state, content, subject) {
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
