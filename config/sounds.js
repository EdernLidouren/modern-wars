// VALEURS DES SONS DU JEU : ce qui se règle à l'oreille (doc/audio.md), changé
// ici sans toucher au code. Un objet pur, sans import (CLAUDE.md/"Conventions
// de code", réglages hors du code). Les volumes s'appliquent par-dessus ceux
// que le joueur a choisis (Options > Audio).

// LE SILLAGE d'un navire en route : le bruit de l'eau, par-dessus son moteur. À
// l'arrivée, l'eau qu'il a poussée le rattrape : un petit pic, puis le silence
// (view/movements.js/wakeLevelAt).
//   cruiseLevel : son volume à pleine vitesse ;
//   surgeLevel  : celui du pic, atteint quand le navire s'arrête (1 au plus) ;
//   fallMs      : le temps de s'éteindre ensuite ;
//   restRate, cruiseRate : sa hauteur au départ et quand il s'éteint, et à
//                 pleine vitesse.
const SHIP_WAKE = { cruiseLevel: 0.7, surgeLevel: 1, fallMs: 1000, restRate: 0.85, cruiseRate: 1.05 };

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
    // Ce que la vitesse fait d'une unité, par locomotion :
    //   cruiseRate  : la hauteur de son moteur à pleine vitesse (1 : celle de
    //                 l'arrêt) ;
    //   cruiseLevel : son volume à pleine vitesse (1 : le plein volume des
    //                 déplacements) ;
    //   fullMoveMs, rampMs : son allure à elle, à la place de celle ci-dessus ;
    //   wake        : le sillage, pour les types qui en ont un.
    // À l'arrêt, rien à régler : hauteur et volume de sa présence. Toute
    // locomotion dont un type a un son a sa ligne.
    profiles: {
      vehicle: { cruiseRate: 1.35, cruiseLevel: 1 },
      tank: { cruiseRate: 1.25, cruiseLevel: 1 },
      // Un rotor ou un réacteur change à peine de régime.
      helicopter: { cruiseRate: 1.06, cruiseLevel: 1 },
      plane: { cruiseRate: 1.12, cruiseLevel: 1 },
      // Un navire est lourd : il met du temps à partir, à traverser, à
      // s'arrêter. Son moteur laisse la place à l'eau.
      ship: { cruiseRate: 1.15, cruiseLevel: 0.8, fullMoveMs: 2600, rampMs: 700, wake: SHIP_WAKE },
      submarine: { cruiseRate: 1.15, cruiseLevel: 0.8, fullMoveMs: 2600, rampMs: 700, wake: SHIP_WAKE },
      // À pied, plus lent qu'un véhicule : les pas ne se bousculent pas.
      infantry: { fullMoveMs: 2100, rampMs: 300 },
      amphibious: { fullMoveMs: 2100, rampMs: 300 },
    },
  },
  // LES PAS des unités à pied (view/movements.js/stepsTaken) : un son bref
  // par pas, tiré au hasard dans le jeu du sol, jamais deux fois le même de
  // suite. Les jeux : assets/sounds/units/footsteps/<nom>_1.ogg, _2...
  footsteps: {
    // Combien de pas par case. Ils suivent la vitesse : espacés au départ et à
    // l'arrêt, serrés en route.
    perCell: 3,
    // Le volume des pas, par-dessus celui des déplacements.
    gain: 1,
    // L'écart de hauteur (0.04 pour 4 % de part et d'autre) et de volume
    // (0.1 pour 10 %) d'un pas à l'autre, tiré au hasard : deux pas ne sont
    // jamais tout à fait pareils.
    pitchSpread: 0.04,
    gainSpread: 0.1,
    // Le jeu de chaque sol : la zone de la case s'il y en a une, sinon son
    // terrain, sinon `fallback`. Un jeu sans fichier passe aussi à `fallback`.
    zones: {},
    terrains: {
      plain: "grass_walk",
      forest: "grass_walk",
      scorched_earth: "dirt_walk",
      wasteland: "dirt_walk",
      mountain: "rock_walk",
      ruins: "rock_walk",
      beach: "sand_walk",
      swamp: "mud_walk",
      river: "shallow_water_walk",
      // Le commando nage.
      sea: "swim",
      mist: "swim",
      reef: "swim",
    },
    fallback: "boots_walk",
    // Les jeux qui ont leur propre allure ou leur remplaçant :
    //   perCell : à la place de celui ci-dessus ;
    //   standIn : le jeu joué tant que celui-ci n'a pas de fichier, et
    //             standInRate, sa vitesse de lecture (plus grave sous 1).
    gaits: {
      // Une brasse est plus ample qu'un pas.
      swim: { perCell: 1.5, standIn: "shallow_water_walk", standInRate: 0.8 },
    },
  },
  // Les boucles de chaque type d'unité :
  //   engine : son moteur, dans assets/sounds/units/loops/. On l'entend près
  //            du curseur (sa présence) et, plus vif, quand elle se déplace ;
  //   wake   : son sillage, dans assets/sounds/units/moves/. Par-dessus le
  //            moteur, en route seulement ;
  //   steps  : true pour une unité à pied, dont on entend les pas (voir
  //            footsteps plus haut).
  // La valeur est un nom de fichier sans son numéro ; plusieurs types peuvent
  // partager le même. Une boucle absente est un silence VOULU. Chaque type du
  // jeu a sa ligne, même vide (core/checks/soundscape.check.js) : un oubli ne
  // se tait pas en silence. Un fichier absent ne gêne pas le jeu
  // (tools/missing-sounds.js).
  units: {
    infantry: { steps: true },
    grenadier: { steps: true },
    commando: { steps: true },
    biker: { engine: "biker" },
    scout: { engine: "scout" },
    tank_hunter: { engine: "tank_hunter" },
    rocket_launcher: { engine: "rocket_launcher" },
    missile_launcher: { engine: "rocket_launcher" },
    artillery: { engine: "artillery" },
    engineer: { engine: "artillery" },
    anti_air_tank: { engine: "light_tank" },
    light_tank: { engine: "light_tank" },
    heavy_tank: { engine: "heavy_tank" },
    war_machine: { engine: "war_machine" },
    transport_helicopter: { engine: "transport_helicopter" },
    attack_helicopter: { engine: "attack_helicopter" },
    interceptor: { engine: "interceptor" },
    fighter: { engine: "fighter" },
    bomber: { engine: "bomber" },
    seaplane: { engine: "seaplane" },
    patrol_boat: { engine: "corvette", wake: "light_ship" },
    corvette: { engine: "corvette", wake: "light_ship" },
    tugboat: { engine: "landing_craft", wake: "heavy_ship" },
    landing_craft: { engine: "landing_craft", wake: "heavy_ship" },
    destroyer: { engine: "cruiser", wake: "heavy_ship" },
    cruiser: { engine: "cruiser", wake: "heavy_ship" },
    battleship: { engine: "battle_ship", wake: "heavy_ship" },
    carrier: { engine: "battle_ship", wake: "heavy_ship" },
    submarine: { engine: "submarine", wake: "submarine" },
  },
};
