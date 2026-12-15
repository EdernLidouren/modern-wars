// LE DÉPLACEMENT — où va une unité ce tour-ci, vers ses buts (ai/assign.js),
// parmi les cases que le core lui ouvre (core/movement.js/reachableCells),
// en se mettant à l'abri autant qu'elle le peut (doc/ai.md/"Le
// déplacement") :
//   1. abîmée (TUNING.shelter.repairBelow), elle va se faire réparer sur une
//      zone libre à sa portée, à elle ou à un allié, qui répare sa classe et
//      ne recrute pas (une zone qui recrute ne se bloque pas) ; sauf une
//      unité qui capture et peut atteindre sa zone ce tour-ci ;
//   1 bis. à court de munitions (ai/supply.js), elle va se réapprovisionner
//      en passant, sur une source à sa portée ce tour-ci, hors d'une zone
//      qui recrute, sous les mêmes exceptions ;
//   2. sinon, parmi les cases d'où il lui reste le moins de chemin jusqu'au
//      plus proche de ses buts (ai/reach.js/goalField), à TUNING.shelter.
//      slack points de mouvement près, elle prend la MOINS EXPOSÉE : ce que
//      les ennemis connus pourront y frapper au prochain tour
//      (ai/attack.js/exposureAt), réduit par le couvert du sol, et plus
//      encore si elle peut s'y cacher. Une case qui ATTEINT un but ne se
//      troque que contre une autre qui l'atteint : une unité qui capture va
//      sur sa zone. Puis le chemin restant, le meilleur couvert (une case
//      qui cache compte TUNING.shelter.hideBonus de plus), le coût, l'ordre
//      de lecture.
// Elle ne finit jamais sur une zone qui recrute, à elle ou à un allié, même
// si c'est un but (ai/clear.js) : la zone ne pourrait plus recruter ; si elle
// y est, elle en part, quitte à ne pas avancer. Sans but, elle ne bouge que pour être moins exposée qu'où
// elle est. En marche dans une formation (`leash`), elle ne finit pas plus
// près du but de sa formation qu'il n'est permis (ai/turn.js : le pas du
// plus lent) ; elle peut rester où elle est. Une formation qui attend de
// frapper ensemble (`avoid`) ne finit pas à portée de sa cible. Une unité de
// soutien (le rôle "supply") ne finit que sur une case assez sûre
// (TUNING.supply.exposure), sinon la moins exposée.

import { reachableCells } from "../core/movement.js";
import { groundAt } from "../core/game.js";
import { layerOf } from "../core/content.js";
import { distance } from "../core/combat.js";
import { goalField } from "./reach.js";
import { exposureAt } from "./attack.js";
import { TUNING } from "./tuning.js";
import { supplyNeed, supplyCells } from "./supply.js";
import { unitValue } from "./forces.js";
import { clearCells } from "./clear.js";

// La case où `unit` (à la faction qui joue) devrait aller vers `goals`,
// d'après la perception `view` (ai/perception.js), ou null : déjà au mieux.
// `role` : son rôle (ai/assign.js) ; `leash` : { to, min }, ou null : ne
// pas finir à moins de `min` pas de `to` ; `avoid(cell)` : vrai pour une case
// où ne pas finir, ou null ; `firm` : elle doit tenir son but quel qu'il
// soit (un QG à bloquer, un bouclier, ai/clear.js). -> { x, y, reason } : `reason`
// "repair" (elle va se faire réparer), "resupply" (elle va se
// réapprovisionner, en passant ou de loin), "shelter" (elle a renoncé à la
// case qui avançait le plus, plus exposée), "clear" (elle libère une zone
// qui recrute, sans pouvoir avancer), ou "advance".
export function destinationOf(state, content, unit, planned, view, rules, role = null, leash = null, avoid = null, firm = false) {
  // Les zones à laisser libres ne sont pas des buts : viser les cases autour
  // de son aéroport ne doit pas la poser sur le port d'à côté.
  const clear = clearCells(content, view);
  const isClear = (cell) => clear.has(cell.y * view.width + cell.x);
  const exempt = firm || role === "resupply" || !TUNING.clearZones;
  const goals = exempt ? planned : planned.filter((goal) => !isClear(goal));
  const cells = reachableCells(state, content, unit.id, rules);
  const here = cells.find((cell) => cell.x === unit.x && cell.y === unit.y) ?? { x: unit.x, y: unit.y, cost: 0 };
  const field = goals.length > 0 ? goalField(state, content, unit, goals, unit.faction, rules) : null;
  const remaining = (cell) => (field === null ? 0 : field.points[cell.y * field.width + cell.x]);
  const assess = (cell) => shelterOf(state, content, view, cell, unit.type);
  const result = (cell, reason) => (cell.x === unit.x && cell.y === unit.y ? null : { x: cell.x, y: cell.y, reason });

  // 1. Se faire réparer.
  const capturing = (role === "capture" || role === "sneak" || role === "seize" || role === "assault") && cells.some((cell) => remaining(cell) === 0);
  // En alerte rouge, elle fonce : ni réparation, ni abri.
  const rushing = role === "red";
  if (!capturing && !rushing) {
    const repairs = repairCells(state, content, view, unit, cells, rules);
    if (repairs.length > 0) {
      const best = repairs.map((cell) => ({ cell, ...assess(cell) })).sort((a, b) => a.risk - b.risk || a.cell.cost - b.cell.cost || order(a.cell, b.cell))[0];
      return result(best.cell, "repair");
    }
    // 1 bis. Se réapprovisionner en passant : à court de munitions (ai/
    // supply.js), sur une source à sa portée ce tour-ci, hors d'une zone qui
    // recrute ; la moins exposée, puis celle qui la laisse le plus près de
    // ses buts (sans reculer quand elle peut l'éviter). Celle qui y va de loin (le rôle
    // "resupply") a ses sources pour buts, et y va par l'étape 2.
    if (role !== "resupply" && supplyNeed(content, unit) !== null) {
      const own = state.units.filter((other) => other.faction === unit.faction);
      const sources = new Set(supplyCells(content, view, unit, own).filter((cell) => !cell.recruits).map((cell) => cell.y * view.width + cell.x));
      const supplies = cells.filter((cell) => sources.has(cell.y * view.width + cell.x));
      if (supplies.length > 0) {
        const best = supplies
          .map((cell) => ({ cell, left: remaining(cell), ...assess(cell) }))
          .sort((a, b) => a.risk - b.risk || a.left - b.left || a.cell.cost - b.cell.cost || order(a.cell, b.cell))[0];
        return result(best.cell, "resupply");
      }
    }
  }

  // 2. Avancer à l'abri, hors de ses zones qui recrutent (sauf un but).
  if (field !== null && remaining(here) === 0) return null;
  const blocks = (cell) => isClear(cell) && !(field !== null && remaining(cell) === 0);
  const held = (cell) =>
    !(cell.x === unit.x && cell.y === unit.y) && ((leash !== null && distance(cell, leash.to) < leash.min) || (avoid !== null && avoid(cell)));
  let open = cells.filter((cell) => remaining(cell) !== Infinity && !blocks(cell) && !held(cell));
  if (open.length === 0) {
    // Rien où avancer (ses buts sont hors d'atteinte, sa formation la
    // retient) : elle reste, sauf sur une zone à laisser libre, qu'elle
    // quitte pour la case la moins exposée.
    if (!TUNING.clearZones || !blocks(here)) return null;
    const exits = cells.filter((cell) => !isClear(cell)).map((cell) => ({ cell, ...assess(cell) }));
    exits.sort((a, b) => a.risk - b.risk || b.quality - a.quality || a.cell.cost - b.cell.cost || order(a.cell, b.cell));
    return exits.length === 0 ? null : result(exits[0].cell, "clear");
  }
  // Une unité de soutien (le génie) ne finit pas où les ennemis qui peuvent
  // la frapper au prochain tour pèsent plus de TUNING.supply.exposure fois
  // sa valeur ; sans case assez sûre, la moins exposée. Elle ne se bat pas :
  // la perdre coûte, et les unités à court viennent aussi à elle.
  if (role === "supply") {
    const limit = TUNING.supply.exposure * unitValue(content, unit);
    const rated = open.map((cell) => ({ cell, risk: assess(cell).risk }));
    const safe = rated.filter(({ risk }) => risk <= limit);
    open = (safe.length > 0 ? safe : [rated.sort((a, b) => a.risk - b.risk || order(a.cell, b.cell))[0]]).map(({ cell }) => cell);
  }
  const least = Math.min(...open.map(remaining));
  const candidates = least === 0 ? open.filter((cell) => remaining(cell) === 0) : open.filter((cell) => remaining(cell) <= least + TUNING.shelter.slack);
  // Sans but, ou sans case qui la rapproche : rester est permis, sauf pour
  // qui peut atteindre son but et doit le tenir, ou y capturer
  // (TUNING.shelter.seize) : à une case de sa ville, un capteur préférait
  // l'abri à la prise, et ne la prenait jamais tant qu'elle était sous le feu.
  const bound = firm || (TUNING.shelter.seize && capturing);
  if (!(bound && least === 0) && (field === null || remaining(here) <= least + TUNING.shelter.slack) && !blocks(here) && !candidates.includes(here) && (role !== "supply" || open.includes(here))) candidates.push(here);
  const options = candidates.map((cell) => ({ cell, left: remaining(cell), ...assess(cell) }));
  options.sort((a, b) => (rushing ? a.left - b.left : 0) || a.risk - b.risk || a.left - b.left || b.quality - a.quality || a.cell.cost - b.cell.cost || order(a.cell, b.cell));
  const best = options[0];
  // La case qui avançait le plus (le moins de chemin, puis le moins cher) :
  // si on l'a quittée pour une plus sûre, le journal le dira.
  const fastest = options.filter((option) => option.left === least).sort((a, b) => a.cell.cost - b.cell.cost || order(a.cell, b.cell))[0];
  const reason = fastest !== undefined && fastest !== best && fastest.risk > best.risk ? "shelter" : role === "resupply" ? "resupply" : "advance";
  return result(best.cell, reason);
}

// L'abri qu'offre `cell` à une unité de type `unitType` :
//   risk    : son exposition (ai/attack.js/exposureAt), réduite par le
//             couvert du sol, et à TUNING.shelter.hidden si elle peut s'y
//             cacher ;
//   quality : le couvert du sol, plus TUNING.shelter.hideBonus si elle
//             peut s'y cacher ;
//   hides   : peut-elle s'y cacher ?
export function shelterOf(state, content, view, cell, unitType) {
  const cover = groundAt(state, content, cell.x, cell.y).cover ?? 0;
  const hides = couldHide(state, content, view, cell, unitType);
  const exposure = exposureAt(content, view, state, cell, unitType);
  return {
    risk: exposure * (1 - cover / 100) * (hides ? TUNING.shelter.hidden : 1),
    quality: cover + (hides ? TUNING.shelter.hideBonus : 0),
    hides,
  };
}

// Une unité de type `unitType` pourrait-elle se cacher en `cell`, d'après
// ce que sait sa faction (core/stealth.js/canConceal, sans ce qu'elle ne
// peut pas savoir : ce que voit l'ennemi) ? Le brouillard, une unité de
// surface qui ne plonge pas, un sol qui cache, et aucun ennemi connu ni
// aucune zone ennemie sur la case ou à côté.
function couldHide(state, content, view, cell, unitType) {
  if (!state.fog || content.units[unitType].dives || layerOf(content, unitType) !== "surface") return false;
  if (!groundAt(state, content, cell.x, cell.y).conceals) return false;
  const near = (thing) => distance(thing, cell) <= 1;
  if (view.known.some(near)) return false;
  return !view.zones.some(({ zone, side }) => side === "enemy" && near(zone));
}

// Les cases de `cells` où `unit` irait se faire réparer : abîmée
// (TUNING.shelter.repairBelow au plus), sa faction de quoi payer une
// tranche, une zone à elle ou à un allié qui répare sa classe et ne recrute
// pas. Les cases que le core lui ouvre sont libres (la sienne comprise).
function repairCells(state, content, view, unit, cells, rules) {
  if (unit.integrity > TUNING.shelter.repairBelow) return [];
  const type = content.units[unit.type];
  const price = Math.ceil(((type.cost ?? 0) * rules.repairStepCostPercent) / 100);
  if (state.factions.find((faction) => faction.id === unit.faction).funds < price) return [];
  const repairing = new Set(
    view.zones
      .filter(({ zone, side }) => (side === "mine" || side === "allied") && content.zones[zone.type].repairs.includes(type.class) && content.zones[zone.type].recruits.length === 0)
      .map(({ zone }) => zone.y * view.width + zone.x)
  );
  return cells.filter((cell) => repairing.has(cell.y * view.width + cell.x));
}

// L'ordre de lecture.
function order(a, b) {
  return a.y - b.y || a.x - b.x;
}
