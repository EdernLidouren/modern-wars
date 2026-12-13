// LES FRONTS DE L'IA — ce qu'une faction sait de chacun de ses secteurs
// (core/sectors.js) pour juger s'il est TENU, et ce qu'elle peut en tirer
// pour pousser ailleurs (doc/ai.md/"Les fronts"). Les signes, idées de
// l'utilisateur, de ce qu'un joueur lit avant de pousser son avantage :
// aucune de ses zones n'y est menacée, rien ne l'y a frappée depuis quelques
// tours (le calme), et ses échanges n'y tournent pas à son désavantage. Une
// supériorité de force n'en est pas : entre deux IA, elle n'arrive jamais
// d'elle-même (tools/ai-fronts.js), il faudra la créer.
//
// Le calme et l'échange se lisent dans le JOURNAL de la faction
// (core/history.js : les tours des autres depuis le sien, puis le sien en
// cours), accumulé d'un tour à l'autre dans sa mémoire (ai/memory.js,
// `fronts`) : { <clé de secteur>: { hit, log } }, `hit` le dernier tour où
// l'une de ses unités ou de ses zones y a été frappée (null : jamais vu),
// `log` [{ turn, dealt, taken }] les valeurs infligées et perdues dans le
// secteur, tour par tour, sur les TUNING.front.window derniers tours. Une
// valeur : le coût de l'unité touchée, aux dégâts sur 100.

import { TUNING } from "./tuning.js";
import { unitValue } from "./forces.js";
import { turnsNear } from "./reach.js";
import { zoneWorth } from "./objectives.js";

// Les fronts `fronts` (la mémoire) augmentés de ce que raconte `journal`
// (les évènements du journal de `factionId`), au tour `turn` : chaque coup
// porté par elle ou sur elle, dans le secteur de la case touchée (`at(x,
// y)`, core/sectors.js) ; ce qui sort de la fenêtre s'oublie. Pur : rend
// de nouveaux fronts. Le journal ne dit pas le tour de chaque évènement :
// il commence au tour `turn` moins ses en-têtes de tour global, et chacun
// avance d'un tour.
export function frontsOf(content, fronts, journal, factionId, at, turn) {
  const next = Object.fromEntries(Object.entries(fronts).map(([key, front]) => [key, { hit: front.hit, log: front.log.map((entry) => ({ ...entry })) }]));
  const frontAt = (x, y) => {
    const key = at(x, y)?.key ?? null;
    if (key === null) return null;
    next[key] ??= { hit: null, log: [] };
    return next[key];
  };
  const entryOf = (front, when) => {
    let entry = front.log.find((item) => item.turn === when);
    if (entry === undefined) {
      entry = { turn: when, dealt: 0, taken: 0 };
      front.log.push(entry);
    }
    return entry;
  };
  let when = turn - journal.filter((event) => event.kind === "round").length;
  for (const event of journal) {
    if (event.kind === "round") {
      when = event.turn;
      continue;
    }
    if ((event.kind === "attack" || event.kind === "riposte") && event.target !== null && event.to !== null) {
      const mine = event.target.faction === factionId;
      const theirs = event.unit.faction === factionId;
      if (!mine && !theirs) continue;
      const front = frontAt(event.to.x, event.to.y);
      if (front === null) continue;
      const value = (content.units[event.target.type].cost * (event.before - event.after)) / 100;
      const entry = entryOf(front, when);
      if (mine) {
        entry.taken += value;
        front.hit = Math.max(front.hit ?? 0, when);
      } else entry.dealt += value;
    } else if (event.kind === "zoneAttack" && event.zone !== null && event.zone.faction === factionId) {
      const front = frontAt(event.at.x, event.at.y);
      if (front !== null) front.hit = Math.max(front.hit ?? 0, when);
    }
  }
  for (const front of Object.values(next)) {
    front.log = front.log.filter((entry) => entry.turn > turn - TUNING.front.window).sort((a, b) => a.turn - b.turn);
  }
  return Object.fromEntries(Object.entries(next).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

// Les fronts de la faction de `view`, chacun de ses secteurs engagés
// (ai/posture.js/sectorPostures, `sectors`), d'après ses objectifs et ses
// affectations du tour, et ses fronts à jour (frontsOf) :
// -> [{ sector, threats, calm, dealt, taken, exchange, cover, held, why,
//    surplus }], dans l'ordre des secteurs :
//   threats  : ses zones du secteur menacées : en alerte (alerte rouge
//              comprise), ou que la force ennemie connue qui peut les
//              atteindre d'ici TUNING.horizon tours dépasse la sienne
//              (chaque unité à sa valeur, divisée par ses tours) ; une zone
//              couverte par assez de force ne l'est pas ;
//   calm     : les tours depuis le dernier coup reçu dans le secteur
//              (Infinity : jamais) ;
//   dealt, taken, exchange : ce qu'elle y a infligé et perdu sur la
//              fenêtre, et le rapport des deux (Infinity sans perte, null
//              sans échange) ;
//   cover    : sa part des forces autour du secteur (signals.forces) ;
//   held     : le secteur est TENU : elle y a une zone, aucune n'y est
//              menacée, le calme y dure depuis TUNING.front.calm tours, et
//              l'échange n'y est pas sous TUNING.front.exchange ;
//   why      : sinon, ce qui manque : "threat", "fighting", "losing" ou
//              "empty" (aucune zone à elle) ;
//   surplus  : dans un secteur tenu, ses unités qui s'y trouvent sans rien
//              à faire à portée (en soutien, sans rôle, ou envoyées à plus
//              de TUNING.horizon tours) : de quoi pousser ailleurs.
export function frontsView(content, view, sectors, objectives, assignments, fronts) {
  const forceNear = (units, zone) =>
    units.reduce((sum, unit) => {
      const turns = turnsNear(view.fields.get(unit.id), zone.x, zone.y);
      return turns > TUNING.horizon ? sum : sum + unitValue(content, unit) / Math.max(1, turns);
    }, 0);
  const alerted = new Set(objectives.filter((objective) => objective.kind === "red" || objective.kind === "alert").map((objective) => objective.zone));
  const threatened = (zone) => alerted.has(zone) || forceNear(view.known, zone) > forceNear(view.units, zone);
  const roles = new Map(assignments.map((assignment) => [assignment.unit.id, assignment]));
  const busy = ["sneak", "seize", "follow", "resupply", "supply"];
  const spare = (unit) => {
    const assignment = roles.get(unit.id);
    if (assignment === undefined) return true;
    if (busy.includes(assignment.role)) return false;
    return assignment.role === "support" || assignment.role === "idle" || (assignment.turns !== null && assignment.turns > TUNING.horizon);
  };
  return sectors
    .filter((entry) => !entry.inherited)
    .map(({ sector, signals }) => {
      const inSector = (cell) => view.sectors.at(cell.x, cell.y) === sector;
      const threats = view.zones.filter(({ zone, side }) => side === "mine" && inSector(zone) && threatened(zone)).length;
      const front = fronts[sector.key] ?? { hit: null, log: [] };
      const recent = front.log.filter((entry) => entry.turn > view.turn - TUNING.front.window);
      const dealt = recent.reduce((sum, entry) => sum + entry.dealt, 0);
      const taken = recent.reduce((sum, entry) => sum + entry.taken, 0);
      const exchange = taken === 0 ? (dealt > 0 ? Infinity : null) : dealt / taken;
      const calm = front.hit === null ? Infinity : view.turn - front.hit;
      const owned = view.zones.some(({ zone, side }) => side === "mine" && inSector(zone));
      const why = !owned
        ? "empty"
        : threats > 0
          ? "threat"
          : calm < TUNING.front.calm
            ? "fighting"
            : exchange !== null && exchange < TUNING.front.exchange
              ? "losing"
              : null;
      const held = why === null;
      const surplus = held ? view.units.filter((unit) => inSector(unit) && spare(unit)) : [];
      return { sector, threats, calm, dealt, taken, exchange, cover: signals.forces, held, why, surplus };
    });
}

// L'AXE : la zone ennemie où pousser, choisie depuis les secteurs tenus
// (`fronts`, frontsView). Au journal seulement, pour l'instant. Une ZONE et
// non un secteur : la défense d'un secteur additionne tout ce qui entoure
// chacune de ses zones, l'armée de la base ennemie comprise, quand un
// joueur vise le point faible, une zone loin de leur gros. Les candidats :
// chaque zone ennemie que le surplus des secteurs tenus peut atteindre
// d'ici TUNING.axis.reach tours. Pour chacune :
//   gain     : sa valeur (ai/objectives.js/zoneWorth) ;
//   defense  : la valeur de la force connue de son propriétaire et de ses
//              alliés à portée d'elle d'ici TUNING.horizon tours. Pas celle
//              de ses ennemis : à plusieurs, l'unité jaune près d'une ville
//              verte l'attaque, elle ne la défend pas ;
//   mass     : ce que j'y aurais une fois RASSEMBLÉ : la valeur de mes
//              unités déjà à portée d'elle d'ici TUNING.horizon tours, et
//              du surplus qui peut y venir d'ici `reach` tours. Pas de
//              division par les tours : on rassemble avant de pousser,
//              tout arrive ensemble ;
//   capturer : un capteur parmi eux, pour la prendre ;
//   share    : ma part, mass / (mass + defense) ;
//   ready    : un capteur, et mass d'au moins TUNING.axis.ratio fois
//              defense : on peut y aller ; sinon on rassemble, et il manque
//              `missing` ;
//   score    : gain × share.
// L'axe : d'abord une zone prête, puis la mieux notée : un QG ennemi vaut
// tant qu'il l'emporterait toujours, même imprenable ; un joueur pousse là
// où il peut passer. Celui du tour précédent (la mémoire, `axis`) reste
// tant qu'il est aussi prêt que le meilleur et que sa note en fait au moins
// TUNING.axis.keep fois : comme un joueur, elle ne change pas de cible à
// chaque tour, et le rassemblement a le temps de se faire.
// -> { axis, candidates } : `axis` { zone, key, gain, defense, mass,
//    capturer, share, ready, missing, score, since, units } ou null (aucun
//    surplus, ou aucun candidat) ; `key` "x,y" ; `units` le surplus qui
//    peut y venir ; `candidates` tous, du mieux classé au moindre.
export function axisOf(content, view, fronts) {
  const surplus = fronts.flatMap((front) => front.surplus);
  if (surplus.length === 0) return { axis: null, candidates: [] };
  const turnsTo = (unit, zone) => turnsNear(view.fields.get(unit.id), zone.x, zone.y);
  const value = (units) => units.reduce((sum, unit) => sum + unitValue(content, unit), 0);
  const candidates = [];
  for (const { zone, side, owner } of view.zones) {
    if (side !== "enemy") continue;
    const coming = surplus.filter((unit) => turnsTo(unit, zone) <= TUNING.axis.reach);
    if (coming.length === 0) continue;
    const spare = new Set(coming);
    const there = view.units.filter((unit) => !spare.has(unit) && turnsTo(unit, zone) <= TUNING.horizon);
    const gathered = [...coming, ...there];
    const mass = value(gathered);
    const defense = value(view.known.filter((unit) => view.allied(unit.faction, owner) && turnsTo(unit, zone) <= TUNING.horizon));
    const capturer = gathered.some((unit) => content.units[unit.type].capture);
    const gain = zoneWorth(content, zone);
    const share = mass + defense === 0 ? 0 : mass / (mass + defense);
    const missing = Math.max(0, TUNING.axis.ratio * defense - mass);
    candidates.push({ zone, key: `${zone.x},${zone.y}`, gain, defense, mass, capturer, share, ready: capturer && missing === 0, missing, score: gain * share, units: coming });
  }
  if (candidates.length === 0) return { axis: null, candidates };
  candidates.sort((a, b) => Number(b.ready) - Number(a.ready) || b.score - a.score || a.zone.y - b.zone.y || a.zone.x - b.zone.x);
  const best = candidates[0];
  const previous = view.memory.axis;
  const kept = previous === null ? undefined : candidates.find((candidate) => candidate.key === previous.key);
  const axis =
    kept !== undefined && kept.ready >= best.ready && kept.score >= TUNING.axis.keep * best.score
      ? { ...kept, since: previous.since }
      : { ...best, since: previous !== null && previous.key === best.key ? previous.since : view.turn };
  return { axis, candidates };
}
