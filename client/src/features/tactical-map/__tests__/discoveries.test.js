import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOW_COLORS,
  collectRevealGlows,
  discoveryDurationMs,
  discoveryPointOnBoard,
  enqueueDiscovery,
  formatLootLine,
} from '../domain/discoveries.js';

test('collectRevealGlows incluye puertas, trampas, botín y criaturas visibles', () => {
  const map = {
    gridSize: 2,
    tokens: [
      { id: 'srv-1', kind: 'trampa', visible: true, position: { x: 1, z: 1 } },
      { id: 'srv-2', kind: 'objeto', hasLoot: true, visible: true, position: { x: 3, z: 1 } },
      { id: 'srv-3', kind: 'objeto', hasLoot: false, visible: true, position: { x: 5, z: 1 } },
      { id: 'srv-4', kind: 'enemigo', visible: true, position: { x: 7, z: 1 } },
      { id: 'srv-5', kind: 'enemigo', visible: false, position: { x: 9, z: 1 } },
    ],
    doors: [
      { id: 10, col: 2, row: 1, edge: true, dirX: 1, dirY: 0, visible: true },
      { id: 11, col: 4, row: 1, visible: false },
    ],
  };

  const glows = collectRevealGlows(map);
  assert.deepEqual(
    glows.map(({ id, kind, color }) => ({ id, kind, color })),
    [
      { id: 'tsrv-1', kind: 'trampa', color: GLOW_COLORS.trampa },
      { id: 'tsrv-2', kind: 'botin', color: GLOW_COLORS.botin },
      { id: 'csrv-4', kind: 'criatura', color: GLOW_COLORS.criatura },
      { id: 'd10', kind: 'puerta', color: GLOW_COLORS.puerta },
    ]
  );
  assert.deepEqual(glows[3].position, { x: 6, z: 3 });
});

test('enqueueDiscovery evita duplicados por dedupeKey y limita la cola', () => {
  let queue = [];
  queue = enqueueDiscovery(queue, { id: 'a1', dedupeKey: 'creature:monster:goblin', name: 'Goblin' });
  queue = enqueueDiscovery(queue, { id: 'a2', dedupeKey: 'creature:monster:goblin', name: 'Goblin' });
  assert.equal(queue.length, 1);

  for (let i = 0; i < 10; i += 1) {
    queue = enqueueDiscovery(queue, { id: `x-${i}`, dedupeKey: `k-${i}`, name: `Criatura ${i}` });
  }
  assert.equal(queue.length, 6);
  assert.equal(queue[0].id, 'x-4');
  assert.equal(queue.at(-1).id, 'x-9');
});

test('formatLootLine muestra cantidad y detalle autorizado cuando existen', () => {
  assert.equal(formatLootLine({ name: 'Espada larga', qty: 1, detail: '1d8 cortante' }), 'Espada larga · 1d8 cortante');
  assert.equal(formatLootLine({ name: 'Poción de curación', qty: 3 }), 'Poción de curación ×3');
  assert.equal(formatLootLine({ name: 'Antorcha', qty: 2, detail: 'Luz' }), 'Antorcha ×2 · Luz');
  assert.equal(formatLootLine(null), '');
});

test('discoveryPointOnBoard solo proyecta puntos de la planta activa', () => {
  const map = { floorId: 4, gridSize: 1, origin: { x: 50, y: 50 } };
  assert.deepEqual(
    discoveryPointOnBoard({ floorId: 4, x: 53, y: 51 }, map),
    { x: 3.5, z: 1.5 }
  );
  assert.equal(discoveryPointOnBoard({ floorId: 5, x: 53, y: 51 }, map), null);
  assert.equal(discoveryPointOnBoard({ floorId: 4, x: null, y: 51 }, map), null);
  assert.ok(discoveryDurationMs({ kind: 'botin', items: [{}, {}, {}] }) > discoveryDurationMs({ kind: 'criatura' }));
});
