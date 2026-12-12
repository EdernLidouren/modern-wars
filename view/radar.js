// LE RADAR — ce qui entoure le curseur (doc/interface.md/"Le radar") : dans
// un rayon en pas, parmi les cibles choisies (unités ennemies par défaut),
// du plus proche au plus loin. Le scanner parcourt toute la carte ; le radar
// répond à « qu'y a-t-il autour d'ici ? ».
//
// Ce qu'il balaie vient du relevé du core (core/survey.js/surveyAround) : il
// ne trahit rien du brouillard ni de la furtivité. Ce fichier ne garde que
// ses réglages, le rayon et les cibles, de la présentation pure : jamais
// sauvegardés, ils repartent de leurs valeurs de départ à chaque chargement
// du jeu (config/interface.js/radarRange).

import { surveyAround, directionOf } from "../core/survey.js";
import { unitById } from "../core/game.js";
import { INTERFACE } from "../config/interface.js";
import { t } from "../data/i18n/index.js";
import { announce } from "../lib/announce.js";
import { announceMenuLine } from "../lib/menu.js";
import { playMenuSound } from "./menu-sounds.js";
import { unitName, withIntegrity, groundText, coordinateOf } from "./game-texts.js";

// Les cibles du radar, une à la fois, dans l'ordre du menu (Q) : chacune,
// les catégories du relevé qu'elle balaie.
export const RADAR_TARGETS = {
  enemyUnits: ["enemyUnits"],
  ownUnits: ["ownUnits", "alliedUnits"],
  enemyZones: ["enemyZones"],
  ownZones: ["ownZones", "alliedZones"],
  neutralZones: ["neutralZones"],
};

// `content` : le registre ; `getCursor()` : la case du curseur ;
// `openResults(state, sweep)` : le menu des résultats (Maj+E), `sweep` étant
// ce que rend sweepOf ; `openTargets()` : le menu des cibles (Q).
// -> { onAction(action, state), targets(), setTargets(id), targetsText(), itemText(state, item) }.
export function makeRadar({ content, getCursor, openResults, openTargets }) {
  const { initial, min, max } = INTERFACE.radarRange;
  let range = initial;
  let targets = "enemyUnits";

  // Le balayage depuis le curseur : { range, targets, items }, `items`
  // rangés du plus proche au plus loin (surveyAround).
  function sweepOf(state) {
    const items = surveyAround(state, content, state.currentFaction, getCursor(), range, RADAR_TARGETS[targets]);
    return { range, targets, items };
  }

  // Une chose balayée : son nom, comme sur sa case (une unité avec son
  // intégrité, une zone comme son sol), sa case, puis sa distance en pas et
  // sa direction depuis le curseur, ou « ici ».
  function itemText(state, item) {
    const thing = item.kind === "unit" ? withIntegrity(unitName(unitById(state, item.unitId)), unitById(state, item.unitId)) : groundText(state, content, item.x, item.y);
    const where = item.steps === 0 ? t("scanner.here") : t("radar.distance", { steps: item.steps, direction: t(`scanner.direction.${directionOf(getCursor(), item)}`) });
    return t("radar.item", { thing, coordinate: coordinateOf(state, item.x, item.y), where });
  }

  // « Rayon 5, unités ennemies : tank léger vert 1 en G - 4, 2 cases
  // nord-est ; infanterie verte 2 en E - 8, 3 cases sud. », ou « … : rien. ». Des
  // points-virgules : chaque chose se lit comme un élément à part, et une
  // liste du gabarit finirait par « et ».
  function sweepText(state, sweep) {
    const head = { range: sweep.range, targets: t(`radar.targets.${sweep.targets}`) };
    if (sweep.items.length === 0) return t("radar.nothing", head);
    return t("radar.sweep", { ...head, results: sweep.items.map((item) => itemText(state, item)).join(" ; ") });
  }

  // Z et Maj+Z : le rayon d'un pas de plus ou de moins, et ce qu'il
  // contient désormais, en nombre. À une borne, le son de butée et la ligne
  // étoilée, le rayon inchangé.
  function changeRange(state, delta) {
    const next = range + delta;
    const blocked = next < min || next > max;
    if (!blocked) range = next;
    else playMenuSound("block");
    announceMenuLine(t("radar.range", { range, count: sweepOf(state).items.length }), blocked);
  }

  function onAction(action, state) {
    if (action === "sweep") {
      announce(sweepText(state, sweepOf(state)), { assertive: true });
      return;
    }
    if (action === "sweepMenu") {
      const sweep = sweepOf(state);
      if (sweep.items.length === 0) announce(sweepText(state, sweep), { assertive: true });
      else openResults(state, sweep);
      return;
    }
    if (action === "widen" || action === "narrow") {
      changeRange(state, action === "widen" ? 1 : -1);
      return;
    }
    if (action === "targets") openTargets();
  }

  return {
    onAction,
    itemText,
    targets: () => targets,
    setTargets(id) {
      targets = id;
    },
    // « Cibles du radar : zones neutres. »
    targetsText: () => t("radar.targets_set", { targets: t(`radar.targets.${targets}`) }),
    // Le titre du menu des résultats : « Radar, rayon 5, unités ennemies ».
    resultsTitle: (sweep) => t("radar.results_title", { range: sweep.range, targets: t(`radar.targets.${sweep.targets}`) }),
  };
}
