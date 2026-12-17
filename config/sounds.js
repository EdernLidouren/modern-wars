// VALEURS DES SONS DU JEU : ce qui se règle à l'oreille (doc/audio.md), changé
// ici sans toucher au code. Un objet pur, sans import (CLAUDE.md/"Conventions
// de code", réglages hors du code). Les volumes s'appliquent par-dessus ceux
// que le joueur a choisis (Options > Audio).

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
  // Les présences : les boucles des unités autour du curseur
  // (view/presences.js).
  presences: {
    // Le volume selon la distance en cases (0 : la case du curseur), comptée
    // comme un déplacement. Sa longueur EST la portée : au-delà, silence.
    levels: [1, 0.5, 0.25],
    // Le décalage à gauche ou à droite par colonne d'écart (1 : tout d'un
    // côté).
    panPerColumn: 0.45,
    // Combien de voix au plus, les plus fortes d'abord.
    maxVoices: 3,
    // Vrai : les unités au même son partagent UNE voix, au volume et à
    // la place de la plus proche (entre elles, si plusieurs sont à la même
    // distance). Faux : une voix par unité, chacune à sa place. À comparer à l'oreille.
    mergeSameSound: true,
    // Sans partage, l'écart de vitesse (donc de hauteur) entre deux unités au
    // même son, 0.04 pour 4 % de part et d'autre : deux copies identiques
    // jouées ensemble ne feraient qu'un seul son, plus fort.
    detune: 0.04,
    // Le temps de passer du silence au plein volume, ou d'un côté à l'autre,
    // en ms.
    glideMs: 150,
    // Le fondu quand tout doit se taire (fin de partie, écran de passage).
    fadeOutMs: 80,
  },
  // Les boucles de chaque type d'unité, deux usages indépendants :
  //   presence : ce qu'on entend quand l'unité est près du curseur ;
  //   move     : ce qu'on entend quand elle se déplace (pas encore joué).
  // La valeur est un nom de fichier sans son numéro, dans
  // assets/sounds/units/loops/ ; plusieurs types peuvent partager le même.
  // Un usage absent est un silence VOULU. Chaque type du jeu a sa ligne, même
  // vide (core/checks/presences.check.js) : un oubli ne se tait pas en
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
