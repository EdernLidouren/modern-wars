// LES SONS QUI MANQUENT, au terminal avec Node : ce que le jeu chercherait
// sans le trouver. Un RAPPORT, jamais un échec : le jeu tourne avec des sons
// en moins, ils se taisent (view/cell-icons.js, view/unit-sounds.js), et
// c'est justement pourquoi il faut un endroit où le lire.
//
//   node tools/missing-sounds.js
//
// Les listes :
//   - les types sans icône sonore (doc/audio.md/"Les icônes sonores") ;
//   - les icônes qu'aucun type ne porte : une faute dans le nom du fichier,
//     qui sinon se tairait sans rien dire ;
//   - les boucles d'unité que config/sounds.js/units nomme et qui n'ont pas
//     de fichier, et celles qu'aucun type n'utilise (doc/audio.md/"Les
//     présences") ;
//   - les jeux de pas que config/sounds.js/footsteps nomme sans fichier
//     (remplacés en attendant), et ceux qu'il n'utilise pas ;
//   - les écarts entre le manifeste et les fichiers : un son ajouté, renommé
//     ou supprimé sans relancer build_audio_manifest.bat.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";
import { installFileFetch } from "./node-fetch.js";

installFileFetch();
// Les clés d'icône, là où le jeu les compose : jamais recopiées ici.
const { unitIconKey, zoneIconKey } = await import("../view/cell-icons.js");
const { engineKey, wakeKey, unitSoundKeys } = await import("../view/unit-sounds.js");
const { footstepKey, footstepPools } = await import("../view/footsteps.js");
const { SOUNDS } = await import("../config/sounds.js");

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));

// Sans icône PAR CHOIX : aucun son bref ne se distinguerait de la boucle de
// leur moteur. Leur absence ne se signale pas ; un fichier déposé
// jouerait quand même.
const ICONLESS_LOCOMOTIONS = ["helicopter", "plane"];

// Les mêmes extensions et le même dossier ignoré que
// tools/build_audio_manifest.py.
const AUDIO_FILE = /\.(mp3|ogg|wav)$/i;
const IGNORED_DIRECTORY = "assets/old/";

const manifest = readJson("assets/manifest.json");
const units = readJson("data/content/units.json");
const zones = readJson("data/content/zones.json");

const KINDS = [
  { name: "unités", keyOf: unitIconKey, ids: Object.keys(units), expected: (id) => !ICONLESS_LOCOMOTIONS.includes(units[id].locomotion) },
  { name: "zones", keyOf: zoneIconKey, ids: Object.keys(zones), expected: () => true },
];

const missing = KINDS.map(({ name, keyOf, ids, expected }) => ({ name, ids: ids.filter((id) => expected(id) && !manifest[keyOf(id)]) }));
const known = new Set(KINDS.flatMap(({ keyOf, ids }) => ids.map(keyOf)));
const folders = KINDS.map(({ keyOf }) => keyOf(""));
const unknown = Object.keys(manifest).filter((key) => folders.some((folder) => key.startsWith(folder)) && !known.has(key));

const usedLoops = [...new Set(Object.values(SOUNDS.units).flatMap(unitSoundKeys))];
const missingLoops = usedLoops.filter((key) => !manifest[key]);
const unusedLoops = Object.keys(manifest).filter((key) => [engineKey(""), wakeKey("")].some((folder) => key.startsWith(folder)) && !usedLoops.includes(key));

const stepPools = footstepPools().map(footstepKey);
const missingSteps = stepPools.filter((key) => !manifest[key]);
const unusedSteps = Object.keys(manifest).filter((key) => key.startsWith(footstepKey("")) && !stepPools.includes(key));

const onDisk = readdirSync(join(ROOT, "assets"), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && AUDIO_FILE.test(entry.name))
  .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)).split(sep).join("/"))
  .filter((path) => !path.startsWith(IGNORED_DIRECTORY));
const listed = Object.values(manifest).flat();
const stale = [
  ...onDisk.filter((path) => !listed.includes(path)).map((path) => `${path} (absent du manifeste)`),
  ...listed.filter((path) => !onDisk.includes(path)).map((path) => `${path} (fichier introuvable)`),
];

function section(title, lines) {
  if (lines.length > 0) console.log(`${title} :\n${lines.map((line) => `  - ${line}`).join("\n")}\n`);
}
for (const { name, ids } of missing) section(`Icônes manquantes, ${name}`, ids);
section("Icônes au nom inconnu", unknown);
section("Boucles d'unité sans fichier", missingLoops);
section("Boucles d'unité sans usage (config/sounds.js)", unusedLoops);
section("Pas sans fichier, remplacés en attendant", missingSteps);
section("Pas sans usage (config/sounds.js/footsteps)", unusedSteps);
section("Manifeste à régénérer (build_audio_manifest.bat)", stale);

const counts = missing.map(({ name, ids }) => `${ids.length} (${name})`).join(", ");
console.log(`Sons : icônes manquantes ${counts} ; noms inconnus ${unknown.length} ; boucles sans fichier ${missingLoops.length}, sans usage ${unusedLoops.length} ; pas sans fichier ${missingSteps.length}, sans usage ${unusedSteps.length} ; écarts avec le manifeste ${stale.length}.`);
