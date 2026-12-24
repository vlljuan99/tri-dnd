// Cuántos conjuros elige un personaje al crearse (SRD 5.1). Módulo puro: recibe
// la fila de `class_levels` y las características. El cliente tiene su espejo en
// client/src/lib/spellChoices.js para pintar el paso «Conjuros».
//
//   conocidos  bardo, hechicero, brujo y explorador: los aprende y ya los lanza
//   libro      mago: 6 conjuros a nivel 1 y 2 más por nivel; prepara INT + nivel
//   preparados clérigo y druida (SAB + nivel) y paladín (CAR + mitad del nivel)

const PREPARES = { cleric: 'wis', druid: 'wis', paladin: 'cha', wizard: 'int' };

const modifier = (score) => Math.floor(((score ?? 10) - 10) / 2);

/** Límites de elección, o null si esa clase no lanza conjuros a ese nivel. */
export function spellChoiceLimits({ classIndex, level, abilities, levelRow }) {
  if (!levelRow) return null;
  const maxLevel = (levelRow.spellSlots ?? []).findLastIndex((count) => count > 0) + 1;
  const cantrips = levelRow.cantripsKnown ?? 0;
  if (!maxLevel && !cantrips) return null;
  const ability = PREPARES[classIndex];
  if (!ability) return { mode: 'conocidos', cantrips, spells: levelRow.spellsKnown ?? 0, prepared: null, maxLevel };
  const prepared = maxLevel
    ? Math.max(1, modifier(abilities?.[ability]) + (classIndex === 'paladin' ? Math.floor(level / 2) : level))
    : 0;
  return classIndex === 'wizard'
    ? { mode: 'libro', cantrips, spells: 6 + 2 * (level - 1), prepared, maxLevel }
    : { mode: 'preparados', cantrips, spells: prepared, prepared, maxLevel };
}
