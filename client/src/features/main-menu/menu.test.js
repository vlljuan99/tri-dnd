import test from 'node:test';
import assert from 'node:assert/strict';
import { orderTables, tablePath, tableStatus } from './menu.js';

test('Continuar prioriza la mesa abierta, después la última visitada y conserva el orden del servidor', () => {
  const tables = [{ id: 8, status: 'draft' }, { id: 5 }, { id: 4 }, { id: 2, isLive: true }];
  assert.deepEqual(orderTables(tables, 4).map((table) => table.id), [2, 4, 5, 8]);
  assert.deepEqual(orderTables(tables, 99).map((table) => table.id), [2, 5, 4, 8]);
  assert.equal(tables[0].id, 8);
  assert.deepEqual(orderTables([], 4), []);
});

test('la mesa en vivo que se jugó por última vez gana el desempate', () => {
  const tables = [{ id: 2, isLive: true }, { id: 1, isLive: true }];
  assert.equal(orderTables(tables, 1)[0].id, 1);
});

test('el borrador abre el taller, las partidas abren la mesa y cada estado tiene su rótulo', () => {
  const draft = { id: 17, status: 'draft' };
  assert.equal(tablePath(draft), '/campanas/17/taller');
  assert.equal(tablePath({ id: 12 }), '/campanas/12');
  assert.equal(tableStatus(draft), 'Borrador');
  assert.equal(tableStatus({ isLive: true, inCombat: true }), 'En combate');
  assert.equal(tableStatus({ isLive: true }), 'En vivo');
  assert.equal(tableStatus({ role: 'jugador' }), 'Esperando al DM');
  assert.equal(tableStatus({ soloMode: true, role: 'jugador' }), 'En solitario');
  assert.equal(tableStatus({ role: 'dm' }), 'Sesión cerrada');
});
