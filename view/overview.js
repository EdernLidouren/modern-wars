// LA VUE D'ENSEMBLE, dite au joueur (doc/interface.md/"La vue d'ensemble") :
// les faits de core/overview.js mis en lignes, pour un menu à en-têtes. Une
// ligne, un fait, deux ou trois chiffres au plus : celui qui veut
// l'essentiel saute d'en-tête en en-tête, celui qui veut le détail descend.

import { mapOverview, AREAS } from "../core/overview.js";
import { ANALYSIS } from "../config/analysis.js";
import { t, nameRef } from "../data/i18n/index.js";
import { joinSentences } from "../lib/announce.js";
import { coordinateOf, zoneName } from "./game-texts.js";

// Les lignes de la vue d'ensemble de la carte de `state`, telle que la sait
// `viewer` (une faction, ou null avant la partie : les vrais propriétaires,
// et aucun « vous »).
// `cached` : l'analyse déjà calculée, { analysis, passages }
// (view/geography.js), le plus long à refaire.
// -> [{ text, heading, x, y }] : `heading` vrai pour un en-tête ; `x`, `y`
//    la case d'une ligne qui en désigne une (une ancre), sinon absents.
export function overviewLines(state, content, viewer = null, cached = null) {
  const overview = mapOverview(state, content, { viewer, ...(cached ? { analysis: cached.analysis, found: cached.passages } : {}) });
  return [...shapeLines(overview), ...landscapeLines(overview), ...neutralLines(state, content, overview, viewer), ...sectorLines(state, content, overview, viewer)];
}

// La forme : la taille et les factions, la symétrie, ce qui se recrute.
function shapeLines(overview) {
  const { width, height, factions, symmetry, recruiting } = overview;
  const present = recruiting.filter(({ count }) => count > 0);
  const absent = recruiting.filter(({ count }) => count === 0);
  // « Recrutement : 4 bases et 4 aéroports. Aucun port. » : ce qui manque
  // compte autant que ce qui est là (pas de marine, pas d'aérien).
  const recruitText = [
    present.length > 0 ? t("overview.recruiting", { zones: present.map(({ type, count }) => t("overview.zone_count", { count, zone: nameRef(`zone.${type}.name`) })) }) : t("overview.no_recruiting"),
    ...absent.map(({ type }) => t("overview.absent", { zone: nameRef(`zone.${type}.name`) })),
  ].reduce(joinSentences);
  return [
    { text: t("overview.shape"), heading: true },
    { text: t("overview.size", { width, height, factions }) },
    { text: symmetry ? t("overview.symmetry", { kind: symmetry.kind, exact: symmetry.exact ? "yes" : "no" }) : t("overview.no_symmetry") },
    { text: recruitText },
  ];
}

// Le paysage : la part des terrains les plus répandus, une ligne chacun
// (« Plaine : 50 % des cases. », puis « Route : 21 %. »), les autres nommés ensemble (« Aussi :
// falaise et pont. ») ; puis ses grandes masses, une ligne chacune
// (« Montagne, 36 cases, au centre, du nord au sud. »).
function landscapeLines(overview) {
  const { width, height, landscape } = overview;
  const total = width * height;
  const shown = landscape.terrains.filter(({ cells }) => cells >= ANALYSIS.landscape.shown * total);
  const rest = landscape.terrains.filter(({ cells }) => cells < ANALYSIS.landscape.shown * total);
  const lines = [{ text: t("overview.landscape"), heading: true }];
  // « des cases » au premier seulement : les suivants s'entendent de même.
  for (const [i, { terrain, cells }] of shown.entries()) {
    lines.push({ text: t("overview.terrain_share", { terrain: t(`terrain.${terrain}.name`), share: Math.round((100 * cells) / total), first: i === 0 ? "yes" : "no" }) });
  }
  if (rest.length > 0) lines.push({ text: t("overview.terrain_rest", { terrains: rest.map(({ terrain }) => t(`terrain.${terrain}.name`)) }) });
  for (const mass of landscape.masses) lines.push({ text: t("overview.mass", { terrain: t(`terrain.${mass.terrain}.name`), cells: mass.cells, where: whereOf(mass) }) });
  return lines;
}

// Où est une masse : « partout » (dans sept régions ou plus) ; « à l'ouest,
// du nord au sud » quand elle traverse la carte dans une seule colonne (ou
// une seule rangée) de régions, « du nord au sud » seul sinon ; ou ses
// régions, « au nord-ouest et à l'ouest ».
function whereOf({ areas, span }) {
  if (areas.length >= 7) return t("overview.everywhere");
  if (span !== null) {
    // Les colonnes (pour une masse du nord au sud) ou les rangées (d'ouest
    // en est) de ses régions : une seule, et elle se dit.
    const lanes = new Set(areas.map((where) => (span === "northSouth" ? AREAS.indexOf(where) % 3 : Math.floor(AREAS.indexOf(where) / 3))));
    const spanText = t(`overview.span.${span}`);
    if (lanes.size !== 1) return spanText;
    const [lane] = lanes;
    // La région du milieu de cette colonne ou de cette rangée la nomme :
    // ouest, centre, est ; nord, centre, sud.
    const named = span === "northSouth" ? AREAS[3 + lane] : AREAS[lane * 3 + 1];
    return t("overview.where_span", { at: t(`overview.at.${named}`), span: spanText });
  }
  return t("overview.list", { items: areas.map((where) => t(`overview.at.${where}`)) });
}

// Les zones neutres : combien et de quels types, puis la course pour les
// prendre, à pied depuis chaque QG : combien sont plus près du sien, de
// chaque QG adverse (une ligne chacun, ceux qui en ont), à égalité (puis
// chacune, avec sa case : ce sont elles qu'on se disputera), hors
// d'atteinte à pied.
function neutralLines(state, content, overview, viewer) {
  const { counts, zones } = overview.neutral;
  if (zones.length === 0) return [{ text: t("overview.neutral_none"), heading: true }];
  // « 2 villes et 1 aéroport », pour des zones de la course.
  const typesOf = (list) => typeList(content, list.reduce((tally, zone) => tally.set(zone.type, (tally.get(zone.type) ?? 0) + 1), new Map()));
  const lines = [{ text: t("overview.neutral", { count: zones.length }), heading: true }, { text: t("overview.neutral_types", { zones: typeList(content, new Map(counts.map(({ type, count }) => [type, count]))) }) }];
  // Les factions de la course, celle de `viewer` d'abord.
  const racers = [...new Set(zones.flatMap((zone) => Object.keys(zone.turns)))];
  const ordered = [...racers.filter((id) => id === viewer), ...racers.filter((id) => id !== viewer)];
  for (const faction of ordered) {
    const won = zones.filter((zone) => zone.nearest.length === 1 && zone.nearest[0] === faction);
    if (won.length === 0 && faction !== viewer) continue;
    lines.push({ text: t("overview.nearer", { headquarters: headquartersName(faction, viewer), none: won.length === 0 ? "yes" : "no", zones: won.length > 0 ? typesOf(won) : "" }) });
  }
  const tied = zones.filter((zone) => zone.nearest.length > 1);
  if (tied.length > 0) {
    lines.push({ text: t("overview.tied", { zones: typesOf(tied) }) });
    for (const zone of tied) {
      const turns = zone.turns[zone.nearest[0]];
      const between = zone.nearest.toSorted((a, b) => (a === viewer ? -1 : b === viewer ? 1 : 0)).map((faction) => headquartersName(faction, viewer));
      lines.push({ text: t("overview.tied_zone", { zone: t(`zone.${zone.type}.name`), coordinate: coordinateOf(state, zone.x, zone.y), turns, headquarters: between }), x: zone.x, y: zone.y });
    }
  }
  const unreached = zones.filter((zone) => zone.nearest.length === 0);
  if (unreached.length > 0) lines.push({ text: t("overview.unreached", { zones: typesOf(unreached) }) });
  return lines;
}

// « 12 villes et 4 aéroports » : Map(type -> nombre), du plus nombreux au
// moins nombreux, puis dans l'ordre du contenu, le même d'une ligne à
// l'autre.
function typeList(content, tally) {
  const order = Object.keys(content.zones);
  const sorted = [...tally].sort(([a, countA], [b, countB]) => countB - countA || order.indexOf(a) - order.indexOf(b));
  return t("overview.list", { items: sorted.map(([type, count]) => t("overview.zone_count", { count, zone: nameRef(`zone.${type}.name`) })) });
}

// Un QG dans la course : « de votre QG », « du QG bleu » (en anglais, sans
// la préposition : « your HQ », « the blue HQ »).
function headquartersName(faction, viewer) {
  if (faction === viewer) return t("overview.own_headquarters");
  return t("overview.faction_headquarters", { headquarters: t(`faction.${faction}.member`, { noun: nameRef("overview.headquarters.name") }) });
}

// Les secteurs, ceux de `viewer` (avant la partie, de la première faction)
// d'abord, puis les autres dans leur ordre :
// un en-tête chacun, avec sa distance en cases au QG de `viewer`
// (« Secteur bleu, nord-est, à 21 cases », « …, à 21 cases du QG rouge »
// avant la partie) ; puis cette distance en tours,
// une ligne par modèle (« Tank léger : 4 tours, par le passage en F - 8. »),
// dans la suite de l'en-tête ; puis une ligne par ancre (« Quartier général
// en U - 2 »). Une ancre se dit avec sa couleur seulement quand elle n'est
// pas celle du secteur.
function sectorLines(state, content, overview, viewer) {
  const named = overview.sectors.map((sector) => ({ sector, owner: sectorOwner(content, sector) }));
  // D'abord ceux de la faction d'où se mesurent les distances : `viewer`,
  // ou avant la partie la première.
  const lead = viewer ?? overview.from;
  const ordered = [...named.filter(({ owner }) => lead !== null && owner === lead), ...named.filter(({ owner }) => lead === null || owner !== lead)];
  // Deux secteurs du même nom (un port à l'écart de sa base, dans la même
  // région) se distinguent par la case de leur première ancre.
  const titles = ordered.map(({ sector, owner }) => sectorTitle(sector, owner, viewer));
  const lines = [{ text: t("overview.sectors", { count: overview.sectors.length }), heading: true }];
  for (const [i, { sector, owner }] of ordered.entries()) {
    const twin = titles.filter((title) => title === titles[i]).length > 1;
    const [first] = sector.anchors;
    const title = twin ? t("overview.sector_at", { sector: titles[i], coordinate: coordinateOf(state, first.x, first.y) }) : titles[i];
    // Vue par une faction, la distance part de son QG et va sans dire ;
    // avant la partie, elle part du QG de la première faction, et se dit.
    const far = () =>
      overview.from === viewer
        ? t("overview.sector_far", { sector: title, cells: sector.distance.cells })
        : t("overview.sector_far_from", { sector: title, cells: sector.distance.cells, headquarters: headquartersName(overview.from, viewer) });
    lines.push({ text: sector.distance ? far() : title, heading: true });
    for (const model of sector.distance?.models ?? []) lines.push({ text: modelText(state, model) });
    // Le QG d'abord : c'est lui qu'on cherche ; puis les autres dans
    // l'ordre de lecture.
    const isHeadquarters = (anchor) => (content.zones[anchor.type].headquarters ? 0 : 1);
    for (const anchor of [...sector.anchors].sort((a, b) => isHeadquarters(a) - isHeadquarters(b))) {
      const zone = { type: anchor.type, faction: anchor.owner };
      const name = owner !== "shared" && anchor.owner === owner ? t(`zone.${anchor.type}.name`) : zoneName(zone);
      lines.push({ text: t("overview.anchor", { zone: name, coordinate: coordinateOf(state, anchor.x, anchor.y) }), x: anchor.x, y: anchor.y });
    }
  }
  return lines;
}

// Une distance en tours : « Infanterie : 7 tours. », « Tank léger : 6
// tours, par les passages en F - 8 et Q - 7. », « Infanterie : il lui faut
// un transport. »
function modelText(state, { type, turns, reason, passages }) {
  const unit = nameRef(`unit.${type}.name`);
  if (turns === null) return t("overview.model_none", { unit, reason: reason === "region" ? "region" : "other" });
  const cells = t("overview.list", { items: passages.map(({ x, y }) => coordinateOf(state, x, y)) });
  return t("overview.model", { unit, turns, passages: passages.length, cells });
}

// À qui est un secteur, pour le nommer : le propriétaire connu de son QG
// s'il en a un, sinon celui de toutes ses ancres s'il n'y en a qu'un (null :
// neutre), sinon « shared ».
function sectorOwner(content, sector) {
  const headquarters = sector.anchors.find((anchor) => content.zones[anchor.type].headquarters);
  if (headquarters) return headquarters.owner;
  return sector.owners.length === 1 ? sector.owners[0] : "shared";
}

// « Votre secteur, nord-ouest », « Secteur bleu, nord-est », « Secteur
// neutre, nord », « Secteur partagé, ouest ».
function sectorTitle(sector, owner, viewer) {
  const area = t(`overview.area.${sector.area}`);
  if (viewer !== null && owner === viewer) return t("overview.own_sector", { area });
  if (owner === "shared") return t("overview.shared_sector", { area });
  const noun = nameRef("overview.sector.name");
  const name = owner === null ? t("zone.neutral", { noun }) : t(`faction.${owner}.member`, { noun });
  return t("overview.sector", { sector: name, area });
}
