import test from 'node:test';
import assert from 'node:assert/strict';
import { gridToWorld } from '../domain/grid.js';
import { buildBoardWalkable, buildBoardElevation } from '../domain/pathfinding.js';
import { buildBoardWalls } from '../domain/walls.js';
import { attackReaction, reactionWeight, tokenWalk, walkPose } from '../domain/tokenMotion.js';
import { flightDuration } from '../domain/projectiles.js';

function board(room) {
  const map = { rooms: [{ col: 0, row: 0, width: 5, height: 3, ...room }] };
  return {
    gridSize: 2,
    walkable: buildBoardWalkable(map),
    elevation: buildBoardElevation(map),
    walls: buildBoardWalls(map),
  };
}
const center = (col, row) => gridToWorld({ col, row }, 2);

test('el recorrido rodea obstáculos y respeta los muros y los huecos', () => {
  const start = center(0, 1);
  const end = center(4, 1);
  const walk = tokenWalk(board({ obstacleCells: [[2, 1]] }), start, end, 1000);
  assert.ok(walk.points.some((p) => p.z !== start.z));
  const pose = {};
  walkPose(walk, 1000 + walk.duration, pose);
  assert.deepEqual(pose, { ...end, y: 0.12 });
  assert.equal(tokenWalk(board({ disabledCells: [[2, 0], [2, 1], [2, 2]] }), start, end, 0), null);
  assert.equal(tokenWalk(board({ height: 1, wallEdges: [[2, 0, 'e']] }), center(0, 0), center(4, 0), 0), null);
});

test('la cornisa se supera antes del borde y se desciende después de cruzarlo', () => {
  const terrain = board({ elevationCells: [[1, 0, 2]] });
  for (const [a, b] of [[0, 1], [1, 0]]) {
    const walk = tokenWalk(terrain, center(a, 0), center(b, 0), 10);
    const pose = {};
    assert.equal(walkPose(walk, 10 + walk.duration / 2, pose), 1);
    assert.deepEqual(pose, { x: 2, y: 0.92, z: 1 });
  }
});

test('los saltos largos o sin origen transitable y los refrescos no arrancan una marcha', () => {
  const terrain = board({ width: 18, disabledCells: [[2, 0]] });
  for (const col of [0, 2, 15]) assert.equal(tokenWalk(terrain, center(col, 0), center(0, 0), 0), null);
});

test('esquiva lateral, retroceso del impacto y recuperación sin cambiar de casilla', () => {
  const from = center(1, 0);
  const target = center(4, 0);
  const reaction = (type, options = {}) => attackReaction({ type, createdAt: 50, ...options }, from, target, 2);
  const miss = reaction('miss');
  const hit = reaction('hit');
  assert.ok(miss.dz > 0 && miss.dx === 0);
  assert.ok(hit.dx > 0 && hit.dz === 0);
  assert.ok(reaction('hit', { critical: true }).dx > hit.dx);
  assert.equal(reactionWeight(hit, hit.start - 10), 0);
  assert.ok(reactionWeight(hit, hit.start + 80) > 0.99);
  assert.equal(reactionWeight(hit, hit.start + hit.duration), 0);
  assert.equal(reaction('hit', { projectileKind: 'flecha' }).start, 50 + flightDuration(3, 'flecha'));
  assert.equal(reaction('miss', { spell: true }).start, 50);
  assert.equal(attackReaction({ type: 'hit' }, from, from, 2), null);
});
