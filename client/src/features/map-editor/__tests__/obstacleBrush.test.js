import test from 'node:test';
import assert from 'node:assert/strict';
import { brushObstacle } from '../lib/obstacleBrush.js';

test('cada pincel pone y quita los suyos, y cambia el tipo de los del otro', () => {
  const piece = brushObstacle({}, [1, 1], false);
  assert.deepEqual(piece, { obstacleCells: [[1, 1]], paintedCells: [] });
  const painted = brushObstacle(piece, [1, 1], true);
  assert.deepEqual(painted, { obstacleCells: [[1, 1]], paintedCells: [[1, 1]] });
  assert.deepEqual(brushObstacle(painted, [1, 1], false), piece);
  const erased = { obstacleCells: [], paintedCells: [] };
  assert.deepEqual(brushObstacle(painted, [1, 1], true), erased);
  assert.deepEqual(brushObstacle(piece, [1, 1], false), erased);
  assert.deepEqual(brushObstacle(painted, [3, 0], true).paintedCells, [[1, 1], [3, 0]]);
});
