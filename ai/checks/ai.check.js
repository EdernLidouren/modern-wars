// Vérifications de l'IA — domaine « ai ». Les tours des factions de
// l'ordinateur (ai/index.js) : chacune joue ses gestes (ai/turn.js), puis
// finit son tour, jusqu'à une faction au clavier. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js ai`).
// Domaine autonome, comme ceux du core : il construit son propre contenu.

import { playComputerTurns } from "../index.js";
import { gameFromMap } from "../../core/setup.js";
import { validateGameState } from "../../core/game.js";
import { endTurn } from "../../core/turn.js";
import { validateContent } from "../../core/content.js";

const content = validateContent({
  factions: { red: {}, blue: {}, yellow: {} },
  teams: {},
  classes: { troop: {} },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: { plain: { moveCosts: { foot: 1 }, cover: 0 } },
  zones: {},
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Une plaine de 4 sur 2, un soldat par faction sur la première ligne ;
// `controllers` : le pilote de chaque faction, rouge, bleu, jaune.
function game(controllers) {
  const factions = controllers.map(() => ({}));
  return gameFromMap(
    {
      terrain: [Array(4).fill("plain"), Array(4).fill("plain")],
      factions,
      units: factions.map((_, i) => ({ type: "grunt", faction: i + 1, x: i, y: 0 })),
    },
    content,
    { factions: controllers.map((controller, i) => ({ color: ["red", "blue", "yellow"][i], controller, team: null })), fog: false, baseIncome: 100 }
  );
}

export default function checkAi(run) {
  run.section("les tours de l'ordinateur", () => {
    const start = game(["human", "computer", "computer"]);
    run.same("au tour d'un joueur : rien", { played: 0, current: "red" }, (({ played, state }) => ({ played, current: state.currentFaction }))(playComputerTurns(start, content)));
    const after = playComputerTurns(endTurn(start, content).state, content);
    run.same("chaque faction de l'ordinateur joue, jusqu'au joueur", { played: 2, current: "red", turn: 2 }, { played: after.played, current: after.state.currentFaction, turn: after.state.turn });
    run("l'état reste valide", true, validateGameState(after.state, content).success);
    run("sans joueur : au plus un tour par faction, jamais sans fin", 2, playComputerTurns(game(["computer", "computer"]), content).played);
  });
}
