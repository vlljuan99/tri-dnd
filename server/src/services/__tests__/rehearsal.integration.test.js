// Ensayar una campaña en una copia desechable (CAM8).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { startTestServer, registerUser, apiFetch, connectSocket, joinRoom, emitAck } from './helpers/liveServer.js';

const CAMPAIGN_TABLES = [
  'game_tables', 'maps', 'world_maps', 'world_locations', 'world_routes', 'event_links', 'combatants', 'chat_messages',
  'campaign_members', 'campaign_bestiary', 'table_discoveries', 'campaign_creatures', 'campaign_narrative_nodes',
];

async function setup() {
  const server = await startTestServer();
  const dm = await registerUser(server.baseUrl, { username: 'dm-ensayo', displayName: 'DM' });
  const player = await registerUser(server.baseUrl, { username: 'jugador-ensayo', displayName: 'Jugador' });
  const call = async (cookie, method, route, body, expected = [200, 201]) => {
    const response = await apiFetch(server.baseUrl, cookie, method, `/api${route}`, body);
    assert.ok([expected].flat().includes(response.status), `${method} ${route}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body;
  };
  const { campaign } = await call(dm, 'POST', '/campaigns', { campaignType: 'campana', start: 'aventura', name: 'El faro' });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  return { server, dm, player, call, campaign, db, base: `/campaigns/${campaign.id}` };
}

// Todo lo que es de la campaña, fila a fila, y todas las fichas de verdad
function fingerprint(db, campaignId) {
  const rows = Object.fromEntries(
    CAMPAIGN_TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table} WHERE campaign_id = ?`).all(campaignId)])
  );
  const inMaps = (table, join) =>
    db.prepare(`SELECT t.* FROM ${table} t ${join} JOIN maps m ON m.id = f.map_id WHERE m.campaign_id = ?`).all(campaignId);
  return JSON.stringify({
    ...rows,
    campaign: db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId),
    floors: inMaps('map_floors', 'JOIN map_floors f ON f.id = t.id'),
    rooms: inMaps('map_rooms', 'JOIN map_floors f ON f.id = t.floor_id'),
    tokens: inMaps('map_tokens', 'JOIN map_rooms r ON r.id = t.room_id JOIN map_floors f ON f.id = r.floor_id'),
    heroes: db.prepare('SELECT p.* FROM map_character_tokens p JOIN maps m ON m.id = p.map_id WHERE m.campaign_id = ?').all(campaignId),
    sheets: db.prepare('SELECT * FROM characters WHERE rehearsal = 0').all(),
    events: db.prepare('SELECT * FROM dm_events').all(),
  });
}

const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

test('CAM8: se recorre mundo, tablero y eventos en la copia y la campaña real queda intacta', async () => {
  const { server, dm, player, call, campaign, db, base } = await setup();
  try {
    await call(dm, 'PATCH', base, { startingLevel: 3 });
    const { character } = await call(dm, 'POST', '/characters', { name: 'Lía' });
    await call(dm, 'PUT', `/characters/${character.id}`, { class_index: 'fighter', race_index: 'human', status: 'complete' });
    db.prepare('UPDATE characters SET hp_current = 1 WHERE id = ?').run(character.id);
    const before = fingerprint(db, campaign.id);
    const sizes = Object.fromEntries([...CAMPAIGN_TABLES, 'characters', 'map_rooms', 'map_tokens', 'campaigns'].map((table) => [table, count(db, table)]));

    assert.equal((await call(dm, 'GET', `${base}/ensayo`)).rehearsal, null);
    const { rehearsal } = await call(dm, 'POST', `${base}/ensayo`);
    const copy = `/campaigns/${rehearsal.campaignId}`;
    assert.equal(rehearsal.heroName, 'Héroe de prueba');

    // Un solo ensayo, fuera de las listas y sin puerta de entrada
    const again = await call(dm, 'POST', `${base}/ensayo`, {}, 409);
    assert.equal(again.rehearsal.campaignId, rehearsal.campaignId);
    await call(dm, 'POST', `${copy}/ensayo`, {}, 400);
    assert.deepEqual((await call(dm, 'GET', '/campaigns')).campaigns.map((row) => row.id), [campaign.id]);
    assert.ok(!(await call(dm, 'GET', '/characters')).characters.some((row) => row.campaign_id === rehearsal.campaignId));
    const detail = await call(dm, 'GET', copy);
    assert.deepEqual([detail.campaign.rehearsalOf, detail.campaign.inviteCode, detail.campaign.isLive], [campaign.id, null, true]);
    const secret = db.prepare('SELECT invite_code FROM campaigns WHERE id = ?').get(rehearsal.campaignId).invite_code;
    for (const code of [secret, secret.toUpperCase()]) await call(player, 'POST', '/campaigns/join', { code }, 404);
    await call(player, 'GET', copy, undefined, 403);
    await call(player, 'GET', `${base}/ensayo`, undefined, 403);
    // Una ficha de verdad no puede acabar dentro (se borraría al salir)
    await call(dm, 'PUT', `/characters/${character.id}`, { campaign_id: rehearsal.campaignId }, 400);
    const hero = detail.characters.find((row) => row.kind === 'pj');
    assert.equal(hero.level, 3);

    // Los enlaces apuntan a la copia
    const { world } = await call(dm, 'GET', `${copy}/mundo`);
    const [, lighthouse] = world.maps[0].locations;
    const original = (await call(dm, 'GET', `${base}/mundo`)).world.maps[0].locations[1];
    assert.equal(lighthouse.name, original.name);
    assert.notEqual(lighthouse.mapId, original.mapId);
    const owned = (table, id) => db.prepare(`SELECT campaign_id FROM ${table} WHERE id = ?`).get(id).campaign_id;
    assert.equal(owned('maps', lighthouse.mapId), rehearsal.campaignId);
    const nerea = db.prepare(`SELECT c.campaign_id, c.rehearsal FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id JOIN map_floors f ON f.id = r.floor_id
      JOIN characters c ON c.id = t.character_id WHERE f.map_id = ?`).get(lighthouse.mapId);
    assert.deepEqual(nerea, { campaign_id: rehearsal.campaignId, rehearsal: 1 });

    // Jugar: viaje, sala con evento, turno, chat y daño al héroe
    const socket = await connectSocket(server, dm);
    await joinRoom(socket, rehearsal.campaignId);
    await call(dm, 'POST', `${copy}/mundo/viajar`, { locationId: lighthouse.id });
    const { map } = await call(dm, 'GET', `${copy}/mapa-activo`);
    assert.ok(map.characterTokens.some((token) => token.characterId === hero.id));
    // En la silla del jugador rigen los límites de la mesa; como DM, no
    const token = map.characterTokens.find((row) => row.characterId === hero.id);
    const step = { x: token.x + 9, y: token.y };
    const move = `${copy}/mapa-activo/personajes/${hero.id}/mover`;
    await call(dm, 'POST', `${move}?vista=jugador`, step, [400, 403, 409]);
    await call(dm, 'POST', move, step);
    const seat = (await call(dm, 'GET', `${copy}/mapa-activo?vista=jugador`)).map;
    assert.ok(seat.characterTokens.some((row) => row.characterId === hero.id));
    assert.ok(!seat.floors.some((floor) => floor.rooms.some((room) => room.name === 'Almacén del faro')));
    assert.ok(!seat.tokens.some((row) => row.name === 'Maroma con campanillas'));
    const store = map.floors[0].rooms.find((room) => room.name === 'Almacén del faro');
    await call(dm, 'PATCH', `${copy}/mapas/${map.id}/salas/${store.id}`, { revealed: true });
    await emitAck(socket, 'chat:send', { campaignId: rehearsal.campaignId, text: 'Probando' });
    await call(dm, 'PUT', `/characters/${hero.id}`, { hp_current: 2 });
    socket.close();
    const said = db.prepare('SELECT body FROM chat_messages WHERE campaign_id = ?').all(rehearsal.campaignId).map((row) => row.body).join('\n');
    assert.match(said, /Botín repartido/);
    assert.match(said, /Probando/);
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM combatants WHERE campaign_id = ? AND kind = 'enemigo'").get(rehearsal.campaignId).n >= 3);

    // Interrumpido: sigue ahí; al salir no queda nada
    assert.equal((await call(dm, 'GET', `${base}/ensayo`)).rehearsal.campaignId, rehearsal.campaignId);
    assert.equal(fingerprint(db, campaign.id), before);
    await call(dm, 'DELETE', `${base}/ensayo`);
    assert.equal(fingerprint(db, campaign.id), before);
    assert.deepEqual(Object.fromEntries(Object.keys(sizes).map((table) => [table, count(db, table)])), sizes);
    await call(dm, 'GET', copy, undefined, 404);
  } finally {
    db.close();
    await server.stop();
  }
});

test('CAM8: el personaje propio entra como copia y borrar la campaña se lleva su ensayo', async () => {
  const { server, dm, player, call, campaign, db, base } = await setup();
  try {
    const { character } = await call(dm, 'POST', '/characters', { name: 'Lía' });
    await call(dm, 'POST', `${base}/ensayo`, { characterId: character.id }, 400); // a medio crear
    await call(dm, 'PUT', `/characters/${character.id}`, { class_index: 'fighter', race_index: 'human', status: 'complete' });
    const { character: foreign } = await call(player, 'POST', '/characters', { name: 'Ajena' });
    await call(dm, 'POST', `${base}/ensayo`, { characterId: foreign.id }, 400);
    db.prepare('UPDATE characters SET hp_current = 1 WHERE id = ?').run(character.id);
    const sheet = () => JSON.stringify(db.prepare('SELECT * FROM characters WHERE id = ?').get(character.id));
    const before = sheet();

    const { rehearsal } = await call(dm, 'POST', `${base}/ensayo`, { characterId: character.id });
    const { characters } = await call(dm, 'GET', `/campaigns/${rehearsal.campaignId}`);
    const hero = characters.find((row) => row.kind === 'pj');
    assert.notEqual(hero.id, character.id);
    assert.deepEqual([hero.name, hero.hp_current], ['Lía', hero.hp_max]);
    await call(dm, 'PUT', `/characters/${hero.id}`, { name: 'Otra', hp_current: 0 });
    assert.equal(sheet(), before);

    await call(dm, 'DELETE', base);
    assert.equal(count(db, 'campaigns'), 0);
    assert.equal(sheet(), before);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM characters WHERE rehearsal = 1').get().n, 0);
  } finally {
    db.close();
    await server.stop();
  }
});
