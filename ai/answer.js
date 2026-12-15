// LA RÉPONSE — ce qui manque à une formation contre ce qu'elle a VU
// (doc/ai.md/"La réponse à ce qu'elle a vu"), idée de l'utilisateur : dix
// tanks face à un hélicoptère d'attaque pèsent bien plus que lui, et n'ont
// pourtant rien pour le gérer. La force voulue (ai/assign.js/wantedForce)
// compte des valeurs ; ceci regarde les TYPES, d'après les listes de
// menaces écrites à la main (ai/forces.js/threatLevel), jamais les tables
// de dégâts.
// Les ennemis comptés sont ceux que l'objectif connaît autour de lui : vus,
// ou retenus quelques tours (ai/memory.js). Dans le brouillard, ce n'est
// donc qu'un instantané : une formation au complet contre lui peut l'être à
// tort.

import { canDamage, threatLevel, unitValue } from "./forces.js";
import { TUNING } from "./tuning.js";

// Une unité de type `type` répond-elle à un ennemi de type `foe` ? Elle est
// dans sa liste de menaces, sérieuse ou critique ; pouvoir seulement
// l'égratigner n'est pas une réponse, sauf face à un type dont les listes
// sont vides : personne n'y répondrait jamais.
export function answersTo(content, type, foe) {
  const { critical, serious } = content.units[foe].threats;
  if (critical.length + serious.length === 0) return canDamage(content, type, foe);
  const level = threatLevel(content, type, foe);
  return level === "critical" || level === "serious";
}

// Les ennemis à qui une formation servant `objective` doit répondre : ceux
// qui s'opposent à une capture ou à un siège, la cible d'une destruction et
// ce qui la couvre. Aucun pour les autres sortes (TUNING.answer.kinds) : une
// alerte ou une garde n'attend personne.
function foesOf(objective) {
  if (!TUNING.answer.play || !TUNING.answer.kinds.includes(objective.kind)) return [];
  if (objective.kind === "destroy") return [objective.unit, ...(objective.cover?.units ?? []).map(({ unit }) => unit)];
  return (objective.opposition?.units ?? []).map(({ unit }) => unit);
}

// Ce à quoi les unités `units` d'une formation servant `objective` ne
// savent pas répondre. -> { foes, share } : ces ennemis, et leur part de la
// valeur de tous ceux qu'elle affronte (0 : elle répond à tout, ou n'a
// personne en face).
export function lackOf(content, objective, units) {
  const all = foesOf(objective);
  const total = all.reduce((sum, foe) => sum + unitValue(content, foe), 0);
  const foes = all.filter((foe) => !units.some((unit) => answersTo(content, unit.type, foe.type)));
  return { foes, total, share: total === 0 ? 0 : foes.reduce((sum, foe) => sum + unitValue(content, foe), 0) / total };
}

// La part de la valeur affrontée à laquelle une unité de type `type`
// répondrait, parmi ce qui manque (`lack`, lackOf) : de 0 à `lack.share`.
export function answerShare(content, lack, type) {
  if (lack === undefined || lack.total === 0) return 0;
  return lack.foes.filter((foe) => answersTo(content, type, foe.type)).reduce((sum, foe) => sum + unitValue(content, foe), 0) / lack.total;
}

// Ce manque, une fois une unité de type `type` arrivée.
export function lackWith(content, lack, type) {
  const foes = lack.foes.filter((foe) => !answersTo(content, type, foe.type));
  return { foes, total: lack.total, share: lack.total === 0 ? 0 : foes.reduce((sum, foe) => sum + unitValue(content, foe), 0) / lack.total };
}

// Une formation a-t-elle de la place pour une unité de plus qui réponde à
// ce qui lui manque ? Elle a déjà une force (une tête et une escorte au
// moins), et au plus TUNING.answer.extra membres au-delà de sa taille.
export function wantsAnswer(formation) {
  return (formation.lack?.foes.length ?? 0) > 0 && formation.members.length > 1 && formation.members.length < formation.max + TUNING.answer.extra;
}
