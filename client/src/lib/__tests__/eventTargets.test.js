import test from 'node:test';
import assert from 'node:assert/strict';
import { targetTypesFor } from '../eventTargets.js';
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
