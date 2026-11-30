// Sous-menu Sauvegarde (Options > Sauvegarde) : le son de sauvegarde, et
// l'export ou l'import de la PARTIE et des PRÉFÉRENCES. La sauvegarde
// MANUELLE vit dans le menu pause (pause-menu.js) : elle n'a de sens qu'EN
// partie, alors qu'Options reste accessible depuis le menu principal.
//
// Partie et préférences cohabitent ici (deux opérations de persistance), mais
// restent DISTINCTES : libellés explicites (« la partie » / « les
// préférences ») pour ne jamais les confondre.

import { announce } from "../../lib/announce.js";
import { pushScreen, popScreen } from "../../lib/screens.js";
import { makeMessageScreen } from "../../lib/menu.js";
import { canChooseSaveLocation } from "../../lib/download.js";
import { t } from "../../data/i18n/index.js";
import { PREF_CONSTRAINTS, exportPreferences, importPreferences } from "../../config/preferences.js";
import { applyVolumePreferences } from "../audio-volumes.js";
import { applyLocalePreference } from "../locale.js";
import { exportGame, importGame, hasSave } from "../save-storage.js";
import { openConfirmation } from "./confirmation.js";

// Champ <input type=file> caché, hors écran (jamais dans le parcours au
// clavier) : `onFile(file)` reçoit le fichier choisi ; une sélection annulée
// ne fait rien. Vidé après chaque choix, pour pouvoir réimporter le même
// fichier. Créé une seule fois par usage (voir fileInput plus bas).
function createHiddenFileInput(onFile) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.style.position = "fixed";
  input.style.left = "-9999px";
  input.tabIndex = -1;
  document.body.appendChild(input);
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.value = "";
    if (file) onFile(file);
  });
  return input;
}

// Un champ par usage, créé au premier besoin : le menu, lui, est reconstruit
// à chaque ouverture.
const fileInputs = new Map();
function fileInput(name, onFile) {
  if (!fileInputs.has(name)) fileInputs.set(name, createHiddenFileInput(onFile));
  return fileInputs.get(name);
}

async function onPreferencesFile(file) {
  const result = await importPreferences(file);
  // Les volumes et la langue importés prennent effet aussitôt.
  applyVolumePreferences();
  applyLocalePreference();
  // Écran-message : le résultat doit être entendu en entier.
  pushScreen(makeMessageScreen(result.success ? "menu.save.import_success" : "menu.save.import_failure", t));
}

// Partie importée : validée AVANT toute confirmation (jamais confirmer une
// action destructive pour découvrir ensuite que le fichier était invalide).
// En partie : elle remplacera la partie en cours. Hors partie : elle démarre,
// après confirmation seulement si une sauvegarde locale existe (elle sera
// écrasée à la prochaine sauvegarde).
async function onGameFile(file, app) {
  const result = await importGame(file);
  if (!result.success) {
    pushScreen(makeMessageScreen("save.import_game_failure", t));
    return;
  }
  const adopt = () => app.adoptImportedGame(result.data);
  if (app.getSession()) openConfirmation("save.import_confirm_title", adopt);
  else if (hasSave()) openConfirmation("save.import_confirm_title_saved", adopt);
  else adopt();
}

// Exports : la fenêtre « Enregistrer sous » native quand le navigateur la
// propose, sinon un téléchargement (lib/download.js). La description de
// l'entrée dit à l'avance laquelle des deux s'appliquera ; l'annonce du
// résultat part APRÈS la fermeture de la fenêtre — le navigateur, lui, ne dit
// rien d'un téléchargement.
const EXPORT_LOCATION_DESCRIPTION = canChooseSaveLocation ? "save.export_location.choose" : "save.export_location.downloads";

function announceExportOutcome(outcome, savedKey, downloadedKey) {
  if (outcome === "cancelled") announce(t("save.export_cancelled"), { assertive: true });
  else announce(t(outcome === "saved" ? savedKey : downloadedKey), { assertive: true });
}

// `app` : { getSession, adoptImportedGame } (main.js). getSession() rend null
// hors partie : l'export de la partie le dit plutôt que d'échouer en silence.
export function createSaveMenu(app) {
  return {
    title: "menu.save.title",
    closable: true,
    entries: [
      {
        kind: "toggle",
        labelKey: "save.sound_enabled",
        descriptionKey: "save.sound_enabled.description",
        prefKey: "saveSoundEnabled",
        default: PREF_CONSTRAINTS.saveSoundEnabled.default,
      },
      {
        label: "save.export_game",
        descriptionKey: EXPORT_LOCATION_DESCRIPTION,
        onActivate: async () => {
          const session = app.getSession();
          if (!session) {
            announce(t("save.no_active_game"), { assertive: true });
            return;
          }
          announceExportOutcome(await exportGame(session), "save.exported", "save.exported_download");
        },
      },
      {
        // Ouvre le sélecteur de fichier de l'OS ; le résultat arrive plus
        // tard, par l'écouteur "change" du champ caché.
        label: "save.import_game",
        onActivate: () => fileInput("game", (file) => onGameFile(file, app)).click(),
      },
      {
        label: "menu.save.export",
        descriptionKey: EXPORT_LOCATION_DESCRIPTION,
        onActivate: async () => announceExportOutcome(await exportPreferences(), "menu.save.exported", "menu.save.exported_download"),
      },
      {
        label: "menu.save.import",
        onActivate: () => fileInput("preferences", onPreferencesFile).click(),
      },
      { label: "menu.options.back", onActivate: () => popScreen() },
    ],
  };
}
