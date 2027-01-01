import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPELL_INTENTS, magicSummary, matchingIntents, recommendedSpells, spellChoiceLimits, spellRowFacts, splitSpells, toggleSpell, validateSpellChoice } from '../spellChoices.js';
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

// Recorte real del SRD, el mismo que usan las pruebas del servidor.
const srd = JSON.parse(readFileSync(new URL('../../../../server/src/services/__tests__/helpers/creatorSrd.json', import.meta.url), 'utf8'));
const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
const caster = (classIndex, level) => {
  const found = srd.levels.find((each) => each.class_index === classIndex && each.level === level);
  const levelRow = row(parse(found.spell_slots), found.cantrips_known, found.spells_known);
  const entries = srd.entries.filter(({ category }) => category === 'spells').map((each) => ({ index: each.index, name: each.index, data: parse(each.data) }))
    .filter(({ data }) => data.classes.some(({ index }) => index === classIndex))
    .map(({ index, name, data }) => ({ index, name, meta: { level: data.level, hasDamage: data.damage?.length > 0, heals: Boolean(data.heal_at_slot_level) } }));
  return { levelRow, entries };
};

test('mago, clérigo y bardo se comparan al mismo nivel con la tabla real', () => {
  const same = { int: 14, wis: 14, cha: 14 };
  const expected = {
    1: { wizard: ['libro', 3, 6, 3, 1], cleric: ['preparados', 3, 3, 3, 1], bard: ['conocidos', 2, 4, null, 1] },
    3: { wizard: ['libro', 3, 10, 5, 2], cleric: ['preparados', 3, 5, 5, 2], bard: ['conocidos', 2, 6, null, 2] },
  };
  for (const [level, classes] of Object.entries(expected)) {
    for (const [classIndex, [mode, cantrips, spells, prepared, maxLevel]] of Object.entries(classes)) {
      const input = { classIndex, level: Number(level), abilities: same, levelRow: caster(classIndex, Number(level)).levelRow };
      assert.deepEqual(spellChoiceLimits(input), { mode, cantrips, spells, prepared, maxLevel }, `${classIndex} ${level}`);
      assert.deepEqual(serverLimits(input), spellChoiceLimits(input), `${classIndex} ${level} (servidor)`);
    }
  }
  const summary = (classIndex, ability) => magicSummary({ classIndex, level: 1, abilities: same, levelRow: caster(classIndex, 1).levelRow, ability });
  assert.deepEqual(summary('bard', 'cha'), { cantrips: '2', spells: '4 conocidos', ready: 'Todos, sin preparar', change: 'Uno al subir de nivel', slots: '2 de nivel 1', ability: 'CAR' });
  assert.equal(summary('wizard', 'int').ready, 'Prepara 3 al día');
  assert.equal(magicSummary({ classIndex: 'fighter', level: 1, abilities: same, levelRow: row([]) }), null);
});

test('cada intención propone una selección completa, válida y editable', () => {
  for (const classIndex of ['wizard', 'cleric', 'bard']) {
    const { entries, levelRow } = caster(classIndex, 1);
    const limits = spellChoiceLimits({ classIndex, level: 1, abilities: { int: 14, wis: 14, cha: 14 }, levelRow });
    const proposals = SPELL_INTENTS.map(({ id }) => {
      const spells = recommendedSpells({ classIndex, entries, limits, intent: id });
      assert.deepEqual(validateSpellChoice(spells, limits), {}, `${classIndex} ${id}`);
      assert.ok(matchingIntents({ classIndex, entries, limits, spells }).includes(id));
      const edited = toggleSpell(spells, entries.find(({ index }) => index === spells.known.at(-1).index), limits);
      assert.deepEqual(matchingIntents({ classIndex, entries, limits, spells: edited }), []);
      return spells.known.map(({ index }) => index).sort().join();
    });
    // El bardo de nivel 1 solo tiene un conjuro de daño: dos propuestas coinciden.
    assert.ok(new Set(proposals).size >= SPELL_INTENTS.length - 1, classIndex);
  }
});

test('cada conjuro resume alcance, componentes y concentración', () => {
  assert.equal(spellRowFacts({ range: '60 feet', components: ['V', 'S'], concentration: true, ritual: false }), '60 pies · V, S · Concentración');
  assert.equal(spellRowFacts({ range: 'Touch', components: ['V', 'S', 'M'], ritual: true }), 'Toque · V, S, M · Ritual');
  assert.equal(spellRowFacts({}), '');
});
