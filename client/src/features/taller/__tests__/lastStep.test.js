import test from 'node:test';
import assert from 'node:assert/strict';
import { stepToResume } from '../lib/lastStep.js';
import { stepsForCampaign } from '../steps.js';

const steps = stepsForCampaign({ campaignType: 'escaramuza' });

test('retoma el último paso abierto y, si no hay o ya no aplica, el primero por hacer', () => {
  const statuses = { identidad: 'done', reparto: 'empty', mapas: 'started', eventos: 'empty', jugadores: 'empty' };
  assert.equal(stepToResume(steps, statuses, 'jugadores').id, 'jugadores');
  assert.equal(stepToResume(steps, statuses, null).id, 'reparto');
  assert.equal(stepToResume(steps, statuses, 'lore').id, 'reparto', 'una escaramuza no tiene lore');
  const started = Object.fromEntries(steps.map((step) => [step.id, 'done']));
  assert.equal(stepToResume(steps, { ...started, mapas: 'started' }, null).id, 'mapas');
  assert.equal(stepToResume(steps, started, null).id, 'identidad');
});
