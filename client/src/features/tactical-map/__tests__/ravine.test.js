import test from 'node:test';
import assert from 'node:assert/strict';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { getSkirmishPreset } from '../../../../../server/src/services/skirmishPresets.js';
import { composeBoardFromMap } from '../domain/composite.js';
import { buildRavine, ravineProfile } from '../lib/ravine.js';
import { buildTerrainSurface } from '../lib/terrainGeometry.js';

function board() {
  const { map } = getSkirmishPreset('paso-del-cuervo');
  return composeBoardFromMap({ ...map, landscape: 'desfiladero' });
}

test('solo se prolonga el Paso visible con dos márgenes continuos', () => {
  const map = board();
  const room = map.rooms[0];
  assert.ok(ravineProfile(map));
  assert.equal(ravineProfile({ ...map, landscape: undefined }), null);
  assert.equal(ravineProfile({ ...map, terrainStyle: 'construido' }), null);
  assert.equal(ravineProfile({ ...map, rooms: [] }), null);
  assert.equal(ravineProfile({ ...map, rooms: [room, room] }), null);
  for (const change of [{ revealed: false }, { nightCells: [[1, 10]] },
    { disabledCells: [...room.disabledCells, [1, 10]] }]) {
    assert.equal(ravineProfile({ ...map, rooms: [{ ...room, ...change }] }), null);
  }
});

test('la senda respeta el recorte, las coordenadas y los apoyos con y sin ilustración', () => {
  const map = board();
  const room = map.rooms[0];
  const profile = ravineProfile(map);
  for (const plain of [false, true]) {
    const floor = buildTerrainSurface({ ...room, tint: profile.tint }, map.gridSize, plain);
    const { position, uv, color, nightVision } = floor.attributes;
    assert.equal(nightVision.count, position.count);
    const visited = new Set();
    for (let i = 0; i < floor.index.count; i += 3) {
      const corners = [0, 1, 2].map(n => floor.index.getX(i + n));
      const col = Math.floor(corners.reduce((sum, j) => sum + position.getX(j), 0) / 3);
      const row = Math.floor(corners.reduce((sum, j) => sum + position.getZ(j), 0) / 3);
      assert.ok(row >= profile.north[col] && row < profile.south[col]);
      visited.add(col + ',' + row);
      for (const j of corners) {
        const x = position.getX(j), z = position.getZ(j);
        assert.ok(Math.abs(position.getY(j) - profile.height(col, row)) < 1e-6);
        assert.ok(Math.abs(uv.getX(j) - (plain ? x / 4 : x / room.width)) < 1e-6);
        assert.ok(Math.abs(uv.getY(j) - (plain ? -z / 4 : 1 - z / room.height)) < 1e-6);
        assert.ok(color.getX(j) > 0);
      }
    }
    assert.equal(visited.size, room.width * room.height - room.disabledCells.length);
    floor.dispose();
  }
});

test('relieve reproducible sin rocas ni pinos sobre el centro de las casillas', () => {
  const profile = ravineProfile(board());
  const a = buildRavine(profile), b = buildRavine(profile);
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const [key, geometry] of Object.entries(a)) {
    assert.deepEqual(geometry.attributes.position.array, b[key].attributes.position.array);
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    const mesh = new Mesh(geometry, material);
    for (let x = 0; x < profile.north.length; x++) {
      for (let z = profile.north[x]; z < profile.south[x]; z++) {
        const ray = new Raycaster(new Vector3(x + 0.5, 6, z + 0.5), new Vector3(0, -1, 0));
        const first = ray.intersectObject(mesh)[0];
        assert.ok(!first || first.point.y <= profile.height(x, z) + 0.015, key + ' en ' + x + ',' + z);
      }
    }
    geometry.dispose();
    b[key].dispose();
  }
  material.dispose();
});

test('la transición al pie de las rocas conserva el tono entre casillas de la misma altura', () => {
  const map = board();
  const profile = ravineProfile(map);
  for (let x = 1; x < profile.north.length; x++) {
    const start = Math.max(profile.north[x], profile.north[x - 1]);
    const end = Math.min(profile.south[x], profile.south[x - 1]);
    for (let z = start; z < end; z++) {
      if (profile.height(x - 1, z) !== profile.height(x, z)) continue;
      for (let i = 0; i <= 5; i++) {
        const v = z + i / 5;
        assert.deepEqual(profile.tint(x, v, true, x - 1, z), profile.tint(x, v, true, x, z));
      }
    }
  }
});

test('solo las rocas visibles con modelo dejan grava y sombra en su base', () => {
  const map = board();
  const room = map.rooms[0];
  const [col, row] = room.obstacleCells[0];
  const profile = ravineProfile(map);
  const painted = ravineProfile({ ...map, rooms: [{ ...room, paintedCells: [[col, row]] }] });
  assert.equal(painted.obstacles.length, profile.obstacles.length - 1);
  const tint = p => p.tint(col + 0.96, row + 0.5, true, col, row);
  assert.ok(tint(profile)[0] < tint(painted)[0]);
  const removed = ravineProfile({ ...map, rooms: [{ ...room, obstacleCells: room.obstacleCells.slice(1) }] });
  assert.deepEqual(tint(painted), tint(removed));
});

test('la bruma cubre por completo el fondo del risco y deja despejadas las repisas', () => {
  const { stone, plants } = buildRavine(ravineProfile(board()));
  const { position, mistDepth, outward } = stone.attributes;
  assert.equal(mistDepth.count, position.count);
  assert.equal(plants.attributes.mistDepth, undefined);
  let base = 0, transition = 0;
  for (let i = 0; i < position.count; i++) {
    const fog = mistDepth.getX(i);
    assert.ok(fog >= 0 && fog <= 1);
    if (position.getY(i) < -1.4) {
      assert.equal(fog, 1);
      base++;
    }
    if (fog > 0 && fog < 1) transition++;
    if (outward.getX(i) === 0 && outward.getY(i) === 0 && position.getY(i) >= 0) assert.equal(fog, 0);
  }
  assert.ok(base > 0 && transition > 0);
  stone.dispose();
  plants.dispose();
});
