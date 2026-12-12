// LE SCANNER — repérer ce que la faction qui joue connaît de la carte, et y
// faire sauter le curseur (doc/interface.md/"Le scanner"). Une télécommande :
// aucune action de jeu, aucune règle. Ce qu'il parcourt vient du relevé du
// core (core/survey.js/surveyTree), qui ne trahit rien du brouillard ni de la
// furtivité ; ce fichier ne garde que la SÉLECTION, jamais sauvegardée.
//
// Quatre niveaux, chacun sa paire de touches (view/input.js/SCANNER_BINDINGS) :
// catégorie, sous-catégorie (la globale d'abord), élément (un type d'une
// faction), exemplaire. Chacun boucle, avec le son de bouclage des menus.
//
// L'ordre est FIGÉ : il se calcule depuis le curseur quand on entre dans une
// catégorie ou une sous-catégorie (`anchor`), puis ne bouge plus tant qu'on y
// reste, même quand le curseur saute. Sinon, après un saut, tout se
// rangerait autour de la nouvelle case et les index changeraient sous les
// doigts. Les distances annoncées, elles, partent toujours du curseur.
//
// Le relevé se relit à chaque touche : une unité tombée ou une zone passée à
// l'ennemi n'est jamais annoncée. La sélection se retrouve par ses clés
// (catégorie, sous-catégorie, élément, exemplaire) ; ce qui a disparu laisse
// la place au voisin : au mieux le même exemplaire, sinon le même élément,
// sinon la même sous-catégorie, sinon la même catégorie.
//
// Chaque faction garde SA sélection d'un tour à l'autre : le joueur retrouve
// ce qu'il regardait, et sous le brouillard, ce que l'une repérait ne passe
// jamais à l'autre.
//
// La catégorie géographie (core/survey.js/geographyOf) range des ensembles
// de cases (une forêt, un passage, une île) : un tel exemplaire se situe et
// se rejoint par sa case la plus proche du curseur (pointOf).

import { surveyTree, stepDistance, straightDistance, directionOf, nearestCell } from "../core/survey.js";
import { unitById } from "../core/game.js";
import { t, getLocale } from "../data/i18n/index.js";
import { announce } from "../lib/announce.js";
import { announceMenuLine } from "../lib/menu.js";
import { playMenuSound } from "./menu-sounds.js";
import { unitCellText, groundText, coordinateOf, inSight } from "./game-texts.js";

// `content` : le registre ; `getCursor()` : la case du curseur ;
// `placeCursor(state, x, y)` : y pose le curseur et dit la case, comme une
// flèche (le son de refus compris, en visant) ; `geographyOf(state)` : les
// entrées de la catégorie géographie (view/geography.js/surveyEntries).
// -> { onAction(action, state), reset(), rememberCursor(state) }.
export function makeScanner({ content, getCursor, placeCursor, geographyOf }) {
  // La sélection de la faction qui joue, ou null avant sa première touche :
  //   anchor      : la case d'où l'ordre a été calculé ;
  //   category, subcategory (null : la globale), element : les clés ;
  //   elementIndex : sa place, pour retrouver un voisin s'il a disparu ;
  //   entry       : l'identité de l'exemplaire (voir identity).
  let selection = null;
  // La case d'avant le dernier saut (Maj+Origine y revient), ou null.
  let back = null;
  // La faction à qui sont `selection` et `back`, et ce que les autres ont
  // laissé : faction -> { selection, back }.
  let owner = null;
  const kept = new Map();

  // Une autre faction joue : on range ce qu'avait la précédente, et l'on
  // reprend ce qu'elle-même avait laissé.
  function sync(state) {
    if (owner === state.currentFaction) return;
    if (owner !== null) kept.set(owner, { selection, back });
    ({ selection, back } = kept.get(state.currentFaction) ?? { selection: null, back: null });
    owner = state.currentFaction;
  }

  // L'arbre du relevé, rangé depuis l'ancre de la sélection.
  const treeOf = (state) => surveyTree(state, content, state.currentFaction, selection.anchor, { geography: geographyOf(state) });

  // La case où se trouve un exemplaire, vu du curseur : la sienne, ou pour
  // un ensemble de cases (la géographie), la plus proche.
  const pointOf = (state, entry) => (entry.kind === "geography" ? nearestCell(entry.cells, state.terrain[0].length, getCursor()) : entry);

  // Ce qui est sélectionné, retrouvé dans l'arbre d'aujourd'hui, ou null si
  // sa catégorie a disparu. -> { categories, categoryIndex, subcategories,
  // subcategoryIndex, elements, elementIndex, entries, entryIndex }.
  function locate(state) {
    const categories = treeOf(state);
    const categoryIndex = categories.findIndex((node) => node.category === selection.category);
    if (categoryIndex < 0) return null;
    const { subcategories } = categories[categoryIndex];
    const subcategoryIndex = Math.max(0, subcategories.findIndex((node) => node.subcategory === selection.subcategory));
    const { elements } = subcategories[subcategoryIndex];
    let elementIndex = elements.findIndex((node) => node.element === selection.element);
    if (elementIndex < 0) elementIndex = Math.min(selection.elementIndex, elements.length - 1);
    const { entries } = elements[elementIndex];
    const entryIndex = Math.max(0, entries.findIndex((entry) => identity(entry) === selection.entry));
    return { categories, categoryIndex, subcategories, subcategoryIndex, elements, elementIndex, entries, entryIndex };
  }

  // Pose la sélection sur `place` : la catégorie, la sous-catégorie,
  // l'élément et l'exemplaire désignés par leurs index.
  function select(place, { categoryIndex, subcategoryIndex, elementIndex, entryIndex }) {
    const category = place.categories[categoryIndex];
    const subcategory = category.subcategories[subcategoryIndex];
    const element = subcategory.elements[elementIndex];
    selection = {
      ...selection,
      category: category.category,
      subcategory: subcategory.subcategory,
      element: element.element,
      elementIndex,
      entry: identity(element.entries[entryIndex]),
    };
  }

  // Une nouvelle catégorie ou sous-catégorie : l'ordre repart du curseur.
  // -> le relevé rangé de là.
  function reanchor(state) {
    selection = { ...selection, anchor: { ...getCursor() } };
    return treeOf(state);
  }

  // Le pas `delta` dans une liste de `total`, en boucle. -> { index, wrapped }.
  function step(index, delta, total) {
    const next = index + delta;
    if (next >= 0 && next < total) return { index: next, wrapped: false };
    return { index: (next + total) % total, wrapped: true };
  }

  // Dit `text`, avec le son et l'étoile du bouclage s'il a eu lieu.
  function say(text, wrapped) {
    if (wrapped) {
      playMenuSound("wrap");
      announceMenuLine(text, true);
    } else {
      announce(text, { assertive: true });
    }
  }

  // Le premier usage : la première catégorie (ou la dernière, en reculant),
  // rangée depuis le curseur. -> false si rien n'est à repérer.
  function start(state, delta) {
    selection = { anchor: { ...getCursor() } };
    const categories = treeOf(state);
    if (categories.length === 0) {
      selection = null;
      playMenuSound("refusal");
      announce(t("scanner.nothing"), { assertive: true });
      return false;
    }
    const categoryIndex = delta > 0 ? 0 : categories.length - 1;
    selection = { ...selection, category: categories[categoryIndex].category };
    select({ categories }, { categoryIndex, subcategoryIndex: 0, elementIndex: 0, entryIndex: 0 });
    announce(joinCategory(state, categories[categoryIndex], 0), { assertive: true });
    return true;
  }

  // La sélection, à jour pour la faction qui joue, ou null (alors annoncé,
  // s'il n'y a rien du tout, par start).
  function current(state) {
    if (!selection) return null;
    const place = locate(state);
    if (place) return place;
    // Sa catégorie a disparu : on repart de la première.
    selection = null;
    return null;
  }

  // --- Annonces ---------------------------------------------------------------

  // La catégorie `node` sur sa sous-catégorie d'index `subcategoryIndex`,
  // puis l'élément sélectionné : « Vos unités, 13 éléments, 3
  // sous-catégories. Tank léger rouge 1… ». La globale dit le nombre de
  // sous-catégories ; une autre se nomme.
  function joinCategory(state, node, subcategoryIndex) {
    const sub = node.subcategories[subcategoryIndex];
    const category = t(`scanner.category.${node.category}`);
    const head =
      sub.subcategory === null
        ? t("scanner.category", { category, count: sub.elements.length, subcategories: node.subcategories.length - 1 })
        : t("scanner.subcategory", { category, subcategory: t(`scanner.subcategory.${sub.subcategory}`), count: sub.elements.length });
    return `${head} ${copyText(state, sub.elements[0].entries, 0)}`;
  }

  // L'exemplaire d'index `entryIndex` d'un élément : ce qu'il est, où il est
  // par rapport au curseur, puis sa place parmi les exemplaires. La place de
  // l'élément ne se dit pas : elle charge l'annonce pour peu d'usage.
  function copyText(state, entries, entryIndex) {
    return t("scanner.copy", { thing: entryText(state, entries[entryIndex]), where: straightText(pointOf(state, entries[entryIndex])), copy: entryIndex + 1, copies: entries.length });
  }

  // Ce qu'est un exemplaire : une unité comme sur sa case ; une zone comme
  // sa case vide, même si une unité l'occupe (« ville verte (60 %) en C -
  // 4 », « ville verte en C - 4, brouillard »).
  function entryText(state, entry) {
    if (entry.kind === "unit") return unitCellText(state, content, unitById(state, entry.unitId));
    if (entry.kind === "geography") return geographyText(state, entry);
    const { x, y } = entry;
    return t("game.cell", { ground: groundText(state, content, x, y), coordinate: coordinateOf(state, x, y), fog: inSight(state, content, x, y) ? "no" : "yes" });
  }

  // Ce qu'est un exemplaire de la géographie : ce qu'il est, sa taille, et
  // le rectangle qui le contient (ses coins nord-ouest et sud-est), ou sa
  // case s'il n'en a qu'une (« forêt, 6 cases, de C - 3 à D - 5 »).
  function geographyText(state, entry) {
    const { minX, minY, maxX, maxY } = entry.box;
    const place = { cells: entry.cells.length, from: coordinateOf(state, minX, minY), to: coordinateOf(state, maxX, maxY) };
    const locomotions = (entry.locomotions ?? []).map((locomotion) => t(`locomotion.${locomotion}.name`));
    if (entry.subcategory === "passages") return t("scanner.geography.passage", { ...place, width: entry.wide, locomotions });
    if (entry.subcategory === "islands") return t("scanner.geography.island", { ...place, locomotions, zones: entry.zones });
    return t("scanner.geography.landscape", { ...place, terrain: t(`terrain.${entry.type}.name`) });
  }

  // La distance à vol d'oiseau depuis le curseur jusqu'à la case `entry`,
  // une décimale, et la direction : « 3,2 nord-est », ou « ici ».
  function straightText(entry) {
    const cursor = getCursor();
    const direction = directionOf(cursor, entry);
    if (direction === null) return t("scanner.here");
    const value = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(straightDistance(cursor, entry));
    return t("scanner.straight", { value, direction: t(`scanner.direction.${direction}`) });
  }

  // --- Touches -----------------------------------------------------------------

  const LEVELS = {
    // Une autre catégorie, sur sa sous-catégorie globale, rangée depuis le
    // curseur.
    category(state, delta) {
      const place = current(state);
      if (!place) return start(state, delta);
      const categories = reanchor(state);
      const moved = step(place.categoryIndex, delta, categories.length);
      selection = { ...selection, category: categories[moved.index].category };
      select({ categories }, { categoryIndex: moved.index, subcategoryIndex: 0, elementIndex: 0, entryIndex: 0 });
      say(joinCategory(state, categories[moved.index], 0), moved.wrapped);
      return true;
    },
    // Une autre sous-catégorie de la catégorie, rangée depuis le curseur.
    subcategory(state, delta) {
      const place = current(state);
      if (!place) return start(state, delta);
      const categories = reanchor(state);
      const node = categories.find((other) => other.category === selection.category);
      const index = node.subcategories.findIndex((sub) => sub.subcategory === selection.subcategory);
      const moved = step(Math.max(0, index), delta, node.subcategories.length);
      select({ categories }, { categoryIndex: categories.indexOf(node), subcategoryIndex: moved.index, elementIndex: 0, entryIndex: 0 });
      say(joinCategory(state, node, moved.index), moved.wrapped);
      return true;
    },
    // Un autre élément, sur son exemplaire le plus proche de l'ancre.
    element(state, delta) {
      const place = current(state);
      if (!place) return start(state, delta);
      const moved = step(place.elementIndex, delta, place.elements.length);
      select(place, { ...place, elementIndex: moved.index, entryIndex: 0 });
      say(copyText(state, place.elements[moved.index].entries, 0), moved.wrapped);
      return true;
    },
    // Un autre exemplaire de l'élément.
    copy(state, delta) {
      const place = current(state);
      if (!place) return start(state, delta);
      const moved = step(place.entryIndex, delta, place.entries.length);
      select(place, { ...place, entryIndex: moved.index });
      say(copyText(state, place.entries, moved.index), moved.wrapped);
      return true;
    },
  };

  // L'exemplaire sélectionné, ou null après le refus qui le dit.
  function selectedEntry(state) {
    const place = current(state);
    if (place) return place.entries[place.entryIndex];
    playMenuSound("refusal");
    announce(t("scanner.none"), { assertive: true });
    return null;
  }

  function onAction(action, state) {
    sync(state);
    const levels = {
      nextCategory: ["category", 1],
      previousCategory: ["category", -1],
      nextSubcategory: ["subcategory", 1],
      previousSubcategory: ["subcategory", -1],
      nextElement: ["element", 1],
      previousElement: ["element", -1],
      nextCopy: ["copy", 1],
      previousCopy: ["copy", -1],
    };
    if (levels[action]) {
      const [level, delta] = levels[action];
      LEVELS[level](state, delta);
      return;
    }
    if (action === "jumpBack") {
      if (!back) {
        playMenuSound("refusal");
        announce(t("scanner.no_jump"), { assertive: true });
        return;
      }
      const { x, y } = back;
      back = null;
      placeCursor(state, x, y);
      return;
    }
    const entry = selectedEntry(state);
    if (!entry) return;
    const point = pointOf(state, entry);
    if (action === "jump") {
      back = { ...getCursor() };
      placeCursor(state, point.x, point.y);
    } else if (action === "steps") {
      // En cases, comme les portées et le déplacement, et la direction pour
      // savoir où chercher.
      const steps = stepDistance(getCursor(), point);
      const direction = directionOf(getCursor(), point);
      announce(steps === 0 ? t("scanner.here") : t("scanner.steps", { steps, direction: t(`scanner.direction.${direction}`) }), { assertive: true });
    } else if (action === "straight") {
      announce(straightText(point), { assertive: true });
    }
  }

  // Tout oublier, pour toutes les factions : une autre partie.
  function reset() {
    selection = null;
    back = null;
    owner = null;
    kept.clear();
  }

  // Un saut fait ailleurs (le menu du radar) : la case du curseur avant lui
  // devient celle où Maj+Origine revient.
  function rememberCursor(state) {
    sync(state);
    back = { ...getCursor() };
  }

  return { onAction, reset, rememberCursor };
}

// L'identité d'un exemplaire, stable d'un relevé à l'autre : l'id d'une
// unité (elle se déplace), la case d'une zone (elle ne bouge jamais), la
// première case d'un ensemble de la géographie et ce qu'il est.
function identity(entry) {
  if (entry.kind === "unit") return `unit:${entry.unitId}`;
  if (entry.kind === "geography") return `geography:${entry.element}:${entry.cells[0]}`;
  return `zone:${entry.x},${entry.y}`;
}
