// LE MODE DEBUG — un drapeau, jamais une préférence : il ne survit ni à un
// rechargement ni à une sauvegarde (doc/getting-started.md/"Rajouter un mode
// debug"). Basculé par Ctrl+D (main.js), il ouvre des touches réservées au
// développement, que l'aide tait sans lui : le journal de l'IA (J, doc/ai.md/
// "Le journal").

let debugEnabled = false;

export const isDebugEnabled = () => debugEnabled;

export function setDebugEnabled(value) {
  debugEnabled = Boolean(value);
}
