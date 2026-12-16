// Vérifications du core — domaine « setup ». La configuration d'une partie
// (core/setup.js) : le fichier d'une carte, ses factions numérotées, les
// valeurs par défaut qu'il propose (couleurs, équipes, brouillard), la partie
// créée d'après une configuration, et ses refus. Lancées par
// core/checks/index.js/runChecks (`node tools/run-checks.js setup`).

import { defaultSetup, setupProblem, gameFromMap, drawTempers, MAX_FACTIONS, SETUP_TEMPERS } from "../setup.js";
import { TEMPERS } from "../../config/tempers.js";
import { validateGameState } from "../game.js";
import { validateContent } from "../content.js";
import { MAPS, CLASSIC_MAP_IDS } from "../../data/maps/index.js";
import { CONTENT } from "../../data/content/index.js";

const content = validateContent({
  factions: { red: {}, blue: {}, yellow: {}, green: {} },
  teams: { gold: {}, silver: {} },
  classes: { troop: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" } },
  terrains: { plain: { moveCosts: { foot: 1 }, cover: 0 } },
  zones: { town: { class: "structure", moveCosts: { foot: 1 }, cover: 0 } },
  weapons: {},
  units: { grunt: { class: "troop", locomotion: "foot", movement: 3 } },
});

// Le fichier d'une carte de 4 cases sur 2, une unité par faction sur la
// première ligne ; `factions` : ses entrées, deux sans rien par défaut.
function mapFile(factions = [{}, {}], extra = {}) {
  return {
    terrain: [Array(4).fill("plain"), Array(4).fill("plain")],
    factions,
    units: factions.map((_, i) => ({ type: "grunt", faction: i + 1, x: i, y: 0 })),
    zones: [{ type: "town", x: 0, y: 1, faction: 2 }, { type: "town", x: 1, y: 1 }],
    ...extra,
  };
}

// `fn` lève-t-elle une erreur dont le message contient `part` ?
function failsWith(fn, part) {
  try {
    fn();
    return false;
  } catch (error) {
    return error.message.includes(part);
  }
}

export default function checkSetup(run) {
  run.section("la configuration par défaut", () => {
    run.same(
      "les couleurs dans l'ordre de la palette, au clavier, seules, au tempérament aléatoire, sans brouillard, le revenu de base des règles, la graine 0",
      { factions: [{ color: "red", controller: "human", team: null, temper: "random" }, { color: "blue", controller: "human", team: null, temper: "random" }], fog: false, baseIncome: 100, seed: 0 },
      defaultSetup(mapFile(), content)
    );
    run.same("une couleur imposée gardée, les autres prennent les premières libres", ["blue", "red", "yellow"], defaultSetup(mapFile([{}, { color: "red" }, {}]), content).factions.map((faction) => faction.color));
    run.same("les équipes et le brouillard proposés par la carte", [["gold", "gold", null], true], [defaultSetup(mapFile([{ team: "gold" }, { team: "gold" }, {}], { fog: true }), content).factions.map((faction) => faction.team), defaultSetup(mapFile([{}, {}], { fog: true }), content).fog]);
  });

  run.section("la partie créée", () => {
    const setup = { factions: [{ color: "green", controller: "human", team: null }, { color: "yellow", controller: "computer", team: null }], fog: true, baseIncome: 250 };
    const state = gameFromMap(mapFile(), content, setup);
    run.same("les factions par leur couleur, dans l'ordre", ["green", "yellow"], state.factions.map((faction) => faction.id));
    run.same("les unités et les zones de chaque faction", [["green", "yellow"], ["yellow", null]], [state.units.map((unit) => unit.faction), state.zones.map((zone) => zone.faction)]);
    run.same("les pilotes choisis", ["human", "computer"], state.factions.map((faction) => faction.controller));
    run("le brouillard choisi", true, state.fog);
    run("le revenu de base choisi", 250, state.baseIncome);
    run("valide", true, validateGameState(state, content).success);
    const teamed = gameFromMap(mapFile([{}, {}, {}]), content, {
      factions: [{ color: "red", controller: "human", team: "gold" }, { color: "blue", controller: "human", team: "gold" }, { color: "yellow", controller: "human", team: null }],
      fog: false,
      baseIncome: 100,
    });
    run.same("les équipes : un nom, ou la faction seule", ["gold", "gold", "yellow"], teamed.factions.map((faction) => faction.team));
    run.same("sans configuration : celle par défaut", ["red", "blue"], gameFromMap(mapFile(), content).factions.map((faction) => faction.id));
  });

  run.section("les tempéraments", () => {
    const tempered = (tempers, seed) => ({ factions: tempers.map((temper, i) => ({ color: ["red", "blue", "yellow"][i], controller: "computer", team: null, ...(temper === undefined ? {} : { temper }) })), fog: false, baseIncome: 100, ...(seed === undefined ? {} : { seed }) });
    const three = mapFile([{}, {}, {}]);
    run.same("aléatoire d'abord, puis chaque profil", ["random", ...TEMPERS.profiles], SETUP_TEMPERS);
    run.same("un profil choisi est gardé", ["bastion", "predator", "balanced"], gameFromMap(three, content, tempered(["bastion", "predator", "balanced"])).factions.map((faction) => faction.temper));
    run.same("sans tempérament : celui de repli", [TEMPERS.fallback, TEMPERS.fallback, TEMPERS.fallback], gameFromMap(three, content, tempered([undefined, undefined, undefined])).factions.map((faction) => faction.temper));
    const drawn = (seed) => drawTempers(tempered(["random", "random", "random"], seed));
    run("aléatoire : un profil tiré pour chaque faction", true, drawn(1).every((temper) => TEMPERS.profiles.includes(temper)));
    run.same("même graine, mêmes tempéraments", drawn(7), drawn(7));
    const seeds = Array.from({ length: 40 }, (_, seed) => drawn(seed).join());
    run("d'une graine à l'autre, ils changent", true, new Set(seeds).size > 10);
    run("sur 40 graines, chaque profil sort", true, TEMPERS.profiles.every((profile) => seeds.some((line) => line.split(",").includes(profile))));
    run.same("un profil choisi ne consomme aucun tirage", drawTempers(tempered(["random", "bastion"], 3))[0], drawTempers(tempered(["random"], 3))[0]);
    run("valide", true, validateGameState(gameFromMap(three, content, tempered(["random", "random", "random"], 5)), content).success);
    run("refusée : configuration : un tempérament inconnu", true, failsWith(() => gameFromMap(mapFile(), content, tempered(["furious", "balanced"])), "tempérament"));
    run("refusée : configuration : une graine qui n'est pas un entier", true, failsWith(() => gameFromMap(mapFile(), content, tempered(["random", "random"], 0.5)), "graine"));
  });

  run.section("les refus", () => {
    const setup = (controllers, teams) => ({ factions: controllers.map((controller, i) => ({ color: ["red", "blue", "yellow"][i], controller, team: teams[i] })), fog: false, baseIncome: 100 });
    run("possible", null, setupProblem(setup(["human", "computer"], [null, null])));
    run("aucun joueur au clavier", "no_human", setupProblem(setup(["computer", "computer"], [null, null])));
    run("une seule équipe", "one_team", setupProblem(setup(["human", "human"], ["gold", "gold"])));
    run("deux équipes, dont une faction seule", null, setupProblem(setup(["human", "human", "human"], ["gold", "gold", null])));
  });

  run.section("les cartes fausses", () => {
    run("refusée : une faction de trop", true, failsWith(() => defaultSetup(mapFile(Array(MAX_FACTIONS + 1).fill({})), content), "Carte"));
    run("refusée : une seule faction", true, failsWith(() => defaultSetup(mapFile([{}]), content), "Carte"));
    run("refusée : une équipe inconnue", true, failsWith(() => defaultSetup(mapFile([{ team: "copper" }, {}]), content), "équipe"));
    run("refusée : une couleur imposée deux fois", true, failsWith(() => defaultSetup(mapFile([{ color: "red" }, { color: "red" }]), content), "déjà prise"));
    run("refusée : un champ de faction inconnu", true, failsWith(() => defaultSetup(mapFile([{ id: "red" }, {}]), content), "Carte"));
    run("refusée : une unité d'une faction inconnue", true, failsWith(() => gameFromMap({ ...mapFile(), units: [{ type: "grunt", faction: 3, x: 0, y: 0 }] }, content), "faction « 3 »"));
    run("refusée : une zone d'une faction par sa couleur", true, failsWith(() => gameFromMap({ ...mapFile(), zones: [{ type: "town", x: 0, y: 1, faction: "red" }] }, content), "faction « red »"));
    const twice = { factions: [{ color: "red", controller: "human", team: null }, { color: "red", controller: "human", team: null }], fog: false, baseIncome: 100 };
    run("refusée : configuration : une couleur en double", true, failsWith(() => gameFromMap(mapFile(), content, twice), "déjà prise"));
    const imposed = { factions: [{ color: "blue", controller: "human", team: null }, { color: "red", controller: "human", team: null }], fog: false, baseIncome: 100 };
    run("refusée : configuration : une couleur imposée changée", true, failsWith(() => gameFromMap(mapFile([{ color: "red" }, {}]), content, imposed), "impose"));
    run("refusée : configuration : un revenu de base hors de l'intervalle", true, failsWith(() => gameFromMap(mapFile(), content, { ...defaultSetup(mapFile(), content), baseIncome: 600 }), "revenu de base"));
  });

  run.section("les cartes du jeu", () => {
    // L'import de data/maps/index.js les a déjà validées.
    run.same("chaque carte classique chargée, dans l'ordre de sa liste", CLASSIC_MAP_IDS, Object.keys(MAPS));
    run("assez de couleurs pour la plus grande carte possible", true, Object.keys(CONTENT.factions).length >= MAX_FACTIONS);
    // La carte vitrine promet TOUT le contenu à chaque faction : un type
    // ajouté au jeu doit l'être aussi à elle.
    const { terrain, units, zones } = MAPS.showcase;
    const half = (row, faction) => (faction === 1 ? row : [...row].reverse()).slice(0, Math.floor(row.length / 2));
    const absent = (ids, present) => ids.filter((id) => !present.includes(id));
    for (const faction of [1, 2]) {
      const typesOf = (things) => things.filter((thing) => thing.faction === faction).map((thing) => thing.type);
      run.same(`vitrine : chaque unité, faction ${faction}`, [], absent(Object.keys(CONTENT.units), typesOf(units)));
      run.same(`vitrine : chaque zone, faction ${faction}`, [], absent(Object.keys(CONTENT.zones), typesOf(zones)));
      run.same(`vitrine : chaque terrain, moitié de la faction ${faction}`, [], absent(Object.keys(CONTENT.terrains), terrain.flatMap((row) => half(row, faction))));
    }
    run.same("vitrine : le terrain est en miroir", terrain, terrain.map((row) => [...row].reverse()));
  });
}
