// LES ICÔNES SONORES — le son bref qui dit QUI occupe la case où le curseur
// vient d'arriver, avant que le lecteur d'écran ait fini de la nommer
// (doc/audio.md/"Les icônes sonores"). Elles doublent l'annonce, ne la
// remplacent jamais.
//
// Une icône par type d'unité et par type de zone, jamais par terrain : un
// son veut dire « il y a quelque chose ici ». Son fichier porte l'identifiant
// du type (assets/sounds/units/icons/<type>, assets/sounds/zones/icons/<type>) :
// déposer le fichier et régénérer le manifeste suffit, rien à déclarer ici.
//
// Un type SANS fichier se tait, sans avertir : c'est permis, et parfois voulu
// (les appareils aériens). Ce qui manque se lit au terminal, avec
// tools/missing-sounds.js.

import { playTrackedOneShot, preloadOneShot } from "../lib/audio.js";
import { hasAsset, resolveAsset, assetKeyMembers } from "../lib/assets.js";
import { SOUNDS } from "../config/sounds.js";
import { iconsVolumeFactor } from "./audio-volumes.js";
import { unitAt, knownZoneAt, inSight } from "./game-texts.js";

// Les clés de pool du manifeste.
export const unitIconKey = (type) => `assets/sounds/units/icons/${type}`;
export const zoneIconKey = (type) => `assets/sounds/zones/icons/${type}`;

// L'icône de la case (x, y) telle que la faction qui joue la voit, ou null
// s'il n'y a rien à signaler. -> { key, fogged }.
// Une unité passe avant la zone qu'elle occupe, MÊME si son type n'a pas
// d'icône : entendre la ville sous un chasseur ferait croire la ville libre.
// Une unité dans le brouillard ne se voit pas (core/visibility.js) : elle n'a
// donc pas d'icône non plus, qui trahirait sa présence. Seule une zone, dont
// le joueur connaît toujours la place, s'entend à travers le brouillard.
export function iconAt(state, content, x, y) {
  const unit = unitAt(state, content, x, y);
  if (unit) return { key: unitIconKey(unit.type), fogged: false };
  const zone = knownZoneAt(state, x, y);
  if (zone) return { key: zoneIconKey(zone.type), fogged: !inSight(state, content, x, y) };
  return null;
}

// La voix des icônes : une seule à la fois, celle de la dernière case. Passer
// à la case suivante coupe la précédente, qu'elle ait ou non sa propre icône.
// Centrée : le curseur EST le point d'écoute.
export function makeCellIcons({ content }) {
  let playing = null;

  // Décodées d'avance : la première lecture d'un son, à froid, arriverait en
  // retard sur la touche. Sans manifeste (pas encore chargé), rien à
  // précharger, elles se chargeront à leur première lecture.
  for (const key of [...Object.keys(content.units).map(unitIconKey), ...Object.keys(content.zones).map(zoneIconKey)]) {
    for (const path of assetKeyMembers(key)) preloadOneShot(path);
  }

  return {
    // Le curseur vient d'arriver en (x, y). Ne plante jamais : sans son, le
    // jeu reste jouable.
    play(state, x, y) {
      try {
        playing?.stop(SOUNDS.icons.fadeOutMs);
        playing = null;
        const volume = iconsVolumeFactor();
        const icon = iconAt(state, content, x, y);
        if (volume === 0 || !icon || !hasAsset(icon.key)) return;
        const { fog } = SOUNDS.icons;
        playing = playTrackedOneShot(resolveAsset(icon.key), icon.fogged ? { volume: volume * fog.volume, lowpassHz: fog.lowpassHz } : { volume });
      } catch (error) {
        console.warn(`icône sonore indisponible : ${error.message}`);
      }
    },
  };
}
