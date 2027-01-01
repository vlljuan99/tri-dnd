import test from 'node:test';
import assert from 'node:assert/strict';
import { heroActions } from '../heroActions.js';

const base = {
  name: 'Alda', level: 1, class_index: 'fighter', inventory: [], skill_proficiencies: [], armor_proficiencies: [],
  weapon_proficiencies: ['simple-weapons', 'martial-weapons'], spells: { known: [], prepared: [] },
  abilities: { str: 16, dex: 14, con: 14, int: 16, wis: 10, cha: 8 },
};
const sword = { id: 'espada', name: 'Espada larga', slot: 'mano-principal', armor: null,
  weapon: { damageDice: '1d8', damageType: 'slashing', properties: [], weaponCategory: 'Martial', weaponRange: 'Melee' } };
const wizard = { hit_die: 6, saving_throws: [], weapon_proficiencies_resolved: ['dagger'], armor_proficiencies_resolved: [],
  spellcasting: { spellcasting_ability: { index: 'int' } } };
const spell = (index, level, fields) => ({ index, name: index, level, castingTime: '1 action', ...fields });
const mage = { ...base, class_index: 'wizard', skill_proficiencies: ['arcana'], spells: {
  known: [spell('rayo', 0, { attackType: 'ranged' }), spell('dormir', 1, { hasDamage: true }), spell('manos', 1, { hasDamage: true, dc: 'dex' }), spell('escudo', 1, { castingTime: '1 reaction', hasDamage: true })],
  prepared: ['dormir', 'escudo'],
} };
const slots = [{ level: 1, total: 2, used: 2 }];
const ids = (char, context) => heroActions(char, context).map(({ id }) => id);

test('salen del arma empuñada y de las competencias propias, con sus números', () => {
  const actions = heroActions({ ...base, inventory: [sword, { ...sword, id: 'mochila', slot: null }], skill_proficiencies: ['perception', 'athletics'] });
  assert.deepEqual(actions.map(({ id }) => id), ['espada', 'athletics', 'perception']);
  assert.match(actions[0].detail, /^\+5 para acertar, 1d8 \+ 3 de daño cortante/);
  assert.match(actions[1].detail, /1d20 \+5/);
});

test('un conjuro cuenta solo si está preparado, tiene espacio y no es una reacción', () => {
  assert.deepEqual(ids(mage, { classDetail: wizard, slots }), ['rayo', 'arcana', 'dormir']);
  assert.deepEqual(ids(mage, { classDetail: wizard, slots: [] }), ['rayo', 'arcana', 'desarmado']);
  const clumsy = { ...mage, inventory: [{ id: 'cota', name: 'Cota', slot: 'armadura', weapon: null, armor: { category: 'Heavy', base: 16 } }] };
  assert.deepEqual(ids(clumsy, { classDetail: wizard, slots }), ['arcana', 'desarmado', 'esquivar']);
});

test('sin equipo, conjuros ni competencias siguen saliendo tres que cualquiera puede hacer', () => {
  assert.equal(ids({ ...base, skill_proficiencies: ['athletics'] }).length, 3);
  assert.deepEqual(ids(base), ['desarmado', 'esquivar', 'ayudar']);
});

test('en la ficha terminada mandan las competencias del servidor', () => {
  const trained = { weapon_proficiencies_resolved: ['martial-weapons'] };
  const hero = { ...base, inventory: [sword], weapon_proficiencies: [] };
  assert.match(heroActions(hero, { classDetail: trained })[0].detail, /^\+5/);
  assert.match(heroActions({ ...hero, status: 'complete' }, { classDetail: trained })[0].detail, /^\+3/);
});
