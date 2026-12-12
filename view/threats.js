// LA VISION TACTIQUE — les menaces de la carte, dites au joueur
// (doc/interface.md/"Les menaces"). Ce qu'un joueur voyant lirait dans des
// zones colorées qui se chevauchent, résumé case par case : un mode (C) qui
// ajoute la menace à l'annonce de chaque case survolée, et le détail sur
// demande (X, Maj+X). Le calcul est au core (core/threats.js) ; ce fichier ne
// garde que le mode, de la présentation pure, jamais sauvegardée.
//
// Quatre modes, dans l'ordre de C :
//   off      : rien ;
//   enemy    : combien d'unités ennemies peuvent frapper la case ;
//   targeted : le plus gros dégât estimé contre le SUJET posé sur la case
//              (l'unité qui vise, sinon l'unité désignée), puis combien
//              d'unités ennemies peuvent l'y atteindre ; sans sujet, comme
//              enemy ;
//   allied   : sur un ennemi visible, le plus gros dégât qu'on peut lui
//              infliger, puis combien des siens le peuvent ; ailleurs,
//              combien de ses unités et d'alliés
//              peuvent frapper la case.

import { threatMap, threatsAt, safestCell } from "../core/threats.js";
import { directionOf, stepDistance } from "../core/survey.js";
import { unitById, areAllied } from "../core/game.js";
import { t } from "../data/i18n/index.js";
import { announce } from "../lib/announce.js";
import { unitName, withIntegrity, unitAt, coordinateOf } from "./game-texts.js";

export const THREAT_MODES = ["off", "enemy", "targeted", "allied"];

// `content` : le registre ; `subjectOf(state)` : l'unité de la faction qui
// joue dont la menace ciblée parle, ou null.
// -> { onCycle(), cellText(state, x, y), detailsOf(state, x, y), safeOf(state, from, cells) }.
export function makeThreatView({ content, subjectOf }) {
  let mode = "off";
  // La carte du dernier état et du dernier savoir demandés : un nouvel état
  // (chaque geste en rend un) ou une autre faction, et elle se recalcule.
  let cache = { state: null, viewer: null, map: null };

  function mapOf(state) {
    if (cache.state !== state || cache.viewer !== state.currentFaction) {
      cache = { state, viewer: state.currentFaction, map: threatMap(state, content, state.currentFaction) };
    }
    return cache.map;
  }

  // Ce que le mode demande à la carte sur (x, y) : le côté et le sujet.
  function queryOf(state, x, y) {
    if (mode === "allied") {
      const enemy = unitAt(state, content, x, y);
      const target = enemy && !areAllied(state, enemy.faction, state.currentFaction) ? enemy : null;
      return { side: "allied", subject: target };
    }
    return { side: "enemy", subject: mode === "targeted" ? subjectOf(state) : null };
  }

  // C : le mode suivant, dit.
  function onCycle() {
    mode = THREAT_MODES[(THREAT_MODES.indexOf(mode) + 1) % THREAT_MODES.length];
    announce(t("threats.mode_set", { mode: t(`threats.mode.${mode}`) }), { assertive: true });
  }

  // Ce que le mode ajoute à l'annonce de la case (x, y), ou null : rien à
  // dire (mode désactivé, aucune menace).
  function cellText(state, x, y) {
    if (mode === "off") return null;
    const query = queryOf(state, x, y);
    const threats = threatsAt(state, content, mapOf(state), x, y, query);
    if (threats.length === 0) return null;
    // Avec un sujet, le plus gros dégât d'abord, puis le nombre d'unités qui
    // peuvent l'atteindre : l'ordre d'idée, puis l'ampleur.
    const count = threats.length;
    if (query.side === "allied") {
      return query.subject ? t("threats.allied_damage", { damage: threats[0].damage, count }) : t("threats.allied_count", { count });
    }
    return query.subject ? t("threats.damage", { damage: threats[0].damage, count }) : t("threats.count", { count });
  }

  // X et Maj+X : le détail des menaces de la case (x, y) selon le mode (les
  // alliées en mode allié, les ennemies sinon), de la plus forte à la plus
  // faible quand il y a un sujet. -> { title, empty, items: [{ unitId, x, y,
  // brief, text }] }, `empty` : la phrase à dire s'il n'y a rien. Chaque
  // unité dit sa case ; `brief` (X, d'un trait) tait ses armes, qui
  // l'allongeaient beaucoup ; `text` (le menu de Maj+X, une ligne chacune)
  // les garde.
  function detailsOf(state, x, y) {
    const query = queryOf(state, x, y);
    const threats = threatsAt(state, content, mapOf(state), x, y, query);
    const allied = query.side === "allied";
    const items = threats.map((threat) => {
      const unit = unitById(state, threat.unitId);
      const slots = threat.slot === null ? threat.slots : [threat.slot];
      const weapons = slots.map((slot) => t(`weapon.${content.units[unit.type].weapons[slot].id}.name`));
      const steps = stepDistance({ x, y }, unit);
      const where = steps === 0 ? t("scanner.here") : t("radar.distance", { steps, direction: t(`scanner.direction.${directionOf({ x, y }, unit)}`) });
      const head = { unit: withIntegrity(unitName(unit), unit), coordinate: coordinateOf(state, unit.x, unit.y), weapons, where };
      const said = threat.damage === null ? head : { ...head, damage: threat.damage };
      const brief = t(threat.damage === null ? "threats.brief" : "threats.brief_damage", said);
      const text = t(threat.damage === null ? "threats.item" : "threats.item_damage", said);
      return { unitId: unit.id, x: unit.x, y: unit.y, brief, text };
    });
    return {
      title: t("threats.title", { side: allied ? "allied" : "enemy", coordinate: coordinateOf(state, x, y) }),
      empty: t(allied ? "threats.none_allied" : "threats.none"),
      items,
    };
  }

  // Maj+C : la case sûre la plus proche de `from`, selon le mode : avec le
  // sujet, sauf en mode « ennemies », qui compte toutes les menaces ; en
  // mode allié, sûre ET couverte par les siens. `cells` : où chercher (les
  // cases d'une visée), toute la carte si null.
  // -> { found, text, intro } : `found`, la case (core/threats.js/
  // safestCell) ou null ; `text`, ce que dit la carte (la case, sa distance
  // et sa direction) ; `intro`, ce qui précède la case quand le curseur y
  // saute.
  function safeOf(state, from, cells) {
    const subject = mode === "enemy" ? null : subjectOf(state);
    const covered = mode === "allied";
    const found = safestCell(state, content, mapOf(state), from, { subject, cells, covered });
    if (found === null) {
      const none = t("threats.no_cover");
      return { found, text: none, intro: none };
    }
    const where = found.steps === 0 ? t("scanner.here") : t("radar.distance", { steps: found.steps, direction: t(`scanner.direction.${directionOf(from, found)}`) });
    const head = { covered: covered ? "yes" : "no", where, coordinate: coordinateOf(state, found.x, found.y) };
    if (found.safe) return { found, text: t("threats.safe", head), intro: t("threats.safe_jump", head) };
    const threat = subject === null ? t("threats.count", { count: found.count }) : t("threats.damage", { damage: found.level, count: found.count });
    return { found, text: t("threats.unsafe", { ...head, threat }), intro: t("threats.unsafe_jump", { ...head, threat }) };
  }

  return { onCycle, cellText, detailsOf, safeOf };
}
