// Espejo de lectura de `services/spellSlots.js`: qué espacios sirven para un
// conjuro. `slots` es `character.spell_slots`; null significa sin límite.

export function slotLevels(slots, spellLevel) {
  const level = Number(spellLevel) || 0;
  if (!level) return [];
  if (!slots) return Array.from({ length: 10 - level }, (_, index) => level + index);
  return slots
    .filter((slot) => slot.used < slot.total && (slot.level === level || (slot.level > level && slot.kind !== 'arcano')))
    .map((slot) => slot.level);
}

/** Motivo por el que no se puede lanzar, o null. */
export function slotReason(slots, spellLevel) {
  const level = Number(spellLevel) || 0;
  if (!level || slotLevels(slots, level).length) return null;
  return slots.some((slot) => slot.level >= level)
    ? `No te quedan espacios de nivel ${level} o superior.`
    : `No tienes espacios de nivel ${level}.`;
}
