import test from 'node:test';
import assert from 'node:assert/strict';
import { slotLevels, slotReason } from '../spellSlots.js';
import { spellRollFrom } from '../spellcasting.js';

const slots = [{ level: 1, total: 4, used: 4 }, { level: 2, total: 2, used: 1 }, { level: 6, total: 1, used: 0, kind: 'arcano' }];

test('solo se ofrecen espacios libres que sirvan para el conjuro', () => {
  assert.deepEqual(slotLevels(slots, 1), [2]);
  assert.deepEqual(slotLevels(slots, 6), [6]);
  assert.deepEqual(slotLevels(slots, 0), []);
  assert.deepEqual(slotLevels(null, 8), [8, 9]);
  assert.equal(slotReason(slots, 1), null);
  assert.equal(slotReason(null, 5), null);
  assert.match(slotReason([slots[0]], 1), /No te quedan/);
  assert.match(slotReason([slots[0]], 3), /No tienes espacios de nivel 3/);
});

test('la tirada suma todas las partes del conjuro', () => {
  const roll = spellRollFrom({ name: 'Elda' }, { name: 'Tormenta', level: 4 }, { slotLevel: 5, roll: { kind: 'dano', dice: ['3d8', '4d6 - 1'] } });
  assert.deepEqual(roll.groups.map(({ sides, results }) => [sides, results.length]), [[8, 3], [6, 4]]);
  assert.equal(roll.modifier, -1);
  assert.equal(roll.total, roll.groups.flatMap(({ results }) => results).reduce((sum, { kept }) => sum + kept, -1));
  assert.match(roll.label, /daño \(espacio de nivel 5\)/);
  assert.equal(spellRollFrom({}, { level: 6 }, { slotLevel: 6, roll: { kind: 'curacion', dice: ['70'] } }), null);
});
