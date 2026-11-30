// ENREGISTREUR D'ANNONCES — outil de dev, jamais chargé par le jeu.
//
// Note tout ce qui s'écrit dans les deux régions d'annonce (#announce-assertive
// et #announce-polite), pour lire au texte près ce que le lecteur d'écran
// reçoit, sans lecteur d'écran. Il observe le DOM depuis l'extérieur : rien à
// changer dans lib/announce.js ni dans le jeu.
//
// Mode d'emploi, dans la console du navigateur, page du jeu ouverte :
//
//   await import(new URL("tools/browser/announce-recorder.js", location.href))
//   announceLog.lines()      // ["A: Modern Wars. Nouvelle partie. 1 sur 2", ...]
//   announceLog.clear()      // repart de zéro, avant une séquence de touches
//   announceLog.entries()    // le détail : { region, text, key, gesture, at }
//   announceLog.overwrites() // les assertives écrasées par une suivante du même geste
//
// Un second import ne réinstalle rien : le même journal continue.
//
// Une région qui reçoit deux fois le même texte est vidée puis réécrite par
// lib/announce.js (sinon le lecteur ne relirait pas) : on note donc un texte
// quand il diffère du précédent OU qu'un état vide l'a séparé du précédent.
// Ainsi une vraie relecture compte deux fois, et une simple mutation du DOM
// sans changement de texte ne compte pas.
//
// Chaque annonce est rattachée au dernier appui de touche (son numéro de
// geste et la touche). Deux assertives du MÊME geste : la première est coupée
// par la seconde avant d'avoir été dite (doc/accessibility.md, « Parler »).
// Ce rattachement ne dépend pas du temps, donc il reste juste quand un test
// automatique enchaîne les touches en quelques millisecondes.

function installRecorder() {
  const entries = [];
  let gesture = 0;
  let lastKey = null;

  // En phase de capture, avant que le jeu ne traite la touche : les annonces
  // qu'elle provoque arrivent ensuite et portent bien son numéro. Les
  // répétitions automatiques d'une touche tenue comptent comme des gestes.
  window.addEventListener("keydown", (event) => {
    gesture += 1;
    lastKey = event.key;
  }, true);

  const regions = [
    { id: "announce-assertive", label: "A" },
    { id: "announce-polite", label: "P" },
  ];
  for (const { id, label } of regions) {
    const element = document.getElementById(id);
    if (!element) {
      console.warn(`announce-recorder : région #${id} introuvable.`);
      continue;
    }
    let lastSeen = "";
    const note = (raw) => {
      const text = raw.trim();
      if (text === lastSeen) return;
      lastSeen = text;
      if (text) entries.push({ region: label, text, key: lastKey, gesture, at: Math.round(performance.now()) });
    };
    // On lit chaque ÉCRITURE, enregistrement par enregistrement, et non le
    // contenu final de la région : deux annonces écrites dans le même tour de
    // boucle n'en laissent qu'une dans le DOM au moment où l'observateur est
    // appelé, et c'est justement la première, perdue, qu'on veut voir.
    // lib/announce.js écrit par textContent, qui remplace le nœud texte :
    // chaque écriture arrive donc avec son propre nœud ajouté, qui garde son
    // texte. Une écriture vide (le vidage avant une relecture) n'ajoute rien.
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") {
          note(record.target.data);
        } else if (record.addedNodes.length) {
          for (const node of record.addedNodes) note(node.textContent);
        } else {
          note("");
        }
      }
    }).observe(element, { childList: true, subtree: true, characterData: true });
  }

  return {
    entries: () => entries.map((entry) => ({ ...entry })),
    lines: () => entries.map((entry) => `${entry.region}: ${entry.text}`),
    clear() {
      entries.length = 0;
    },
    overwrites() {
      const assertives = entries.filter((entry) => entry.region === "A");
      const found = [];
      for (let i = 1; i < assertives.length; i += 1) {
        if (assertives[i].gesture === assertives[i - 1].gesture) {
          found.push({ key: assertives[i].key, lost: assertives[i - 1].text, by: assertives[i].text });
        }
      }
      return found;
    },
  };
}

if (!window.announceLog) window.announceLog = installRecorder();
