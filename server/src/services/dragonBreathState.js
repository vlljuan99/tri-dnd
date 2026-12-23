import { db } from '../db.js';

// Persistencia del gran aliento. Las reglas puras están en dragonBreath.js.
const rechargeOn = { 1: 5, 2: 4, 3: 4 };

// Solo en pruebas: fija el dado de recarga para que el turno sea predecible.
function rechargeDie() {
  const fixed = process.env.NODE_ENV === 'test' && Number(process.env.TRIDND_TEST_RECHARGE);
  return fixed || 1 + Math.floor(Math.random() * 6);
}

function setBreath(combatantId, breath) {
  db.prepare("UPDATE combatants SET primordial_parts = json_set(primordial_parts, '$.breath', json(?)) WHERE id = ?")
    .run(JSON.stringify(breath), combatantId);
}

export function storePreparedBreath(combatantId, cells) {
  setBreath(combatantId, { cells: cells.map(({ x, y }) => [x, y]) });
}

/**
 * Inicio del turno del dragón. Consume la preparación antes de resolverla, así
 * que ni una reconexión ni un cambio de control pueden repetirla. Después tira
 * la recarga con 1d6.
 */
export function startBreathTurn(combatant) {
  const state = combatant?.primordial_parts && combatant.hp_current > 0 ? JSON.parse(combatant.primordial_parts) : null;
  const breath = state?.breath;
  if (!breath) return null;
  const roll = rechargeDie();
  const recharged = roll >= rechargeOn[state.phase ?? 1];
  if (recharged) {
    db.prepare("UPDATE combatants SET primordial_parts = json_remove(primordial_parts, '$.breath') WHERE id = ?").run(combatant.id);
  } else setBreath(combatant.id, { spent: true });
  return { cells: breath.cells?.map(([x, y]) => ({ x, y })) ?? null, roll, recharged };
}

/** El dragón derrotado pierde lo que estuviera preparando. */
export function dropBreath(combatantId) {
  db.prepare(`UPDATE combatants SET primordial_parts = json_set(primordial_parts, '$.breath', json('{"spent":true}'))
    WHERE id = ? AND json_extract(primordial_parts, '$.breath.cells') IS NOT NULL`).run(combatantId);
}

/** Un encuentro nuevo, o salir del modo por turnos, lo deja disponible. */
export function resetBreath(campaignId) {
  db.prepare(`UPDATE combatants SET primordial_parts = json_remove(primordial_parts, '$.breath')
    WHERE campaign_id = ? AND primordial_parts IS NOT NULL`).run(campaignId);
}
