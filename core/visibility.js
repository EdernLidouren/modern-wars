// LA VUE DE FACTION — ce qu'une faction voit et sait de la partie
// (doc/rules.md/"Visibilité"). Headless.
//
// L'interface et l'IA lisent cette vue, jamais l'état complet : aucune
// annonce ni aucune décision ne doit trahir une unité cachée
// (doc/rules.md/"Notes pour le code").
//
// Trois choses :
//   - les cases qu'une faction voit (visibleCells) : sans brouillard, toutes ;
//     avec, celles à portée de vision de ses unités et de ses zones, et de
//     celles de ses alliés, qui partagent leur vision, et celles qu'éclairent
//     leurs fusées éclairantes ;
//   - les unités qu'elle voit (visibleUnits) : les siennes et celles de ses
//     alliés, toujours ; les autres, sur une case qu'elle voit, sauf une
//     unité furtive (core/stealth.js) ;
//   - ce qu'elle SAIT des zones (refreshKnowledge) : le dernier propriétaire
//     qu'elle a vu à chacune (le champ `known` des zones, core/game.js). Une
//     zone dans le brouillard se dit d'après lui.
//
// Ce fichier ne dépend pas de core/game.js : la validation de l'état
// (core/game.js) se sert de lui pour vérifier ce que savent les factions.

// La portée de vision d'une unité, en pas (doc/rules.md/"Géométrie"). Le
// SEUL endroit où elle se lit : un effet qui la changera (météo, scénario)
// s'ajoutera ici, comme les sources de bonus (core/bonuses.js).
// Le sol de sa case lui en ajoute, selon sa classe (`visionBonus` des
// terrains et des zones, core/content.js) : l'infanterie en montagne.
export function unitVision(state, content, unit) {
  return content.units[unit.type].vision + groundVisionBonus(state, content, unit);
}

// Ce que le sol de la case de `unit` ajoute à sa vision, selon sa classe ;
// 0 sans bonus. La zone de la case, s'il y en a une, remplace le terrain
// (le même choix que core/game.js/groundAt, recopié ici : ce fichier ne
// dépend pas de core/game.js).
export function groundVisionBonus(state, content, unit) {
  const zone = state.zones.find((candidate) => candidate.x === unit.x && candidate.y === unit.y);
  const ground = zone ? content.zones[zone.type] : content.terrains[state.terrain[unit.y][unit.x]];
  return ground.visionBonus[content.units[unit.type].class] ?? 0;
}

// La portée de vision d'une zone, en pas ; 0 possible : elle ne voit alors
// pas même sa propre case. Même rôle que unitVision.
export function zoneVision(state, content, zone) {
  return content.zones[zone.type].vision;
}

// Les cases que voit `factionId`. -> un Set d'index de case (y × largeur +
// x, voir cellIndex). Sans brouillard (`state.fog` faux), toutes.
export function visibleCells(state, content, factionId) {
  const width = state.terrain[0].length;
  const height = state.terrain.length;
  const cells = new Set();
  if (!state.fog) {
    for (let i = 0; i < width * height; i += 1) cells.add(i);
    return cells;
  }
  // Chaque source éclaire les cases à `range` pas ou moins de la sienne :
  // un losange, puisqu'il n'y a jamais de diagonale. Pas de ligne de vue :
  // rien ne masque une case à portée.
  const light = (x, y, range) => {
    for (let dy = -range; dy <= range; dy += 1) {
      const reach = range - Math.abs(dy);
      for (let dx = -reach; dx <= reach; dx += 1) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx >= 0 && cy >= 0 && cx < width && cy < height) cells.add(cy * width + cx);
      }
    }
  };
  const ownSide = (id) => id !== null && sameTeam(state, id, factionId);
  for (const unit of state.units) if (ownSide(unit.faction)) light(unit.x, unit.y, unitVision(state, content, unit));
  for (const zone of state.zones) {
    const range = zoneVision(state, content, zone);
    if (ownSide(zone.faction) && range > 0) light(zone.x, zone.y, range);
  }
  for (const flare of state.flares) if (ownSide(flare.faction)) light(flare.x, flare.y, flare.radius);
  return cells;
}

// L'index de la case (x, y) dans un Set de visibleCells.
export function cellIndex(state, x, y) {
  return y * state.terrain[0].length + x;
}

// `factionId` voit-elle la case (x, y) ?
export function canSee(state, content, factionId, x, y) {
  return visibleCells(state, content, factionId).has(cellIndex(state, x, y));
}

// Les unités que voit `factionId`, dans l'ordre des ids : les siennes et
// celles de ses alliés, toujours ; les autres, sur une case qu'elle voit,
// et jamais une unité furtive (core/stealth.js), qu'aucune vision ne
// révèle. Sans brouillard, toutes les cases sont vues : seule la
// furtivité cache encore (une capacité pourra un jour la donner sans
// brouillard).
export function visibleUnits(state, content, factionId) {
  const cells = state.fog ? visibleCells(state, content, factionId) : null;
  return state.units.filter(
    (unit) => sameTeam(state, unit.faction, factionId) || (!unit.hidden && (cells === null || cells.has(cellIndex(state, unit.x, unit.y))))
  );
}

// Le propriétaire d'une zone tel que `factionId` le connaît : le dernier
// qu'elle a vu, null pour une zone qu'elle croit neutre.
export function knownFaction(zone, factionId) {
  return zone.known[factionId];
}

// L'état où chaque faction a mis à jour ce qu'elle sait des zones. Une
// faction apprend le vrai propriétaire d'une zone :
//   - quand elle voit sa case ;
//   - quand la zone est à son équipe : elle sait toujours ce qui lui
//     appartient ;
//   - quand elle la croyait à son équipe : elle apprend la perte, que ses
//     revenus trahiraient de toute façon.
// Ailleurs, elle garde le dernier propriétaire vu. Appelée à la fin de
// chaque geste qui change la carte (core/turn.js) : c'est là qu'une faction
// voit. -> le nouvel état, ou le même objet si personne n'apprend rien.
export function refreshKnowledge(state, content) {
  let changed = false;
  const views = state.factions.map((faction) => [faction.id, visibleCells(state, content, faction.id)]);
  const zones = state.zones.map((zone) => {
    let known = zone.known;
    for (const [factionId, cells] of views) {
      if (known[factionId] === zone.faction) continue;
      if (!learns(state, zone, known[factionId], factionId, cells)) continue;
      known = { ...known, [factionId]: zone.faction };
    }
    if (known === zone.known) return zone;
    changed = true;
    return { ...zone, known };
  });
  return changed ? { ...state, zones } : state;
}

// La première faute dans ce que savent les factions des zones, ou null :
// une faction qui devrait savoir (voir refreshKnowledge) et se trompe.
// Pour la validation d'un état relu (core/game.js), dont la forme est déjà
// vérifiée.
export function findKnowledgeProblem(state, content) {
  for (const faction of state.factions) {
    const cells = visibleCells(state, content, faction.id);
    for (const zone of state.zones) {
      const known = zone.known[faction.id];
      if (known !== zone.faction && learns(state, zone, known, faction.id, cells)) {
        return `zone en x=${zone.x}, y=${zone.y} : la faction « ${faction.id} » devrait la savoir à « ${zone.faction} », pas à « ${known} ».`;
      }
    }
  }
  return null;
}

// `factionId`, qui croit `zone` à `known` et voit `cells`, apprend-elle son
// vrai propriétaire ? (Voir refreshKnowledge.)
function learns(state, zone, known, factionId, cells) {
  const ownSide = (id) => id !== null && sameTeam(state, id, factionId);
  return cells.has(cellIndex(state, zone.x, zone.y)) || ownSide(zone.faction) || ownSide(known);
}

// Deux factions de la même équipe (core/game.js/areAllied, recopié ici pour
// que ce fichier ne dépende pas de l'état qu'il aide à valider).
function sameTeam(state, factionA, factionB) {
  const teamOf = (id) => state.factions.find((faction) => faction.id === id)?.team;
  return teamOf(factionA) === teamOf(factionB);
}
