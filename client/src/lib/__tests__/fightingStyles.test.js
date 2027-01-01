import test from 'node:test';
import assert from 'node:assert/strict';
import { computeArmorClass } from '../equipment.js';
import { fightingStyleSlots, withStyle } from '../fightingStyles.js';
import { levelSteps, recommendedChoices } from '../levelUp.js';
import { computeArmorClass as serverArmorClass } from '../../../../server/src/rules/equipment.js';

const armor = { slot: 'armadura', armor: { category: 'Heavy', base: 16, dexBonus: false } };
const shield = { slot: 'escudo', armor: { category: 'Shield', base: 2 } };
const option = (index, automatic = false) => ({ index, name: index, automatic });

test('Defensa suma lo mismo en cliente y servidor, y solo con armadura, clase y nivel', () => {
  const cases = [
    ['fighter', 1, 'fighter-fighting-style-defense', [armor], 17],
    ['fighter', 1, 'fighter-fighting-style-defense', [armor, shield], 19],
    ['fighter', 1, 'fighter-fighting-style-defense', [shield], 12],
    ['fighter', 1, 'fighter-fighting-style-archery', [armor], 16],
    ['paladin', 1, 'fighting-style-defense', [armor], 16],
    ['paladin', 2, 'fighting-style-defense', [armor], 17],
    ['ranger', 2, 'ranger-fighting-style-defense', [armor], 17],
    ['wizard', 5, 'fighter-fighting-style-defense', [armor], 16],
  ];
  for (const [class_index, level, style, inventory, expected] of cases) {
    const sheet = { class_index, level, inventory, abilities: { dex: 10 }, wizard_data: { fightingStyles: [style] } };
    assert.equal(computeArmorClass(sheet), expected, `${class_index} ${level} ${style}`);
    assert.equal(serverArmorClass(sheet), expected, `${class_index} ${level} ${style} (servidor)`);
    assert.equal(serverArmorClass({ ...sheet, wizard_data: JSON.stringify(sheet.wizard_data) }), expected);
  }
  assert.equal(computeArmorClass({ inventory: [armor], abilities: {} }), 16, 'una ficha sin asistente no falla');
});

test('los huecos dependen del nivel y la subclase y no repiten estilo', () => {
  const options = [option('fighter-fighting-style-defense', true), option('fighter-fighting-style-dueling')];
  const detail = { fighting_styles_resolved: [{ feature: 'a', level: 1, subclass: null, options }, { feature: 'b', level: 10, subclass: 'champion', options }] };
  const hero = { level: 10, subclass: { index: 'champion' }, wizard_data: { fightingStyles: ['fighting-style-protection', 'fighter-fighting-style-defense'] } };
  assert.equal(fightingStyleSlots({ ...hero, level: 9 }, detail).length, 1);
  assert.equal(fightingStyleSlots({ ...hero, subclass: null }, detail).length, 1);
  const slots = fightingStyleSlots(hero, detail);
  assert.deepEqual(slots.map(({ chosen }) => chosen?.index), ['fighter-fighting-style-defense', undefined], 'el de otra clase se ignora');
  assert.deepEqual(slots[1].options.map(({ index }) => index), ['fighter-fighting-style-dueling']);
  assert.deepEqual(withStyle(slots, 1, 'fighter-fighting-style-dueling'), ['fighter-fighting-style-defense', 'fighter-fighting-style-dueling']);
});

test('la subida propone un estilo solo cuando toca', () => {
  const state = { toLevel: 2, missing: [], hp: { roll: null }, choices: { spells: [] }, options: { abilityPoints: 0, subclasses: [], spells: null, fightingStyles: [option('x'), option('fighting-style-defense', true)] } };
  assert.deepEqual(levelSteps(state).map(({ id }) => id), ['pg', 'estilo', 'resumen']);
  assert.equal(recommendedChoices(state, { class_index: 'paladin' }).fightingStyle, 'fighting-style-defense');
  assert.ok(!('fightingStyle' in recommendedChoices({ ...state, options: { ...state.options, fightingStyles: [] } }, {})));
});
