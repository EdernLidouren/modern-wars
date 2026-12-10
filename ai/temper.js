// LE TEMPÉRAMENT — le style d'une faction de l'ordinateur, tenu toute la
// partie (doc/ai.md/"Le tempérament") : prudent ou téméraire, conquérant
// ou chasseur, gardien ou aventurier, méthodique ou impétueux, neutre sur
// chaque axe qui n'a pas de pôle. Comme une posture (ai/posture.js), il ne
// joue rien lui-même : ses pôles sont des FACTEURS posés sur les réglages
// (ai/tuning.js/tempers, withFactors), mais toute la partie, et SOUS les
// postures, dont ils déplacent aussi les seuils.
// Une faction a un PROFIL (son champ `temper` dans l'état, config/
// tempers.js), qui réunit des pôles qui vont ensemble (ai/tuning.js/
// profiles) : le bastion est prudent, gardien et méthodique.

import { TUNING } from "./tuning.js";
import { TEMPERS } from "../config/tempers.js";

// Les axes, dans l'ordre où le journal les dit.
export const AXES = ["risk", "target", "footing", "pace"];

// Le tempérament que joue la faction `factionId` de `state` :
// { profile, <axe>: pôle ou null }. Son profil, sauf si TUNING.temper en
// impose un autre ; puis chaque axe que TUNING.temper impose. Un profil ou
// un pôle inconnu lève une erreur claire : jamais un tempérament à moitié
// posé.
export function temperOf(state, factionId) {
  const faction = state.factions.find((entry) => entry.id === factionId);
  const profile = TUNING.temper.profile ?? faction?.temper ?? TEMPERS.fallback;
  if (!Object.hasOwn(TUNING.profiles, profile)) throw new Error(`ai/temper.js : le profil ${profile} n'existe pas (${Object.keys(TUNING.profiles).join(", ")}).`);
  const temper = { profile };
  for (const axis of AXES) {
    const pole = TUNING.temper[axis] ?? TUNING.profiles[profile][axis] ?? null;
    if (pole !== null && !Object.hasOwn(TUNING.tempers[axis], pole)) throw new Error(`ai/temper.js : le tempérament ${axis}=${pole} n'existe pas (${Object.keys(TUNING.tempers[axis]).join(", ")}).`);
    temper[axis] = pole;
  }
  return temper;
}

// Les facteurs d'un tempérament (temperOf) : ceux de ses pôles, multipliés
// entre eux là où deux pôles touchent le même réglage.
export function temperFactors(temper) {
  const merge = (into, from) => {
    for (const [key, factor] of Object.entries(from)) {
      if (typeof factor === "number") into[key] = (into[key] ?? 1) * factor;
      else merge((into[key] ??= {}), factor);
    }
    return into;
  };
  return AXES.reduce((factors, axis) => (temper[axis] === null ? factors : merge(factors, TUNING.tempers[axis][temper[axis]])), {});
}

// Chaque profil de config/tempers.js a ses pôles ici, et rien d'autre : un
// profil, chacun de ses axes connu, chacun de ses pôles aussi. Sinon le
// module ne se charge pas (échouer au chargement, jamais en silence).
for (const profile of TEMPERS.profiles) {
  if (!Object.hasOwn(TUNING.profiles, profile)) throw new Error(`ai/tuning.js : le profil ${profile} (config/tempers.js) n'a pas ses pôles dans profiles.`);
}
for (const [profile, poles] of Object.entries(TUNING.profiles)) {
  if (!TEMPERS.profiles.includes(profile)) throw new Error(`ai/tuning.js : le profil ${profile} n'est pas dans config/tempers.js.`);
  for (const [axis, pole] of Object.entries(poles)) {
    if (!AXES.includes(axis) || !Object.hasOwn(TUNING.tempers[axis], pole)) throw new Error(`ai/tuning.js : le profil ${profile} a un pôle inconnu, ${axis}=${pole}.`);
  }
}
