import test from 'node:test';
import assert from 'node:assert/strict';
import { monsterOpportunityOptions, reachCrossing } from '../opportunityAttacks.js';

test('detecta el paso exacto que abandona el alcance', () => {
  const path = [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }];
  assert.deepEqual(reachCrossing(path, { x: 0, y: 1 }, 2), {
    before: { x: 2, y: 1 },
    after: { x: 3, y: 1 },
    step: 2,
    distance: 2,
  });
});

test('con varias casillas cuenta la última que llegaba y exige que vea el paso', () => {
  const head = [{ x: 0, y: 0 }, { x: 3, y: 0 }];
  const path = [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 4, y: 1 }, { x: 5, y: 1 }];
  assert.equal(reachCrossing(path, head, 1).step, 3);
  assert.equal(reachCrossing(path, head, 1, () => false), null);
  // Solo ve la casilla lejana, que nunca tuvo el paso a su alcance.
  assert.equal(reachCrossing(path, head, 1, (cell) => cell.x === 0), null);
});

test('el Primordial reacciona solo con las partes que conserva y nunca con el aliento', () => {
  const names = (wounds) => monsterOpportunityOptions({ primordial_parts: JSON.stringify(wounds), overrides: '{}' })
    .map((option) => option.name);
  assert.deepEqual(names({ facing: 0 }), ['Mordisco', 'Barrido', 'Aleteo', 'Embestida']);
  assert.deepEqual(names({ facing: 0, head: 0, leftWing: 0 }), ['Barrido', 'Embestida']);
});

test('no dispara si el recorrido nunca estuvo dentro del alcance', () => {
  assert.equal(
    reachCrossing([{ x: 3, y: 1 }, { x: 4, y: 1 }], { x: 0, y: 1 }, 1),
    null
  );
});
