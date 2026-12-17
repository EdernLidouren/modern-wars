// Point d'entrée de TOUTES les vérifications, sans DOM : au terminal avec Node
// (`node tools/run-checks.js`, voir son en-tête), ou depuis la console du
// navigateur. Exposé par main.js sur `window`, chargé seulement à l'appel (le
// jeu ne charge jamais les vérifications au démarrage ; le résultat arrive par
// une promesse) :
//   runChecks()                    -> tous les domaines
//   runChecks("menu")              -> un seul domaine
//   runChecks(["menu", "input"])   -> plusieurs domaines
//   runChecks(undefined, { verbose: true }) -> affiche aussi les réussites
// Chaque domaine (<domaine>.check.js) est AUTONOME : il construit ses propres
// données, ne lit aucune variable d'un autre domaine, et peut être lancé seul.
// Le moteur générique (compteurs, sections, récapitulatif, audit de
// sérialisabilité) vit dans lib/check.js. Un domaine se découpe en sections
// (`run.section`) : une exception n'arrête que la sienne.
//
// Trois sortes de domaines, par le même point d'entrée (une seule commande, un
// seul récapitulatif) : ceux du core du jeu, à côté de ce fichier
// (./<domaine>.check.js — le contenu du jeu, "content", l'état de partie et les cartes, "game", les
// déplacements et la vue de faction, "movement", la vision et le brouillard, "visibility", la furtivité, "stealth", les fusées éclairantes, "flares", les matériaux et le déploiement, "deploy", le déplacement case par case, "interruption", le transport, "transport", les bonus, "bonuses", le calcul du combat,
// "combat", l'attaque des zones, "siege", le relevé de la carte, "survey", les menaces, "threats", les régions d'accès, "regions", les itinéraires, "routes", les groupes d'unités, "groups", les passages, "passages", la vue d'ensemble et les secteurs, "overview", la configuration d'une partie, "setup", les gestes du tour, "turn", la capture et la défaite, "capture", le recrutement, "recruit", l'historique, "history", le début de tour, "upkeep") ;
// le contenu des textes ("i18n-content") ; les boucles des unités autour du curseur ("presences") ; l'IA, "ai" (ai/checks/) ; les
// mécanismes portables de lib/ (lib/checks/).
//
// Ajouter un domaine : un fichier <domaine>.check.js qui exporte par défaut
// `function check<Domaine>(run)`, et sa ligne dans SUITES (l'ordre de SUITES
// est l'ordre d'exécution et d'affichage). Un domaine marqué `nodeOnly` ne
// tourne qu'au terminal : dans la console du jeu, il est sauté, et une ligne
// le dit (utile pour un banc d'essai qui écrirait dans les vraies régions
// d'annonce, que le lecteur d'écran lirait).

import { runCheckSuites } from "../../lib/check.js";
import checkI18nContent from "./i18n-content.check.js";
import checkPresences from "./presences.check.js";
import checkContent from "./content.check.js";
import checkGame from "./game.check.js";
import checkMovement from "./movement.check.js";
import checkVisibility from "./visibility.check.js";
import checkStealth from "./stealth.check.js";
import checkFlares from "./flares.check.js";
import checkDeploy from "./deploy.check.js";
import checkInterruption from "./interruption.check.js";
import checkTransport from "./transport.check.js";
import checkBonuses from "./bonuses.check.js";
import checkCombat from "./combat.check.js";
import checkSiege from "./siege.check.js";
import checkSurvey from "./survey.check.js";
import checkThreats from "./threats.check.js";
import checkRegions from "./regions.check.js";
import checkRoutes from "./routes.check.js";
import checkGroups from "./groups.check.js";
import checkPassages from "./passages.check.js";
import checkOverview from "./overview.check.js";
import checkSetup from "./setup.check.js";
import checkCapture from "./capture.check.js";
import checkRecruit from "./recruit.check.js";
import checkHistory from "./history.check.js";
import checkUpkeep from "./upkeep.check.js";
import checkTurn from "./turn.check.js";
// Domaine de l'IA (ai/checks/).
import checkAi from "../../ai/checks/ai.check.js";
// Domaines de lib/ (mécanismes portables).
import checkI18n from "../../lib/checks/i18n.check.js";
import checkInput from "../../lib/checks/input.check.js";
import checkMenu from "../../lib/checks/menu.check.js";
import checkDetailCard from "../../lib/checks/detail-card.check.js";
import checkHelp from "../../lib/checks/help.check.js";
import checkAudioRetention from "../../lib/checks/audio-retention.check.js";
import checkRealTime from "../../lib/checks/real-time.check.js";
import checkCheck from "../../lib/checks/check.check.js";
import checkPreferences from "../../lib/checks/preferences.check.js";
import checkSaveStore from "../../lib/checks/save-store.check.js";

const SUITES = [
  { name: "content", check: checkContent },
  { name: "game", check: checkGame },
  { name: "movement", check: checkMovement },
  { name: "visibility", check: checkVisibility },
  { name: "stealth", check: checkStealth },
  { name: "flares", check: checkFlares },
  { name: "deploy", check: checkDeploy },
  { name: "interruption", check: checkInterruption },
  { name: "transport", check: checkTransport },
  { name: "bonuses", check: checkBonuses },
  { name: "combat", check: checkCombat },
  { name: "siege", check: checkSiege },
  { name: "survey", check: checkSurvey },
  { name: "threats", check: checkThreats },
  { name: "regions", check: checkRegions },
  { name: "routes", check: checkRoutes },
  { name: "groups", check: checkGroups },
  { name: "passages", check: checkPassages },
  { name: "overview", check: checkOverview },
  { name: "setup", check: checkSetup },
  { name: "turn", check: checkTurn },
  { name: "ai", check: checkAi },
  { name: "capture", check: checkCapture },
  { name: "recruit", check: checkRecruit },
  { name: "history", check: checkHistory },
  { name: "upkeep", check: checkUpkeep },
  { name: "i18n-content", check: checkI18nContent },
  { name: "presences", check: checkPresences },
  { name: "i18n", check: checkI18n },
  { name: "input", check: checkInput },
  { name: "menu", check: checkMenu },
  { name: "detail-card", check: checkDetailCard },
  { name: "help", check: checkHelp },
  { name: "audio-retention", check: checkAudioRetention },
  { name: "real-time", check: checkRealTime },
  { name: "check", check: checkCheck },
  { name: "preferences", check: checkPreferences },
  { name: "save-store", check: checkSaveStore },
];

// Noms des domaines, dans l'ordre d'exécution.
export const CHECK_DOMAINS = SUITES.map((suite) => suite.name);

// Vrai sous Node (le terminal), faux dans le navigateur.
const IN_NODE = typeof process !== "undefined" && process.versions?.node !== undefined;

// Lance les vérifications (toutes, ou les domaines nommés par `only`) ;
// rend `{ passed, total, domains }` (voir lib/check.js/runCheckSuites). Hors de
// Node, les domaines `nodeOnly` sont sautés, et une ligne le dit.
export function runChecks(only, options = {}) {
  const log = options.log ?? console.log;
  const skipped = IN_NODE ? [] : SUITES.filter((suite) => suite.nodeOnly).map((suite) => suite.name);
  const wanted = only === undefined ? undefined : (Array.isArray(only) ? only : [only]).filter((name) => !skipped.includes(name));
  if (skipped.length > 0) log(`Vérifs : sauté(s) hors du terminal (node tools/run-checks.js) : ${skipped.join(", ")}.`);
  return runCheckSuites(
    SUITES.filter((suite) => !skipped.includes(suite.name)),
    { ...options, only: wanted }
  );
}
