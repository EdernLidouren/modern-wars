// LE RECRUTEMENT — ce que la faction qui joue peut recruter sur une case, sans
// le faire (doc/rules.md/"Recrutement"). Headless, et sans geste : la
// transaction est core/turn.js/recruitUnit, avec les autres gestes du tour ;
// ce fichier ne fait que CALCULER, comme core/capture.js pour la capture.

import { zoneAt, winningTeam } from "./game.js";
import { recruitPrice } from "./content.js";

// Ce que la faction qui joue peut recruter en (x, y).
// -> { status: "ok", options: [{ type, cost, affordable }] } | { status: <refus> }.
//   options : les types que la zone recrute, dans l'ordre du contenu, chacun
//             avec son prix sur cette zone, et s'il est dans les fonds de la faction ;
// Codes de refus, partagés avec recruitUnit (voir son en-tête) :
//   game_over      : la partie est gagnée ;
//   no_recruitment : pas de zone sur la case, ou une zone qui ne recrute pas ;
//   not_your_zone  : la zone n'est pas à la faction qui joue (neutre, alliée
//                    ou ennemie) ;
//   zone_occupied  : une unité, quelle qu'elle soit, se tient sur la zone.
// Le refus suit cet ordre : une zone qui n'est pas la sienne ne dit pas si
// elle est occupée.
export function recruitOptions(state, content, x, y) {
  if (winningTeam(state) !== null) return { status: "game_over" };
  const zone = zoneAt(state, x, y);
  if (!zone || content.zones[zone.type].recruits.length === 0) return { status: "no_recruitment" };
  if (zone.faction !== state.currentFaction) return { status: "not_your_zone" };
  if (state.units.some((unit) => unit.x === x && unit.y === y)) return { status: "zone_occupied" };
  const { funds } = state.factions.find((faction) => faction.id === state.currentFaction);
  const options = content.zones[zone.type].recruits.map((type) => {
    // Le prix de la zone s'il y en a un, sinon le coût de l'unité.
    const cost = recruitPrice(content, zone.type, type);
    return { type, cost, affordable: cost <= funds };
  });
  return { status: "ok", options };
}
