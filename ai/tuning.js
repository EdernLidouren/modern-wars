// LES RÉGLAGES DE L'IA — les poids et seuils de ses décisions, à régler en
// la regardant jouer (son journal, ai/journal.js). Un objet pur, sans
// import. Ils vivent ici et non dans config/ : retravailler l'IA ne sort
// jamais de son répertoire (doc/ai.md/"La frontière").

export const TUNING = {
  // Ce que pèse une unité ennemie face à une des miennes, selon ce que dit
  // la liste de menaces de la mienne (`threats`, doc/content.md) : critique,
  // sérieuse, ou ni l'une ni l'autre mais capable de la blesser (normal) ;
  // une unité qui ne peut pas la blesser ne pèse rien (none).
  threat: { none: 0, normal: 1, serious: 1.5, critical: 2.5 },
  // Ce que vaut une zone, à prendre ou à garder : son quartier général (la
  // partie), une zone qui recrute, et sa production (par point de
  // production, en plus : à 8, une ville qui rapporte 50 vaut 400, à peu
  // près ce qu'elle rapporte en huit tours).
  worth: { headquarters: 1000, recruiting: 300, perProduction: 8 },
  // La frappe qu'il faut pour viser une unité ennemie sans réserve, en fois
  // sa valeur : un coup ne détruit presque jamais, il en faut plusieurs.
  killStrike: 2,
  // Au-delà de tant de tours, une unité ne compte pas pour un objectif : ni
  // ennemie qui menace, ni mienne qui attaque.
  horizon: 3,
  // La part de la note d'une capture que décide le territoire : une zone
  // près de ma base vaut sa note entière, une zone collée à la base ennemie
  // en perd cette part (0.5 : la moitié).
  territory: 0.5,
  // Une unité qui capture, affectée à la garde d'une zone, ne compte que pour
  // cette part de la note : on la préfère à capturer.
  guardByCapturer: 0.5,
  // L'attaque (ai/attack.js), en part de coût : `minDamage` les dégâts en
  // dessous desquels elle ne vaut pas le geste ; `lethal` ce que rapporte en
  // plus une cible détruite, en part de sa valeur restante (elle ne frappera
  // plus) ; `riposte` le poids des dégâts reçus en riposte face à ceux
  // infligés (1 : autant).
  attack: { minDamage: 5, lethal: 0.25, riposte: 1 },
  // La mémoire (ai/memory.js) : `forget` les tours au-delà desquels un
  // ennemi vu puis perdu de vue est oublié ; `stick` le facteur qui favorise
  // l'objectif qu'une unité avait au tour précédent (1.25 : un quart de
  // plus), pour qu'elle ne change pas d'avis au moindre écart de notes.
  memory: { forget: 3, stick: 1.25 },
  // Ce que coûte la route d'une capture : chaque tour de route au-delà du
  // premier divise la note par (1 + delay × tours de plus) ; à 0.1, une
  // zone à 9 tours garde un peu plus de la moitié de sa note.
  delay: 0.1,
  // Ce que l'opposition peut retirer, au plus, à la note d'une capture : à
  // 0.75, une zone sous le feu ennemi, sans rien des miens autour, garde le
  // quart de sa note.
  opposition: 0.75,
  // La pression d'une unité ennemie sur une de mes zones, divisée par le
  // CARRÉ des tours qu'il lui faut pour y arriver (une menace lointaine
  // n'est pas une urgence) : à 1, la zone vaut d'être défendue entière. Une
  // unité qui capture la prend ; les autres ne font que gêner.
  pressure: { capturer: 1, other: 0.25 },
};
