import { db } from '../db.js';
import { syncBossResources } from './bossActions.js';
import { dragonSizes } from './dragonFootprint.js';
import { groupFactor, personalities, phases, primordialStats, reachedPhase } from './primordial.js';

// Persistencia de la fase, la escala y la memoria del Primordial. Todo viaja en
// el mismo JSON que las heridas, así que sobrevive a una recarga del servidor.
function read(id) {
  const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND primordial_parts IS NOT NULL').get(id);
  return row ? { row, state: JSON.parse(row.primordial_parts) } : null;
}

/** Mezcla cambios en el estado. Un valor null borra esa clave. */
export function patchDragon(id, patch) {
  db.prepare('UPDATE combatants SET primordial_parts = json_patch(primordial_parts, ?) WHERE id = ?')
    .run(JSON.stringify(patch), id);
}

/** Avanza la fase según los PG generales. Devuelve la nueva o null. */
export function advancePhase(id) {
  const dragon = read(id);
  if (!dragon || !(dragon.row.hp_current > 0)) return null;
  const before = dragon.state.phase ?? 1;
  const phase = reachedPhase(dragon.row.hp_current, dragon.row.hp_max, before);
  if (phase === before) return null;
  patchDragon(id, { phase });
  return phases.find((entry) => entry.id === phase);
}

/** Recuerda cuánto daño le ha hecho cada PJ. */
export function rememberThreat(id, characterId, damage) {
  const dragon = read(id);
  if (dragon && damage > 0) patchDragon(id, { threat: { [characterId]: (dragon.state.threat?.[characterId] ?? 0) + damage } });
}

const hpFor = (group) => Math.round(primordialStats.hp * groupFactor(group ?? 1));
const partIds = ['head', 'leftWing', 'rightWing', 'frontLeft', 'frontRight', 'hindLeft', 'hindRight', 'tail'];

function unhurt({ row, state }) {
  return row.hp_current === row.hp_max && partIds.every((part) => state[part] == null);
}

function setGroup({ row, state }, group, extra = {}) {
  // Si el DM escribió otros PG a mano, se respetan.
  if (row.hp_max === hpFor(state.group)) {
    db.prepare('UPDATE combatants SET hp_max = ?, hp_current = ? WHERE id = ?').run(hpFor(group), hpFor(group), row.id);
  }
  patchDragon(row.id, { group, ...extra });
  syncBossResources(row.id);
}

/** Al empezar el encuentro, o al entrar otro PJ, ajusta los PG al número de PJ, si sigue intacto. */
export function scaleDragonsForParty(campaignId) {
  const players = db.prepare("SELECT COUNT(*) AS n FROM characters WHERE campaign_id = ? AND kind = 'pj'").get(campaignId).n;
  for (const { id } of db.prepare('SELECT id FROM combatants WHERE campaign_id = ? AND primordial_parts IS NOT NULL').all(campaignId)) {
    const dragon = read(id);
    if (!dragon.state.groupFixed && unhurt(dragon)) setGroup(dragon, Math.max(1, Math.min(5, players)));
  }
}

/** Ajustes del DM que no dependen del espacio disponible. */
export function configureDragon(id, { size, group, personality }) {
  const dragon = read(id);
  if (!dragon) return { error: 'Este enemigo no es un Primordial' };
  if (size !== undefined && !dragonSizes[size]) return { error: 'Tamaño no válido' };
  if (personality !== undefined && !personalities.includes(personality)) return { error: 'Personalidad no válida' };
  if (group !== undefined) {
    if (!Number.isInteger(group) || group < 1 || group > 5) return { error: 'El grupo debe tener entre 1 y 5 jugadores' };
    if (!unhurt(dragon)) return { error: 'Ya está herido: sus PG no se pueden reajustar' };
    setGroup(dragon, group, { groupFixed: true });
  }
  patchDragon(id, { ...(size && { size }), ...(personality && { personality }) });
  return { ok: true };
}

/** Aturdimiento de una caída. Dura hasta el final de su próximo turno. */
export function markFallen(id, ownTurn) {
  patchDragon(id, { fallen: ownTurn ? 2 : 1 });
}

export function endDragonTurn(id) {
  const fallen = read(id)?.state.fallen;
  if (!fallen) return false;
  patchDragon(id, { fallen: fallen > 1 ? fallen - 1 : null });
  return fallen === 1;
}
