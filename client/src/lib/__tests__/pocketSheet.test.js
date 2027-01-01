import test from 'node:test';
import assert from 'node:assert/strict';
import { changeHitPoints, pocketActions, pocketOptions } from '../pocketSheet.js';

const char = {
  inventory: [
    { id: 'a', name: 'Espada', slot: 'mano-principal', weapon: {} },
    { id: 'b', name: 'Arco', slot: null, weapon: {} },
    { id: 'c', name: 'Cuerda', slot: null, weapon: null },
  ],
  spells: { known: [{ index: 'luz', name: 'Luz', level: 0 }] },
};

test('el daño gasta antes los PG temporales y curar no pasa del máximo', () => {
  const hp = { hp_current: 10, hp_max: 12, hp_temp: 3 };
  assert.deepEqual(changeHitPoints(hp, -5), { hp_current: 8, hp_temp: 0 });
  assert.deepEqual(changeHitPoints(hp, -1), { hp_current: 10, hp_temp: 2 });
  assert.deepEqual(changeHitPoints({ ...hp, hp_temp: 0 }, -50), { hp_current: 0 });
  assert.deepEqual(changeHitPoints(hp, 5), { hp_current: 12 });
  // Un ajuste manual por encima del máximo no baja al curar.
  assert.deepEqual(changeHitPoints({ hp_current: 15, hp_max: 12, hp_temp: 0 }, 1), { hp_current: 15 });
});

test('sin favoritos salen las armas empuñadas y lo perdido se distingue', () => {
  assert.deepEqual(pocketActions(char).map((entry) => entry.id), ['a']);
  const [bow, light, lost] = pocketActions(char, [
    { type: 'arma', id: 'b', name: 'Arco' }, { type: 'conjuro', id: 'luz', name: 'Luz' }, { type: 'arma', id: 'z', name: 'Hacha' },
  ]);
  assert.equal(bow.source, char.inventory[1]);
  assert.equal(light.source.level, 0);
  assert.equal(lost.source, null);
});

test('solo se ofrecen armas, conjuros y habilidades de la ficha', () => {
  assert.deepEqual(pocketOptions(char).map((group) => [group.type, group.entries.length]), [['arma', 2], ['conjuro', 1], ['habilidad', 18]]);
});
