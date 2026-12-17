// Petites fonctions numériques pures, partagées par le core, lib/ et la
// vue. Aucune connaissance du jeu.

// Borne `value` dans [min, max].
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// De `from` (share 0) à `to` (share 1), en ligne droite.
export function mix(from, to, share) {
  return from + (to - from) * share;
}
