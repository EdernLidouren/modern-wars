// LA CAPTURE — ce que donnerait l'action capturer d'une unité, sans la jouer
// (doc/rules.md/"Capture"). Headless, et sans geste : la transaction est
// core/turn.js/captureZone, avec les autres gestes du tour ; ce fichier ne
// fait que CALCULER, comme core/combat.js pour l'attaque.

import { unitById, zoneAt, areAllied, captureThreshold } from "./game.js";

// Ce que donnerait la capture de la zone sous l'unité `unitId`.
// -> null si l'unité ne peut rien capturer de sa case : unité inconnue, qui
// ne capture pas (core/content.js, `capture`), case sans zone, ou zone de sa
// faction ou alliée. Sinon { zone, progress, threshold, complete } :
//   zone      : la zone, telle qu'AVANT la capture (la vue la nomme d'après
//               son propriétaire d'alors) ;
//   progress  : la jauge après la capture, la jauge actuelle plus
//               l'intégrité de l'unité, bornée au seuil ;
//   threshold : le seuil (core/game.js/captureThreshold) ;
//   complete  : la jauge atteint le seuil, la zone est prise.
// Ni le statut de l'unité ni la faction qui joue ne comptent ici : c'est à la
// transaction de les refuser.
export function captureForecast(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (!unit || !content.units[unit.type].capture) return null;
  const zone = zoneAt(state, unit.x, unit.y);
  if (!zone || (zone.faction !== null && areAllied(state, zone.faction, unit.faction))) return null;
  const threshold = captureThreshold(zone);
  const progress = Math.min(threshold, zone.capture + unit.integrity);
  return { zone, progress, threshold, complete: progress >= threshold };
}
