import test from 'node:test';
import assert from 'node:assert/strict';
import { armorClassOrigin, compareLoadouts, describeLoadout, equipmentTraits } from '../wizardLoadout.js';
import { autoEquipWizardItems, deriveWizardPreview } from '../wizardPreview.js';

const weapon = (id, name, damageDice, properties, extra = {}) => ({ id, srdIndex: id, name, qty: 1, slot: null,
  weapon: { damageDice, damageType: 'slashing', weaponCategory: 'Martial', weaponRange: 'Melee', properties, ...extra } });
const longsword = weapon('longsword', 'Espada larga', '1d8', ['versatile'], { versatileDice: '1d10' });
const greatsword = weapon('greatsword', 'Espadón', '2d6', ['heavy', 'two-handed']);
const shortsword = weapon('shortsword', 'Espada corta', '1d6', ['finesse', 'light']);
const shield = { id: 'shield', name: 'Escudo', qty: 1, slot: null, armor: { category: 'Shield', base: 2, dexBonus: false } };
const chain = { id: 'chain', name: 'Cota de malla', qty: 1, slot: null, armor: { category: 'Heavy', base: 16, dexBonus: false } };
const base = { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 };
const loadout = (...items) => describeLoadout(deriveWizardPreview(
  { kind: 'pj', level: 1, skill_proficiencies: [], wizard_data: { baseAbilities: base }, inventory: autoEquipWizardItems(items) },
  { classDetail: { hit_die: 10, weapon_proficiencies_resolved: ['martial-weapons'] } },
));

test('escudo frente a arma a dos manos: defensa, manos, acción y mochila', () => {
  const guarded = loadout(chain, longsword, shield);
  const heavy = loadout(chain, greatsword, shield);
  assert.equal(guarded.ac, 18);
  assert.equal(guarded.offHand, 'Escudo');
  assert.deepEqual(guarded.backpack, []);
  assert.equal(heavy.offHand, 'Ocupada por Espadón');
  assert.deepEqual(heavy.backpack, [{ id: 'shield', name: 'Escudo', qty: 1 }]);
  assert.deepEqual(compareLoadouts(guarded, heavy).map(({ label, text }) => `${label}: ${text}`), [
    'Defensa: CA 18 → 16', 'Manos: Espadón (a dos manos)', 'Acción: Espadón +5 · 2d6+3 cortante', 'A la mochila: Escudo',
  ]);
  assert.deepEqual(compareLoadouts(heavy, heavy), []);
});

test('la versátil usa dos manos solo sin escudo y dos ligeras dan un ataque adicional sin modificador', () => {
  assert.ok(loadout(longsword).actions.some(({ text }) => text === 'Espada larga +5 · 1d10+3 cortante'));
  assert.equal(loadout(longsword, shield).actions.length, 1);
  const pair = loadout(shortsword, { ...shortsword, id: 'otra' });
  assert.deepEqual(pair.actions[1], { label: 'Acción adicional', text: 'Espada corta +5 · 1d6 cortante' });
  assert.equal(loadout(longsword, shortsword).actions[1].label, 'Acción, otra mano');
  assert.ok(compareLoadouts(pair, loadout(greatsword)).some(({ text }) => text === 'Pierdes el segundo ataque'));
});

test('la CA muestra su origen y el tope de Destreza', () => {
  const character = (inventory, dex = 18) => ({ abilities: { dex }, inventory });
  assert.equal(armorClassOrigin(character([])), 'Base 10 · DES +4');
  const scale = { name: 'Escamas', slot: 'armadura', armor: { category: 'Medium', base: 14, dexBonus: true, maxBonus: 2 } };
  assert.equal(armorClassOrigin(character([scale, { ...shield, slot: 'escudo' }])), 'Escamas 14 · DES +2 (máximo de la armadura) · Escudo +2');
  assert.equal(armorClassOrigin(character([{ ...chain, slot: 'armadura' }])), 'Cota de malla 16, sin DES');
});

test('los rasgos de un objeto dicen cuántas manos pide', () => {
  assert.equal(equipmentTraits({ meta: { damage: { dice: '2d6' }, properties: ['two-handed'] } }), 'Daño 2d6 · a dos manos');
  assert.equal(equipmentTraits({ meta: { armorCategory: 'Shield', armorClass: { base: 2 } } }), 'CA +2 · una mano');
  assert.equal(equipmentTraits({ meta: {} }), null);
});
