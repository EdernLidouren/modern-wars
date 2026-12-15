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
  // La TÊTE DE PONT : une zone neutre qui recrute vaut en plus, à prendre,
  // cette part de la valeur des autres zones neutres de son secteur
  // (core/sectors.js) : la base d'une région d'abord, puis les villes
  // autour, qu'on prend en y recrutant (0 : sans tête de pont).
  foothold: 1,
  // Une unité qui capture, affectée à la garde d'une zone, ne compte que pour
  // cette part de la note : on la préfère à capturer.
  guardByCapturer: 0.5,
  // LA GARDE PARTAGÉE (ai/assign.js/coverOf) : une menace ne se compte
  // qu'une fois. Une zone menacée n'appelle pas son gardien quand les
  // gardes voisines ont déjà affaire à tous les ennemis qui la menacent,
  // peuvent y être aussi vite qu'eux (`slack` tours de plus au besoin), et
  // pèsent au moins `strength` fois ce qu'ils y pèseraient (leur valeur,
  // divisée par leurs tours). Un QG garde toujours le sien.
  sharedGuard: { play: false, strength: 1, slack: 0 },
  // Éclairer d'abord, frapper ensuite (ai/turn.js) : dans le brouillard,
  // les patrouilles (`garrison.patrols`) qui n'ont aucune attaque en vue
  // vont à leur poste AVANT les attaques ; ce qu'elles révèlent devient une
  // cible pour toutes. Pas les autres éclaireurs : partis les premiers vers
  // l'inconnu, ils s'exposaient (duels, doc/ai.md/"L'attaque").
  scoutFirst: true,
  // Les SECTEURS, les théâtres de la carte autour de ses bases, viennent du
  // core (core/sectors.js), communs au joueur et à l'IA : leurs réglages
  // sont dans config/analysis.js. `play` : chaque objectif sous la posture
  // de son secteur (ai/posture.js/sectorObjectives), sinon tous sous la
  // posture d'ensemble.
  sectors: { play: true },
  // La GARNISON (ai/objectives.js, ai/assign.js) : la garde permanente de
  // ses zones, même sans ennemi en vue ; une zone qu'un ennemi menace est
  // gardée de toute façon (la garde, `pressure`), sa garnison en devient la
  // tête sans bouger.
  //   importance : l'ordre dans lequel on tient ses zones, par type, réglé
  //                à la main (choix de l'utilisateur) : le QG et la base
  //                militaire d'abord (la base donne l'infanterie, qui
  //                reprend les zones, et les unités les plus polyvalentes),
  //                le port et l'aéroport à peine moins, puis les villes
  //                (des fonds, et surtout une réparation, rare), les tours
  //                de communication et les radars, les zones temporaires en
  //                dernier. Un type absent n'a jamais de garnison ; une
  //                vérification veut que chaque type de zone du contenu y
  //                figure ;
  //   value      : la note d'une garnison d'importance 1 sur ma base ;
  //   depth      : ce qu'elle perd à proportion de sa profondeur (le front,
  //                ai/perception.js/depthOf) : on tient d'abord ce qui est
  //                près de chez soi, et le périmètre s'étend avec l'armée ;
  //   share      : la part de l'armée (en valeur) en garnison, au plus ;
  //   keepers    : les types faits pour garder sans bouger (garde fixe,
  //                idée de l'utilisateur) : l'antichar, le tir indirect, le
  //                patrouilleur ; `others` ce que pèse, pour une garde, une
  //                unité qui n'en est pas (celle qui capture pèse en plus
  //                `guardByCapturer`).
  //   patrols    : dans le brouillard, les types qui gardent en PATROUILLE
  //                (idée de l'utilisateur) : ils voient loin et vont vite.
  //                L'éclaireur, de loin le meilleur sur terre ; le
  //                croiseur, à peine moins cher qu'un sous-marin et qui voit
  //                aussi loin ; l'hydravion et le porte-avions pour
  //                compléter (le porte-avions n'est pas encore recruté :
  //                `recruit.notYet`) ;
  //                au lieu de se poser sur la zone, ils prennent un poste à
  //                moins d'un mouvement d'elle (y revenir en un tour), celui
  //                d'où ils voient le plus de cases qu'aucune autre de mes
  //                unités ou zones ne voit. Ils gardent alors au prix d'une
  //                garde fixe, hors de la part `share` (elle éclaire pour
  //                toute l'armée) ; sans brouillard, comme les autres ;
  //   patrol     : ce que vaut une case vue depuis un poste : `seen` si la
  //                patrouille la voit déjà d'où elle est (elle va voir
  //                ailleurs : elle tourne), `rear` si elle est moins
  //                profonde que la zone (on guette d'abord le côté ennemi).
  garrison: {
    importance: {
      headquarters: 1,
      base: 1,
      airport: 0.85,
      port: 0.85,
      city: 0.6,
      communication_tower: 0.4,
      radar: 0.4,
      temporary_airport: 0.2,
      temporary_port: 0.2,
    },
    value: 300,
    depth: 1,
    share: 0.1,
    keepers: ["tank_hunter", "artillery", "rocket_launcher", "patrol_boat"],
    others: 0.5,
    patrols: ["scout", "fighter", "seaplane", "submarine", "cruiser", "carrier"],
    patrol: { seen: 0.5, rear: 0.5 },
  },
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
  // `depth` : à cette profondeur (ai/perception.js/depthOf, 0 sur ma base,
  // 1 sur celle de l'ennemi), la priorité est réduite de moitié ; `threat` : ce que la force ennemie autour y ajoute, au plus ;
  // `strike` : la part de la valeur de la zone qu'ajoute à une
  // attaque chaque point de dégâts fait au capteur (ai/attack.js) ;
  // `allied` : ce que pèse la zone d'un allié, rapportée à une des siennes
  // (aider ses alliés est bien, inutile si l'on perd ses propres zones).
  alert: { priority: 2, depth: 0.4, threat: 1, strike: 1, allied: 0.5 },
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
      // Les frappeurs d'abord (le tir indirect, l'aérien, le naval), puis de
      // quoi les protéger.
      siege: { escorts: ["indirect", "air", "naval", "basic", "antiAir"], max: 4 },
    },
  },
  // LA RÉPONSE (ai/answer.js), idée de l'utilisateur : une formation des
  // sortes `kinds` note les ennemis qu'elle a vus et qu'aucun de ses
  // membres ne sait gérer, et cherche de quoi leur répondre.
  //   prefer  : ce que gagne une escorte qui répond à toute la valeur
  //             affrontée (1 : elle vaut le double), à proportion sinon ;
  //   extra   : les membres au-delà de la taille du modèle, pour une
  //             réponse seulement ;
  //   wait    : la part de la valeur affrontée sans réponse au-delà de
  //             laquelle elle se rallie au lieu de marcher (null : jamais) ;
  //   recruit : ce que cette part ajoute au trou que comble une recrue.
  answer: { play: true, kinds: ["capture", "destroy", "siege"], prefer: 1, extra: 1, wait: null, recruit: 1 },
  // LES DUOS (ai/squads.js) : de petits modèles de base mènent les captures
  // de zones ennemies défendues (doc/ai.md/"Les formations").
  //   play   : les jouer (faux : le partage ordinaire seul, pour le duel) ;
  //   per    : une percée au plus pour `per` unités de combat ;
  //   reach  : les tours au plus jusqu'à la zone, pour chacun ;
  //   alone  : un capteur peut-il partir seul vers une zone qu'on dispute ;
  //   keep   : un duo en route le reste, tant que l'opposition ne dépasse
  //            pas `drop` fois sa force ;
  //   fit    : l'opposition au plus, en fois sa force, pour le lancer ;
  //   sound  : un capteur à `vanguard.mend` d'intégrité ou moins n'en mène
  //            pas (faux : n'importe lequel) ;
  //   close  : les tours au plus entre le capteur et ses escortes, pour
  //            partir (null : sans limite) ;
  //   trio   : un duo débordé (l'opposition pèse plus que ses escortes sur
  //            place) recule et appelle un renfort à `help` tours au plus ;
  //            il renonce après `wait` tours d'appel (faux : il renonce
  //            aussitôt au-delà de `drop`) ;
  //   models : par modèle, les types admis à chaque place.
  squads: {
    play: true,
    per: 3,
    reach: 4,
    alone: true,
    keep: true,
    drop: 3,
    fit: 0.6,
    sound: true,
    close: 2,
    trio: true,
    wait: 3,
    help: 3,
    models: [
      [["tank_hunter"], ["anti_air_tank"]],
      [["light_tank", "heavy_tank", "war_machine"], ["anti_air_tank"]],
      [["light_tank", "heavy_tank", "war_machine"], ["tank_hunter"]],
      [["light_tank", "heavy_tank", "war_machine"], ["attack_helicopter"]],
      [["tank_hunter"], ["scout"]],
    ],
  },
  // L'AVANT-GARDE (ai/assign.js/vanguardOf) : pour prendre une zone
  // ennemie, les escortes devant, la tête qui capture derrière.
  //   play      : la jouer (faux : la tête et ses escortes de front, au pas
  //               du plus lent, comme avant, pour le duel) ;
  //   hold      : ce que doivent peser les escortes sur place, en fois les
  //               ennemis qui pourraient frapper la tête sur la zone, pour
  //               qu'elle y saute ;
  //   mend      : l'intégrité (au plus) où une escorte se retire se faire
  //               réparer, à `mendReach` tours au plus ;
  //   behind    : la tête ne frappe elle aussi que de derrière son escorte
  //               la plus avancée, sauf pour détruire sa cible (faux :
  //               d'où elle veut, comme avant) ;
  //   bear      : en ralliement, l'exposition, en fois sa valeur, au-delà de
  //               laquelle une escorte recule à l'abri.
  vanguard: { play: true, hold: 1, mend: 60, mendReach: 2, bear: 1, behind: true },
  // Le recrutement (ai/recruit.js).
  //   groups      : le TABLEAU GÉNÉRAL, chaque type d'unité recrutable dans
  //                 un groupe (son rôle dans l'armée). Un type absent de
  //                 tous les groupes n'est jamais recruté : `notYet` liste
  //                 ceux dont l'IA ne sait pas encore se servir (charger,
  //                 ravitailler), une vérification veut que chaque type du
  //                 contenu soit dans l'un ou dans l'autre. Un type peut
  //                 être de plusieurs groupes : il compte pour chacun à
  //                 parts égales dans la doctrine, y prend le plus fort
  //                 manque des siens (`bestGroup`), et une formation l'admet
  //                 par le mieux placé (les navires, tous du naval,
  //                 servent aussi leur rôle : le croiseur
  //                 l'antiaérien et la reconnaissance, le sous-marin la
  //                 reconnaissance, le cuirassé et le patrouilleur le tir
  //                 indirect). Le groupe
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
  //   saveDominance : et seulement si son besoin vaut au moins autant de
  //                 fois celui de la meilleure recrue payable tout de suite
  //                 (null : toujours) ; sinon, elle prend celle-ci. Le prix
  //                 freine ainsi les unités chères : l'ancienne IA
  //                 n'épargnait jamais ;
  //   quality     : la QUALITÉ, dans chaque rôle, la meilleure unité que la
  //                 faction a les moyens d'entretenir : l'adéquation d'un
  //                 type culmine pour un coût de `turns` tours de revenu (le
  //                 budget), à proportion de son coût en dessous, à la
  //                 puissance `beyond` du budget sur son coût au-dessus ; un
  //                 type perd `need` fois son écart au meilleur de son
  //                 groupe. L'armée progresse avec le revenu, et les unités
  //                 les plus chères ne viennent que dans l'aisance ;
  //   speed       : la VITESSE des capteurs : pour chacun, sa meilleure
  //                 capture neutre depuis sa zone, sa valeur divisée par
  //                 1 + `delay` fois ses tours de route au-delà de `grace`
  //                 (à portée de tous) ; il perd `need` fois ce qui lui
  //                 manque pour y arriver aussi vite que le plus rapide des
  //                 capteurs de la zone (0 : sans vitesse), à proportion du
  //                 manque de capteurs si `scarce`. Un motard pour les zones
  //                 lointaines, un commando quand l'eau est le plus court
  //                 chemin ;
  //   siege       : le SIÈGE : `need` fois le meilleur des sièges qui ne
  //                 tombent pas qu'une recrue du type ferait tomber une
  //                 fois arrivée, à `reach` tours au plus : sa valeur sur
  //                 `worth` (au plus 1), au rapport des forces, divisé par
  //                 1 + `delay` fois sa route au-delà du premier tour
  //                 (ai/recruit.js, 0 : sans siège). Éteint : en duel, les
  //                 spécialistes coûtent l'armée sans rapporter de zones
  //                 (doc/ai.md/"Le siège au recrutement") ;
  //   reserve     : la RÉSERVE : le premier choix d'une zone autre que celle
  //                 du premier choix de la faction, payable dans `saveTurns`
  //                 tours de revenu et au besoin d'au moins `share` fois le
  //                 premier, garde son prix s'il est dans les fonds, sinon
  //                 ce qui manquera après un tour de revenu ; les autres
  //                 zones ne dépensent que ce qui dépasse (null : sans
  //                 réserve). L'aéroport ou le port n'achètent plus avec
  //                 les restes de la base ;
  //   bestGroup   : la doctrine d'un type de plusieurs groupes est le plus
  //                 fort manque des siens (faux : la moyenne des leurs) ;
  //   saveForRole : pour épargner, une unité moins bonne du même groupe que
  //                 le premier choix ne compte pas comme recrue payable :
  //                 elle attend son tank lourd plutôt que d'acheter un tank
  //                 léger (faux : toute recrue payable compte) ;
  //   together    : la faction classe ensemble ce que proposent toutes ses
  //                 zones, et prend le meilleur achat où qu'il soit (faux :
  //                 zone par zone, de la plus proche de l'ennemi à la plus
  //                 lointaine, comme avant) ;
  //   perPrice    : le prix de référence de la riposte, multipliée par
  //                 perPrice ÷ le coût du type (null : sans le prix) : à
  //                 menace égale, le moins cher répond mieux ;
  //   fill        : ce que pèsent les trous des formations (toutes
  //                 ensemble : 1 au plus, avant ce poids), chacun divisé par
  //                 les tours de la recrue pour rejoindre sa tête ;
  //   garrison    : ce que pèse une garnison vide (ai/recruit.js/
  //                 vacanciesOf) pour une garde fixe ou une patrouille, à sa
  //                 note rapportée à `garrison.value`, divisée par les tours
  //                 de la recrue pour y arriver ;
  //   supply      : le besoin d'une unité de soutien (le génie, le groupe
  //                 `support`, sans part dans la doctrine : il ne se
  //                 recrute que pour ce besoin) : `need` × la part de
  //                 l'armée (en valeur) qui manque de munitions loin d'une
  //                 source (à `far` tours au moins, ou hors d'atteinte), en
  //                 comptant la part vide de chaque jauge ; divisé par 1 +
  //                 le nombre d'unités de ce type déjà là (l'ancienne IA le
  //                 divisait par deux dès la première) ;
  //   minNeed     : le besoin qu'un type doit dépasser pour être recruté
  //                 (null : aucun seuil, l'ancien comportement) ; sans
  //                 lui, chaque zone achète son meilleur type dès qu'elle
  //                 en a les fonds, même quand l'armée n'en veut pas ;
  //   fillKinds   : les sortes de formations que le recrutement comble. La
  //                 garde aussi, depuis qu'elle préfère la base au tir
  //                 indirect : avant, elle aspirait les recrues vers une
  //                 armée retranchée d'artillerie (duels, doc/ai.md).
  recruit: {
    groups: {
      capture: ["infantry", "grenadier", "biker", "commando"],
      recon: ["scout", "cruiser", "submarine"],
      basic: ["light_tank", "heavy_tank", "war_machine", "tank_hunter"],
      indirect: ["artillery", "rocket_launcher", "battleship", "patrol_boat"],
      antiAir: ["anti_air_tank", "missile_launcher", "cruiser"],
      air: ["attack_helicopter", "interceptor", "fighter", "bomber", "seaplane"],
      naval: ["corvette", "patrol_boat", "cruiser", "destroyer", "submarine", "battleship"],
      support: ["engineer"],
    },
    notYet: ["landing_craft", "transport_helicopter", "tugboat", "carrier"],
    basic: { need: 0.2, turns: 5 },
    doctrine: { capture: 0.25, recon: 0.05, basic: 0.35, indirect: 0.1, antiAir: 0.05, air: 0.1, naval: 0.1, support: 0 },
    specialize: 0.5,
    variety: 0.5,
    capture: 0.5,
    capturers: 4,
    saveTurns: 2,
    fill: 1,
    fillKinds: ["alert", "capture", "defend", "destroy"],
    garrison: 0.5,
    supply: { need: 3, far: 2 },
    minNeed: 0,
    perPrice: 1000,
    saveDominance: 2,
    together: true,
    quality: { need: 0.6, turns: 1.5, beyond: 2 },
    speed: { need: 0.5, delay: 0.3, grace: 2, scarce: true },
    siege: { need: 0, reach: 8, delay: 0.3, worth: 700 },
    reserve: { share: 0.5 },
    saveForRole: true,
    bestGroup: true,
    // Le minimum d'une zone qui ne recrute rien (ai/recruit.js/recruitTurn) :
    // l'unité qui capture la moins chère ; "patient" sans retarder
    // l'épargne ni entamer la réserve, "always" même alors, null jamais.
    floor: "always",
  },
  // Laisser libres les zones qui recrutent (ai/clear.js) : aucune unité n'y
  // finit son tour, même si c'est un but, sauf à sec sans autre source, ou en
  // bouclier. Faux : sauf si c'est un but, comme avant (pour le duel).
  clearZones: true,
  // Finir une capture commencée (ai/assign.js/planOf) : seule l'alerte rouge
  // en retire l'unité. Faux : elle rentre chaque tour dans le partage, comme
  // avant (pour le duel).
  keepCapturing: true,
  // L'abri (ai/move.js). `slack` : les points de mouvement de chemin en plus
  // qu'une unité accepte pour finir moins exposée ; `hidden` : ce qui reste
  // de son exposition sur une case où elle peut se cacher ; `hideBonus` : ce
  // qu'une telle case ajoute à son couvert, pour choisir à égalité ;
  // `repairBelow` : l'intégrité à partir de laquelle (au plus) une unité
  // va se faire réparer sur une zone libre à sa portée ; `seize` : une unité
  // qui capture et peut atteindre sa zone y va, même sous le feu (faux : elle
  // peut rester à l'abri à `slack` points d'elle, comme avant, pour le duel).
  shelter: { slack: 2, hidden: 0.25, hideBonus: 20, repairBelow: 60, seize: true },
  // Le réapprovisionnement (ai/supply.js). `low` : la part de sa jauge de
  // munitions (au plus) où une unité se réapprovisionne en passant, si une
  // source est à sa portée ce tour-ci ; à sec et sans arme secondaire, elle
  // y va même loin. `recruitDelay` : les tours qu'ajoute à une source une
  // zone à elle qui recrute (l'occuper prive la faction d'une recrue), quand
  // `clearZones` est faux ; sinon, elle ne sert qu'en dernier recours.
  // `enabled` : faux, l'IA ignore ses munitions (le duel s'en sert pour
  // mesurer ce que le réapprovisionnement apporte).
  // Une unité de soutien (le génie) sert l'unité de la meilleure valeur ×
  // urgence ÷ tours : l'urgence vaut `follow` (pleine, la suivre) plus
  // `urgency` × la part de la jauge qui manque. Elle ne finit pas où les
  // ennemis qui peuvent la frapper au prochain tour pèsent plus de
  // `exposure` fois sa valeur (ai/attack.js/exposureAt, l'abri).
  supply: { enabled: true, low: 0.2, recruitDelay: 2, follow: 0.2, urgency: 3, exposure: 1 },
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
  // Le poids de chaque sorte d'objectif (ai/objectives.js) : la note y est
  // multipliée. 1 partout : ce que les postures font varier. L'alerte et
  // l'alerte rouge n'en ont pas, elles passent toujours devant.
  weights: { capture: 1, defend: 1, destroy: 1, siege: 1 },
  // Le siège (ai/objectives.js/siegeObjectives, ai/turn.js) : raser une
  // zone ennemie, la laisser à 0, pour en priver son propriétaire.
  //   play   : les sièges sont-ils des objectifs joués ? Faux : le journal
  //            seul les dit (pour le duel) ;
  //   strike : un tir d'une unité d'une formation de siège sur sa zone vaut
  //            `strike` fois la valeur de la zone, à proportion des dégâts
  //            sur 100 ;
  //   raze   : un tir qui rase une zone ce tour-ci, de n'importe quelle
  //            unité, vaut `raze` fois sa valeur ;
  //   open   : un tir qui permet à mon unité qui capture la zone d'en
  //            achever la capture ce tour-ci vaut `open` fois sa valeur.
  // Hors de ces trois cas, une unité ne tire pas sur une zone : la
  // réparation effacerait ses dégâts.
  siege: { play: true, strike: 1, raze: 1, open: 1 },
  // La CAPTURE DISCRÈTE (ai/objectives.js/sneakObjectives) : un capteur qui
  // va prendre, en marge, une zone que l'ennemi ne garde pas, par un chemin
  // où il ne peut pas l'intercepter.
  //   play    : la jouer (sinon, au journal seulement) ;
  //   reach   : les tours de route au plus jusqu'à la zone ;
  //   falloff : un ennemi qui peut l'intercepter compte pour sa valeur
  //             divisée par ses tours pour le frapper, à cette puissance ;
  //   safety  : la sûreté qu'il faut pour partir ;
  //   keep    : celle qu'il faut pour continuer, une fois parti (plus
  //             basse : il ne renonce pas au premier ennemi aperçu) ;
  //   max     : les expéditions à la fois, au plus ;
  //   margin  : le territoire (ai/perception.js/depthOf) qu'il faut à une
  //             zone neutre pour être visée en douce : plus près de
  //             l'ennemi que de moi ; les autres, la capture ordinaire les
  //             prend.
  sneak: { play: true, reach: 8, falloff: 1, safety: 0.5, keep: 0.25, max: 1, margin: 0.5 },
  // Les FRONTS (ai/fronts.js) : un secteur est TENU quand aucune de mes
  // zones n'y est menacée, que rien ne m'y a frappé depuis `calm` tours, et
  // que mes échanges n'y sont pas sous `exchange` (ce que j'inflige sur ce
  // que je perds, sur les `window` derniers tours).
  // `far` : une unité envoyée à plus de TUNING.horizon tours compte dans le
  // surplus (sinon, seules celles en soutien ou sans rôle).
  front: { window: 5, calm: 3, exchange: 1, far: true },
  // L'AXE (ai/fronts.js/axisOf) : la zone ennemie où pousser, que le
  // surplus des secteurs tenus atteint d'ici `reach` tours ; `ratio` : ce
  // qu'il faut y rassembler, en fois sa défense, pour y aller ; `keep` : l'axe
  // du tour précédent reste tant que sa note fait au moins cette part de la
  // meilleure.
  // `stage` : à combien de tours de la zone on rassemble, et ce qui compte
  // pour rassemblé ; `play` : la poussée se joue (ai/fronts.js/pushOf).
  // Éteinte : jouée, elle perd ses unités sans rien prendre (doc/ai.md/"La
  // poussée"). L'axe reste au journal.
  axis: { play: false, reach: 6, ratio: 1, keep: 0.8, stage: 2 },
  // Le CAPTEUR OPPORTUNISTE (ai/assign.js/planOf), idée de l'utilisateur :
  // un capteur vital nulle part ailleurs suit une formation qui avance, et
  // s'en détache pour prendre une zone que son avance a laissée sûre.
  //   play   : le jouer ;
  //   follow : les sortes de formations qu'il suit, en marche ;
  //   leash  : les tours au plus jusqu'à la tête de celle qu'il suit ;
  //   reach  : les tours au plus jusqu'à une occasion ;
  //   safety : la sûreté qu'il faut pour la saisir (ai/objectives.js/
  //            seizeOf, comme la capture discrète), keep pour continuer ;
  //   max    : les opportunistes à la fois, au plus.
  opportunist: { play: true, follow: ["destroy", "siege"], leash: 4, reach: 2, safety: 0.5, keep: 0.25, max: 2 },
  // SAISIR AU PASSAGE (ai/snatch.js), idée de l'utilisateur : un capteur
  // lâche son objectif pour une zone à sa portée ce tour-ci, si elle est
  // assez sûre (`safety`, de 0 à 1). `phantom` : dans le brouillard, la
  // valeur ennemie supposée autour d'une zone ennemie, à proportion des
  // cases à `around` pas qu'elle ne voit pas.
  snatch: { play: true, safety: 0.5, phantom: 600, around: 4 },
  // Les postures (ai/posture.js), choisies à chaque tour d'après la
  // situation :
  //   force    : le nom d'une posture à tenir quoi qu'il arrive, ou null
  //              (pour le duel, le journal, un scénario) ;
  //   hold     : les tours qu'une posture tient au moins avant d'en changer
  //              (sauf pour se mettre en défense : le danger n'attend pas) ;
  //   standing : la part de la faction, de 0 à 1, entre sa force et celle
  //              des ennemis connus, et entre la valeur de ses zones et
  //              celle des leurs : en dessous de `behind`, la défense ; au
  //              dessus de `ahead`, l'attaque. `enter` pour y entrer,
  //              `leave` pour en sortir (l'écart évite de changer d'avis
  //              d'un tour sur l'autre) ;
  //   expansion: la part de la valeur des zones qui est neutre et à portée
  //              de ses unités : au moins `enter` pour s'étendre, sous
  //              `leave` pour cesser ;
  //   cornered : acculée, la défense extrême, comme l'ancienne IA : après
  //              `after` tours, une force ennemie connue d'au moins `enter`
  //              fois la sienne ; elle en sort sous `leave` fois ;
  //   effects  : ce que chaque posture fait aux réglages, des FACTEURS
  //              posés le temps du tour sur les valeurs du même chemin
  //              (ai/tuning.js/withFactors). La posture équilibrée n'en a
  //              aucun : c'est le réglage de ce fichier.
  posture: {
    force: null,
    hold: 3,
    behind: { enter: 0.43, leave: 0.47 },
    ahead: { enter: 0.57, leave: 0.53 },
    expansion: { enter: 0.3, leave: 0.15 },
    cornered: { after: 8, enter: 3, leave: 2 },
    effects: {
      // S'étendre : les captures d'abord, même loin, à formations légères,
      // peu de garnisons ; recruter de quoi capturer et éclairer.
      expansion: {
        weights: { capture: 1.5, destroy: 0.7 },
        territory: 0.5,
        formations: { ratio: 0.75 },
        garrison: { share: 0.5 },
        recruit: { doctrine: { capture: 1.6, recon: 1.5 }, capturers: 1.5 },
      },
      // Attaquer : détruire et prendre chez l'ennemi, l'opposition décourage
      // moins ; des formations de destruction plus fournies, moins de
      // garnisons ; recruter de quoi percer.
      aggressive: {
        weights: { capture: 1.2, defend: 0.8, destroy: 1.4 },
        territory: 0.6,
        opposition: 0.6,
        formations: { templates: { destroy: { max: 1.25 } } },
        garrison: { share: 0.75 },
        recruit: { doctrine: { basic: 1.3, indirect: 1.3, capture: 0.8 } },
      },
      // Se défendre : garder, sauver ses zones, prendre seulement près de
      // chez soi ; de plus fortes formations, plus à l'abri, plus de
      // garnisons ; recruter des contres.
      defensive: {
        weights: { capture: 0.7, defend: 1.5, destroy: 0.9 },
        territory: 1.6,
        alert: { priority: 1.25 },
        formations: { ratio: 1.3 },
        shelter: { slack: 1.5 },
        garrison: { share: 1.5 },
        recruit: { specialize: 1.4 },
      },
      // Acculée : tout autour de la base, plus aucune capture lointaine,
      // l'alerte rouge plus tôt et de plus loin, deux fois plus de garnisons.
      cornered: {
        weights: { capture: 0.4, defend: 2, destroy: 0.8 },
        territory: 2,
        alert: { priority: 1.5 },
        red: { horizon: 1.5, reach: 5 / 3 },
        formations: { ratio: 1.3 },
        shelter: { slack: 1.5 },
        garrison: { share: 2 },
        recruit: { specialize: 1.4, capturers: 0.5 },
      },
    },
  },
  // Le TEMPÉRAMENT (ai/temper.js) : le style d'une faction, tenu toute la
  // partie, quatre axes à deux pôles et un milieu neutre (null). Chaque
  // pôle est une table de FACTEURS, comme une posture, posés SOUS les
  // postures (ai/posture.js) : ils pèsent aussi sur leurs seuils.
  // Jamais un pôle qui mise sur une famille d'unités qu'une carte peut ne
  // pas avoir (l'air, la mer).
  //   risk    : prudent (`cautious`) : plus d'abri, l'opposition décourage
  //             plus, de plus fortes formations, en défense plus tôt, à
  //             l'attaque plus tard ; téméraire (`bold`), l'inverse ;
  //   target  : conquérant (`conqueror`) : les zones d'abord ; chasseur
  //             (`hunter`) : les unités d'abord ;
  //   footing : gardien (`warden`) : plus de garnisons, et plus loin, une
  //             alerte plus vive, prendre près de chez soi ; aventurier
  //             (`adventurer`) : peu de garnisons, aller loin ;
  //   pace    : méthodique (`methodical`) : attendre la formation au
  //             complet, peu de traînards ;
  //             impétueux (`impetuous`) : partir avec ce qu'on a, des
  //             postures qui changent vite.
  // Les PROFILS (config/tempers.js) : les pôles de chacun, l'axe absent
  // neutre. L'état de partie garde le profil de chaque faction.
  profiles: {
    balanced: {},
    // Aventurier plutôt que téméraire, il s'étendait trop loin et perdait
    // nettement en duel (1 victoire contre 5).
    conqueror: { risk: "bold", target: "conqueror", pace: "impetuous" },
    predator: { risk: "bold", target: "hunter", pace: "impetuous" },
    strategist: { target: "hunter", footing: "warden", pace: "methodical" },
    bastion: { risk: "cautious", footing: "warden", pace: "methodical" },
  },
  // Ce qui l'emporte sur le profil de la faction (le duel, un essai) :
  // `profile` un autre profil, et chaque axe un pôle ; null : rien.
  temper: { profile: null, risk: null, target: null, footing: null, pace: null },
  tempers: {
    risk: {
      // Plus fort (opposition 1,3, formations 1,25, seuils 1,1 et 1,05),
      // elle perdait nettement en duel : trop lente à conclure.
      cautious: {
        shelter: { slack: 1.5 },
        opposition: 1.15,
        formations: { ratio: 1.1 },
        posture: { behind: { enter: 1.05, leave: 1.05 }, ahead: { enter: 1.03, leave: 1.03 } },
      },
      bold: {
        shelter: { slack: 0.5 },
        opposition: 0.7,
        formations: { ratio: 0.8 },
        posture: { behind: { enter: 0.9, leave: 0.9 }, ahead: { enter: 0.95, leave: 0.95 } },
      },
    },
    target: {
      conqueror: { weights: { capture: 1.3, destroy: 0.8 }, recruit: { doctrine: { capture: 1.2 } } },
      hunter: { weights: { capture: 0.8, destroy: 1.3 }, recruit: { doctrine: { capture: 0.85 } } },
    },
    footing: {
      // Plus fort (garnisons ×1,5, profondeur ×0,7, territoire ×1,3, alerte
      // ×1,2 et de ×1,25 plus loin), il faisait perdre nettement le
      // stratège et le bastion en duel.
      warden: { garrison: { share: 1.25, depth: 0.85 }, territory: 1.15, alert: { priority: 1.1, depth: 1.1 } },
      adventurer: { garrison: { share: 0.6 }, territory: 0.7, alert: { priority: 0.85 } },
    },
    pace: {
      // Des postures tenues plus longtemps (4 tours) la faisaient perdre
      // nettement en duel : lente à passer à l'attaque quand l'occasion
      // vient.
      methodical: { formations: { patience: 5 / 3, straggler: 0.5 } },
      impetuous: { formations: { patience: 1 / 3, straggler: 1.5 }, posture: { hold: 2 / 3 } },
    },
  },
};

// Joue `play()` avec les réglages multipliés par `factors` (un objet du
// même dessin que TUNING, des nombres aux feuilles), puis remet ceux d'avant,
// même sur une erreur. L'IA lit TUNING à chaque geste, jamais une copie :
// c'est ainsi qu'une posture (ou le duel, tools/ai-duel.js) pèse sur tout
// un tour sans qu'aucun module ne la connaisse. -> ce que rend `play()`.
export function withFactors(factors, play) {
  const saved = [];
  const walk = (node, target) => {
    for (const [key, factor] of Object.entries(node)) {
      if (typeof factor === "number") {
        saved.push({ target, key, value: target[key] });
        target[key] *= factor;
      } else walk(factor, target[key]);
    }
  };
  try {
    walk(factors, TUNING);
    return play();
  } finally {
    for (const { target, key, value } of saved.reverse()) target[key] = value;
  }
}

// Les effets des postures doivent viser des réglages qui existent, et qui
// sont des nombres : sinon le module ne se charge pas (échouer au
// chargement, jamais en silence).
function checkFactors(node, target, path) {
  for (const [key, factor] of Object.entries(node)) {
    const here = `${path}.${key}`;
    if (!Object.hasOwn(target ?? {}, key)) throw new Error(`ai/tuning.js : l'effet ${here} vise un réglage qui n'existe pas.`);
    if (typeof factor === "number") {
      if (typeof target[key] !== "number" || !Number.isFinite(factor) || factor <= 0) throw new Error(`ai/tuning.js : l'effet ${here} doit être un facteur strictement positif sur un nombre.`);
    } else if (factor === null || typeof factor !== "object") throw new Error(`ai/tuning.js : l'effet ${here} doit être un nombre ou un objet.`);
    else checkFactors(factor, target[key], here);
  }
}
for (const [name, effects] of Object.entries(TUNING.posture.effects)) checkFactors(effects, TUNING, `posture.effects.${name}`);
for (const [axis, poles] of Object.entries(TUNING.tempers)) {
  for (const [pole, effects] of Object.entries(poles)) checkFactors(effects, TUNING, `tempers.${axis}.${pole}`);
}
