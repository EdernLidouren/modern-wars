// LE COMBAT — le calcul d'une attaque et de sa riposte, et les cibles qu'une
// unité peut viser (doc/rules.md/"Combat"). Headless, et sans geste : la
// transaction qui joue une attaque est core/turn.js/attackUnit, avec les
// autres gestes du tour ; ce fichier ne fait que CALCULER, d'après l'état et
// le contenu reçus.
//
// Tout se calcule en entiers (doc/rules.md/"Notes pour le code") : les
// dégâts ne sont arrondis qu'une fois, à la fin, et la prévision dit
// exactement ce que l'attaque fera.

import { unitById, areAllied, groundAt, MAX_INTEGRITY } from "./game.js";
import { WEAPON_SLOTS, bonusAgainst, layerOf } from "./content.js";
import { visibleUnits } from "./visibility.js";
import { RULES } from "../config/rules.js";

// La distance entre deux cases, en nombre de pas orthogonaux : celle des
// portées d'arme.
export function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// La case (x, y) est-elle à la portée d'au moins une arme de `unit`, depuis
// sa case ? La géométrie seule : ni la cible, ni les munitions, ni le
// déplacement ne comptent. Elle dessine la zone d'action de l'unité, que
// l'interface fait sentir en visant (doc/interface.md/"Une cible").
export function inWeaponRange(content, unit, x, y) {
  const range = distance(unit, { x, y });
  return Object.values(content.units[unit.type].weapons).some((weapon) => range >= weapon.minRange && range <= weapon.maxRange);
}

// Les dégâts que `attacker` inflige à `target` avec `weapon`
// (doc/rules.md/"Combat", formule) : dégâts de base × intégrité de
// l'attaquant × (1 + attaque) × (1 − défense), arrondi une seule fois à
// l'entier le plus proche, 0,5 vers le haut.
//   attaque : ses bonus contre la classe de la cible, plus le bonus
//             d'attaque de son niveau (config/rules.js, `levels`) ; le
//             facteur (1 + attaque) ne descend pas sous 0 ;
//   défense : la couverture du sol de la cible, sa zone ou son terrain
//             (unités de surface seulement), plus ses bonus contre la classe
//             de l'attaquant, plus le bonus de défense de son niveau ;
//             bornée de 0 à 100 %.
// Tous les bonus s'ajoutent : une somme d'entiers, positifs ou négatifs.
// Tous les termes sont des pourcentages entiers : le produit se fait sur des
// entiers, divisé une seule fois.
export function damageOf(state, content, attacker, target, weapon) {
  const attackerType = content.units[attacker.type];
  const targetType = content.units[target.type];
  const base = weapon.damage[targetType.class] ?? 0;
  const attack = Math.max(0, 100 + bonusAgainst(attackerType.attackBonus, targetType.class) + RULES.levels[attacker.level].attack);
  const cover = layerOf(content, target.type) === "surface" ? groundAt(state, content, target.x, target.y).cover : 0;
  const defense = Math.min(100, Math.max(0, cover + bonusAgainst(targetType.defenseBonus, attackerType.class) + RULES.levels[target.level].defense));
  const numerator = base * attacker.integrity * attack * (100 - defense);
  const denominator = MAX_INTEGRITY * 100 * 100;
  // Arrondi au plus proche, 0,5 vers le haut, en entiers : floor(n / d + 1/2).
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

// La meilleure arme de `attacker` contre `target`, ou null s'il n'en a aucune
// d'utilisable (doc/rules.md/"Combat", arme utilisable et choix de l'arme).
// -> { slot, weapon, damage }.
//   riposte : la propriété « utilisable après un déplacement » est ignorée.
// Une arme est utilisable si la cible est à portée, que l'arme peut viser sa
// classe (dégâts de base > 0), que l'unité a assez de munitions, et, si elle
// s'est déplacée ce tour, que l'arme tire après un déplacement. La meilleure
// fait le plus de dégâts ; à égalité stricte, celle qui ne coûte pas de
// munitions ; puis l'ordre de WEAPON_SLOTS.
export function bestWeapon(state, content, attacker, target, { riposte = false } = {}) {
  const attackerType = content.units[attacker.type];
  const targetClass = content.units[target.type].class;
  const range = distance(attacker, target);
  let best = null;
  for (const slot of WEAPON_SLOTS) {
    const weapon = attackerType.weapons[slot];
    if (!weapon) continue;
    if (range < weapon.minRange || range > weapon.maxRange) continue;
    if (!((weapon.damage[targetClass] ?? 0) > 0)) continue;
    if (attacker.ammo < weapon.ammoCost) continue;
    if (!riposte && attacker.status === "moved" && !weapon.afterMove) continue;
    const damage = damageOf(state, content, attacker, target, weapon);
    // WEAPON_SLOTS est parcouru dans l'ordre de préférence : une arme
    // suivante ne gagne qu'en faisant strictement mieux.
    const better =
      !best || damage > best.damage || (damage === best.damage && weapon.ammoCost === 0 && best.weapon.ammoCost > 0);
    if (better) best = { slot, weapon, damage };
  }
  return best;
}

// Ce que donnerait l'attaque de `attackerId` sur `targetId`, sans la jouer :
// la prévision que la vue annonce, et que core/turn.js/attackUnit applique
// telle quelle. -> null si l'attaque n'est pas permise (voir canAttack), sinon
//   { slot, damage, lethal, riposte: null | { slot, damage, lethal } }.
//   damage : les dégâts infligés, tels que calculés (ils peuvent dépasser
//            l'intégrité restante) ;
//   lethal : la cible est neutralisée (ses dégâts atteignent son intégrité) ;
//   riposte : null si la cible est neutralisée, ne voit pas l'attaquant, ou
//            n'a aucune arme utilisable contre lui ; sinon sa riposte,
//            calculée avec l'intégrité qui lui RESTE après l'attaque.
export function forecast(state, content, attackerId, targetId) {
  const attacker = unitById(state, attackerId);
  const target = unitById(state, targetId);
  if (!attacker || !target || !canAttack(state, attacker, target)) return null;
  const hit = bestWeapon(state, content, attacker, target);
  if (!hit) return null;
  const lethal = hit.damage >= target.integrity;
  let riposte = null;
  if (!lethal && visibleUnits(state, target.faction).includes(attacker)) {
    const wounded = { ...target, integrity: target.integrity - hit.damage };
    const back = bestWeapon(state, content, wounded, attacker, { riposte: true });
    if (back) riposte = { slot: back.slot, damage: back.damage, lethal: back.damage >= attacker.integrity };
  }
  return { slot: hit.slot, damage: hit.damage, lethal, riposte };
}

// Les unités que `attackerId` peut attaquer maintenant, de sa case, dans
// l'ordre des ids : ennemies, visibles de sa faction, et visées par au moins
// une de ses armes utilisables. [] pour une unité inconnue.
export function attackTargets(state, content, attackerId) {
  const attacker = unitById(state, attackerId);
  if (!attacker) return [];
  return visibleUnits(state, attacker.faction).filter(
    (target) => canAttack(state, attacker, target) && bestWeapon(state, content, attacker, target) !== null
  );
}

// Les conditions d'une attaque qui ne tiennent pas aux armes : la cible est
// ennemie et visible de la faction de l'attaquant. (La furtivité s'ajoutera
// ici.)
function canAttack(state, attacker, target) {
  return !areAllied(state, attacker.faction, target.faction) && visibleUnits(state, attacker.faction).includes(target);
}
