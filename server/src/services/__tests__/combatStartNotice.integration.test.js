// Aviso inicial de combate en escaramuzas y modo normal (issue #85 / MESA2).
// Compara el arranque con enemigos ya desplegados (`startCombat: false` en
// escaramuzas) frente a `combat:start` y el revelado en modo libre, verificando
// que cada entrada en combate avisa una sola vez y que reconectar o pasar de
// turno no lo repiten.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { turnStartOpensEncounter } from '../turnEconomy.js';
import {
  apiFetch,
  connectSocket,
  emitAck,
  joinRoom,
  registerUser,
  startTestServer,
} from './helpers/liveServer.js';

test('turnStartOpensEncounter solo dispara al pasar a turnos con enemigos ya desplegados', () => {
  assert.equal(turnStartOpensEncounter({ turnStarted: true, activeEnemiesBefore: true }), true);
  assert.equal(turnStartOpensEncounter({ turnStarted: false, activeEnemiesBefore: true }), false);
  assert.equal(turnStartOpensEncounter({ turnStarted: true, activeEnemiesBefore: false }), false);
  assert.equal(turnStartOpensEncounter({ turnStarted: false, activeEnemiesBefore: false }), false);
});

async function withServer(run) {
  const server = await startTestServer({ azar: 0.5 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  const sockets = [];
  const call = (cookie, method, url, body) => apiFetch(server.baseUrl, cookie, method, url, body);
  const connect = async (cookie, campaignId) => {
    const socket = await connectSocket(server, cookie);
    sockets.push(socket);
    const started = [];
    socket.on('combat:started', (payload) => started.push(payload ?? {}));
    const joined = await joinRoom(socket, campaignId);
    return { socket, started, joined };
  };
  const insertHero = (username, campaignId, name) =>
    Number(
      db
        .prepare(
          `INSERT INTO characters (user_id, campaign_id, name, level, class_index, hp_max, hp_current, ac, status, kind, abilities)
           SELECT id, ?, ?, 3, 'fighter', 24, 24, 16, 'complete', 'pj', '{"str":16,"dex":14,"con":14}'
           FROM users WHERE username = ?`
        )
        .run(campaignId, name, username).lastInsertRowid
    );
  const pause = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    await run({ server, db, call, connect, insertHero, pause });
  } finally {
    for (const socket of sockets) socket.close();
    db.close();
    await server.stop();
  }
}

test(
  'escaramuza con enemigos ya desplegados avisa una vez al añadir al grupo y no repite al pasar turno ni reconectar',
  { timeout: 30000 },
  () =>
    withServer(async ({ server, db, call, connect, insertHero, pause }) => {
      const dm = await registerUser(server.baseUrl, { username: 'dm-mesa2-party' });
      const player = await registerUser(server.baseUrl, { username: 'pj-mesa2-party' });
      const created = await call(dm, 'POST', '/api/campaigns', {
        campaignType: 'escaramuza',
        presetId: 'primordial',
        withDm: true,
      });
      assert.equal(created.status, 201);
      const { id: campaignId, inviteCode } = created.body.campaign;
      assert.equal((await call(player, 'POST', '/api/campaigns/join', { code: inviteCode })).status, 201);
      insertHero('pj-mesa2-party', campaignId, 'Talia');

      const dmConn = await connect(dm, campaignId);
      const pjConn = await connect(player, campaignId);
      assert.equal(dmConn.started.length, 0);
      assert.equal(pjConn.started.length, 0);

      // Al añadir al grupo, la escaramuza pasa de combat_turn_id NULL a activo.
      assert.equal((await emitAck(dmConn.socket, 'combat:add-party', { campaignId })).ok, true);
      await pause();
      assert.equal(dmConn.started.length, 1);
      assert.equal(pjConn.started.length, 1);
      assert.ok(Number.isInteger(dmConn.started[0].alertId));
      assert.equal(dmConn.started[0].alertId, pjConn.started[0].alertId);
      const notices = db
        .prepare("SELECT COUNT(*) AS n FROM chat_messages WHERE campaign_id = ? AND body = 'El combate ha comenzado.'")
        .get(campaignId).n;
      assert.equal(notices, 1);

      // Repetir «Añadir grupo», pasar de turno y reconectar NO repiten el aviso.
      assert.equal((await emitAck(dmConn.socket, 'combat:add-party', { campaignId })).ok, true);
      assert.equal((await emitAck(dmConn.socket, 'combat:next', { campaignId })).ok, true);
      pjConn.socket.emit('room:leave', { campaignId });
      await joinRoom(pjConn.socket, campaignId);
      const reconnected = await connect(player, campaignId);
      await pause();

      assert.equal(dmConn.started.length, 1);
      assert.equal(pjConn.started.length, 1);
      assert.equal(reconnected.started.length, 0);
    })
);

test(
  'escaramuza con enemigos ya desplegados avisa una vez al entrar el PJ por mapa-activo',
  { timeout: 30000 },
  () =>
    withServer(async ({ server, call, connect, insertHero, pause }) => {
      const dm = await registerUser(server.baseUrl, { username: 'dm-mesa2-mapa' });
      const player = await registerUser(server.baseUrl, { username: 'pj-mesa2-mapa' });
      const { id: campaignId, inviteCode } = (
        await call(dm, 'POST', '/api/campaigns', {
          campaignType: 'escaramuza',
          presetId: 'primordial',
          withDm: true,
        })
      ).body.campaign;
      await call(player, 'POST', '/api/campaigns/join', { code: inviteCode });
      insertHero('pj-mesa2-mapa', campaignId, 'Kael');

      const dmConn = await connect(dm, campaignId);
      const firstLoad = await call(player, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
      assert.equal(firstLoad.status, 200);
      assert.ok(Number.isInteger(firstLoad.body.combatAlertId));
      await pause();
      assert.equal(dmConn.started.length, 1);
      assert.equal(dmConn.started[0].alertId, firstLoad.body.combatAlertId);

      // Una segunda lectura del mapa, pasar turno o reconectar no repiten el aviso.
      const secondLoad = await call(player, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
      assert.equal(secondLoad.status, 200);
      assert.equal(secondLoad.body.combatAlertId, undefined);
      assert.equal((await emitAck(dmConn.socket, 'combat:next', { campaignId })).ok, true);
      const pjReconnected = await connect(player, campaignId);
      await pause();

      assert.equal(dmConn.started.length, 1);
      assert.equal(pjReconnected.started.length, 0);
    })
);

test(
  'reintentar una escaramuza en solitario avisa una vez y no repite al pasar turno ni reconectar',
  { timeout: 30000 },
  () =>
    withServer(async ({ server, call, connect, insertHero, pause }) => {
      const player = await registerUser(server.baseUrl, { username: 'solo-mesa2' });
      const heroId = insertHero('solo-mesa2', null, 'Bram');
      const { id: campaignId } = (
        await call(player, 'POST', '/api/campaigns', {
          campaignType: 'escaramuza',
          presetId: 'paso-del-cuervo',
          characterId: heroId,
        })
      ).body.campaign;

      const conn = await connect(player, campaignId);
      assert.equal(conn.started.length, 0);

      assert.equal((await call(player, 'POST', `/api/campaigns/${campaignId}/reintentar`)).status, 200);
      await pause();
      assert.equal(conn.started.length, 1);

      // Pasar de turno y reconectar no repiten el aviso.
      assert.equal((await emitAck(conn.socket, 'combat:end-turn', { campaignId })).ok, true);
      conn.socket.emit('room:leave', { campaignId });
      await joinRoom(conn.socket, campaignId);
      await pause();
      assert.equal(conn.started.length, 1);
    })
);

test(
  'modo normal: sala vacía no avisa, revelar en modo libre y combat:start avisan una vez sin repetir',
  { timeout: 30000 },
  () =>
    withServer(async ({ server, db, call, connect, insertHero, pause }) => {
      const dm = await registerUser(server.baseUrl, { username: 'dm-mesa2-normal' });
      const player = await registerUser(server.baseUrl, { username: 'pj-mesa2-normal' });
      const { id: campaignId, inviteCode } = (
        await call(dm, 'POST', '/api/campaigns', { campaignType: 'campana', name: 'Prueba normal' })
      ).body.campaign;
      await call(player, 'POST', '/api/campaigns/join', { code: inviteCode });
      insertHero('pj-mesa2-normal', campaignId, 'Sora');

      // Mapa con tres salas: entrada vacía revelada + dos salas ocultas con enemigos.
      const mapId = Number(
        db.prepare("INSERT INTO maps (campaign_id, name) VALUES (?, 'Mazmorra')").run(campaignId).lastInsertRowid
      );
      const floorId = Number(
        db.prepare("INSERT INTO map_floors (map_id, name, position) VALUES (?, 'Planta 1', 0)").run(mapId).lastInsertRowid
      );
      const room1 = Number(
        db
          .prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Entrada', 0, 0, 6, 6, 1)")
          .run(floorId).lastInsertRowid
      );
      const room2 = Number(
        db
          .prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Guardia', 6, 0, 6, 6, 0)")
          .run(floorId).lastInsertRowid
      );
      const room3 = Number(
        db
          .prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Cuartel', 12, 0, 6, 6, 0)")
          .run(floorId).lastInsertRowid
      );
      db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y, hidden) VALUES (?, 'enemigo', 'Goblin 1', 2, 2, 0)").run(room2);
      db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y, hidden) VALUES (?, 'enemigo', 'Goblin 2', 2, 2, 0)").run(room3);
      db.prepare('UPDATE game_tables SET active_map_id = ? WHERE campaign_id = ?').run(mapId, campaignId);

      const dmConn = await connect(dm, campaignId);
      const pjConn = await connect(player, campaignId);

      // Entrar en una sala revelada SIN enemigos no dispara el aviso de combate.
      const emptyLoad = await call(player, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
      assert.equal(emptyLoad.status, 200);
      assert.equal(emptyLoad.body.combatAlertId, undefined);
      await pause();
      assert.equal(dmConn.started.length, 0);
      assert.equal(pjConn.started.length, 0);

      // Pasar a modo libre y revelar la sala 2: dispara el aviso UNA sola vez.
      const toFree = await emitAck(dmConn.socket, 'combat:toggle-mode', { campaignId });
      assert.equal(toFree.ok, true);
      assert.equal(toFree.active, false);
      assert.equal(
        (await call(dm, 'PATCH', `/api/campaigns/${campaignId}/mapas/${mapId}/salas/${room2}`, { revealed: true })).status,
        200
      );
      await pause();
      assert.equal(dmConn.started.length, 1);
      assert.equal(pjConn.started.length, 1);

      // Refuerzos (sala 3), pasar turno y reconectar NO repiten el aviso.
      assert.equal(
        (await call(dm, 'PATCH', `/api/campaigns/${campaignId}/mapas/${mapId}/salas/${room3}`, { revealed: true })).status,
        200
      );
      assert.equal((await emitAck(dmConn.socket, 'combat:next', { campaignId })).ok, true);
      pjConn.socket.emit('room:leave', { campaignId });
      await joinRoom(pjConn.socket, campaignId);
      await pause();
      assert.equal(dmConn.started.length, 1);
      assert.equal(pjConn.started.length, 1);

      // Cerrar el encuentro y abrir otro con `combat:start`: avisa una sola vez.
      assert.equal((await emitAck(dmConn.socket, 'combat:end', { campaignId, result: 'neutral' })).ok, true);
      assert.equal((await emitAck(dmConn.socket, 'combat:start', { campaignId, rerollAll: false })).ok, true);
      await pause();
      assert.equal(dmConn.started.length, 2);
      assert.equal(pjConn.started.length, 2);

      // Pasar turno y reconectar tras `combat:start` tampoco repiten.
      assert.equal((await emitAck(dmConn.socket, 'combat:next', { campaignId })).ok, true);
      pjConn.socket.emit('room:leave', { campaignId });
      await joinRoom(pjConn.socket, campaignId);
      await pause();
      assert.equal(dmConn.started.length, 2);
      assert.equal(pjConn.started.length, 2);
      assert.ok(room1 > 0);
    })
);
