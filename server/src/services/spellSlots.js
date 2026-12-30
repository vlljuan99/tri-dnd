// Espacios de conjuro de un PJ. Los máximos salen de la progresión de su clase
// (`class_levels`); lo gastado vive en `characters.spells.slotsUsed` y solo lo
// escribe el servidor. Las fichas del DM y las clases sin progresión de
// conjuros (las personalizadas) lanzan sin límite.
import { db } from '../db.js';
import { classLevel } from './classProgression.js';
import { slotsFor } from '../../../shared/turnRules.mjs';

const spellsOf = (character) => JSON.parse(character.spells || '{}');

/**
 * `[{ level, total, used, kind }]`, o null si lanza sin límite. `kind` marca la
 * magia de pacto del brujo ('pacto', un solo nivel, vuelve con el descanso
 * corto) y sus arcanos místicos ('arcano', uno por nivel de 6 a 9, solo para
 * conjuros de ese nivel).
 */
export function slotState(character) {
  if (character.kind === 'boss') return null;
  const progression = classLevel(character.class_index, character.level);
  if (!progression?.spellSlots.length) return null;
  return slotsFor(character.class_index, progression, spellsOf(character));
}

/** Espacio con el que se lanza: el pedido o, sin pedir ninguno, el más bajo libre. */
export function chooseSlot(character, spellLevel, requested = null) {
  if (spellLevel === 0) return { level: 0 };
  const wanted = requested == null ? null : Math.trunc(Number(requested));
  if (wanted != null && !(wanted >= spellLevel && wanted <= 9)) return { error: 'Nivel de espacio de conjuro no válido' };
  const slots = slotState(character);
  if (!slots) return { level: wanted ?? spellLevel };
  const usable = slots.filter(({ level, kind }) => level === spellLevel || (level > spellLevel && kind !== 'arcano'));
  if (wanted != null) {
    const slot = usable.find(({ level }) => level === wanted);
    if (!slot) return { error: `No tienes espacios de nivel ${wanted}` };
    return slot.used < slot.total ? { level: wanted } : { error: `No te quedan espacios de nivel ${wanted}` };
  }
  const free = usable.find(({ used, total }) => used < total);
  if (free) return { level: free.level };
  return { error: usable.length ? `No te quedan espacios de nivel ${spellLevel} o superior` : `No tienes espacios de nivel ${spellLevel}` };
}

function writeUsed(character, slot, used) {
  const spells = spellsOf(character);
  const spent = { ...spells.slotsUsed };
  if (slot.kind === 'pacto') for (const level of [1, 2, 3, 4, 5]) delete spent[level];
  spent[slot.level] = used;
  if (!used) delete spent[slot.level];
  db.prepare("UPDATE characters SET spells = ?, updated_at = datetime('now') WHERE id = ?")
    .run(JSON.stringify({ ...spells, slotsUsed: spent }), character.id);
}

const slotAt = (character, level) => slotState(character)?.find((slot) => slot.level === level);

/** Gasta un espacio ya elegido con `chooseSlot`. Devuelve cuántos quedan, o null sin límite. */
export function spendSlot(characterId, level) {
  const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(characterId);
  const slot = level > 0 ? slotAt(character, level) : null;
  if (!slot) return null;
  const used = Math.min(slot.total, slot.used + 1);
  writeUsed(character, slot, used);
  return slot.total - used;
}

/**
 * Recuerda el último conjuro de ataque lanzado desde la ficha, para poder tirar
 * su daño tras recargar sin volver a gastar. Con null se olvida.
 */
export function rememberCast(characterId, cast) {
  const { spells } = db.prepare('SELECT spells FROM characters WHERE id = ?').get(characterId);
  const { lastCast, ...rest } = JSON.parse(spells || '{}');
  if (!cast && !lastCast) return;
  db.prepare('UPDATE characters SET spells = ? WHERE id = ?').run(JSON.stringify(cast ? { ...rest, lastCast: cast } : rest), characterId);
}

export function adjustSlots(character, level, used) {
  const slot = slotAt(character, level);
  if (!slot) return { error: 'Ese personaje no tiene espacios de ese nivel' };
  if (!Number.isInteger(used) || used < 0 || used > slot.total) return { error: `Los gastados van de 0 a ${slot.total}` };
  writeUsed(character, slot, used);
  return { ...slot, used, before: slot.used };
}

/** Devuelve un espacio de un lanzamiento que no llegó a resolverse. */
export function refundSlot(characterId, level) {
  const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(characterId);
  const slot = character && level > 0 ? slotAt(character, level) : null;
  if (slot?.used) writeUsed(character, slot, slot.used - 1);
}

/** Crea un espacio con puntos de hechicería: llena uno gastado o añade otro. */
export function createSlot(character, level) {
  const slot = slotAt(character, level);
  if (slot?.used) return writeUsed(character, slot, slot.used - 1);
  const spells = spellsOf(character);
  const slotsExtra = { ...spells.slotsExtra, [level]: (Number(spells.slotsExtra?.[level]) || 0) + 1 };
  db.prepare("UPDATE characters SET spells = ?, updated_at = datetime('now') WHERE id = ?")
    .run(JSON.stringify({ ...spells, slotsExtra }), character.id);
}

/**
 * Recuperación arcana: `wanted` dice cuántos espacios de cada nivel. Comprueba
 * todo antes de tocar nada. Devuelve `{ error }` o `{ apply }`.
 */
export function planRecovery(character, wanted, budget) {
  const picks = Object.entries(wanted && typeof wanted === 'object' ? wanted : {})
    .map(([level, count]) => ({ level: Number(level), count })).filter(({ count }) => count !== 0);
  if (!picks.length) return { error: 'Elige qué espacios recuperas' };
  for (const { level, count } of picks) {
    if (!Number.isInteger(level) || level < 1 || !Number.isInteger(count) || count < 0) return { error: 'Selección no válida' };
    if (level > 5) return { error: 'No puedes recuperar espacios de nivel 6 o más' };
    if (count > (slotAt(character, level)?.used ?? 0)) return { error: `No tienes tantos espacios gastados de nivel ${level}` };
  }
  if (picks.reduce((sum, { level, count }) => sum + level * count, 0) > budget) return { error: `Los espacios pueden sumar ${budget} niveles como mucho` };
  return {
    picks,
    apply: () => {
      for (const { level, count } of picks) {
        const fresh = db.prepare('SELECT * FROM characters WHERE id = ?').get(character.id);
        const slot = slotAt(fresh, level);
        writeUsed(fresh, slot, slot.used - count);
      }
    },
  };
}

/** Devuelve los espacios de pacto. Falso si no había ninguno gastado. */
export function restorePactSlots(character) {
  const slot = slotState(character)?.find(({ kind, used }) => kind === 'pacto' && used > 0);
  if (slot) writeUsed(character, slot, 0);
  return Boolean(slot);
}

export function castNarration(name, data, level, remaining) {
  if (remaining != null) return `${name} lanza ${data.name} (espacio de nivel ${level}, ${remaining === 1 ? 'queda' : 'quedan'} ${remaining}).`;
  return `${name} lanza ${data.name}${level > Number(data.level) ? ` con un espacio de nivel ${level}` : ''}.`;
}
