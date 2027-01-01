import test from 'node:test';
import assert from 'node:assert/strict';
import { spellAimValidation, spellArea, spellAreaCells, spellDamageNotation, spellDamageParts, spellRays } from '../spellAreas.js';

test('normaliza esfera y pinta todas las casillas de su radio', () => {
  const area = spellArea({ area_of_effect: { type: 'sphere', size: 10 } });
  assert.deepEqual(area, { type: 'sphere', size: 2, width: 1 });
  const cells = spellAreaCells({ origin: { x: 0, y: 0 }, aim: { x: 3, y: 3 }, area });
  assert.equal(cells.length, 13);
  assert.equal(cells.some((cell) => cell.x === 5 && cell.y === 3), true);
  assert.equal(cells.some((cell) => cell.x === 6 && cell.y === 3), false);
});

test('el cono sale del lanzador en la dirección elegida', () => {
  const cells = spellAreaCells({
    origin: { x: 0, y: 0 },
    aim: { x: 3, y: 0 },
    area: { type: 'cone', size: 3, width: 1 },
  });
  assert.equal(cells.some((cell) => cell.x === 3 && cell.y === 2), true);
  assert.equal(cells.some((cell) => cell.x === -1 && cell.y === 0), false);
});

test('valida alcance y elige el daño de truco o espacio', () => {
  assert.equal(spellAimValidation({ range: '30 feet' }, { x: 0, y: 0 }, { x: 7, y: 0 }).ok, false);
  assert.equal(spellDamageNotation({ damage: { damage_at_character_level: { 1: '1d10', 5: '2d10' } } }, 7), '2d10');
  assert.equal(spellDamageNotation({ level: 3, damage: { damage_at_slot_level: { 3: '8d6', 4: '9d6' } } }, 7, 4), '9d6');
});

test('el daño combinado conserva sus dos tipos y Dormir no hace daño', () => {
  const spell = (index, type, dice) => ({ index, level: 1, damage: { ...(type && { damage_type: { index: type } }), damage_at_slot_level: { 1: dice } } });
  assert.deepEqual(spellDamageParts(spell('ice-storm', 'bludgeoning', '2d8 + 4d6'), 9), [{ dice: '2d8', type: 'bludgeoning' }, { dice: '4d6', type: 'cold' }]);
  assert.deepEqual(spellDamageParts(spell('magic-missile', 'force', '3d4 + 3'), 9), [{ dice: '3d4 + 3', type: 'force' }]);
  assert.deepEqual(spellDamageParts(spell('heat', 'fire', '1d8 + MOD'), 9), [{ dice: '1d8 + MOD', type: 'fire' }]);
  assert.deepEqual(spellDamageParts(spell('sleep', null, '5d8'), 9), []);
});

test('los conjuros de varios rayos crecen con el espacio o con el nivel', () => {
  assert.deepEqual([2, 3, 9].map((slot) => spellRays({ index: 'scorching-ray' }, 5, slot)), [3, 4, 10]);
  assert.deepEqual([1, 5, 11, 17].map((level) => spellRays({ index: 'eldritch-blast' }, level)), [1, 2, 3, 4]);
  assert.equal(spellRays({ index: 'fire-bolt' }, 17), 1);
});

test('el daño en lista del SRD equivale al objeto antiguo y conserva los dos tipos', () => {
  const fire = { damage_type: { index: 'fire' }, damage_at_slot_level: { 3: '8d6', 4: '9d6' } };
  const cantrip = { damage_type: { index: 'fire' }, damage_at_character_level: { 1: '1d10', 5: '2d10' } };
  for (const [level, damage] of [[3, fire], [0, cantrip]]) {
    assert.deepEqual(spellDamageParts({ level, damage: [damage] }, 7, 4), spellDamageParts({ level, damage }, 7, 4));
    assert.equal(spellDamageNotation({ level, damage: [damage] }, 7, 4), spellDamageNotation({ level, damage }, 7, 4));
  }
  const storm = { index: 'ice-storm', level: 4, damage: [
    { damage_type: { index: 'bludgeoning' }, damage_at_slot_level: { 4: '2d8' } },
    { damage_type: { index: 'cold' }, damage_at_slot_level: { 4: '4d6' } },
  ] };
  assert.deepEqual(spellDamageParts(storm, 9), [{ dice: '2d8', type: 'bludgeoning' }, { dice: '4d6', type: 'cold' }]);
  assert.equal(spellDamageNotation(storm, 9), '2d8 + 4d6');
  assert.deepEqual(spellDamageParts({ level: 1, damage: [] }, 9), []);
  assert.equal(spellDamageNotation({ level: 1, damage: [] }, 9), null);
});

test('un objeto con tipos adicionales reparte cada dado a su tipo', () => {
  const data = { index: 'nuevo', level: 1, damage: {
    damage_type: { index: 'fire' }, extra_damage_types: [{ index: 'cold' }], damage_at_slot_level: { 1: '2d8 + 4d6' },
  } };
  assert.deepEqual(spellDamageParts(data, 1), [{ dice: '2d8', type: 'fire' }, { dice: '4d6', type: 'cold' }]);
});
