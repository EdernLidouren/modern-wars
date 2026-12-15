// LES RÉGLAGES SURCHARGÉS de l'IA, pour les outils lancés avec Node
// (tools/ai-duel.js, tools/ai-recruits.js) : lire `chemin=valeur` sur la
// ligne de commande, et poser ces valeurs dans TUNING (ai/tuning.js) le
// temps d'un tour. Jamais chargé par le jeu.
//
// Une valeur se lit en JSON (0.5, true, ["capture","destroy"]), sinon comme
// un texte ; un chemin doit exister dans TUNING, et un réglage vrai ou faux,
// ou un nombre, garder son type.

// Un réglage `chemin=valeur` -> { path: [clés], value }. `fail(message)`
// arrête l'outil si le texte est illisible ou le chemin absent de `tuning`.
export function parseOverride(tuning, text, fail) {
  const at = text.indexOf("=");
  if (at <= 0) fail(`Réglage illisible : ${text}. Attendu : chemin=valeur, par exemple recruit.fill=0.`);
  const path = text.slice(0, at).split(".");
  const raw = text.slice(at + 1);
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    value = raw;
  }
  let node = tuning;
  for (const key of path.slice(0, -1)) {
    node = node?.[key];
    if (node === null || typeof node !== "object") fail(`Réglage inconnu : ${path.join(".")}.`);
  }
  if (!Object.hasOwn(node, path.at(-1))) fail(`Réglage inconnu : ${path.join(".")}.`);
  // Un réglage vrai ou faux, ou un nombre (null l'éteint), garde son type :
  // `a=false,b=false` se lirait sinon comme le TEXTE « false,b=false », qui
  // vaut vrai, et le duel mesurerait autre chose sans le dire.
  const current = typeof node[path.at(-1)];
  if ((current === "boolean" && typeof value !== "boolean") || (current === "number" && typeof value !== "number" && value !== null)) {
    fail(`Valeur inattendue pour ${path.join(".")} : ${raw}. Un seul réglage par option ; répéter l'option pour en poser plusieurs.`);
  }
  return { path, value };
}

// Pose les réglages `list` dans `tuning` le temps de `play()`, puis remet
// ceux du fichier : l'IA lit TUNING à chaque tour, jamais une copie.
export function withTuning(tuning, list, play) {
  const saved = list.map(({ path }) => {
    const node = path.slice(0, -1).reduce((object, key) => object[key], tuning);
    return { node, key: path.at(-1), value: node[path.at(-1)] };
  });
  list.forEach(({ value }, index) => {
    saved[index].node[saved[index].key] = structuredClone(value);
  });
  try {
    return play();
  } finally {
    for (const { node, key, value } of saved.reverse()) node[key] = value;
  }
}

// La liste des réglages, pour un bilan : « les réglages du fichier » s'il
// n'y en a aucun.
export function describeOverrides(list) {
  return list.length === 0 ? "les réglages du fichier" : list.map(({ path, value }) => `${path.join(".")}=${JSON.stringify(value)}`).join(", ");
}
