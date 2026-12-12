// LA GÉOGRAPHIE, dite au joueur (doc/interface.md/"La géographie") : ce que
// l'analyse de la carte (core/regions.js, core/routes.js,
// doc/map-analysis.md) reconnaît autour de la case du curseur. Le calcul est au core ; ce fichier le garde
// en cache et le met en phrases.

import { accessRegions, regionsAt, regionOf, recruitRegions, isIsland, terrainRegions, terrainRegionAt } from "../core/regions.js";
import { turnsTo } from "../core/routes.js";
import { passages, passagesAt } from "../core/passages.js";
import { unitGroups, groupOf } from "../core/groups.js";
import { unitById } from "../core/game.js";
import { directionOf, stepDistance, geographyOf } from "../core/survey.js";
import { t, nameRef } from "../data/i18n/index.js";
import { unitName, coordinateOf, unitAt } from "./game-texts.js";
import { joinSentences } from "../lib/announce.js";

// `content` : le registre.
// -> { regionsText(state, x, y), terrainText(state, x, y), routeText(state, unit, x, y, known),
//      groupText(state, x, y), groupItems(state, from), surveyEntries(state), cached(state) }.
export function makeGeography({ content }) {
  // L'analyse de la dernière carte demandée. La géographie ne dépend que du
  // terrain et du type des zones : elle ne se recalcule qu'au changement de
  // partie, ou quand un quartier général tombe et change de type.
  let cache = { terrain: null, zoneTypes: null, analysis: null, passages: null };
  // Le paysage ne dépend que du terrain, qui ne change jamais en partie.
  let landscapeCache = { terrain: null, landscape: null };

  function analysisOf(state) {
    const zoneTypes = state.zones.map((zone) => zone.type).join(",");
    if (cache.terrain !== state.terrain || cache.zoneTypes !== zoneTypes) {
      const analysis = accessRegions(state, content);
      cache = { terrain: state.terrain, zoneTypes, analysis, passages: passages(state, content, analysis) };
    }
    return cache.analysis;
  }

  // G : les régions d'accès de la case (x, y), les locomotions qui partagent
  // la même regroupées, de la plus petite région à la plus grande : la plus
  // petite est la plus contraignante (une vallée, une île), donc dite
  // d'abord. À égalité, dans l'ordre des locomotions du contenu. Une île
  // pour la faction qui joue se dit (core/regions.js/isIsland) : pour un
  // groupe, quand c'en est une pour au moins une de ses locomotions et pour
  // aucune ce n'est pas le cas (la question ne se pose pas pour les autres).
  // Où elle recrute change avec ses zones : recalculé à chaque fois. Puis,
  // sur un goulot, ses passages.
  function regionsText(state, x, y) {
    const analysis = analysisOf(state);
    const recruits = recruitRegions(state, content, analysis, state.currentFaction);
    const total = analysis.width * analysis.height;
    const groups = regionsAt(analysis, x, y).sort((a, b) => a.region.cells.length - b.region.cells.length);
    if (groups.length === 0) return t("geography.none");
    const regionLines = groups
      .map(({ locomotions, region }) => {
        const names = locomotions.map((locomotion) => t(`locomotion.${locomotion}.name`));
        if (region.cells.length === total) return t("geography.everywhere", { locomotions: names });
        const verdicts = locomotions.map((locomotion) => isIsland(recruits, regionOf(analysis, locomotion, x, y)));
        const island = verdicts.includes(true) && !verdicts.includes(false);
        return t("geography.region", { locomotions: names, cells: region.cells.length, zones: region.zones.length, island: island ? "yes" : "no" });
      })
      .join(" ");
    // Puis les passages de la case (core/passages.js), s'il y en a : où et
    // pour qui, sans leurs côtés (que l'outil d'analyse et l'IA lisent), pour
    // rester bref.
    const passageLines = passagesAt(cache.passages, x, y).map(({ locomotions, passage }) => {
      const xs = passage.cells.map((cell) => cell % analysis.width);
      const ys = passage.cells.map((cell) => Math.floor(cell / analysis.width));
      return t("geography.passage", {
        locomotions: locomotions.map((locomotion) => t(`locomotion.${locomotion}.name`)),
        width: passage.width,
        cells: passage.cells.length,
        from: coordinateOf(state, Math.min(...xs), Math.min(...ys)),
        to: coordinateOf(state, Math.max(...xs), Math.max(...ys)),
      });
    });
    return [regionLines, ...passageLines].join(" ");
  }

  // I et Maj+I : en combien de tours `unit` (une unité sur la carte, de
  // n'importe quelle faction) rejoint (x, y), ou ce qui l'en empêche
  // (core/routes.js/turnsTo) : en géographie seule (I), ou avec ce que sait
  // la faction qui joue (Maj+I, `known`), jamais ce que sait une autre.
  function routeText(state, unit, x, y, known) {
    const { turns, reason, nearest } = turnsTo(state, content, unit, { x, y }, { known, viewer: state.currentFaction, analysis: analysisOf(state) });
    const name = unitName(unit);
    if (turns === 0) return t("routes.here", { unit: name });
    if (turns !== null) return t("routes.turns", { unit: name, turns });
    // Inaccessible : ce qui l'en empêche, puis la case la plus proche où
    // elle peut finir (la plus vite atteinte), et combien d'autres sont à la
    // même distance.
    const [best] = nearest;
    const closest = t("routes.nearest", {
      coordinate: coordinateOf(state, best.x, best.y),
      steps: best.steps,
      turns: best.turns,
      others: nearest.length - 1,
    });
    return joinSentences(t(`routes.blocked.${reason}`, { unit: name }), closest);
  }

  // Le paysage, recalculé seulement sur une autre carte.
  function landscapeOf(state) {
    if (landscapeCache.terrain !== state.terrain) landscapeCache = { terrain: state.terrain, landscape: terrainRegions(state) };
    return landscapeCache.landscape;
  }

  // La catégorie géographie du scanner (core/survey.js/geographyOf), pour la
  // faction qui joue, d'après l'analyse en cache : seules ses îles se
  // recalculent, elles suivent ses zones.
  function surveyEntries(state) {
    const analysis = analysisOf(state);
    return geographyOf(state, content, state.currentFaction, { analysis, passages: cache.passages, landscape: landscapeOf(state) });
  }

  // Maj+G : la région de terrain de la case (x, y) (core/regions.js/
  // terrainRegions) : son terrain, sa taille, le rectangle qui la contient
  // (ses coins nord-ouest et sud-est), et sa forme quand elle est nettement
  // étirée (au moins deux fois plus haute que large, ou l'inverse).
  function terrainText(state, x, y) {
    const region = terrainRegionAt(landscapeOf(state), x, y);
    const name = t(`terrain.${region.terrain}.name`);
    if (region.cells.length === 1) return t("geography.terrain_single", { terrain: name });
    const { minX, minY, maxX, maxY } = region.box;
    const columns = maxX - minX + 1;
    const rows = maxY - minY + 1;
    const shape = rows >= 2 * columns ? "tall" : columns >= 2 * rows ? "wide" : "none";
    return t("geography.terrain", {
      terrain: name,
      cells: region.cells.length,
      from: coordinateOf(state, minX, minY),
      to: coordinateOf(state, maxX, maxY),
      shape,
    });
  }

  // Les groupes que voit la faction qui joue (core/groups.js), recalculés à
  // chaque état : chaque geste en rend un nouveau.
  let groupsCache = { state: null, groups: null };
  function groupsOf(state) {
    if (groupsCache.state !== state) groupsCache = { state, groups: unitGroups(state, content, state.currentFaction) };
    return groupsCache.groups;
  }

  // La composition d'un groupe : un compte par type d'unité, du plus nombreux
  // au moins nombreux, puis dans l'ordre des types du contenu.
  function partsOf(state, group) {
    const counts = new Map();
    for (const id of group.units) {
      const type = unitById(state, id).type;
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    const order = Object.keys(content.units);
    return [...counts]
      .sort(([a, countA], [b, countB]) => countB - countA || order.indexOf(a) - order.indexOf(b))
      .map(([type, count]) => t("groups.part", { count, noun: nameRef(`unit.${type}.name`) }));
  }

  // Le nom d'un groupe : « groupe vert ».
  function groupName(group) {
    return t(`faction.${group.faction}.member`, { noun: nameRef("game.group.name") });
  }

  // U : le groupe de l'unité de la case (x, y), sa taille, son centre et sa
  // composition ; une unité seule se dit isolée.
  function groupText(state, x, y) {
    const unit = unitAt(state, content, x, y);
    if (!unit) return t("groups.none_here");
    const group = groupOf(groupsOf(state), unit.id);
    const coordinate = coordinateOf(state, group.center.x, group.center.y);
    if (group.units.length === 1) return t("groups.single", { unit: unitName(unit), coordinate });
    return t("groups.group", { name: groupName(group), count: group.units.length, coordinate, parts: partsOf(state, group) });
  }

  // Maj+U : tous les groupes en vue, du centre le plus proche de `from` au
  // plus lointain (puis dans l'ordre de lecture), chacun avec sa distance et
  // sa direction. -> [{ x, y, text }], (x, y) son centre.
  function groupItems(state, from) {
    const width = state.terrain[0].length;
    return groupsOf(state)
      .map((group) => ({ group, steps: stepDistance(from, group.center) }))
      .sort((a, b) => a.steps - b.steps || a.group.center.y * width + a.group.center.x - (b.group.center.y * width + b.group.center.x))
      .map(({ group, steps }) => {
        const where = steps === 0 ? t("scanner.here") : t("radar.distance", { steps, direction: t(`scanner.direction.${directionOf(from, group.center)}`) });
        const text =
          group.units.length === 1
            ? t("groups.item_single", { unit: unitName(unitById(state, group.units[0])), where })
            : t("groups.item", { name: groupName(group), count: group.units.length, where, parts: partsOf(state, group) });
        return { x: group.center.x, y: group.center.y, text };
      });
  }

  // L'analyse en cache de la carte de `state`, pour qui en a besoin ailleurs
  // (la vue d'ensemble, view/overview.js) : { analysis, passages }.
  function cached(state) {
    analysisOf(state);
    return { analysis: cache.analysis, passages: cache.passages };
  }

  return { regionsText, terrainText, routeText, groupText, groupItems, surveyEntries, cached };
}
