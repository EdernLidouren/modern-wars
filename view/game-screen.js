// L'ÉCRAN DE PARTIE — la carte parcourue au curseur, les actions d'une unité,
// le choix d'une destination ou d'une cible, les tours qui s'enchaînent entre
// factions jouées sur le même clavier, jusqu'à la victoire. Un écran écrit à la main sur le contrat de
// lib/screens.js ({ onEnter, onExit, onKeyDown, helpSections }), plus animateSound, appelé par main.js.
//
// Aucune règle de jeu ici : ce que l'unité peut faire, où elle peut aller, ce
// qu'une attaque donnerait et ce que donne un geste viennent du core
// (core/turn.js, core/movement.js, core/combat.js, core/capture.js).
// L'écran appelle la transaction, pose l'état rendu (setSession) et annonce
// d'après ce qu'elle a FAIT.
//
// Deux MODES, chacun ses tables de touches (view/input.js) :
//   map    : explorer. Les flèches déplacent le curseur, qui dit l'unité de
//            la case (son intégrité si elle est abîmée, son statut si elle est
//            de la faction qui joue et a déjà servi), le terrain et la
//            coordonnée. Entrée sur une unité de la
//            faction qui joue ouvre le menu de ses actions ; sur une unité qui
//            n'a plus rien à faire, le dit ; ailleurs, ne fait rien (le son
//            de refus, sans annonce). Passer sur une de ses unités qui ne peut plus agir
//            joue le son de refus : l'information arrive même en parcourant vite
//            la carte. Virgule et deux-points désignent l'unité en attente
//            précédente ou suivante, sans bouger le curseur, et point-virgule
//            y amène le curseur ; Maj+F finit le tour ; Échap ouvre le menu
//            pause.
//   viser  : choisir une case, un mode par sorte de cible (AIMS), chacun sa
//            table : la destination d'un déplacement (`target` : chaque case
//            dit son coût, « sur place » pour la case de départ, ou « hors de
//            portée » avec le son de refus), la cible d'une attaque (`attack` :
//            chaque cible valide dit la prévision du combat ; toute autre
//            case « hors de portée » ou « cible invalide », avec le son de
//            refus), ou où débarquer (`unload`). Tab ouvre la liste des choix
//            valides quand le mode en a une. Entrée choisit, Échap annule.
// Les flèches (table `cursor`) et les informations (table `info`) sont les
// mêmes dans tous les modes, résolues avant la table du mode.
//
// VICTOIRE : quand une attaque ou une capture laisse une seule équipe en
// jeu, un menu le dit, et sa seule entrée ramène au menu principal.
//
// PASSAGE DU CLAVIER : sous le brouillard, quand plusieurs factions encore en
// jeu se jouent au clavier, un tour commence par un écran de passage (« Au
// tour de la faction verte », une seule entrée, « Commencer le tour ») : rien
// de ce que voit la faction ne se dit avant Entrée, le temps que le joueur
// précédent passe la main. Aussi à l'entrée en jeu (nouvelle partie, partie
// reprise) : personne ne sait qui est au clavier.
//
// FIN DU TOUR (Maj+F, ou le menu pause) : s'il reste des unités en attente
// (ni fini ni passé leur tour), un menu les liste, chacune y menant le
// curseur, avec « Confirmer la fin de tour » en bas ; la préférence
// endTurnReview (Options > Partie) le saute.
//
// Ce que l'écran garde (`ui`) est de la PRÉSENTATION, jamais sauvegardé : la
// position du curseur, le mode, l'unité qui vise et ce qu'elle vise. Au début
// d'un tour, le curseur reste où il était, ou va sur la première unité en
// attente si le joueur l'a choisi (préférence turnStartCursor). À l'entrée en
// jeu ou quand la partie est remplacée (import), sans position à garder, il
// part du coin A - 1, ou de cette première unité.
import { announce, joinSentences } from "../lib/announce.js";
import { resolveAction } from "../lib/input.js";
import { pushScreen, popScreen, activeScreen } from "../lib/screens.js";
import { makeMenuScreen, announceMenuLine } from "../lib/menu.js";
import { t, nameRef } from "../data/i18n/index.js";
import { unitById, incomeOf, areAllied, zoneAt } from "../core/game.js";
import { RULES } from "../config/rules.js";
import { WEAPON_SLOTS } from "../core/content.js";
import { bonusCategories } from "../core/bonuses.js";
import { INTERFACE } from "../config/interface.js";
import { reachableCells } from "../core/movement.js";
import { forecast, attackTargets, attackableZones, zoneForecast, inWeaponRange } from "../core/combat.js";
import { captureForecast } from "../core/capture.js";
import { recruitOptions } from "../core/recruit.js";
import { moveUnit, passUnit, attackUnit, attackZone, captureZone, recruitUnit, embarkUnit, unloadUnit, launchUnit, fireFlare, deployUnit, endTurn, availableActions, unitsAbleToAct, unitsWithSomethingToDo, zonesWithSomethingToDo, passZone, zonePassed } from "../core/turn.js";
import { embarkTargets, unloadOptions, launchOptions } from "../core/transport.js";
import { flareTargets } from "../core/flares.js";
import { deployOptions } from "../core/deploy.js";
import { HEADER_KINDS } from "../core/history.js";
import { saveGame } from "./save-storage.js";
import { CURSOR_BINDINGS, MAP_BINDINGS, TARGET_BINDINGS, ATTACK_BINDINGS, UNLOAD_BINDINGS, INFO_BINDINGS, SCANNER_BINDINGS, RADAR_BINDINGS, THREAT_BINDINGS } from "./input.js";
import { makeThreatView } from "./threats.js";
import { makeGeography } from "./geography.js";
import { overviewLines } from "./overview.js";
import { visibleUnits } from "../core/visibility.js";
import { makeRadar, RADAR_TARGETS } from "./radar.js";
import { unitSheet, typeSheet, groundSheet } from "./sheets.js";
import { makeScanner } from "./scanner.js";
import { makeHeadingMenuScreen } from "./heading-menu.js";
import { playMenuSound } from "./menu-sounds.js";
import { makeCellIcons } from "./cell-icons.js";
import { makeSoundscape } from "./soundscape.js";
import { openConfirmation } from "./menus/confirmation.js";
import { playComputerTurns, aiJournal } from "../ai/index.js";
import { isDebugEnabled } from "../config/debug.js";
import { unitName, numbered, coordinateOf, unitAt, unitProgress, withIntegrity, zoneName, knownZoneAt, inSight, groundText, cellText, byReadingOrder, withSentence, pref } from "./game-texts.js";
import { factionInfo, integrityInfo, ammoInfo, visionInfo, movementInfo, levelInfo, weaponsInfo, subjectBonuses, subjectName, againstName, signed, bonusInfo } from "./info-texts.js";
import { journalOf, historyText, historyCell, hasHistoryEvents } from "./history-text.js";

// Les déplacements du curseur : [dx, dy, cases]. Un saut (Ctrl+flèche) va de
// INTERFACE.cursorJump cases, arrêté au bord de la carte.
const MOVES = {
  up: [0, -1, 1],
  down: [0, 1, 1],
  left: [-1, 0, 1],
  right: [1, 0, 1],
  jumpUp: [0, -1, INTERFACE.cursorJump],
  jumpDown: [0, 1, INTERFACE.cursorJump],
  jumpLeft: [-1, 0, INTERFACE.cursorJump],
  jumpRight: [1, 0, INTERFACE.cursorJump],
};

// --- Textes du tour ----------------------------------------------------------
//
// Les noms, la case, les informations et l'historique se disent ailleurs
// (view/game-texts.js, view/info-texts.js, view/history-text.js) ; restent ici
// les textes du déroulé d'un tour.

// Le son de chaque façon dont un déplacement s'achève (core/turn.js/
// moveUnit, `stop`), pour qu'on la reconnaisse avant le message.
// Interruption, embuscade et blocage empruntent pour l'instant des sons
// d'interface (doc/audio.md/"Sons à fournir").
const STOP_SOUNDS = { arrived: "select", interrupted: "block", ambushed: "refusal", blocked: "cancel" };

// Ce qui attend un ordre de la faction qui joue, mêlé dans l'ordre de
// lecture : celui du cycle (Tab, virgule, deux-points) et du menu de fin de
// tour.
//   - ses unités en attente qui ont quelque chose à faire (core/turn.js/
//     unitsWithSomethingToDo) : une unité qui n'a plus que « Passer le tour »
//     n'y figure pas, sa case dit « rien à faire » ;
//   - ses zones qui peuvent recruter et n'ont pas passé leur tour
//     (zonesWithSomethingToDo).
// Une unité se reconnaît à son id ; une zone n'en a pas (isWaitingZone).
function waitingItems(state, content) {
  return byReadingOrder([...unitsWithSomethingToDo(state, content), ...zonesWithSomethingToDo(state, content)]);
}

// Un élément de waitingItems est-il une zone ?
function isWaitingZone(item) {
  return !Object.hasOwn(item, "id");
}

// Les dégâts reçus par une unité, pour le compte rendu d'une attaque :
// « tank léger vert : 70 % à 25 % », ou « ..., hors de combat ».
function damageParams(unit, { before, after }) {
  return { unit: unitName(unit), before, after, destroyed: after === 0 ? "yes" : "no" };
}

// « Faction verte éliminée. », une phrase par faction qui vient de perdre,
// dans l'ordre de jeu ; null s'il n'y en a pas.
function defeatsText(factionIds) {
  return factionIds.map((id) => t("game.defeated", { faction: t(`faction.${id}.name`) })).reduce(withSentence, null);
}

// Une unité de la faction qui joue qui ne peut plus agir (finie ou passée).
function isSpentOwnUnit(state, unit) {
  return unit !== null && unit.faction === state.currentFaction && !unitsAbleToAct(state).some((other) => other.id === unit.id);
}

// Faut-il un écran de passage au début du tour ? Sous le brouillard, et
// seulement si plusieurs factions encore en jeu sont pilotées au clavier :
// un joueur ne doit pas entendre ce que voit l'autre. Contre l'ordinateur,
// le seul joueur humain n'a personne à qui cacher quoi que ce soit.
function needsHandover(state) {
  return state.fog && state.factions.filter((faction) => !faction.defeated && faction.controller === "human").length > 1;
}

// « Tour 2, faction verte, joueur. »
function turnText(state) {
  const faction = state.factions.find((f) => f.id === state.currentFaction);
  return t("game.turn_start", { turn: state.turn, faction: t(`faction.${faction.id}.name`), controller: faction.controller });
}

// Ce que le début du tour de la faction qui joue a réparé et réapprovisionné
// (core/upkeep.js), d'après son journal, où ces évènements suivent l'en-tête
// de son tour : « 2 réparations, coût 120. 1 réapprovisionnement. », ou null
// s'il n'y a rien eu. Dit avec l'annonce du tour qui commence.
const UPKEEP_KINDS = ["repair", "zoneRepair", "resupply"];

function upkeepText(state) {
  const journal = journalOf(state);
  const start = journal.findLastIndex((event) => event.kind === "turn" && event.faction === state.currentFaction);
  const upkeep = [];
  for (const event of journal.slice(start + 1)) {
    if (!UPKEEP_KINDS.includes(event.kind)) break;
    upkeep.push(event);
  }
  const repairs = upkeep.filter((event) => event.kind !== "resupply");
  const resupplies = upkeep.length - repairs.length;
  const cost = repairs.reduce((sum, event) => sum + event.cost, 0);
  const repairText = repairs.length > 0 ? t("game.upkeep.repairs", { count: repairs.length, cost }) : null;
  return withSentence(repairText, resupplies > 0 ? t("game.upkeep.resupplies", { count: resupplies }) : null);
}

// Le tour qui commence : son annonce, puis ce que son début a réparé et
// réapprovisionné.
function turnStartText(state) {
  return withSentence(turnText(state), upkeepText(state));
}

// « Fonds de guerre 1200 sur 3000 : +250 en début de tour. » Ceux de la
// faction qui joue : le clavier est le sien. L'estimation est ce que
// rapporteraient ses zones actuelles (core/game.js/incomeOf), sans le
// plafond : le joueur entend ce qu'il perdrait à rester au maximum.
function fundsText(state, content) {
  const faction = state.factions.find((f) => f.id === state.currentFaction);
  return t("game.funds", { funds: faction.funds, max: RULES.maxFunds, income: incomeOf(state, content, faction.id) });
}


// Ce que disent les touches d'information (table `info`, view/input.js) sur la
// case (x, y) : l'unité que la faction qui joue y voit, et la zone. Chaque
// fonction rend le texte, ou null quand l'information n'a pas de sens ici (pas
// d'unité pour les munitions...) : la touche joue alors le son de refus seul,
// comme Entrée sur une case sans rien à faire (doc/interface.md).

const OPENED_SCREEN = Symbol("opened-screen");

// --- L'écran -------------------------------------------------------------------

// `content` : le contenu du jeu (data/content/), passé au core.
// `getSession()` / `setSession(state)` : la partie, possédée par main.js.
// `openPause({ requestEndTurn })` : ouvre le menu pause par-dessus, avec de
// quoi y finir le tour (view/menus/pause-menu.js).
// `endGame()` : quitte la partie gagnée, vers le menu principal.
export function makeGameScreen({ content, getSession, setSession, openPause, endGame }) {
  // La présentation, jamais sauvegardée (voir l'en-tête).
  //   game   : le dernier état posé ou vu par cet écran. Un état différent à
  //            l'entrée veut dire que la partie a été remplacée sous lui
  //            (import) : tout se recalcule.
  //   target : en mode « viser », sinon null :
  //            { kind: "move", unitId, cells } (les cases accessibles,
  //            core/movement.js), { kind: "attack", unitId, targetIds,
  //            zoneCells } (les unités et les cases des zones attaquables,
  //            core/combat.js), ou { kind:
  //            "unload", unitId, cargoId, cells } (le transport, l'unité à
  //            débarquer et ses cases, core/transport.js/unloadOptions), ou
  //            { kind: "launch", unitId, cargoId, cells } (le transport,
  //            l'unité qui décolle et ses destinations, core/transport.js/
  //            launchOptions), { kind: "flare", unitId, cells } (l'unité
  //            qui tire une fusée éclairante, et où, core/flares.js/
  //            flareTargets), ou { kind: "deploy", unitId, unitType, cells }
  //            (l'unité qui déploie, le type déployé et ses cases,
  //            core/deploy.js/deployOptions).
  // `cursors` : la case où chaque faction a laissé le curseur à la fin de son
  // tour, et `cursorOwner` celle à qui est le curseur actuel. Chacune
  // retrouve le sien : sous le brouillard, le curseur laissé par l'une
  // trahirait à l'autre où était son unité.
  // `picked` : l'unité en attente que virgule et deux-points ont désignée
  // ({ faction, id, x, y }, sa case quand elle l'a été), où point-virgule
  // amène le curseur ; null en début de tour. Elle peut avoir agi depuis :
  // sa case sert alors de repère pour la suivante.
  const ui = { game: null, cursor: { x: 0, y: 0 }, cursors: {}, cursorOwner: null, target: null, picked: null };

  // Phrase dite UNE fois avant l'annonce d'entrée, puis oubliée : le
  // résultat d'un geste fait depuis un menu qui vient de se refermer, qui
  // serait sinon écrasé par la réannonce de l'écran (doc/accessibility.md/
  // "Parler").
  let notice = null;
  // Ce que fait l'écran à son prochain retour au sommet, AU LIEU de redire
  // la case : le geste choisi dans un menu de choix qui vient de se
  // refermer (voir onBonusAction). null : le retour ordinaire.
  let onReturn = null;
  // Le début d'un tour reste à annoncer, à la prochaine entrée.
  let turnPending = true;
  // Le tour dont l'écran de passage a déjà été franchi (« tour:faction »),
  // pour ne l'ouvrir qu'une fois par tour : refermé, il révèle l'écran, qui
  // annonce alors le tour.
  let handedOver = null;
  // L'historique s'ouvrira de lui-même à la prochaine entrée : un tour
  // vient de commencer, et il y a de quoi lire (préférence
  // historyAtTurnStart).
  let historyPending = false;
  // Le nombre d'entrées de l'écran (onEnter) : revealSelf s'arrête dès que
  // l'écran a été révélé, même s'il vient d'ouvrir l'historique par-dessus.
  let enterCount = 0;
  // Les icônes sonores de la case du curseur (view/cell-icons.js).
  const cellIcons = makeCellIcons({ content });
  // Ce qui sonne autour du curseur (view/soundscape.js) : les présences des
  // unités suivent l'état et le curseur d'elles-mêmes, à chaque frame
  // (animateSound) ; seul un geste qui DÉPLACE une unité lui dit son trajet
  // (soundscape.move), après avoir posé l'état.
  const soundscape = makeSoundscape({ content });
  // Le scanner (view/scanner.js) : il repère, puis pose le curseur comme une
  // flèche le ferait.
  // La géographie (view/geography.js) : l'analyse de la carte, en cache, mise
  // en phrases ; le scanner y lit sa catégorie géographie.
  const geography = makeGeography({ content });
  const scanner = makeScanner({
    content,
    getCursor: () => ui.cursor,
    placeCursor: (state, x, y) => moveCursor(state, x, y),
    geographyOf: (state) => geography.surveyEntries(state),
  });
  // Le radar (view/radar.js) : ce qui entoure le curseur ; ses deux menus
  // sont ceux de l'écran.
  // La vision tactique (view/threats.js) : son sujet, l'unité qui vise,
  // sinon l'unité désignée encore là (Tab, virgule, deux-points).
  const threatView = makeThreatView({
    content,
    subjectOf: (state) => {
      // En visant où débarquer ou décoller : l'unité qui part, pas le
      // transport.
      if (ui.target?.kind === "unload" || ui.target?.kind === "launch") return unitById(state, ui.target.unitId)?.cargo.find((carried) => carried.id === ui.target.cargoId) ?? null;
      if (ui.target) return unitById(state, ui.target.unitId);
      if (!ui.picked || ui.picked.faction !== state.currentFaction) return null;
      return unitById(state, ui.picked.id) ?? null;
    },
  });
  const radar = makeRadar({ content, getCursor: () => ui.cursor, openResults: (state, sweep) => openRadarResults(state, sweep), openTargets: () => openRadarTargets() });

  // Pose un nouvel état de partie, rendu par une transaction.
  function commit(state) {
    setSession(state);
    ui.game = state;
  }

  // Le curseur au début d'un tour : sur la première unité en attente si le
  // joueur l'a choisi (et qu'il y en a une), sinon là où la faction qui joue
  // l'avait laissé à la fin de son tour précédent (le coin A - 1 pour son
  // premier), ramené dans les limites de la carte (une partie importée peut
  // être plus petite).
  function placeCursorForTurn(state) {
    if (ui.cursorOwner !== null) ui.cursors[ui.cursorOwner] = ui.cursor;
    ui.cursor = ui.cursors[state.currentFaction] ?? { x: 0, y: 0 };
    ui.cursorOwner = state.currentFaction;
    ui.picked = null;
    // La première UNITÉ en attente : l'option parle d'unités, une zone qui
    // peut recruter n'y prend pas la place.
    const first = byReadingOrder(unitsWithSomethingToDo(state, content))[0];
    if (first && pref("turnStartCursor")) {
      ui.cursor = { x: first.x, y: first.y };
      return;
    }
    ui.cursor = {
      x: Math.min(ui.cursor.x, state.terrain[0].length - 1),
      y: Math.min(ui.cursor.y, state.terrain.length - 1),
    };
  }

  // L'écran redevient le sommet de la pile et s'annonce (onEnter) : en
  // refermant les menus ouverts par-dessus (menu de fin de tour, menu pause),
  // ou tout de suite s'il y est déjà.
  function revealSelf() {
    if (activeScreen() === screen) {
      screen.onEnter();
      return;
    }
    const before = enterCount;
    while (enterCount === before && activeScreen() && activeScreen() !== screen) popScreen();
  }

  // Le JOUEUR amène le curseur en (x, y), par une flèche, un saut ou le choix
  // d'une case dans un menu : l'icône sonore de ce qui s'y trouve. Quand
  // c'est un geste de jeu qui déplace le curseur (une arrivée, un combat, un
  // débarquement), ce geste a son propre son, et pas d'icône.
  function landOn(state, { x, y }) {
    ui.cursor = { x, y };
    cellIcons.play(state, x, y);
  }

  // Pose le curseur en (x, y) et dit la case, comme une flèche : le son de
  // refus double le texte hors de portée en visant ; en explorant, sur une
  // de ses unités qui ne peut plus agir, ou sur une case dans le brouillard
  // (un son à lui viendra).
  // `intro` (facultatif) : une phrase dite avant la case.
  function moveCursor(state, x, y, intro = null) {
    landOn(state, { x, y });
    const refused = ui.target
      ? !AIMS[ui.target.kind].aimable(state, x, y)
      : isSpentOwnUnit(state, unitAt(state, content, x, y)) || !inSight(state, content, x, y);
    if (refused) playMenuSound("refusal");
    announce(intro ? joinSentences(intro, currentLine(state)) : currentLine(state), { assertive: true });
  }

  // Ce que dit la case du curseur dans le mode courant : la case, ou ce
  // qu'en fait le mode « viser » en cours (AIMS).
  // La vision tactique, si elle est active, y ajoute la menace de la case
  // (view/threats.js), en dernier.
  function currentLine(state) {
    const { x, y } = ui.cursor;
    const base = cellText(state, content, x, y);
    const line = ui.target ? AIMS[ui.target.kind].line(state, x, y, base) : base;
    const threat = threatView.cellText(state, x, y);
    return threat ? t("threats.line", { line, threat }) : line;
  }

  // Les modes « viser », un par sorte de cible (`ui.target.kind`). Chacun :
  //   bindings  : sa table de touches (view/input.js), et `help`, son id
  //               pour l'aide (F1) ;
  //   line(state, x, y, base) : ce que dit la case (x, y), `base` étant
  //               ce qu'elle dit en explorant ;
  //   aimable(state, x, y) : la case peut-elle être choisie ? Sinon, le son
  //               de refus au passage du curseur ;
  //   confirm(state) : Entrée sur la case du curseur ;
  //   list(state) : Tab, la liste des choix valides (absent : pas de Tab) ;
  //   cancelled : ce que dit Échap, avant la case de l'unité.
  // Ajouter une sorte de cible, c'est ajouter une entrée ici, sa table de
  // touches et ses textes.
  const AIMS = {
    // Une destination : chaque case accessible dit son coût.
    move: {
      bindings: TARGET_BINDINGS,
      help: "target",
      line: (state, x, y, base) => destinationLine(x, y, base),
      aimable: (state, x, y) => targetCell(x, y) !== null,
      confirm: (state) => confirmMove(state),
      cancelled: "game.move_cancelled",
    },
    // La destination d'une unité qui décolle : comme un déplacement, depuis
    // la case de son transport (qu'elle ne peut pas choisir : elle part).
    launch: {
      bindings: TARGET_BINDINGS,
      help: "target",
      line: (state, x, y, base) => destinationLine(x, y, base),
      aimable: (state, x, y) => targetCell(x, y) !== null,
      confirm: (state) => confirmLaunch(state),
      cancelled: "game.launch.cancelled",
    },
    // Où déployer : une case possible se dit comme en explorant.
    deploy: {
      bindings: TARGET_BINDINGS,
      help: "target",
      line: (state, x, y, base) => (targetCell(x, y) ? base : t("game.deploy.invalid", { cell: base })),
      aimable: (state, x, y) => targetCell(x, y) !== null,
      confirm: (state) => confirmDeploy(state),
      cancelled: "game.deploy.cancelled",
    },
    // Où tirer une fusée éclairante : une case à portée se dit comme en
    // explorant, toute autre ajoute « hors de portée ».
    flare: {
      bindings: TARGET_BINDINGS,
      help: "target",
      line: (state, x, y, base) => (targetCell(x, y) ? base : t("game.target.out_of_range", { cell: base })),
      aimable: (state, x, y) => targetCell(x, y) !== null,
      confirm: (state) => confirmFlare(state),
      cancelled: "game.flare.cancelled",
    },
    // Une cible, unité ou zone : chaque cible valide dit la prévision du
    // combat. Une unité visible sur une zone est la cible : sa case ne
    // propose jamais les deux (core/combat.js).
    attack: {
      bindings: ATTACK_BINDINGS,
      help: "attack",
      line: (state, x, y, base) => {
        const target = attackTargetAt(state, x, y);
        if (target) return forecastText(state, target);
        if (isZoneTarget(x, y)) return zoneForecastText(state, x, y);
        return t(isInAttackRange(state, x, y) ? "game.attack.invalid" : "game.attack.out_of_range", { cell: base });
      },
      aimable: (state, x, y) => attackTargetAt(state, x, y) !== null || isZoneTarget(x, y),
      confirm: (state) => confirmAttack(state),
      list: (state) => openTargetList(state),
      cancelled: "game.attack.cancelled",
    },
    // Où débarquer : une case de débarquement se dit comme en explorant.
    unload: {
      bindings: UNLOAD_BINDINGS,
      help: "unload",
      line: (state, x, y, base) => (targetCell(x, y) ? base : t("game.unload.invalid", { cell: base })),
      aimable: (state, x, y) => targetCell(x, y) !== null,
      confirm: (state) => confirmUnload(state),
      list: (state) => openUnloadList(state),
      cancelled: "game.unload.cancelled",
    },
  };

  // Ce que dit la case (x, y) en visant une destination : son coût, ou
  // rester sur place, ou hors de portée.
  function destinationLine(x, y, base) {
    const cell = targetCell(x, y);
    if (!cell) return t("game.target.out_of_range", { cell: base });
    if (cell.cost === 0) return t("game.target.stay", { cell: base });
    return t("game.target.cost", { cell: base, cost: cell.cost });
  }

  // La case accessible (x, y) du déplacement ou du décollage en cours, ou
  // la case de débarquement (x, y), ou null.
  function targetCell(x, y) {
    return ui.target?.cells.find((cell) => cell.x === x && cell.y === y) ?? null;
  }

  // L'unité attaquable en (x, y) de l'attaque en cours, ou null.
  function attackTargetAt(state, x, y) {
    const unit = unitAt(state, content, x, y);
    return unit && ui.target.targetIds.includes(unit.id) ? unit : null;
  }

  // La case (x, y) porte-t-elle une zone attaquable, de l'attaque en cours ?
  function isZoneTarget(x, y) {
    return ui.target.zoneCells.some((cell) => cell.x === x && cell.y === y);
  }

  // La zone attaquable en (x, y) suivie de la prévision : « ville verte
  // (60 %) en D - 1 : 45 dégâts (devient neutre) ». La zone d'abord, même
  // sous une unité de son camp : c'est elle que le tir touche. Une zone ne
  // riposte pas : rien à en dire.
  function zoneForecastText(state, x, y) {
    const plan = zoneForecast(state, content, ui.target.unitId, x, y);
    return t("game.attack.zone_forecast", {
      zone: groundText(state, content, x, y),
      coordinate: coordinateOf(state, x, y),
      damage: plan.damage,
      neutralized: plan.neutralized ? "yes" : "no",
    });
  }

  // La case de la cible `target` suivie de la prévision du combat : « tank
  // léger vert, forêt, C - 4 : 45 dégâts, riposte 12 ». La prévision est
  // exacte : l'attaque fera ce qu'elle dit. Dite au survol comme dans la
  // liste des cibles.
  function forecastText(state, target) {
    const plan = forecast(state, content, ui.target.unitId, target.id);
    return t("game.attack.forecast", {
      cell: cellText(state, content, target.x, target.y),
      damage: plan.damage,
      lethal: plan.lethal ? "yes" : "no",
      riposte: plan.riposte ? "some" : "none",
      riposteDamage: plan.riposte?.damage ?? 0,
    });
  }

  // La case (x, y) est-elle à la portée des armes de l'unité qui attaque ?
  function isInAttackRange(state, x, y) {
    return inWeaponRange(content, unitById(state, ui.target.unitId), x, y);
  }

  // Le menu des actions de l'unité : une entrée par action que le core
  // propose, dans son ordre. « Capturer » dit ce que la capture donnera
  // (« Capturer : 100 sur 200 », « Capturer : prise »). Chaque entrée fait
  // son geste PUIS referme le menu : l'écran révélé annonce alors le
  // résultat (notice), sans être écrasé ; sauf si le geste a ouvert son
  // propre écran par-dessus (la victoire). `menuNotice` : dit avant le titre du menu (« Arrivée en C - 4. »).
  // Sans action à proposer (une unité qui a passé son tour après s'être
  // déplacée) : pas de menu vide, l'écran dit que l'unité n'a plus rien à
  // faire.
  function openActionMenu(unit, actions, menuNotice = null) {
    if (actions.length === 0) {
      const text = t("game.no_action", { unit: unitName(unit), status: unitProgress(unit) });
      announce(menuNotice ? joinSentences(menuNotice, text) : text, { assertive: true });
      return;
    }
    const menu = {
      title: "game.unit_number",
      titleParams: { unit: t(`faction.${unit.faction}.member`, { noun: nameRef(`unit.${unit.type}.name`) }), number: unit.number },
      closable: true,
      notice: menuNotice,
      // Chaque action se dit avec ce qu'elle fait : « Déplacer : Indiquez
      // une case de destination… ».
      entries: actions.map((action) => ({
        label: `game.action.${action}`,
        descriptionKey: `game.action.${action}.description`,
        ...(action === "capture" ? { labelParams: captureLabelParams(getSession(), unit.id) } : {}),
        onActivate: () => {
          if (ACTIONS[action](unit.id) !== OPENED_SCREEN) popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // La prévision d'une capture, pour son entrée du menu d'actions.
  function captureLabelParams(state, unitId) {
    const plan = captureForecast(state, content, unitId);
    return { progress: plan.progress, threshold: plan.threshold, complete: plan.complete ? "yes" : "no" };
  }

  // Ce que fait chaque action choisie dans le menu, avant que le menu ne se
  // referme. Une action sans cible joue sa transaction ; une action à cible
  // passe en mode « viser ». Une action qui ouvre son propre écran par-dessus
  // le menu (la victoire) rend OPENED_SCREEN : le menu reste dessous, et
  // revenir au menu principal les refermera tous.
  const ACTIONS = {
    move(unitId) {
      const state = getSession();
      ui.target = { kind: "move", unitId, cells: reachableCells(state, content, unitId) };
      notice = t("game.target.prompt");
    },
    // Le curseur reste sur l'unité qui attaque : le joueur mesure sa zone
    // d'action en s'en éloignant, et Tab liste les cibles. Avec la préférence
    // attackCursorOnTarget, il part sur la première cible, dans l'ordre de
    // lecture, et la prévision s'entend tout de suite.
    attack(unitId) {
      const state = getSession();
      const targets = attackTargets(state, content, unitId);
      const zoneCells = attackableZones(state, content, unitId).map(({ x, y }) => ({ x, y }));
      const unit = unitById(state, unitId);
      ui.target = { kind: "attack", unitId, targetIds: targets.map((target) => target.id), zoneCells };
      const start = pref("attackCursorOnTarget") ? byReadingOrder([...targets, ...zoneCells])[0] : unit;
      ui.cursor = { x: start.x, y: start.y };
      notice = t("game.attack.prompt");
    },
    // La liste des transports, chacun dit par sa case, au-dessus du menu
    // d'actions : Échap y revient. Toujours, même pour un seul : le joueur
    // entend dans quoi il monte avant de le faire, et un geste qui finit le
    // tour du transport ne se joue pas sans qu'il l'ait choisi.
    embark(unitId) {
      const state = getSession();
      const transports = byReadingOrder(embarkTargets(state, content, unitId).map((id) => unitById(state, id)));
      const menu = {
        title: "game.embark.list.title",
        closable: true,
        entries: transports.map((transport) => ({
          label: "game.entry",
          labelParams: { text: cellText(state, content, transport.x, transport.y) },
          onActivate: () => {
            embark(getSession(), unitId, transport.id);
            revealSelf();
          },
        })),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    // L'unité à débarquer, s'il n'y en a qu'une qui le peut ; sinon la liste
    // des unités à bord qui le peuvent, avec leur intégrité. Puis le mode
    // « viser » sur ses cases de débarquement.
    unload(transportId) {
      const state = getSession();
      const options = unloadOptions(state, content, transportId);
      if (options.length === 1) return aimUnload(state, transportId, options[0]);
      const transport = unitById(state, transportId);
      const menu = {
        title: "game.unload.choose.title",
        closable: true,
        entries: options.map((option) => {
          const carried = transport.cargo.find((unit) => unit.id === option.unitId);
          return {
            label: "game.entry",
            labelParams: { text: withIntegrity(unitName(carried), carried) },
            onActivate: () => {
              aimUnload(getSession(), transportId, option);
              revealSelf();
            },
          };
        }),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    // Le menu des types qu'elle déploie, avec leur coût et les fonds, comme
    // celui d'une zone (Espace : la fiche du type) ; puis le mode « viser »
    // sur les cases du type choisi. Toujours un menu, même pour un seul
    // type : le joueur entend le prix avant de payer.
    deploy(unitId) {
      const state = getSession();
      const { funds } = state.factions.find((faction) => faction.id === state.currentFaction);
      const options = deployOptions(state, content, unitId);
      const menu = {
        title: "game.deploy.title",
        titleParams: { funds },
        closable: true,
        keys: { id: "recruit", onAction: (action, index) => openSheet(typeSheet(content, options[index].type, options[index].cost)) },
        entries: options.map((option) => ({
          ...recruitEntry(option),
          onActivate: () => {
            if (!option.affordable) {
              playMenuSound("refusal");
              announce(t("game.recruit.insufficient_funds"), { assertive: true });
              return;
            }
            ui.target = { kind: "deploy", unitId, unitType: option.type, cells: option.cells };
            const unit = unitById(getSession(), unitId);
            ui.cursor = { x: unit.x, y: unit.y };
            notice = t("game.deploy.prompt", { unit: nameRef(`unit.${option.type}.name`) });
            revealSelf();
          },
        })),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    // Le curseur reste sur l'unité : le joueur mesure la portée en s'en
    // éloignant.
    flare(unitId) {
      const state = getSession();
      ui.target = { kind: "flare", unitId, cells: flareTargets(state, content, unitId) };
      notice = t("game.flare.prompt");
    },
    // L'unité à faire décoller, s'il n'y en a qu'une qui le peut ; sinon la
    // liste des unités à bord qui le peuvent. Puis le mode « viser » sur
    // ses destinations.
    launch(transportId) {
      const state = getSession();
      const options = launchOptions(state, content, transportId);
      if (options.length === 1) return aimLaunch(state, transportId, options[0]);
      const transport = unitById(state, transportId);
      const menu = {
        title: "game.launch.choose.title",
        closable: true,
        entries: options.map((option) => {
          const carried = transport.cargo.find((unit) => unit.id === option.unitId);
          return {
            label: "game.entry",
            labelParams: { text: withIntegrity(unitName(carried), carried) },
            onActivate: () => {
              aimLaunch(getSession(), transportId, option);
              revealSelf();
            },
          };
        }),
      };
      pushScreen(makeMenuScreen(menu, t));
      return OPENED_SCREEN;
    },
    pass(unitId) {
      const state = getSession();
      const result = passUnit(state, unitId);
      if (result.status !== "ok") return refuseUnexpected(result.status);
      commit(result.state);
      notice = t("game.passed", { unit: unitName(unitById(result.state, unitId)) });
    },
    // Le compte rendu : la jauge atteinte (« Capture : 100 sur 200. »), ou la
    // zone prise, nommée d'après son propriétaire d'AVANT (« Ville verte en
    // A - 2 appartient désormais à la faction rouge ! »), puis les factions
    // éliminées. Le curseur, resté sur l'unité, redit ensuite sa case.
    capture(unitId) {
      const state = getSession();
      const unit = unitById(state, unitId);
      const result = captureZone(state, content, unitId);
      if (result.status !== "ok") return refuseUnexpected(result.status);
      commit(result.state);
      playMenuSound("select");
      const { zone } = result;
      let report = result.complete
        ? t("game.capture.taken", { zone: zoneName(zone), coordinate: coordinateOf(state, zone.x, zone.y), faction: t(`faction.${unit.faction}.name`) })
        : t("game.capture.progress", { progress: result.progress, threshold: result.threshold });
      report = withSentence(report, defeatsText(result.defeated));
      if (result.winner !== null) {
        openVictoryMenu(result.state, result.winner, report);
        return OPENED_SCREEN;
      }
      notice = report;
    },
  };

  // L'unité `unitId` embarque dans le transport `transportId`. Le curseur
  // part sur le transport : l'unité n'a plus de case, et la ligne du
  // transport la dit à bord.
  function embark(state, unitId, transportId) {
    const unit = unitById(state, unitId);
    const result = embarkUnit(state, content, unitId, transportId);
    if (result.status !== "ok") return refuseUnexpected(result.status);
    commit(result.state);
    playMenuSound("select");
    const transport = unitById(result.state, transportId);
    soundscape.move(unit, [unit, transport], { boards: true });
    ui.cursor = { x: transport.x, y: transport.y };
    notice = t("game.embark.done", { unit: unitName(unit), transport: unitName(transport) });
  }

  // Le mode « viser » d'un débarquement : le curseur reste sur le transport,
  // ses cases de débarquement sont autour, et Tab les liste.
  function aimUnload(state, transportId, option) {
    const transport = unitById(state, transportId);
    const carried = transport.cargo.find((unit) => unit.id === option.unitId);
    ui.target = { kind: "unload", unitId: transportId, cargoId: option.unitId, cells: option.cells };
    ui.cursor = { x: transport.x, y: transport.y };
    notice = t("game.unload.prompt", { unit: unitName(carried) });
  }

  // Le mode « viser » d'un décollage : le curseur reste sur le transport,
  // d'où l'unité part, et parcourt ses destinations comme pour un
  // déplacement.
  function aimLaunch(state, transportId, option) {
    const transport = unitById(state, transportId);
    const carried = transport.cargo.find((unit) => unit.id === option.unitId);
    ui.target = { kind: "launch", unitId: transportId, cargoId: option.unitId, cells: option.cells };
    ui.cursor = { x: transport.x, y: transport.y };
    notice = t("game.launch.prompt", { unit: unitName(carried) });
  }

  // Un geste proposé par le core et pourtant refusé : un défaut du jeu, pas
  // du joueur. Il l'entend quand même (son de refus), et la console le
  // signale au développeur.
  function refuseUnexpected(status) {
    console.error(`game-screen : geste proposé puis refusé par le core (${status}).`);
    playMenuSound("refusal");
  }

  // --- Touches d'information, dans tous les modes ------------------------------

  // Les touches de la table `info` : la case (Retour arrière), ce qu'elle
  // porte (F, V, A, S, D, L, W, B), le tour (T) et les fonds (R). Sans rien à dire
  // ici : le son de refus seul.
  function onInfoAction(action, state) {
    const { x, y } = ui.cursor;
    const unit = unitAt(state, content, x, y);
    // La zone telle que la faction la connaît ; dans le brouillard, ce qui
    // change sans qu'on le voie (l'intégrité) ne se dit pas.
    const zone = knownZoneAt(state, x, y);
    const zoneInSight = zone && inSight(state, content, x, y) ? zone : null;
    if (action === "weaponsMenu") {
      openWeaponsMenu(unit);
      return;
    }
    if (action === "bonuses" || action === "bonusesMenu") {
      onBonusAction(action, unit, zone);
      return;
    }
    if (action === "sheet") {
      openCellSheet(state, x, y, unit);
      return;
    }
    if (action === "groupsMenu") {
      openGroupsMenu(state);
      return;
    }
    if (action === "overview") {
      openOverview(state);
      return;
    }
    const texts = {
      whereAmI: () => currentLine(state),
      turnInfo: () => turnText(state),
      geography: () => geography.regionsText(state, x, y),
      landscape: () => geography.terrainText(state, x, y),
      group: () => geography.groupText(state, x, y),
      route: () => routeText(state, x, y, false),
      routeKnown: () => routeText(state, x, y, true),
      funds: () => fundsText(state, content),
      faction: () => (unit || zone ? factionInfo(state, unit, zone) : null),
      integrity: () => (unit || zoneInSight ? integrityInfo(content, unit, zoneInSight) : null),
      vision: () => (unit || zone ? visionInfo(state, content, unit, zone) : null),
      ammo: () => ammoInfo(content, unit),
      movement: () => movementInfo(state, content, unit),
      level: () => levelInfo(unit),
      weapons: () => weaponsInfo(content, unit),
    };
    const text = texts[action]();
    if (text === null) {
      playMenuSound("refusal");
      return;
    }
    announce(text, { assertive: true });
  }

  // L'unité adverse ou alliée désignée (Entrée), si la faction qui joue la
  // voit encore, ou null.
  function designatedOther(state) {
    if (!ui.picked || ui.picked.faction === state.currentFaction) return null;
    return visibleUnits(state, content, state.currentFaction).find((unit) => unit.id === ui.picked.id) ?? null;
  }

  // I et Maj+I : l'itinéraire de l'unité qui vise (celle qui se déplace,
  // attaque, ou le transport qui débarque), sinon de l'unité désignée, à soi
  // et encore sur la carte, ou adverse ou alliée et encore en vue, jusqu'à
  // la case (x, y). Sans unité, ou hors de vue : une phrase le dit.
  function routeText(state, x, y, known) {
    let unit = null;
    if (ui.target) unit = unitById(state, ui.target.unitId);
    else if (ui.picked?.faction === state.currentFaction) unit = unitById(state, ui.picked.id);
    else if (ui.picked) {
      unit = designatedOther(state);
      if (!unit) return t("routes.out_of_sight");
    }
    if (!unit) return t("routes.no_unit");
    return geography.routeText(state, unit, x, y, known);
  }

  // B et Maj+B (doc/interface.md/"Informations"). Une seule chose sur la
  // case : B dit ses bonus, Maj+B en ouvre le détail. Une unité ET une zone :
  // un menu de choix d'abord ; Entrée sur l'une le referme, puis fait ce que
  // la touche aurait fait sur elle seule. Rien sur la case : le son de refus.
  function onBonusAction(action, unit, zone) {
    const subjects = [];
    if (unit) subjects.push({ unit });
    if (zone) subjects.push({ zone });
    if (subjects.length === 0) {
      playMenuSound("refusal");
      return;
    }
    const act =
      action === "bonuses" ? (subject) => announce(bonusInfo(getSession(), content, subject), { assertive: true }) : (subject) => openBonusMenu(subject);
    if (subjects.length === 1) {
      act(subjects[0]);
      return;
    }
    const menu = {
      title: "game.bonus.choice.title",
      closable: true,
      entries: subjects.map((subject) => ({
        label: "game.bonus.choice.entry",
        labelParams: { name: subjectName(subject) },
        // Le menu se referme, et l'écran de partie, revenu au sommet, fait
        // ce geste AU LIEU de redire la case (voir onReturn).
        onActivate: () => {
          onReturn = () => act(subject);
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Maj+B : le détail des bonus d'une chose de la case, un menu à en-têtes
  // (view/heading-menu.js). Un en-tête par catégorie, avec son total
  // (« Offensif, global : +15 % »), suivi de chacune de ses sources
  // (« Vétérance : +5 % ») ; une catégorie dont les sources s'annulent y
  // reste, à 0. Sans aucun bonus : le son de refus et « Aucun bonus. ».
  function openBonusMenu(subject) {
    const categories = bonusCategories(content, subjectBonuses(getSession(), content, subject));
    if (categories.length === 0) {
      playMenuSound("refusal");
      announce(t("game.bonus.none"), { assertive: true });
      return;
    }
    const entries = [];
    const headings = [];
    for (const category of categories) {
      headings.push(entries.length);
      entries.push({
        label: "game.bonus_menu.heading",
        labelParams: { kind: category.kind, against: againstName(category.against), total: signed(category.total) },
      });
      for (const source of category.sources) {
        entries.push({ label: "game.bonus_menu.source", labelParams: { source: source.source, value: signed(source.value) } });
      }
    }
    const menu = { title: "game.bonus_menu.title", titleParams: { name: subjectName(subject) }, closable: true, entries };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // Maj+W : le détail des armes de l'unité de la case (doc/interface.md/
  // "Informations"). Un en-tête par arme, la principale puis la
  // secondaire, suivi de sa portée, de son tir après un déplacement, de ses
  // dégâts de base contre chaque classe qu'elle peut viser (dans l'ordre du
  // contenu), puis des classes qu'elle ne peut pas viser. Ce qu'une arme
  // coûte en munitions ne se dit pas : l'emplacement le dit déjà
  // (doc/rules.md/"Les unités"). Des lignes en lecture seule ; Échap
  // referme. Sans unité : le son de refus ; sans arme : le refus, et « Aucun
  // armement. ».
  function openWeaponsMenu(unit) {
    if (!unit) {
      playMenuSound("refusal");
      return;
    }
    const weapons = content.units[unit.type].weapons;
    if (WEAPON_SLOTS.every((slot) => !weapons[slot])) {
      playMenuSound("refusal");
      announce(t("game.info.no_weapons"), { assertive: true });
      return;
    }
    const line = (label, labelParams) => ({ label, labelParams });
    const entries = [];
    const headings = [];
    for (const slot of WEAPON_SLOTS) {
      const weapon = weapons[slot];
      if (!weapon) continue;
      headings.push(entries.length);
      entries.push(line("game.weapons_menu.heading", { slot, weapon: nameRef(`weapon.${weapon.id}.name`) }));
      const range = weapon.minRange === 1 ? "simple" : weapon.minRange === weapon.maxRange ? "exact" : "span";
      entries.push(line("game.weapons_menu.range", { range, min: weapon.minRange, max: weapon.maxRange }));
      entries.push(line("game.weapons_menu.after_move", { afterMove: weapon.afterMove ? "yes" : "no" }));
      const classes = Object.keys(content.classes);
      const targets = classes.filter((classId) => (weapon.damage[classId] ?? 0) > 0);
      for (const classId of targets) {
        entries.push(line("game.weapons_menu.damage", { class: nameRef(`class.${classId}.name`), damage: weapon.damage[classId] }));
      }
      const untargetable = classes.filter((classId) => !targets.includes(classId));
      if (untargetable.length > 0) {
        entries.push(line("game.weapons_menu.no_target", { classes: untargetable.map((classId) => t(`class.${classId}.name`)) }));
      }
    }
    const menu = { title: "game.weapons_menu.title", titleParams: { unit: unitName(unit) }, closable: true, entries };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // --- Touches, mode « explorer » --------------------------------------------

  function onMapAction(action, state) {
    if (action === "act") {
      const { x, y } = ui.cursor;
      const unit = unitAt(state, content, x, y);
      if (!unit || unit.faction !== state.currentFaction) {
        // Sa zone de recrutement, libre : le menu de recrutement. Occupée
        // par une unité alliée ou ennemie : le refus, dit.
        const recruitment = recruitOptions(state, content, x, y);
        if (recruitment.status === "ok") {
          openRecruitMenu(state, x, y, recruitment.options);
          return;
        }
        // Une unité adverse ou alliée : elle devient la désignée, pour
        // l'itinéraire (I) et point-virgule. Aucune action possible sur
        // elle : de la présentation pure.
        if (unit) {
          pick(unit);
          const designated = t("game.designated", { unit: unitName(unit) });
          if (recruitment.status === "zone_occupied") playMenuSound("refusal");
          announce(recruitment.status === "zone_occupied" ? joinSentences(designated, t("game.recruit.occupied")) : designated, { assertive: true });
          return;
        }
        // Rien à faire ici (une case vide) : le son de refus seul, sans un
        // mot. La case vient d'être dite en y arrivant ;
        // la redire ne ferait que couper ce qui se lisait.
        playMenuSound("refusal");
        return;
      }
      const actions = availableActions(state, content, unit.id);
      // Plus rien à faire : le son de refus double la phrase.
      if (actions.length === 0) playMenuSound("refusal");
      openActionMenu(unit, actions);
      return;
    }
    if (action === "previousUnit" || action === "nextUnit") {
      cycleWaitingUnit(state, action === "nextUnit" ? 1 : -1);
      return;
    }
    if (action === "goToUnit") {
      goToPickedUnit(state);
      return;
    }
    if (action === "previousPlayable" || action === "nextPlayable") {
      jumpToWaitingUnit(state, action === "nextPlayable" ? 1 : -1);
      return;
    }
    if (action === "endTurn") {
      requestEndTurn();
      return;
    }
    // La même sauvegarde que « Sauvegarder » du menu pause, sans quitter la
    // carte : le résultat se dit, le son de sauvegarde (désactivable) ne
    // fait que le doubler.
    if (action === "history") {
      openHistoryMenu(state);
      return;
    }
    if (action === "debugAiJournal") {
      if (isDebugEnabled()) openAiJournal(state);
      return;
    }
    if (action === "save") {
      const { success } = saveGame(getSession());
      if (!success) playMenuSound("refusal");
      announce(t(success ? "save.done" : "save.failed"), { assertive: true });
      return;
    }
    if (action === "pause") openPause({ requestEndTurn });
  }

  // Le menu de recrutement de la zone en (x, y), libre et à la faction qui
  // joue : titré de ses fonds, une entrée par type que la zone recrute
  // (core/recruit.js/recruitOptions), avec son coût, et « fonds
  // insuffisants » s'il le faut. Une entrée trop chère reste dans la liste,
  // pour que le joueur sache ce que la zone propose : Entrée y est refusé. Un
  // recrutement referme le menu sur son compte rendu (« Recrutement :
  // infanterie rouge. Fonds de guerre : 450. »), puis la case.
  // Une fiche (view/sheets.js) : un menu simple, son titre puis une
  // information par ligne, en lecture seule.
  function openSheet({ title, lines }) {
    const menu = {
      title: "game.entry",
      titleParams: { text: title },
      closable: true,
      entries: lines.map((text) => ({ label: "game.entry", labelParams: { text } })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Espace sur la case (x, y) : la fiche de son sol, tout de suite si
  // personne ne l'occupe ; sinon un menu de choix, l'unité, ce qu'elle
  // transporte (à sa faction et à ses alliés seulement, comme sur la case),
  // puis le sol. La fiche s'ouvre par-dessus le choix : Échap y revient.
  function openCellSheet(state, x, y, unit) {
    if (!unit) {
      openSheet(groundSheet(state, content, x, y));
      return;
    }
    const cargo = areAllied(state, unit.faction, state.currentFaction) ? unit.cargo : [];
    const choice = (text, sheet) => ({ label: "game.entry", labelParams: { text }, onActivate: () => openSheet(sheet()) });
    const menu = {
      title: "game.sheet.choice",
      closable: true,
      entries: [
        choice(withIntegrity(unitName(unit), unit), () => unitSheet(state, content, unit)),
        ...cargo.map((carried) => choice(withIntegrity(unitName(carried), carried), () => unitSheet(state, content, carried, unit))),
        choice(groundText(state, content, x, y), () => groundSheet(state, content, x, y)),
      ],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // C, X et Maj+X : la vision tactique. X dit les menaces de la case du
  // curseur ; Maj+X en fait un menu, où Entrée amène le curseur sur l'unité
  // et Espace ouvre sa fiche. Sans menace : la même phrase dans les deux cas.
  function onThreatAction(action, state) {
    if (action === "cycleMode") {
      threatView.onCycle();
      return;
    }
    if (action === "safeCell") {
      onSafeCell(state);
      return;
    }
    const { x, y } = ui.cursor;
    const details = threatView.detailsOf(state, x, y);
    if (details.items.length === 0) {
      announce(details.empty, { assertive: true });
      return;
    }
    if (action === "list") {
      announce(t("threats.list", { title: details.title, items: details.items.map((item) => item.brief).join(" ; ") }), { assertive: true });
      return;
    }
    const menu = {
      title: "game.entry",
      titleParams: { text: details.title },
      closable: true,
      keys: { id: "threatList", onAction: (_action, index) => openSheet(unitSheet(state, content, unitById(state, details.items[index].unitId))) },
      entries: details.items.map((item) => ({
        label: "game.entry",
        labelParams: { text: item.text },
        onActivate: () => {
          onReturn = () => {
            scanner.rememberCursor(getSession());
            moveCursor(getSession(), item.x, item.y);
          };
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Maj+C : la case sûre la plus proche. En choisissant une case (une
  // destination, où débarquer), on la cherche parmi les cases permises et le
  // curseur y saute après l'avoir annoncée (Maj+Origine le ramène) ; ailleurs,
  // on la dit seulement, sa distance et sa direction.
  function onSafeCell(state) {
    const choosing = ui.target && ["move", "unload", "launch", "deploy"].includes(ui.target.kind);
    const { found, text, intro } = threatView.safeOf(state, ui.cursor, choosing ? ui.target.cells : null);
    if (found === null) playMenuSound("refusal");
    if (!choosing || found === null) {
      announce(text, { assertive: true });
      return;
    }
    scanner.rememberCursor(getSession());
    moveCursor(state, found.x, found.y, intro);
  }

  // Maj+E : les résultats du radar, un par ligne, du plus proche au plus
  // loin. Entrée amène le curseur sur la case du résultat, qu'elle dit, et
  // Maj+Origine le ramène (la case de retour du scanner) ; Espace ouvre sa
  // fiche, directement : celle de l'unité, ou celle du sol pour une zone.
  function openRadarResults(state, sweep) {
    const sheetOf = (item) => (item.kind === "unit" ? unitSheet(state, content, unitById(state, item.unitId)) : groundSheet(state, content, item.x, item.y));
    const menu = {
      title: "game.entry",
      titleParams: { text: radar.resultsTitle(sweep) },
      closable: true,
      keys: { id: "radarResults", onAction: (action, index) => openSheet(sheetOf(sweep.items[index])) },
      entries: sweep.items.map((item) => ({
        label: "game.entry",
        labelParams: { text: radar.itemText(state, item) },
        // Le menu se referme, et l'écran de partie, revenu au sommet, saute
        // AU LIEU de redire la case (voir onReturn).
        onActivate: () => {
          onReturn = () => {
            scanner.rememberCursor(getSession());
            moveCursor(getSession(), item.x, item.y);
          };
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Maj+U : les groupes d'unités en vue, du plus proche au plus lointain ;
  // Entrée referme le menu et amène le curseur au centre du groupe
  // (Maj+Origine le ramène).
  // M : la vue d'ensemble de la carte (view/overview.js), un menu à
  // en-têtes. Entrée sur une ligne qui désigne une case (une base, un QG)
  // referme le menu et y amène le curseur, comme les groupes ; sur un
  // en-tête, rien.
  function openOverview(state) {
    const lines = overviewLines(state, content, state.currentFaction, geography.cached(state));
    const headings = lines.flatMap((line, i) => (line.heading ? [i] : []));
    const menu = {
      title: "overview.title",
      closable: true,
      entries: lines.map((line) => ({
        label: "game.entry",
        labelParams: { text: line.text },
        ...(line.x === undefined
          ? {}
          : {
              onActivate: () => {
                onReturn = () => {
                  scanner.rememberCursor(getSession());
                  moveCursor(getSession(), line.x, line.y);
                };
                popScreen();
              },
            }),
      })),
    };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  function openGroupsMenu(state) {
    const items = geography.groupItems(state, ui.cursor);
    const menu = {
      title: "groups.title",
      closable: true,
      entries: items.map((item) => ({
        label: "game.entry",
        labelParams: { text: item.text },
        onActivate: () => {
          onReturn = () => {
            scanner.rememberCursor(getSession());
            moveCursor(getSession(), item.x, item.y);
          };
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Q : les cibles du radar, une seule à la fois, le curseur sur l'actuelle.
  // Le choix referme le menu et se dit.
  function openRadarTargets() {
    const ids = Object.keys(RADAR_TARGETS);
    const menu = {
      title: "radar.targets_title",
      closable: true,
      cursor: ids.indexOf(radar.targets()),
      entries: ids.map((id) => ({
        label: `radar.targets.${id}`,
        onActivate: () => {
          radar.setTargets(id);
          onReturn = () => announce(radar.targetsText(), { assertive: true });
          popScreen();
        },
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Une ligne d'un menu d'achat (recruter, déployer) : « Infanterie, 150,
  // fonds insuffisants : Une troupe légère… ». Un type trop cher est
  // indisponible : le son de refus joue dès que le curseur y arrive.
  function recruitEntry(option) {
    return {
      label: "game.recruit.entry",
      labelParams: { unit: nameRef(`unit.${option.type}.name`), cost: option.cost, affordable: option.affordable ? "yes" : "no" },
      descriptionKey: `unit.${option.type}.description`,
      unavailable: !option.affordable,
    };
  }

  function openRecruitMenu(state, x, y, options) {
    const faction = state.factions.find((f) => f.id === state.currentFaction);
    const zoneType = zoneAt(state, x, y).type;
    const menu = {
      title: "game.recruit.title",
      titleParams: { funds: faction.funds },
      closable: true,
      // Espace : la fiche du type sélectionné (RECRUIT_BINDINGS), au lieu
      // de le recruter. Sur « Passer le tour », qui n'a pas de fiche : le son
      // de refus.
      keys: {
        id: "recruit",
        onAction: (action, index) => {
          const option = options[index];
          if (option) openSheet(typeSheet(content, option.type, option.cost));
          else playMenuSound("refusal");
        },
      },
      // Puis « Passer le tour », tant que la zone ne l'a pas fait : comme
      // une unité, elle quitte ce qui attend un ordre (core/turn.js/
      // passZone), et peut toujours recruter.
      entries: [
        ...options.map((option) => ({
          ...recruitEntry(option),
          onActivate: () => recruit(x, y, option.type),
        })),
        ...(zonePassed(state, x, y) ? [] : [{ label: "game.recruit.pass", descriptionKey: "game.recruit.pass.description", onActivate: () => passRecruitZone(x, y) }]),
      ],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // « Passer le tour » du menu de recrutement : la marque, puis le menu se
  // referme sur le compte rendu (« Base rouge passe son tour. ») et la case.
  function passRecruitZone(x, y) {
    const result = passZone(getSession(), content, x, y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    notice = t("game.passed", { unit: zoneName(zoneAt(result.state, x, y)) });
    popScreen();
  }


  function recruit(x, y, unitType) {
    const result = recruitUnit(getSession(), content, x, y, unitType);
    if (result.status === "insufficient_funds") {
      playMenuSound("refusal");
      announce(t("game.recruit.insufficient_funds"), { assertive: true });
      return;
    }
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    playMenuSound("select");
    const unit = unitById(result.state, result.unitId);
    const { funds } = result.state.factions.find((f) => f.id === unit.faction);
    notice = t("game.recruit.done", { unit: unitName(unit), funds });
    popScreen();
  }

  // Plus aucune unité en attente : le son de refus et la phrase qui le dit.
  // -> vrai s'il n'y en a plus.
  function refuseNoWaitingUnit(waiting) {
    if (waiting.length > 0) return false;
    playMenuSound("refusal");
    announce(t("game.no_waiting_unit"), { assertive: true });
    return true;
  }

  // L'unité désignée (ui.picked), si elle est de la faction qui joue : son
  // repère, la case où elle est encore, ou celle où elle a été désignée
  // (neutralisée depuis). null sinon : le repère est alors le curseur.
  function pickedSpot(state) {
    const picked = ui.picked;
    if (!picked || picked.faction !== state.currentFaction) return null;
    const unit = unitById(state, picked.id);
    return unit ? { x: unit.x, y: unit.y } : { x: picked.x, y: picked.y };
  }

  // L'unité en attente suivante (direction 1) ou précédente (-1) dans
  // `waiting` (non vide), dans l'ordre de lecture, à partir de l'unité
  // désignée, ou du curseur s'il n'y en a pas : la première après, ou la
  // dernière avant ; au bout de la liste, l'autre bout. -> { unit, wrapped }.
  function nextWaitingUnit(state, waiting, direction) {
    const width = state.terrain[0].length;
    const from = pickedSpot(state) ?? ui.cursor;
    const here = from.y * width + from.x;
    const indexOf = (unit) => unit.y * width + unit.x;
    const unit = direction > 0 ? waiting.find((other) => indexOf(other) > here) : waiting.findLast((other) => indexOf(other) < here);
    if (unit) return { unit, wrapped: false };
    return { unit: direction > 0 ? waiting[0] : waiting[waiting.length - 1], wrapped: true };
  }

  // Désigne `item` : une unité, de n'importe quelle faction, ou une zone
  // en attente (sans id : sa case la désigne).
  function pick(item) {
    ui.picked = { faction: item.faction, id: isWaitingZone(item) ? null : item.id, x: item.x, y: item.y };
  }

  // `item` (de waitingItems) est-il le désigné ?
  function isPicked(item) {
    if (!ui.picked) return false;
    return isWaitingZone(item) ? ui.picked.id === null && ui.picked.x === item.x && ui.picked.y === item.y : ui.picked.id === item.id;
  }

  // Virgule et deux-points : désignent l'unité en attente précédente ou
  // suivante et disent sa case, SANS bouger le curseur : on parcourt la
  // liste en gardant sa place sur la carte, et point-virgule y va. Au bout
  // de la liste, elle repart de l'autre bout, avec le son « wrap » et
  // l'étoile, comme un menu qui boucle.
  function cycleWaitingUnit(state, direction) {
    const waiting = waitingItems(state, content);
    if (refuseNoWaitingUnit(waiting)) return;
    const { unit, wrapped } = nextWaitingUnit(state, waiting, direction);
    pick(unit);
    const line = cellText(state, content, unit.x, unit.y);
    if (wrapped) {
      playMenuSound("wrap");
      announceMenuLine(line, true);
      return;
    }
    announce(line, { assertive: true });
  }

  // Point-virgule : le curseur sur l'unité désignée, et sa case. Si elle ne
  // peut plus agir (ou qu'aucune ne l'est encore), sur la suivante en
  // attente, qu'elle devient.
  function goToPickedUnit(state) {
    // Une unité adverse ou alliée désignée, encore en vue : le curseur y va.
    const other = designatedOther(state);
    if (other) {
      landOn(state, other);
      announce(currentLine(state), { assertive: true });
      return;
    }
    const waiting = waitingItems(state, content);
    if (refuseNoWaitingUnit(waiting)) return;
    const picked = pickedSpot(state) && waiting.find((item) => isPicked(item));
    const unit = picked ?? nextWaitingUnit(state, waiting, 1).unit;
    pick(unit);
    landOn(state, unit);
    announce(currentLine(state), { assertive: true });
  }

  // Tab et Maj+Tab : l'unité en attente suivante ou précédente devient la
  // désignée, ET le curseur y va, avec sa case. Au bout de la liste, l'autre
  // bout, avec le son « wrap » et l'étoile, comme virgule et deux-points.
  function jumpToWaitingUnit(state, direction) {
    const waiting = waitingItems(state, content);
    if (refuseNoWaitingUnit(waiting)) return;
    const { unit, wrapped } = nextWaitingUnit(state, waiting, direction);
    pick(unit);
    landOn(state, unit);
    if (wrapped) {
      playMenuSound("wrap");
      announceMenuLine(currentLine(state), true);
      return;
    }
    announce(currentLine(state), { assertive: true });
  }

  // --- Touches, mode « viser » -----------------------------------------------

  // Les touches du mode « viser » en cours (AIMS) : Échap annule et ramène
  // le curseur sur l'unité, Tab ouvre la liste des choix valides, Entrée
  // choisit la case.
  function onTargetAction(action, state) {
    const aim = AIMS[ui.target.kind];
    if (action === "cancel") {
      const unit = unitById(state, ui.target.unitId);
      ui.target = null;
      ui.cursor = { x: unit.x, y: unit.y };
      playMenuSound("cancel");
      announce(joinSentences(t(aim.cancelled), currentLine(state)), { assertive: true });
      return;
    }
    if (action === "targetList" && aim.list) aim.list(state);
    else if (action === "confirm") aim.confirm(state);
  }

  // Avec l'option « Confirmer les choix » (préférence confirmTargets), un
  // choix valide en visant ouvre d'abord un menu « Annuler » / « Confirmer »,
  // titré par `question` ; « Confirmer » joue `perform`, « Annuler » et Échap
  // reviennent à la visée, au même endroit. Sans l'option, `perform` tout de
  // suite. `perform` relit l'état de la session : il peut être joué plus tard.
  function confirmChoice(question, perform) {
    if (!pref("confirmTargets")) {
      perform();
      return;
    }
    openConfirmation("game.entry", perform, { titleParams: { text: question } });
  }

  // Entrée sur une case, en visant une destination.
  function confirmMove(state) {
    const { unitId } = ui.target;
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.target.refused"), { assertive: true });
      return;
    }
    // La case de départ : rester sur place, c'est passer à l'action sans se
    // déplacer (doc/rules.md/"Cases accessibles") ; aucun déplacement n'est
    // joué, et le menu ne propose plus de se déplacer. Rien d'irréversible :
    // pas de confirmation.
    if (cell.cost === 0) {
      ui.target = null;
      playMenuSound("select");
      openActionMenu(unitById(state, unitId), availableActions(state, content, unitId).filter((a) => a !== "move"), t("game.stayed"));
      return;
    }
    confirmChoice(t("game.confirm.move", { coordinate: coordinateOf(state, cell.x, cell.y), cost: cell.cost }), () => performMove(getSession(), cell));
  }

  // Le déplacement est joué jusqu'à `cell`, et son compte rendu dit où
  // l'unité s'est arrêtée et pourquoi.
  function performMove(state, cell) {
    const { unitId } = ui.target;
    const unit = unitById(state, unitId);
    ui.target = null;
    const result = moveUnit(state, content, unitId, cell.x, cell.y);
    if (result.status !== "ok") {
      ui.target = { kind: "move", unitId, cells: reachableCells(state, content, unitId) };
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    playMenuSound(STOP_SOUNDS[result.stop]);
    soundscape.move(unit, [unit, ...result.path]);
    // Pas d'annulation (doc/rules.md). Une fois arrivée, l'écran revient en
    // exploration, le curseur sur elle : ce qui s'est passé, puis sa case.
    // Entrée sur elle rouvre le menu de ce qui lui reste à faire : après une
    // interruption, se déplacer encore.
    // Se poser sur la dernière zone de recrutement d'une faction sans unité
    // l'élimine (épuisement) : dit à la suite de l'arrivée, ou la victoire.
    const moved = unitById(result.state, unitId);
    ui.cursor = { x: moved.x, y: moved.y };
    const arrival = moveReport(result, unitId);
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, arrival);
      return;
    }
    announce(joinSentences(arrival, currentLine(result.state)), { assertive: true });
  }

  // Entrée sur une case, en visant où décoller : la confirmation si l'option
  // la demande, puis le décollage.
  function confirmLaunch(state) {
    const { unitId, cargoId } = ui.target;
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.target.refused"), { assertive: true });
      return;
    }
    const carried = unitById(state, unitId).cargo.find((unit) => unit.id === cargoId);
    const question = t("game.confirm.launch", { unit: unitName(carried), coordinate: coordinateOf(state, cell.x, cell.y), cost: cell.cost });
    confirmChoice(question, () => performLaunch(getSession(), cell));
  }

  // Le décollage est joué jusqu'à `cell` : l'unité part du transport, et
  // son compte rendu est celui d'un déplacement, précédé du décollage. Comme
  // après un déplacement, l'écran revient en exploration, le curseur sur
  // elle, et Entrée ouvre ce qui lui reste à faire. Restée à bord (heurtée
  // dès sa première case), le curseur reste sur le transport.
  function performLaunch(state, cell) {
    const { unitId: transportId, cargoId } = ui.target;
    const carried = unitById(state, transportId).cargo.find((unit) => unit.id === cargoId);
    ui.target = null;
    const result = launchUnit(state, content, transportId, cargoId, cell.x, cell.y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    commit(result.state);
    playMenuSound(result.launched ? STOP_SOUNDS[result.stop] : "refusal");
    // Du transport à sa case ; restée à bord, l'unité n'a pas de trajet.
    if (result.launched) soundscape.move(carried, [unitById(state, transportId), ...result.path]);
    const where = result.launched ? unitById(result.state, cargoId) : unitById(result.state, transportId);
    ui.cursor = { x: where.x, y: where.y };
    const report = moveReport(result, cargoId, t("game.launch.done", { unit: unitName(carried) }));
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return;
    }
    announce(joinSentences(report, currentLine(result.state)), { assertive: true });
  }

  // Entrée sur une case, en visant où déployer : la confirmation si l'option
  // la demande, puis le déploiement.
  function confirmDeploy(state) {
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.deploy.refused"), { assertive: true });
      return;
    }
    const question = t("game.confirm.deploy", { unit: nameRef(`unit.${ui.target.unitType}.name`), coordinate: coordinateOf(state, cell.x, cell.y) });
    confirmChoice(question, () => performDeploy(getSession(), cell));
  }

  // Le déploiement est joué sur `cell` : le compte rendu nomme la nouvelle
  // unité et les fonds qui restent, puis les unités furtives débusquées.
  // Le curseur part sur la nouvelle unité. Si la case cachait une unité
  // ennemie (l'unité qui déploie était interrompue) : le débusquage, puis
  // l'échec, rien de payé, et le curseur reste sur l'unité.
  function performDeploy(state, cell) {
    const { unitId, unitType } = ui.target;
    const result = deployUnit(state, content, unitId, unitType, cell.x, cell.y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    const source = unitById(result.state, unitId);
    ui.cursor = result.deployed ? { x: cell.x, y: cell.y } : { x: source.x, y: source.y };
    commit(result.state);
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: coordinateOf(result.state, unit.x, unit.y) });
    };
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    playMenuSound(result.deployed ? "select" : "refusal");
    const { funds } = result.state.factions.find((faction) => faction.id === source.faction);
    const parts = result.deployed
      ? [t("game.deploy.done", { unit: unitHere(result.unitId), funds }), ...flushed]
      : [...flushed, t("game.deploy.failed")];
    notice = parts.reduce(joinSentences);
    revealSelf();
  }

  // Entrée sur une case, en visant où tirer une fusée éclairante : la
  // confirmation si l'option la demande, puis le tir.
  function confirmFlare(state) {
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.target.refused"), { assertive: true });
      return;
    }
    confirmChoice(t("game.confirm.flare", { coordinate: coordinateOf(state, cell.x, cell.y) }), () => performFlare(getSession(), cell));
  }

  // La fusée est tirée sur `cell` : le compte rendu dit la case éclairée,
  // puis les unités furtives débusquées. Le curseur reste sur la case
  // éclairée, que le joueur va sans doute explorer, et en redit la ligne.
  function performFlare(state, cell) {
    const { unitId } = ui.target;
    const result = fireFlare(state, content, unitId, cell.x, cell.y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = { x: cell.x, y: cell.y };
    commit(result.state);
    playMenuSound("select");
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: coordinateOf(result.state, unit.x, unit.y) });
    };
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    notice = [t("game.flare.done", { coordinate: coordinateOf(result.state, cell.x, cell.y) }), ...flushed].reduce(joinSentences);
    revealSelf();
  }

  // Le compte rendu d'un déplacement joué (le résultat de moveUnit, ou de
  // launchUnit), pour l'unité `unitId` : où elle s'est arrêtée et pourquoi,
  // ce qu'elle a débusqué, les factions éliminées. `intro` : une phrase dite
  // d'abord (le décollage). Un décollage manqué (l'unité heurtée dès sa
  // première case, restée à bord) dit le heurt, puis qu'elle reste à bord.
  function moveReport(result, unitId, intro = null) {
    const aboard = result.launched === false;
    const where = (thing) => coordinateOf(result.state, thing.x, thing.y);
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: where(unit) });
    };
    // Une interruption, une embuscade, un blocage commencent par ce qui les
    // a causés (le repérage, la zone qui barre le chemin, l'unité heurtée),
    // puis où l'unité s'est arrêtée ; une arrivée, par l'arrivée, puis ce
    // qu'elle a repéré en se posant. Puis les unités furtives qu'elle
    // débusque (core/stealth.js).
    const spotted = result.spotted.length > 0 ? t("game.spotted", { units: result.spotted.map(unitHere) }) : null;
    const barred = result.barred && t("game.barred", { zone: zoneName(knownZoneAt(result.state, result.barred.x, result.barred.y)), coordinate: where(result.barred) });
    const struck = result.obstacle !== null ? t(result.stop === "ambushed" ? "game.ambush" : "game.block", { unit: unitHere(result.obstacle) }) : null;
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    const defeats = defeatsText(result.defeated);
    if (aboard) return withSentence([intro, spotted, struck, ...flushed, t("game.launch.failed")].filter(Boolean).reduce(joinSentences), defeats);
    const coordinate = where(unitById(result.state, unitId));
    const parts = {
      arrived: () => [t("game.moved", { coordinate }), spotted],
      interrupted: () => [spotted, barred, t("game.interrupted", { coordinate })],
      ambushed: () => [spotted, struck, t("game.stopped", { coordinate })],
      blocked: () => [spotted, struck, t("game.stopped", { coordinate })],
    }[result.stop]();
    return withSentence([intro, ...parts, ...flushed].filter(Boolean).reduce(joinSentences), defeats);
  }

  // Entrée sur une case, en visant une cible : l'attaque si la case porte une
  // cible valide, unité ou zone, sinon le refus, qui dit pourquoi.
  function confirmAttack(state) {
    const { x, y } = ui.cursor;
    const target = attackTargetAt(state, x, y);
    if (target) {
      confirmUnitAttack(state, target);
      return;
    }
    if (isZoneTarget(x, y)) {
      confirmZoneAttack(state, x, y);
      return;
    }
    playMenuSound("refusal");
    announce(t(isInAttackRange(state, x, y) ? "game.attack.refused_invalid" : "game.attack.refused_range"), { assertive: true });
  }

  // La liste des cibles valides (Tab), unités et zones mêlées dans l'ordre
  // de lecture : chacune dit sa case et la prévision, comme au survol, et
  // Entrée l'attaque. Échap revient à la carte, toujours en visant, le
  // curseur où il était.
  function openTargetList(state) {
    const units = ui.target.targetIds.map((id) => unitById(state, id)).map((unit) => ({ x: unit.x, y: unit.y, unit }));
    const targets = byReadingOrder([...units, ...ui.target.zoneCells]);
    const menu = {
      title: "game.attack.list.title",
      closable: true,
      entries: targets.map((target) => ({
        // Un texte déjà composé, passé tel quel par un gabarit qui ne fait
        // que le recopier.
        label: "game.attack.list.entry",
        labelParams: { text: target.unit ? forecastText(state, target.unit) : zoneForecastText(state, target.x, target.y) },
        onActivate: () => (target.unit ? confirmUnitAttack(getSession(), target.unit) : confirmZoneAttack(getSession(), target.x, target.y)),
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // L'attaque de l'unité `target`, ou de la zone en (x, y), après la
  // confirmation si l'option la demande : la question redit la prévision.
  function confirmUnitAttack(state, target) {
    confirmChoice(t("game.confirm.attack", { forecast: forecastText(state, target) }), () => performAttack(getSession(), target));
  }
  function confirmZoneAttack(state, x, y) {
    confirmChoice(t("game.confirm.attack", { forecast: zoneForecastText(state, x, y) }), () => performZoneAttack(getSession(), x, y));
  }

  // La zone en (x, y) est attaquée, et le compte rendu dit son intégrité
  // avant et après, et si elle devient neutre, puis les factions éliminées
  // (une zone de recrutement perdue peut épuiser une faction). Le curseur
  // revient sur la case de l'unité qui a attaqué ; une partie gagnée ouvre
  // le menu de victoire. La faction qui joue ne perd jamais à ce geste.
  function performZoneAttack(state, x, y) {
    const { unitId } = ui.target;
    const attacker = unitById(state, unitId);
    const result = attackZone(state, content, unitId, x, y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = { x: attacker.x, y: attacker.y };
    commit(result.state);
    playMenuSound("select");
    // La zone nommée d'après l'état d'AVANT : sa faction d'alors.
    const { before, after, neutralized } = result.attack;
    const report = withSentence(
      t("game.attack.zone_hit", { zone: zoneName(result.zone), before, after, neutralized: neutralized ? "yes" : "no" }),
      defeatsText(result.defeated)
    );
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return;
    }
    notice = report;
    revealSelf();
  }

  // L'attaque est jouée sur `target`, et son compte rendu dit les dégâts
  // reçus de part et d'autre, puis les factions éliminées. Le curseur revient
  // sur la case de l'unité qui a attaqué. Si la faction qui joue a perdu, le
  // tour suivant s'annonce ensuite ; si la partie est gagnée, le menu de
  // victoire s'ouvre (par-dessus la liste des cibles s'il en vient : revenir
  // au menu principal les referme tous).
  function performAttack(state, target) {
    const { unitId } = ui.target;
    const attacker = unitById(state, unitId);
    const result = attackUnit(state, content, unitId, target.id);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = { x: attacker.x, y: attacker.y };
    commit(result.state);
    playMenuSound("select");
    // Les noms d'après l'état d'AVANT : une unité neutralisée n'est plus
    // dans le nouveau.
    let report = t("game.attack.hit", damageParams(target, result.attack));
    if (result.riposte) report = joinSentences(report, t("game.attack.riposte", damageParams(attacker, result.riposte)));
    // La montée de niveau de celle qui a neutralisé l'autre : elle a survécu,
    // donc le nouvel état la nomme.
    if (result.promoted) {
      const promoted = unitById(result.state, result.promoted.unitId);
      report = joinSentences(report, t("game.attack.promoted", { unit: unitName(promoted), level: result.promoted.level }));
    }
    // La faction qui joue a pu perdre à ce geste : la main passe alors, et
    // les factions de l'ordinateur passent leur tour jusqu'à un joueur.
    const passed = result.turnEnded ? passToPlayer(result) : result;
    report = withSentence(report, defeatsText(passed.defeated));
    if (passed.winner !== null) {
      openVictoryMenu(passed.state, passed.winner, report);
      return;
    }
    if (result.turnEnded) {
      placeCursorForTurn(passed.state);
      turnPending = true;
      historyPending = pref("historyAtTurnStart") && hasHistoryEvents(passed.state);
    }
    notice = report;
    revealSelf();
  }

  // Entrée sur une case, en visant où débarquer : le débarquement si c'en est
  // une, sinon le refus.
  function confirmUnload(state) {
    const cell = targetCell(ui.cursor.x, ui.cursor.y);
    if (!cell) {
      playMenuSound("refusal");
      announce(t("game.unload.refused"), { assertive: true });
      return;
    }
    confirmUnloadAt(state, cell);
  }

  // Le débarquement en `cell`, après la confirmation si l'option la demande.
  function confirmUnloadAt(state, cell) {
    const carried = unitById(state, ui.target.unitId).cargo.find((unit) => unit.id === ui.target.cargoId);
    confirmChoice(t("game.confirm.unload", { unit: unitName(carried), coordinate: coordinateOf(state, cell.x, cell.y) }), () => performUnload(getSession(), cell));
  }

  // La liste des cases de débarquement (Tab), dans l'ordre de lecture,
  // chacune dite comme au survol ; Entrée y débarque. Échap revient à la
  // carte, toujours en visant.
  function openUnloadList(state) {
    const menu = {
      title: "game.unload.list.title",
      closable: true,
      entries: byReadingOrder(ui.target.cells).map((cell) => ({
        label: "game.entry",
        labelParams: { text: cellText(state, content, cell.x, cell.y) },
        onActivate: () => confirmUnloadAt(getSession(), cell),
      })),
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // Le débarquement est joué en `cell`. Le compte rendu : l'unité débarquée,
  // puis les unités furtives débusquées, par l'arrêt du transport ou par
  // elle ; ou, si la case cachait une unité ennemie, son débusquage puis
  // l'échec (« Débusquage : infanterie verte 1 en C - 9. Débarquement
  // impossible. »), avec le son de refus, comme une embuscade. Le curseur va
  // sur l'unité débarquée, ou, après un échec, revient sur le transport ; le
  // transport a fini son tour dans les deux cas.
  function performUnload(state, cell) {
    const { unitId: transportId, cargoId } = ui.target;
    const transport = unitById(state, transportId);
    const carried = transport.cargo.find((unit) => unit.id === cargoId);
    const result = unloadUnit(state, content, transportId, cargoId, cell.x, cell.y);
    if (result.status !== "ok") {
      refuseUnexpected(result.status);
      return;
    }
    ui.target = null;
    ui.cursor = result.unloaded ? { x: cell.x, y: cell.y } : { x: transport.x, y: transport.y };
    commit(result.state);
    const unitHere = (id) => {
      const unit = unitById(result.state, id);
      return t("game.unit_at", { unit: unitName(unit), coordinate: coordinateOf(result.state, unit.x, unit.y) });
    };
    const flushed = result.revealed.map((id) => t("game.revealed", { unit: unitHere(id) }));
    playMenuSound(result.unloaded ? "select" : "refusal");
    if (result.unloaded) soundscape.move(carried, [transport, cell]);
    const parts = result.unloaded
      ? [t("game.unload.done", { unit: unitName(carried), coordinate: coordinateOf(result.state, cell.x, cell.y) }), ...flushed]
      : [...flushed, t("game.unload.failed")];
    const report = withSentence(parts.reduce(joinSentences), defeatsText(result.defeated));
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return;
    }
    notice = report;
    revealSelf();
  }

  // La partie est gagnée : un menu qui ne se ferme pas, le compte rendu du
  // geste (attaque ou capture) dit avant lui, la victoire en titre (les factions de l'équipe
  // gagnante encore en jeu : une équipe n'est jamais nommée), et une entrée
  // qui ramène au menu principal.
  function openVictoryMenu(state, team, report) {
    const winners = state.factions.filter((faction) => faction.team === team && !faction.defeated);
    const menu = {
      title: "game.victory",
      titleParams: { factions: winners.map((faction) => t(`faction.${faction.id}.name`)) },
      closable: false,
      notice: report,
      entries: [{ label: "game.victory.quit", onActivate: () => endGame() }],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // --- Fin du tour -------------------------------------------------------------

  // Maj+F ou « Finir le tour » du menu pause. Sans unité en attente, ou si le
  // joueur a coupé le menu de fin de tour : le tour se finit tout de suite.
  // Sinon : le menu de fin de tour.
  function requestEndTurn() {
    const waiting = waitingItems(getSession(), content);
    if (waiting.length === 0 || !pref("endTurnReview")) {
      if (!endTurnNow()) revealSelf();
      return;
    }
    openEndTurnMenu(waiting);
  }

  // Le menu de fin de tour : la question et le nombre d'unités en attente (en
  // lecture seule : le curseur s'y ouvre, un Entrée trop rapide ne fait
  // rien), une entrée par unité en attente, qui referme tout et y mène le
  // curseur, puis « Confirmer la fin de tour ». Les unités y sont nommées
  // sans leur couleur : toutes sont de la faction qui joue.
  function openEndTurnMenu(waiting) {
    const state = getSession();
    // Une zone, sans sa couleur comme les unités : « Base en C - 1, peut
    // recruter ».
    const zoneEntry = (zone) => ({
      label: "game.end_turn.zone",
      labelParams: { zone: t(`zone.${zone.type}.name`), coordinate: coordinateOf(state, zone.x, zone.y) },
      onActivate: () => {
        landOn(getSession(), zone);
        revealSelf();
      },
    });
    const unitEntry = (unit) => ({
      label: "game.end_turn.unit",
      labelParams: {
        unit: withIntegrity(numbered(t(`unit.${unit.type}.name`), unit), unit),
        coordinate: coordinateOf(state, unit.x, unit.y),
        ground: groundText(state, content, unit.x, unit.y),
        status: unitProgress(unit),
      },
      onActivate: () => {
        landOn(getSession(), unit);
        revealSelf();
      },
    });
    const menu = {
      title: "game.end_turn.title",
      closable: true,
      entries: [
        { label: "game.end_turn.question", labelParams: { waiting: waitingCountText(waiting) } },
        ...waiting.map((item) => (isWaitingZone(item) ? zoneEntry(item) : unitEntry(item))),
        {
          label: "game.end_turn.confirm",
          onActivate: () => {
            if (!endTurnNow()) revealSelf();
          },
        },
      ],
    };
    pushScreen(makeMenuScreen(menu, t));
  }

  // « 3 unités peuvent encore agir. Une zone peut recruter. », chaque phrase
  // seulement s'il y a de quoi la dire.
  function waitingCountText(waiting) {
    const zones = waiting.filter(isWaitingZone).length;
    const units = waiting.length - zones;
    const parts = [units > 0 ? t("game.end_turn.units", { count: units }) : null, zones > 0 ? t("game.end_turn.zones", { count: zones }) : null];
    return parts.filter(Boolean).reduce(joinSentences);
  }

  // Finit le tour ; la prochaine annonce de l'écran dira le nouveau, précédé
  // des factions éliminées au passage (épuisement, vérifié au début du tour).
  // -> vrai si la partie est gagnée : le menu de victoire est alors ouvert,
  // par-dessus les menus d'où la fin de tour a été demandée (revenir au menu
  // principal les referme tous), et l'écran n'a rien à redire.
  function endTurnNow() {
    const result = passToPlayer(endTurn(getSession(), content));
    ui.target = null;
    const report = defeatsText(result.defeated);
    if (result.winner !== null) {
      openVictoryMenu(result.state, result.winner, report);
      return true;
    }
    placeCursorForTurn(result.state);
    turnPending = true;
    historyPending = pref("historyAtTurnStart") && hasHistoryEvents(result.state);
    notice = report;
    return false;
  }

  // La main vient de passer (`result` : celui d'une transaction qui finit le
  // tour, { state, defeated, winner }) : les factions de l'ordinateur passent
  // à leur tour jusqu'à un joueur (ai/index.js), et le nouvel état est
  // posé. -> le même résultat, mis à jour : ses éliminations comptent aussi
  // celles des tours passés.
  function passToPlayer(result) {
    if (result.winner !== null) {
      commit(result.state);
      return result;
    }
    const computer = playComputerTurns(result.state, content);
    commit(computer.state);
    return { state: computer.state, defeated: [...result.defeated, ...computer.defeated], winner: computer.winner };
  }

  // L'écran de passage (voir needsHandover) : un menu qui ne se ferme pas,
  // le tour qui commence en titre, sa seule entrée le commence. Refermé, il
  // révèle l'écran de partie, qui annonce alors le tour (et ouvre
  // l'historique s'il y a lieu). `intro` : dit avant le titre.
  function openHandover(state, intro) {
    const menu = {
      title: "game.handover.title",
      titleParams: { faction: t(`faction.${state.currentFaction}.name`) },
      closable: false,
      notice: intro,
      entries: [{ label: "game.handover.start", onActivate: () => popScreen() }],
    };
    // Sous un menu la carte continue de sonner, mais pas sous celui-ci : elle
    // dirait au joueur suivant ce qui entourait le curseur du précédent.
    soundscape.silence();
    pushScreen(makeMenuScreen(menu, t));
  }

  // --- L'historique ----------------------------------------------------------

  // Le menu de l'historique (core/history.js) : une entrée par évènement,
  // dans l'ordre chronologique, rendue par historyText. Les en-têtes de tour
  // sont des lignes en lecture seule ; Entrée sur un évènement qui a une
  // case referme le menu et y amène le curseur. Tab et Maj+Tab vont à
  // l'en-tête suivant ou précédent (view/heading-menu.js).
  //   notice : dit avant le titre (l'annonce du tour qui commence) ;
  //   atStart : le curseur part de la première entrée (le début de ce qui
  //             s'est passé depuis son tour), sinon de la plus récente.
  function openHistoryMenu(state, { notice: intro = null, atStart = false } = {}) {
    const events = journalOf(state);
    if (events.length === 0) {
      playMenuSound("refusal");
      announce(t("history.empty"), { assertive: true });
      return;
    }
    const headings = events.flatMap((event, i) => (HEADER_KINDS.includes(event.kind) ? [i] : []));
    const menu = {
      title: "history.title",
      closable: true,
      notice: intro,
      cursor: atStart ? 0 : events.length - 1,
      entries: events.map((event) => {
        const cell = historyCell(event);
        const entry = { label: "history.entry", labelParams: { text: historyText(state, event) } };
        if (cell) {
          entry.onActivate = () => {
            landOn(getSession(), cell);
            revealSelf();
          };
        }
        return entry;
      }),
    };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // --- Le journal de l'IA (mode debug) -----------------------------------------

  // Ce que l'IA penserait à la place de chaque faction, dans l'état présent
  // (ai/journal.js, doc/ai.md/"Le journal") : un en-tête par faction, la
  // première ligne de son journal, puis le reste, en lecture seule. Chaque
  // faction d'après ce qu'ELLE sait : un instrument de développement, qui
  // montre l'ennemi. Les lignes sont en français ; les noms, ceux du jeu.
  function openAiJournal(state) {
    const names = {
      faction: (id) => t(`faction.${id}.name`),
      unit: unitName,
      zone: zoneName,
      cell: (x, y) => coordinateOf(state, x, y),
    };
    const lines = [];
    const headings = [];
    for (const faction of state.factions) {
      headings.push(lines.length);
      lines.push(...aiJournal(state, content, faction.id, names));
    }
    const menu = {
      title: "debug.journal.title",
      closable: true,
      entries: lines.map((text) => ({ label: "debug.journal.line", labelParams: { text } })),
    };
    pushScreen(makeHeadingMenuScreen(menu, headings, t));
  }

  // --- Le contrat d'écran --------------------------------------------------------

  const screen = {
    // Entrée en jeu, ou retour après un menu refermé : où l'on est, précédé
    // du nouveau tour s'il vient de commencer, et du résultat du dernier
    // geste s'il y en a un.
    onEnter() {
      enterCount += 1;
      const state = getSession();
      if (state !== ui.game) {
        // Première entrée, ou partie remplacée sous l'écran (import) : aucune
        // position à garder, le curseur part du coin.
        ui.game = state;
        ui.target = null;
        ui.cursor = { x: 0, y: 0 };
        ui.cursors = {};
        ui.cursorOwner = null;
        // Une autre partie : rien de ce que repérait le scanner n'y vaut.
        scanner.reset();
        placeCursorForTurn(state);
        turnPending = true;
      }
      // L'analyse de la carte (régions, passages), d'avance : une
      // demi-seconde sur une grande carte, qu'on attend volontiers en
      // entrant en partie, pas en ouvrant un menu (la vue d'ensemble, M).
      // Gardée ensuite en cache : ce n'est qu'une comparaison, sauf quand un
      // QG vient de tomber (au retour du menu d'actions de la capture).
      geography.cached(state);
      // Un tour qui commence sous le brouillard, entre joueurs au clavier :
      // l'écran de passage d'abord, rien d'autre. Le compte rendu du geste
      // qui a fini le tour précédent (ou les éliminations qu'il a causées)
      // se dit avec lui : il est pour le joueur qui passe la main.
      const turnKey = `${state.turn}:${state.currentFaction}`;
      if (turnPending && handedOver !== turnKey && needsHandover(state)) {
        handedOver = turnKey;
        const intro = notice;
        notice = null;
        openHandover(state, intro);
        return;
      }
      soundscape.wake();
      // Un tour qui commence, avec de quoi lire : l'historique s'ouvre, précédé
      // de ce que l'écran aurait dit avant la case.
      if (historyPending) {
        historyPending = false;
        const intro = notice ? joinSentences(notice, turnStartText(state)) : turnStartText(state);
        notice = null;
        turnPending = false;
        openHistoryMenu(state, { notice: intro, atStart: true });
        return;
      }
      if (onReturn) {
        const reply = onReturn;
        onReturn = null;
        reply();
        return;
      }
      let text = currentLine(state);
      if (turnPending) text = joinSentences(turnStartText(state), text);
      if (notice) text = joinSentences(notice, text);
      announce(text, { assertive: true });
      notice = null;
      turnPending = false;
    },

    // À chaque frame, même quand un menu couvre l'écran (main.js), à la
    // différence d'onFrame : un menu ouvert aussitôt après une flèche
    // figerait sinon les sons en plein glissement. `ui.game` et pas la
    // session : une partie importée sous un menu attend que l'écran l'ait
    // prise en charge, et placé son curseur.
    animateSound(deltaMs) {
      soundscape.onFrame(deltaMs, ui.game, ui.cursor);
    },

    onExit() {
      soundscape.silence();
    },

    onKeyDown(event) {
      const state = getSession();
      // Le scanner et les informations d'abord : les mêmes dans tous les
      // modes.
      const scan = resolveAction(SCANNER_BINDINGS, event.key, event.mods);
      if (scan) {
        event.preventDefault();
        scanner.onAction(scan, state);
        return;
      }
      const threat = resolveAction(THREAT_BINDINGS, event.key, event.mods);
      if (threat) {
        event.preventDefault();
        onThreatAction(threat, state);
        return;
      }
      const sweep = resolveAction(RADAR_BINDINGS, event.key, event.mods);
      if (sweep) {
        event.preventDefault();
        radar.onAction(sweep, state);
        return;
      }
      const info = resolveAction(INFO_BINDINGS, event.key, event.mods);
      if (info) {
        event.preventDefault();
        onInfoAction(info, state);
        return;
      }
      const bindings = ui.target ? AIMS[ui.target.kind].bindings : MAP_BINDINGS;
      // Le curseur, le même dans tous les modes, puis la table du mode.
      const action = resolveAction(CURSOR_BINDINGS, event.key, event.mods) ?? resolveAction(bindings, event.key, event.mods);
      if (!action) return;
      // Les flèches et l'espace ne doivent jamais faire défiler la page.
      event.preventDefault();

      if (MOVES[action]) {
        const [dx, dy, steps] = MOVES[action];
        // Un saut s'arrête au bord : il avance de ce qu'il peut.
        const clamp = (value, size) => Math.min(Math.max(value, 0), size - 1);
        const x = clamp(ui.cursor.x + dx * steps, state.terrain[0].length);
        const y = clamp(ui.cursor.y + dy * steps, state.terrain.length);
        if (x === ui.cursor.x && y === ui.cursor.y) {
          // Déjà au bord : la butée s'entend ET se lit (étoile), jamais le son seul.
          playMenuSound("block");
          announceMenuLine(currentLine(state), true);
          return;
        }
        moveCursor(state, x, y);
        return;
      }
      if (ui.target) onTargetAction(action, state);
      else onMapAction(action, state);
    },

    // Aide des touches (lib/help.js) : la table du mode courant ; les touches
    // globales sont ajoutées par main.js.
    helpSections: () => [{ id: ui.target ? AIMS[ui.target.kind].help : "map", include: (action) => !action.startsWith("debug") || isDebugEnabled() }, { id: "cursor" }, { id: "scanner" }, { id: "radar" }, { id: "threats" }, { id: "info" }],

    setNotice(text) {
      notice = text;
    },
  };
  return screen;
}
