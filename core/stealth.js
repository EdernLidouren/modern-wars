// LA FURTIVITÉ — quand une unité se dissimule, et quand elle est découverte
// (doc/rules.md/"Visibilité"). Headless.
//
// Une unité furtive porte `hidden` (core/game.js) : la furtivité ne se
// recalcule pas, elle dépend de ce que l'ennemi voyait au moment où l'unité
// s'est posée. Les factions ennemies ne la voient pas, même sur une case
// qu'elles voient (core/visibility.js/visibleUnits) : elles ne peuvent donc
// ni la viser ni lui riposter, et leurs déplacements l'ignorent.
//
// Deux règles ici :
//   - la DISSIMULATION (canConceal), aux mêmes moments pour toutes ses
//     sources : en finissant son déplacement, et à la fin du tour de sa
//     faction, qu'elle ait bougé ou non (core/turn.js). Deux sources :
//       - la dissimulation NATURELLE : une unité sur un sol qui cache, hors
//         de la vue de toute faction ennemie et sans être exposée ;
//       - la PLONGÉE (`dives`, le sous-marin) : sans être exposée, c'est
//         tout ; ni brouillard, ni sol, ni vue ennemie n'y font rien.
//     Aucune ne vaut sur une case qu'éclaire une fusée ennemie
//     (core/flares.js) : la lumière interdit la furtivité.
//     D'autres viendront (capacités, effets) : elles s'ajouteront à côté,
//     jamais en affaiblissant les autres, et la validation de l'état
//     n'interdit donc pas une unité furtive ailleurs ;
//   - l'EXPOSITION (isExposed, revealExposed) : une unité furtive est
//     débusquée dès qu'une unité ennemie s'est ARRÊTÉE sur une case
//     adjacente, ou qu'une zone ennemie est sur sa case ou à côté. Une unité
//     interrompue (`halted`) ne débusque pas : elle n'est pas arrêtée
//     (doc/rules.md/"Vocabulaire").

import { layerOf } from "./content.js";
import { groundAt, areAllied } from "./game.js";
import { visibleCells, cellIndex } from "./visibility.js";
import { litByEnemy } from "./flares.js";

// L'unité `unit`, posée là où elle est dans `state`, se dissimule-t-elle
// d'elle-même ? Jamais sur une case qu'éclaire une fusée ennemie. Une unité
// qui plonge, dès qu'aucune unité ennemie n'est à
// côté d'elle, même interrompue, ni aucune zone ennemie sur sa case ou à
// côté. Les autres, naturellement, il leur faut :
//   - le brouillard : sans lui, chaque faction voit toute la carte ;
//   - une unité de surface : un appareil en vol ne se cache pas ;
//   - un sol qui cache (`conceals`, la zone de la case ou son terrain) ;
//   - qu'aucune faction ennemie encore en jeu ne voie sa case ;
//   - qu'aucune unité ennemie ne soit à côté d'elle, même interrompue, ni
//     aucune zone ennemie sur sa case ou à côté.
export function canConceal(state, content, unit) {
  if (litByEnemy(state, unit)) return false;
  if (content.units[unit.type].dives) return !isExposed(state, unit, { haltedToo: true });
  if (!state.fog) return false;
  if (layerOf(content, unit.type) !== "surface") return false;
  if (!groundAt(state, content, unit.x, unit.y).conceals) return false;
  const cell = cellIndex(state, unit.x, unit.y);
  const enemies = state.factions.filter((faction) => !faction.defeated && !areAllied(state, faction.id, unit.faction));
  if (enemies.some((faction) => visibleCells(state, content, faction.id).has(cell))) return false;
  return !isExposed(state, unit, { haltedToo: true });
}

// L'unité `unit` est-elle exposée ? Une unité ennemie arrêtée sur une case
// adjacente, ou une zone ennemie sur sa case ou à côté (pas de diagonale :
// doc/rules.md/"Géométrie"). Une zone neutre n'expose personne : on peut la
// capturer sans se découvrir. `haltedToo` : compter aussi les unités
// interrompues (pour se dissimuler, toute unité ennemie à côté compte).
export function isExposed(state, unit, { haltedToo = false } = {}) {
  const near = (thing, reach) => Math.abs(thing.x - unit.x) + Math.abs(thing.y - unit.y) <= reach;
  const enemy = (factionId) => factionId !== null && !areAllied(state, factionId, unit.faction);
  return (
    state.units.some((other) => other.id !== unit.id && enemy(other.faction) && (haltedToo || !other.halted) && near(other, 1)) ||
    state.zones.some((zone) => enemy(zone.faction) && near(zone, 1))
  );
}

// L'état où toute unité furtive exposée est découverte : ce qu'un geste qui
// change la carte appelle en dernier (core/turn.js). -> { state, revealed },
// `revealed` : les unités découvertes, telles qu'avant (furtives), dans
// l'ordre des ids ; le même état s'il n'y en a aucune.
export function revealExposed(state) {
  const revealed = state.units.filter((unit) => unit.hidden && isExposed(state, unit));
  if (revealed.length === 0) return { state, revealed };
  const ids = new Set(revealed.map((unit) => unit.id));
  const units = state.units.map((unit) => (ids.has(unit.id) ? { ...unit, hidden: false } : unit));
  return { state: { ...state, units }, revealed };
}
