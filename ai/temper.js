// LE TEMPÉRAMENT — le style d'une faction de l'ordinateur, tenu toute la
// partie (doc/ai.md/"Le tempérament") : prudent ou téméraire, conquérant
// ou chasseur, gardien ou aventurier, méthodique ou impétueux, neutre sur
// chaque axe qui n'a pas de pôle. Comme une posture (ai/posture.js), il ne
// joue rien lui-même : ses pôles sont des FACTEURS posés sur les réglages
// (ai/tuning.js/tempers, withFactors), mais toute la partie, et SOUS les
// postures, dont ils déplacent aussi les seuils.

import { TUNING } from "./tuning.js";

// Les axes, dans l'ordre où le journal les dit.
export const AXES = ["risk", "target", "footing", "pace"];

// Le tempérament joué (TUNING.temper) : { <axe>: pôle ou null }. Un pôle
// inconnu lève une erreur claire : jamais un tempérament à moitié posé.
export function temperOf() {
  const temper = {};
  for (const axis of AXES) {
    const pole = TUNING.temper[axis] ?? null;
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
