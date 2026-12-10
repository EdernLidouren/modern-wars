// LE TEXTE DE L'HISTORIQUE — ce que dit chaque entrée d'un journal
// (core/history.js), rendue au moment de la lire, et la case où Entrée amène
// le curseur. Des fonctions pures ; le menu de l'historique est dans l'écran
// de partie (view/game-screen.js).

import { t, nameRef } from "../data/i18n/index.js";
import { HEADER_KINDS } from "../core/history.js";
import { unitName, coordinateOf, zoneName, pref } from "./game-texts.js";

// Le journal de la faction qui joue (core/history.js) : ce qu'elle a vu, et
// rien d'autre. C'est lui que l'historique lit.
export function journalOf(state) {
  return state.journals[state.currentFaction];
}

// Un déplacement tel que la faction l'a vu (core/history.js, `move`) : la
// clé de sa phrase, selon qu'elle a vu le départ (`start`), l'arrivée
// (`end`), et plus d'une case (`from` et `to` différentes).
//   tout vu          : « Tank léger vert 2 en A - 3, route, se déplace en
//                      C - 2, plaine. »
//   vu partir        : « … quitte A - 3, route, et disparaît dans le
//                      brouillard après B - 3, forêt. », ou « … quitte
//                      A - 3, route, et disparaît dans le brouillard. »
//   vu arriver       : « … sort du brouillard en B - 3, forêt, et s'arrête
//                      en C - 2, plaine. », ou « … sort du brouillard et
//                      s'arrête en C - 2, plaine. »
//   vu passer        : « … passe de B - 3, forêt, à B - 5, plaine. », ou
//                      « … passe en B - 3, forêt. »
function moveKey(event) {
  const single = event.from.x === event.to.x && event.from.y === event.to.y;
  if (event.start && event.end) return "history.move";
  if (event.start) return single ? "history.move_vanish" : "history.move_out";
  if (event.end) return single ? "history.move_emerge" : "history.move_in";
  return single ? "history.move_glimpse" : "history.move_through";
}

// Ce que dit une entrée de l'historique (core/history.js), rendue au moment
// de la lire : la langue, les coordonnées (préférence rowsFromBottom) sont
// celles du moment. Les unités et les zones sont nommées telles qu'elles
// étaient (photographies de l'évènement), et chaque coordonnée suivie de
// son sol : « Tank léger vert 2 en A - 3, route, se déplace en C - 2,
// plage. »
export function historyText(state, event) {
  const at = (cell) => coordinateOf(state, cell.x, cell.y);
  // Le sol d'une case citée (core/history.js, `grounds`) : la zone telle
  // qu'elle était, ou le terrain, qui ne change pas. Il suit chaque
  // coordonnée, ou seulement celle où une unité arrive (préférence
  // historyGrounds) : chaque gabarit le choisit d'après `grounds`, « all »
  // ou « arrival ».
  const mode = pref("historyGrounds") ? "all" : "arrival";
  const say = (key, params) => t(key, { ...params, grounds: mode });
  const ground = (field) => {
    const zone = event.grounds[field];
    const cell = event[field];
    return zone ? zoneName(zone) : t(`terrain.${state.terrain[cell.y][cell.x]}.name`);
  };
  // Une unité, sa coordonnée et son sol : « infanterie verte 1 en D - 3,
  // forêt ».
  const placed = (unit, field) => say("history.unit_at", { unit: unitName(unit), coordinate: at(event[field]), ground: ground(field) });
  const factionName = (id) => t(`faction.${id}.name`);
  switch (event.kind) {
    case "round":
      return say("history.round", { turn: event.turn });
    case "turn":
      return say("history.turn", { faction: factionName(event.faction) });
    case "move":
      return say(moveKey(event), {
        unit: unitName(event.unit),
        from: at(event.from),
        fromGround: ground("from"),
        to: at(event.to),
        toGround: ground("to"),
      });
    case "attack":
    case "riposte": {
      const outcome = { before: event.before, after: event.after, destroyed: event.after === 0 ? "yes" : "no" };
      // Un tireur qu'on n'a pas vu : nommé par son seul type, ce que trahit
      // son arme (« Tank léger invisible attaque infanterie rouge 1 en
      // B - 1, plaine : … »).
      if (event.from === null) {
        return say(`history.${event.kind}_unseen`, {
          target: unitName(event.target),
          to: at(event.to),
          toGround: ground("to"),
          attacker: nameRef(`unit.${event.unit.type}.name`),
          ...outcome,
        });
      }
      // Une cible qu'on n'a pas vue : ni sa case, ni ses dégâts.
      if (event.target === null) {
        return say(`history.${event.kind}_blind`, { unit: unitName(event.unit), from: at(event.from), fromGround: ground("from") });
      }
      return say(`history.${event.kind}`, {
        unit: unitName(event.unit),
        from: at(event.from),
        fromGround: ground("from"),
        target: unitName(event.target),
        to: at(event.to),
        toGround: ground("to"),
        ...outcome,
      });
    }
    // L'attaque d'une zone : la zone se nomme elle-même, sans sol à
    // ajouter ; le tireur, comme pour une attaque d'unité.
    case "zoneAttack": {
      if (event.zone === null) return say("history.zone_attack_blind", { unit: unitName(event.unit), from: at(event.from), fromGround: ground("from") });
      const outcome = { zone: zoneName(event.zone), at: at(event.at), before: event.before, after: event.after, neutralized: event.neutralized ? "yes" : "no" };
      if (event.from === null) return say("history.zone_attack_unseen", { attacker: nameRef(`unit.${event.unit.type}.name`), ...outcome });
      return say("history.zone_attack", { unit: unitName(event.unit), from: at(event.from), fromGround: ground("from"), ...outcome });
    }
    // Une capture, une zone prise, un recrutement, la réparation d'une zone
    // nomment déjà la zone de leur case : pas de sol à ajouter.
    case "capture":
      return say("history.capture", { unit: unitName(event.unit), coordinate: at(event.at), zone: zoneName(event.zone), progress: event.progress, threshold: event.threshold });
    case "taken":
      return t("game.capture.taken", { zone: zoneName(event.zone), coordinate: at(event.at), faction: factionName(event.faction) });
    case "recruit":
      return say("history.recruit", { zone: zoneName(event.zone), coordinate: at(event.at), unit: nameRef(`unit.${event.unit.type}.name`) });
    case "defeat":
      return t("game.defeated", { faction: factionName(event.faction) });
    case "repair":
    case "zoneRepair":
      return say("history.repair", {
        thing: event.kind === "repair" ? placed(event.unit, "at") : t("game.unit_at", { unit: zoneName(event.zone), coordinate: at(event.at) }),
        before: event.before,
        after: event.after,
        cost: event.cost,
      });
    case "resupply":
      return say("history.resupply", { unit: placed(event.unit, "at") });
    case "levelUp":
      return say("history.levelUp", { unit: unitName(event.unit), coordinate: at(event.at), ground: ground("at"), level: event.level });
    case "reveal":
      return say("history.reveal", { unit: placed(event.unit, "at") });
    // Un transport qu'on n'a pas vu : l'unité embarque, ou sort, d'un
    // transport hors de vue.
    case "embark": {
      const params = { unit: unitName(event.unit), at: at(event.at), atGround: ground("at") };
      return event.transport === null
        ? say("history.embark_unseen", params)
        : say("history.embark", { ...params, transport: unitName(event.transport), transportAt: at(event.transportAt), transportGround: ground("transportAt") });
    }
    case "unload": {
      const params = { cargo: unitName(event.cargo), to: at(event.to), toGround: ground("to") };
      return event.unit === null
        ? say("history.unload_unseen", params)
        : say("history.unload", { ...params, unit: unitName(event.unit), at: at(event.at), atGround: ground("at") });
    }
    case "deploy": {
      const params = { recruit: unitName(event.recruit), to: at(event.to), toGround: ground("to") };
      return event.unit === null
        ? say("history.deploy_unseen", params)
        : say("history.deploy", { ...params, unit: unitName(event.unit), at: at(event.at), atGround: ground("at") });
    }
    case "flare": {
      const params = { to: at(event.to), toGround: ground("to") };
      return event.unit === null
        ? say("history.flare_unseen", params)
        : say("history.flare", { ...params, unit: unitName(event.unit), at: at(event.at), atGround: ground("at") });
    }
    case "launch":
      return say("history.launch", { unit: unitName(event.unit), at: at(event.at), atGround: ground("at"), cargo: unitName(event.cargo) });
    case "ambush":
    case "block":
      return say(`history.${event.kind}`, { unit: placed(event.unit, "at"), enemy: placed(event.enemy, "enemyAt") });
    default:
      throw new Error(`game-screen : évènement d'historique « ${event.kind} » sans texte.`);
  }
}

// La case où Entrée amène le curseur depuis une entrée de l'historique :
// celle de l'unité qui a agi, là où elle était (l'arrivée d'un
// déplacement), ou celle de la zone. null pour un en-tête ou une
// élimination, qui n'ont pas de case.
export function historyCell(event) {
  switch (event.kind) {
    case "move":
      return event.to;
    case "attack":
    case "riposte":
      // Le tireur, s'il a été vu ; sinon sa cible.
      return event.from ?? event.to;
    case "zoneAttack":
      // Le tireur, s'il a été vu ; sinon la zone.
      return event.from ?? event.at;
    case "capture":
    case "taken":
    case "recruit":
    case "repair":
    case "zoneRepair":
    case "resupply":
    case "levelUp":
    case "reveal":
    case "ambush":
    case "block":
      return event.at;
    // Le transport, s'il a été vu ; sinon la case où l'unité a embarqué.
    case "embark":
      return event.transportAt ?? event.at;
    // Là où l'unité est apparue.
    case "unload":
      return event.to;
    // Le transport d'où elle part.
    case "launch":
      return event.at;
    // La case éclairée, ou celle où la nouvelle unité est apparue.
    case "flare":
    case "deploy":
      return event.to;
    default:
      return null;
  }
}

// Y a-t-il quelque chose à lire, au-delà des en-têtes ?
export function hasHistoryEvents(state) {
  return journalOf(state).some((event) => !HEADER_KINDS.includes(event.kind));
}

// Rendu par une action du menu d'actions qui a ouvert son propre écran
// par-dessus le menu (voir ACTIONS dans makeGameScreen).
