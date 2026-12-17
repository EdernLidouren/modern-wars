// Point d'entrée : POINT DE COMPOSITION unique, câblage core <-> vue. Au
// chargement : branche les menus sur les préférences et les sons, applique
// les volumes et la langue, branche le clavier, pousse le menu principal
// comme premier écran, démarre la boucle à pas fixe (qui ne fait avancer que
// l'écran actif, au sommet de la pile), puis charge le manifeste des sons.
//
// Seul propriétaire de la partie (`session`) : les écrans la lisent et la
// remplacent par getSession/setSession, jamais une copie détenue ailleurs.

import { pushScreen, popScreen, activeScreen, tickActive, tickFrame } from "./lib/screens.js";
import { initInput, onGlobalPress } from "./lib/input.js";
import { openHelp } from "./lib/help.js";
import { ensureAudioUnlocked } from "./lib/audio.js";
import { makeMenuScreen, makeMessageScreen, configureMenuPreferences, configureMenuSounds } from "./lib/menu.js";
import { startLoop } from "./lib/loop.js";
import { configureAssetManifest } from "./lib/assets.js";
import { t } from "./data/i18n/index.js";
import { announce } from "./lib/announce.js";
import { isDebugEnabled, setDebugEnabled } from "./config/debug.js";
import { getPref, setPref } from "./config/preferences.js";
import { CONTENT } from "./data/content/index.js";
import { MAPS, CLASSIC_MAP_IDS } from "./data/maps/index.js";
import { gameFromMap } from "./core/setup.js";
import { playComputerTurns } from "./ai/index.js";
import { GLOBAL_BINDINGS } from "./view/input.js";
import { playMenuSound } from "./view/menu-sounds.js";
import { applyVolumePreferences } from "./view/audio-volumes.js";
import { applyLocalePreference } from "./view/locale.js";
import { loadGame, playSaveSound } from "./view/save-storage.js";
import { createMainMenu } from "./view/menus/main-menu.js";
import { openPauseMenu } from "./view/menus/pause-menu.js";
import { makeGameScreen } from "./view/game-screen.js";

// Préférences de comportement des menus (sliders, bascules, cyclage, étoile,
// position) et sons d'interaction, injectés UNE FOIS : tout menu construit
// ensuite (makeMenuScreen(menu, t)) en hérite. lib/menu.js reste ainsi
// portable : il ne connaît ni ce magasin ni ces fichiers.
configureMenuPreferences({ getPref, setPref });
configureMenuSounds(playMenuSound);

// Volumes appliqués AVANT tout son : Howler démarre à 100 % tant que personne
// ne l'a réglé, à l'opposé du défaut BAS du volume principal (sécurité
// d'accessibilité, config/preferences.js).
applyVolumePreferences();

// Langue appliquée AVANT le premier écran : le menu principal s'annonce dans
// la langue choisie, et l'attribut lang de la page la suit, pour que le
// lecteur d'écran prenne la bonne voix (view/locale.js).
applyLocalePreference();

// --- La partie -------------------------------------------------------------

// L'état de la partie en cours (core/game.js), null hors partie.
let session = null;
const getSession = () => session;
const setSession = (next) => {
  session = next;
};

// La sauvegarde CHARGEABLE (lue, désobscurcie, migrée ET validée), recalculée
// à chaque (ré)affichage du menu principal : elle décide si « Continuer »
// apparaît, et la fournit sans relire le disque.
let loadableSave = null;

// L'écran de jeu de la partie en cours.
let gameScreen = null;

// Ouvre l'écran de jeu sur `state`. `notice` (facultatif) : une phrase dite
// avant son annonce d'entrée (ex. « Partie importée. »), qui sinon serait
// écrasée par elle.
function enterGame(state, notice = null) {
  session = state;
  gameScreen = makeGameScreen({
    content: CONTENT,
    getSession,
    setSession,
    openPause: (turnControls) => openPauseMenu(app, { quitToMainMenu, ...turnControls }),
    endGame: quitToMainMenu,
  });
  // Quitter l'écran de jeu termine la partie : la session redevient null.
  const baseExit = gameScreen.onExit;
  gameScreen.onExit = () => {
    baseExit?.();
    session = null;
    gameScreen = null;
  };
  if (notice) gameScreen.setNotice(notice);
  pushScreen(gameScreen);
}

// Retire l'écran de jeu : le menu principal révélé se réannonce.
function quitToMainMenu() {
  while (activeScreen() && activeScreen() !== mainMenuScreen) popScreen();
}

// Partie importée (Options > Sauvegarde, view/menus/save-menu.js). En partie :
// elle REMPLACE la partie en cours, et les menus ouverts restent où ils sont.
// Hors partie : elle démarre, depuis le menu principal (la quitter y ramène).
const app = {
  getSession,
  adoptImportedGame(imported) {
    playSaveSound();
    if (session) {
      session = imported;
      // Écran-message : lu en entier, jamais écrasé par la ré-annonce du
      // menu ouvert.
      pushScreen(makeMessageScreen("save.imported", t));
      return;
    }
    quitToMainMenu();
    enterGame(imported, t("save.imported"));
  },
};

// Une nouvelle partie sur la carte `map` (son fichier), selon la
// configuration `setup` (view/menus/classic-menu.js) : les menus se
// referment jusqu'au menu principal, puis la partie s'ouvre. Si la première
// faction est à l'ordinateur, elle passe d'abord son tour (ai/index.js).
function startGame(map, setup) {
  quitToMainMenu();
  enterGame(playComputerTurns(gameFromMap(map, CONTENT, setup), CONTENT).state);
}
const classic = { maps: CLASSIC_MAP_IDS.map((id) => ({ id, map: MAPS[id] })), content: CONTENT, startGame };

function continueGame() {
  if (loadableSave) enterGame(loadableSave.data);
}

// --- Menu principal ----------------------------------------------------------

const mainMenuDef = createMainMenu({ canContinue: false, continueGame, classic, app });
const mainMenuScreen = makeMenuScreen(mainMenuDef, t);
// À chaque (ré)affichage : relit la sauvegarde, reconstruit les entrées
// (« Continuer » ou non), curseur en tête, PUIS l'annonce de base. Pas
// composeHook ici : l'ordre compte, l'annonce doit lire les entrées à jour.
const baseMainMenuOnEnter = mainMenuScreen.onEnter;
mainMenuScreen.onEnter = () => {
  const loaded = loadGame();
  loadableSave = loaded.success ? loaded : null;
  const fresh = createMainMenu({ canContinue: loadableSave !== null, continueGame, classic, app });
  mainMenuDef.entries.splice(0, mainMenuDef.entries.length, ...fresh.entries);
  mainMenuDef.cursor = 0;
  baseMainMenuOnEnter();
};

// --- Clavier ---------------------------------------------------------------

const gameZone = document.getElementById("game");

// lib/input.js est le SEUL attacheur d'écouteurs clavier. Il ne connaît pas
// l'audio : c'est ici qu'on branche le déverrouillage de l'audio sur le tout
// premier appui (un navigateur refuse le son avant un geste de l'utilisateur).
initInput(gameZone, { onFirstInput: ensureAudioUnlocked });

// Le mode debug (config/debug.js) : Ctrl+D, ou toggleDebug() depuis la
// console.
function toggleDebug() {
  setDebugEnabled(!isDebugEnabled());
  announce(t(isDebugEnabled() ? "debug.on" : "debug.off"), { assertive: true });
}
window.toggleDebug = toggleDebug;

// Raccourcis GLOBAUX, résolus avant l'écran actif : l'aide des touches,
// contextuelle (celles de l'écran actif, puis celles-ci). La bascule du mode
// debug ne s'y montre qu'en mode debug.
const GLOBAL_HELP_SECTIONS = [{ id: "global", include: (action) => action !== "toggleDebug" || isDebugEnabled() }];
onGlobalPress(GLOBAL_BINDINGS, (action) => {
  if (action === "toggleDebug") toggleDebug();
  if (action === "openHelp" || action === "openHelpAlt") openHelp(t, { globalSections: GLOBAL_HELP_SECTIONS });
});

// role="application" (index.html) : les touches arrivent au jeu sans que le
// lecteur d'écran les capte ; encore faut-il que la zone ait le focus.
gameZone.focus();

// Vérifications depuis la console du navigateur, chargées seulement à l'appel :
// runChecks(), runChecks("turn")... (core/checks/index.js).
window.runChecks = async (...args) => (await import("./core/checks/index.js")).runChecks(...args);

// --- Démarrage ---------------------------------------------------------------

// Le jeu démarre TOUJOURS sur le menu principal : la partie naît d'un choix.
pushScreen(mainMenuScreen);

// Le tick à pas fixe et le temps réel, routés au seul écran actif. Les sons de
// la partie en cours, eux, avancent aussi sous un menu : ils ne font pas
// avancer le jeu.
startLoop(
  () => tickActive(),
  (deltaMs) => {
    tickFrame(deltaMs);
    gameScreen?.animateSound(deltaMs);
  }
);

// Manifeste des sons (tools/build_audio_manifest.py), chargé une fois et
// injecté dans lib/assets.js. Échec : signalé clairement en console, sans
// bloquer le reste (les sons manquants avertissent, ne plantent jamais).
// "no-cache" : un manifeste régénéré ne doit jamais être servi périmé.
fetch("assets/manifest.json", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error(`réponse HTTP ${response.status}`);
    return response.json();
  })
  .then((manifest) => configureAssetManifest(manifest))
  .catch((error) => console.error(`Impossible de charger assets/manifest.json : ${error.message}`));
