// Vérifications du core — domaine « combat ». Le calcul du combat
// (core/combat.js) : la formule des dégâts et son arrondi, la couverture, les
// bonus et leurs bornes, le choix de l'arme, la prévision avec sa riposte, et
// les cibles d'une unité ; dont l'exemple chiffré de doc/rules.md/"Combat".
// Puis les niveaux : leurs bonus dans la formule, et l'expérience que
// rapporte une neutralisation (doc/rules.md/"Niveaux et expérience"). La
// transaction d'attaque, elle, est vérifiée avec les autres gestes du tour
// (domaine « turn »). Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js combat`).

import { distance, inWeaponRange, damageOf, bestWeapon, forecast, attackTargets } from "../combat.js";
import { createGame, unitById, validateGameState } from "../game.js";
import { attackUnit } from "../turn.js";
import { validateContent } from "../content.js";

// Un contenu à part, aux valeurs choisies pour les cas à vérifier.
// Raccourci : une arme au contact, utilisable après un déplacement. Son coût
// en munitions vient de l'emplacement où une unité la porte.
const melee = (damage) => ({ minRange: 1, maxRange: 1, afterMove: true, damage });
const content = validateContent({
  factions: { red: {}, green: {}, blue: {} },
  classes: { troop: {}, armor: {}, copter: {}, structure: { zone: true } },
  locomotions: { foot: { layer: "surface", family: "land" }, tread: { layer: "surface", family: "land" }, rotor: { layer: "air", family: "air" } },
  terrains: {
    field: { moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 0 },
    forest: { moveCosts: { foot: 1, tread: 2, rotor: 1 }, cover: 30 },
  },
  zones: { bunker: { class: "structure", moveCosts: { foot: 1, tread: 1, rotor: 1 }, cover: 50 } },
  weapons: {
    cannon: melee({ armor: 60, troop: 40 }),
    rifle: melee({ troop: 40, copter: 20 }),
    treads: melee({ troop: 50, armor: 30 }),
    shell: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50, armor: 50 } },
    flak: melee({ copter: 75 }),
    missile: melee({ armor: 45 }),
    pistol: melee({ troop: 30 }),
    knife: melee({ troop: 40 }),
  },
  units: {
    // Deux armes : la principale contre les blindés, à égalité avec la
    // secondaire contre l'infanterie.
    gunner: {
      class: "troop",
      locomotion: "foot",
      movement: 3,
      ammo: 2,
      weapons: { primary: "cannon", secondary: "rifle" },
    },
    tank: { class: "armor", locomotion: "tread", movement: 3, weapons: { secondary: "treads" } },
    // Tir à distance, pas après un déplacement.
    artillery: {
      class: "armor",
      locomotion: "tread",
      movement: 3,
      ammo: 3,
      weapons: { primary: "shell" },
    },
    // L'exemple de doc/rules.md/"Combat" : le tank antiaérien et
    // l'hélicoptère (dont le bonus de défense tient lieu du niveau 3).
    aa: { class: "armor", locomotion: "tread", movement: 3, ammo: 2, attackBonus: { copter: 10 }, weapons: { primary: "flak" } },
    copter: { class: "copter", locomotion: "rotor", movement: 3, ammo: 1, defenseBonus: { all: 20 }, weapons: { primary: "missile" } },
    // La même arme aux deux emplacements : la secondaire, gratuite,
    // l'emporte à égalité.
    twin: { class: "troop", locomotion: "foot", movement: 3, ammo: 1, weapons: { primary: "pistol", secondary: "pistol" } },
    // Les bornes de la formule.
    weak: { class: "troop", locomotion: "foot", movement: 3, attackBonus: { all: -150 }, weapons: { secondary: "knife" } },
    fortress: { class: "armor", locomotion: "tread", movement: 3, defenseBonus: { all: 150 } },
    frail: { class: "troop", locomotion: "foot", movement: 3, defenseBonus: { all: -50 } },
  },
});

// Une partie sur deux lignes de champs, une forêt en (2, 0). `units` :
// [type, faction, x, y, changes?], ids dans cet ordre ; `changes` retouche
// l'unité (intégrité, munitions, statut). Le rouge et le bleu sont alliés,
// le vert est leur ennemi.
function scene(units) {
  const state = createGame(
    {
      terrain: [
        ["field", "field", "forest", "field", "field", "field"],
        ["field", "field", "field", "field", "field", "field"],
      ],
      factions: [{ id: "red", team: "west" }, { id: "green" }, { id: "blue", team: "west" }],
      units: units.map(([type, faction, x, y]) => ({ type, faction, x, y })),
    },
    content
  );
  units.forEach(([, , , , changes], i) => Object.assign(state.units[i], changes ?? {}));
  return state;
}

export default function checkCombat(run) {
  run.section("distance", () => {
    run("même case", 0, distance({ x: 2, y: 1 }, { x: 2, y: 1 }));
    run("en pas orthogonaux", 3, distance({ x: 0, y: 0 }, { x: 2, y: 1 }));
  });

  run.section("portée de l'armement", () => {
    const state = scene([
      ["gunner", "red", 1, 1],
      ["artillery", "red", 3, 1, { status: "moved", ammo: 0 }],
      ["frail", "red", 5, 1],
    ]);
    const [gunner, artillery, frail] = state.units;
    run("au contact : oui", true, inWeaponRange(content, gunner, 2, 1));
    run("sa propre case : non", false, inWeaponRange(content, gunner, 1, 1));
    run("à deux cases d'une arme au contact : non", false, inWeaponRange(content, gunner, 3, 1));
    run("la géométrie seule : une arme à distance après un déplacement, sans munitions, porte encore", true, inWeaponRange(content, artillery, 0, 1));
    run("sous la portée minimale : non", false, inWeaponRange(content, artillery, 2, 1));
    run("au-delà de la portée maximale : non", false, inWeaponRange(content, artillery, 3, 5));
    run("une unité sans arme : jamais", false, inWeaponRange(content, frail, 4, 1));
  });

  run.section("formule des dégâts", () => {
    // Le tireur en (1, 1), chaque cible à côté : la formule ne regarde pas
    // la portée, seulement les deux unités et le terrain de la cible.
    const state = scene([
      ["gunner", "red", 1, 1],
      ["gunner", "green", 3, 0],
      ["gunner", "green", 2, 0],
      ["copter", "green", 0, 0],
      ["weak", "red", 4, 1],
      ["fortress", "green", 5, 0],
      ["frail", "green", 5, 1],
    ]);
    const [gunner, onField, inForest, copter, weak, fortress, frail] = state.units;
    const secondary = content.units.gunner.weapons.secondary;
    const dmg = (attacker, target, weapon = secondary) => damageOf(state, content, attacker, target, weapon);
    run("indemne, sans couverture ni bonus : les dégâts de base", 40, dmg(gunner, onField));
    run("couverture de la forêt : 30 % de moins", 28, dmg(gunner, inForest));
    const bunkered = { ...state, zones: [{ x: 3, y: 0, type: "bunker", faction: null, integrity: 100, capture: 0 }] };
    run("couverture d'une zone : elle remplace celle du terrain", 20, damageOf(bunkered, content, gunner, onField, secondary));
    run("une unité aérienne ne profite pas de la couverture : 20 × 0,80 (son bonus de défense)", 16, dmg(gunner, { ...copter, x: 2, y: 0 }));
    const half = { damage: { troop: 25 } };
    run("arrondi : 12,5 vers le haut", 13, dmg({ ...gunner, integrity: 50 }, onField, half));
    run("arrondi : 12,25 vers le bas", 12, dmg({ ...gunner, integrity: 49 }, onField, half));
    run("l'intégrité de l'attaquant compte : 40 × 0,34", 14, dmg({ ...gunner, integrity: 34 }, onField));
    run("un malus d'attaque ne descend pas sous 0", 0, dmg(weak, onField, content.units.weak.weapons.secondary));
    run("une défense au-delà de 100 % est bornée : 0 dégât", 0, dmg(gunner, fortress, content.units.gunner.weapons.primary));
    run("une défense négative est bornée à 0 : jamais plus que les dégâts de base", 40, dmg(gunner, frail));
    run("une classe absente des dégâts de l'arme : 0", 0, dmg(gunner, fortress));
  });

  run.section("choix de l'arme", () => {
    const state = scene([
      ["gunner", "red", 1, 0],
      ["tank", "green", 0, 0],
      ["gunner", "green", 1, 1],
      ["twin", "red", 4, 0],
      ["gunner", "green", 4, 1],
      ["artillery", "red", 3, 1],
    ]);
    const [gunner, tank, foe, twin, twinFoe, artillery] = state.units;
    const pick = (attacker, target, options) => {
      const best = bestWeapon(state, content, attacker, target, options);
      return best && { slot: best.slot, damage: best.damage };
    };
    run.same("la plus forte : la principale contre un blindé", { slot: "primary", damage: 60 }, pick(gunner, tank));
    run.same("égalité stricte : celle qui ne coûte pas de munitions", { slot: "secondary", damage: 40 }, pick(gunner, foe));
    run.same("la même arme aux deux emplacements : la secondaire, gratuite", { slot: "secondary", damage: 30 }, pick(twin, twinFoe));
    run.same("son coût en munitions vient de l'emplacement", [1, 0], [content.units.twin.weapons.primary.ammoCost, content.units.twin.weapons.secondary.ammoCost]);
    run("sans munitions, et sans autre arme qui vise sa classe : aucune", null, pick({ ...gunner, ammo: 0 }, tank));
    run.same("sans munitions : l'arme gratuite reste", { slot: "secondary", damage: 40 }, pick({ ...gunner, ammo: 0 }, foe));
    run("hors de portée : aucune", null, pick(gunner, twinFoe));
    // L'artillerie en (3, 1) : portée de 2 à 3.
    run.same("à distance, portée 2 : oui", { slot: "primary", damage: 50 }, pick(artillery, { ...foe, x: 1, y: 1 }));
    run.same("à distance, portée 3 : oui", { slot: "primary", damage: 50 }, pick(artillery, { ...foe, x: 0, y: 1 }));
    run("à distance, au contact (sous la portée minimale) : aucune", null, pick(artillery, twinFoe));
    run("à distance, après un déplacement : aucune", null, pick({ ...artillery, status: "moved" }, { ...foe, x: 1, y: 1 }));
    run.same("à distance, après un déplacement, en riposte : oui", { slot: "primary", damage: 50 }, pick({ ...artillery, status: "moved" }, { ...foe, x: 1, y: 1 }, { riposte: true }));
  });

  run.section("prévision et riposte", () => {
    // doc/rules.md/"Combat", l'exemple : 75 × 1 × 1,10 × 0,80 = 66,
    // l'hélicoptère tombe à 34 et riposte : 45 × 0,34 = 15,3, soit 15.
    const example = scene([
      ["aa", "red", 3, 0],
      ["copter", "green", 4, 0],
    ]);
    run.same(
      "l'exemple des règles : 66 dégâts, riposte de 15",
      { slot: "primary", damage: 66, lethal: false, riposte: { slot: "primary", damage: 15, lethal: false } },
      forecast(example, content, 1, 2)
    );
    const wounded = (integrity, ammo = 1) => scene([["aa", "red", 3, 0], ["copter", "green", 4, 0, { integrity, ammo }]]);
    run.same("fatale : pas de riposte", { slot: "primary", damage: 66, lethal: true, riposte: null }, forecast(wounded(66), content, 1, 2));
    run.same(
      "survit de justesse : riposte à 1 d'intégrité, 0 dégât",
      { slot: "primary", damage: 66, lethal: false, riposte: { slot: "primary", damage: 0, lethal: false } },
      forecast(wounded(67), content, 1, 2)
    );
    run("sans munitions, pas de riposte", null, forecast(wounded(100, 0), content, 1, 2).riposte);
    // La riposte peut être fatale : l'attaquant, presque détruit.
    const reckless = scene([["aa", "red", 3, 0, { integrity: 10 }], ["copter", "green", 4, 0]]);
    // 75 × 0,10 × 1,10 × 0,80 = 6,6 : 7 dégâts, l'hélicoptère à 93 ;
    // 45 × 0,93 = 41,85 : 42, plus que les 10 de l'attaquant.
    run.same(
      "riposte fatale",
      { slot: "primary", damage: 7, lethal: false, riposte: { slot: "primary", damage: 42, lethal: true } },
      forecast(reckless, content, 1, 2)
    );
    const various = scene([
      ["gunner", "red", 1, 0],
      ["fortress", "green", 0, 0],
      ["artillery", "green", 1, 1],
      ["tank", "blue", 2, 0],
    ]);
    run.same(
      "défense pleine : l'attaque reste permise, à 0 dégât ; une cible sans arme ne riposte pas",
      { slot: "primary", damage: 0, lethal: false, riposte: null },
      forecast(various, content, 1, 2)
    );
    run("une cible qui ne peut pas tirer au contact : pas de riposte", null, forecast(various, content, 1, 3).riposte);
    run("une unité alliée : pas d'attaque", null, forecast(various, content, 1, 4));
    run("une unité de sa faction : pas d'attaque", null, forecast(scene([["gunner", "red", 0, 0], ["gunner", "red", 1, 0], ["gunner", "green", 5, 1]]), content, 1, 2));
    run("une unité inconnue : pas d'attaque", null, forecast(various, content, 1, 99));
    run("aucune arme ne vise la cible : pas d'attaque", null, forecast(scene([["aa", "red", 0, 0], ["gunner", "green", 1, 0]]), content, 1, 2));
  });

  run.section("cibles d'une unité", () => {
    const state = scene([
      ["tank", "green", 0, 0],
      ["gunner", "red", 1, 0],
      ["gunner", "blue", 2, 0],
      ["copter", "green", 1, 1],
      ["gunner", "green", 4, 0],
    ]);
    run.same("les ennemis à portée qu'une arme vise, dans l'ordre des ids", [1, 4], attackTargets(state, content, 2).map((unit) => unit.id));
    run.same("une unité sans arme : aucune", [], attackTargets(scene([["frail", "red", 0, 0], ["gunner", "green", 1, 0]]), content, 1));
    run.same("une unité inconnue : aucune", [], attackTargets(state, content, 99));
    run("les cibles sont les unités de l'état", unitById(state, 1), attackTargets(state, content, 2)[0]);
  });

  run.section("niveaux et expérience", () => {
    // Le tireur rouge en (0, 1), une cible verte en (1, 1), en plein champ :
    // 40 de dégâts de base au fusil.
    const pair = (attacker = {}, target = {}) => scene([["gunner", "red", 0, 1, attacker], ["gunner", "green", 1, 1, target], ["frail", "red", 5, 1], ["frail", "green", 5, 0]]);
    const shot = (attacker, target = {}) => {
      const state = pair(attacker, target);
      return damageOf(state, content, state.units[0], state.units[1], content.units.gunner.weapons.secondary);
    };
    run("niveau 0 : les dégâts de base", 40, shot({}));
    run("niveau 1 : +5 % d'attaque", 42, shot({ level: 1 }));
    run("niveau 2 : +10 %", 44, shot({ level: 2, experience: 0 }));
    run("niveau 3 : +20 %", 48, shot({ level: 3 }));
    run("cible de niveau 3 : 20 % de défense", 32, shot({}, { level: 3 }));
    run("cible de niveau 2 : pas de défense", 40, shot({}, { level: 2 }));

    // Une neutralisation : la cible n'a plus que 40.
    const kill = (attacker) => attackUnit(pair(attacker, { integrity: 40 }), content, 1, 2);
    const after = (result, id = 1) => ((unit) => [unit.level, unit.experience])(unitById(result.state, id));
    const first = kill({});
    run.same("niveau 0, une neutralisation : niveau 1, expérience à 0", [1, 0], after(first));
    run.same("la montée est rendue", { unitId: 1, level: 1 }, first.promoted);
    run.same(
      "et racontée après l'attaque",
      { kind: "levelUp", unit: { faction: "red", type: "gunner", number: 1 }, at: { x: 0, y: 1 }, level: 1, grounds: { at: null } },
      first.state.journals.red.find((event) => event.kind === "levelUp")
    );
    run("l'état reste valide", "valide", validateGameState(first.state, content).detail ?? "valide");
    const one = kill({ level: 1 });
    run.same("niveau 1, une neutralisation : 1 sur 2", [1, 1], after(one));
    run("sans montée, rien de rendu", null, one.promoted);
    run.same("niveau 1, la deuxième : niveau 2", [2, 0], after(kill({ level: 1, experience: 1 })));
    run.same("niveau 2, la troisième : niveau 3", [3, 0], after(kill({ level: 2, experience: 2 })));
    const top = kill({ level: 3 });
    run.same("niveau 3 : le maximum, rien ne bouge", [3, 0], after(top));
    run("niveau 3 : aucune montée", null, top.promoted);
    run.same("sans neutralisation : rien", [0, 0], after(attackUnit(pair(), content, 1, 2)));
    // L'attaquant, à 10, tombe à la riposte : la cible gagne le point.
    const riposte = attackUnit(pair({ integrity: 10 }), content, 1, 2);
    run("l'attaquant est tombé", null, unitById(riposte.state, 1));
    run.same("la cible qui riposte et neutralise : niveau 1", [1, 0], after(riposte, 2));
    run.same("sa montée est rendue", { unitId: 2, level: 1 }, riposte.promoted);
  });
}
