import test from 'node:test';
import assert from 'node:assert/strict';
import { shotTrace } from '../domain/vision.js';
import { buildTerrainSurface } from '../lib/terrainGeometry.js';

test('La trayectoria solo avisa de criaturas visibles antes del obstáculo', () => {
  const tokens = ['Aliado', 'Oculto', 'Tras la roca', 'Objetivo'].map((name, i) => ({
    name, visible: i !== 1, kind: 'aliado', position: { x: [1.5, 1.5, 3.5, 4.5][i], z: 0.5 },
  }));
  const map = { width: 5, height: 1, gridSize: 1, disabledCells: [[2, 0]], tokens };
  const from = { col: 0, row: 0 };
  const to = { col: 4, row: 0 };
  const shot = shotTrace(map, from, to);
  assert.deepEqual(shot.cover, ['Aliado']);
  assert.equal(shot.block.col, 2);
  const clear = shotTrace({ ...map, disabledCells: [] }, from, to);
  assert.equal(clear.block, null);
  assert.deepEqual(clear.cover, ['Aliado', 'Tras la roca']);
});

test('La visión nocturna solo tiñe los vértices de la casilla indicada de la sala', () => {
  const surface = buildTerrainSurface({ col: 3, row: 4, width: 2, height: 1, nightCells: [[1, 0]] }, 1);
  assert.deepEqual([...surface.getAttribute('nightVision').array], [0, 0, 0, 0, 1, 1, 1, 1]);
  surface.dispose();
});
