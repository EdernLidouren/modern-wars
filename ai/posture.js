// LA POSTURE — l'attitude d'ensemble d'une faction de l'ordinateur pour un
// tour (doc/ai.md/"Les postures") : équilibrée, d'expansion, agressive,
// défensive, ou acculée (la défense extrême). Elle ne joue rien : elle
// choisit, d'après la perception et le carnet, des FACTEURS posés sur les
// réglages le temps du tour (ai/tuning.js/posture.effects, withFactors).
// Les signaux, tous lus dans la perception (ai/perception.js) :
//   forces   : ma part entre ma force et celle des ennemis connus (vus ou
//              retenus), en valeur ;
//   zones    : ma part entre la valeur de mes zones et celle des zones
//              ennemies ;
//              l'ennemi, dans les deux cas, est une faction MOYENNE : ce
//              qu'ont toutes les factions ennemies en jeu, divisé par leur
//              nombre (comme l'ancienne IA) ; à quatre, chacune ne se
//              compare pas à la somme des trois autres ;
//   standing : la moyenne des deux (les zones seules si je ne connais aucun
//              ennemi : sous le brouillard, ne rien voir n'est pas gagner) ;
//   neutral  : la part de la valeur de toutes les zones qui est neutre et
//              que mes unités peuvent atteindre ;
//   ratio    : la force ennemie connue (d'une faction moyenne) rapportée à
//              la mienne.

import { TUNING } from "./tuning.js";
import { unitValue } from "./forces.js";
import { zoneWorth, balance } from "./objectives.js";
import { turnsNear } from "./reach.js";

// Les postures, de la plus pressée à la moins pressée : se mettre en
// défense n'attend pas la fin de la posture du moment.
export const POSTURES = ["cornered", "defensive", "expansion", "aggressive", "balanced"];
const URGENT = new Set(["cornered", "defensive"]);

// Les signaux de la faction (voir l'en-tête).
export function postureSignals(content, view) {
  const force = (units) => units.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const mine = force(view.units);
  const theirs = force(view.known) / view.rivals;
  const worthOf = (side) => view.zones.filter((entry) => entry.side === side).reduce((sum, { zone }) => sum + zoneWorth(content, zone), 0);
  const total = view.zones.reduce((sum, { zone }) => sum + zoneWorth(content, zone), 0);
  const reachable = view.zones
    .filter(({ zone, side }) => side === "neutral" && view.units.some((unit) => turnsNear(view.fields.get(unit.id), zone.x, zone.y) !== Infinity))
    .reduce((sum, { zone }) => sum + zoneWorth(content, zone), 0);
  const forces = balance(mine, theirs);
  const zones = balance(worthOf("mine"), worthOf("enemy") / view.rivals);
  return {
    forces,
    zones,
    standing: view.known.length === 0 ? zones : (forces + zones) / 2,
    neutral: total === 0 ? 0 : reachable / total,
    ratio: mine === 0 ? (theirs === 0 ? 0 : Infinity) : theirs / mine,
  };
}

// La posture que les signaux demandent, sachant celle d'avant (`current`,
// ou null) : chaque seuil se franchit à `enter` pour y entrer, à `leave`
// pour en sortir.
export function wantedPosture(signals, current, turn) {
  const { behind, ahead, expansion, cornered } = TUNING.posture;
  const limit = (name, bounds) => (current === name ? bounds.leave : bounds.enter);
  if (turn > cornered.after && signals.ratio >= limit("cornered", cornered)) return "cornered";
  if (signals.standing < (current === "defensive" || current === "cornered" ? behind.leave : behind.enter)) return "defensive";
  if (signals.neutral >= limit("expansion", expansion)) return "expansion";
  if (signals.standing > limit("aggressive", ahead)) return "aggressive";
  return "balanced";
}

// La posture du tour : { name, since, signals, forced }. Celle que les
// signaux demandent, sauf si celle d'avant (le carnet) n'a pas tenu
// TUNING.posture.hold tours et que la nouvelle n'est pas une défense ;
// TUNING.posture.force, s'il est posé, l'emporte sur tout.
export function postureOf(content, view) {
  const signals = postureSignals(content, view);
  const previous = view.memory.posture;
  const keep = (name) => (previous !== null && previous.name === name ? previous.since : view.turn);
  const forced = TUNING.posture.force;
  if (forced !== null) return { name: forced, since: keep(forced), signals, forced: true };
  const wanted = wantedPosture(signals, previous?.name ?? null, view.turn);
  const young = previous !== null && view.turn - previous.since < TUNING.posture.hold;
  const name = wanted !== previous?.name && young && !URGENT.has(wanted) ? previous.name : wanted;
  return { name, since: keep(name), signals, forced: false };
}

// Les facteurs d'une posture (ai/tuning.js/posture.effects) : aucun pour
// la posture équilibrée.
export function effectsOf(posture) {
  return TUNING.posture.effects[posture.name] ?? {};
}
