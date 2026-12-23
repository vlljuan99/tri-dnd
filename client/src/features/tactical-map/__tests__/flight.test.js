import test from 'node:test';
import assert from 'node:assert/strict';
import { climbControl, placeOf, spaceDistance, tokenStack } from '../domain/flight.js';
import { atBodyHeight, closestZones, dragonAnchors, dragonCells, originDistance } from '../domain/dragon.js';
import { gridDistance } from '../domain/combatGeometry.js';
import { gridDistance as serverDistance } from '../../../../../server/src/services/combatGeometry.js';

const at = (id, col, row, altitude = 0) => ({ id, visible: true, altitude, position: { x: col + 0.5, z: row + 0.5 } });
const gate = (reason) => ({ move: { allowed: !reason, reason, message: reason } });

test('la distancia con altura es la misma que valida el servidor', () => {
  for (const [a, b] of [
    [{ x: 0, y: 0 }, { x: 3, y: 1 }],
    [{ x: 0, y: 0 }, { x: 1, y: 1, altitude: 4 }],
    [{ x: 0, y: 0, altitude: 1 }, { x: 1, y: 0, altitude: 5, tall: 2 }],
    [{ x: 0, y: 0, altitude: 9 }, { x: 1, y: 0, altitude: 5, tall: 2 }],
  ]) assert.equal(gridDistance(a, b), serverDistance(a, b));
  assert.equal(spaceDistance({ col: 0, row: 0, altitude: 6 }, { x: 2, y: 0 }), 6);
  assert.equal(placeOf({ position: { x: 1.5, z: 2.5 } }, 1).altitude, 0);
});

test('subir gasta velocidad de vuelo aunque ya no quede la de andar', () => {
  const flier = { flySpeed: 60, movedSquares: 6 };
  const climb = (extra) => climbControl({ combatant: flier, altitude: 0, target: 4, gate: gate('sin-movimiento'), combatActive: true, ...extra });
  assert.deepEqual([climb().allowed, climb().cost, climb().remaining], [true, 4, 6]);
  assert.equal(climb({ target: 8 }).allowed, false);
  assert.equal(climb({ gate: gate('turno') }).allowed, false);
  assert.equal(climb({ gate: gate('turno'), freeMovement: true }).allowed, true);
  assert.equal(climb({ combatant: { flySpeed: 0 } }).allowed, false);
  assert.equal(climb({ target: 0 }).allowed, false);
});

test('un dragón en vuelo deja paso por debajo y aleja sus zonas', () => {
  const dragon = at('dragon', 5, 5, 4);
  const hero = at('hero', 5, 6);
  const map = { gridSize: 1, width: 12, height: 12, tokens: [dragon, hero], rooms: [{ id: 1, col: 0, row: 0, width: 12, height: 12, disabledCells: [], obstacleCells: [] }] };
  const anatomy = { zones: { torso: [[0, 0], [0, 1]], leftWing: [[1, 1]] } };
  const cells = dragonCells(dragon, anatomy, 1);
  assert.equal(atBodyHeight(0, 4), false);
  assert.equal(atBodyHeight(6, 4), true);
  assert.equal(closestZones(map, cells, placeOf(hero, 1)).torso.distance, 4);
  assert.equal(originDistance(map, cells, ['torso'], placeOf(hero, 1)), 4);
  // Volando puede ponerse encima del héroe; en el suelo no cabe.
  const walkable = new Map([...Array(144)].map((_, i) => [(i % 12) + ',' + Math.floor(i / 12), 1]));
  assert.equal(dragonAnchors(map, dragon, cells, walkable).has('5,6'), true);
  dragon.altitude = 0;
  assert.equal(dragonAnchors(map, dragon, dragonCells(dragon, anatomy, 1), walkable).has('5,6'), false);
});

test('dos criaturas en la misma vertical se eligen por separado', () => {
  const [ground, flier, away] = [at('a', 2, 2), at('b', 2, 2, 5), at('c', 7, 7)];
  const map = { gridSize: 1, tokens: [ground, flier, away] };
  assert.deepEqual(tokenStack(map, ground).map((t) => t.id), ['b', 'a']);
  assert.deepEqual(tokenStack(map, away), []);
  // Quien está bajo el cuerpo del dragón también cuenta.
  const footprint = { token: flier, cells: new Map([['7,7', {}]]) };
  assert.deepEqual(tokenStack(map, away, footprint).map((t) => t.id), ['b', 'c']);
  // Lo oculto no se menciona.
  flier.visible = false;
  assert.deepEqual(tokenStack(map, ground), []);
});
