// LES DUOS — de petits modèles de base (idée de l'utilisateur) : peu
// d'unités, pas chères, qui ensemble répondent à presque tout. Essai.

import { turnsAt, turnsNear } from "./reach.js";
import { lackOf, answerShare } from "./answer.js";
import { objectiveKey } from "./memory.js";
import { unitValue } from "./forces.js";
import { escortRank } from "./assign.js";
import { TUNING } from "./tuning.js";

// Les percées du tour : les meilleures captures de zones ennemies qu'on
// nous dispute, chacune avec son capteur et un modèle (TUNING.squads.models)
// trouvé parmi les unités libres. Au plus une pour `per` unités de combat.
// -> [{ objective, lead, escorts, calling }] : `calling`, le duo APPELLE UN
// RENFORT (TUNING.squads.trio, idée de l'utilisateur) : l'opposition pèse
// plus que ses escortes sur place. Il recule à l'abri (ai/assign.js/settle)
// et prend avec lui l'unité libre qui répond le mieux à ce qu'il a vu ; il
// repart quand ses escortes font le poids, et ne renonce qu'après `wait`
// tours d'appel, comptés depuis l'appel et non depuis un ralliement
// d'avant (la mémoire, `calls`).
export function squadsOf(content, view, objectives, free, taken) {
  const { play, models, per, reach } = TUNING.squads;
  if (!play) return [];
  const pool = new Set(free);
  const field = (unit) => view.fields.get(unit.id);
  const previous = view.memory.assignments;
  const fighters = view.units.filter((unit) => !content.units[unit.type].capture).length;
  const stick = (objective) => (view.units.some((unit) => previous[unit.id] === objectiveKey(objective)) ? TUNING.memory.stick : 1);
  const targets = objectives
    .filter((objective) => objective.kind === "capture" && objective.side === "enemy" && objective.score > 0 && !taken(objective))
    .map((objective) => ({ objective, value: objective.score * stick(objective) }))
    .sort((a, b) => b.value - a.value || a.objective.y - b.objective.y || a.objective.x - b.objective.x);
  const squads = [];
  const sound = (unit) => !TUNING.squads.sound || unit.integrity > TUNING.vanguard.mend;
  // Les duos déjà en route d'abord : ils vont au bout, tant que leur
  // capteur et une escorte sont là, et que l'opposition ne les écrase pas.
  if (TUNING.squads.keep) {
    for (const { objective } of targets) {
      const key = objectiveKey(objective);
      const old = [...pool].filter((unit) => previous[unit.id] === key);
      const lead = old.filter((unit) => content.units[unit.type].capture && sound(unit)).sort((a, b) => turnsAt(field(a), objective.x, objective.y) - turnsAt(field(b), objective.x, objective.y) || a.id - b.id)[0];
      const escorts = old.filter((unit) => !content.units[unit.type].capture && escortRank(content, objective, unit.type) >= 0).sort((a, b) => turnsNear(field(a), objective.x, objective.y) - turnsNear(field(b), objective.x, objective.y) || a.id - b.id).slice(0, 3);
      if (lead === undefined || escorts.length === 0) continue;
      const { trio, close, wait, help, drop } = TUNING.squads;
      const value = (units) => units.reduce((sum, unit) => sum + unitValue(content, unit), 0);
      const against = objective.opposition?.force ?? 0;
      const toLead = (unit) => turnsNear(field(unit), lead.x, lead.y);
      let calling = false;
      if (!trio) {
        if (against > drop * value(escorts)) continue;
      } else if (against > value(escorts.filter((unit) => toLead(unit) <= (close ?? Infinity)))) {
        if (view.turn - (view.memory.calls[key] ?? view.turn) >= wait) continue;
        calling = true;
        if (against > value(escorts) && escorts.length < 3) {
          const lack = lackOf(content, objective, escorts);
          const helper = [...pool]
            .filter((unit) => unit !== lead && !escorts.includes(unit) && escortRank(content, objective, unit.type) >= 0 && !content.units[unit.type].capture && unit.integrity > TUNING.vanguard.mend && toLead(unit) <= help)
            .sort((a, b) => answerShare(content, lack, b.type) - answerShare(content, lack, a.type) || toLead(a) - toLead(b) || a.id - b.id)[0];
          if (helper !== undefined) escorts.push(helper);
        }
      }
      for (const unit of [lead, ...escorts]) pool.delete(unit);
      squads.push({ objective, lead, escorts, calling });
    }
  }
  for (const { objective } of targets) {
    if (squads.length >= Math.floor(fighters / per)) break;
    if (squads.some((squad) => squad.objective === objective) || (objective.opposition?.force ?? 0) === 0) continue;
    const near = (unit) => turnsNear(field(unit), objective.x, objective.y) / (previous[unit.id] === objectiveKey(objective) ? TUNING.memory.stick : 1);
    const lead = [...pool]
      .filter((unit) => content.units[unit.type].capture && sound(unit) && turnsAt(field(unit), objective.x, objective.y) <= reach)
      .sort((a, b) => near(a) - near(b) || b.integrity - a.integrity || a.id - b.id)[0];
    if (lead === undefined) continue;
    let best = null;
    for (const model of models) {
      const escorts = [];
      for (const types of model) {
        const unit = [...pool].filter((other) => !escorts.includes(other) && types.includes(other.type) && other.integrity > TUNING.vanguard.mend && near(other) <= reach && (TUNING.squads.close === null || turnsNear(field(other), lead.x, lead.y) <= TUNING.squads.close)).sort((a, b) => near(a) - near(b) || a.id - b.id)[0];
        if (unit === undefined) break;
        escorts.push(unit);
      }
      if (escorts.length < model.length) continue;
      if (TUNING.squads.fit !== null && objective.opposition.force > TUNING.squads.fit * escorts.reduce((sum, unit) => sum + unitValue(content, unit), 0)) continue;
      const lack = lackOf(content, objective, escorts).share;
      const turns = Math.max(...escorts.map(near));
      if (best === null || lack < best.lack || (lack === best.lack && turns < best.turns)) best = { escorts, lack, turns };
    }
    if (best === null) continue;
    for (const unit of [lead, ...best.escorts]) pool.delete(unit);
    squads.push({ objective, lead, escorts: best.escorts });
  }
  return squads;
}
