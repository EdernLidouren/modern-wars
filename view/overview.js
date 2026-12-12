// LA VUE D'ENSEMBLE, dite au joueur (doc/interface.md/"La vue d'ensemble") :
// les faits de core/overview.js mis en lignes, pour un menu à en-têtes. Une
// ligne, un fait, deux ou trois chiffres au plus : celui qui veut
// l'essentiel saute d'en-tête en en-tête, celui qui veut le détail descend.

import { mapOverview } from "../core/overview.js";
import { t, nameRef } from "../data/i18n/index.js";
import { joinSentences } from "../lib/announce.js";
import { coordinateOf, zoneName } from "./game-texts.js";

// Les lignes de la vue d'ensemble de la carte de `state`, telle que la sait
// `viewer` (une faction, ou null avant la partie : les vrais propriétaires,
// et aucun « vous »).
// -> [{ text, heading, x, y }] : `heading` vrai pour un en-tête ; `x`, `y`
//    la case d'une ligne qui en désigne une (une ancre), sinon absents.
export function overviewLines(state, content, viewer = null) {
  const overview = mapOverview(state, content, { viewer });
  return [...shapeLines(overview), ...sectorLines(state, content, overview, viewer)];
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

// Les secteurs, ceux de `viewer` d'abord, puis les autres dans leur ordre :
// un en-tête chacun (« Secteur bleu, nord-est »), puis une ligne par ancre
// (« Quartier général en U - 2 »). Une ancre se dit avec sa couleur
// seulement quand elle n'est pas celle du secteur.
function sectorLines(state, content, overview, viewer) {
  const named = overview.sectors.map((sector) => ({ sector, owner: sectorOwner(content, sector) }));
  const ordered = [...named.filter(({ owner }) => viewer !== null && owner === viewer), ...named.filter(({ owner }) => viewer === null || owner !== viewer)];
  // Deux secteurs du même nom (un port à l'écart de sa base, dans la même
  // région) se distinguent par la case de leur première ancre.
  const titles = ordered.map(({ sector, owner }) => sectorTitle(sector, owner, viewer));
  const lines = [{ text: t("overview.sectors", { count: overview.sectors.length }), heading: true }];
  for (const [i, { sector, owner }] of ordered.entries()) {
    const twin = titles.filter((title) => title === titles[i]).length > 1;
    const [first] = sector.anchors;
    lines.push({ text: twin ? t("overview.sector_at", { sector: titles[i], coordinate: coordinateOf(state, first.x, first.y) }) : titles[i], heading: true });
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
