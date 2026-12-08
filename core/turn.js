// LES GESTES DU TOUR — déplacer une unité, lui faire passer son tour,
// attaquer, capturer, recruter, finir le tour ;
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
//   already_passed: l'unité a déjà passé son tour ;
//   same_cell     : la destination est la case de départ (rester sur place
//                   n'est pas un déplacement : la vue passe directement à
//                   l'action, et l'unité garde ses armes « hors
//                   déplacement ») ;
//   unreachable   : la case n'est pas parmi les cases accessibles ;
//   cannot_attack : la cible n'est pas parmi celles que l'unité peut
//                   attaquer de sa case (core/combat.js/attackTargets) ;
//   cannot_capture: l'unité ne peut rien capturer de sa case
//                   (core/capture.js/captureForecast) ;
//   no_recruitment, not_your_zone, zone_occupied : la case ne permet pas
//                   de recruter (core/recruit.js/recruitOptions) ;
//   not_recruitable: la zone ne recrute pas ce type d'unité ;
//   insufficient_funds : la faction n'a pas de quoi le payer.
//
// Chaque geste accepté raconte ce qu'il a fait dans les journaux de l'état
// (core/history.js) : déplacement, attaque et riposte, capture, recrutement,
// élimination, et les en-têtes de chaque tour. Il les raconte sur l'état
// d'AVANT : chaque faction en garde ce qu'elle voyait au moment des faits.
//
// Un déplacement découvre les unités furtives qu'il expose (core/stealth.js,
// discover) : une unité furtive n'a jamais d'ennemi à côté. Aucun autre
// geste n'en expose : une unité recrutée apparaît sur une zone de sa
// faction, qui exposait déjà ses voisines ; une zone prise l'est par une
// unité posée dessus, qui les exposait déjà ; une attaque ne pose rien, et
// le passage d'un tour ne rend une zone que neutre. Un geste qui posera une
// unité ailleurs (un débarquement) passera par discover.
//
// Chaque geste qui change la carte finit par refreshKnowledge
// (core/visibility.js) : c'est là que les factions voient, et apprennent qui
// possède les zones qu'elles voient.
//
// La jauge de capture d'une zone se vide dès que l'unité qui capture n'est
// plus sur la case, partie ou neutralisée (doc/rules.md/"Capture") : chaque
// geste qui déplace ou retire une unité passe par dropAbandonedCaptures.

import { unitById, zoneAt, winningTeam, collectIncome, areAllied, freeUnitNumber, MAX_INTEGRITY } from "./game.js";
import { RULES } from "../config/rules.js";
import { reachableCells } from "./movement.js";
import { forecast, attackTargets } from "./combat.js";
import { captureForecast } from "./capture.js";
import { recruitOptions } from "./recruit.js";
import { record, pruneHistory, unitRef, zoneRef, cellOf } from "./history.js";
import { startTurnUpkeep } from "./upkeep.js";
import { refreshKnowledge } from "./visibility.js";
import { canConceal, revealExposed } from "./stealth.js";

// Déplace l'unité `unitId` jusqu'en (x, y), par le chemin départagé
// (core/movement.js). -> { state, status: "ok", path, stop, revealed,
// concealed, defeated, winner } |
// { state, status: <refus> }.
//   path     : les cases traversées, destination comprise, départ exclu ;
//   stop     : pourquoi l'unité s'est arrêtée. Toujours "arrived" tant qu'il
//              n'y a ni brouillard ni furtivité ; viendront "uncovered"
//              (dévoilement), "spotted" (repérage) et "ambushed" (embuscade),
//              qui arrêtent l'unité AVANT sa destination
//              (doc/rules.md/"Événements pendant un déplacement") ;
//   revealed : les ids des unités ennemies furtives que l'unité découvre en
//              se posant à côté d'elles (core/stealth.js), dans l'ordre des
//              ids ; viendront celles révélées en chemin ;
//   concealed: l'unité s'est dissimulée en se posant (core/stealth.js/
//              canConceal). Se déplacer met fin à sa furtivité : sinon, elle
//              ne l'est plus ;
//   defeated, winner : comme pour attackUnit. Une unité qui se pose sur la
//              dernière zone de recrutement d'une faction sans unité
//              l'élimine (doc/rules.md/"Victoire et défaite", épuisement).
// Le résultat a déjà sa forme finale, pour que la vue n'ait rien à changer
// le jour où ces événements arrivent.
export function moveUnit(state, content, unitId, x, y) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status !== "ready") return { state, status: "cannot_move" };
  if (unit.x === x && unit.y === y) return { state, status: "same_cell" };
  const destination = reachableCells(state, content, unitId).find((cell) => cell.x === x && cell.y === y);
  if (!destination) return { state, status: "unreachable" };

  // Déplacer une unité qui avait passé son tour, c'est changer d'avis : la
  // marque s'efface.
  // Une unité qui quitte une zone en cours de capture en vide la jauge.
  const arrival = zoneAt(state, x, y);
  const told = record(state, content, {
    kind: "move",
    unit: unitRef(unit),
    from: cellOf(unit),
    to: { x, y },
    ground: arrival ? zoneRef(arrival) : null,
    path: destination.path.map(cellOf),
  });
  // Se déplacer met fin à la furtivité ; arrivée, l'unité se dissimule si
  // elle le peut, puis découvre les unités furtives à côté d'elle.
  const placed = updateUnit(told, unitId, { x, y, status: "moved", passed: false, hidden: false });
  const concealed = canConceal(placed, content, unitById(placed, unitId));
  const found = discover(concealed ? updateUnit(placed, unitId, { hidden: true }) : placed, content);
  const moved = dropAbandonedCaptures(found.state, content);
  // La faction qui joue a au moins cette unité : elle n'est jamais celle qui
  // perd ici.
  const settled = settleDefeats(moved, content);
  const next = refreshKnowledge(settled.state, content);
  const { defeated } = settled;
  return { state: next, status: "ok", path: destination.path, stop: "arrived", revealed: found.revealed, concealed, defeated, winner: winningTeam(next) };
}

// L'unité `unitId` passe son tour (doc/rules.md/"Plateau, actions et
// déplacements") : avant
// ou après un déplacement, tant qu'elle n'a pas fini son tour. Ce n'est PAS
// une action : elle garde ce que son statut lui permet (se déplacer si elle
// ne l'a pas fait, agir), mais ne compte plus parmi les unités qui peuvent
// agir (unitsAbleToAct). Son prochain geste efface la marque.
// -> { state, status }.
export function passUnit(state, unitId) {
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status === "done") return { state, status: "already_done" };
  if (unit.passed) return { state, status: "already_passed" };
  return { state: updateUnit(state, unitId, { passed: true }), status: "ok" };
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
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const attacker = unitById(state, attackerId);
  if (!attacker) return { state, status: "unknown_unit" };
  if (attacker.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (attacker.status === "done") return { state, status: "already_done" };
  const plan = forecast(state, content, attackerId, targetId);
  if (!plan) return { state, status: "cannot_attack" };

  const target = unitById(state, targetId);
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
      if (unit.id === attackerId) changed = { ...unit, status: "done", passed: false, integrity: attackerAfter, ammo: fire(attacker, plan.slot) };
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
  const told = {
    ...record(
      state,
      content,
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
  if (winningTeam(state) !== null) return { state, status: "game_over" };
  const unit = unitById(state, unitId);
  if (!unit) return { state, status: "unknown_unit" };
  if (unit.faction !== state.currentFaction) return { state, status: "not_your_turn" };
  if (unit.status === "done") return { state, status: "already_done" };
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
  // Un quartier général appartient toujours à une faction (core/game.js) :
  // le prendre la fait perdre. Puis l'épuisement se vérifie : une zone de
  // recrutement prise peut être la dernière d'une faction sans unité.
  const taken = complete && type.headquarters ? [zone.faction] : [];
  const settled = settleDefeats(defeatFactions(next, content, taken), content);
  const defeated = inPlayOrder(state, [...taken, ...settled.defeated]);
  const seen = refreshKnowledge(settled.state, content);
  return { state: seen, status: "ok", zone, progress, threshold, complete, defeated, winner: winningTeam(seen) };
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
    level: 0,
    experience: 0,
    hidden: false,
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
//   3. la faction suivante encore en jeu prend la main, touche son revenu,
//      puis ses réparations et son réapprovisionnement (core/upkeep.js).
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
  const cleared = { ...state, units: unmarked, zones };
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
  const units = ended.units.map((unit) =>
    unit.faction === currentFaction && (unit.status !== "ready" || unit.passed) ? { ...unit, status: "ready", passed: false } : unit
  );
  const turn = newRound ? ended.turn + 1 : ended.turn;
  // Le journal de la faction qui prend la main perd son tour précédent ;
  // puis les en-têtes du tour qui commence, publics, s'écrivent dans tous.
  const journals = { ...ended.journals, [currentFaction]: pruneHistory(ended.journals[currentFaction], currentFaction) };
  const headers = [...(newRound ? [{ kind: "round", turn }] : []), { kind: "turn", faction: currentFaction }];
  const next = record({ ...ended, units, journals, currentFaction, turn }, content, ...headers);
  const paid = collectIncome(next, content, currentFaction, rules);
  return { state: refreshKnowledge(startTurnUpkeep(paid, content, currentFaction, rules), content), newRound, defeated: settled.defeated };
}

// Les actions que l'unité `unitId` peut faire MAINTENANT, dans l'ordre où les
// proposer : -> ["move", "capture", "attack", "pass"], ou une partie de cette liste, ou
// [] (partie gagnée, unité inconnue, d'une autre faction que celle qui joue,
// ou qui a fini son tour).
//   move   : se déplacer, si l'unité est prête et qu'au moins une case autre
//            que la sienne lui est accessible ;
//   capture : capturer, si la zone de sa case est capturable par elle
//            (core/capture.js/captureForecast). Avant l'attaque : c'est le
//            geste qu'une unité qui capture fait le plus souvent sur une
//            zone ;
//   attack : attaquer, si au moins une unité est attaquable de sa case
//            (core/combat.js/attackTargets) ;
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
  // La case de départ est toujours accessible (coût 0) : il faut en trouver
  // une SECONDE pour qu'il y ait un déplacement possible.
  if (unit.status === "ready" && reachableCells(state, content, unitId).length > 1) actions.push("move");
  if (captureForecast(state, content, unitId) !== null) actions.push("capture");
  if (attackTargets(state, content, unitId).length > 0) actions.push("attack");
  if (!unit.passed) actions.push("pass");
  return actions;
}

// Les unités de la faction qui joue qui n'ont ni fini ni passé leur tour,
// dans l'ordre des ids : ce qui reste à jouer avant de finir le tour.
export function unitsAbleToAct(state) {
  return state.units.filter((unit) => unit.faction === state.currentFaction && unit.status !== "done" && !unit.passed);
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
  return dropAbandonedCaptures({ ...told, journals, factions, units, zones }, content);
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

// Un nouvel état où l'unité `unitId` a reçu les champs de `changes` ; les
// autres unités sont partagées telles quelles (l'état n'est jamais modifié
// en place, une copie superficielle suffit).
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

function updateUnit(state, unitId, changes) {
  return { ...state, units: state.units.map((unit) => (unit.id === unitId ? { ...unit, ...changes } : unit)) };
}
