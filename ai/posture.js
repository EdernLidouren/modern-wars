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
// Et une posture par SECTEUR (ai/sectors.js, sectorPostures), d'après les
// forces qui peuvent y venir : se défendre ici, attaquer là.

import { TUNING, withFactors } from "./tuning.js";
import { unitValue } from "./forces.js";
import { zoneWorth, balance, objectivesOf, byScore } from "./objectives.js";
import { turnsNear } from "./reach.js";
import { sectorsOf } from "./sectors.js";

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
  return settled(postureSignals(content, view), view.memory.posture, view.turn);
}

// La posture que demandent `signals`, sachant celle d'avant (`previous`,
// { name, since } ou null) : elle ne change pas avant TUNING.posture.hold
// tours, sauf pour une défense ; TUNING.posture.force l'emporte sur tout.
function settled(signals, previous, turn) {
  const keep = (name) => (previous !== null && previous.name === name ? previous.since : turn);
  const forced = TUNING.posture.force;
  if (forced !== null) return { name: forced, since: keep(forced), signals, forced: true };
  const wanted = wantedPosture(signals, previous?.name ?? null, turn);
  const young = previous !== null && turn - previous.since < TUNING.posture.hold;
  const name = wanted !== previous?.name && young && !URGENT.has(wanted) ? previous.name : wanted;
  return { name, since: keep(name), signals, forced: false };
}

// Les postures des secteurs de la carte (ai/sectors.js), sachant la posture
// d'ensemble `global` (postureOf). Dans un secteur, les signaux sont ceux
// des forces qui peuvent y venir, chacune à sa valeur divisée par ses tours
// jusqu'à la plus proche de ses zones (TUNING.horizon tours au plus) :
//   mine, theirs : ma force et la force ennemie connue (vue ou retenue) ;
//   forces       : ma part des deux ;
//   standing     : cette part, si un ennemi connu peut y venir ; sinon la
//                  situation d'ensemble (sous le brouillard, ne rien voir
//                  n'est pas gagner). Pas la part des zones : celles d'un
//                  secteur sont presque toutes au même camp (le pays
//                  ennemi est à l'ennemi), elle dirait d'avance qui mène ;
//   neutral      : la part de la valeur de ses zones qui est neutre et que
//                  mes unités peuvent atteindre ;
//   ratio        : la force ennemie rapportée à la mienne.
// Un secteur où je n'ai ni zone ni force qui puisse y venir SUIT la posture
// d'ensemble (`inherited`) : je n'y joue rien. Les autres suivent les
// règles de la posture d'ensemble (wantedPosture, la tenue, `force`), avec
// la posture d'avant de chacun (le carnet, `sectors`), sauf qu'un secteur
// n'est ACCULÉ que s'il porte un de mes QG : ailleurs, être bien plus
// faible n'y est qu'une défense (acculée, c'est la survie de la faction).
// -> [{ sector, name, since, signals, forced, inherited }], dans l'ordre
//    des secteurs.
export function sectorPostures(content, view, global) {
  const { sectors } = sectorsOf(content, view);
  const forceNear = (units, zones) =>
    units.reduce((sum, unit) => {
      const field = view.fields.get(unit.id);
      const turns = Math.min(...zones.map((zone) => turnsNear(field, zone.x, zone.y)));
      return turns > TUNING.horizon ? sum : sum + unitValue(content, unit) / Math.max(1, turns);
    }, 0);
  const sides = new Map(view.zones.map(({ zone, side }) => [zone, side]));
  return sectors.map((sector) => {
    const mine = forceNear(view.units, sector.zones);
    const theirs = forceNear(view.known, sector.zones);
    const total = sector.zones.reduce((sum, zone) => sum + zoneWorth(content, zone), 0);
    const reachable = sector.zones
      .filter((zone) => sides.get(zone) === "neutral" && view.units.some((unit) => turnsNear(view.fields.get(unit.id), zone.x, zone.y) !== Infinity))
      .reduce((sum, zone) => sum + zoneWorth(content, zone), 0);
    const forces = balance(mine, theirs);
    const signals = {
      mine,
      theirs,
      forces,
      standing: theirs > 0 ? forces : global.signals.standing,
      neutral: total === 0 ? 0 : reachable / total,
      ratio: mine === 0 ? (theirs === 0 ? 0 : Infinity) : theirs / mine,
    };
    const engaged = mine > 0 || sector.zones.some((zone) => sides.get(zone) === "mine");
    if (!engaged) return { sector, name: global.name, since: global.since, signals, forced: global.forced, inherited: true };
    const home = sector.zones.some((zone) => sides.get(zone) === "mine" && content.zones[zone.type].headquarters);
    const previous = view.memory.sectors[sector.key] ?? null;
    const posture = settled(signals, previous, view.turn);
    if (posture.name === "cornered" && !home && !posture.forced) {
      const since = previous !== null && previous.name === "defensive" ? previous.since : view.turn;
      return { sector, ...posture, name: "defensive", since, inherited: false };
    }
    return { sector, ...posture, inherited: false };
  });
}

// Les facteurs d'une posture (ai/tuning.js/posture.effects) : aucun pour
// la posture équilibrée.
export function effectsOf(posture) {
  return TUNING.posture.effects[posture.name] ?? {};
}

// Les facteurs qui mènent de la posture `from` à la posture `to` (des
// noms) : posés PAR-DESSUS ceux de `from` (withFactors), ils donnent ceux
// de `to`. Pour chaque réglage, le facteur de `to` divisé par celui de
// `from` (1 s'il en manque un) ; les facteurs des postures sont strictement
// positifs (ai/tuning.js), la division est sûre. Aucun si c'est la même.
export function shiftOf(from, to) {
  if (from === to) return {};
  const effects = TUNING.posture.effects;
  const walk = (a = {}, b = {}) => {
    const node = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const [x, y] = [a[key], b[key]];
      if (typeof x === "object" || typeof y === "object") node[key] = walk(x, y);
      else node[key] = (y ?? 1) / (x ?? 1);
    }
    return node;
  };
  return walk(effects[from], effects[to]);
}

// Les objectifs de la faction, chacun noté sous la posture de son secteur
// (sectorPostures : `sectors`), à appeler sous la posture d'ensemble
// `global` (postureOf). Chaque posture de secteur différente refait la
// liste sous ses facteurs (shiftOf), et en garde les objectifs de ses
// secteurs : se défendre chez soi, attaquer l'aéroport d'en face. Un
// objectif d'un secteur où je ne joue rien, ou hors de tout secteur, suit
// la posture d'ensemble. TUNING.sectors.play à false : tous sous la posture
// d'ensemble (pour le duel). Chaque objectif reçoit :
//   sector : la clé de son secteur, ou null ;
//   stance : le nom de la posture sous laquelle il est noté ;
//   shift  : les facteurs qui y mènent depuis la posture d'ensemble, que
//            reprennent sa formation et le déplacement de ses unités
//            (ai/assign.js, ai/turn.js).
export function sectorObjectives(content, view, global, sectors) {
  const { at } = sectorsOf(content, view);
  const entryAt = (objective) => {
    const sector = at(objective.x, objective.y);
    return sector === null ? null : sectors[sector.index];
  };
  const stanceOf = (objective) => {
    const entry = entryAt(objective);
    return !TUNING.sectors.play || entry === null || entry.inherited ? global.name : entry.name;
  };
  const stances = new Set([global.name, ...sectors.filter((entry) => !entry.inherited).map((entry) => entry.name)]);
  const objectives = [];
  for (const stance of stances) {
    const shift = shiftOf(global.name, stance);
    const listed = stance === global.name ? objectivesOf(content, view) : withFactors(shift, () => objectivesOf(content, view));
    for (const objective of listed) {
      if (stanceOf(objective) !== stance) continue;
      objective.sector = entryAt(objective)?.sector.key ?? null;
      objective.stance = stance;
      objective.shift = shift;
      objectives.push(objective);
    }
    if (!TUNING.sectors.play) break;
  }
  return objectives.sort(byScore);
}
