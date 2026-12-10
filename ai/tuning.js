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
  // `special` : ce que vaut en plus une zone d'un type à part, réglé à la
  // main : la tour de communication renforce toutes les unités de sa
  // faction, le radar voit loin.
  worth: { headquarters: 1000, recruiting: 300, perProduction: 8, special: { communication_tower: 500, radar: 200 } },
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
  // infligés (1 : autant) ; `focus` ce que rapportent en plus, en part de
  // leurs dégâts, les coups sur une cible que mes autres unités pourront
  // achever ce tour-ci (concentrer le feu).
  attack: { minDamage: 5, lethal: 0.25, riposte: 1, focus: 0.5 },
  // La mémoire (ai/memory.js) : `forget` les tours au-delà desquels un
  // ennemi vu puis perdu de vue est oublié ; `stick` le facteur qui favorise
  // l'objectif qu'une unité avait au tour précédent (1.25 : un quart de
  // plus), pour qu'elle ne change pas d'avis au moindre écart de notes.
  memory: { forget: 3, stick: 1.25 },
  // L'alerte (ai/objectives.js) : une zone à moi ou à un allié qu'un ennemi
  // capture. `priority` multiplie sa note (elle passe avant presque tout) ;
  // `distance` : à tant de pas de ma base, la priorité est réduite de
  // moitié ; `threat` : ce que la force ennemie autour y ajoute, au plus ;
  // `strike` : la part de la valeur de la zone qu'ajoute à une
  // attaque chaque point de dégâts fait au capteur (ai/attack.js) ;
  // `allied` : ce que pèse la zone d'un allié, rapportée à une des siennes
  // (aider ses alliés est bien, inutile si l'on perd ses propres zones).
  alert: { priority: 2, distance: 8, threat: 1, strike: 1, allied: 0.5 },
  // L'alerte rouge (ai/objectives.js, ai/assign.js) : un de mes QG peut
  // tomber dans `horizon` tours ennemis au plus. Toutes mes unités à
  // `reach` tours au plus (pour y venir ou frapper une menace) convergent ;
  // `priority` multiplie la valeur du QG, pour qu'elle passe avant tout.
  red: { horizon: 2, reach: 3, priority: 10 },
  // Les formations (ai/assign.js) : autour de la tête de chaque objectif
  // servi, des escortes, tant que la formation n'a pas la force voulue
  // (`ratio` fois l'opposition) et qu'elle a de la place ; `preference` :
  // ce que perd une escorte par rang de son groupe dans le modèle.
  // La marche (ai/assign.js, ai/turn.js) : une formation de capture ou de
  // destruction n'avance qu'avec `ready` fois sa force voulue (2/3 : autant
  // que l'opposition), sinon elle se RALLIE autour de sa tête ; au bout de
  // `patience` tours de ralliement, elle part avec ce qu'elle a. En marche,
  // aucun membre ne finit plus de `leash` pas plus près du but que le plus
  // lent ; un membre à plus de `straggler` tours derrière les autres ne les
  // retient pas (il rejoindra en route). Près de sa cible, une formation
  // de destruction entre à portée d'elle d'un bloc (`together`, ai/turn.js).
  //   templates : par sorte d'objectif, les groupes du tableau général
  //               (`recruit.groups`) admis en escorte, du préféré au
  //               moindre, et la taille au plus (tête comprise).
  formations: {
    ratio: 1.5,
    preference: 0.15,
    ready: 2 / 3,
    patience: 3,
    leash: 1,
    straggler: 2,
    together: true,
    templates: {
      alert: { escorts: ["basic", "indirect", "air", "antiAir", "recon", "capture"], max: 4 },
      capture: { escorts: ["basic", "recon", "antiAir", "air"], max: 3 },
      defend: { escorts: ["basic", "indirect", "antiAir"], max: 3 },
      destroy: { escorts: ["basic", "air", "indirect", "antiAir"], max: 4 },
    },
  },
  // Le recrutement (ai/recruit.js).
  //   groups      : le TABLEAU GÉNÉRAL, chaque type d'unité recrutable dans
  //                 un groupe (son rôle dans l'armée). Un type absent de
  //                 tous les groupes n'est jamais recruté : `notYet` liste
  //                 ceux dont l'IA ne sait pas encore se servir (charger,
  //                 ravitailler), une vérification veut que chaque type du
  //                 contenu soit dans l'un ou dans l'autre. Un type peut
  //                 être de plusieurs groupes : il compte pour chacun à
  //                 parts égales dans la doctrine, et une formation l'admet
  //                 par le mieux placé (l'antichar, de la base et du tir
  //                 indirect, n'en est pas plus acheté, mais mieux employé :
  //                 l'ancienne IA de l'utilisateur le faisait). Le groupe
  //                 `basic`, la BASE de l'armée : des unités qui servent
  //                 partout (les tanks, l'antichar), un contre absolu à la
  //                 capture, jamais un mauvais achat ; elles ne peuvent rien
  //                 contre les avions, presque rien contre les navires, ce
  //                 n'est pas leur rôle ;
  //   basic       : le besoin imposé en toute circonstance au groupe
  //                 `basic`, quoi que disent la riposte et le reste ; il
  //                 croît jusqu'au tour `turns` (les premiers tours vont aux
  //                 capteurs) ;
  //   doctrine    : la part de l'armée (en valeur) visée pour chaque groupe,
  //                 ramenée aux groupes que la faction peut recruter ;
  //   specialize  : entre la doctrine (0, une armée moyenne) et la riposte
  //                 aux menaces vues (1, une armée taillée contre l'ennemi) ;
  //   variety     : ce que coûte à un type la part qu'il tient déjà dans
  //                 l'armée (plusieurs types dans un même groupe) ;
  //   capture     : ce qu'ajoute au groupe des unités qui capturent le
  //                 manque de capteurs, jusqu'à `capturers` voulus (au plus
  //                 un par zone à prendre) ;
  //   saveTurns   : l'unité voulue hors de ses fonds, elle épargne si son
  //                 revenu la lui paie en autant de tours au plus ;
  //   fill        : ce que pèsent les trous des formations (toutes
  //                 ensemble : 1 au plus, avant ce poids) ;
  //   fillDistance : le trou d'une formation dont la tête est à autant de
  //                 pas de la zone pèse moitié moins ;
  //   fillKinds   : les sortes de formations que le recrutement comble. La
  //                 garde aussi, depuis qu'elle préfère la base au tir
  //                 indirect : avant, elle aspirait les recrues vers une
  //                 armée retranchée d'artillerie (duels, doc/ai.md).
  recruit: {
    groups: {
      capture: ["infantry", "grenadier", "biker", "commando"],
      recon: ["scout"],
      basic: ["light_tank", "heavy_tank", "war_machine", "tank_hunter"],
      indirect: ["artillery", "tank_hunter", "rocket_launcher"],
      antiAir: ["anti_air_tank", "missile_launcher"],
      air: ["attack_helicopter", "interceptor", "fighter", "bomber", "seaplane"],
      naval: ["corvette", "patrol_boat", "cruiser", "destroyer", "submarine", "battleship"],
    },
    notYet: ["engineer", "landing_craft", "transport_helicopter", "tugboat", "carrier"],
    basic: { need: 0.2, turns: 5 },
    doctrine: { capture: 0.25, recon: 0.05, basic: 0.35, indirect: 0.1, antiAir: 0.05, air: 0.1, naval: 0.1 },
    specialize: 0.5,
    variety: 0.5,
    capture: 0.5,
    capturers: 4,
    saveTurns: 2,
    fill: 1,
    fillDistance: 8,
    fillKinds: ["alert", "capture", "defend", "destroy"],
  },
  // L'abri (ai/move.js). `slack` : les points de mouvement de chemin en plus
  // qu'une unité accepte pour finir moins exposée ; `hidden` : ce qui reste
  // de son exposition sur une case où elle peut se cacher ; `hideBonus` : ce
  // qu'une telle case ajoute à son couvert, pour choisir à égalité ;
  // `repairBelow` : l'intégrité à partir de laquelle (au plus) une unité
  // va se faire réparer sur une zone libre à sa portée.
  shelter: { slack: 2, hidden: 0.25, hideBonus: 20, repairBelow: 60 },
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
