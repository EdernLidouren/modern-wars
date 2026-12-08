// Sauvegarde de PARTIE : le magasin générique (lib/save-store.js) branché sur
// l'état de partie (core/game.js) et sur le retour sensoriel. Distinct de
// config/preferences.js (autre clé, autre format : une PARTIE, pas des
// réglages). La forme et la validation de l'état restent dans le core ; ce
// module ne fait que les relier au disque et au son.
//
// Monter la forme de l'état : SAVE_VERSION + 1, et une migration dans
// MIGRATIONS (doc/save.md/"Changer la forme de l'état").

import { createSaveStore } from "../lib/save-store.js";
import { validateGameState } from "../core/game.js";
import { CONTENT } from "../data/content/index.js";
import { playInterfaceSound } from "./menu-sounds.js";
import { getPref, PREF_CONSTRAINTS } from "../config/preferences.js";

// Version de la FORME de l'état sauvegardé.
//   1 : le plateau de démonstration du kit (curseur et cases marquées) ;
//   2 : la partie (core/game.js, doc/maps.md/"L'état de partie").
const SAVE_VERSION = 2;

// MIGRATIONS[n] : état de la version n -> état de la version n + 1.
// Aucune de 1 vers 2 : un plateau de démonstration ne devient pas une
// partie. Une sauvegarde de la version 1 est donc refusée (raison
// « version ») ; le jeu n'était pas publié, personne n'en a.
const MIGRATIONS = {};

const store = createSaveStore({
  // Changer storageKey ou obfuscationKey rend illisibles toutes les
  // sauvegardes existantes : à fixer une fois, en créant le projet.
  storageKey: "modern-wars-save",
  version: SAVE_VERSION,
  migrations: MIGRATIONS,
  // La validation reçoit le contenu du jeu : un état qui cite une unité ou un
  // terrain inconnu est refusé.
  validate: (data) => validateGameState(data, CONTENT),
  obfuscationKey: "modern-wars-obfuscation-v1",
  fileName: "modern-wars-save.json",
  fileDescription: "Partie",
});

const SAVE_SOUND_KEY = "assets/sounds/ui/save";

// Le repère « donnée écrite ou restaurée avec succès » : sauvegarde ET import.
// La préférence saveSoundEnabled est lue ICI, au point d'émission unique.
export function playSaveSound() {
  if (!getPref("saveSoundEnabled", PREF_CONSTRAINTS.saveSoundEnabled.default)) return;
  playInterfaceSound(SAVE_SOUND_KEY, "sauvegarde");
}

// Écrit la partie. Son UNIQUEMENT si l'écriture a réellement réussi : jamais
// laisser croire à une sauvegarde qui n'a pas eu lieu. L'annonce reste à
// l'appelant, qui sait où il est. -> { success }.
export function saveGame(session, { playSound = true } = {}) {
  const result = store.save(session);
  if (result.success && playSound) playSaveSound();
  return result;
}

// -> { success: true, data } (la partie relue et validée) | { success: false, reason }.
export function loadGame() {
  return store.load();
}

// Présence BRUTE d'une sauvegarde, même illisible : c'est ce qui décide s'il
// faut confirmer avant de l'écraser.
export function hasSave() {
  return store.has();
}

// Promesse "saved" | "cancelled" | "downloaded" (lib/download.js). À appeler
// directement depuis le geste de l'utilisateur.
export function exportGame(session) {
  return store.exportFile(session);
}

// Partie CANDIDATE lue d'un fichier : ne remplace rien (l'appelant confirme).
export function importGame(file) {
  return store.importFile(file);
}
