// Obstáculos que la ilustración ya trae pintados: el tablero no les pone pieza
// 3D, pero siguen bloqueando y respetan la niebla.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tridnd-pintados-'));
process.env.TRIDND_DATA_DIR = dataDir;
const { db, runMigrations } = await import('../../db.js');
const { serializeMapForPlayer } = await import('../mapLibrary.js');
runMigrations();

after(() => {
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('marcar un obstáculo como pintado no quita el bloqueo y la plantilla lo conserva', async () => {
  const server = await startTestServer();
  try {
    const dm = await registerUser(server.baseUrl, { username: 'dm-pintados', displayName: 'DM' });
    const call = (method, route, body) => apiFetch(server.baseUrl, dm, method, route, body);
    const { body: { campaign } } = await call('POST', '/api/campaigns', { campaignType: 'escaramuza' });
    const { body: { map } } = await call('GET', `/api/campaigns/${campaign.id}/mapa-activo`);
    const room = map.floors[0].rooms[0];
    assert.deepEqual(room.paintedCells, []);
    const url = `/api/campaigns/${campaign.id}/mapas/${map.id}/salas/${room.id}`;
    const patch = async (fields) => {
      const { status, body } = await call('PATCH', url, fields);
      assert.equal(status, 200, JSON.stringify(body));
      return [body.room.obstacleCells, body.room.paintedCells];
    };

    // Una casilla que no es obstáculo no se puede dar por pintada
    assert.deepEqual(await patch({ obstacleCells: [[2, 2], [4, 4]], paintedCells: [[2, 2], [5, 5]] }),
      [[[2, 2], [4, 4]], [[2, 2]]]);
    assert.deepEqual(await patch({ name: 'Cripta' }), [[[2, 2], [4, 4]], [[2, 2]]]);
    for (const paintedCells of ['x', [[-1, 0]], [['a', 1]]]) {
      assert.equal((await call('PATCH', url, { paintedCells })).status, 400);
    }

    const saved = await call('POST', `${url}/guardar-plantilla`, {});
    const stamped = await call('POST', `/api/campaigns/${campaign.id}/mapas/${map.id}/plantas/${map.floors[0].id}/salas/desde-plantilla`,
      { templateId: saved.body.template.id, x: 30, y: 0 });
    assert.deepEqual(stamped.body.room.paintedCells, [[2, 2]]);

    // Quitar el obstáculo quita también la marca
    assert.deepEqual(await patch({ obstacleCells: [[4, 4]] }), [[[4, 4]], []]);
  } finally {
    await server.stop();
  }
});

test('el jugador no recibe la marca de una casilla bajo la niebla', () => {
  const id = (sql, ...values) => Number(db.prepare(sql).run(...values).lastInsertRowid);
  const user = id("INSERT INTO users (username, password_hash, display_name) VALUES ('ana', 'x', 'Ana')");
  const campaign = id("INSERT INTO campaigns (name, dm_user_id, invite_code) VALUES ('Niebla', ?, 'PINTAD')", user);
  const character = id("INSERT INTO characters (user_id, campaign_id, name, abilities) VALUES (?, ?, 'Vigía', '{}')", user, campaign);
  const mapId = id("INSERT INTO maps (campaign_id, name, vision_mode, vision_radius) VALUES (?, 'Cripta', 'individual', 2)", campaign);
  const floor = id("INSERT INTO map_floors (map_id, name, position) VALUES (?, 'Planta', 0)", mapId);
  const room = id(`INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed, obstacle_cells, painted_cells)
    VALUES (?, 'Nave', 0, 0, 8, 2, 1, '[[2,0],[6,1]]', '[[2,0],[6,1]]')`, floor);
  id('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 0, 0)', mapId, character, room);
  const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
  assert.deepEqual(serializeMapForPlayer(map, user).floors[0].rooms[0].paintedCells, [[2, 0]]);
});
