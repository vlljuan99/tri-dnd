// Fallos encontrados al preparar una campaña de principio a fin (épica CAM).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  startTestServer, registerUser, apiFetch, connectSocket, joinRoom, emitAck, collect, waitForEvent,
} from './helpers/liveServer.js';

async function setup() {
  const server = await startTestServer();
  const dm = await registerUser(server.baseUrl, { username: 'dm-cam', displayName: 'DM' });
  const player = await registerUser(server.baseUrl, { username: 'jugador-cam', displayName: 'Jugador' });
  const call = async (cookie, method, route, body, expected = [200, 201]) => {
    const response = await apiFetch(server.baseUrl, cookie, method, `/api${route}`, body);
    assert.ok([expected].flat().includes(response.status), `${method} ${route}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body;
  };
  const { campaign } = await call(dm, 'POST', '/campaigns', { campaignType: 'campana' });
  return { server, dm, player, call, campaign, base: `/campaigns/${campaign.id}` };
}

test('CAM1: un evento solo se cuelga donde puede saltar, y los antiguos se señalan', async () => {
  const { server, dm, call, campaign, base } = await setup();
  try {
    const { event: reveal } = await call(dm, 'POST', '/eventos', { name: 'Crujido', triggerKind: 'revelar' });
    const { event: rounds } = await call(dm, 'POST', '/eventos', { name: 'Marea', triggerKind: 'rondas', triggerEvery: 2 });
    const { event: manual } = await call(dm, 'POST', '/eventos', { name: 'Nota', triggerKind: 'manual' });

    await call(dm, 'POST', `${base}/eventos`, { eventId: reveal.id }, 400);
    await call(dm, 'POST', `${base}/eventos`, { eventId: reveal.id, targetType: 'marcador', targetId: 1 }, 400);
    await call(dm, 'POST', `${base}/eventos`, { eventId: rounds.id, targetType: 'ruta', targetId: 1 }, 400);
    await call(dm, 'POST', `${base}/eventos`, { eventId: rounds.id });
    await call(dm, 'POST', `${base}/eventos`, { eventId: manual.id });

    const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    db.prepare("INSERT INTO event_links (event_id, campaign_id, target_type) VALUES (?, ?, 'campana')").run(reveal.id, campaign.id);
    db.close();
    const { links } = await call(dm, 'GET', `${base}/eventos`);
    assert.deepEqual(links.map((link) => [link.event.name, link.canFire]), [['Marea', true], ['Nota', true], ['Crujido', false]]);
  } finally {
    await server.stop();
  }
});

test('CAM2 y CAM3: el jugador no recibe los totales del tablero y su llegada se anuncia', async () => {
  const { server, dm, player, call, campaign, base } = await setup();
  try {
    await call(dm, 'PATCH', base, { hasWorldMap: true, status: 'complete', name: 'El faro' });
    const { map } = await call(dm, 'POST', `${base}/mapas`, { name: 'El faro' });
    let { world } = await call(dm, 'GET', `${base}/mundo`);
    ({ world } = await call(dm, 'POST', `${base}/mundo/ubicaciones`, { mapId: world.rootMapId, x: 40, y: 40 }));
    const locationId = world.maps[0].locations[0].id;
    await call(dm, 'PATCH', `${base}/mundo/ubicaciones/${locationId}`, { mapId: map.id });

    const dmSocket = await connectSocket(server, dm);
    await joinRoom(dmSocket, campaign.id);
    await assert.rejects(emitAck(dmSocket, 'table:set-live', { campaignId: campaign.id, isLive: true }));

    const arrived = waitForEvent(dmSocket, 'campana:miembros');
    await call(player, 'POST', '/campaigns/join', { code: campaign.inviteCode });
    await arrived;
    const { members } = await call(dm, 'GET', base);
    assert.equal(members.filter((member) => member.role === 'jugador').length, 1);

    const pin = (body) => body.world.maps[0].locations[0];
    const seenByPlayer = pin(await call(player, 'GET', `${base}/mundo`));
    assert.equal(seenByPlayer.mapId, map.id);
    assert.ok(!('roomCount' in seenByPlayer) && !('floorCount' in seenByPlayer));
    assert.equal(typeof pin(await call(dm, 'GET', `${base}/mundo`)).roomCount, 'number');

    // Volver a usar el código no es una llegada nueva; irse sí se anuncia
    const notices = collect(dmSocket, 'campana:miembros');
    await call(player, 'POST', '/campaigns/join', { code: campaign.inviteCode });
    const left = waitForEvent(dmSocket, 'campana:miembros');
    await call(player, 'DELETE', `${base}/abandonar`);
    await left;
    assert.equal(notices.length, 1);
  } finally {
    await server.stop();
  }
});

test('CAM4: el autoguardado del Archivo no hace una copia completa por cada pausa', async () => {
  const { server, dm, call, campaign, base } = await setup();
  try {
    const { node } = await call(dm, 'POST', `${base}/archivo/nodos`, { kind: 'entrada', title: 'El faro', summary: '' });
    for (const summary of ['Apagado', 'Apagado hace', 'Apagado hace tres noches']) {
      await call(dm, 'PATCH', `${base}/archivo/nodos/${node.id}`, { summary });
    }
    const findBackups = () => fs.readdirSync(server.dataDir, { recursive: true })
      .map(String).filter((file) => file.includes(`campana-${campaign.id}`) && file.endsWith('.json'));
    assert.equal(findBackups().filter((file) => file.includes('actualizar-articulo')).length, 1);

    // Borrar sigue copiando antes el texto más reciente
    await call(dm, 'DELETE', `${base}/archivo/nodos/${node.id}`);
    const last = findBackups().find((file) => file.includes('antes-de-borrar'));
    assert.match(fs.readFileSync(path.join(server.dataDir, last), 'utf8'), /Apagado hace tres noches/);
  } finally {
    await server.stop();
  }
});
