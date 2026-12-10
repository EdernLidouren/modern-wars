// L'IA — l'entrée unique du répertoire ai/, la seule que le reste du jeu
// importe (main.js, view/game-screen.js) : les tours des factions pilotées
// par l'ordinateur (`controller: "computer"`, core/setup.js). Le répertoire
// et ses règles : doc/ai.md.
//
// Chaque faction de l'ordinateur joue ses gestes (ai/turn.js/
// playFactionTurn), puis finit son tour par le geste du core, comme un
// joueur.

import { endTurn } from "../core/turn.js";
import { winningTeam } from "../core/game.js";
import { RULES } from "../config/rules.js";
import { playFactionTurn } from "./turn.js";
import { thinkOf, journalLines, actionLines } from "./journal.js";

// Les tours des factions de l'ordinateur, à partir de `state`, jusqu'à celui
// d'une faction au clavier ou à la fin de la partie.
// -> { state, defeated, winner, played, reports } :
//   defeated : les factions éliminées au passage, dans l'ordre ;
//   winner   : l'équipe gagnante, ou null ;
//   played   : le nombre de tours passés (0 : c'était déjà à un joueur) ;
//   reports  : pour chaque tour joué, { factionId, thought, actions } : ce
//              que l'IA a pensé et fait (ai/turn.js), pour son journal
//              (reportLines).
// Au plus un tour par faction de la partie : si aucune faction au clavier ne
// reste en jeu, la main s'arrête sur l'ordinateur au lieu de tourner sans fin.
export function playComputerTurns(state, content, rules = RULES) {
  let current = state;
  const defeated = [];
  let winner = null;
  let played = 0;
  const reports = [];
  const controllerOf = (next) => next.factions.find((faction) => faction.id === next.currentFaction).controller;
  while (winner === null && controllerOf(current) === "computer" && played < current.factions.length) {
    const turn = playFactionTurn(current, content, rules);
    reports.push({ factionId: current.currentFaction, thought: turn.thought, actions: turn.actions });
    defeated.push(...turn.defeated);
    // Gagner pendant ses gestes (un QG pris, la dernière unité ennemie
    // détruite) finit la partie : plus de fin de tour à jouer.
    if (winningTeam(turn.state) !== null) {
      current = turn.state;
      winner = winningTeam(turn.state);
      break;
    }
    const result = endTurn(turn.state, content, rules);
    if (result.status !== "ok") break;
    current = result.state;
    defeated.push(...result.defeated);
    winner = result.winner;
    played += 1;
  }
  return { state: current, defeated, winner, played, reports };
}

// Le journal de l'IA pour `factionId` dans `state` (ai/journal.js) : ce
// qu'elle y voit, craint et vise, en lignes de texte en français. `names` :
// les fonctions qui nomment unités, zones, cases et factions, fournies par
// qui l'affiche. Un instrument de développement (doc/ai.md/"Le journal").
export function aiJournal(state, content, factionId, names = {}, rules = RULES) {
  return journalLines(content, thinkOf(state, content, factionId, rules), names);
}

// Le journal d'un tour joué (un des `reports` de playComputerTurns) : ce
// que l'IA a pensé au début de son tour, puis ses gestes.
export function reportLines(content, report, names = {}) {
  return [...journalLines(content, report.thought, names), ...actionLines(report.actions, names)];
}
