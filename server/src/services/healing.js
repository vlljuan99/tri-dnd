// Curación en la mesa: la comparten los conjuros del tablero y Segundo aliento.
// Nunca pasa de los PG máximos, no resucita y levanta a quien estaba a 0.
import { db } from '../db.js';
import { isBoardHealing } from '../rules/healing.js';
import { DEATH_STATES } from './combatLifecycle.js';
import { notifyCombatVisual } from './liveMap.js';
import { resetDeathSaves } from './turnEconomy.js';

/** Conjuros del compendio que curan desde el tablero, por índice. */
export function healingSpellIndexes() {
  return new Set(db.prepare("SELECT idx, data FROM srd_entries WHERE category = 'spells' AND json_extract(data, '$.heal_at_slot_level') IS NOT NULL")
    .all().filter((row) => isBoardHealing(JSON.parse(row.data), row.idx)).map((row) => row.idx));
}

export function vitalsOf(campaignId, target) {
  if (target.kind === 'personaje') {
    const character = db.prepare('SELECT hp_current AS hp, hp_max AS max FROM characters WHERE id = ?').get(target.character.id);
    const combatant = db.prepare("SELECT id, death_state FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
      .get(campaignId, target.character.id);
    return { ...character, combatantId: combatant?.id ?? null, dead: combatant?.death_state === DEATH_STATES.DEAD };
  }
  const row = target.combatant && db.prepare('SELECT id, hp_current AS hp, hp_max AS max FROM combatants WHERE id = ?').get(target.combatant.id);
  return row ? { hp: row.hp, max: row.max, combatantId: row.id, dead: false } : null;
}

/** Por qué no se puede curar a este objetivo, o null. */
export function healingBlock(campaignId, target, creatureType = null) {
  if (['undead', 'construct'].includes(creatureType)) return `La magia de curación no afecta a ${target.name}`;
  const vitals = vitalsOf(campaignId, target);
  if (!vitals || !Number.isInteger(vitals.hp) || !Number.isInteger(vitals.max)) return `${target.name} no lleva la cuenta de sus puntos de golpe`;
  if (vitals.dead) return `${target.name} ha muerto: la curación no puede devolverle la vida`;
  if (vitals.hp >= vitals.max) return `${target.name} ya tiene todos sus puntos de golpe`;
  return null;
}

/** Aplica la curación y devuelve los PG recuperados de verdad. */
export function applyHealing(campaignId, target, amount) {
  const vitals = vitalsOf(campaignId, target);
  if (!vitals || vitals.dead) return { healed: 0, revived: false };
  const next = Math.min(vitals.max, Math.max(0, vitals.hp) + Math.max(0, amount));
  const healed = next - vitals.hp;
  if (healed <= 0) return { healed: 0, revived: false };
  if (target.kind === 'personaje') {
    db.prepare("UPDATE characters SET hp_current = ?, updated_at = datetime('now') WHERE id = ?").run(next, target.character.id);
    if (vitals.combatantId) resetDeathSaves(vitals.combatantId);
  } else {
    const row = db.prepare('SELECT conditions FROM combatants WHERE id = ?').get(vitals.combatantId);
    const conditions = JSON.parse(row.conditions || '[]').filter((name) => name !== 'inconsciente');
    db.prepare('UPDATE combatants SET hp_current = ?, conditions = ? WHERE id = ?').run(next, JSON.stringify(conditions), vitals.combatantId);
  }
  notifyCombatVisual(campaignId, {
    type: 'heal',
    ...(target.kind === 'personaje' ? { characterId: target.character.id } : { mapTokenId: target.token.id }),
    value: healed,
  });
  return { healed, revived: vitals.hp <= 0 };
}
