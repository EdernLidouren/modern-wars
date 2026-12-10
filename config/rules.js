// RÈGLES RÉGLABLES (doc/rules.md/"Règles réglables") et VALEURS DES RÈGLES :
// ce qui ne se confirmera qu'en jouant, chaque règle ou montant une valeur,
// changée ici sans toucher au code des règles. Un objet pur, sans import : le core le LIT comme une
// donnée (CLAUDE.md/"Architecture"), et ses vérifications passent leurs
// propres valeurs pour éprouver chaque règle dans les deux sens.

export const RULES = {
  // Une zone ennemie bloque la TRAVERSÉE des unités de surface qui ne
  // capturent pas (doc/rules.md/"Empilement et traversée"). Désactivée, elle
  // se traverse ; l'arrêt dessus reste réservé aux unités qui capturent.
  enemyZonesBlock: true,
  // Les fonds de guerre touchés par une faction au début de chacun de ses
  // tours, en plus de la production de ses zones (doc/rules.md/
  // "Déroulement d'un tour") : la valeur par défaut d'une partie neuve, que
  // sa configuration peut changer dans `baseIncomeRange` (min, max, et le
  // pas du curseur). La partie garde la sienne dans son état.
  baseIncome: 100,
  baseIncomeRange: { min: 0, max: 500, step: 50 },
  // Le plafond des fonds de guerre d'une faction : ce qui le dépasserait est
  // perdu.
  maxFunds: 3000,
  // Réparation (doc/rules.md/"Réparation et réapprovisionnement") : les
  // points d'intégrité rendus en début de tour, par tranches ; chaque
  // tranche, même incomplète, coûte ce pourcentage du coût de recrutement
  // d'une unité (arrondi au-dessus), ou le coût de réparation propre d'une
  // zone.
  repairAmount: 20,
  repairStep: 10,
  repairStepCostPercent: 10,
  // Les niveaux d'une unité (doc/rules.md/"Niveaux et expérience") : un par
  // niveau, à partir de 0, le dernier étant le maximum. Chacun donne ses
  // bonus globaux d'attaque et de défense, en pourcentages, qui REMPLACENT
  // ceux du niveau d'avant. Monter du niveau n demande n + 1 neutralisations.
  levels: [
    { attack: 0, defense: 0 },
    { attack: 5, defense: 0 },
    { attack: 10, defense: 0 },
    { attack: 20, defense: 20 },
  ],
};
