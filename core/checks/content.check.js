// Vérifications du core — domaine « content ». La validation du contenu
// (core/content.js/validateContent) sur de petits contenus construits ici :
// ce qu'elle accepte, ce qu'elle refuse ; puis le VRAI contenu du jeu
// (data/content/), chargé et validé, avec le nom traduit de chaque entrée dans
// chaque langue. Lancées par core/checks/index.js/runChecks
// (`node tools/run-checks.js content`).

import { validateContent } from "../content.js";
import { throws } from "../../lib/check.js";
import { CONTENT } from "../../data/content/index.js";
import { LOCALE_TABLES, GRAMMAR, t, nameRef, setLocale, getLocale, setI18nWarningHandler } from "../../data/i18n/index.js";

// Le plus petit contenu complet : une locomotion de chaque couche, deux
// terrains, deux armes, une unité armée et une sans arme. Chaque cas de refus en dérive
// par une seule retouche.
function minimal() {
  return {
    factions: { red: {} },
    classes: { troop: {}, rover: {}, structure: { zone: true } },
    locomotions: { foot: { layer: "surface", family: "land" }, rotor: { layer: "air", family: "air" } },
    terrains: { field: { moveCosts: { foot: 1, rotor: 1 }, cover: 10 }, cliff: { moveCosts: {}, cover: 0 } },
    zones: { town: { class: "structure", moveCosts: { foot: 1 }, cover: 20 } },
    weapons: {
      mortar: { minRange: 2, maxRange: 3, afterMove: false, damage: { troop: 50, rover: 0 } },
      rifle: { minRange: 1, maxRange: 1, afterMove: true, damage: { troop: 20 } },
    },
    units: {
      scout: { class: "troop", locomotion: "foot", movement: 3 },
      gunner: {
        class: "rover",
        locomotion: "foot",
        movement: 2,
        ammo: 3,
        vision: 2,
        weapons: { primary: "mortar", secondary: "rifle" },
        attackBonus: { all: 5, troop: -10 },
        defenseBonus: { rover: 20 },
      },
    },
  };
}

export default function checkContent(run) {
  run.section("accepté", () => {
    const content = validateContent(minimal());
    const expected = minimal();
    // Les champs facultatifs absents reçoivent leur valeur par défaut.
    Object.assign(expected.units.scout, { vision: 1, capture: false, flare: null, materials: 0, deploys: [], threats: { serious: [], critical: [] }, dives: false, resupplies: [], ammo: 0, cost: null, weapons: {}, transport: null, attackBonus: {}, defenseBonus: {} });
    expected.units.gunner.transport = null;
    expected.units.gunner.capture = false;
    expected.units.gunner.dives = false;
    expected.units.gunner.flare = null;
    expected.units.gunner.materials = 0;
    expected.units.gunner.deploys = [];
    expected.units.gunner.threats = { serious: [], critical: [] };
    expected.units.gunner.resupplies = [];
    expected.units.gunner.cost = null;
    // Chaque arme d'une unité est résolue depuis la table, son coût en
    // munitions décidé par l'emplacement.
    expected.units.gunner.weapons = {
      primary: { id: "mortar", ammoCost: 1, ...expected.weapons.mortar },
      secondary: { id: "rifle", ammoCost: 0, ...expected.weapons.rifle },
    };
    expected.zones.town.vision = 1;
    expected.zones.town.repairCost = 0;
    expected.zones.town.repairs = [];
    expected.zones.town.resupplies = [];
    expected.zones.town.factionAttackBonus = {};
    expected.zones.town.factionDefenseBonus = {};
    expected.zones.town.production = 0;
    expected.zones.town.headquarters = false;
    expected.zones.town.fallback = null;
    expected.zones.town.recruits = [];
    expected.zones.town.prices = {};
    expected.zones.town.defenseBonus = {};
    // Sans table d'équipes : une palette vide.
    expected.teams = {};
    // Une classe est une classe d'unité, par défaut.
    expected.classes.troop.zone = false;
    expected.classes.rover.zone = false;
    // Un sol ne cache pas et ne permet pas le débarquement maritime, par
    // défaut (doc/content.md).
    for (const ground of [expected.terrains.field, expected.terrains.cliff, expected.zones.town]) Object.assign(ground, { conceals: false, landing: false, visionBonus: {} });
    run.same("contenu minimal : rendu tel quel, défauts posés", expected, content);
    run("registre gelé : une table", true, Object.isFrozen(content.terrains));
    run("registre gelé : une entrée en profondeur", true, Object.isFrozen(content.terrains.field.moveCosts));
    run("terrain impraticable pour tous : permis", true, Object.keys(content.terrains.cliff.moveCosts).length === 0);
    const raw = minimal();
    validateContent(raw);
    run("le contenu brut n'est pas gelé (copie)", false, Object.isFrozen(raw.terrains));
  });

  run.section("refusé", () => {
    // `edit` retouche un contenu minimal ; la validation doit lever.
    const refused = (label, edit) => {
      const raw = minimal();
      edit(raw);
      run(`refusé : ${label}`, true, throws(() => validateContent(raw)));
    };
    run("refusé : rien", true, throws(() => validateContent(null)));
    refused("table absente", (raw) => delete raw.units);
    refused("table inconnue à la racine", (raw) => (raw.spells = {}));
    refused("table en tableau", (raw) => (raw.units = []));
    refused("identifiant en majuscules", (raw) => (raw.units.Scout = raw.units.scout));
    refused("identifiant à tiret", (raw) => (raw.units["light-tank"] = raw.units.scout));
    refused("entrée qui n'est pas un objet", (raw) => (raw.units.scout = 3));
    refused("couche inconnue", (raw) => (raw.locomotions.foot.layer = "underwater"));
    refused("champ inconnu (faute de frappe)", (raw) => (raw.units.scout.movment = 3));
    refused("terrain sans moveCosts", (raw) => delete raw.terrains.field.moveCosts);
    refused("terrain qui cache ni vrai ni faux", (raw) => (raw.terrains.field.conceals = "yes"));
    refused("zone qui cache ni vrai ni faux", (raw) => (raw.zones.town.conceals = 1));
    refused("terrain de débarquement ni vrai ni faux", (raw) => (raw.terrains.field.landing = "yes"));
    refused("zone de débarquement ni vrai ni faux", (raw) => (raw.zones.town.landing = 0));
    refused("coût d'une locomotion inconnue", (raw) => (raw.terrains.field.moveCosts.wheels = 1));
    refused("coût hérité du prototype", (raw) => (raw.terrains.field.moveCosts = JSON.parse('{"toString": 1}')));
    refused("coût nul", (raw) => (raw.terrains.field.moveCosts.foot = 0));
    refused("coût non entier", (raw) => (raw.terrains.field.moveCosts.foot = 1.5));
    refused("unité sur une locomotion inconnue", (raw) => (raw.units.scout.locomotion = "wheels"));
    refused("unité sur une locomotion du prototype", (raw) => (raw.units.scout.locomotion = "toString"));
    refused("mouvement nul", (raw) => (raw.units.scout.movement = 0));
    refused("mouvement absent", (raw) => delete raw.units.scout.movement);
    refused("faction avec un champ", (raw) => (raw.factions.red.color = "#f00"));
    refused("classe nommée « all », réservée aux bonus", (raw) => (raw.classes.all = {}));
    refused("classe avec un champ", (raw) => (raw.classes.troop.armor = 1));
    refused("terrain sans couverture", (raw) => delete raw.terrains.field.cover);
    refused("zone sans couverture", (raw) => delete raw.zones.town.cover);
    refused("zone sans moveCosts", (raw) => delete raw.zones.town.moveCosts);
    refused("coût de zone d'une locomotion inconnue", (raw) => (raw.zones.town.moveCosts.wheels = 1));
    refused("zone avec un champ inconnu", (raw) => (raw.zones.town.repairCosts = 100));
    refused("production négative", (raw) => (raw.zones.town.production = -10));
    refused("production non entière", (raw) => (raw.zones.town.production = 2.5));
    const keep = (raw) => (raw.zones.keep = { class: "structure", moveCosts: { foot: 1 }, cover: 40, headquarters: true, fallback: "town" });
    const withKeep = minimal();
    keep(withKeep);
    run("quartier général : accepté avec son type de repli", "town", validateContent(withKeep).zones.keep.fallback);
    refused("quartier général sans type de repli", (raw) => {
      keep(raw);
      delete raw.zones.keep.fallback;
    });
    refused("quartier général replié sur un type inconnu", (raw) => {
      keep(raw);
      raw.zones.keep.fallback = "castle";
    });
    refused("quartier général replié sur un quartier général", (raw) => {
      keep(raw);
      raw.zones.keep.fallback = "keep";
    });
    refused("type de repli sur une zone ordinaire", (raw) => (raw.zones.town.fallback = "town"));
    refused("headquarters non booléen", (raw) => (raw.zones.town.headquarters = "yes"));
    // Recrutement : la zone recrute l'éclaireur, qui coûte 100.
    const barracks = (raw) => {
      raw.units.scout.cost = 100;
      raw.zones.town.recruits = ["scout"];
    };
    const withBarracks = minimal();
    barracks(withBarracks);
    run.same("recrutement : accepté, coût et liste", [100, ["scout"]], ((c) => [c.units.scout.cost, c.zones.town.recruits])(validateContent(withBarracks)));
    refused("coût négatif", (raw) => (raw.units.scout.cost = -1));
    refused("coût non entier", (raw) => (raw.units.scout.cost = 1.5));
    refused("recruits n'est pas une liste", (raw) => (raw.zones.town.recruits = "scout"));
    refused("recrute un type inconnu", (raw) => {
      barracks(raw);
      raw.zones.town.recruits = ["ghost"];
    });
    refused("recrute une unité sans coût", (raw) => (raw.zones.town.recruits = ["scout"]));
    refused("recrute deux fois le même type", (raw) => {
      barracks(raw);
      raw.zones.town.recruits = ["scout", "scout"];
    });
    refused("recrute une unité qui ne peut pas se tenir sur la zone", (raw) => {
      raw.units.flyer = { class: "troop", locomotion: "rotor", movement: 3, cost: 50 };
      raw.zones.town.recruits = ["flyer"];
    });
    refused("aptitude de capture non booléenne", (raw) => (raw.units.scout.capture = 1));
    refused("couverture au-delà de 100", (raw) => (raw.terrains.field.cover = 101));
    refused("couverture négative", (raw) => (raw.terrains.field.cover = -1));
    refused("locomotion sans famille", (raw) => delete raw.locomotions.foot.family);
    refused("locomotion d'une famille inconnue", (raw) => (raw.locomotions.foot.family = "space"));
    refused("unité sans classe", (raw) => delete raw.units.scout.class);
    refused("unité d'une classe inconnue", (raw) => (raw.units.scout.class = "dragon"));
    refused("munitions négatives", (raw) => (raw.units.gunner.ammo = -1));
    refused("emplacement d'arme inconnu", (raw) => (raw.units.gunner.weapons.tertiary = "rifle"));
    refused("arme inconnue", (raw) => (raw.units.gunner.weapons.secondary = "laser"));
    refused("arme écrite en place, pas citée", (raw) => (raw.units.gunner.weapons.secondary = raw.weapons.rifle));
    refused("arme principale sans réserve de munitions", (raw) => (raw.units.scout.weapons = { primary: "rifle" }));
    run("arme secondaire sans réserve : permise", 0, validateContent({ ...minimal(), units: { scout: { class: "troop", locomotion: "foot", movement: 3, weapons: { secondary: "rifle" } } } }).units.scout.weapons.secondary.ammoCost);
    refused("coût en munitions écrit dans l'arme", (raw) => (raw.weapons.rifle.ammoCost = 0));
    refused("portée minimale nulle", (raw) => (raw.weapons.rifle.minRange = 0));
    refused("portée maximale sous la minimale", (raw) => (raw.weapons.mortar.maxRange = 1));
    refused("tir après déplacement non booléen", (raw) => (raw.weapons.mortar.afterMove = 1));
    refused("dégâts contre une classe inconnue", (raw) => (raw.weapons.mortar.damage.dragon = 10));
    refused("dégâts négatifs", (raw) => (raw.weapons.mortar.damage.troop = -5));
    refused("arme sans table de dégâts", (raw) => delete raw.weapons.mortar.damage);
    refused("vision d'unité nulle", (raw) => (raw.units.scout.vision = 0));
    refused("vision d'unité non entière", (raw) => (raw.units.scout.vision = 1.5));
    run("vision de zone nulle : permise", 0, validateContent({ ...minimal(), zones: { town: { class: "structure", moveCosts: { foot: 1 }, cover: 20, vision: 0 } } }).zones.town.vision);
    refused("vision de zone négative", (raw) => (raw.zones.town.vision = -1));
    run.same(
      "zone qui répare et réapprovisionne : ses classes, son coût",
      [5, ["troop"], ["troop", "rover"]],
      ((zone) => [zone.repairCost, zone.repairs, zone.resupplies])(validateContent({ ...minimal(), zones: { town: { class: "structure", moveCosts: { foot: 1 }, cover: 20, repairCost: 5, repairs: ["troop"], resupplies: ["troop", "rover"] } } }).zones.town)
    );
    refused("coût de réparation négatif", (raw) => (raw.zones.town.repairCost = -1));
    refused("répare une classe inconnue", (raw) => (raw.zones.town.repairs = ["dragon"]));
    refused("réapprovisionne deux fois la même classe", (raw) => (raw.zones.town.resupplies = ["troop", "troop"]));
    refused("réparations : pas une liste", (raw) => (raw.zones.town.repairs = "troop"));
    run.same("unité qui réapprovisionne : acceptée", ["troop"], validateContent({ ...minimal(), units: { scout: { class: "troop", locomotion: "foot", movement: 3, resupplies: ["troop"] } } }).units.scout.resupplies);
    refused("réapprovisionnement qui n'est pas une liste", (raw) => (raw.units.scout.resupplies = true));
    refused("réapprovisionnement d'une classe inconnue", (raw) => (raw.units.scout.resupplies = ["ghost"]));
    refused("réapprovisionnement d'une classe de zone", (raw) => (raw.units.scout.resupplies = ["structure"]));
    refused("réapprovisionnement d'une classe en double", (raw) => (raw.units.scout.resupplies = ["troop", "troop"]));
    const carrier = (transport) => validateContent({ ...minimal(), units: { scout: { class: "troop", locomotion: "foot", movement: 3, transport } } }).units.scout.transport;
    run.same("transport : accepté, naval, décollage et réparation faux par défaut", { capacity: 2, locomotions: ["foot", "rotor"], naval: false, launch: false, repairs: false }, carrier({ capacity: 2, locomotions: ["foot", "rotor"] }));
    run("transport naval : accepté", true, carrier({ capacity: 1, locomotions: ["foot"], naval: true }).naval);
    run("transport qui fait décoller : accepté", true, carrier({ capacity: 1, locomotions: ["foot"], launch: true }).launch);
    refused("transport sans place", (raw) => (raw.units.scout.transport = { capacity: 0, locomotions: ["foot"] }));
    refused("transport sans locomotion acceptée", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: [] }));
    refused("transport d'une locomotion inconnue", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["wheels"] }));
    refused("transport : une locomotion en double", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["foot", "foot"] }));
    refused("transport naval ni vrai ni faux", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["foot"], naval: "yes" }));
    run.same("fusées : acceptées", { range: 6, radius: 2 }, validateContent((() => { const raw = minimal(); raw.units.gunner.flare = { range: 6, radius: 2 }; return raw; })()).units.gunner.flare);
    refused("fusées : une portée nulle", (raw) => (raw.units.gunner.flare = { range: 0, radius: 2 }));
    refused("fusées : un rayon négatif", (raw) => (raw.units.gunner.flare = { range: 6, radius: -1 }));
    refused("fusées : un champ inconnu", (raw) => (raw.units.gunner.flare = { range: 6, radius: 2, color: "red" }));
    refused("fusées sans munition pour les tirer", (raw) => (raw.units.scout.flare = { range: 6, radius: 2 }));
    run.same("déploiement : accepté", [2, ["scout"]], (() => { const raw = minimal(); raw.units.gunner.materials = 2; raw.units.gunner.deploys = ["scout"]; raw.units.scout.cost = 10; const unit = validateContent(raw).units.gunner; return [unit.materials, unit.deploys]; })());
    run.same("vision donnée par le sol : acceptée", { troop: 2 }, (() => { const raw = minimal(); raw.terrains.field.visionBonus = { troop: 2 }; return validateContent(raw).terrains.field.visionBonus; })());
    refused("vision donnée à une classe de zone", (raw) => (raw.terrains.field.visionBonus = { structure: 2 }));
    refused("vision donnée à une classe inconnue", (raw) => (raw.terrains.field.visionBonus = { ghost: 2 }));
    refused("un bonus de vision nul", (raw) => (raw.terrains.field.visionBonus = { troop: 0 }));
    run.same("menaces : acceptées", { serious: ["scout"], critical: ["gunner"] }, (() => { const raw = minimal(); raw.units.gunner.threats = { serious: ["scout"], critical: ["gunner"] }; return validateContent(raw).units.gunner.threats; })());
    refused("une menace d'un type inconnu", (raw) => (raw.units.gunner.threats = { critical: ["ghost"] }));
    refused("une menace à la fois sérieuse et critique", (raw) => (raw.units.gunner.threats = { serious: ["scout"], critical: ["scout"] }));
    refused("une menace en double", (raw) => (raw.units.gunner.threats = { serious: ["scout", "scout"] }));
    refused("un niveau de menace inconnu", (raw) => (raw.units.gunner.threats = { deadly: ["scout"] }));
    refused("des matériaux négatifs", (raw) => (raw.units.gunner.materials = -1));
    refused("déploiement sans matériau pour le payer", (raw) => { raw.units.scout.cost = 10; raw.units.gunner.deploys = ["scout"]; });
    refused("déploiement d'un type inconnu", (raw) => { raw.units.gunner.materials = 1; raw.units.gunner.deploys = ["ghost"]; });
    refused("déploiement d'un type sans coût", (raw) => { raw.units.gunner.materials = 1; raw.units.gunner.deploys = ["scout"]; });
    refused("déploiement d'un type en double", (raw) => { raw.units.scout.cost = 10; raw.units.gunner.materials = 1; raw.units.gunner.deploys = ["scout", "scout"]; });
    refused("plongée ni vraie ni fausse", (raw) => (raw.units.scout.dives = "yes"));
    run("transport qui répare son chargement : accepté", true, carrier({ capacity: 1, locomotions: ["foot"], repairs: true }).repairs);
    refused("réparation du chargement ni vraie ni fausse", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["foot"], repairs: "yes" }));
    refused("décollage ni vrai ni faux", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["foot"], launch: 1 }));
    refused("transport avec un champ inconnu", (raw) => (raw.units.scout.transport = { capacity: 1, locomotions: ["foot"], speed: 2 }));
    refused("transport qui n'est pas un objet", (raw) => (raw.units.scout.transport = 2));
    refused("bonus contre une classe inconnue", (raw) => (raw.units.gunner.attackBonus.dragon = 10));
    // Les classes de zone (doc/content.md) : une zone en a une, une unité
    // jamais ; une arme peut les viser, un bonus d'attaque aussi.
    refused("classe : zone ni vrai ni faux", (raw) => (raw.classes.structure.zone = "yes"));
    refused("classe avec un champ inconnu", (raw) => (raw.classes.troop.armor = 1));
    refused("zone sans classe", (raw) => delete raw.zones.town.class);
    refused("zone d'une classe d'unité", (raw) => (raw.zones.town.class = "troop"));
    refused("unité d'une classe de zone", (raw) => (raw.units.scout.class = "structure"));
    refused("zone qui répare une classe de zone", (raw) => (raw.zones.town.repairs = ["structure"]));
    refused("défense d'une unité contre une classe de zone", (raw) => (raw.units.gunner.defenseBonus.structure = 10));
    refused("défense d'une zone contre une classe de zone", (raw) => (raw.zones.town.defenseBonus = { structure: 10 }));
    refused("défense de zone non entière", (raw) => (raw.zones.town.defenseBonus = { all: 0.5 }));
    const siege = minimal();
    siege.weapons.mortar.damage.structure = 40;
    siege.units.gunner.attackBonus.structure = 15;
    siege.zones.town.defenseBonus = { all: 20, troop: -5 };
    run.same(
      "arme et bonus d'attaque contre une classe de zone, défense d'une zone : acceptés",
      [40, 15, { all: 20, troop: -5 }, "structure"],
      ((c) => [c.weapons.mortar.damage.structure, c.units.gunner.attackBonus.structure, c.zones.town.defenseBonus, c.zones.town.class])(validateContent(siege))
    );
    // Le prix d'une zone : pour un type qu'elle recrute, au lieu du coût de
    // l'unité, qui peut alors manquer.
    const priced = minimal();
    priced.units.scout.cost = 100;
    priced.zones.town.recruits = ["scout"];
    priced.zones.town.prices = { scout: 70 };
    run.same("prix de zone : accepté", { scout: 70 }, validateContent(priced).zones.town.prices);
    const unpriced = minimal();
    unpriced.zones.town.recruits = ["scout"];
    unpriced.zones.town.prices = { scout: 0 };
    run("prix de zone pour une unité sans coût propre : accepté", 0, validateContent(unpriced).zones.town.prices.scout);
    refused("prix pour un type que la zone ne recrute pas", (raw) => (raw.zones.town.prices = { scout: 10 }));
    refused("prix négatif", (raw) => {
      raw.zones.town.recruits = ["scout"];
      raw.zones.town.prices = { scout: -1 };
    });
    refused("prix qui n'est pas un objet", (raw) => (raw.zones.town.prices = [10]));
    refused("bonus non entier", (raw) => (raw.units.gunner.defenseBonus.rover = 0.5));
  });

  run.section("contenu du jeu", () => {
    // L'import de data/content/index.js a déjà validé : un contenu faux
    // aurait fait échouer ce domaine entier au chargement.
    run("chargé : au moins une unité", true, Object.keys(CONTENT.units).length > 0);
    // Chaque entrée a son nom dans chaque langue : `<préfixe>.<id>.name`
    // (doc/content.md/"Noms traduits").
    const PREFIXES = { factions: "faction", teams: "team", classes: "class", locomotions: "locomotion", terrains: "terrain", zones: "zone", weapons: "weapon", units: "unit" };
    const missing = [];
    for (const [table, prefix] of Object.entries(PREFIXES)) {
      for (const id of Object.keys(CONTENT[table])) {
        for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
          if (texts[`${prefix}.${id}.name`] === undefined) missing.push(`${locale} : ${prefix}.${id}.name`);
        }
      }
    }
    // Un terrain, une zone, une unité ont aussi leur description, la
    // première ligne de leur fiche (view/sheets.js).
    for (const [table, prefix] of [["terrains", "terrain"], ["zones", "zone"], ["units", "unit"]]) {
      for (const id of Object.keys(CONTENT[table])) {
        for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
          if (texts[`${prefix}.${id}.description`] === undefined) missing.push(`${locale} : ${prefix}.${id}.description`);
        }
      }
    }
    // Une faction nomme aussi ce qui lui appartient (« infanterie verte ») :
    // son gabarit `.member` en plus de son nom ; et sa couleur seule, pour la
    // configuration d'une partie (« couleur : rouge »).
    for (const id of Object.keys(CONTENT.factions)) {
      for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
        for (const key of ["member", "color"]) if (texts[`faction.${id}.${key}`] === undefined) missing.push(`${locale} : faction.${id}.${key}`);
      }
    }
    run.same("noms traduits : aucun manquant", [], missing);
  });

  run.section("noms des unités et des zones d'une faction", () => {
    // Le genre manquant ne se remarque pas au rendu (repli sur « other », le
    // masculin) : chaque nom d'unité et de zone le déclare, dans chaque
    // langue dont la grammaire connaît le genre (data/i18n/grammar.json).
    const genderless = [];
    for (const [locale, texts] of Object.entries(LOCALE_TABLES)) {
      if (!GRAMMAR[locale]?.attributes?.gender) continue;
      for (const [table, prefix] of [["units", "unit"], ["zones", "zone"]]) {
        for (const id of Object.keys(CONTENT[table])) {
          if (texts[`${prefix}.${id}.name`]?.gender === undefined) genderless.push(`${locale} : ${prefix}.${id}.name`);
        }
      }
    }
    run.same("noms d'unité et de zone : genre déclaré", [], genderless);
    // Chaque couleur avec chaque unité, dans chaque langue, sans un seul
    // avertissement de rendu : en français, la couleur s'accorde au genre du
    // nom, qui doit donc être déclaré.
    const previousLocale = getLocale();
    const warnings = [];
    setI18nWarningHandler((message) => warnings.push(message));
    try {
      for (const locale of Object.keys(LOCALE_TABLES)) {
        setLocale(locale);
        for (const faction of Object.keys(CONTENT.factions)) {
          for (const unit of Object.keys(CONTENT.units)) t(`faction.${faction}.member`, { noun: nameRef(`unit.${unit}.name`) });
          for (const zone of Object.keys(CONTENT.zones)) t(`faction.${faction}.member`, { noun: nameRef(`zone.${zone}.name`) });
        }
        for (const zone of Object.keys(CONTENT.zones)) t("zone.neutral", { noun: nameRef(`zone.${zone}.name`) });
      }
      run.same("toutes les combinaisons : aucun avertissement", [], warnings);
      setLocale("fr");
      run("fr : accord au féminin", "infanterie verte", t("faction.green.member", { noun: nameRef("unit.infantry.name") }));
      run("fr : accord au masculin", "tank léger vert", t("faction.green.member", { noun: nameRef("unit.light_tank.name") }));
      run("fr : nom de faction", "faction verte", t("faction.green.name"));
      run("fr : zone d'une faction, au féminin", "ville verte", t("faction.green.member", { noun: nameRef("zone.city.name") }));
      run("fr : zone neutre", "quartier général neutre", t("zone.neutral", { noun: nameRef("zone.headquarters.name") }));
      setLocale("en");
      run("en : couleur devant le nom", "green light tank", t("faction.green.member", { noun: nameRef("unit.light_tank.name") }));
      run("en : neutral zone", "neutral port", t("zone.neutral", { noun: nameRef("zone.port.name") }));
    } finally {
      // Retour au gestionnaire par défaut de lib/i18n.js (la console).
      setI18nWarningHandler((message) => console.warn(`i18n: ${message}`));
      setLocale(previousLocale);
    }
  });
}
