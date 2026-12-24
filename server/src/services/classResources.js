// Gasto de los recursos de clase (Segundo aliento, Oleada de acción, Indomable).
import { db } from '../db.js';
import { classResources, resourcesAfterRest } from '../rules/classFeatures.js';

const read = (characterId) => db.prepare('SELECT id, kind, class_index, level, class_resources FROM characters WHERE id = ?').get(characterId);
const spentOf = (row) => JSON.parse(row.class_resources || '{}');

export function resourcesFor(row) {
  return row.kind === 'pj' ? classResources(row.class_index, row.level, spentOf(row)) : [];
}

export function resourceLeft(characterId, key) {
  const row = read(characterId);
  return (row && resourcesFor(row).find((entry) => entry.key === key)?.left) ?? 0;
}

/** Gasta un uso. Devuelve false si no queda ninguno. */
export function spendResource(characterId, key) {
  if (!resourceLeft(characterId, key)) return false;
  const spent = spentOf(read(characterId));
  db.prepare('UPDATE characters SET class_resources = ? WHERE id = ?')
    .run(JSON.stringify({ ...spent, [key]: (Number(spent[key]) || 0) + 1 }), characterId);
  return true;
}

/** Devuelve lo que repone un descanso ('corto' o 'largo'). ¿Cambió algo? */
export function restoreResources(characterId, rest) {
  const row = read(characterId);
  const before = row.class_resources || '{}';
  const after = JSON.stringify(resourcesAfterRest(row.class_index, spentOf(row), rest));
  if (before === after) return false;
  db.prepare('UPDATE characters SET class_resources = ? WHERE id = ?').run(after, characterId);
  return true;
}
