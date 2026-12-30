import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEquip, isWearing, lostItems, suggestedSlot } from '../equipmentCompare.js';

const sword = { id: 'a', name: 'Espada', slot: 'mano-principal', srdIndex: 'longsword', weapon: { damageDice: '1d8', damageType: 'slashing', properties: ['versatile'], weaponCategory: 'Martial' } };
const shield = { id: 'b', name: 'Escudo', slot: 'escudo', armor: { category: 'Shield', base: 2, dexBonus: false } };
const maul = { id: 'c', name: 'Mazo', slot: null, srdIndex: 'maul', weapon: { damageDice: '2d6', damageType: 'bludgeoning', properties: ['heavy', 'two-handed'], weaponCategory: 'Martial' } };
const char = {
  kind: 'pj', level: 3, class_index: 'fighter', abilities: { str: 16, dex: 14 }, inventory: [sword, shield, maul],
  weapon_proficiencies: ['martial-weapons'], armor_proficiencies: ['all-armor'],
};
const row = (rows, label) => rows.find((entry) => entry.label === label);

test('comparar un arma a dos manos enseña el daño que gana y la CA que pierde', () => {
  const { current, rows } = compareEquip(char, maul, 'mano-principal');
  assert.equal(current.name, 'Espada');
  assert.deepEqual(row(rows, 'Tu CA'), { label: 'Tu CA', from: '14', to: '12', better: 'peor' });
  assert.equal(row(rows, 'Daño').better, 'mejor');
  assert.match(row(rows, 'Daño').to, /^2d6\+3/);
  assert.equal(row(rows, 'Ataque').better, null);
  assert.equal(row(rows, 'Propiedades').to, 'pesada, a dos manos');
});

test('un sitio vacío se compara con nada y se propone antes que uno ocupado', () => {
  const dagger = { id: 'd', name: 'Daga', slot: null, weapon: { damageDice: '1d4', damageType: 'piercing', properties: ['light'] } };
  assert.equal(suggestedSlot([sword, dagger], dagger), 'mano-secundaria');
  const { current, rows } = compareEquip({ ...char, inventory: [sword, dagger] }, dagger, 'mano-secundaria');
  assert.equal(current, null);
  assert.equal(row(rows, 'Daño').from, '—');
  assert.equal(row(rows, 'Competencia').to, 'No');
});

test('una combinación reconoce si está puesta y qué le falta', () => {
  const favorite = { items: [{ id: 'a', name: 'Espada', slot: 'mano-principal' }, { id: 'b', name: 'Escudo', slot: 'escudo' }] };
  assert.equal(isWearing(favorite, char.inventory), true);
  assert.equal(isWearing(favorite, [sword]), false);
  assert.deepEqual(lostItems(favorite, [sword]), ['Escudo']);
});
