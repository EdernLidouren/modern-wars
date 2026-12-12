// LES FORCES — ce que vaut une unité, et ce que pèse une unité face à une
// autre (doc/ai.md/"Ce qu'elle sait des unités"). La valeur est le coût de
// l'unité à son intégrité : un tank à 30 % pèse moins qu'une infanterie
// neuve. Le poids d'une menace vient des listes écrites à la main
// (`threats`), jamais des tables de dégâts : un jugement de joueur.

import { TUNING } from "./tuning.js";
import { WEAPON_SLOTS } from "../core/content.js";
import { strikeTurns } from "./reach.js";

// Les groupes de chaque type, d'après TUNING.recruit.groups (le tableau
// général : le recrutement, les modèles de formation), refaits quand le
// tableau change : tools/ai-duel.js en pose un autre le temps d'un tour, ou
// une seule de ses listes (`--old recruit.groups.support=[]`), d'où la
// comparaison liste par liste, et pas seulement du tableau.
let groupsRead = [];
let groupsOfType = new Map();

// Les groupes d'un type d'unité, dans l'ordre du tableau : un type peut en
// avoir plusieurs (l'antichar est de la base et du tir indirect) ; aucun
// s'il n'est jamais recruté.
export function groupsOf(type) {
  const entries = Object.entries(TUNING.recruit.groups);
  if (entries.length !== groupsRead.length || entries.some(([group, types], i) => groupsRead[i][0] !== group || groupsRead[i][1] !== types)) {
    groupsRead = entries;
    groupsOfType = new Map();
    for (const [group, types] of entries) {
      for (const member of types) groupsOfType.set(member, [...(groupsOfType.get(member) ?? []), group]);
    }
  }
  return groupsOfType.get(type) ?? [];
}

// La valeur de `unit` : son coût, à proportion de son intégrité ; 0 pour une
// unité sans coût.
export function unitValue(content, unit) {
  return ((content.units[unit.type].cost ?? 0) * unit.integrity) / 100;
}

// Une unité de type `attackerType` peut-elle blesser une unité de type
// `victimType` ? Une de ses armes lui fait des dégâts, munitions mises à
// part.
export function canDamage(content, attackerType, victimType) {
  const victimClass = content.units[victimType].class;
  const weapons = content.units[attackerType].weapons;
  return WEAPON_SLOTS.some((slot) => (weapons[slot]?.damage[victimClass] ?? 0) > 0);
}

// Ce que représente `attackerType` pour `victimType`, d'après la liste de
// menaces de la victime : "critical", "serious", "normal" (il peut la
// blesser, sans être dans sa liste) ou "none".
export function threatLevel(content, attackerType, victimType) {
  const { threats } = content.units[victimType];
  if (threats.critical.includes(attackerType)) return "critical";
  if (threats.serious.includes(attackerType)) return "serious";
  return canDamage(content, attackerType, victimType) ? "normal" : "none";
}

// Le poids de cette menace (TUNING.threat).
export function threatFactor(content, attackerType, victimType) {
  return TUNING.threat[threatLevel(content, attackerType, victimType)];
}

// Ce que craint chacune de mes unités : les unités ennemies connues (vues ou
// retenues) qui peuvent la frapper d'ici TUNING.horizon tours, d'après la
// perception
// (ai/perception.js). -> [{ unit, danger, threats: [{ unit, level, turns }] }],
// seulement les unités menacées, de la plus en danger à la moins (puis par
// id) ; `danger` : la somme des valeurs ennemies, pesées par la menace et
// divisées par les tours ; `threats` des pires aux moindres, puis des plus
// proches aux plus lointaines, puis par id.
export function dangersOf(content, view) {
  const levels = ["critical", "serious", "normal"];
  const dangers = [];
  for (const unit of view.units) {
    const threats = [];
    let danger = 0;
    for (const enemy of view.known) {
      const level = threatLevel(content, enemy.type, unit.type);
      if (level === "none") continue;
      const turns = strikeTurns(content, view.fields.get(enemy.id), unit.x, unit.y, unit.type, view.factionId);
      if (turns > TUNING.horizon) continue;
      danger += (unitValue(content, enemy) * TUNING.threat[level]) / turns;
      threats.push({ unit: enemy, level, turns });
    }
    if (threats.length === 0) continue;
    threats.sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level) || a.turns - b.turns || a.unit.id - b.unit.id);
    dangers.push({ unit, danger, threats });
  }
  return dangers.sort((a, b) => b.danger - a.danger || a.unit.id - b.unit.id);
}

// Le bilan d'un ensemble d'unités : leur nombre, leur valeur totale, et la
// valeur par famille de locomotion (land, air, naval...), dans l'ordre où
// les familles apparaissent.
export function forceSummary(content, units) {
  const byFamily = {};
  let value = 0;
  for (const unit of units) {
    const worth = unitValue(content, unit);
    const family = content.locomotions[content.units[unit.type].locomotion].family;
    byFamily[family] = (byFamily[family] ?? 0) + worth;
    value += worth;
  }
  return { count: units.length, value, byFamily };
}
