// RÈGLES RÉGLABLES (doc/rules.md/"Règles réglables") : les règles qui ne se
// confirmeront qu'en jouant, chacune une valeur, changée ici sans toucher au
// code des règles. Un objet pur, sans import : le core le LIT comme une
// donnée (CLAUDE.md/"Architecture"), et ses vérifications passent leurs
// propres valeurs pour éprouver chaque règle dans les deux sens.

export const RULES = {
  // Une zone ennemie bloque la TRAVERSÉE des unités de surface qui ne
  // capturent pas (doc/rules.md/"Empilement et traversée"). Désactivée, elle
  // se traverse ; l'arrêt dessus reste réservé aux unités qui capturent.
  enemyZonesBlock: true,
};
