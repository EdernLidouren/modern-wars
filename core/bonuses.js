// LES BONUS — d'où viennent les bonus et malus d'une unité ou d'une zone, et ce qu'ils
// font ensemble (doc/rules.md/"Bonus et malus"). Headless.
//
// Une SEULE liste de sources, lue par tous : le calcul des dégâts
// (core/combat.js/damageOf) en fait la somme, et la vue la dit (touches B et
// Maj+B, doc/interface.md/"Informations"). Ce que le joueur entend est donc,
// par construction, ce que le combat applique.
//
// Une source : { source, kind, against, value }
//   source  : d'où elle vient, et l'ordre où elles se listent :
//             training  : la formation, les bonus propres au type d'unité
//                         (`attackBonus`, `defenseBonus` du contenu) ;
//             veterancy : la vétérance, le bonus du niveau de l'unité
//                         (config/rules.js, `levels`) ;
//             zones     : les bonus que sa faction tire des zones qu'elle
//                         contrôle (`factionAttackBonus`,
//                         `factionDefenseBonus` de leur type : la tour de
//                         communication), additionnés zone par zone ;
//             cover     : la couverture du sol de l'unité, sa zone ou son
//                         terrain, pour une unité de surface seulement ;
//             fortification : pour une zone, ses bonus de défense propres
//                         (`defenseBonus` de son type) ;
//   kind    : "attack" (offensif) ou "defense" (défensif) ;
//   against : ALL_CLASSES (contre toute classe) ou un identifiant de classe ;
//   value   : un pourcentage entier, négatif pour un malus, jamais 0 (une
//             source nulle ne compte pas, et ne se dit pas).
// Une source de plus (commandement, effets...) s'ajoute ICI, sans toucher au
// combat ni à la vue.

import { groundAt } from "./game.js";
import { ALL_CLASSES, layerOf } from "./content.js";
import { RULES } from "../config/rules.js";

// Les catégories de bonus, dans l'ordre où elles se disent.
export const BONUS_KINDS = ["attack", "defense"];

// Les sources de bonus de `unit`, à sa case : formation, vétérance, zones
// de sa faction, couverture, chacune contre toute classe d'abord, puis dans l'ordre des
// classes du contenu. `withCover` faux : sans la couverture, pour une unité
// sans case (à bord d'un transport), qu'aucun sol ne couvre.
export function unitBonuses(state, content, unit, { withCover = true } = {}, rules = RULES) {
  const type = content.units[unit.type];
  const level = rules.levels[unit.level];
  const sources = [
    ...trainingBonuses(content, "attack", type.attackBonus),
    ...trainingBonuses(content, "defense", type.defenseBonus),
    { source: "veterancy", kind: "attack", against: ALL_CLASSES, value: level.attack },
    { source: "veterancy", kind: "defense", against: ALL_CLASSES, value: level.defense },
    ...factionZoneBonuses(state, content, unit.faction),
  ];
  // Les unités aériennes ne profitent jamais de la couverture
  // (doc/rules.md/"Combat").
  if (withCover && layerOf(content, unit.type) === "surface") {
    sources.push({ source: "cover", kind: "defense", against: ALL_CLASSES, value: groundAt(state, content, unit.x, unit.y).cover });
  }
  return sources.filter((source) => source.value !== 0);
}

// Les sources de bonus d'une zone : ses fortifications, les bonus de défense
// propres à son type (`defenseBonus` du contenu, doc/rules.md/"Les zones"),
// contre toute classe d'abord, puis dans l'ordre des classes du contenu.
// Une zone n'attaque pas, et une zone ciblée n'a pas de couverture.
export function zoneBonuses(content, zone) {
  return trainingBonuses(content, "defense", content.zones[zone.type].defenseBonus)
    .map((source) => ({ ...source, source: "fortification" }))
    .filter((source) => source.value !== 0);
}

// Le total des `sources` d'une catégorie qui valent contre la classe
// `classId` : celles contre toute classe, plus celles contre elle. Une
// somme d'entiers, positifs ou négatifs, sans borne : c'est au calcul qui
// s'en sert de borner son résultat.
export function bonusTotal(sources, kind, classId) {
  return sources
    .filter((source) => source.kind === kind && (source.against === ALL_CLASSES || source.against === classId))
    .reduce((total, source) => total + source.value, 0);
}

// Les `sources` rangées par catégorie, ce que disent B et Maj+B :
// [{ kind, against, total, sources }], dans l'ordre de BONUS_KINDS, puis
// contre toute classe d'abord, puis par classe dans l'ordre du contenu.
// Une catégorie n'y est que si elle a au moins une source ; son total peut
// valoir 0, si ses sources s'annulent.
export function bonusCategories(content, sources) {
  const targets = [ALL_CLASSES, ...Object.keys(content.classes)];
  return BONUS_KINDS.flatMap((kind) =>
    targets.flatMap((against) => {
      const own = sources.filter((source) => source.kind === kind && source.against === against);
      if (own.length === 0) return [];
      return [{ kind, against, total: own.reduce((total, source) => total + source.value, 0), sources: own }];
    })
  );
}

// Les sources que la faction `factionId` tire des zones qu'elle contrôle :
// leurs bonus de faction, additionnés zone par zone (deux tours : deux fois
// le bonus), une source par catégorie et par classe. Une zone à 0
// d'intégrité reste contrôlée, et donne donc son bonus.
function factionZoneBonuses(state, content, factionId) {
  const totals = { attack: {}, defense: {} };
  for (const zone of state.zones) {
    if (zone.faction !== factionId) continue;
    const type = content.zones[zone.type];
    for (const [kind, bonus] of [["attack", type.factionAttackBonus], ["defense", type.factionDefenseBonus]]) {
      for (const [against, value] of Object.entries(bonus)) totals[kind][against] = (totals[kind][against] ?? 0) + value;
    }
  }
  return BONUS_KINDS.flatMap((kind) => trainingBonuses(content, kind, totals[kind]).map((source) => ({ ...source, source: "zones" })));
}

// Les sources de formation d'une catégorie, d'après le bonus du contenu
// ({ all?: n, <classe>?: n }, core/content.js) : contre toute classe
// d'abord, puis dans l'ordre des classes du contenu, quel que soit l'ordre
// des clés dans les données.
function trainingBonuses(content, kind, bonus) {
  return [ALL_CLASSES, ...Object.keys(content.classes)]
    .filter((against) => Object.hasOwn(bonus, against))
    .map((against) => ({ source: "training", kind, against, value: bonus[against] }));
}
