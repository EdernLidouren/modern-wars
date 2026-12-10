// LES FICHES — tout ce qu'on peut savoir d'une chose, une information par
// ligne, dans un menu simple (Espace, doc/interface.md/"Les fiches") : une
// unité, une zone, un terrain, ou un type d'unité qu'on peut recruter. Des
// fonctions pures, qui rendent { title, lines } ; l'écran de partie en fait
// le menu (view/game-screen.js).
//
// Une fiche ne dit que ce que la faction qui joue sait, sous les mêmes
// règles que les touches d'information (view/info-texts.js) : le chargement
// d'un transport ennemi ne se dit pas, ni l'intégrité ou la jauge de
// capture d'une zone dans le brouillard.
//
// La première ligne est la description du type (`unit.<id>.description`,
// `zone.<id>.description`, `terrain.<id>.description`) : ce qu'est la chose,
// avant ce qu'elle vaut. Le joueur qui la connaît passe à la suite.

import { t, nameRef } from "../data/i18n/index.js";
import { areAllied, captureThreshold } from "../core/game.js";
import { recruitPrice, THREAT_LEVELS } from "../core/content.js";
import { factionInfo, integrityInfo, ammoInfo, visionInfo, movementInfo, levelInfo, weaponLines, bonusInfo } from "./info-texts.js";
import { unitName, withIntegrity, zoneName, knownZoneAt, inSight } from "./game-texts.js";

// L'unité `unit`, que la faction qui joue voit, ou qu'elle sait à bord de
// `carrier`. Une unité à bord n'a ni case ni état du tour : son mouvement se
// dit sans ce qu'il en reste, et ses bonus sans couverture, qu'elle ne
// prend d'aucun sol (`aboard`, view/info-texts.js/subjectBonuses).
export function unitSheet(state, content, unit, carrier = null) {
  const type = content.units[unit.type];
  const movement = carrier
    ? t("game.sheet.movement", { movement: type.movement, locomotion: nameRef(`locomotion.${type.locomotion}.name`) })
    : movementInfo(state, content, unit);
  const lines = [
    t(`unit.${unit.type}.description`),
    factionInfo(state, unit, null),
    integrityInfo(content, unit, null),
    ...(carrier ? [t("game.sheet.aboard", { transport: unitName(carrier) })] : []),
    movement,
    visionInfo(state, content, unit, null),
    ammoInfo(content, unit),
    ...(type.materials > 0 ? [t("game.sheet.materials_left", { materials: unit.materials, max: type.materials })] : []),
    levelInfo(unit),
    ...weaponLines(content, unit.type),
    bonusInfo(state, content, { unit, aboard: carrier !== null }),
    ...abilityLines(content, unit.type),
    ...threatLines(content, unit.type),
  ];
  // Ce qu'il porte : à sa faction et à ses alliés seulement.
  if (type.transport && areAllied(state, unit.faction, state.currentFaction)) {
    lines.push(unit.cargo.length > 0 ? t("game.sheet.cargo", { units: unit.cargo.map((carried) => withIntegrity(unitName(carried), carried)) }) : t("game.sheet.no_cargo"));
  }
  if (unit.hidden) lines.push(t("game.sheet.hidden"));
  return { title: withIntegrity(unitName(unit), unit), lines };
}

// Le type d'unité `unitType`, tel qu'on le recrute ou le déploie au prix
// `cost`.
export function typeSheet(content, unitType, cost) {
  const type = content.units[unitType];
  const lines = [
    t(`unit.${unitType}.description`),
    t("game.sheet.price", { cost }),
    t("game.sheet.class", { class: nameRef(`class.${type.class}.name`) }),
    t("game.sheet.movement", { movement: type.movement, locomotion: nameRef(`locomotion.${type.locomotion}.name`) }),
    t("game.info.vision", { vision: type.vision }),
    type.ammo === 0 ? t("game.info.no_ammo") : t("game.sheet.ammo", { ammo: type.ammo }),
    ...(type.materials > 0 ? [t("game.sheet.materials", { materials: type.materials })] : []),
    ...weaponLines(content, unitType),
    ...abilityLines(content, unitType),
    ...threatLines(content, unitType),
  ];
  return { title: t(`unit.${unitType}.name`), lines };
}

// Le sol de la case (x, y) : sa zone, telle que la faction la connaît, ou
// son terrain.
export function groundSheet(state, content, x, y) {
  const zone = knownZoneAt(state, x, y);
  if (!zone) {
    const terrain = state.terrain[y][x];
    return { title: t(`terrain.${terrain}.name`), lines: [t(`terrain.${terrain}.description`), ...groundLines(content, content.terrains[terrain])] };
  }
  const type = content.zones[zone.type];
  const seen = inSight(state, content, x, y);
  const lines = [t(`zone.${zone.type}.description`), factionInfo(state, null, zone)];
  // Ce qui change sans qu'on le voie ne se dit que de ce qu'on voit.
  if (seen) {
    lines.push(integrityInfo(content, null, zone));
    if (zone.capture > 0) lines.push(t("game.capture.progress", { progress: zone.capture, threshold: captureThreshold(zone) }));
  } else {
    lines.push(t("game.sheet.out_of_sight"));
  }
  if (type.headquarters) lines.push(t("game.sheet.headquarters"));
  if (type.production > 0) lines.push(t("game.sheet.production", { production: type.production }));
  if (type.recruits.length > 0) {
    lines.push(t("game.sheet.recruits", { units: type.recruits.map((unitType) => t("game.sheet.recruit_item", { unit: nameRef(`unit.${unitType}.name`), cost: recruitPrice(content, zone.type, unitType) })) }));
  }
  if (type.repairs.length > 0) lines.push(t("game.sheet.repairs", { classes: type.repairs.map((classId) => t(`class.${classId}.name`)) }));
  if (type.resupplies.length > 0) lines.push(t("game.sheet.resupplies", { classes: type.resupplies.map((classId) => t(`class.${classId}.name`)) }));
  if (type.repairCost > 0) lines.push(t("game.sheet.repair_cost", { cost: type.repairCost }));
  lines.push(visionInfo(state, content, null, zone));
  lines.push(bonusInfo(state, content, { zone }));
  lines.push(...groundLines(content, type));
  return { title: seen ? withIntegrity(zoneName(zone), zone) : zoneName(zone), lines };
}

// Ce que fait un sol, zone ou terrain : sa couverture, ce qu'il permet (et
// la vision qu'il donne), ce
// que coûte d'y entrer pour chaque locomotion, et qui ne le peut pas.
function groundLines(content, ground) {
  const locomotions = Object.keys(content.locomotions);
  const name = (id) => t(`locomotion.${id}.name`);
  const lines = [t("game.sheet.cover", { cover: ground.cover })];
  if (ground.conceals) lines.push(t("game.sheet.conceals"));
  if (ground.landing) lines.push(t("game.sheet.landing"));
  const bonuses = Object.entries(ground.visionBonus);
  if (bonuses.length > 0) lines.push(t("game.sheet.vision_bonus", { bonuses: bonuses.map(([classId, bonus]) => t("game.sheet.vision_bonus_item", { class: t(`class.${classId}.name`), bonus })) }));
  const allowed = locomotions.filter((id) => ground.moveCosts[id] !== undefined);
  const blocked = locomotions.filter((id) => ground.moveCosts[id] === undefined);
  if (allowed.length > 0) lines.push(t("game.sheet.move_costs", { costs: allowed.map((id) => t("game.sheet.move_cost", { locomotion: name(id), cost: ground.moveCosts[id] })) }));
  if (blocked.length > 0) lines.push(t("game.sheet.impassable", { locomotions: blocked.map(name) }));
  return lines;
}

// Ce que sait faire un type d'unité au-delà du combat : capturer, éclairer,
// plonger, déployer, réapprovisionner, transporter (et faire décoller,
// réparer son chargement).
function abilityLines(content, unitType) {
  const type = content.units[unitType];
  const lines = [];
  if (type.capture) lines.push(t("game.sheet.captures"));
  if (type.flare) lines.push(t("game.sheet.flare", { range: type.flare.range, radius: type.flare.radius }));
  if (type.dives) lines.push(t("game.sheet.dives"));
  if (type.deploys.length > 0) {
    lines.push(t("game.sheet.deploys", { units: type.deploys.map((id) => t("game.sheet.recruit_item", { unit: nameRef(`unit.${id}.name`), cost: content.units[id].cost })) }));
  }
  if (type.resupplies.length > 0) lines.push(t("game.sheet.resupply", { classes: type.resupplies.map((id) => t(`class.${id}.name`)) }));
  if (type.transport) {
    const { capacity, locomotions, naval, launch, repairs } = type.transport;
    lines.push(t("game.sheet.transport", { capacity, locomotions: locomotions.map((id) => t(`locomotion.${id}.name`)) }));
    if (launch) lines.push(t("game.sheet.launch"));
    if (repairs) lines.push(t("game.sheet.cargo_repairs"));
    if (naval) {
      const named = (table, prefix) => Object.entries(table).filter(([, ground]) => ground.landing).map(([id]) => t(`${prefix}.${id}.name`));
      const landing = [...named(content.terrains, "terrain"), ...named(content.zones, "zone")];
      lines.push(t("game.sheet.naval", { grounds: landing }));
    }
  }
  return lines;
}

// Ce qui menace un type d'unité, écrit à la main dans le contenu
// (`threats`) : une ligne par niveau, sérieux puis critique, s'il en a.
function threatLines(content, unitType) {
  const { threats } = content.units[unitType];
  return THREAT_LEVELS.filter((level) => threats[level].length > 0).map((level) => t(`game.sheet.threats_${level}`, { units: threats[level].map((id) => t(`unit.${id}.name`)) }));
}
