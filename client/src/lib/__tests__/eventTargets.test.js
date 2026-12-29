import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTarget, targetTypesFor } from '../eventTargets.js';
import { eventFitsTarget } from '../../../../server/src/rules/eventTargets.js';

const ALL = ['campana', 'sala', 'marcador', 'ubicacion', 'ruta'];

test('se ofrecen exactamente los sitios que acepta el servidor', () => {
  for (const trigger of ['manual', 'rondas', 'revelar']) {
    assert.deepEqual(targetTypesFor(trigger), ALL.filter((type) => eventFitsTarget(trigger, type)), trigger);
  }
});

test('una escaramuza no ofrece destinos del mundo', () => {
  assert.deepEqual(targetTypesFor('revelar', { allowWorldLocations: false }), ['sala']);
});

test('el sitio elegido se ajusta al disparador y a lo que existe', () => {
  const targets = { rooms: [{ id: 3 }, { id: 4 }], tokens: [], locations: [{ id: 8 }], routes: [] };
  const pick = (target, trigger, from = targets) => {
    const { type, id, ready } = resolveTarget(target, trigger, from);
    return [type, id, ready];
  };
  const everywhere = { type: 'campana', id: '' };
  assert.deepEqual(pick(everywhere, 'manual'), ['campana', null, true]);
  assert.deepEqual(pick(everywhere, 'revelar'), ['sala', null, false]);
  assert.deepEqual(pick({ type: 'sala', id: '4' }, 'revelar'), ['sala', 4, true]);
  // Sin salas pasa a la única ubicación; sin ningún sitio no se puede guardar
  assert.deepEqual(pick(everywhere, 'revelar', { ...targets, rooms: [] }), ['ubicacion', 8, true]);
  assert.deepEqual(pick(everywhere, 'revelar', {}), ['sala', null, false]);
  assert.deepEqual(pick({ type: 'ruta', id: '' }, 'revelar'), ['ruta', null, false]);
});
