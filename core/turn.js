// LES GESTES DU TOUR — déplacer une unité, lui faire passer son tour,
// attaquer, capturer, recruter, embarquer, débarquer, finir le tour ;
// et ce qu'une unité peut encore faire (availableActions), que l'interface et
// l'IA proposent sans en refaire les règles.
// Des TRANSACTIONS pures (CLAUDE.md/"Architecture") : chacune prend l'état et
// rend { state, status, ... }. `status` vaut "ok" quand le geste a eu lieu ;
// sinon c'est la raison du REFUS, et `state` est l'état reçu, inchangé (le
// même objet). La vue annonce d'après ce qui a été FAIT, jamais d'après ce
// qu'elle a demandé.
//
// Codes de refus :
//   game_over     : la partie est gagnée (core/game.js/winningTeam), plus
//                   aucun geste n'est joué ;
//   unknown_unit  : aucune unité de cet id ;
//   not_your_turn : l'unité n'est pas de la faction qui joue ;
//   cannot_move   : l'unité s'est déjà déplacée ou a fini son tour ;
//   already_done  : l'unité a déjà fini son tour ;
//   already_passed: l'unité, ou la zone (passZone), a déjà passé son tour ;
//   same_cell     : la destination est la case de départ (rester sur place
//                   n'est pas un déplacement : la vue passe directement à
//                   l'action, et l'unité garde ses armes « hors
//                   déplacement ») ;
//   unreachable   : la case n'est pas parmi les cases accessibles ;
//   cannot_attack : la cible n'est pas parmi celles que l'unité peut
//                   attaquer de sa case (core/combat.js/attackTargets), ou
//                   la zone, parmi celles qu'elle peut attaquer
//                   (core/combat.js/attackableZones) ;
//   cannot_capture: l'unité ne peut rien capturer de sa case
//                   (core/capture.js/captureForecast) ;
//   no_recruitment, not_your_zone, zone_occupied : la case ne permet pas
//                   de recruter (core/recruit.js/recruitOptions) ;
//   not_recruitable: la zone ne recrute pas ce type d'unité ;
//   insufficient_funds : la faction n'a pas de quoi le payer ;
//   cannot_embark : le transport n'est pas parmi ceux où l'unité peut
//                   embarquer (core/transport.js/embarkTargets) ;
//   not_aboard    : l'unité n'est pas à bord du transport ;
//   cannot_unload : la case n'est pas parmi celles où le transport peut
//                   débarquer l'unité (core/transport.js/unloadOptions) ;
//   invalid_notes : un carnet qui n'est pas un objet JSON (writeNotes).
//
// Chaque geste accepté raconte ce qu'il a fait dans les journaux de l'état
// (core/history.js) : déplacement, attaque et riposte, capture, recrutement,
// élimination, et les en-têtes de chaque tour. Il les raconte sur l'état
// d'AVANT : chaque faction en garde ce qu'elle voyait au moment des faits.
//
// Les gestes qui exposent des unités furtives les débusquent (core/
// stealth.js, discover) : une unité furtive n'a jamais à côté d'elle
// d'ennemi arrêté, ni de zone ennemie. Ce sont l'arrêt d'un déplacement, la
// prise d'une zone (par une unité interrompue, qui n'exposait rien), le
// début du tour d'une faction (ses unités interrompues s'arrêtent enfin), et
// l'attaque au contact d'une unité furtive, le débarquement (l'arrêt du
// transport, puis l'unité débarquée). Une unité recrutée apparaît sur une
// zone de sa faction, qui exposait déjà ses voisines.
//
// Chaque geste qui change la carte finit par refreshKnowledge
// (core/visibility.js) : c'est là que les factions voient, et apprennent qui
// possède les zones qu'elles voient.
//
// La jauge de capture d'une zone se vide dès que l'unité qui capture n'est
// plus sur la case, partie ou neutralisée (doc/rules.md/"Capture") : chaque
// geste qui déplace ou retire une unité passe par dropAbandonedCaptures.

import { unitById, zoneAt, groundAt, winningTeam, collectIncome, areAllied, freeUnitNumber, lastingPart, isPlainObject, isJsonValue, MAX_INTEGRITY } from "./game.js";
import { RULES } from "../config/rules.js";
import { reachableCells } from "./movement.js";
import { forecast, attackTargets, zoneForecast, attackableZones } from "./combat.js";
import { captureForecast } from "./capture.js";
import { recruitOptions } from "./recruit.js";
import { record, pruneHistory, unitRef, zoneRef, cellOf } from "./history.js";
import { startTurnUpkeep } from "./upkeep.js";
import { refreshKnowledge, visibleUnits, knownFaction } from "./visibility.js";
import { layerOf, moveCost, FLARE_AMMO_COST, DEPLOY_MATERIAL_COST } from "./content.js";
import { flareTargets, inFlare } from "./flares.js";
import { deployOptions } from "./deploy.js";
import { canConceal, revealExposed } from "./stealth.js";
import { embarkTargets, unloadOptions, launchOptions, takeOff } from "./transport.js";

// Déplace l'unité `unitId` jusqu'en (x, y), par le chemin départagé
// (core/movement.js), case par case : la vision de sa faction se recalcule à
// chaque case, et un repérage l'interrompt (doc/rules.md/"Événements pendant
// un déplacement", lexique : "Vocabulaire").
// -> { state, status: "ok", path, stop, spotted, barred, obstacle, revealed,
// concealed, defeated, winner } | { state, status: <refus> }.
//   path     : les cases traversées, départ exclu, jusqu'à celle où l'unité
//              se trouve (vide si elle a reculé jusqu'à son départ) ;
//   stop     : "arrived" (un arrêt : sur sa destination, ou sur la dernière
//              case libre avant elle), "interrupted" (une interruption :
//              elle garde ses points restants et son action, reste prête, et
//              ne débusque personne), "ambushed" (une embuscade : un arrêt
//              sur la dernière case libre, et l'unité a fini son tour) ou
//              "blocked" (un blocage : un arrêt sur la dernière case libre,
//              l'unité garde son action) ;
//   spotted  : les ids des unités ennemies repérées en chemin, dans l'ordre
//              où elles l'ont été ; sur la dernière case, elles sont dites
//              sans interrompre ;
//   barred   : la case d'une zone que l'unité vient d'apprendre ennemie et
//              qui lui barre le chemin (une interruption), ou null ;
//   obstacle : l'id de l'unité ennemie cachée qu'elle a heurtée (embuscade,
//              blocage), désormais repérée et non furtive, ou null. Elle
//              n'est pas parmi `spotted` ni `revealed` ;
//   revealed : les ids des unités ennemies furtives que l'unité débusque en
//              s'arrêtant à côté d'elles (core/stealth.js), dans l'ordre des
//              ids ;
//   concealed: l'unité s'est dissimulée en s'arrêtant (core/stealth.js/
//              canConceal). Se déplacer met fin à sa furtivité ;
//   defeated, winner : comme pour attackUnit. Une unité qui se pose sur la
//              dernière zone de recrutement d'une faction sans unité
//              l'élimine (doc/rules.md/"Victoire et défaite", épuisement).
// `rules` : les règles réglables (zones ennemies infranchissables), celles du
// jeu par défaut.
export function moveUnit(state, content, unitId, x, y, rules = RULES) {
  const { unit, refused } = actingUnit(state, unitId, { checkDone: false });
  if (refused) return refused;
  if (unit.status !== "ready") return { state, status: "cannot_move" };
  if (unit.x === x && unit.y === y) return { state, status: "same_cell" };
  const destination = reachableCells(state, content, unitId, rules).find((cell) => cell.x === x && cell.y === y);
  if (!destination) return { state, status: "unreachable" };

  // Le trajet joué case par case, puis le recul jusqu'à la dernière case
  // libre si l'unité ne peut pas rester où il l'a laissée.
  const walk = walkPath(state, content, unit, destination.path, rules);
  const last = lastFreeIndex(state, content, unit, destination.path, walk.reached);
  const traveled = destination.path.slice(0, last + 1).map(cellOf);
  const moved = traveled.length > 0;
  const here = moved ? traveled.at(-1) : cellOf(unit);
  const cost = traveled.reduce((sum, cell) => sum + moveCost(content, unit.type, groundAt(state, content, cell.x, cell.y)), 0);
  // Tout ce qui n'est pas une interruption est un arrêt : l'unité ne se
  // déplace plus ce tour, et une embuscade lui prend aussi son action.
  const halted = walk.stop === "interrupted";
  const status = { arrived: "moved", blocked: "moved", ambushed: "done", interrupted: "ready" }[walk.stop];

  // Raconté sur l'état d'avant (ce qu'on voyait au moment des faits), puis
  // ce que la faction a appris des zones en chemin, qui lui reste.
  // Déplacer une unité qui avait passé son tour, c'est changer d'avis : la
  // marque s'efface. Se déplacer met fin à la furtivité.
  let next = moved
    ? record(state, content, { kind: "move", unit: unitRef(unit), from: cellOf(unit), to: here, path: traveled })
    : state;
  next = { ...next, zones: walk.zones };
  // Heurter une unité, même sans avoir quitté sa case, c'est s'être mis en
  // mouvement : l'unité n'est plus furtive.
  next = updateUnit(next, unitId, {
    ...here,
    status,
    passed: false,
    spent: unit.spent + cost,
    halted: halted ? moved || unit.halted : false,
    hidden: moved || walk.obstacle !== null ? false : unit.hidden,
  });
  // L'unité heurtée est repérée, et débusquée si elle était furtive ; le
  // journal le raconte, une fois l'unité posée et l'autre découverte.
  if (walk.obstacle !== null) {
    const obstacle = unitById(next, walk.obstacle);
    next = updateUnit(next, obstacle.id, { hidden: false });
    next = record(next, content, {
      kind: walk.stop === "ambushed" ? "ambush" : "block",
      unit: unitRef(unit),
      at: here,
      enemy: unitRef(obstacle),
      enemyAt: cellOf(obstacle),
    });
  }
  // Un arrêt : l'unité se dissimule si elle le peut, puis débusque les
  // unités furtives à côté d'elle. Une interruption ne fait ni l'un ni
  // l'autre.
  let concealed = false;
  let revealed = [];
  if (!halted) {
    concealed = canConceal(next, content, unitById(next, unitId));
    if (concealed) next = updateUnit(next, unitId, { hidden: true });
    const found = discover(next, content);
    next = found.state;
    revealed = found.revealed;
  }
  // Une unité qui quitte une zone en cours de capture en vide la jauge. La
  // faction qui joue a au moins cette unité : elle n'est jamais celle qui
  // perd ici.
  const settled = settleDefeats(dropAbandonedCaptures(next, content), content);
  next = refreshKnowledge(settled.state, content);
  const { defeated } = settled;
  return {
    state: next,
    status: "ok",
    path: traveled,
    stop: walk.stop,
    spotted: walk.spotted,
    barred: walk.barred,
    obstacle: walk.obstacle,
    revealed,
    concealed,
    defeated,
    winner: winningTeam(next),
  };
}

// Le trajet `path` de `unit` joué case par case, d'après la vue de sa
// faction. Avant d'entrer sur une case, l'unité peut y heurter une unité
// ennemie qu'elle ne voyait pas : de sa couche, c'est une embuscade ; de
// l'autre couche, un blocage si c'est sa destination, sinon elle la survole
// sans rien en savoir. Sur chaque case, la faction voit de là (et apprend le
// propriétaire des zones qu'elle voit) ; l'unité est interrompue si elle
// vient de repérer une unité ennemie, ou d'apprendre qu'une zone plus loin
// lui barre le chemin. -> { reached, stop, spotted, barred, obstacle, zones } :
//   reached : l'index, dans `path`, de la case atteinte (-1 : le départ) ;
//   stop    : "arrived" sur la dernière case, "interrupted", "ambushed" ou
//             "blocked" ;
//   spotted : les ids des unités repérées ; barred : la case de la zone qui
//             barre le chemin, ou null ; obstacle : l'id de l'unité heurtée
//             (embuscade, blocage), ou null ;
//   zones   : les zones telles que les factions les savent au bout du
//             trajet (ce qu'elles ont vu en chemin leur reste).
// Une unité cachée par le seul brouillard est toujours repérée une case
// avant d'être heurtée (une vision vaut au moins 1) : en pratique, ce qu'on
// heurte est furtif. Le code ne le suppose pas : est caché tout ce que la
// faction ne voit pas (core/visibility.js/visibleUnits).
function walkPath(state, content, unit, path, rules) {
  const enemy = (other) => !areAllied(state, unit.faction, other.faction);
  const layer = layerOf(content, unit.type);
  const seen = new Set(visibleUnits(state, content, unit.faction).filter(enemy).map((other) => other.id));
  const spotted = [];
  const end = (reached, stop, { barred = null, obstacle = null } = {}) => ({ reached, stop, spotted, barred, obstacle, zones: sim.zones });
  let sim = state;
  for (let i = 0; i < path.length; i += 1) {
    const last = i === path.length - 1;
    const visible = new Set(visibleUnits(sim, content, unit.faction).map((other) => other.id));
    const hit = sim.units.find((other) => other.x === path[i].x && other.y === path[i].y && enemy(other) && !visible.has(other.id));
    if (hit && layerOf(content, hit.type) === layer) return end(i - 1, "ambushed", { obstacle: hit.id });
    if (hit && last) return end(i - 1, "blocked", { obstacle: hit.id });
    sim = refreshKnowledge(updateUnit(sim, unit.id, { x: path[i].x, y: path[i].y, hidden: false }), content);
    const fresh = visibleUnits(sim, content, unit.faction).filter((other) => enemy(other) && !seen.has(other.id));
    for (const other of fresh) {
      seen.add(other.id);
      spotted.push(other.id);
    }
    if (last) return end(i, "arrived");
    const barred = barringZone(sim, content, unit, path.slice(i + 1), rules);
    if (fresh.length > 0 || barred) return end(i, "interrupted", { barred });
  }
  // Un chemin vide n'est jamais demandé (same_cell).
  throw new Error("turn : un trajet sans case.");
}

// La case de la première zone, sur le reste du trajet `rest`, que la faction
// de `unit` sait ennemie et qui lui barre le chemin : une zone qu'elle ne
// peut pas traverser, ou pas s'y arrêter si c'est la destination (les mêmes
// règles que core/movement.js). null si rien ne barre. Une unité qui capture
// passe partout.
function barringZone(state, content, unit, rest, rules) {
  if (content.units[unit.type].capture) return null;
  const crosses = layerOf(content, unit.type) !== "surface" || !rules.enemyZonesBlock;
  for (const [i, cell] of rest.entries()) {
    const zone = zoneAt(state, cell.x, cell.y);
    if (!zone) continue;
    const owner = knownFaction(zone, unit.faction);
    if (owner === null || areAllied(state, unit.faction, owner)) continue;
    if (!crosses || i === rest.length - 1) return cellOf(zone);
  }
  return null;
}

// L'index, dans `path`, de la dernière case libre à partir de `reached` :
// une case sans autre unité (une alliée qu'on traversait, une ennemie qu'on
// survolait), où l'unité a le droit de s'arrêter (pas une zone ennemie, sauf
// pour une unité qui capture). -1 : sa case de départ.
function lastFreeIndex(state, content, unit, path, reached) {
  const capturer = content.units[unit.type].capture;
  const free = ({ x, y }) => {
    if (state.units.some((other) => other.id !== unit.id && other.x === x && other.y === y)) return false;
    const zone = zoneAt(state, x, y);
    return capturer || !zone || zone.faction === null || areAllied(state, unit.faction, zone.faction);
  };
  let index = reached;
  while (index >= 0 && !free(path[index])) index -= 1;
  return index;
}

// L'unité `unitId` passe son tour (doc/rules.md/"Plateau, actions et
// déplacements") : avant
// ou après un déplacement, tant qu'elle n'a pas fini son tour. Ce n'est PAS
// une action : elle garde ce que son statut lui permet (se déplacer si elle
// ne l'a pas fait, agir), mais ne compte plus parmi les unités qui peuvent
// agir (unitsAbleToAct). Son prochain geste efface la marque.
// -> { state, status }.
export function passUnit(state, unitId) {
  const { unit, refused } = actingUnit(state, unitId);
  if (refused) return refused;
  if (unit.passed) return { state, status: "already_passed" };
  return { state: updateUnit(state, unitId, { passed: true }), status: "ok" };
}

// La zone de recrutement en (x, y) passe son tour (doc/rules.md/
// "Recrutement") : comme pour une unité, ce n'est PAS une action. Elle peut
// toujours recruter, mais ne compte plus parmi ce qui attend un ordre
// (zonesWithSomethingToDo) jusqu'à la fin du tour. -> { state, status } ;
// refus : ceux de recruitOptions (game_over, no_recruitment,
// not_your_zone, zone_occupied), puis already_passed.
export function passZone(state, content, x, y) {
  const { status } = recruitOptions(state, content, x, y);
  if (status !== "ok") return { state, status };
  if (zonePassed(state, x, y)) return { state, status: "already_passed" };
  const width = state.terrain[0].length;
  const passedZones = [...state.passedZones, { x, y }].sort((a, b) => a.y * width + a.x - (b.y * width + b.x));
  return { state: { ...state, passedZones }, status: "ok" };
}

// La zone en (x, y) a-t-elle passé son tour ?
export function zonePassed(state, x, y) {
  return state.passedZones.some((cell) => cell.x === x && cell.y === y);
}

// L'unité `attackerId` attaque l'unité `targetId` (doc/rules.md/"Combat") :
// elle tire avec sa meilleure arme, puis la cible, si elle survit et le peut,
// riposte. Tout se joue comme la prévision l'a dit (core/combat.js/forecast).
// -> { state, status: "ok", attack, riposte, defeated, winner, turnEnded } |
// { state, status: <refus> }.
//   attack   : { slot, damage, before, after } — l'arme, les dégâts, et
//              l'intégrité de la cible avant et après (0 : neutralisée,
//              retirée de la partie) ;
//   riposte  : la même chose pour la riposte (la cible de la riposte est
//              l'attaquant), ou null ;
//   defeated : les factions qui viennent de perdre, dans l'ordre de jeu ;
//   winner   : l'équipe qui vient de gagner, ou null ;
//   promoted : null, ou { unitId, level } quand l'unité qui a neutralisé
//              l'autre (l'attaquant, ou la cible à la riposte) vient de
//              monter de niveau (gainExperience) ;
//   turnEnded: null, ou { newRound } quand la faction qui joue vient de
//              perdre (son attaquant, sa dernière unité, est tombé à la
//              riposte) : son tour s'est fini de lui-même, comme par endTurn.
// Chaque tir coûte ses munitions, riposte comprise. L'attaquant a fini son
// tour, sans marque de tour passé.
export function attackUnit(state, content, attackerId, targetId) {
  const { unit: attacker, refused } = actingUnit(state, attackerId);
  if (refused) return refused;
  const plan = forecast(state, content, attackerId, targetId);
  if (!plan) return { state, status: "cannot_attack" };

  const target = unitById(state, targetId);
  // Une unité furtive qui attaque au contact est débusquée (doc/rules.md/
  // "Événements pendant un déplacement") : on la voit tirer.
  const unmasked = attacker.hidden && Math.abs(attacker.x - target.x) + Math.abs(attacker.y - target.y) === 1;
  const fire = (shooter, slot) => shooter.ammo - content.units[shooter.type].weapons[slot].ammoCost;
  const targetAfter = Math.max(0, target.integrity - plan.damage);
  const attack = { slot: plan.slot, damage: plan.damage, before: target.integrity, after: targetAfter };
  let riposte = null;
  let attackerAfter = attacker.integrity;
  let targetAmmo = target.ammo;
  if (plan.riposte) {
    attackerAfter = Math.max(0, attacker.integrity - plan.riposte.damage);
    riposte = { slot: plan.riposte.slot, damage: plan.riposte.damage, before: attacker.integrity, after: attackerAfter };
    targetAmmo = fire(target, plan.riposte.slot);
  }
  // Celle qui neutralise l'autre gagne un point d'expérience : l'attaquant,
  // ou la cible à la riposte (jamais les deux : une cible neutralisée ne
  // riposte pas).
  const victorId = targetAfter === 0 ? attackerId : attackerAfter === 0 ? targetId : null;
  let promoted = null;
  // Les deux unités changées ; une unité à 0 d'intégrité est retirée.
  const units = state.units
    .map((unit) => {
      let changed = unit;
      if (unit.id === attackerId) {
        changed = { ...unit, status: "done", passed: false, integrity: attackerAfter, ammo: fire(attacker, plan.slot), hidden: unit.hidden && !unmasked };
      }
      if (unit.id === targetId) changed = { ...unit, integrity: targetAfter, ammo: targetAmmo };
      if (unit.id === victorId) {
        const gained = gainExperience(changed);
        if (gained.level !== changed.level) promoted = { unitId: unit.id, level: gained.level };
        changed = gained;
      }
      return changed;
    })
    .filter((unit) => unit.integrity > 0);

  // L'attaque, puis la riposte, chacune son entrée d'historique, puis la
  // montée de niveau.
  const victor = promoted && unitById({ units }, promoted.unitId);
  // Racontées sur l'état d'avant (ce qu'on voyait au moment du tir), puis
  // les unités changées.
  // Débusqué, l'attaquant se raconte d'abord, puis se voit tirer.
  const seen = unmasked ? updateUnit(state, attackerId, { hidden: false }) : state;
  const told = {
    ...record(
      seen,
      content,
      ...(unmasked ? [{ kind: "reveal", unit: unitRef(attacker), at: cellOf(attacker) }] : []),
      { kind: "attack", unit: unitRef(attacker), from: cellOf(attacker), target: unitRef(target), to: cellOf(target), before: attack.before, after: attack.after },
    ...(riposte
      ? [{ kind: "riposte", unit: unitRef(target), from: cellOf(target), target: unitRef(attacker), to: cellOf(attacker), before: riposte.before, after: riposte.after }]
      : []),
      ...(victor ? [{ kind: "levelUp", unit: unitRef(victor), at: cellOf(victor), level: victor.level }] : [])
    ),
    units,
  };
  // Une unité neutralisée sur une zone qu'elle capturait en vide la jauge ;
  // puis la défaite par épuisement se vérifie, comme après chaque action.
  const settled = settleDefeats(dropAbandonedCaptures(told, content), content);
  let next = settled.state;
  let defeated = settled.defeated;
  // Une faction qui a perdu ne joue plus : si c'est celle qui joue, son tour
  // passe à la suivante encore en jeu (même quand la partie est finie, pour
  // que la faction courante ne soit jamais une faction vaincue).
  let turnEnded = null;
  if (defeated.includes(state.currentFaction)) {
    const passed = passTurn(next, content, RULES);
    next = passed.state;
    defeated = inPlayOrder(state, [...defeated, ...passed.defeated]);
    turnEnded = { newRound: passed.newRound };
  }
  next = refreshKnowledge(next, content);
  return { state: next, status: "ok", attack, riposte, defeated, winner: winningTeam(next), promoted, turnEnded };
}

// L'unité `attackerId` attaque la zone en (x, y) (doc/rules.md/"Les zones",
// "Combat"). Tout se joue comme la prévision l'a dit (core/combat.js/
// zoneForecast) : la zone perd son intégrité, et devient neutre si elle
// tombe à 0, sauf un quartier général, qui reste à sa faction. Sa jauge de
// capture reste : l'infanterie qui la capturait conclut sur une zone neutre.
// -> { state, status: "ok", zone, attack, defeated, winner } |
// { state, status: <refus> }.
//   zone     : la zone telle qu'AVANT l'attaque (la vue la nomme d'après son
//              propriétaire d'alors) ;
//   attack   : { slot, damage, before, after, neutralized }, la prévision ;
//   defeated : les factions qui viennent de perdre (une zone de recrutement
//              rendue neutre peut épuiser une faction sans unité), dans
//              l'ordre de jeu ; jamais celle qui joue ;
//   winner   : l'équipe qui vient de gagner, ou null.
// Une zone ne riposte pas, et la rendre neutre ne rapporte aucune
// expérience. Le tir coûte ses munitions ; l'attaquant a fini son tour,
// sans marque de tour passé, et, furtif au contact, est débusqué.
export function attackZone(state, content, attackerId, x, y) {
  const { unit: attacker, refused } = actingUnit(state, attackerId);
  if (refused) return refused;
  const plan = zoneForecast(state, content, attackerId, x, y);
  if (!plan) return { state, status: "cannot_attack" };

  const zone = zoneAt(state, x, y);
  const unmasked = attacker.hidden && Math.abs(attacker.x - x) + Math.abs(attacker.y - y) === 1;
  const ammo = attacker.ammo - content.units[attacker.type].weapons[plan.slot].ammoCost;
  const { slot, damage, before, after, neutralized } = plan;
  const attack = { slot, damage, before, after, neutralized };
  // Racontée sur l'état d'avant (ce qu'on voyait au moment du tir) ;
  // débusqué, l'attaquant se raconte d'abord, puis se voit tirer.
  const seen = unmasked ? updateUnit(state, attackerId, { hidden: false }) : state;
  const told = record(
    seen,
    content,
    ...(unmasked ? [{ kind: "reveal", unit: unitRef(attacker), at: cellOf(attacker) }] : []),
    { kind: "zoneAttack", unit: unitRef(attacker), from: cellOf(attacker), zone: zoneRef(zone), at: cellOf(zone), before, after, neutralized }
  );
  const changed = {
    ...updateUnit(told, attackerId, { status: "done", passed: false, ammo, hidden: attacker.hidden && !unmasked }),
    zones: told.zones.map((other) => (other.x === x && other.y === y ? { ...other, integrity: after, faction: neutralized ? null : other.faction } : other)),
  };
  // La défaite par épuisement se vérifie, comme après chaque action : la
  // faction qui joue n'y perd rien, elle n'a rien perdu.
  const settled = settleDefeats(changed, content);
  const next = refreshKnowledge(settled.state, content);
  return { state: next, status: "ok", zone, attack, defeated: settled.defeated, winner: winningTeam(next) };
}

// Une neutralisation de plus pour `unit` (doc/rules.md/"Niveaux et
// expérience") : quand son expérience atteint son niveau plus 1, elle monte
// d'un niveau et repart de 0. Au niveau maximum (le dernier de
// config/rules.js, `levels`), rien ne change. -> l'unité changée.
function gainExperience(unit) {
  if (unit.level === RULES.levels.length - 1) return unit;
  const experience = unit.experience + 1;
  return experience === unit.level + 1 ? { ...unit, level: unit.level + 1, experience: 0 } : { ...unit, experience };
}

// L'unité `unitId` capture la zone de sa case (doc/rules.md/"Capture") : la
// jauge de la zone monte de l'intégrité de l'unité, comme la prévision l'a dit
// (core/capture.js/captureForecast). Au seuil, la zone passe à la faction de
// l'unité, jauge vidée, intégrité gardée ; un quartier général devient son
// type de repli (core/content.js, `fallback`), et sa faction perd.
// -> { state, status: "ok", zone, progress, threshold, complete, defeated,
// winner } | { state, status: <refus> }.
//   zone      : la zone telle qu'AVANT la capture (la vue la nomme d'après
//               son propriétaire d'alors) ;
//   progress, threshold, complete : la jauge atteinte, le seuil, et si la
//               zone est prise ;
//   defeated  : les factions qui viennent de perdre (celle du quartier
//               général pris), dans l'ordre de jeu ;
//   winner    : l'équipe qui vient de gagner, ou null.
// L'unité a fini son tour, sans marque de tour passé, et porte la marque de
// capture : la jauge survivra à la fin du tour. Capturer ne fait jamais
// perdre la faction qui joue : son tour continue.
export function captureZone(state, content, unitId) {
  const { unit, refused } = actingUnit(state, unitId);
  if (refused) return refused;
  const plan = captureForecast(state, content, unitId);
  if (!plan) return { state, status: "cannot_capture" };

  const { zone, progress, threshold, complete } = plan;
  const type = content.zones[zone.type];
  // Prise : la zone change de faction ; sinon, sa jauge monte.
  const after = !complete
    ? { ...zone, capture: progress }
    : { ...zone, faction: unit.faction, capture: 0, type: type.headquarters ? type.fallback : zone.type };
  // Racontée sur l'état d'avant, puis jouée.
  let next = record(
    state,
    content,
    complete
      ? { kind: "taken", at: cellOf(zone), zone: zoneRef(zone), faction: unit.faction }
      : { kind: "capture", unit: unitRef(unit), at: cellOf(zone), zone: zoneRef(zone), progress, threshold }
  );
  next = updateUnit(next, unitId, { status: "done", passed: false, captured: true });
  next = { ...next, zones: next.zones.map((other) => (other === zone ? after : other)) };
  next = discover(next, content).state;
  // Un quartier général appartient toujours à une faction (core/game.js) :
  // le prendre la fait perdre. Puis l'épuisement se vérifie : une zone de
  // recrutement prise peut être la dernière d'une faction sans unité.
  const taken = complete && type.headquarters ? [zone.faction] : [];
  const settled = settleDefeats(defeatFactions(next, content, taken), content);
  const defeated = inPlayOrder(state, [...taken, ...settled.defeated]);
  const seen = refreshKnowledge(settled.state, content);
  return { state: seen, status: "ok", zone, progress, threshold, complete, defeated, winner: winningTeam(seen) };
}

// La faction qui joue écrit son carnet (`notes` de l'état, core/game.js) :
// `notes`, un objet JSON, remplace celui qu'elle avait. Ce n'est pas un geste
// de jeu : rien ne bouge, rien ne se raconte dans les journaux, aucune autre
// faction n'en apprend rien. L'IA y garde sa mémoire (doc/ai.md/"La
// mémoire"). Seulement la faction qui joue, et pour elle-même.
// -> { state, status }.
export function writeNotes(state, notes) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  if (!isPlainObject(notes) || !isJsonValue(notes)) return { state, status: "invalid_notes" };
  return { state: { ...state, notes: { ...state.notes, [state.currentFaction]: structuredClone(notes) } }, status: "ok" };
}

// La faction qui joue recrute une unité de type `unitType` sur sa zone en
// (x, y) (doc/rules.md/"Recrutement") : la zone doit recruter ce type, être
// à elle et libre de toute unité, et la faction doit en avoir les fonds.
// -> { state, status: "ok", unitId } | { state, status: <refus> }.
//   unitId : l'id de la nouvelle unité, le prochain (nextUnitId), jamais
//            réutilisé. Son numéro, lui, est le plus petit libre pour sa
//            faction et son type (core/game.js/freeUnitNumber).
// Elle ne se dissimule pas : elle ne s'est pas déplacée (core/stealth.js).
// Le coût est retiré de ses fonds. L'unité apparaît sur la zone, indemne et
// pleinement armée, mais a fini son tour : elle ne peut ni se déplacer ni
// agir avant le prochain.
export function recruitUnit(state, content, x, y, unitType) {
  const recruitment = recruitOptions(state, content, x, y);
  if (recruitment.status !== "ok") return { state, status: recruitment.status };
  const option = recruitment.options.find((candidate) => candidate.type === unitType);
  if (!option) return { state, status: "not_recruitable" };
  if (!option.affordable) return { state, status: "insufficient_funds" };

  const unitId = state.nextUnitId;
  const unit = {
    id: unitId,
    type: unitType,
    faction: state.currentFaction,
    number: freeUnitNumber(state, state.currentFaction, unitType),
    x,
    y,
    status: "done",
    passed: false,
    captured: false,
    integrity: MAX_INTEGRITY,
    ammo: content.units[unitType].ammo,
    materials: content.units[unitType].materials,
    level: 0,
    experience: 0,
    hidden: false,
    spent: 0,
    halted: false,
    cargo: [],
  };
  const zone = zoneAt(state, x, y);
  const next = {
    ...record(state, content, { kind: "recruit", at: { x, y }, zone: zoneRef(zone), unit: unitRef(unit) }),
    // Le plus grand id : la liste reste triée.
    units: [...state.units, unit],
    nextUnitId: unitId + 1,
    factions: state.factions.map((faction) => (faction.id === state.currentFaction ? { ...faction, funds: faction.funds - option.cost } : faction)),
  };
  return { state: refreshKnowledge(next, content), status: "ok", unitId };
}

// L'unité `unitId` embarque dans le transport `transportId` (doc/rules.md/
// "Transport d'unités") : elle quitte sa case et la carte, rangée à son bord
// avec ce qui dure d'un tour à l'autre (core/game.js, `cargo`). Le transport
// a fini son tour. -> { state, status: "ok" } | { state, status: <refus> }.
// Une unité qui capturait laisse la jauge se vider.
export function embarkUnit(state, content, unitId, transportId) {
  const { unit, refused } = actingUnit(state, unitId);
  if (refused) return refused;
  if (!embarkTargets(state, content, unitId).includes(transportId)) return { state, status: "cannot_embark" };

  const transport = unitById(state, transportId);
  // Raconté sur l'état d'avant : qui voyait la case de l'unité l'a vue
  // embarquer.
  let next = record(state, content, { kind: "embark", unit: unitRef(unit), at: cellOf(unit), transport: unitRef(transport), transportAt: cellOf(transport) });
  const carried = lastingPart(unit);
  next = {
    ...next,
    units: next.units
      .filter((other) => other.id !== unitId)
      .map((other) => (other.id === transportId ? { ...other, status: "done", passed: false, cargo: [...other.cargo, carried].sort((a, b) => a.id - b.id) } : other)),
  };
  return { state: refreshKnowledge(dropAbandonedCaptures(next, content), content), status: "ok" };
}

// Le transport `transportId` débarque l'unité `unitId`, à son bord, en
// (x, y) (doc/rules.md/"Transport d'unités"). Débarquer met fin à son
// déplacement : c'est un arrêt, qui débusque d'abord les unités furtives à
// côté de lui (un transport interrompu ne l'avait pas fait). Si la case en
// cachait une, le débarquement n'a pas lieu : l'unité reste à bord, et le
// transport a fini son tour. Sinon l'unité est posée, au tour fini, visible,
// et débusque à son tour ses voisines furtives ; le transport a fini son
// tour.
// -> { state, status: "ok", unloaded, revealed, defeated, winner } |
// { state, status: <refus> }.
//   unloaded : l'unité a été débarquée ;
//   revealed : les ids des unités ennemies furtives débusquées, par l'arrêt
//              du transport puis par l'unité posée ;
//   defeated, winner : comme pour moveUnit (une unité posée sur la dernière
//              zone de recrutement d'une faction sans unité l'élimine).
export function unloadUnit(state, content, transportId, unitId, x, y) {
  const { unit: transport, refused } = actingUnit(state, transportId);
  if (refused) return refused;
  const carried = transport.cargo.find((unit) => unit.id === unitId);
  if (!carried) return { state, status: "not_aboard" };
  const option = unloadOptions(state, content, transportId).find((entry) => entry.unitId === unitId);
  if (!option || !option.cells.some((cell) => cell.x === x && cell.y === y)) return { state, status: "cannot_unload" };

  // L'arrêt du transport.
  const stopped = discover(updateUnit(state, transportId, { halted: false }), content);
  let next = stopped.state;
  const revealed = [...stopped.revealed];
  const done = { status: "done", passed: false, halted: false };
  if (next.units.some((unit) => unit.x === x && unit.y === y)) {
    next = refreshKnowledge(updateUnit(next, transportId, done), content);
    return { state: next, status: "ok", unloaded: false, revealed, defeated: [], winner: null };
  }
  // Raconté avant que l'unité soit posée : qui voyait la case l'a vue
  // apparaître.
  next = record(next, content, { kind: "unload", unit: unitRef(transport), at: cellOf(transport), cargo: unitRef(carried), to: { x, y } });
  const placed = { ...carried, x, y, status: "done", passed: false, captured: false, hidden: false, spent: 0, halted: false, cargo: [] };
  next = {
    ...next,
    units: [...next.units.map((unit) => (unit.id === transportId ? { ...unit, ...done, cargo: unit.cargo.filter((other) => other.id !== unitId) } : unit)), placed].sort((a, b) => a.id - b.id),
  };
  const found = discover(next, content);
  revealed.push(...found.revealed);
  const settled = settleDefeats(found.state, content);
  next = refreshKnowledge(settled.state, content);
  return { state: next, status: "ok", unloaded: true, revealed, defeated: settled.defeated, winner: winningTeam(next) };
}

// L'unité `unitId` déploie une unité de type `unitType` en (x, y)
// (doc/rules.md/"Matériaux et déploiement") : une action, avant ou après son
// déplacement, qui finit son tour. Déployer met fin à son déplacement : c'est
// un arrêt, qui débusque d'abord les unités furtives à côté d'elle. Si la
// case en cachait une, le déploiement n'a pas lieu, rien n'est payé, et
// l'unité a quand même fini son tour. Sinon la faction paie le coût de la
// nouvelle unité, l'unité dépense DEPLOY_MATERIAL_COST matériau, et la
// nouvelle unité apparaît comme une recrue (recruitUnit) : indemne, pleine,
// au tour fini ; elle débusque à son tour ses voisines furtives.
// -> { state, status: "ok", deployed, unitId, revealed } | { state, status:
// <refus> }.
//   deployed : la nouvelle unité a été posée ;
//   unitId   : son id, ou null ;
//   revealed : les ids des unités ennemies furtives débusquées, par l'arrêt
//              puis par la nouvelle unité.
export function deployUnit(state, content, unitId, unitType, x, y) {
  const { unit, refused } = actingUnit(state, unitId);
  if (refused) return refused;
  const option = deployOptions(state, content, unitId).find((entry) => entry.type === unitType);
  if (!option || !option.cells.some((cell) => cell.x === x && cell.y === y)) return { state, status: "cannot_deploy" };
  if (!option.affordable) return { state, status: "insufficient_funds" };

  // L'arrêt de l'unité, qui finit son tour.
  const done = { status: "done", passed: false, halted: false };
  const stopped = discover(updateUnit(state, unitId, { halted: false }), content);
  let next = stopped.state;
  const revealed = [...stopped.revealed];
  if (next.units.some((other) => other.x === x && other.y === y)) {
    next = refreshKnowledge(updateUnit(next, unitId, done), content);
    return { state: next, status: "ok", deployed: false, unitId: null, revealed };
  }
  const newId = next.nextUnitId;
  const recruit = {
    id: newId,
    type: unitType,
    faction: unit.faction,
    number: freeUnitNumber(next, unit.faction, unitType),
    x,
    y,
    status: "done",
    passed: false,
    captured: false,
    integrity: MAX_INTEGRITY,
    ammo: content.units[unitType].ammo,
    materials: content.units[unitType].materials,
    level: 0,
    experience: 0,
    hidden: false,
    spent: 0,
    halted: false,
    cargo: [],
  };
  // Raconté avant que la recrue soit posée : qui voyait la case l'a vue
  // apparaître.
  next = record(next, content, { kind: "deploy", unit: unitRef(unit), at: cellOf(unit), recruit: unitRef(recruit), to: { x, y } });
  next = updateUnit(next, unitId, { ...done, materials: unit.materials - DEPLOY_MATERIAL_COST });
  next = {
    ...next,
    // Le plus grand id : la liste reste triée.
    units: [...next.units, recruit],
    nextUnitId: newId + 1,
    factions: next.factions.map((faction) => (faction.id === unit.faction ? { ...faction, funds: faction.funds - option.cost } : faction)),
  };
  const found = discover(next, content);
  revealed.push(...found.revealed);
  return { state: refreshKnowledge(found.state, content), status: "ok", deployed: true, unitId: newId, revealed };
}

// L'unité `unitId` tire une fusée éclairante sur la case (x, y)
// (doc/rules.md/"Fusées éclairantes") : une action, avant ou après son
// déplacement, qui lui coûte FLARE_AMMO_COST munition et finit son tour. La
// fusée reste allumée jusqu'au début du tour suivant de sa faction : sa
// faction et ses alliés voient les cases qu'elle éclaire, et aucune unité
// ennemie ne s'y rend furtive. Les unités ennemies furtives qu'elle éclaire
// sont débusquées sur-le-champ.
// -> { state, status: "ok", revealed } | { state, status: <refus> }.
//   revealed : les ids des unités ennemies débusquées, dans l'ordre des ids.
export function fireFlare(state, content, unitId, x, y) {
  const { unit, refused } = actingUnit(state, unitId);
  if (refused) return refused;
  if (!flareTargets(state, content, unitId).some((cell) => cell.x === x && cell.y === y)) return { state, status: "cannot_flare" };

  const { radius } = content.units[unit.type].flare;
  // Une fusée se voit de loin : tous les journaux la racontent, le tireur
  // seulement pour qui le voit (core/history.js).
  let next = record(state, content, { kind: "flare", unit: unitRef(unit), at: cellOf(unit), to: { x, y } });
  next = updateUnit(next, unitId, { status: "done", passed: false, ammo: unit.ammo - FLARE_AMMO_COST });
  next = { ...next, flares: [...next.flares, { faction: unit.faction, x, y, radius }] };
  // Les unités ennemies furtives éclairées sont débusquées, chacune racontée
  // comme toute découverte.
  const lit = next.units.filter((other) => other.hidden && !areAllied(next, other.faction, unit.faction) && inFlare({ x, y }, radius, other));
  for (const other of lit) next = updateUnit(next, other.id, { hidden: false });
  if (lit.length > 0) next = record(next, content, ...lit.map((other) => ({ kind: "reveal", unit: unitRef(other), at: cellOf(other) })));
  return { state: refreshKnowledge(next, content), status: "ok", revealed: lit.map((other) => other.id) };
}

// Le transport `transportId` fait décoller l'unité `unitId`, à son bord,
// jusqu'en (x, y) (doc/rules.md/"Transport d'unités", le décollage). C'est
// d'abord l'arrêt du transport, qui débusque les unités furtives à côté de
// lui, comme avant un débarquement. Puis l'unité part de sa case, avec tout
// son mouvement, et son déplacement se joue comme tout autre (moveUnit :
// repérages, interruption, embuscade, blocage) ; elle garde ensuite ce
// qu'un déplacement laisse : agir, ou se déplacer encore après une
// interruption. Le transport a fini son tour, quoi qu'il arrive.
// Le décollage est manqué, et l'unité reste à bord, si l'arrêt du transport
// a découvert de quoi rendre la destination inaccessible, ou si l'unité ne
// quitte pas la case du transport (heurtée dès sa première case).
// -> { state, status: "ok", launched, path, stop, spotted, barred,
// obstacle, revealed, concealed, defeated, winner } | { state, status:
// <refus> }.
//   launched : l'unité a quitté le transport ;
//   revealed : les unités débusquées par l'arrêt du transport, puis par
//              l'unité ;
//   le reste : comme pour moveUnit (vide ou null quand l'arrêt du
//              transport a suffi à manquer le décollage).
export function launchUnit(state, content, transportId, unitId, x, y, rules = RULES) {
  const { unit: transport, refused } = actingUnit(state, transportId);
  if (refused) return refused;
  const carried = transport.cargo.find((unit) => unit.id === unitId);
  if (!carried) return { state, status: "not_aboard" };
  const option = launchOptions(state, content, transportId, rules).find((entry) => entry.unitId === unitId);
  if (!option || !option.cells.some((cell) => cell.x === x && cell.y === y)) return { state, status: "cannot_launch" };

  // L'arrêt du transport, qui finit son tour.
  const done = { status: "done", passed: false, halted: false };
  const stopped = discover(updateUnit(state, transportId, { halted: false }), content);
  // Raconté avant le décollage : qui voit le transport voit l'unité en
  // partir ; son trajet se raconte ensuite comme tout déplacement.
  let next = record(stopped.state, content, { kind: "launch", unit: unitRef(transport), at: cellOf(transport), cargo: unitRef(carried) });
  next = takeOff(next, transportId, unitId);
  next = updateUnit(next, transportId, { ...done, cargo: transport.cargo.filter((other) => other.id !== unitId) });
  const moved = moveUnit(next, content, unitId, x, y, rules);
  if (moved.status !== "ok") {
    // Ce que l'arrêt a découvert barre la route : l'unité n'est pas partie.
    const kept = refreshKnowledge(updateUnit(stopped.state, transportId, done), content);
    const nothing = { path: [], stop: "blocked", spotted: [], barred: null, obstacle: null, concealed: false, defeated: [], winner: null };
    return { ...nothing, state: kept, status: "ok", launched: false, revealed: stopped.revealed };
  }
  const revealed = [...stopped.revealed, ...moved.revealed];
  if (moved.path.length > 0) return { ...moved, launched: true, revealed };
  // Restée sur la case du transport : elle remonte à bord, avec ce qui dure
  // d'un tour à l'autre (voir embarkUnit).
  const back = lastingPart(unitById(moved.state, unitId));
  const aboard = {
    ...moved.state,
    units: moved.state.units
      .filter((other) => other.id !== unitId)
      .map((other) => (other.id === transportId ? { ...other, cargo: [...other.cargo, back].sort((a, b) => a.id - b.id) } : other)),
  };
  return { ...moved, state: refreshKnowledge(aboard, content), launched: false, revealed };
}

// La faction qui joue finit son tour : la suivante dans l'ordre de jeu, en
// sautant les factions qui ont perdu, prend la main ; ses unités
// redeviennent prêtes, sans marque de tour passé, et elle touche son revenu
// (core/game.js/collectIncome). Quand l'ordre de jeu
// repart du début, un nouveau tour global commence. Toujours accepté tant
// que la partie continue, même s'il reste des unités prêtes : c'est au joueur
// de décider (la vue peut demander confirmation).
// -> { state, status: "ok", newRound, defeated, winner } |
// { state, status: "game_over" }.
//   newRound : un nouveau tour global vient de commencer ;
//   defeated : les factions qui ont perdu au passage, par épuisement, dans
//              l'ordre de jeu (voir passTurn) ;
//   winner   : l'équipe qui vient de gagner, ou null.
// `rules` : les valeurs des règles (config/rules.js), celles du jeu par
// défaut.
export function endTurn(state, content, rules = RULES) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const passed = passTurn(state, content, rules);
  return { ...passed, status: "ok", winner: winningTeam(passed.state) };
}

// Le passage de la main, sans condition : partagé par endTurn et par la
// défaite de la faction qui joue. -> { state, newRound, defeated }.
//   1. fin du tour de la faction qui joue : la jauge d'une zone se vide si
//      son unité posée dessus n'a pas capturé pendant ce tour
//      (doc/rules.md/"Capture"), et ses marques de capture s'effacent ;
//      puis chacune de ses unités qui le peut se dissimule, qu'elle ait
//      bougé ou non (core/stealth.js/canConceal) ;
//   2. début du tour suivant : la défaite par épuisement se vérifie
//      (doc/rules.md/"Victoire et défaite", moment de la vérification) ;
//   3. la faction suivante encore en jeu prend la main ; ses unités
//      interrompues débusquent les unités furtives à côté d'elles
//      (core/stealth.js) ; elle touche son revenu, puis ses réparations et
//      son réapprovisionnement (core/upkeep.js).
// Au moins une faction reste en jeu : une défaite se décide toujours après
// une action qui laisse au moins une unité sur la carte (celle qui a agi ou
// sa cible), dont la faction n'est pas épuisée.
function passTurn(state, content, rules) {
  const leaving = state.currentFaction;
  const zones = state.zones.map((zone) => {
    if (zone.capture === 0) return zone;
    const unit = state.units.find((other) => other.x === zone.x && other.y === zone.y);
    return unit.faction === leaving && !unit.captured ? { ...zone, capture: 0 } : zone;
  });
  const unmarked = state.units.map((unit) => (unit.captured ? { ...unit, captured: false } : unit));
  // Les fusées de la faction qui part restent allumées : elles éclairent
  // jusqu'à son prochain tour. Ses zones qui avaient passé leur tour
  // l'oublient : la marque ne vaut que pour le tour.
  const cleared = { ...state, units: unmarked, zones, passedZones: [] };
  const concealed = unmarked.map((unit) =>
    unit.faction === leaving && !unit.hidden && canConceal(cleared, content, unit) ? { ...unit, hidden: true } : unit
  );
  const settled = settleDefeats({ ...cleared, units: concealed }, content);
  const ended = settled.state;

  const count = ended.factions.length;
  const index = ended.factions.findIndex((faction) => faction.id === leaving);
  let step = 1;
  while (step < count && ended.factions[(index + step) % count].defeated) step += 1;
  const newRound = index + step >= count;
  const currentFaction = ended.factions[(index + step) % count].id;
  // Ses unités redeviennent prêtes, sans points dépensés ; celles qu'une
  // interruption avait laissées en place s'y arrêtent enfin, et débusquent
  // plus bas les unités furtives à côté d'elles.
  const fresh = { status: "ready", passed: false, spent: 0, halted: false };
  const units = ended.units.map((unit) =>
    unit.faction === currentFaction && Object.entries(fresh).some(([field, value]) => unit[field] !== value) ? { ...unit, ...fresh } : unit
  );
  const turn = newRound ? ended.turn + 1 : ended.turn;
  // Le journal de la faction qui prend la main perd son tour précédent ;
  // puis les en-têtes du tour qui commence, publics, s'écrivent dans tous.
  const journals = { ...ended.journals, [currentFaction]: pruneHistory(ended.journals[currentFaction], currentFaction) };
  const headers = [...(newRound ? [{ kind: "round", turn }] : []), { kind: "turn", faction: currentFaction }];
  // Les fusées de la faction qui prend la main s'éteignent.
  const flares = ended.flares.filter((flare) => flare.faction !== currentFaction);
  const headed = record({ ...ended, units, journals, flares, currentFaction, turn }, content, ...headers);
  const next = discover(headed, content).state;
  const paid = collectIncome(next, content, currentFaction, rules);
  return { state: refreshKnowledge(startTurnUpkeep(paid, content, currentFaction, rules), content), newRound, defeated: settled.defeated };
}

// Les actions que l'unité `unitId` peut faire MAINTENANT, dans l'ordre où les
// proposer : -> ["capture", "move", "attack", "flare", "deploy", "launch", "unload", "embark", "pass"], ou une
// partie de cette liste, ou
// [] (partie gagnée, unité inconnue, d'une autre faction que celle qui joue,
// ou qui a fini son tour).
//   capture : capturer, si la zone de sa case est capturable par elle
//            (core/capture.js/captureForecast). En premier : c'est le geste
//            qu'une unité qui capture fait le plus souvent sur une zone,
//            qu'elle y arrive ou qu'elle y soit déjà ;
//   move   : se déplacer, si l'unité est prête et qu'au moins une case autre
//            que la sienne lui est accessible ;
//   attack : attaquer, si au moins une unité ou une zone est attaquable de
//            sa case (core/combat.js/attackTargets, attackableZones) ;
//   flare  : tirer une fusée éclairante, si l'unité en tire et qu'il lui
//            reste de quoi (core/flares.js/flareTargets) ;
//   deploy : déployer, si l'unité peut payer au moins un type qu'elle
//            déploie, avec une case où le poser (core/deploy.js/
//            deployOptions) ;
//   launch : faire décoller, si c'est un transport qui fait décoller au
//            moins une des unités à son bord (core/transport.js/
//            launchOptions) ;
//   unload : débarquer, si c'est un transport qui peut poser au moins une
//            des unités à son bord (core/transport.js/unloadOptions) ;
//   embark : embarquer, si au moins un transport adjacent peut la prendre
//            (core/transport.js/embarkTargets) ;
//   pass : passer son tour, si elle ne l'a pas déjà passé. Toujours en
//          dernier : c'est le choix de ne rien faire.
// Une unité qui a passé son tour garde ses autres actions : le joueur peut
// changer d'avis.
// Chaque action ajoutée par une étape (attaquer, capturer...) prend sa place
// ici, avec sa condition. La vue en fait un menu ; une action proposée ici
// doit toujours être acceptée par sa transaction.
export function availableActions(state, content, unitId) {
  const unit = unitById(state, unitId);
  if (winningTeam(state) !== null || !unit || unit.faction !== state.currentFaction || unit.status === "done") return [];
  const actions = [];
  // Capturer d'abord : une unité posée sur une zone commencée la finit
  // presque toujours.
  if (captureForecast(state, content, unitId) !== null) actions.push("capture");
  // La case de départ est toujours accessible (coût 0) : il faut en trouver
  // une SECONDE pour qu'il y ait un déplacement possible.
  if (unit.status === "ready" && reachableCells(state, content, unitId).length > 1) actions.push("move");
  if (attackTargets(state, content, unitId).length > 0 || attackableZones(state, content, unitId).length > 0) actions.push("attack");
  if (flareTargets(state, content, unitId).length > 0) actions.push("flare");
  if (deployOptions(state, content, unitId).some((option) => option.affordable)) actions.push("deploy");
  if (launchOptions(state, content, unitId).length > 0) actions.push("launch");
  if (unloadOptions(state, content, unitId).length > 0) actions.push("unload");
  if (embarkTargets(state, content, unitId).length > 0) actions.push("embark");
  if (!unit.passed) actions.push("pass");
  return actions;
}

// Les unités de la faction qui joue qui n'ont ni fini ni passé leur tour,
// dans l'ordre des ids : ce qui reste à jouer avant de finir le tour.
export function unitsAbleToAct(state) {
  return state.units.filter((unit) => unit.faction === state.currentFaction && unit.status !== "done" && !unit.passed);
}

// Celles qui ont encore quelque chose à faire : en attente
// (unitsAbleToAct), avec au moins une action autre que passer leur tour.
// Une unité arrivée là où rien ne s'offre à elle n'en est pas, ni une unité
// prête qui ne peut ni bouger ni agir : la faire passer à la main ne serait
// qu'une corvée. Rien ne s'écrit dans l'état : la liste se recalcule à
// chaque fois, et une unité y revient d'elle-même quand un geste lui ouvre
// une action (un ennemi à portée, un transport à côté).
export function unitsWithSomethingToDo(state, content) {
  return unitsAbleToAct(state).filter((unit) => hasSomethingToDo(state, content, unit.id));
}

// Les zones de la faction qui joue qui attendent un ordre, dans l'ordre de
// lecture : libres, qui peuvent payer au moins un des types qu'elles
// recrutent (core/recruit.js/recruitOptions), et qui n'ont pas passé leur
// tour (passZone). Comme pour les unités, rien ne s'écrit : une zone
// libérée, ou des fonds qui rentrent, et elle y revient.
export function zonesWithSomethingToDo(state, content) {
  return state.zones.filter((zone) => {
    if (zone.faction !== state.currentFaction || zonePassed(state, zone.x, zone.y)) return false;
    const recruitment = recruitOptions(state, content, zone.x, zone.y);
    return recruitment.status === "ok" && recruitment.options.some((option) => option.affordable);
  });
}

// L'unité `unitId` a-t-elle une action à faire autre que passer son tour ?
// Faux pour une unité qui a fini ou passé son tour, d'une autre faction que
// celle qui joue, ou inconnue (availableActions n'en propose aucune).
export function hasSomethingToDo(state, content, unitId) {
  return availableActions(state, content, unitId).some((action) => action !== "pass");
}

// Les factions `factionIds` perdent (doc/rules.md/"Victoire et défaite") :
// marquées vaincues, leurs unités retirées, leurs zones neutres avec
// l'intégrité qu'elles avaient, un quartier général changé en son type de
// repli. Les jauges des zones qu'elles capturaient se vident. -> le nouvel
// état (le même objet sans faction à vaincre). Passer la main, si la faction
// qui joue a perdu, reste à l'appelant.
function defeatFactions(state, content, factionIds) {
  if (factionIds.length === 0) return state;
  const factions = state.factions.map((faction) => (factionIds.includes(faction.id) ? { ...faction, defeated: true } : faction));
  const units = state.units.filter((unit) => !factionIds.includes(unit.faction));
  // Racontée à tous, puis le journal d'une faction vaincue se vide : elle ne
  // jouera plus.
  const told = record(state, content, ...factionIds.map((faction) => ({ kind: "defeat", faction })));
  const journals = { ...told.journals, ...Object.fromEntries(factionIds.map((id) => [id, []])) };
  const zones = state.zones.map((zone) => {
    if (!factionIds.includes(zone.faction)) return zone;
    const type = content.zones[zone.type];
    return { ...zone, faction: null, type: type.headquarters ? type.fallback : zone.type };
  });
  // Leurs fusées s'éteignent. Si la faction qui joue a perdu, ses zones qui
  // avaient passé leur tour sont neutres : la marque tombe avec elles.
  const flares = state.flares.filter((flare) => !factionIds.includes(flare.faction));
  const passedZones = factionIds.includes(state.currentFaction) ? [] : state.passedZones;
  return dropAbandonedCaptures({ ...told, journals, factions, units, zones, flares, passedZones }, content);
}

// La défaite par épuisement (doc/rules.md/"Victoire et défaite") : une
// faction encore en jeu perd si elle n'a plus aucune unité et ne contrôle
// aucune zone de recrutement viable, une zone qui recrute (core/content.js,
// `recruits`) sans unité ennemie dessus. Une unité alliée posée dessus ne la
// rend pas inutilisable : elle peut s'en aller. Sans zone de recrutement sur
// la carte, une faction perd donc dès qu'elle n'a plus d'unité.
// -> { state, defeated } : l'état où les factions épuisées ont perdu
// (defeatFactions), et leurs ids, dans l'ordre de jeu.
function settleDefeats(state, content) {
  const viable = (zone, factionId) =>
    zone.faction === factionId &&
    content.zones[zone.type].recruits.length > 0 &&
    !state.units.some((unit) => unit.x === zone.x && unit.y === zone.y && !areAllied(state, unit.faction, factionId));
  const exhausted = (factionId) =>
    !state.units.some((unit) => unit.faction === factionId) && !state.zones.some((zone) => viable(zone, factionId));
  const defeated = state.factions.filter((faction) => !faction.defeated && exhausted(faction.id)).map((faction) => faction.id);
  return { state: defeatFactions(state, content, defeated), defeated };
}

// Des ids de faction, sans doublon, dans l'ordre de jeu de `state`.
function inPlayOrder(state, factionIds) {
  return state.factions.map((faction) => faction.id).filter((id) => factionIds.includes(id));
}

// Vide la jauge des zones dont l'unité qui capturait n'est plus là : case
// vide, ou une unité qui ne capture pas ou qui est alliée de la zone (une
// capture en cours le demande, core/game.js). -> le nouvel état, ou le même
// objet si aucune jauge ne change.
function dropAbandonedCaptures(state, content) {
  const abandoned = (zone) => {
    if (zone.capture === 0) return false;
    const unit = state.units.find((other) => other.x === zone.x && other.y === zone.y);
    return !unit || !content.units[unit.type].capture || (zone.faction !== null && areAllied(state, zone.faction, unit.faction));
  };
  if (!state.zones.some(abandoned)) return state;
  return { ...state, zones: state.zones.map((zone) => (abandoned(zone) ? { ...zone, capture: 0 } : zone)) };
}

// L'état où les unités furtives exposées sont découvertes (core/stealth.js/
// revealExposed), chacune racontée dans les journaux (« reveal »), d'après
// la vision d'après : on les voit découvertes. -> { state, revealed }, les
// ids des unités découvertes.
function discover(state, content) {
  const { state: next, revealed } = revealExposed(state);
  if (revealed.length === 0) return { state, revealed: [] };
  const told = record(next, content, ...revealed.map((unit) => ({ kind: "reveal", unit: unitRef(unit), at: cellOf(unit) })));
  return { state: told, revealed: revealed.map((unit) => unit.id) };
}

// Les refus communs aux gestes d'une unité, dans leur ordre : la partie est
// gagnée, l'unité est inconnue, d'une autre faction que celle qui joue, ou a
// fini son tour (voir l'en-tête). -> { unit, refused: null } si elle peut
// jouer, sinon { unit: null, refused: { state, status } }, le refus tout
// prêt à rendre. `checkDone` faux : le tour fini n'est pas vérifié ici
// (moveUnit le refuse à sa façon, « cannot_move »).
function actingUnit(state, unitId, { checkDone = true } = {}) {
  const refuse = (status) => ({ unit: null, refused: { state, status } });
  if (winningTeam(state) !== null) return refuse("game_over");
  const unit = unitById(state, unitId);
  if (!unit) return refuse("unknown_unit");
  if (unit.faction !== state.currentFaction) return refuse("not_your_turn");
  if (checkDone && unit.status === "done") return refuse("already_done");
  return { unit, refused: null };
}

// Un nouvel état où l'unité `unitId` a reçu les champs de `changes` ; les
// autres unités sont partagées telles quelles (l'état n'est jamais modifié
// en place, une copie superficielle suffit).
function updateUnit(state, unitId, changes) {
  return { ...state, units: state.units.map((unit) => (unit.id === unitId ? { ...unit, ...changes } : unit)) };
}
