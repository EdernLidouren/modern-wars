// LES PRÉSENCES — les boucles des unités qui entourent le curseur (un moteur,
// un rotor) : ce qui se trouve sur la case et tout près, sans avoir à y aller
// (doc/audio.md/"Les présences"). Elles doublent l'annonce et l'icône de la
// case (view/cell-icons.js), ne les remplacent jamais.
//
// Deux étages :
//   - presencesAround : d'après l'état et le curseur, les voix qui DEVRAIENT
//     sonner, leur volume et leur côté. Pure, vérifiée au terminal
//     (core/checks/presences.check.js) ;
//   - makePresences : les voix elles-mêmes, qui glissent vers ce but.
// Rien à prévenir quand une unité bouge, meurt ou apparaît : le but se
// recalcule dès que l'état ou le curseur a changé.
//
// Quel type a une boucle, et laquelle : config/sounds.js/units. Un fichier
// absent se tait, sans gêner le jeu (tools/missing-sounds.js).

import { createPositionedSound, preloadOneShot } from "../lib/audio.js";
import { hasAsset, resolveAsset, assetKeyMembers } from "../lib/assets.js";
import { clamp } from "../lib/math.js";
import { visibleUnits } from "../core/visibility.js";
import { SOUNDS } from "../config/sounds.js";
import { presencesVolumeFactor, followVolumes } from "./audio-volumes.js";

// La clé de pool du manifeste d'une boucle d'unité (config/sounds.js/units).
export const unitLoopKey = (name) => `assets/sounds/units/loops/${name}`;

// Les voix qui devraient sonner autour de `cursor`, la plus forte d'abord :
// [{ id, sound, level, pan, rate }]. `id` reste le même tant que c'est la même
// voix, d'une case à l'autre ; `level` de 0 à 1, avant le volume du joueur.
// Seulement les unités que VOIT la faction qui joue : une unité cachée que
// l'on entendrait serait trahie.
export function presencesAround(state, content, cursor, settings = SOUNDS.presences, sounds = SOUNDS.units) {
  const heard = [];
  for (const unit of visibleUnits(state, content, state.currentFaction)) {
    const sound = sounds[unit.type]?.presence;
    const level = settings.levels[Math.abs(unit.x - cursor.x) + Math.abs(unit.y - cursor.y)];
    if (!sound || !level) continue;
    const pan = clamp((unit.x - cursor.x) * settings.panPerColumn, -1, 1);
    heard.push({ id: `unit:${unit.id}`, sound, level, pan, rate: detunedRate(unit.id, settings.detune) });
  }
  const voices = settings.mergeSameSound ? mergeBySound(heard) : heard;
  // Le tri est stable : à volume égal, l'ordre des unités, donc toujours les
  // mêmes voix gardées pour la même case.
  return voices.sort((a, b) => b.level - a.level).slice(0, settings.maxVoices);
}

// Une seule voix par son : au volume de l'unité la plus proche, et à sa
// position (la moyenne, si plusieurs sont à la même distance). Les plus
// lointaines n'y comptent pas : celle de la case du curseur s'entendrait
// décalée, alors qu'on est dessus.
function mergeBySound(heard) {
  const groups = new Map();
  for (const voice of heard) groups.set(voice.sound, [...(groups.get(voice.sound) ?? []), voice]);
  return [...groups].map(([sound, voices]) => {
    const level = Math.max(...voices.map((voice) => voice.level));
    const nearest = voices.filter((voice) => voice.level === level);
    const pan = nearest.reduce((sum, voice) => sum + voice.pan, 0) / nearest.length;
    return { id: `sound:${sound}`, sound, level, pan, rate: 1 };
  });
}

// La vitesse propre à une unité, toujours la même, entre 1 - detune et
// 1 + detune. Le nombre d'or étale les numéros voisins loin l'un de l'autre :
// deux unités produites à la suite ne sonnent jamais presque pareil.
function detunedRate(unitId, detune) {
  const spread = (unitId * 0.618034) % 1;
  return 1 + (spread * 2 - 1) * detune;
}

// Avance de `step` au plus vers `target`, et l'atteint exactement.
const approach = (value, target, step) => (Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step);

// Les voix d'un écran de partie. Ne plante jamais : sans son, le jeu reste
// jouable.
export function makePresences({ content }) {
  // id de voix -> { handle, playing, level, pan, target }. Une voix
  // qui s'éloigne est mise en PAUSE et gardée : revenue, elle reprend où elle
  // en était, au lieu de redonner l'attaque de sa boucle à chaque passage.
  const voices = new Map();
  // Ce que suivent les voix : recalculé quand l'un des deux a changé. Des
  // comparaisons d'identité suffisent, l'état et le curseur sont remplacés,
  // jamais modifiés.
  let followed = { state: null, cursor: null };

  // Décodées d'avance : une boucle lue à froid entrerait en retard.
  for (const sound of new Set(Object.values(SOUNDS.units).map(({ presence }) => presence))) {
    if (sound) for (const path of assetKeyMembers(unitLoopKey(sound))) preloadOneShot(path);
  }

  const applyVoice = (voice) => voice.handle.update(voice.pan, voice.level * presencesVolumeFactor());

  // Le joueur règle le volume : les voix en cours le suivent, même sous un
  // menu, où l'écran de partie ne reçoit plus de frame.
  const forgetVolumes = followVolumes(() => {
    for (const voice of voices.values()) if (voice.playing) applyVoice(voice);
  });

  function setTargets(wanted) {
    for (const voice of voices.values()) voice.target = null;
    for (const { id, sound, level, pan, rate } of wanted) {
      if (!hasAsset(unitLoopKey(sound))) continue;
      const voice = voices.get(id);
      if (!voice) {
        const handle = createPositionedSound(resolveAsset(unitLoopKey(sound)), { rate, cacheKey: id });
        // Elle naît déjà à sa place : seul son volume monte.
        voices.set(id, { handle, playing: true, level: 0, pan, target: { level, pan } });
        continue;
      }
      voice.target = { level, pan };
      if (!voice.playing) {
        voice.playing = true;
        voice.pan = pan;
        voice.handle.resume();
      }
    }
  }

  // Tout se tait. Les voix sont gardées, arrêtées : une frame qui suivrait de
  // près les relancerait sans qu'un arrêt en fondu les coupe après coup.
  function silence() {
    for (const voice of voices.values()) {
      voice.handle.stop(voice.playing ? SOUNDS.presences.fadeOutMs : 0);
      Object.assign(voice, { playing: false, level: 0, target: null });
    }
    followed = { state: null, cursor: null };
  }

  return {
    // À chaque frame de l'écran de partie : suit l'état et le curseur, et
    // rapproche chaque voix de son but.
    onFrame(deltaMs, state, cursor) {
      try {
        if (state !== followed.state || cursor !== followed.cursor) {
          followed = { state, cursor };
          setTargets(presencesAround(state, content, cursor));
        }
        const step = deltaMs / SOUNDS.presences.glideMs;
        for (const voice of voices.values()) {
          if (!voice.playing) continue;
          // Une voix qui se tait ne change plus de côté en partant.
          const { level, pan } = voice.target ?? { level: 0, pan: voice.pan };
          if (voice.level !== level || voice.pan !== pan) {
            voice.level = approach(voice.level, level, step);
            voice.pan = approach(voice.pan, pan, step);
            applyVoice(voice);
          }
          if (!voice.target && voice.level === 0) {
            voice.playing = false;
            voice.handle.pause();
          }
        }
      } catch (error) {
        console.warn(`présences indisponibles : ${error.message}`);
      }
    },

    // Tout se tait, jusqu'à la prochaine frame de l'écran : ce que le joueur
    // précédent avait autour de son curseur ne s'entend pas pendant qu'il
    // passe la main.
    silence,

    // L'écran de partie se ferme : plus rien à suivre.
    close() {
      silence();
      forgetVolumes();
    },
  };
}
