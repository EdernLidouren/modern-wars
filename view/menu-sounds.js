// Fait le pont entre les évènements ABSTRAITS que lib/menu.js connaît
// (wrap/block/select/cancel/toggle — des noms génériques, sans savoir quel
// fichier y correspond) et les fichiers sonores du jeu. Injecté une fois via
// configureMenuSounds (main.js, même patron que configureMenuPreferences) :
// lib/menu.js reste ainsi portable, il ne connaît jamais ces chemins.
//
// Deux rôles de plus, joués par les menus du jeu (jamais par lib/menu.js) :
// "reset" quand des préférences reviennent à leurs valeurs par défaut, et
// "refusal" quand une VALIDATION explicite est refusée avec un message (rien à
// faire, fonds insuffisants, cible hors de portée...) — distinct de "block",
// réservé aux tentatives sans effet et sans message (borne d'un slider,
// cyclage refusé, bord d'une grille).
//
// Centrés, non spatialisés : des sons d'interface. Défensif : un son manquant
// avertit dans la console, ne plante jamais.

import { playOneShot } from "../lib/audio.js";
import { resolveAsset } from "../lib/assets.js";
import { interfaceVolumeFactor } from "./audio-volumes.js";

// Clés de POOL du manifeste (assets/manifest.json, tools/build_audio_manifest.py) :
// chemin complet sans le suffixe numérique ni l'extension. Ajouter un fichier
// select_2.mp3 suffit pour qu'un tirage alterne entre les deux.
const MENU_SOUND_KEYS = {
  wrap: "assets/sounds/ui/wrap",
  block: "assets/sounds/ui/block",
  select: "assets/sounds/ui/select",
  cancel: "assets/sounds/ui/cancel",
  toggle: "assets/sounds/ui/toggle",
  reset: "assets/sounds/ui/reset",
  refusal: "assets/sounds/ui/refusal",
};

// Son d'INTERFACE : centré, au volume de la catégorie "interface" (Options >
// Audio), relu à CHAQUE déclenchement. `path` : clé d'asset ou de pool ;
// `what` : ce que c'est, pour l'avertissement si le son manque. PERMANENT
// (jamais déchargé, voir lib/audio/retention.js) : un son d'interface
// s'entend partout, il ne doit jamais revenir « à froid », en retard sur la
// touche. `rate` (facultatif, défaut 1) : vitesse de lecture, donc hauteur.
export function playInterfaceSound(path, what, { rate = 1 } = {}) {
  try {
    playOneShot(resolveAsset(path), { volume: interfaceVolumeFactor(), rate, permanent: true });
  } catch (error) {
    console.warn(`son d'interface indisponible (${what}, "${path}") : ${error.message}`);
  }
}

export function playMenuSound(eventName) {
  const key = MENU_SOUND_KEYS[eventName];
  if (!key) return; // évènement inconnu : silencieux, jamais de crash
  playInterfaceSound(key, `menu, ${eventName}`);
}
