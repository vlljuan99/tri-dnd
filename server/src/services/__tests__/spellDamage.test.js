import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSpell } from '../../rules/spellDamage.js';
import { spellDamageParts } from '../spellAreas.js';
import { buildMeta } from '../srdShape.js';

const ref = (index) => ({ index });
const slots = (type, dice) => ({ damage_type: ref(type), damage_at_slot_level: dice });

test('un solo tipo: la lista queda idéntica al objeto anterior', () => {
  const fireball = slots('fire', { 3: '8d6', 4: '9d6' });
  const fireBolt = { damage_type: ref('fire'), damage_at_character_level: { 1: '1d10', 5: '2d10' } };
  for (const [level, damage] of [[3, fireball], [0, fireBolt]]) {
    const before = { index: 'conjuro', level, damage };
    const now = { index: 'conjuro', level, damage: [damage] };
    assert.deepEqual(normalizeSpell(now), before);
    assert.equal(normalizeSpell(before), before, 'el formato anterior no se toca');
    assert.deepEqual(now.damage, [damage], 'no modifica la entrada');
  }
});

test('dos tipos: conserva los dados y el tipo de cada parte', () => {
  const cases = [
    ['ice-storm', 4, [slots('bludgeoning', { 4: '2d8', 5: '3d8' }), slots('cold', { 4: '4d6', 5: '4d6' })], '2d8 + 4d6', '3d8 + 4d6'],
    ['flame-strike', 5, [slots('fire', { 5: '4d6', 6: '4d6 OR 5d6' }), slots('radiant', { 5: '4d6', 6: '4d6 OR 5d6' })], '4d6 + 4d6', '4d6 + 5d6'],
    ['meteor-swarm', 9, [slots('fire', { 9: '20d6' }), slots('bludgeoning', { 9: '20d6' })], '20d6 + 20d6'],
    // Uno que la API añada mañana no necesita estar en ninguna tabla.
    ['nuevo', 1, [slots('acid', { 1: '1d4' }), slots('thunder', { 1: '1d6' })], '1d4 + 1d6'],
  ];
  for (const [index, level, damage, ...expected] of cases) {
    const now = normalizeSpell({ index, level, damage });
    expected.forEach((notation, step) => {
      assert.equal(now.damage.damage_at_slot_level[level + step], notation);
      const parts = spellDamageParts(now, 20, level + step);
      assert.deepEqual(parts, notation.split(' + ').map((dice, i) => ({ dice, type: damage[i].damage_type.index })));
      if (index === 'nuevo') return;
      const before = { index, level, damage: slots(damage[0].damage_type.index, { [level + step]: notation }) };
      assert.deepEqual(spellDamageParts(before, 20, level + step), parts, `${index} con el formato anterior`);
    });
  }
});

test('la lista vacía es un conjuro sin daño y el daño sin tipo se conserva', () => {
  assert.equal('damage' in normalizeSpell({ index: 'light', damage: [] }), false);
  assert.equal(buildMeta('spells', { damage: [] }).hasDamage, false);
  assert.equal(buildMeta('spells', { damage: [slots('fire', { 1: '1d6' })] }).hasDamage, true);
  assert.deepEqual(normalizeSpell({ damage: [{ damage_at_slot_level: { 7: '10d6' } }] }).damage, { damage_at_slot_level: { 7: '10d6' } });
  assert.equal(normalizeSpell(null), null);
});
