// Préférences utilisateur : leurs CONTRAINTES (PREF_CONSTRAINTS, défaut et
// bornes de chaque préférence) et le magasin qui les garde. Le mécanisme
// (stockage local automatique, export et import d'un fichier, validation de ce
// qui est lu) est générique : lib/preferences.js. Les appelants ne voient que
// getPref/setPref/export/import/reset.
//
// Ajouter une préférence : sa contrainte ici, puis l'entrée de menu qui la
// règle (view/menus/), puis sa lecture là où elle sert. Rien d'autre : la
// validation, la persistance, l'export et la remise aux défauts la couvrent
// d'elles-mêmes (doc/getting-started.md/"Ajouter une préférence").

import { createPreferenceStore } from "../lib/preferences.js";

// Contraintes par prefKey — SOURCE UNIQUE partagée entre la validation de
// persistance (lib/preferences.js) et les sliders/toggles qui les consomment
// (view/menus/*.js lisent min/max/default d'ici, jamais redéfinis) : jamais
// deux définitions divergentes des bornes d'une même préférence.
// type ∈ "number" (borné [min,max]) | "boolean" | "string" (une valeur parmi
// `values`).
export const PREF_CONSTRAINTS = {
  // Langue des textes et des annonces (voir view/locale.js). "auto" suit la
  // langue du navigateur ; sinon une langue fournie par data/i18n/ — liste
  // tenue à jour à la main, vérifiée contre les langues réellement chargées
  // (core/checks/i18n-content.check.js).
  locale: { type: "string", values: ["auto", "fr", "en"], default: "auto" },
  // Gain de sortie GLOBAL, en bout de chaîne (lib/audio/channels.js/
  // setMasterVolume) — AU-DESSUS des volumes par catégorie ci-dessous, jamais
  // un remplaçant. Défaut délibérément BAS (20 %) : sécurité d'accessibilité.
  // Un jeu qui démarre fort peut couvrir le lecteur d'écran — qui ne l'entend
  // alors plus assez pour naviguer jusqu'aux options et baisser le son, piégé
  // par le volume même qui l'en empêche. On démarre bas, le joueur monte s'il
  // le souhaite — jamais l'inverse.
  masterVolume: { type: "number", min: 0, max: 100, default: 20 },
  // Sons du JEU (hors interface et icônes sonores) : relu à chaque son joué
  // (view/audio-volumes.js/effectsVolumeFactor).
  effectsVolume: { type: "number", min: 0, max: 100, default: 50 },
  // ICÔNES SONORES de la case du curseur (view/cell-icons.js). 0 les coupe :
  // pas de bascule à part, qui dirait deux fois la même chose.
  iconsVolume: { type: "number", min: 0, max: 100, default: 50 },
  // PRÉSENCES : les boucles des unités autour du curseur
  // (view/presences.js). 0 les coupe, comme les icônes. Bas par défaut : elles
  // durent, sous la voix du lecteur d'écran.
  presencesVolume: { type: "number", min: 0, max: 100, default: 30 },
  // DÉPLACEMENTS : le moteur d'une unité en route (view/movements.js). 0 les
  // coupe. Plus fort que les présences : il passe, et il dit du nouveau.
  movementsVolume: { type: "number", min: 0, max: 100, default: 40 },
  // Sons d'INTERFACE : menus (wrap/block/select/cancel/toggle/reset/refusal,
  // view/menu-sounds.js) et retour de sauvegarde (view/save-storage.js).
  interfaceVolume: { type: "number", min: 0, max: 100, default: 50 },
  // Comportement générique des menus (lib/menu.js) : cyclage haut/bas, étoile
  // de repli pour le braille ou sans le son, suffixe de position (« 2 sur 5 »).
  // Étoile et suffixe activés par défaut ; cyclage désactivé tant que
  // l'utilisateur ne l'active pas.
  menuCycling: { type: "boolean", default: false },
  menuStarPrefix: { type: "boolean", default: true },
  menuIndexSuffix: { type: "boolean", default: true },
  // Sens de numérotation des lignes d'une grille, à l'annonce seulement
  // (view/game-screen.js) : par défaut la ligne du HAUT est la 1, comme à
  // l'écran ou dans un tableau ; activé, la ligne du BAS devient la 1, comme
  // aux échecs. Le core garde toujours y = 0 en haut.
  rowsFromBottom: { type: "boolean", default: false },
  // Au début de chaque tour, le curseur va sur la première unité qui peut
  // agir ; désactivé, il reste où il était (view/game-screen.js). Affaire de
  // goût : désactivé par défaut.
  turnStartCursor: { type: "boolean", default: false },
  // Avant de finir un tour où des unités peuvent encore agir, le menu de fin
  // de tour les liste (view/game-screen.js) ; désactivé, le tour se finit
  // sans rien demander.
  endTurnReview: { type: "boolean", default: true },
  // Au début du tour d'une faction, l'historique de ce qui s'est passé depuis
  // son tour précédent s'ouvre tout seul (view/game-screen.js), s'il y a
  // quelque chose à y lire ; désactivé, il ne s'ouvre qu'avec la touche H.
  historyAtTurnStart: { type: "boolean", default: true },
  // Dans l'historique, le sol (terrain ou zone) suit chaque coordonnée
  // (view/game-screen.js) : sans plateau à regarder, il situe mieux qu'une
  // coordonnée. Désactivé, il ne suit que la case où une unité arrive (fin
  // d'un déplacement vu, embarquement, débarquement).
  historyGrounds: { type: "boolean", default: true },
  // L'intégrité d'une unité indemne (100 %) n'est pas dite dans l'annonce de
  // sa case (view/game-screen.js) : la plupart des unités le sont, et
  // l'information n'apprend rien. Désactivé, elle est toujours dite.
  omitFullIntegrity: { type: "boolean", default: true },
  // En visant la cible d'une attaque, le curseur part sur la première cible
  // valide (view/game-screen.js) ; désactivé, il reste sur l'unité qui
  // attaque, d'où le joueur mesure sa zone d'action, et Tab liste les cibles.
  attackCursorOnTarget: { type: "boolean", default: false },
  // En visant (une destination, une cible, où débarquer), un choix valide
  // ouvre d'abord un menu de confirmation, « Annuler » / « Confirmer »
  // (view/game-screen.js/confirmChoice) ; désactivé, Entrée joue tout de
  // suite.
  confirmTargets: { type: "boolean", default: false },
  // Son de confirmation d'une sauvegarde réussie (view/save-storage.js/
  // playSaveSound) : l'utilisateur décide SI il veut l'entendre, l'appelant
  // décide QUAND le jouer.
  saveSoundEnabled: { type: "boolean", default: true },
};

// Le magasin, chargé dès le premier import de ce module. Format stocké :
// { version, prefs } ; pour l'instant, seule la version 1 existe.
// Renommer storageKey fait repartir tous les joueurs des défauts : à changer
// une seule fois, en créant le projet.
export const { getPref, setPref, resetAllPrefs, exportPreferences, importPreferences } = createPreferenceStore({
  storageKey: "modern-wars-preferences",
  version: 1,
  constraints: PREF_CONSTRAINTS,
  fileName: "modern-wars-preferences.json",
  fileDescription: "Préférences",
});
