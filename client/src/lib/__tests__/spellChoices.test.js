import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendedSpells, spellChoiceLimits, splitSpells, toggleSpell, validateSpellChoice } from '../spellChoices.js';
import { spellChoiceLimits as serverLimits } from '../../../../server/src/rules/spellChoices.js';

const row = (slots, cantripsKnown = null, spellsKnown = null) => ({ spellSlots: slots, cantripsKnown, spellsKnown });
const entry = (index, level, meta = {}) => ({ index, name: index, translated: true, meta: { level, ...meta } });
const abilities = { int: 16, wis: 14, cha: 8 };

test('los límites siguen el SRD y coinciden con los del servidor', () => {
  const cases = [
    [{ classIndex: 'wizard', level: 1, abilities, levelRow: row([2], 3) }, { mode: 'libro', cantrips: 3, spells: 6, prepared: 4, maxLevel: 1 }],
    [{ classIndex: 'wizard', level: 3, abilities, levelRow: row([4, 2], 3) }, { mode: 'libro', cantrips: 3, spells: 10, prepared: 6, maxLevel: 2 }],
    [{ classIndex: 'cleric', level: 1, abilities, levelRow: row([2], 3) }, { mode: 'preparados', cantrips: 3, spells: 3, prepared: 3, maxLevel: 1 }],
    [{ classIndex: 'paladin', level: 2, abilities, levelRow: row([2]) }, { mode: 'preparados', cantrips: 0, spells: 1, prepared: 1, maxLevel: 1 }],
    [{ classIndex: 'warlock', level: 3, abilities, levelRow: row([0, 2], 2, 4) }, { mode: 'conocidos', cantrips: 2, spells: 4, prepared: null, maxLevel: 2 }],
    [{ classIndex: 'ranger', level: 1, abilities, levelRow: row([0, 0], null, 0) }, null],
    [{ classIndex: 'fighter', level: 1, abilities, levelRow: row([]) }, null],
  ];
  for (const [input, expected] of cases) {
    assert.deepEqual(spellChoiceLimits(input), expected, input.classIndex);
    assert.deepEqual(serverLimits(input), expected, input.classIndex);
  }
});

test('elegir respeta los topes y prepara lo que se puede lanzar', () => {
  const limits = { mode: 'libro', cantrips: 1, spells: 3, prepared: 2, maxLevel: 1 };
  let spells = { known: [], prepared: [], slotsUsed: { 1: 1 } };
  for (const item of [entry('luz', 0), entry('otro-truco', 0), entry('a', 1), entry('b', 1), entry('c', 1), entry('d', 1), entry('alto', 2)]) {
    spells = toggleSpell(spells, item, limits);
  }
  assert.deepEqual(spells.known.map(({ index }) => index), ['luz', 'a', 'b', 'c']);
  assert.deepEqual(spells.prepared, ['a', 'b']);
  assert.deepEqual(spells.slotsUsed, { 1: 1 });
  assert.deepEqual(validateSpellChoice(spells, limits), {});
  assert.match(validateSpellChoice({ ...spells, prepared: ['a', 'b', 'c'] }, limits).prepared, /Puedes preparar 2/);
  spells = toggleSpell(spells, entry('a', 1), limits);
  assert.deepEqual(spells.prepared, ['b']);
  assert.match(validateSpellChoice(spells, limits).spells, /Elige 3 conjuros: llevas 2/);
  assert.deepEqual(validateSpellChoice(undefined, null), {});
});

test('la selección recomendada llena los cupos sin pasarse', () => {
  const entries = [entry('sacred-flame', 0), entry('mending', 0), entry('bane', 1), entry('cure-wounds', 1, { heals: true }), entry('inventado', 1, { hasDamage: true })];
  const result = recommendedSpells({ classIndex: 'cleric', entries, limits: { mode: 'preparados', cantrips: 1, spells: 2, prepared: 2, maxLevel: 1 } });
  const { cantrips, spells } = splitSpells(result.known);
  assert.deepEqual(cantrips.map(({ index }) => index), ['sacred-flame']);
  assert.deepEqual(spells.map(({ index }) => index), ['cure-wounds', 'inventado']);
  assert.deepEqual(result.prepared, ['cure-wounds', 'inventado']);
});
