// Bornes de volume et de fréquence de filtre, partagées par les sons
// ponctuels et le son positionné.

// Bornes structurelles de setCutoff (pas un réglage de feeling, une garantie
// de fréquence valide) : au-delà, un BiquadFilterNode lowpass n'a plus grand
// effet audible (trop grave) ou plus aucun (trop aigu, tout passe).
export const MIN_FILTER_FREQ_HZ = 300;
export const MAX_FILTER_FREQ_HZ = 20000;
// La borne basse du PASSE-HAUT (setHighpass), la limite de l'audible : à
// cette fréquence il ne retire rien, ce qui permet de l'ouvrir en continu.
// Celle du passe-bas ci-dessus lui ferait toujours couper les graves.
export const MIN_HIGHPASS_FREQ_HZ = 20;

// Howler IGNORE silencieusement un volume hors [0, 1] (l'appel est rejeté,
// la voix garde sa dernière valeur acceptée) : un gain de contenu élevé
// près d'une source doit SATURER à 1, jamais figer le volume. Appliqué à
// chaque écriture de volume d'un son positionné ou ponctuel (./positioned.js, ./oneshots.js).
export function clampVolume(volume) {
  return Math.min(Math.max(volume, 0), 1);
}

