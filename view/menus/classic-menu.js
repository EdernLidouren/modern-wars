// LE MODE CLASSIQUE — la liste de ses cartes, puis la configuration de la
// partie sur la carte choisie (doc/interface.md/"Commencer une partie") :
// la vue d'ensemble de la carte (view/overview.js), une entrée par faction, qui résume ses réglages et ouvre son sous-menu,
// puis le brouillard, le revenu de base, « Annuler » et « Commencer la
// partie », en dernier.
//
// Aucune règle ici : la configuration par défaut, ses refus et la partie
// viennent du core (core/setup.js). Ce fichier ne garde que la configuration
// EN COURS de réglage, le temps du menu : jamais sauvegardée, elle repart des
// valeurs par défaut de la carte à chaque ouverture.

import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMenuScreen } from "../../lib/menu.js";
import { announce } from "../../lib/announce.js";
import { t } from "../../data/i18n/index.js";
import { defaultSetup, setupProblem, SETUP_CONTROLLERS, SETUP_TEMPERS } from "../../core/setup.js";
import { openConfirmation } from "./confirmation.js";
import { playMenuSound } from "../menu-sounds.js";
import { hasSave } from "../save-storage.js";
import { RULES } from "../../config/rules.js";
import { gameFromMap } from "../../core/setup.js";
import { accessRegions } from "../../core/regions.js";
import { passages } from "../../core/passages.js";
import { overviewLines } from "../overview.js";
import { makeHeadingMenuScreen } from "../heading-menu.js";

// `maps` : les cartes classiques, [{ id, map }], dans l'ordre de leur liste ;
// `content` : le registre ; `startGame(map, setup)` : lance la partie (main.js).
// -> le menu des cartes.
export function createClassicMenu({ maps, content, startGame }) {
  return {
    title: "menu.classic.title",
    closable: true,
    entries: maps.map(({ id, map }) => ({
      label: "menu.classic.map",
      labelParams: { name: t(`map.classic.${id}.name`), factions: map.factions.length, width: map.terrain[0].length, height: map.terrain.length },
      onActivate: () => openSetup({ id, map, content, startGame }),
    })),
  };
}

// La configuration de la partie sur la carte `map`.
function openSetup({ id, map, content, startGame }) {
  let setup = defaultSetup(map, content);
  // Change la faction d'index `index` : une nouvelle configuration, jamais
  // une retouche de l'ancienne.
  const change = (index, fields) => {
    setup = { ...setup, factions: setup.factions.map((faction, i) => (i === index ? { ...faction, ...fields } : faction)) };
  };
  // Le résumé d'une faction, dans son entrée : « Faction 1 : rouge, joueur,
  // seule. »
  const summary = (index) => {
    const faction = setup.factions[index];
    return {
      number: index + 1,
      color: t(`faction.${faction.color}.color`),
      controller: faction.controller,
      team: faction.team === null ? "none" : "some",
      teamName: faction.team === null ? "" : t(`team.${faction.team}.name`),
    };
  };
  // L'analyse de la carte, d'avance : une demi-seconde sur une grande
  // carte, qu'on attend volontiers en la choisissant, pas en ouvrant sa vue
  // d'ensemble. Elle ne dépend que du terrain et du type des zones : les
  // couleurs choisies ensuite n'y changent rien.
  const preview = gameFromMap(map, content);
  const analysis = accessRegions(preview, content);
  const cached = { analysis, passages: passages(preview, content, analysis) };
  // La vue d'ensemble, avant la partie : sans « vous », les distances
  // depuis le QG de la première faction, aux couleurs choisies. Sans les
  // équipes choisies : une configuration à une seule équipe, refusée au
  // départ (setupProblem), ne ferait pas de partie à décrire.
  function openOverview() {
    const colors = defaultSetup(map, content);
    const state = gameFromMap(map, content, { ...colors, factions: colors.factions.map((faction, i) => ({ ...faction, color: setup.factions[i].color })) });
    const lines = overviewLines(state, content, null, cached);
    const menu = {
      title: "overview.title",
      closable: true,
      entries: lines.map((line) => ({ label: "game.entry", labelParams: { text: line.text } })),
    };
    pushScreen(makeHeadingMenuScreen(menu, lines.flatMap((line, i) => (line.heading ? [i] : [])), t));
  }

  const factionEntries = setup.factions.map((_, index) => ({
    label: "menu.setup.faction",
    labelParams: summary(index),
    onActivate: () => openFaction(index),
  }));

  // Commencer : refusé s'il n'y a pas de joueur, ou qu'une seule équipe ;
  // sinon, après la confirmation qui protège une sauvegarde existante.
  function start() {
    const problem = setupProblem(setup);
    if (problem !== null) {
      playMenuSound("refusal");
      announce(t(`menu.setup.${problem}`), { assertive: true });
      return;
    }
    // Une graine neuve à chaque partie, pour les tempéraments aléatoires :
    // l'aléa vient d'ici, de la vue, jamais du core, qui tire d'après elle.
    const chosen = { ...setup, seed: Math.floor(Math.random() * 2 ** 31) };
    if (hasSave()) openConfirmation("menu.main.new_game_confirm_title", () => startGame(map, chosen));
    else startGame(map, chosen);
  }

  const menu = {
    title: "menu.setup.title",
    titleParams: { name: t(`map.classic.${id}.name`) },
    closable: true,
    entries: [
      { label: "menu.setup.overview", descriptionKey: "menu.setup.overview.description", onActivate: openOverview },
      ...factionEntries,
      {
        kind: "toggle",
        labelKey: "menu.setup.fog",
        descriptionKey: "menu.setup.fog.description",
        default: setup.fog,
        getValue: () => setup.fog,
        setValue: (value) => {
          setup = { ...setup, fog: value };
        },
      },
      // Le revenu de base, d'un pas de l'intervalle des règles par flèche,
      // de deux avec Ctrl ; dit comme une somme (« 1 500 »).
      {
        kind: "slider",
        labelKey: "menu.setup.base_income",
        descriptionKey: "menu.setup.base_income.description",
        min: RULES.baseIncomeRange.min,
        max: RULES.baseIncomeRange.max,
        step: RULES.baseIncomeRange.step,
        bigStep: RULES.baseIncomeRange.step * 2,
        default: setup.baseIncome,
        format: (value) => t("menu.setup.base_income.value", { value }),
        getValue: () => setup.baseIncome,
        setValue: (value) => {
          setup = { ...setup, baseIncome: value };
        },
      },
      { label: "menu.setup.cancel", onActivate: () => popScreen() },
      { label: "menu.setup.start", onActivate: start },
    ],
  };
  const screen = makeMenuScreen(menu, t);
  // Revenu du sous-menu d'une faction : son résumé suit ses réglages.
  const baseEnter = screen.onEnter;
  screen.onEnter = () => {
    factionEntries.forEach((entry, index) => {
      entry.labelParams = summary(index);
    });
    baseEnter();
  };
  pushScreen(screen);

  // Le sous-menu de la faction d'index `index` : sa couleur, son pilote, son
  // équipe, son tempérament (chaque valeur dit ce qu'elle fait).
  // Les couleurs des autres factions n'y sont pas proposées : deux
  // factions ne peuvent jamais partager une couleur, et changer la sienne ne
  // touche jamais une autre faction en silence. Une couleur imposée par la
  // carte se lit, sans se changer.
  function openFaction(index) {
    const faction = setup.factions[index];
    const imposed = map.factions[index].color !== undefined;
    const others = new Set(setup.factions.filter((_, i) => i !== index).map((other) => other.color));
    const color = imposed
      ? { label: "menu.setup.color_imposed", labelParams: { color: t(`faction.${faction.color}.color`) } }
      : {
          kind: "choice",
          labelKey: "menu.setup.color",
          descriptionKey: "menu.setup.color.description",
          default: faction.color,
          choices: Object.keys(content.factions)
            .filter((id) => !others.has(id))
            .map((id) => ({ value: id, labelKey: `faction.${id}.color` })),
          getValue: () => setup.factions[index].color,
          setValue: (value) => change(index, { color: value }),
        };
    pushScreen(
      makeMenuScreen(
        {
          title: "menu.setup.faction_title",
          titleParams: { number: index + 1 },
          closable: true,
          entries: [
            color,
            {
              kind: "choice",
              labelKey: "menu.setup.controller",
              descriptionKey: "menu.setup.controller.description",
              default: faction.controller,
              choices: SETUP_CONTROLLERS.map((controller) => ({ value: controller, labelKey: `menu.setup.controller.${controller}` })),
              getValue: () => setup.factions[index].controller,
              setValue: (value) => change(index, { controller: value }),
            },
            {
              kind: "choice",
              labelKey: "menu.setup.team",
              descriptionKey: "menu.setup.team.description",
              default: faction.team,
              choices: [{ value: null, labelKey: "menu.setup.team.none" }, ...Object.keys(content.teams).map((team) => ({ value: team, labelKey: `team.${team}.name` }))],
              getValue: () => setup.factions[index].team,
              setValue: (value) => change(index, { team: value }),
            },
            {
              kind: "choice",
              labelKey: "menu.setup.temper",
              default: faction.temper,
              choices: SETUP_TEMPERS.map((temper) => ({ value: temper, labelKey: `menu.setup.temper.${temper}`, descriptionKey: `menu.setup.temper.${temper}.description` })),
              getValue: () => setup.factions[index].temper,
              setValue: (value) => change(index, { temper: value }),
            },
            { label: "menu.options.back", onActivate: () => popScreen() },
          ],
        },
        t
      )
    );
  }
}
