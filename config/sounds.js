// VALEURS DES SONS DU JEU : ce qui se règle à l'oreille (doc/audio.md), changé
// ici sans toucher au code. Un objet pur, sans import (CLAUDE.md/"Conventions
// de code", réglages hors du code). Les volumes s'appliquent par-dessus ceux
// que le joueur a choisis (Options > Audio).

// LE REMOUS d'un navire qui s'arrête : l'eau qu'il a poussée enfle une dernière
// fois, puis retombe (view/movements.js/washAt).
//   peak   : sa force, 1 pour autant d'eau qu'à pleine vitesse ;
//   leadMs : de combien il commence avant l'arrivée, pendant que le navire
//            ralentit. Plus court, le creux avant le remous est plus profond ;
//   riseMs : le temps d'enfler ;
//   fallMs : le temps de retomber.
const SHIP_WASH = { peak: 0.8, leadMs: 350, riseMs: 600, fallMs: 1000 };

export const SOUNDS = {
  // Les icônes sonores de la case du curseur (view/cell-icons.js).
  icons: {
    // Le fondu qui coupe l'icône précédente quand le curseur change de case,
    // en ms : assez long pour ne pas claquer, assez court pour ne pas baver
    // sur la suivante.
    fadeOutMs: 30,
    // Une case dans le brouillard s'entend à travers un mur : moins fort
    // (facteur de volume) et sans ses aigus (passe-bas, en Hz ; plus bas,
    // plus étouffé, jamais sous 300).
    fog: { volume: 0.6, lowpassHz: 700 },
  },
  // L'ESPACE : comment on entend ce qui sonne sur la carte, présences et
  // déplacements, d'après sa place autour du curseur (view/spatial.js).
  space: {
    // Le décalage à gauche ou à droite par colonne d'écart (1 : tout d'un
    // côté).
    panPerColumn: 0.45,
    // LA PROFONDEUR : ce que la stéréo ne dit pas, le nord et le sud, par le
    // timbre. Une fréquence par rangée d'écart (0 : la rangée du curseur, le
    // son intact), la dernière valant au-delà. Les deux bouts du spectre, parce
    // que les moteurs les plus graves n'ont pas d'aigus à étouffer, et les
    // plus aigus peu de graves à retirer.
    // Au sud, derrière soi : étouffé, sans ses aigus (passe-bas ; plus bas,
    // plus sourd, jamais sous 300).
    southLowpassHz: [20000, 2000, 1400],
    // Au nord, devant soi, au loin : aminci, sans ses graves (passe-haut ;
    // plus haut, plus mince).
    northHighpassHz: [20, 120, 180],
    // L'ÉCOUTE GLISSE vers le curseur au lieu d'y sauter : le temps de
    // rejoindre sa case (à 95 %), en ms. Plus court, plus nerveux ; plus long,
    // plus coulé, mais à la traîne quand les flèches s'enchaînent vite.
    glideMs: 220,
    // Le plus long trajet qui glisse, en cases : une flèche (1) et un saut de
    // Ctrl+flèche (5, config/interface.js/cursorJump). Au-delà (Tab vers une
    // unité lointaine), traverser la carte en un éclair n'apprendrait rien :
    // l'écoute se pose directement à l'arrivée.
    maxGlideCells: 5,
    // Le temps d'un changement que rien ne fait glisser (une unité détruite,
    // repérée, une écoute posée ailleurs), du silence au plein volume, en ms :
    // juste de quoi ne pas claquer.
    fadeMs: 80,
    // Le fondu quand tout doit se taire (fin de partie, écran de passage).
    fadeOutMs: 80,
  },
  // Ce qui vaut pour la boucle d'une unité, à l'arrêt comme en route
  // (view/unit-sounds.js).
  loops: {
    // L'écart de vitesse (donc de hauteur) entre les unités au même son, 0.04
    // pour 4 % de part et d'autre : deux copies identiques jouées ensemble ne
    // feraient qu'un seul son, plus fort.
    detune: 0.04,
    // LA DÉRIVE des appareils aériens, par locomotion : ils ne tiennent pas en
    // place, le son tourne autour de leur case. Une locomotion absente d'ici
    // ne bouge pas.
    //   radius : jusqu'où, en cases, dans chaque sens. Sous 0.5, l'appareil
    //            reste toujours plus près de sa case que d'une autre ;
    //   turnMs : la durée d'un tour, à peu près (chacun a la sienne) ;
    //   pitch  : de combien la hauteur varie, 0.02 pour 2 % de part et
    //            d'autre.
    drift: {
      // Un avion décrit de larges cercles irréguliers.
      plane: { radius: 0.4, turnMs: 8000, pitch: 0.025 },
      // Un hélicoptère en vol stationnaire flotte à peine.
      helicopter: { radius: 0.15, turnMs: 5000, pitch: 0.01 },
    },
  },
  // Les présences : les boucles des unités autour du curseur
  // (view/presences.js).
  presences: {
    // Le volume selon la distance en cases (0 : la case du curseur), comptée
    // comme un déplacement ; entre deux, il se fond de l'un à l'autre. Sa
    // longueur EST la portée : une case plus loin, silence.
    levels: [1, 0.5, 0.25],
    // Combien de voix au plus, les plus fortes d'abord. 13 cases sont à
    // portée : à 12, presque jamais de limite. À baisser si c'est confus.
    maxVoices: 12,
  },
  // Les déplacements : l'animation d'une unité en route (view/movements.js).
  movements: {
    // Le volume selon la distance, comme celui des présences, mais de plus
    // loin : un déplacement traverse la carte, on doit l'entendre venir.
    levels: [1, 0.8, 0.62, 0.48, 0.36, 0.26, 0.17, 0.09],
    // Le temps d'un déplacement COMPLET, en ms, hors rampes, le même pour
    // toutes : une unité à 9 points file (155 ms par case), une unité à 4 se
    // traîne (350).
    fullMoveMs: 1400,
    // Le temps d'atteindre la pleine vitesse, et celui de s'arrêter, en ms.
    rampMs: 400,
    // Ce que la vitesse fait du moteur, par locomotion :
    //   restRate   : sa hauteur à l'arrêt, au départ et à l'arrivée (1 : celle
    //                de sa présence, qu'il quitte et qu'il retrouve) ;
    //   cruiseRate : sa hauteur à pleine vitesse ;
    //   fullMoveMs, rampMs : son allure à lui, à la place de celle ci-dessus ;
    //   wash       : le remous à l'arrivée, voir plus bas.
    // Son volume à l'arrêt ne se règle pas : c'est celui de sa présence, ou le
    // silence. Toute locomotion dont un type a une boucle de déplacement a sa
    // ligne.
    profiles: {
      vehicle: { restRate: 1, cruiseRate: 1.35 },
      tank: { restRate: 1, cruiseRate: 1.25 },
      // Un rotor ou un réacteur change à peine de régime.
      helicopter: { restRate: 1, cruiseRate: 1.06 },
      plane: { restRate: 1, cruiseRate: 1.12 },
      // Un navire est lourd : il met du temps à partir, à traverser, à
      // s'arrêter.
      ship: { restRate: 0.85, cruiseRate: 1.05, fullMoveMs: 2600, rampMs: 700, wash: SHIP_WASH },
      submarine: { restRate: 0.85, cruiseRate: 1.05, fullMoveMs: 2600, rampMs: 700, wash: SHIP_WASH },
    },
  },
  // Les boucles de chaque type d'unité, deux usages indépendants :
  //   presence : ce qu'on entend quand l'unité est près du curseur ;
  //   move     : ce qu'on entend quand elle se déplace.
  // La valeur est un nom de fichier sans son numéro, dans
  // assets/sounds/units/loops/ ; plusieurs types peuvent partager le même.
  // Un usage absent est un silence VOULU. Chaque type du jeu a sa ligne, même
  // vide (core/checks/soundscape.check.js) : un oubli ne se tait pas en
  // silence. Un fichier absent ne gêne pas le jeu (tools/missing-sounds.js).
  units: {
    infantry: {},
    grenadier: {},
    commando: {},
    biker: { presence: "biker", move: "biker" },
    scout: { presence: "scout", move: "scout" },
    tank_hunter: { presence: "tank_hunter", move: "tank_hunter" },
    rocket_launcher: { presence: "rocket_launcher", move: "rocket_launcher" },
    missile_launcher: { presence: "rocket_launcher", move: "rocket_launcher" },
    artillery: { presence: "artillery", move: "artillery" },
    engineer: { presence: "artillery", move: "artillery" },
    anti_air_tank: { presence: "light_tank", move: "light_tank" },
    light_tank: { presence: "light_tank", move: "light_tank" },
    heavy_tank: { presence: "heavy_tank", move: "heavy_tank" },
    war_machine: { presence: "war_machine", move: "war_machine" },
    transport_helicopter: { presence: "transport_helicopter", move: "transport_helicopter" },
    attack_helicopter: { presence: "attack_helicopter", move: "attack_helicopter" },
    interceptor: { presence: "interceptor", move: "interceptor" },
    fighter: { presence: "fighter", move: "fighter" },
    bomber: { presence: "bomber", move: "bomber" },
    seaplane: { presence: "seaplane", move: "seaplane" },
    // Les navires ne s'entendent qu'en se déplaçant : leurs icônes les
    // distinguent mieux qu'un bruit de moteur commun.
    patrol_boat: { move: "light_ship" },
    corvette: { move: "light_ship" },
    tugboat: { move: "heavy_ship" },
    landing_craft: { move: "heavy_ship" },
    destroyer: { move: "heavy_ship" },
    cruiser: { move: "heavy_ship" },
    battleship: { move: "heavy_ship" },
    carrier: { move: "heavy_ship" },
    submarine: { move: "submarine" },
  },
};
