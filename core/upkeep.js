// LE DÉBUT DE TOUR — réparations et réapprovisionnement, après le revenu
// (doc/rules.md/"Déroulement d'un tour" et "Réparation et
// réapprovisionnement"). Headless ; appelé par core/turn.js/passTurn quand
// une faction prend la main. Une partie neuve n'en a pas besoin : tout y est
// neuf.
//
// Tout ne concerne que la faction qui commence son tour, et c'est elle qui
// paie :
//   1. ses unités, dans l'ordre de lecture, posées sur une zone de sa
//      faction ou alliée qui répare leur classe, regagnent de l'intégrité ;
//      juste après chaque transport qui répare son chargement (`repairs`,
//      le porte-avions, le remorqueur), les unités à son bord, dans l'ordre
//      des ids, au même prix que sur une zone ;
//   2. ses zones abîmées, dans l'ordre de lecture, se réparent ;
//   3. ses unités sont réapprovisionnées (munitions au maximum), gratuitement,
//      sur une zone de sa faction ou alliée qui réapprovisionne leur classe,
//      ou à côté d'une unité de sa faction ou alliée qui réapprovisionne
//      leur classe (`resupplies`). Juste après chaque transport, son
//      chargement : une unité à bord est réapprovisionnée à côté d'une
//      source qui réapprovisionne SA classe (une zone sous son transport,
//      qui réapprovisionne aussi la classe du transport, ou une unité
//      adjacente au transport), et par son transport s'il réapprovisionne
//      sa classe. La réparation d'une zone, elle, ne passe pas au
//      chargement (doc/rules.md/"Transport d'unités").
// Une unité alliée posée sur l'une de ses zones attend le début du tour de
// sa propre faction. Chaque réparation et chaque réapprovisionnement fait
// s'inscrit dans l'historique (core/history.js), juste après l'en-tête du
// tour : la vue en tire son résumé.
//
// Une réparation rend `repairAmount` points (sans dépasser 100) par tranches
// de `repairStep` ; chaque tranche, même incomplète, a son prix. Sans assez de
// fonds pour toutes les tranches, autant de tranches que les fonds en paient,
// aucune sans assez pour une seule ; puis l'unité ou la zone suivante, peut-
// être moins chère.

import { zoneAt, areAllied, MAX_INTEGRITY } from "./game.js";
import { record, unitRef, zoneRef, cellOf } from "./history.js";
import { RULES } from "../config/rules.js";

// Le début du tour de `factionId`. -> le nouvel état.
export function startTurnUpkeep(state, content, factionId, rules = RULES) {
  return resupplyUnits(repairZones(repairUnits(state, content, factionId, rules), content, factionId, rules), content, factionId);
}

// L'ordre de lecture : ligne par ligne du nord au sud, d'ouest en est.
function byReadingOrder(things) {
  return [...things].sort((a, b) => a.y - b.y || a.x - b.x);
}

// La zone de la case de `unit`, si elle est de sa faction ou alliée, ou null.
function friendlyZoneUnder(state, unit) {
  const zone = zoneAt(state, unit.x, unit.y);
  return zone && zone.faction !== null && areAllied(state, zone.faction, unit.faction) ? zone : null;
}

// Une réparation de `integrity` à `price` la tranche, avec `funds` :
// -> { after, cost }, ou null si rien n'est réparé (intacte, ou pas de quoi
// payer une tranche).
function repairOf(integrity, price, funds, rules) {
  const amount = Math.min(rules.repairAmount, MAX_INTEGRITY - integrity);
  if (amount <= 0) return null;
  const steps = Math.ceil(amount / rules.repairStep);
  const paid = price === 0 ? steps : Math.min(steps, Math.floor(funds / price));
  if (paid === 0) return null;
  return { after: integrity + Math.min(paid * rules.repairStep, amount), cost: paid * price };
}

// Les fonds de `factionId`, et l'état où ils valent `funds`.
const fundsOf = (state, factionId) => state.factions.find((faction) => faction.id === factionId).funds;
const withFunds = (state, factionId, funds) => ({
  ...state,
  factions: state.factions.map((faction) => (faction.id === factionId ? { ...faction, funds } : faction)),
});

function repairUnits(state, content, factionId, rules) {
  let next = state;
  // Répare `thing` (l'unité `unitId` de la carte, ou l'unité `cargoId` à son
  // bord), si les fonds le permettent, et le raconte à la case `at`.
  const repairOne = (thing, unitId, cargoId, at) => {
    const price = Math.ceil(((content.units[thing.type].cost ?? 0) * rules.repairStepCostPercent) / 100);
    const funds = fundsOf(next, factionId);
    const repair = repairOf(thing.integrity, price, funds, rules);
    if (!repair) return;
    const mended = (other) => ({ ...other, integrity: repair.after });
    next = withFunds(next, factionId, funds - repair.cost);
    next = {
      ...next,
      units: next.units.map((other) => {
        if (other.id !== unitId) return other;
        if (cargoId === null) return mended(other);
        return { ...other, cargo: other.cargo.map((carried) => (carried.id === cargoId ? mended(carried) : carried)) };
      }),
    };
    next = record(next, content, { kind: "repair", unit: unitRef(thing), at, before: thing.integrity, after: repair.after, cost: repair.cost });
  };
  for (const unit of byReadingOrder(state.units.filter((other) => other.faction === factionId))) {
    const zone = friendlyZoneUnder(state, unit);
    const type = content.units[unit.type];
    if (zone && content.zones[zone.type].repairs.includes(type.class)) repairOne(unit, unit.id, null, cellOf(unit));
    // Le chargement d'un transport qui le répare, raconté à sa case.
    if (type.transport?.repairs) for (const carried of unit.cargo) repairOne(carried, unit.id, carried.id, cellOf(unit));
  }
  return next;
}

function repairZones(state, content, factionId, rules) {
  let next = state;
  for (const zone of state.zones.filter((other) => other.faction === factionId)) {
    const funds = fundsOf(next, factionId);
    const repair = repairOf(zone.integrity, content.zones[zone.type].repairCost, funds, rules);
    if (!repair) continue;
    next = withFunds(next, factionId, funds - repair.cost);
    next = { ...next, zones: next.zones.map((other) => (other.x === zone.x && other.y === zone.y ? { ...other, integrity: repair.after } : other)) };
    next = record(next, content, { kind: "zoneRepair", at: cellOf(zone), zone: zoneRef(zone), before: zone.integrity, after: repair.after, cost: repair.cost });
  }
  return next;
}

function resupplyUnits(state, content, factionId) {
  // Les unités qui réapprovisionnent leurs voisines : de sa faction ou
  // alliées.
  const suppliers = state.units.filter((unit) => content.units[unit.type].resupplies.length > 0 && areAllied(state, unit.faction, factionId));
  const classOf = (unit) => content.units[unit.type].class;
  // Une source adjacente à `unit` qui réapprovisionne la classe de `thing`
  // (l'unité elle-même, ou une unité à son bord).
  const besideSupplier = (unit, thing) =>
    suppliers.some((other) => other.id !== unit.id && Math.abs(other.x - unit.x) + Math.abs(other.y - unit.y) === 1 && content.units[other.type].resupplies.includes(classOf(thing)));
  const needs = (unit) => unit.ammo < content.units[unit.type].ammo;
  let next = state;
  // L'unité `unitId` de la carte, ou l'unité `cargoId` à son bord, avec ses
  // munitions au maximum.
  const refill = (unitId, cargoId = null) => {
    const full = (unit) => ({ ...unit, ammo: content.units[unit.type].ammo });
    next = {
      ...next,
      units: next.units.map((unit) => {
        if (unit.id !== unitId) return unit;
        if (cargoId === null) return full(unit);
        return { ...unit, cargo: unit.cargo.map((carried) => (carried.id === cargoId ? full(carried) : carried)) };
      }),
    };
  };
  for (const unit of byReadingOrder(state.units.filter((other) => other.faction === factionId))) {
    const zone = friendlyZoneUnder(state, unit);
    const zoneResupplies = (thing) => zone !== null && content.zones[zone.type].resupplies.includes(classOf(thing));
    if (needs(unit) && (zoneResupplies(unit) || besideSupplier(unit, unit))) {
      refill(unit.id);
      next = record(next, content, { kind: "resupply", unit: unitRef(unit), at: cellOf(unit) });
    }
    // Le chargement, raconté à la case de son transport.
    for (const carried of unit.cargo) {
      if (!needs(carried)) continue;
      const byZone = zoneResupplies(unit) && zoneResupplies(carried);
      const selfSupplied = content.units[unit.type].resupplies.includes(classOf(carried));
      if (!byZone && !besideSupplier(unit, carried) && !selfSupplied) continue;
      refill(unit.id, carried.id);
      next = record(next, content, { kind: "resupply", unit: unitRef(carried), at: cellOf(unit) });
    }
  }
  return next;
}
