// LE CONTENU DU JEU — validation des données brutes (data/content/*.json) et
// construction du REGISTRE que le core reçoit en paramètre. Headless : aucun
// accès au DOM, à l'audio ni au réseau ; le chargement des fichiers vit dans
// data/content/index.js, qui appelle validateContent.
//
// Pourquoi un registre INJECTÉ plutôt qu'importé par le core : le core se
// vérifie alors sur de petits contenus de test construits à la main, et le
// jeu peut un jour charger un autre contenu (extension, mod) sans toucher aux
// règles (CLAUDE.md/"Architecture").
//
// Format (détaillé dans doc/content.md) — sept tables, chacune un objet
// { id: entrée } :
//   factions    : {} — la PALETTE des factions possibles, une couleur par
//                 entrée (rouge, bleu...), dans l'ordre des couleurs par
//                 défaut d'une partie (la faction 1 prend la première).
//                 Aucun champ pour l'instant : l'entrée n'existe que pour son
//                 identifiant et ses textes.
//   teams       : {} — facultative : la palette des noms d'équipe (or,
//                 argent...), que la configuration d'une partie propose.
//                 Même forme que les factions.
//   classes     : { zone?: vrai pour une classe de zone (faux par défaut :
//                   une classe d'unité) } — les classes (doc/rules.md/
//                   "Vocabulaire"), qui décident des dégâts reçus de chaque
//                   arme. Une unité est d'une classe d'unité, une zone d'une
//                   classe de zone : une arme a une seule table de dégâts,
//                   que sa cible soit une unité ou une zone.
//   locomotions : { layer: "surface" | "air", family: "land" | "air" | "sea" }
//                 `layer` : la couche, qui règle traversée et embuscade ;
//                 `family` : la famille, ce que le joueur entend d'une unité
//                 (terrestre, aérienne, navale : les sous-catégories du
//                 scanner, doc/interface.md/"Le scanner"). Deux données
//                 distinctes : un navire et un tank sont tous deux en
//                 surface.
//   terrains    : { moveCosts: { <locomotion>: coût entier >= 1 },
//                   cover: pourcentage entier de 0 à 100,
//                   conceals?: vrai si une unité de surface peut s'y
//                   dissimuler (faux par défaut),
//                   landing?: vrai si un transport naval peut y embarquer et
//                   débarquer des unités (faux par défaut),
//                   visionBonus?: { <classe d'unité>: entier >= 1 }, les
//                   cases de vision en plus d'une unité de cette classe
//                   posée là ({} par défaut) : l'infanterie en montagne
//                   (doc/rules.md/"Visibilité") }
//                 une locomotion ABSENTE de moveCosts ne peut ni traverser
//                 ni occuper ce terrain (doc/rules.md/"Empilement et
//                 traversée") ; `cover` réduit les dégâts subis par une
//                 unité de surface (doc/rules.md/"Combat") ; `conceals`
//                 permet la furtivité (doc/rules.md/"Visibilité") ;
//                 `landing`, le débarquement maritime (doc/rules.md/
//                 "Transport d'unités").
//   zones       : { class, moveCosts, cover, conceals?, landing?, visionBonus?, production?, headquarters?, fallback?,
//                   recruits?, prices?, vision?, repairCost?, repairs?, resupplies?,
//                   defenseBonus?, factionAttackBonus?, factionDefenseBonus? }
//                 — les types de zone (ville,
//                 base...), qui REMPLACENT le terrain de leur case pour les
//                 coûts de mouvement, la couverture et la furtivité (doc/rules.md/"Plateau,
//                 actions et déplacements") ; mêmes champs, mêmes règles que
//                 les terrains. `production` : les fonds de guerre qu'elle
//                 rapporte à sa faction à chaque début de tour, entier >= 0
//                 (0 par défaut). `headquarters` : vrai pour un quartier
//                 général, dont la capture élimine sa faction (faux par
//                 défaut) ; il nomme alors dans `fallback` le type de zone
//                 qu'il devient, capturé ou à la défaite de sa faction
//                 (doc/rules.md/"Victoire et défaite"), un type qui n'est pas
//                 lui-même un quartier général. `fallback` vaut null pour
//                 toute autre zone. `recruits` : les types d'unité que la
//                 zone recrute (doc/rules.md/"Recrutement"), sans doublon,
//                 chacun avec un coût et une locomotion qui peut occuper la
//                 zone ([] par défaut : une zone qui ne recrute pas).
//                 `prices` : { <type recruté>: coût entier >= 0 }, le prix
//                 que la zone fait payer au lieu du coût de l'unité ({} par
//                 défaut) ; une unité sans coût propre ne se recrute que là
//                 où une zone lui donne un prix. `class` : sa classe, une
//                 classe de zone (doc/rules.md/"Les zones"), qui décide des
//                 dégâts qu'elle reçoit d'une attaque. `defenseBonus` : ses
//                 bonus de défense, un <bonus> contre la classe de l'unité
//                 qui l'attaque ({} par défaut) ; une zone ciblée n'a pas de
//                 couverture. `factionAttackBonus`, `factionDefenseBonus` :
//                 les bonus qu'elle donne à TOUTES les unités de la faction
//                 qui la contrôle, des <bonus> ({} par défaut) : la tour de
//                 communication (doc/rules.md/"Les zones").
//                 `vision` : son champ de vision en cases, entier >= 0 (1
//                 par défaut). `repairCost` : ce que coûte chaque tranche de
//                 sa propre réparation, entier >= 0 (0 par défaut).
//                 `repairs`, `resupplies` : les classes d'unité qu'elle
//                 répare, qu'elle réapprovisionne, en début de tour
//                 (doc/rules.md/"Réparation et réapprovisionnement"), sans
//                 doublon ([] par défaut).
//   weapons     : { minRange, maxRange : entiers, 1 <= minRange <= maxRange ;
//                   afterMove : vrai si l'arme tire après un déplacement ;
//                   damage : { <classe>: dégâts de base entiers >= 0 } — une
//                   classe absente ou à 0 ne peut pas être visée }
//                 — les armes, nommées (`weapon.<id>.name`) et partagées : une
//                 unité les cite par leur identifiant.
//   units       : { class (une classe d'unité), locomotion, movement: entier >= 1,
//                   vision?: champ de vision en cases, entier >= 1 (1 par
//                   défaut),
//                   capture?: vrai si l'unité capture les zones (faux par
//                   défaut),
//                   flare?: { range: entier >= 1, radius: entier >= 0 } —
//                   l'unité tire des fusées éclairantes (doc/rules.md/
//                   "Fusées éclairantes") : sur une case à `range` pas ou
//                   moins, qui éclaire les cases à `radius` pas ou moins de
//                   celle-ci, pour FLARE_AMMO_COST munition. null par
//                   défaut : une unité qui n'en tire pas,
//                   materials?: réserve de matériaux, entier >= 0 (0 par
//                   défaut) : une jauge pleine à la création, qui ne se
//                   regagne jamais (doc/rules.md/"Matériaux et
//                   déploiement"),
//                   deploys?: les types d'unité qu'elle DÉPLOIE, sans
//                   doublon ([] par défaut) : chacun a un coût, et chaque
//                   déploiement coûte DEPLOY_MATERIAL_COST matériau, que la
//                   réserve doit pouvoir payer,
//                   threats?: { serious?, critical? }, les types d'unité qui
//                   la menacent, écrits à la main ([] par défaut chacun) :
//                   une menace SÉRIEUSE (un risque avéré) ou CRITIQUE ; un
//                   jugement de joueur, plus juste qu'un calcul tiré des
//                   dégâts, dont l'IA se sert pour peser les forces et que
//                   les fiches disent (doc/content.md),
//                   dives?: vrai si l'unité PLONGE (faux par défaut) : elle
//                   se rend furtive d'elle-même, brouillard ou non, partout,
//                   tant qu'aucune unité ou zone ennemie n'est à côté
//                   (core/stealth.js/canConceal),
//                   resupplies?: les classes d'unité qu'elle réapprovisionne,
//                   en début de tour, adjacentes de sa faction et alliées
//                   ou à son bord, sans doublon ([] par défaut : aucune),
//                   ammo?: réserve de munitions, entier >= 0 (0 par défaut),
//                   cost?: coût de recrutement en fonds de guerre, entier
//                   >= 0 (null par défaut : une unité qu'aucune zone ne
//                   recrute),
//                   weapons?: { primary?: <id d'arme>, secondary?: <id d'arme> },
//                   transport?: { capacity: entier >= 1, locomotions: [<id
//                   de locomotion>], naval?: vrai ou faux, launch?: vrai ou
//                   faux, repairs?: vrai ou faux } — l'unité en
//                   transporte d'autres (doc/rules.md/"Transport
//                   d'unités") : au plus `capacity`, dont la locomotion est
//                   dans `locomotions` (au moins une, sans doublon) ; un
//                   transport `naval` (faux par défaut) n'embarque et ne
//                   débarque que sur un sol `landing` ; un transport
//                   `launch` (faux par défaut) fait DÉCOLLER ses unités au
//                   lieu de les débarquer : elles partent de sa case et
//                   jouent leur tour (core/turn.js/launchUnit) ; un
//                   transport `repairs` (faux par défaut) répare ses unités à
//                   bord en début de tour, comme une zone (core/upkeep.js).
//                   null par
//                   défaut : une unité qui ne transporte rien.
//                   attackBonus?: <bonus>, defenseBonus?: <bonus> }
//                 Dans le registre, chaque emplacement porte l'arme RÉSOLUE,
//                 recopiée de la table `weapons` avec son `id` et son
//                 `ammoCost`, que l'EMPLACEMENT décide (SLOT_AMMO_COSTS) :
//                 l'arme elle-même ne le dit jamais. Une unité qui a une arme
//                 principale a donc au moins une munition.
//     <bonus> : { all?: n, <classe>?: n } — des pourcentages entiers, négatifs
//               pour un malus : `all` vaut contre toute classe, une classe
//               contre elle seule (la cible pour l'attaque, l'attaquant pour
//               la défense). Un bonus d'attaque peut viser toute classe, de
//               zone comprise (un engin de siège) ; un bonus de défense, une
//               classe d'unité seulement : seule une unité attaque.
// Les champs facultatifs reçoivent leur valeur par défaut ici, à la
// validation : le registre a toujours tous ses champs, et le core n'a jamais
// à se demander si l'un d'eux existe.
// Les noms affichés ne sont PAS ici : ils vivent dans les textes traduits
// (`<table>.<id>.name`, voir doc/content.md), le contenu ne porte que des
// identifiants.
//
// Seuls les champs dont une règle du jeu a déjà besoin existent : chaque
// étape ajoute les siens (classe et armes avec le combat, coût avec le
// recrutement...), avec leur validation.

import { rejectUnknownFields } from "../lib/validate.js";

// Les couches (doc/rules.md/"Vocabulaire") : un invariant STRUCTUREL des
// règles, pas une donnée — les règles de traversée et d'embuscade en
// dépendent. Une troisième couche (sous-marin en plongée) changerait ces
// règles, donc ce fichier.
const LAYERS = ["surface", "air"];

// Les familles de locomotion, dans l'ordre où le joueur les entend : une
// donnée de présentation des unités, sans effet sur les règles.
export const FAMILIES = ["land", "air", "sea"];

// Un identifiant de contenu : minuscules ASCII, chiffres et soulignés, une
// lettre en tête. Il sert de morceau de clé de texte (`unit.<id>.name`) et
// de valeur dans les sauvegardes : une seule écriture possible.
const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

// Les tables attendues, dans l'ordre où elles se valident (une table ne
// cite que des tables validées AVANT elle).
const TABLES = ["factions", "classes", "locomotions", "terrains", "zones", "weapons", "units"];

// Les tables facultatives : absentes, vides. Les équipes ne servent qu'à la
// configuration d'une partie ; les contenus de test du core s'en passent.
const OPTIONAL_TABLES = ["teams"];

// Les emplacements d'arme d'une unité, dans l'ordre de préférence quand deux
// armes font jeu égal (doc/rules.md/"Combat", choix de l'arme).
export const WEAPON_SLOTS = ["primary", "secondary"];

// Les munitions prélevées à chaque tir, selon l'EMPLACEMENT de l'arme
// (doc/rules.md/"Les unités") : la principale coûte 1, la secondaire rien.
// Une règle du système, pas une donnée d'arme : le joueur sait qu'une arme
// principale consomme, quelle qu'elle soit.
const SLOT_AMMO_COSTS = { primary: 1, secondary: 0 };

// Ce que coûte une fusée éclairante, en munitions : un invariant, comme le
// coût d'un emplacement d'arme.
export const FLARE_AMMO_COST = 1;

// Ce que coûte un déploiement, en matériaux : un invariant.
export const DEPLOY_MATERIAL_COST = 1;

// La clé d'un bonus qui vaut contre toute classe : jamais un identifiant de
// classe, pour qu'aucune clé ne soit ambiguë.
export const ALL_CLASSES = "all";

// Valide le contenu brut et rend le registre : une copie PROFONDÉMENT GELÉE,
// pour qu'aucune règle ne puisse le modifier par mégarde (il est partagé par
// tous les états de toutes les parties). Lève une Error claire à la première
// faute, préfixée « Contenu : » : le jeu ne démarre pas sur un contenu faux
// (CLAUDE.md/"Conventions de code", échouer au chargement).
export function validateContent(raw) {
  const fail = (message) => {
    throw new Error(`Contenu : ${message}`);
  };
  if (!isPlainObject(raw)) fail("l'objet de contenu est absent ou n'est pas un objet.");
  rejectUnknownFields(raw, [...TABLES, ...OPTIONAL_TABLES], "racine", fail);
  raw = { teams: {}, ...raw };
  for (const table of [...TABLES, ...OPTIONAL_TABLES]) {
    if (!isPlainObject(raw[table])) fail(`table « ${table} » absente ou n'est pas un objet.`);
    for (const id of Object.keys(raw[table])) {
      if (!ID_PATTERN.test(id)) fail(`${table} : identifiant « ${id} » invalide (minuscules, chiffres, soulignés, une lettre en tête).`);
      if (!isPlainObject(raw[table][id])) fail(`${table}.${id} : l'entrée n'est pas un objet.`);
    }
  }

  const factions = {};
  for (const [id, entry] of Object.entries(raw.factions)) {
    rejectUnknownFields(entry, [], `factions.${id}`, fail);
    factions[id] = {};
  }

  const teams = {};
  for (const [id, entry] of Object.entries(raw.teams)) {
    rejectUnknownFields(entry, [], `teams.${id}`, fail);
    teams[id] = {};
  }

  const classes = {};
  for (const [id, entry] of Object.entries(raw.classes)) {
    if (id === ALL_CLASSES) fail(`classes : « ${ALL_CLASSES} » est réservé aux bonus contre toute classe.`);
    rejectUnknownFields(entry, ["zone"], `classes.${id}`, fail);
    const zone = entry.zone ?? false;
    if (typeof zone !== "boolean") fail(`classes.${id} : zone doit être vrai ou faux.`);
    classes[id] = { zone };
  }
  // Les classes d'unité seules : ce que peut être une unité, ce qu'une zone
  // répare ou réapprovisionne, ce contre quoi une défense vaut.
  const unitClasses = Object.fromEntries(Object.entries(classes).filter(([, entry]) => !entry.zone));

  const locomotions = {};
  for (const [id, entry] of Object.entries(raw.locomotions)) {
    const where = `locomotions.${id}`;
    rejectUnknownFields(entry, ["layer", "family"], where, fail);
    if (!LAYERS.includes(entry.layer)) fail(`${where} : couche « ${entry.layer} » inconnue (${LAYERS.join(", ")}).`);
    if (!FAMILIES.includes(entry.family)) fail(`${where} : famille « ${entry.family} » inconnue (${FAMILIES.join(", ")}).`);
    locomotions[id] = { layer: entry.layer, family: entry.family };
  }

  const terrains = {};
  for (const [id, entry] of Object.entries(raw.terrains)) terrains[id] = validateGround(entry, `terrains.${id}`, locomotions, classes, fail);
  const zones = {};
  for (const [id, entry] of Object.entries(raw.zones)) {
    const where = `zones.${id}`;
    const { class: classId, production = 0, headquarters = false, fallback = null, recruits = [], prices = {}, vision = 1, repairCost = 0, repairs = [], resupplies = [], defenseBonus = {}, factionAttackBonus = {}, factionDefenseBonus = {}, ...ground } = entry;
    if (!Object.hasOwn(classes, classId) || !classes[classId].zone) fail(`${where} : classe « ${classId} » inconnue, ou qui n'est pas une classe de zone.`);
    if (!isPlainObject(prices)) fail(`${where} : prices doit être un objet { type: prix }.`);
    if (!Number.isInteger(production) || production < 0) fail(`${where} : production doit être un entier >= 0.`);
    if (typeof headquarters !== "boolean") fail(`${where} : headquarters doit être vrai ou faux.`);
    if (headquarters && fallback === null) fail(`${where} : un quartier général nomme dans fallback le type de zone qu'il devient.`);
    if (!headquarters && fallback !== null) fail(`${where} : seul un quartier général a un fallback.`);
    if (!Array.isArray(recruits)) fail(`${where} : recruits doit être une liste de types d'unité.`);
    if (!Number.isInteger(vision) || vision < 0) fail(`${where} : vision doit être un entier >= 0.`);
    if (!Number.isInteger(repairCost) || repairCost < 0) fail(`${where} : repairCost doit être un entier >= 0.`);
    const classList = (list, field) => {
      if (!Array.isArray(list)) fail(`${where} : ${field} doit être une liste de classes d'unité.`);
      for (const listed of list) if (!Object.hasOwn(unitClasses, listed)) fail(`${where}.${field} : classe d'unité « ${listed} » inconnue.`);
      if (new Set(list).size !== list.length) fail(`${where}.${field} : une classe en double.`);
      return [...list];
    };
    // Les types recrutés se vérifient une fois les unités lues (plus bas).
    zones[id] = {
      class: classId,
      ...validateGround(ground, where, locomotions, classes, fail),
      production,
      headquarters,
      fallback,
      recruits: [...recruits],
      prices: { ...prices },
      vision,
      repairCost,
      repairs: classList(repairs, "repairs"),
      resupplies: classList(resupplies, "resupplies"),
      defenseBonus: validateBonus(defenseBonus, `${where}.defenseBonus`, unitClasses, fail),
      factionAttackBonus: validateBonus(factionAttackBonus, `${where}.factionAttackBonus`, classes, fail),
      factionDefenseBonus: validateBonus(factionDefenseBonus, `${where}.factionDefenseBonus`, unitClasses, fail),
    };
  }
  // Le type de repli d'un quartier général, une fois toutes les zones lues.
  for (const [id, zone] of Object.entries(zones)) {
    if (zone.fallback === null) continue;
    if (typeof zone.fallback !== "string" || !Object.hasOwn(zones, zone.fallback)) fail(`zones.${id} : fallback « ${zone.fallback} » n'est pas un type de zone.`);
    if (zones[zone.fallback].headquarters) fail(`zones.${id} : fallback « ${zone.fallback} » est lui-même un quartier général.`);
  }

  const weapons = {};
  for (const [id, entry] of Object.entries(raw.weapons)) weapons[id] = validateWeapon(entry, `weapons.${id}`, classes, fail);

  const units = {};
  for (const [id, entry] of Object.entries(raw.units)) {
    const where = `units.${id}`;
    rejectUnknownFields(entry, ["class", "locomotion", "movement", "vision", "capture", "flare", "materials", "deploys", "threats", "dives", "resupplies", "ammo", "cost", "weapons", "transport", "attackBonus", "defenseBonus"], where, fail);
    if (!Object.hasOwn(unitClasses, entry.class)) fail(`${where} : classe d'unité « ${entry.class} » inconnue.`);
    if (!Object.hasOwn(locomotions, entry.locomotion)) fail(`${where} : locomotion « ${entry.locomotion} » inconnue.`);
    if (!Number.isInteger(entry.movement) || entry.movement < 1) fail(`${where} : movement doit être un entier >= 1.`);
    const vision = entry.vision ?? 1;
    if (!Number.isInteger(vision) || vision < 1) fail(`${where} : vision doit être un entier >= 1.`);
    const capture = entry.capture ?? false;
    if (typeof capture !== "boolean") fail(`${where} : capture doit être vrai ou faux.`);
    const materials = entry.materials ?? 0;
    if (!Number.isInteger(materials) || materials < 0) fail(`${where} : materials doit être un entier >= 0.`);
    const deploys = entry.deploys ?? [];
    if (!Array.isArray(deploys)) fail(`${where} : deploys doit être une liste de types d'unité.`);
    if (new Set(deploys).size !== deploys.length) fail(`${where}.deploys : un type en double.`);
    if (deploys.length > 0 && materials < DEPLOY_MATERIAL_COST) fail(`${where}.deploys : un déploiement coûte ${DEPLOY_MATERIAL_COST} matériau, au-delà de la réserve de l'unité (${materials}) : elle ne déploierait jamais.`);
    const dives = entry.dives ?? false;
    if (typeof dives !== "boolean") fail(`${where} : dives doit être vrai ou faux.`);
    const resupplies = entry.resupplies ?? [];
    if (!Array.isArray(resupplies)) fail(`${where} : resupplies doit être une liste de classes d'unité.`);
    for (const listed of resupplies) if (!Object.hasOwn(unitClasses, listed)) fail(`${where}.resupplies : classe d'unité « ${listed} » inconnue.`);
    if (new Set(resupplies).size !== resupplies.length) fail(`${where}.resupplies : une classe en double.`);
    const ammo = entry.ammo ?? 0;
    if (!Number.isInteger(ammo) || ammo < 0) fail(`${where} : ammo doit être un entier >= 0.`);
    const flare = entry.flare === undefined ? null : validateFlare(entry.flare, `${where}.flare`, fail);
    if (flare && ammo < FLARE_AMMO_COST) fail(`${where}.flare : une fusée coûte ${FLARE_AMMO_COST} munition, au-delà de la réserve de l'unité (${ammo}) : elle n'en tirerait jamais.`);
    const cost = entry.cost ?? null;
    if (cost !== null && (!Number.isInteger(cost) || cost < 0)) fail(`${where} : cost doit être un entier >= 0.`);
    const rawWeapons = entry.weapons ?? {};
    if (!isPlainObject(rawWeapons)) fail(`${where} : weapons n'est pas un objet.`);
    rejectUnknownFields(rawWeapons, WEAPON_SLOTS, `${where}.weapons`, fail);
    const armament = {};
    for (const slot of WEAPON_SLOTS) {
      const weaponId = rawWeapons[slot];
      if (weaponId === undefined) continue;
      if (typeof weaponId !== "string" || !Object.hasOwn(weapons, weaponId)) fail(`${where}.weapons.${slot} : « ${weaponId} » n'est pas une arme.`);
      const ammoCost = SLOT_AMMO_COSTS[slot];
      if (ammoCost > ammo) fail(`${where}.weapons.${slot} : un tir coûte ${ammoCost} munition(s), au-delà de la réserve de l'unité (${ammo}) : l'arme ne tirerait jamais.`);
      armament[slot] = { id: weaponId, ammoCost, ...weapons[weaponId] };
    }
    units[id] = {
      class: entry.class,
      locomotion: entry.locomotion,
      movement: entry.movement,
      vision,
      capture,
      flare,
      materials,
      deploys: [...deploys],
      threats: validateThreats(entry.threats ?? {}, `${where}.threats`, fail),
      dives,
      resupplies: [...resupplies],
      ammo,
      cost,
      weapons: armament,
      transport: entry.transport === undefined ? null : validateTransport(entry.transport, `${where}.transport`, locomotions, fail),
      attackBonus: validateBonus(entry.attackBonus ?? {}, `${where}.attackBonus`, classes, fail),
      defenseBonus: validateBonus(entry.defenseBonus ?? {}, `${where}.defenseBonus`, unitClasses, fail),
    };
  }

  // Ce que chaque zone recrute : des unités connues, une fois chacune, qui ont
  // un prix (le leur, ou celui de la zone) et peuvent se tenir sur la zone,
  // où elles apparaissent. Un prix de zone ne vaut que pour un type qu'elle
  // recrute.
  for (const [id, zone] of Object.entries(zones)) {
    const where = `zones.${id}.recruits`;
    for (const [type, price] of Object.entries(zone.prices)) {
      if (!zone.recruits.includes(type)) fail(`zones.${id}.prices : « ${type} » n'est pas un type que la zone recrute.`);
      if (!Number.isInteger(price) || price < 0) fail(`zones.${id}.prices.${type} : le prix doit être un entier >= 0.`);
    }
    for (const type of zone.recruits) {
      if (typeof type !== "string" || !Object.hasOwn(units, type)) fail(`${where} : « ${type} » n'est pas un type d'unité.`);
      if (units[type].cost === null && !Object.hasOwn(zone.prices, type)) fail(`${where} : « ${type} » n'a pas de coût de recrutement, ni de prix dans la zone.`);
      if (!Object.hasOwn(zone.moveCosts, units[type].locomotion)) fail(`${where} : « ${type} » ne peut pas se tenir sur la zone.`);
    }
    if (new Set(zone.recruits).size !== zone.recruits.length) fail(`${where} : un type en double.`);
  }

  // Ce que chaque unité déploie : des unités connues, qui ont un coût (pas
  // de prix de zone ici : le leur). Ses menaces : des unités connues.
  for (const [id, unit] of Object.entries(units)) {
    for (const level of THREAT_LEVELS) {
      for (const type of unit.threats[level]) if (!Object.hasOwn(units, type)) fail(`units.${id}.threats.${level} : « ${type} » n'est pas un type d'unité.`);
    }
    for (const type of unit.deploys) {
      if (typeof type !== "string" || !Object.hasOwn(units, type)) fail(`units.${id}.deploys : « ${type} » n'est pas un type d'unité.`);
      if (units[type].cost === null) fail(`units.${id}.deploys : « ${type} » n'a pas de coût.`);
    }
  }

  return deepFreeze({ factions, teams, classes, locomotions, terrains, zones, weapons, units });
}

// Le SOL d'une case, terrain ou zone (voir l'en-tête) : ses coûts de
// mouvement, sa couverture, s'il cache et s'il permet le débarquement
// maritime, validés et recopiés.
function validateGround(entry, where, locomotions, classes, fail) {
  rejectUnknownFields(entry, ["moveCosts", "cover", "conceals", "landing", "visionBonus"], where, fail);
  if (!Number.isInteger(entry.cover) || entry.cover < 0 || entry.cover > 100) fail(`${where} : cover doit être un pourcentage entier de 0 à 100.`);
  const { conceals = false, landing = false } = entry;
  if (typeof conceals !== "boolean") fail(`${where} : conceals doit être vrai ou faux.`);
  if (typeof landing !== "boolean") fail(`${where} : landing doit être vrai ou faux.`);
  if (!isPlainObject(entry.moveCosts)) fail(`${where} : moveCosts absent ou n'est pas un objet.`);
  const moveCosts = {};
  for (const [locomotion, cost] of Object.entries(entry.moveCosts)) {
    if (!Object.hasOwn(locomotions, locomotion)) fail(`${where}.moveCosts : locomotion « ${locomotion} » inconnue.`);
    if (!Number.isInteger(cost) || cost < 1) fail(`${where}.moveCosts.${locomotion} : le coût doit être un entier >= 1 (absent = impraticable).`);
    moveCosts[locomotion] = cost;
  }
  const rawBonus = entry.visionBonus ?? {};
  if (!isPlainObject(rawBonus)) fail(`${where} : visionBonus doit être un objet { <classe d'unité>: bonus }.`);
  const visionBonus = {};
  for (const [classId, bonus] of Object.entries(rawBonus)) {
    if (!Object.hasOwn(classes, classId) || classes[classId].zone) fail(`${where}.visionBonus : « ${classId} » n'est pas une classe d'unité.`);
    if (!Number.isInteger(bonus) || bonus < 1) fail(`${where}.visionBonus.${classId} : le bonus doit être un entier >= 1.`);
    visionBonus[classId] = bonus;
  }
  return { moveCosts, cover: entry.cover, conceals, landing, visionBonus };
}

// Les niveaux de menace d'une unité (`threats`), du moindre au pire.
export const THREAT_LEVELS = ["serious", "critical"];

// Les menaces d'une unité, relues : { serious, critical }, des listes de
// types sans doublon, un type à un seul niveau. Que ce soient des types
// connus se vérifie une fois toutes les unités lues.
function validateThreats(raw, where, fail) {
  if (!isPlainObject(raw)) fail(`${where} n'est pas un objet { serious, critical }.`);
  rejectUnknownFields(raw, THREAT_LEVELS, where, fail);
  const threats = {};
  for (const level of THREAT_LEVELS) {
    const list = raw[level] ?? [];
    if (!Array.isArray(list)) fail(`${where}.${level} doit être une liste de types d'unité.`);
    if (new Set(list).size !== list.length) fail(`${where}.${level} : un type en double.`);
    threats[level] = [...list];
  }
  const both = threats.serious.filter((type) => threats.critical.includes(type));
  if (both.length > 0) fail(`${where} : « ${both.join(", ")} » à la fois sérieuse et critique.`);
  return threats;
}

// Les fusées éclairantes d'une unité, relues : { range, radius }.
function validateFlare(raw, where, fail) {
  if (!isPlainObject(raw)) fail(`${where} n'est pas un objet.`);
  rejectUnknownFields(raw, ["range", "radius"], where, fail);
  if (!Number.isInteger(raw.range) || raw.range < 1) fail(`${where} : range doit être un entier >= 1.`);
  if (!Number.isInteger(raw.radius) || raw.radius < 0) fail(`${where} : radius doit être un entier >= 0.`);
  return { range: raw.range, radius: raw.radius };
}

// L'aptitude de transport d'une unité (voir l'en-tête), validée et
// recopiée.
function validateTransport(raw, where, locomotions, fail) {
  if (!isPlainObject(raw)) fail(`${where} : ce n'est pas un objet.`);
  rejectUnknownFields(raw, ["capacity", "locomotions", "naval", "launch", "repairs"], where, fail);
  if (!Number.isInteger(raw.capacity) || raw.capacity < 1) fail(`${where} : capacity doit être un entier >= 1.`);
  if (!Array.isArray(raw.locomotions) || raw.locomotions.length === 0) fail(`${where} : locomotions doit être une liste non vide de locomotions.`);
  for (const id of raw.locomotions) if (typeof id !== "string" || !Object.hasOwn(locomotions, id)) fail(`${where}.locomotions : « ${id} » n'est pas une locomotion.`);
  if (new Set(raw.locomotions).size !== raw.locomotions.length) fail(`${where}.locomotions : une locomotion en double.`);
  const naval = raw.naval ?? false;
  if (typeof naval !== "boolean") fail(`${where} : naval doit être vrai ou faux.`);
  const launch = raw.launch ?? false;
  if (typeof launch !== "boolean") fail(`${where} : launch doit être vrai ou faux.`);
  const repairs = raw.repairs ?? false;
  if (typeof repairs !== "boolean") fail(`${where} : repairs doit être vrai ou faux.`);
  return { capacity: raw.capacity, locomotions: [...raw.locomotions], naval, launch, repairs };
}

// Une arme de la table `weapons` (voir l'en-tête), validée et recopiée.
function validateWeapon(raw, where, classes, fail) {
  rejectUnknownFields(raw, ["minRange", "maxRange", "afterMove", "damage"], where, fail);
  if (!Number.isInteger(raw.minRange) || raw.minRange < 1) fail(`${where} : minRange doit être un entier >= 1.`);
  if (!Number.isInteger(raw.maxRange) || raw.maxRange < raw.minRange) fail(`${where} : maxRange doit être un entier >= minRange.`);
  if (typeof raw.afterMove !== "boolean") fail(`${where} : afterMove doit être vrai ou faux.`);
  if (!isPlainObject(raw.damage)) fail(`${where} : damage absent ou n'est pas un objet.`);
  const damage = {};
  for (const [classId, value] of Object.entries(raw.damage)) {
    if (!Object.hasOwn(classes, classId)) fail(`${where}.damage : classe « ${classId} » inconnue.`);
    if (!Number.isInteger(value) || value < 0) fail(`${where}.damage.${classId} : les dégâts doivent être un entier >= 0.`);
    damage[classId] = value;
  }
  return { minRange: raw.minRange, maxRange: raw.maxRange, afterMove: raw.afterMove, damage };
}

// Un bonus (voir l'en-tête), validé et recopié.
function validateBonus(raw, where, classes, fail) {
  if (!isPlainObject(raw)) fail(`${where} : ce n'est pas un objet.`);
  const bonus = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key !== ALL_CLASSES && !Object.hasOwn(classes, key)) fail(`${where} : « ${key} » n'est ni « ${ALL_CLASSES} » ni une classe connue.`);
    if (!Number.isInteger(value)) fail(`${where}.${key} : le bonus doit être un pourcentage entier.`);
    bonus[key] = value;
  }
  return bonus;
}

// --- Lectures du registre -------------------------------------------------

// La couche (« surface » ou « air ») d'un type d'unité, déduite de sa
// locomotion (doc/rules.md/"Vocabulaire").
export function layerOf(content, unitType) {
  return content.locomotions[content.units[unitType].locomotion].layer;
}

// Le coût, en points de mouvement, pour qu'un type d'unité ENTRE sur un sol
// (une entrée de `terrains` ou de `zones`, voir core/game.js/groundAt) ;
// null si le sol lui est impraticable.
export function moveCost(content, unitType, ground) {
  const cost = ground.moveCosts[content.units[unitType].locomotion];
  return cost ?? null;
}

// Le prix du type d'unité `unitType` recruté sur une zone du type
// `zoneType` : celui de la zone s'il y en a un, sinon le coût de l'unité
// (doc/rules.md/"Les zones", recrutement).
export function recruitPrice(content, zoneType, unitType) {
  return content.zones[zoneType].prices[unitType] ?? content.units[unitType].cost;
}

// Objet littéral (ni tableau, ni null) : la forme de chaque table et de
// chaque entrée.
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function deepFreeze(value) {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === "object") deepFreeze(child);
  }
  return Object.freeze(value);
}
