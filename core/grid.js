// LE GRAPHE D'UNE GRILLE — les outils d'analyse de la carte, sans rien savoir
// du jeu : des cases repérées par leur index (y * width + x), et une fonction
// qui dit si l'on peut s'y tenir. Le core en tire ce qui est propre au jeu (les
// régions d'accès, core/regions.js ; plus tard les régions de terrain, les
// groupes d'unités et les passages, doc/map-analysis.md).
//
// Deux cases sont voisines quand elles se touchent par un côté (4 voisines),
// comme pour un déplacement ; par un coin aussi (8 voisines) pour décrire un
// paysage. Tout est DÉTERMINISTE : un même plateau donne les
// mêmes numéros, dans l'ordre de lecture (de haut en bas, de gauche à droite).

// Les 4 voisines de la case `index` dans la grille, dans un ordre fixe
// (nord, ouest, est, sud : l'ordre de lecture).
export function gridNeighbors(index, width, height) {
  const x = index % width;
  const y = Math.floor(index / width);
  const around = [];
  if (y > 0) around.push(index - width);
  if (x > 0) around.push(index - 1);
  if (x < width - 1) around.push(index + 1);
  if (y < height - 1) around.push(index + width);
  return around;
}

// Les 8 voisines de la case `index` : les 4 d'un côté, plus celles d'un
// coin, dans l'ordre de lecture. Pour décrire un paysage (deux bois qui se
// touchent par un coin font une seule forêt), jamais pour un déplacement.
export function gridNeighborsWithCorners(index, width, height) {
  const x = index % width;
  const y = Math.floor(index / width);
  const around = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < width && ny < height) around.push(ny * width + nx);
    }
  }
  return around;
}

// Les régions de la grille : les ensembles de cases voisines de même CLÉ,
// `keyOf(x, y)` (un texte ou un nombre ; null : la case n'est d'aucune
// région). `diagonals` : deux cases qui se touchent par un coin sont
// voisines (8 voisines au lieu de 4).
// -> { labels, regions } :
//   labels  : un Int32Array d'une entrée par case, le numéro de sa région,
//             -1 pour une case sans clé ;
//   regions : [{ id, key, cells }], `cells` les index de ses cases dans
//             l'ordre de lecture. Les numéros suivent l'ordre de lecture de
//             la PREMIÈRE case de chaque région.
export function gridRegions(width, height, keyOf, { diagonals = false } = {}) {
  const keys = Array.from({ length: width * height }, (_, index) => keyOf(index % width, Math.floor(index / width)) ?? null);
  const labels = new Int32Array(width * height).fill(-1);
  const neighbors = diagonals ? gridNeighborsWithCorners : gridNeighbors;
  const regions = [];
  for (let start = 0; start < width * height; start += 1) {
    if (keys[start] === null || labels[start] !== -1) continue;
    // Un parcours en largeur depuis la première case non encore vue.
    const id = regions.length;
    const cells = [start];
    labels[start] = id;
    for (let head = 0; head < cells.length; head += 1) {
      for (const next of neighbors(cells[head], width, height)) {
        if (labels[next] === -1 && keys[next] === keys[start]) {
          labels[next] = id;
          cells.push(next);
        }
      }
    }
    regions.push({ id, key: keys[start], cells: cells.sort((a, b) => a - b) });
  }
  return { labels, regions };
}

// Les composantes connexes des cases où `passable(x, y)` est vrai : des
// ensembles de cases qui se rejoignent de proche en proche (4 voisines) sans
// passer par une case interdite. Des régions à une seule clé.
// -> { labels, components } : comme gridRegions, `components` :
//   [{ id, cells }].
export function gridComponents(width, height, passable) {
  const { labels, regions } = gridRegions(width, height, (x, y) => (passable(x, y) ? 0 : null));
  return { labels, components: regions.map(({ id, cells }) => ({ id, cells })) };
}
