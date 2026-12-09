// Vérifications du core — domaine « siege ». L'attaque d'une zone
// (doc/rules.md/"Les zones", "Combat") : les dégâts, par la même formule que
// contre une unité, sans couverture mais avec les fortifications ; ce qui
// peut être visé (zone ennemie, vue, que ne protège aucune unité ennemie
// visible) ; la transaction (core/turn.js/attackZone) : zone neutre à 0,
// sauf un quartier général, jauge de capture gardée, aucune expérience,
// défaite par épuisement ; et ce qu'en garde le journal de chaque faction.
// Lancées par core/checks/index.js/runChecks (`node tools/run-checks.js
// siege`).

import { zoneForecast, attackableZones, attackTargets } from "../combat.js";
import { attackZone, captureZone, availableActions } from "../turn.js";
import { createGame, validateGameState, unitById, zoneAt, captureThreshold } from "../game.js";
import { validateContent } from "../content.js";

// Un contenu à part. Raccourci : une arme au contact, utilisable après un
// déplacement.
const melee = (damage) => ({ minRange: 1, maxRange: 1, afterMove: true, damage });
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, light: { zone: true }, fort: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" } },
  terrains: { field: { moveCosts: { foot: 1, tread: 1 }, cover: 0 } },
  zones: {
    // Une couverture qui ne doit jamais compter : une zone ciblée n'en a pas.
    town: { class: "light", moveCosts: { foot: 1, tread: 1 }, cover: 40, production: 10 },
    depot: { class: "fort", moveCosts: { foot: 1, tread: 1 }, cover: 0, recruits: ["grunt"], defenseBonus: { all: 20 } },
    keep: {
      class: "fort",
      moveCosts: { foot: 1, tread: 1 },
      cover: 0,
      headquarters: true,
      fallback: "town",
      defenseBonus: { all: 50, armor: -10 },
    },
  },
  weapons: {
    // Le fusil ne fait rien aux structures : l'infanterie capture, mais ne
    // rase pas.
    rifle: melee({ troop: 40 }),
    cannon: melee({ armor: 60, troop: 40, light: 30, fort: 20 }),
    shell: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50, armor: 50, light: 60, fort: 40 } },
  },
  units: {
    grunt: { class: "troop", locomotion: "foot", movement: 3, capture: true, cost: 100, weapons: { secondary: "rifle" } },
    // Un bonus d'attaque contre une classe de zone : un engin de siège.
    tank: { class: "armor", locomotion: "tread", movement: 3, ammo: 2, attackBonus: { light: 50 }, weapons: { primary: "cannon" } },
    artillery: { class: "armor", locomotion: "tread", movement: 3, ammo: 2, weapons: { primary: "shell" } },
  },
});

// Une partie sur deux lignes de sept champs. Le rouge et le bleu sont
// alliés, le vert est leur ennemi ; le rouge joue. Les zones :
//   (0, 0) une ville neutre ;     (1, 1) un dépôt bleu (sans unité, le
//                                 bleu tient par lui) ;
//   (3, 0) une ville verte ;      (5, 0) un dépôt vert (il recrute) ;
//   (6, 1) le quartier général vert.
// `units` : [type, faction, x, y, changes?], ids dans cet ordre ; `changes`
// retouche l'unité. `zones` : { "x,y": changes } retouche les zones.
// `fog` : le brouillard.
function scene(units, { zones = {}, fog = false } = {}) {
  const state = createGame(
    {
      terrain: [Array(7).fill("field"), Array(7).fill("field")],
      fog,
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
      zones: [
        { type: "town", x: 0, y: 0 },
        { type: "town", x: 3, y: 0, faction: "green" },
        { type: "depot", x: 5, y: 0, faction: "green" },
        { type: "depot", x: 1, y: 1, faction: "blue" },
        { type: "keep", x: 6, y: 1, faction: "green" },
      ],
    },
    content
  );
  units.forEach(([, , , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  for (const zone of state.zones) Object.assign(zone, zones[`${zone.x},${zone.y}`] ?? {});
  return state;
}

const validity = (state) => validateGameState(state, content).detail ?? "valide";

export default function checkSiege(run) {
  run.section("dégâts contre une zone", () => {
    // Le tank en (2, 0), contre la ville verte ; l'artillerie en (3, 1),
    // à 3 cases du dépôt et du quartier général.
    const state = scene([
      ["tank", "red", 2, 0],
      ["artillery", "red", 3, 1],
    ]);
    run("l'état de départ est valide", "valide", validity(state));
    run.same(
      "classe de zone et bonus d'attaque contre elle, sans la couverture de la ville : 30 × 1,5",
      { slot: "primary", damage: 45, before: 100, after: 55, neutralized: false },
      zoneForecast(state, content, 1, 3, 0)
    );
    run.same(
      "fortifications : 40 × (1 − 20 %)",
      { slot: "primary", damage: 32, before: 100, after: 68, neutralized: false },
      zoneForecast(state, content, 2, 5, 0)
    );
    const wounded = scene([["tank", "red", 2, 0]], { zones: { "3,0": { integrity: 30 } } });
    run.same(
      "une zone laissée à 0 devient neutre",
      { slot: "primary", damage: 45, before: 30, after: 0, neutralized: true },
      zoneForecast(wounded, content, 1, 3, 0)
    );
    // 50 % contre toute classe, −10 % contre un blindé : 40 × 0,6 = 24.
    const keep = scene([["artillery", "red", 3, 1]], { zones: { "6,1": { integrity: 10 } } });
    run.same(
      "le quartier général à 0 n'est jamais neutralisé ; ses fortifications contre la classe de l'attaquant",
      { slot: "primary", damage: 24, before: 10, after: 0, neutralized: false },
      zoneForecast(keep, content, 1, 6, 1)
    );
  });

  run.section("ce qui peut être visé", () => {
    const at = (state, unitId, x, y) => zoneForecast(state, content, unitId, x, y) !== null;
    // Un tank en (1, 0), à côté de la ville neutre et de la ville bleue.
    const near = scene([["tank", "red", 1, 0]]);
    run("une zone neutre : non", false, at(near, 1, 0, 0));
    run("une zone alliée : non", false, at(near, 1, 1, 1));
    run("une case sans zone : non", false, at(near, 1, 2, 0));
    run("hors de portée : non", false, at(near, 1, 3, 0));
    run("une arme légère, sans dégâts contre les structures : non", false, at(scene([["grunt", "red", 2, 0]]), 1, 3, 0));
    const guarded = scene([
      ["tank", "red", 2, 0],
      ["grunt", "green", 3, 0],
    ]);
    run("une unité ennemie visible sur la zone la protège : non", false, at(guarded, 1, 3, 0));
    run.same("c'est l'unité qu'on vise", [2], attackTargets(guarded, content, 1).map((unit) => unit.id));
    const hidden = scene([
      ["tank", "red", 2, 0],
      ["grunt", "green", 3, 0, { hidden: true }],
    ]);
    run("une unité furtive cachée sur la zone ne la protège pas : oui", true, at(hidden, 1, 3, 0));
    const ally = scene([
      ["tank", "red", 2, 0],
      ["grunt", "blue", 3, 0],
    ]);
    run("une unité alliée sur la zone (qui la capture) : oui", true, at(ally, 1, 3, 0));
    run("après un déplacement, une arme qui ne tire pas en mouvement : non", false, at(scene([["artillery", "red", 3, 1, { status: "moved" }]]), 1, 5, 0));
    run("sans munitions : non", false, at(scene([["tank", "red", 2, 0, { ammo: 0 }]]), 1, 3, 0));
    // Sous le brouillard, l'artillerie (vision 1) en (3, 1) ne voit pas le
    // dépôt, à 3 cases : ce qu'on se rappelle d'une zone ne suffit pas.
    run("sous le brouillard, une zone qu'on ne voit pas : non", false, at(scene([["artillery", "red", 3, 1]], { fog: true }), 1, 5, 0));
    run("sous le brouillard, une zone qu'on voit : oui", true, at(scene([["tank", "red", 2, 0]], { fog: true }), 1, 3, 0));
    run.same(
      "les zones attaquables, dans l'ordre de lecture",
      [
        { x: 5, y: 0 },
        { x: 6, y: 1 },
      ],
      attackableZones(scene([["artillery", "red", 3, 1]]), content, 1).map(({ x, y }) => ({ x, y }))
    );
    run.same("une unité inconnue : aucune", [], attackableZones(near, content, 99));
    run.same("une zone à portée : l'action attaquer est offerte", ["move", "attack", "pass"], availableActions(scene([["tank", "red", 2, 0]]), content, 1));
    run.same("une arme légère : pas d'attaque", ["move", "pass"], availableActions(scene([["grunt", "red", 2, 0]]), content, 1));
  });

  run.section("attaquer une zone", () => {
    const start = scene([["tank", "red", 2, 0]]);
    const result = attackZone(start, content, 1, 3, 0);
    run("accepté", "ok", result.status);
    run.same("la prévision, appliquée", { slot: "primary", damage: 45, before: 100, after: 55, neutralized: false }, result.attack);
    run.same("la zone d'avant", { type: "town", faction: "green" }, { type: result.zone.type, faction: result.zone.faction });
    run.same("la zone touchée garde sa faction", { faction: "green", integrity: 55 }, ((zone) => ({ faction: zone.faction, integrity: zone.integrity }))(zoneAt(result.state, 3, 0)));
    const tank = unitById(result.state, 1);
    run.same("le tireur : tour fini, une munition de moins, aucune expérience", { status: "done", passed: false, ammo: 1, experience: 0 }, { status: tank.status, passed: tank.passed, ammo: tank.ammo, experience: tank.experience });
    run("l'état après est valide", "valide", validity(result.state));
    run.same("personne ne perd", { defeated: [], winner: null }, { defeated: result.defeated, winner: result.winner });

    // Une ville verte à 30 que capture un fantassin rouge : rendue neutre,
    // elle garde sa jauge, et le fantassin conclut sur une zone neutre.
    const capturing = scene(
      [
        ["tank", "red", 2, 0],
        ["grunt", "red", 3, 0, { status: "done", captured: true }],
      ],
      { zones: { "3,0": { integrity: 30, capture: 100 } } }
    );
    run("la capture en cours est valide", "valide", validity(capturing));
    const razed = attackZone(capturing, content, 1, 3, 0);
    run.same("rendue neutre, à 0, la jauge gardée", { faction: null, integrity: 0, capture: 100 }, ((zone) => ({ faction: zone.faction, integrity: zone.integrity, capture: zone.capture }))(zoneAt(razed.state, 3, 0)));
    run("rendue neutre : l'état est valide", "valide", validity(razed.state));
    run("le seuil suit l'intégrité : 100", 100, captureThreshold(zoneAt(razed.state, 3, 0)));
    const ready = { ...razed.state, units: razed.state.units.map((unit) => (unit.id === 2 ? { ...unit, status: "ready" } : unit)) };
    run("l'infanterie conclut : prise", true, captureZone(ready, content, 2).complete);

    // Le quartier général à 10 : il reste vert, à 0.
    const keep = attackZone(scene([["artillery", "red", 3, 1]], { zones: { "6,1": { integrity: 10 } } }), content, 1, 6, 1);
    run.same("le quartier général reste à sa faction, à 0", { faction: "green", integrity: 0 }, ((zone) => ({ faction: zone.faction, integrity: zone.integrity }))(zoneAt(keep.state, 6, 1)));
    run.same("le quartier général à 0 n'élimine personne", [], keep.defeated);

    // Le vert sans unité, son dépôt (sa seule zone de recrutement) à 10 :
    // rendu neutre, le vert est épuisé.
    const last = attackZone(scene([["artillery", "red", 3, 1]], { zones: { "5,0": { integrity: 10 } } }), content, 1, 5, 0);
    run.same("une faction sans unité qui perd sa dernière zone de recrutement est vaincue", { defeated: ["green"], winner: "west" }, { defeated: last.defeated, winner: last.winner });
    run("vaincue : l'état est valide", "valide", validity(last.state));

    run("une zone neutre : refusé", "cannot_attack", attackZone(scene([["tank", "red", 1, 0]]), content, 1, 0, 0).status);
    run("une unité qui a fini son tour : refusé", "already_done", attackZone(scene([["tank", "red", 2, 0, { status: "done" }]]), content, 1, 3, 0).status);
    run("une unité d'une autre faction : refusé", "not_your_turn", attackZone(scene([["tank", "green", 2, 0]]), content, 1, 1, 1).status);
    run("un refus rend le même état", true, attackZone(start, content, 1, 0, 0).state === start);

    // Furtif au contact : débusqué par son tir.
    const lurker = attackZone(scene([["tank", "red", 2, 0, { hidden: true }]]), content, 1, 3, 0);
    run("un tireur furtif au contact est débusqué", false, unitById(lurker.state, 1).hidden);
    run.same("le journal le raconte, puis le tir", ["reveal", "zoneAttack"], lurker.state.journals.red.slice(-2).map((event) => event.kind));
  });

  run.section("ce que voit chaque faction", () => {
    // Sous le brouillard : l'artillerie rouge en (4, 1) tire sur le quartier
    // général vert, à 2 cases, que le tank en (5, 1) lui montre ; chaque
    // zone verte voit à 1 case, aucune ne voit le tireur.
    const state = scene(
      [
        ["artillery", "red", 4, 1],
        ["tank", "red", 5, 1],
      ],
      { fog: true }
    );
    const result = attackZone(state, content, 1, 6, 1);
    run("accepté", "ok", result.status);
    const full = {
      kind: "zoneAttack",
      unit: { faction: "red", type: "artillery", number: 1 },
      from: { x: 4, y: 1 },
      zone: { type: "keep", faction: "green" },
      at: { x: 6, y: 1 },
      before: 100,
      after: 76,
      neutralized: false,
      grounds: { from: null },
    };
    run.same("le tireur : tout", full, result.state.journals.red.at(-1));
    run.same("son allié : tout", full, result.state.journals.blue.at(-1));
    run.same(
      "le propriétaire : sa zone touchée, le tireur qu'il ne voit pas réduit à son type",
      { ...full, unit: { type: "artillery" }, from: null, grounds: {} },
      result.state.journals.green.at(-1)
    );
    run("les journaux sont valides", "valide", validity(result.state));
    // Un tir de zone incohérent est refusé à la relecture.
    const odd = structuredClone(result.state);
    odd.journals.red.push({ ...full, zone: { type: "town", faction: null } });
    run("une zone neutre attaquée : refusée", true, validity(odd).includes("zone neutre"));
    const half = structuredClone(result.state);
    half.journals.red.push({ ...full, at: null });
    run("une zone vue à moitié : refusée", true, validity(half).includes("vues ensemble"));
  });
}
