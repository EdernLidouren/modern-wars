// LES TEXTES DE PARTIE — comment l'écran de partie nomme ce qu'il dit : une
// unité (« infanterie rouge 2 »), une zone, une coordonnée, une case telle
// que la faction qui joue la voit, avec l'intégrité selon la préférence.
// Des fonctions pures de l'état, sans règle de jeu : ce qu'une faction voit
// vient du core (core/visibility.js). Partagées par l'écran de partie
// (view/game-screen.js), les informations d'une case (view/info-texts.js) et
// l'historique (view/history-text.js).

import { joinSentences } from "../lib/announce.js";
import { formatCoordinate } from "../lib/coordinate-label.js";
import { t, nameRef } from "../data/i18n/index.js";
import { getPref, PREF_CONSTRAINTS } from "../config/preferences.js";
import { zoneAt, captureThreshold, areAllied, MAX_INTEGRITY } from "../core/game.js";
import { visibleUnits, canSee, knownFaction } from "../core/visibility.js";
import { hasSomethingToDo, zonePassed } from "../core/turn.js";

// « infanterie rouge 2 » : le nom de l'unité accordé à la couleur de sa
// faction (doc/content.md/"Nommer par la couleur de faction"), puis son
// numéro, toujours dit, même quand elle est seule de son type : le nom d'une
// unité ne change jamais en cours de partie.
export function unitName(unit) {
  return numbered(t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), unit);
}

// Un nom d'unité déjà composé (avec ou sans couleur), suivi de son numéro.
export function numbered(name, unit) {
  return t("game.unit_number", { unit: name, number: unit.number });
}

// « C - 4 » : colonnes en lettres, lignes comptées depuis le haut, ou depuis
// le bas si le joueur l'a choisi (préférence rowsFromBottom, relue à chaque
// annonce). Dans lib/coordinate-label.js, invertY vrai veut dire « ligne du
// haut = 1 », d'où la négation.
export function coordinateOf(state, x, y) {
  const rowsFromBottom = getPref("rowsFromBottom", PREF_CONSTRAINTS.rowsFromBottom.default);
  return formatCoordinate(x, y, state.terrain.length, { alphaX: true, invertY: !rowsFromBottom });
}

// L'unité que la faction qui joue voit en (x, y), ou null. Toujours d'après
// la vue de faction : une unité cachée ne s'annonce jamais.
export function unitAt(state, content, x, y) {
  return visibleUnits(state, content, state.currentFaction).find((unit) => unit.x === x && unit.y === y) ?? null;
}

// Où en est une unité, pour les annonces : « ready », « interrupted »
// (prête, mais un déplacement interrompu l'a laissée là : doc/rules.md/
// "Vocabulaire"), « moved », « passed » ou « done ». Le tour passé l'emporte
// sur le déplacement : c'est ce que le joueur a décidé en dernier.
export function unitProgress(unit) {
  if (unit.passed) return "passed";
  return unit.status === "ready" && unit.halted ? "interrupted" : unit.status;
}

// Le nom d'une unité ou d'une zone suivi de son intégrité entre parenthèses :
// « tank léger vert (70 %) ». Des parenthèses plutôt qu'une virgule : le
// lecteur d'écran les lit d'un trait, sans pause. L'intégrité pleine se tait
// si le joueur l'a choisi (préférence omitFullIntegrity). `name` : le nom
// déjà composé (avec ou sans couleur de faction) ; `thing` : l'unité ou la
// zone.
export function withIntegrity(name, thing) {
  if (thing.integrity === MAX_INTEGRITY && pref("omitFullIntegrity")) return name;
  return t("game.unit_integrity", { unit: name, integrity: thing.integrity });
}

// Le nom d'une zone : par la couleur de sa faction (« ville rouge ») ou
// neutre (« port neutre »).
export function zoneName(zone) {
  const noun = nameRef(`zone.${zone.type}.name`);
  return zone.faction === null ? t("zone.neutral", { noun }) : t(`faction.${zone.faction}.member`, { noun });
}

// Une zone telle que la case la dit : son nom, son intégrité, et la jauge
// d'une capture en cours (« base verte (60 %), capture 120 sur 160 »).
function zoneText(zone) {
  const text = withIntegrity(zoneName(zone), zone);
  if (zone.capture === 0) return text;
  return t("game.zone_capture", { zone: text, progress: zone.capture, threshold: captureThreshold(zone) });
}

// La zone en (x, y) telle que la faction qui joue la connaît, ou null : son
// propriétaire est le dernier qu'elle a vu (core/visibility.js/
// knownFaction), le vrai sur une case qu'elle voit.
export function knownZoneAt(state, x, y) {
  const zone = zoneAt(state, x, y);
  return zone && { ...zone, faction: knownFaction(zone, state.currentFaction) };
}

// La faction qui joue voit-elle la case (x, y) ? Sans brouillard, toujours.
export function inSight(state, content, x, y) {
  return canSee(state, content, state.currentFaction, x, y);
}

// Le sol de la case, tel qu'il se dit : la zone s'il y en a une (elle
// remplace le terrain, doc/rules.md), sinon le terrain. Une zone dans le
// brouillard se dit par son seul nom, sa dernière faction connue : son
// intégrité et sa jauge de capture changent sans qu'on le voie.
export function groundText(state, content, x, y) {
  const zone = knownZoneAt(state, x, y);
  if (!zone) return t(`terrain.${state.terrain[y][x]}.name`);
  return inSight(state, content, x, y) ? zoneText(zone) : zoneName(zone);
}

// Une case, sur un seul modèle : d'abord ce qui l'occupe, puis « en » et la
// coordonnée, puis le sol (zone ou terrain) s'il reste à dire, et enfin où en
// est l'unité.
//   « forêt en C - 4 », « ville rouge (60 %) en C - 4 » ;
//   « tank léger vert (70 %) en C - 4, forêt » ;
//   « infanterie rouge en A - 1, ville verte, capture 100 sur 200, tour fini » ;
//   « chaland rouge 1 en K - 2, plage, transporte infanterie rouge 2 (70 %) ».
// Ce que porte un transport ne se dit qu'à sa faction et à ses alliés
// (doc/rules.md/"Transport d'unités") : l'ennemi voit le transport, jamais
// son chargement.
// Le statut (« déplacement fait », « tour passé », « tour fini ») n'est dit
// que pour une unité de la faction qui joue qui a déjà servi : celui d'une
// unité adverse reste celui de la fin de son propre tour, il n'apprend rien.
// Il vient en dernier : le son de refus signale déjà, dès l'arrivée sur la
// case, une unité qui ne peut plus agir.
export function cellText(state, content, x, y) {
  const ground = groundText(state, content, x, y);
  const coordinate = coordinateOf(state, x, y);
  const unit = unitAt(state, content, x, y);
  // Une case occupée par une unité qu'on voit est toujours en vue : seule
  // une case vide peut être dans le brouillard.
  if (!unit) return emptyCellText(state, content, x, y);
  return unitCellText(state, content, unit);
}

// Où en est une unité de la faction qui joue, dit sur sa case : celui de
// unitProgress, sauf pour une unité en attente qui n'a rien d'autre à faire
// que passer son tour (core/turn.js/hasSomethingToDo) : « rien à faire »,
// qui dit pourquoi elle est sortie du cycle des unités et du menu de fin de
// tour.
function cellStatus(state, content, unit) {
  const progress = unitProgress(unit);
  if (progress === "passed" || progress === "done") return progress;
  return hasSomethingToDo(state, content, unit.id) ? progress : "idle";
}

// Une case dite sans l'unité qui l'occupe : son sol, sa coordonnée, le
// brouillard, et pour une zone de la faction qui joue qui a passé son tour
// (core/turn.js/passZone), « tour passé » : « base rouge en C - 1, tour
// passé ».
export function emptyCellText(state, content, x, y) {
  return t("game.cell", {
    ground: groundText(state, content, x, y),
    coordinate: coordinateOf(state, x, y),
    fog: inSight(state, content, x, y) ? "no" : "yes",
    passed: zonePassed(state, x, y) ? "yes" : "no",
  });
}

// Une unité que voit la faction qui joue, dite comme sur sa case (voir
// cellText) : « tank léger vert 1 (70 %) en C - 4, forêt ». Pour nommer une
// unité précise, quand la case pourrait en dire une autre.
export function unitCellText(state, content, unit) {
  const ground = groundText(state, content, unit.x, unit.y);
  const coordinate = coordinateOf(state, unit.x, unit.y);
  const status = unit.faction === state.currentFaction ? cellStatus(state, content, unit) : "ready";
  // « furtivité » : seules les unités de son camp peuvent l'être ici, une
  // unité ennemie furtive ne se voit pas (core/visibility.js).
  const cargo = areAllied(state, unit.faction, state.currentFaction) ? unit.cargo.map((carried) => withIntegrity(unitName(carried), carried)) : [];
  return t("game.cell_occupied", {
    unit: withIntegrity(unitName(unit), unit),
    ground,
    coordinate,
    status,
    hidden: unit.hidden ? "yes" : "no",
    loaded: cargo.length > 0 ? "yes" : "no",
    cargo: cargo.length > 0 ? t("game.cargo", { units: cargo }) : "",
  });
}

// L'ordre de lecture : ligne par ligne du nord au sud, d'ouest en est.
export function byReadingOrder(units) {
  return [...units].sort((a, b) => a.y - b.y || a.x - b.x);
}

// `text` suivi de la phrase `extra`, si elle existe ; l'un ou l'autre peut
// manquer (null).
export function withSentence(text, extra) {
  if (!extra) return text;
  return text ? joinSentences(text, extra) : extra;
}

// Une préférence booléenne, relue à chaque usage.
export function pref(key) {
  return getPref(key, PREF_CONSTRAINTS[key].default);
}
