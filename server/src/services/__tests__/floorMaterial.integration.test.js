import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_MATERIALS, resolveFloorMaterial } from '../../../../shared/floorMaterials.mjs';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';

test('sin elección, el suelo acompaña al aspecto del mapa', () => {
  assert.equal(resolveFloorMaterial(null, 'natural'), 'tierra');
  assert.equal(resolveFloorMaterial(null, 'construido'), 'losa');
  assert.equal(resolveFloorMaterial('inventado', 'construido'), 'losa');
  assert.equal(resolveFloorMaterial('nieve', 'natural'), 'nieve');
});

test('el DM elige el suelo de una sala, el resto de cambios lo respeta y la plantilla lo conserva', async () => {
  const server = await startTestServer();
  try {
    const dm = await registerUser(server.baseUrl, { username: 'dm-suelos', displayName: 'DM' });
    const call = (method, path, body) => apiFetch(server.baseUrl, dm, method, path, body);
    const { body: { campaign } } = await call('POST', '/api/campaigns', { campaignType: 'escaramuza' });
    const { body: { map } } = await call('GET', `/api/campaigns/${campaign.id}/mapa-activo`);
    const room = map.floors[0].rooms[0];
    assert.equal(room.floorMaterial, null);
    const url = `/api/campaigns/${campaign.id}/mapas/${map.id}/salas/${room.id}`;

    for (const { key } of FLOOR_MATERIALS) {
      const { status, body } = await call('PATCH', url, { floorMaterial: key });
      assert.equal(status, 200);
      assert.equal(body.room.floorMaterial, key);
    }
    for (const floorMaterial of ['lava', 3, '', {}]) {
      assert.equal((await call('PATCH', url, { floorMaterial })).status, 400);
    }
    const renamed = await call('PATCH', url, { name: 'Refugio' });
    assert.equal(renamed.body.room.floorMaterial, 'nieve');

    const saved = await call('POST', `${url}/guardar-plantilla`, {});
    assert.equal(saved.status, 201);
    const stamped = await call('POST', `/api/campaigns/${campaign.id}/mapas/${map.id}/plantas/${map.floors[0].id}/salas/desde-plantilla`,
      { templateId: saved.body.template.id, x: 30, y: 0 });
    assert.equal(stamped.status, 201, JSON.stringify(stamped.body));
    assert.equal(stamped.body.room.floorMaterial, 'nieve');

    const reset = await call('PATCH', url, { floorMaterial: null });
    assert.equal(reset.body.room.floorMaterial, null);
  } finally {
    await server.stop();
  }
});
