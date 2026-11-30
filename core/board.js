// LE PLATEAU DE DÉMONSTRATION — le core de l'exemple, headless : aucun accès
// au DOM, à l'audio ni au navigateur. Il montre la forme qu'aura le core du
// vrai jeu (doc/getting-started.md/"Où mettre les règles du jeu") :
//   - l'état est un objet PLAT et sérialisable, qui EST la sauvegarde ;
//   - il ne change que par des TRANSACTIONS pures, une par geste du joueur,
//     qui rendent un résultat portant le nouvel état, ou leur REFUS (le même
//     état, et un statut) ;
//   - la vue (view/board-screen.js) appelle la transaction, pose l'état
//     rendu, et annonce d'après ce que la transaction a FAIT, jamais d'après
//     ce qu'elle a demandé.
//
// ÉTAT : { width, height, cursor: { x, y }, marked: [index...] }.
// x = colonne (0 à gauche), y = ligne (0 en HAUT), convention de
// lib/coordinate-label.js. `marked` : les cases marquées, par index
// (y * width + x), TRIÉES et sans doublon — une seule écriture possible pour
// un même plateau, donc deux états égaux se comparent tels quels.

// Un plateau neuf : curseur en haut à gauche, rien de marqué. Ce coin est
// « A - 1 » avec la numérotation par défaut (lignes comptées depuis le haut) ;
// la préférence rowsFromBottom ne change que l'annonce, jamais le core.
// Taille : { width, height } (config/board-values.js).
export function createBoardState({ width, height }) {
  return { width, height, cursor: { x: 0, y: 0 }, marked: [] };
}

function cellIndex(state, x, y) {
  return y * state.width + x;
}

export function isMarked(state, x, y) {
  return state.marked.includes(cellIndex(state, x, y));
}

// Transaction : déplace le curseur de (dx, dy). -> { state, moved }. Au bord,
// REFUS : le même état, moved false (la vue joue la butée).
export function moveCursor(state, dx, dy) {
  const x = state.cursor.x + dx;
  const y = state.cursor.y + dy;
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return { state, moved: false };
  return { state: { ...state, cursor: { x, y } }, moved: true };
}

// Transaction : marque la case du curseur, ou la démarque. -> { state, marked }
// (marked : la case l'est-elle APRÈS ?). Toujours acceptée.
export function toggleMark(state) {
  const index = cellIndex(state, state.cursor.x, state.cursor.y);
  const marked = !state.marked.includes(index);
  const next = marked ? [...state.marked, index].sort((a, b) => a - b) : state.marked.filter((i) => i !== index);
  return { state: { ...state, marked: next }, marked };
}

// Validation d'un état relu (sauvegarde, fichier importé : donnée SUSPECTE,
// voir lib/save-store.js). -> { success: true, data } | { success: false,
// reason: "invalid" }. Jamais de réparation silencieuse ici : un état faux est
// refusé en bloc.
export function validateBoardState(data) {
  const refuse = { success: false, reason: "invalid" };
  if (!data || typeof data !== "object") return refuse;
  const { width, height, cursor, marked } = data;
  const isSize = (n) => Number.isInteger(n) && n >= 1 && n <= 26;
  if (!isSize(width) || !isSize(height)) return refuse;
  if (!cursor || !Number.isInteger(cursor.x) || !Number.isInteger(cursor.y)) return refuse;
  if (cursor.x < 0 || cursor.y < 0 || cursor.x >= width || cursor.y >= height) return refuse;
  if (!Array.isArray(marked)) return refuse;
  const inBoard = (i) => Number.isInteger(i) && i >= 0 && i < width * height;
  const sortedUnique = marked.every((i, k) => inBoard(i) && (k === 0 || marked[k - 1] < i));
  if (!sortedUnique) return refuse;
  return { success: true, data: { width, height, cursor: { x: cursor.x, y: cursor.y }, marked: [...marked] } };
}
