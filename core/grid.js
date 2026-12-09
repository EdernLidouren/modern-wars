// LE GRAPHE D'UNE GRILLE — les outils d'analyse de la carte, sans rien savoir
// du jeu : des cases repérées par leur index (y * width + x), et une fonction
// qui dit si l'on peut s'y tenir. Le core en tire ce qui est propre au jeu (les
// régions d'accès, core/regions.js ; plus tard les régions de terrain, les
// groupes d'unités et les passages, doc/map-analysis.md).
//
// Deux cases sont voisines quand elles se touchent par un côté (4 voisines),
// comme pour un déplacement. Tout est DÉTERMINISTE : un même plateau donne les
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

// Les composantes connexes des cases où `passable(x, y)` est vrai : des
// ensembles de cases qui se rejoignent de proche en proche sans passer par une
// case interdite.
// -> { labels, components } :
//   labels     : un Int32Array d'une entrée par case, le numéro de sa
//                composante, -1 pour une case interdite ;
//   components : [{ id, cells }], `cells` les index de ses cases dans l'ordre
//                de lecture. Les numéros suivent l'ordre de lecture de la
//                PREMIÈRE case de chaque composante.
export function gridComponents(width, height, passable) {
  const labels = new Int32Array(width * height).fill(-1);
  const open = new Uint8Array(width * height);
  for (let index = 0; index < width * height; index += 1) {
    open[index] = passable(index % width, Math.floor(index / width)) ? 1 : 0;
  }
  const components = [];
  for (let start = 0; start < width * height; start += 1) {
    if (!open[start] || labels[start] !== -1) continue;
    // Un parcours en largeur depuis la première case libre non encore vue.
    const id = components.length;
    const cells = [start];
    labels[start] = id;
    for (let head = 0; head < cells.length; head += 1) {
      for (const next of gridNeighbors(cells[head], width, height)) {
        if (open[next] && labels[next] === -1) {
          labels[next] = id;
          cells.push(next);
        }
      }
    }
    components.push({ id, cells: cells.sort((a, b) => a - b) });
  }
  return { labels, components };
}
