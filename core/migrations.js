// LES MIGRATIONS DE L'ÉTAT — d'une version de la forme de l'état à la
// suivante (doc/save.md/"Changer la forme de l'état"). La version courante et
// la liste de ce que chacune a apporté sont dans core/game.js
// (STATE_VERSION), à côté de la forme qu'elles décrivent ; la sauvegarde les
// applique à la relecture (view/save-storage.js), avant la validation.

import { MAX_INTEGRITY, isContentId, isPlainObject, numberUnits } from "./game.js";
import { GROUND_FIELDS } from "./history.js";

// Les migrations de l'état, pour un contenu donné : { n: un état de la
// version n -> le même état dans la version n + 1 }. Le contenu est reçu
// comme partout dans le core : une migration peut en avoir besoin (la
// réserve de munitions d'un type d'unité).
// La donnée reçue n'est pas encore validée : une migration ne suppose rien de
// sa forme, et rend telle quelle une donnée qu'elle ne comprend pas (la
// validation qui suit la refusera).
// Aucune migration de 1 vers 2 : un plateau de démonstration ne devient pas
// une partie, et une sauvegarde de la version 1 est refusée.
export function stateMigrations(content) {
  // Chaque unité de `data` passée par `change`, si la forme le permet.
  const mapUnits = (data, change) => {
    if (!isPlainObject(data) || !Array.isArray(data.units)) return data;
    return { ...data, units: data.units.map((unit) => (isPlainObject(unit) ? change(unit) : unit)) };
  };
  return {
    // Personne n'avait encore passé son tour.
    2: (data) => mapUnits(data, (unit) => ({ ...unit, passed: false })),
    // Avant le combat, toute unité était indemne et pleinement armée, et
    // aucune faction n'avait perdu.
    3: (data) => {
      const armed = mapUnits(data, (unit) => ({
        ...unit,
        integrity: MAX_INTEGRITY,
        ammo: isContentId(content.units, unit.type) ? content.units[unit.type].ammo : 0,
      }));
      if (!isPlainObject(armed) || !Array.isArray(armed.factions)) return armed;
      return { ...armed, factions: armed.factions.map((faction) => (isPlainObject(faction) ? { ...faction, defeated: false } : faction)) };
    },
    // Avant les zones, aucune carte n'en avait.
    4: (data) => (isPlainObject(data) ? { ...data, zones: [] } : data),
    // Avant les fonds, personne n'en avait.
    5: (data) => {
      if (!isPlainObject(data) || !Array.isArray(data.factions)) return data;
      return { ...data, factions: data.factions.map((faction) => (isPlainObject(faction) ? { ...faction, funds: 0 } : faction)) };
    },
    // Avant la capture, personne n'avait capturé.
    6: (data) => mapUnits(data, (unit) => ({ ...unit, captured: false })),
    // Les numéros, dans l'ordre des ids, comme à la création d'une partie.
    7: (data) => {
      if (!isPlainObject(data) || !Array.isArray(data.units)) return data;
      return { ...data, units: numberUnits(data.units) };
    },
    // Avant l'historique, rien n'était raconté : il commence vide.
    8: (data) => (isPlainObject(data) ? { ...data, history: [] } : data),
    // Avant les niveaux, aucune unité n'avait d'expérience.
    9: (data) => mapUnits(data, (unit) => ({ ...unit, level: 0, experience: 0 })),
    // Avant le brouillard, chaque faction voyait tout : elle sait le vrai
    // propriétaire de chaque zone.
    10: (data) => {
      if (!isPlainObject(data) || !Array.isArray(data.zones) || !Array.isArray(data.factions)) return data;
      const ids = data.factions.map((faction) => faction?.id);
      const zones = data.zones.map((zone) => (isPlainObject(zone) ? { ...zone, known: Object.fromEntries(ids.map((id) => [id, zone.faction])) } : zone));
      return { ...data, fog: false, zones };
    },
    // Avant les journaux, chaque faction voyait tout : chacune encore en jeu
    // reçoit l'historique commun, qui s'élaguera au début de son tour ; une
    // faction vaincue, rien.
    11: (data) => {
      if (!isPlainObject(data) || !Array.isArray(data.factions)) return data;
      const { history, ...rest } = data;
      const journals = Object.fromEntries(
        data.factions.map((faction) => [faction?.id, faction?.defeated ? [] : structuredClone(history)])
      );
      return { ...rest, journals };
    },
    // Avant la furtivité, personne ne se cachait.
    12: (data) => mapUnits(data, (unit) => ({ ...unit, hidden: false })),
    // Avant l'interruption, un déplacement allait toujours à son terme :
    // personne n'avait de points dépensés à reprendre, ni de place sans
    // arrêt. (Une unité « moved » le dit déjà : elle ne bouge plus.)
    13: (data) => mapUnits(data, (unit) => ({ ...unit, spent: 0, halted: false })),
    // Avant le transport, personne ne transportait rien.
    14: (data) => mapUnits(data, (unit) => ({ ...unit, cargo: [] })),
    // Les entrées d'embarquement et de débarquement reçoivent la zone de la
    // case qu'elles nomment en dernier (celle du transport, celle du
    // débarquement), telle qu'elle est aujourd'hui : celle du moment n'a pas
    // été gardée. Un transport non vu, rien.
    15: (data) => {
      if (!isPlainObject(data) || !isPlainObject(data.journals) || !Array.isArray(data.zones)) return data;
      const groundOf = (cell) => {
        const zone = isPlainObject(cell) ? data.zones.find((other) => isPlainObject(other) && other.x === cell.x && other.y === cell.y) : null;
        return zone ? { type: zone.type, faction: zone.faction } : null;
      };
      const withGround = (event) => {
        if (!isPlainObject(event)) return event;
        if (event.kind === "embark") return { ...event, ground: groundOf(event.transportAt) };
        if (event.kind === "unload") return { ...event, ground: groundOf(event.to) };
        return event;
      };
      const journals = Object.fromEntries(
        Object.entries(data.journals).map(([id, journal]) => [id, Array.isArray(journal) ? journal.map(withGround) : journal])
      );
      return { ...data, journals };
    },
    // Chaque entrée reçoit le sol des cases qu'elle cite : la zone gardée
    // quand l'entrée en avait une (l'arrivée vue d'un déplacement, la case
    // du transport, celle du débarquement), sinon celle d'aujourd'hui. Le
    // champ `ground` disparaît.
    16: (data) => {
      if (!isPlainObject(data) || !isPlainObject(data.journals) || !Array.isArray(data.zones)) return data;
      const zoneOf = (cell) => {
        const zone = data.zones.find((other) => isPlainObject(other) && other.x === cell.x && other.y === cell.y);
        return zone ? { type: zone.type, faction: zone.faction } : null;
      };
      const kept = { move: "to", embark: "transportAt", unload: "to" };
      const withGrounds = (event) => {
        if (!isPlainObject(event) || !Object.hasOwn(GROUND_FIELDS, event.kind)) return event;
        const { ground, ...rest } = event;
        const cited = GROUND_FIELDS[event.kind].filter((field) => isPlainObject(event[field]));
        const grounds = Object.fromEntries(
          cited.map((field) => [field, field === kept[event.kind] && isPlainObject(ground) ? ground : zoneOf(event[field])])
        );
        return { ...rest, grounds };
      };
      const journals = Object.fromEntries(
        Object.entries(data.journals).map(([id, journal]) => [id, Array.isArray(journal) ? journal.map(withGrounds) : journal])
      );
      return { ...data, journals };
    },
    // Avant les fusées éclairantes, aucune n'était allumée.
    17: (data) => (isPlainObject(data) ? { ...data, flares: [] } : data),
    // Avant les matériaux, aucun n'avait été dépensé : chaque unité, à bord
    // comme sur la carte, a sa réserve pleine.
    18: (data) => {
      const stocked = (unit) => ({ ...unit, materials: isContentId(content.units, unit.type) ? content.units[unit.type].materials : 0 });
      return mapUnits(data, (unit) => {
        const full = stocked(unit);
        return Array.isArray(unit.cargo) ? { ...full, cargo: unit.cargo.map((carried) => (isPlainObject(carried) ? stocked(carried) : carried)) } : full;
      });
    },
    // Avant le réglage, le revenu de base était celui des règles, 100. Écrit
    // en dur, et non lu dans config/rules.js : c'est la valeur qui valait
    // alors, quelle que soit celle des règles aujourd'hui.
    19: (data) => (isPlainObject(data) ? { ...data, baseIncome: 100 } : data),
    // Aucun carnet : rien n'était noté.
    20: (data) => (isPlainObject(data) ? { ...data, notes: {} } : data),
    // Avant les tempéraments, l'ordinateur jouait sans style : équilibré.
    // Écrit en dur, comme le revenu de base : la valeur qui valait alors.
    21: (data) =>
      isPlainObject(data) && Array.isArray(data.factions)
        ? { ...data, factions: data.factions.map((faction) => (isPlainObject(faction) ? { ...faction, temper: "balanced" } : faction)) }
        : data,
    // Aucune zone n'avait passé son tour : la marque n'existait pas.
    22: (data) => (isPlainObject(data) ? { ...data, passedZones: [] } : data),
  };
}
