// LE COMBAT — le calcul d'une attaque et de sa riposte, et les cibles qu'une
// unité peut viser, unités et zones (doc/rules.md/"Combat", "Les zones"). Headless, et sans geste : la
// transaction qui joue une attaque est core/turn.js/attackUnit, avec les
// autres gestes du tour ; ce fichier ne fait que CALCULER, d'après l'état et
// le contenu reçus.
//
// Tout se calcule en entiers (doc/rules.md/"Notes pour le code") : les
// dégâts ne sont arrondis qu'une fois, à la fin, et la prévision dit
// exactement ce que l'attaque fera.

import { unitById, areAllied, hasMoved, zoneAt, MAX_INTEGRITY } from "./game.js";
import { WEAPON_SLOTS } from "./content.js";
import { unitBonuses, zoneBonuses, bonusTotal } from "./bonuses.js";
import { visibleUnits, canSee } from "./visibility.js";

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
//   attaque : la somme des bonus offensifs de l'attaquant qui valent contre
//             la classe de la cible ; le facteur (1 + attaque) ne descend
//             pas sous 0 ;
//   défense : la somme des bonus défensifs de la cible qui valent contre la
//             classe de l'attaquant, couverture comprise ; bornée de 0 à
//             100 %.
// Les bonus et leurs sources (formation, vétérance, couverture ;
// fortifications d'une zone) viennent de core/bonuses.js, la même liste que
// le joueur entend (touches B et Maj+B). Tous les termes sont des
// pourcentages entiers : le produit se fait sur des entiers, divisé une
// seule fois.
// `target` : une unité ou une zone (voir isZone), le même calcul : une seule
// recherche (arme, classe de la cible).
export function damageOf(state, content, attacker, target, weapon) {
  const attackerType = content.units[attacker.type];
  const targetClass = classOf(content, target);
  const base = weapon.damage[targetClass] ?? 0;
  const attack = Math.max(0, 100 + bonusTotal(unitBonuses(state, content, attacker), "attack", targetClass));
  const defenses = isZone(target) ? zoneBonuses(content, target) : unitBonuses(state, content, target);
  const defense = Math.min(100, Math.max(0, bonusTotal(defenses, "defense", attackerType.class)));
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
  const targetClass = classOf(content, target);
  const range = distance(attacker, target);
  let best = null;
  for (const slot of WEAPON_SLOTS) {
    const weapon = attackerType.weapons[slot];
    if (!weapon) continue;
    if (range < weapon.minRange || range > weapon.maxRange) continue;
    if (!((weapon.damage[targetClass] ?? 0) > 0)) continue;
    if (attacker.ammo < weapon.ammoCost) continue;
    if (!riposte && hasMoved(attacker) && !weapon.afterMove) continue;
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
  if (!attacker || !target || !canAttack(state, content, attacker, target)) return null;
  const hit = bestWeapon(state, content, attacker, target);
  if (!hit) return null;
  const lethal = hit.damage >= target.integrity;
  let riposte = null;
  // La cible riposte si elle voit l'attaquant : un attaquant furtif au
  // contact est débusqué par son attaque (doc/rules.md), et alors vu.
  const exposed = attacker.hidden && distance(attacker, target) === 1;
  if (!lethal && (exposed || visibleUnits(state, content, target.faction).includes(attacker))) {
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
  return visibleUnits(state, content, attacker.faction).filter(
    (target) => canAttack(state, content, attacker, target) && bestWeapon(state, content, attacker, target) !== null
  );
}

// Les conditions d'une attaque qui ne tiennent pas aux armes : la cible est
// ennemie et visible de la faction de l'attaquant (une unité furtive ne se
// voit pas).
function canAttack(state, content, attacker, target) {
  return !areAllied(state, attacker.faction, target.faction) && visibleUnits(state, content, attacker.faction).includes(target);
}

// --- Attaquer une zone -------------------------------------------------------

// Ce que donnerait l'attaque de `attackerId` sur la zone en (x, y), sans la
// jouer (doc/rules.md/"Les zones", "Combat"), la prévision que la vue
// annonce et que core/turn.js/attackZone applique telle quelle. -> null si
// l'attaque n'est pas permise (voir canAttackZone), sinon
//   { slot, damage, before, after, neutralized }.
//   damage : les dégâts, tels que calculés (ils peuvent dépasser
//            l'intégrité restante) ;
//   before, after : l'intégrité de la zone avant et après, jamais sous 0 ;
//   neutralized : la zone devient neutre, laissée à 0. Jamais un quartier
//            général : il reste à sa faction, à 0, et se capture alors en un
//            tour. Une zone ne riposte pas, et la rendre neutre ne rapporte
//            aucune expérience : l'attaque serait sans risque.
export function zoneForecast(state, content, attackerId, x, y) {
  const attacker = unitById(state, attackerId);
  const zone = zoneAt(state, x, y);
  if (!attacker || !zone || !canAttackZone(state, content, attacker, zone)) return null;
  const hit = bestWeapon(state, content, attacker, zone);
  if (!hit) return null;
  const after = Math.max(0, zone.integrity - hit.damage);
  const neutralized = after === 0 && !content.zones[zone.type].headquarters;
  return { slot: hit.slot, damage: hit.damage, before: zone.integrity, after, neutralized };
}

// Les zones que `attackerId` peut attaquer maintenant, de sa case, dans
// l'ordre de lecture (celui de `state.zones`). [] pour une unité inconnue.
export function attackableZones(state, content, attackerId) {
  return state.zones.filter((zone) => zoneForecast(state, content, attackerId, zone.x, zone.y) !== null);
}

// Les conditions d'une attaque de zone qui ne tiennent pas aux armes : la
// zone est ennemie (une zone neutre ne s'attaque pas), sa case est VUE de la
// faction de l'attaquant (ce qu'elle se rappelle d'une zone dans le
// brouillard ne suffit pas), et aucune unité ennemie qu'elle voit ne s'y
// tient : c'est alors l'unité qu'on vise, qui protège sa zone. Une unité
// furtive cachée sur la zone ne la protège pas : l'attaquant ne la voit pas,
// et son tir touche la zone. Une unité de son camp sur la zone, qui la
// capture par exemple, n'empêche rien.
function canAttackZone(state, content, attacker, zone) {
  if (zone.faction === null || areAllied(state, attacker.faction, zone.faction)) return false;
  if (!canSee(state, content, attacker.faction, zone.x, zone.y)) return false;
  return !visibleUnits(state, content, attacker.faction).some(
    (unit) => unit.x === zone.x && unit.y === zone.y && !areAllied(state, attacker.faction, unit.faction)
  );
}

// Une cible de combat est une zone, et non une unité : seule une unité a un
// id (core/game.js, la forme de l'état).
function isZone(target) {
  return !Object.hasOwn(target, "id");
}

// La classe d'une cible, unité ou zone : ce que regarde la table de dégâts
// d'une arme.
export function classOf(content, target) {
  return isZone(target) ? content.zones[target.type].class : content.units[target.type].class;
}
