// Empezar con una base (CAM9) e invitar conservando el contexto (CAM13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, registerUser, apiFetch } from './helpers/liveServer.js';

async function setup() {
  const server = await startTestServer();
  const dm = await registerUser(server.baseUrl, { username: 'dm-inicio', displayName: 'Marea' });
  const player = await registerUser(server.baseUrl, { username: 'jugador-inicio', displayName: 'Brisa' });
  const call = async (cookie, method, route, body, expected = [200, 201]) => {
    const response = await apiFetch(server.baseUrl, cookie, method, `/api${route}`, body);
    assert.ok([expected].flat().includes(response.status), `${method} ${route}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body;
  };
  return { server, dm, player, call };
}

test('CAM9: la campaña nace con nombre y con el punto de partida elegido', async () => {
  const { server, dm, call } = await setup();
  try {
    const create = (body, expected) => call(dm, 'POST', '/campaigns', { campaignType: 'campana', ...body }, expected);
    await create({ start: 'guia' }, 400);
    await create({ start: 'guia', name: '   ' }, 400);
    await create({ start: 'otra', name: 'Bruma' }, 400);
    const { campaign: guided } = await create({ start: 'guia', name: 'Bruma' });
    assert.deepEqual([guided.name, guided.status, guided.guided], ['Bruma', 'complete', true]);
    const { campaign: off } = await call(dm, 'PATCH', `/campaigns/${guided.id}`, { guided: false });
    assert.equal(off.guided, false);
    const { campaign: blank } = await create({ start: 'blanco', name: 'Ceniza' });
    assert.deepEqual([blank.guided, blank.objectives], [false, []]);
  } finally {
    await server.stop();
  }
});

test('CAM9: la aventura llega completa y editarla no cambia la siguiente', async () => {
  const { server, dm, call } = await setup();
  try {
    const create = async () =>
      (await call(dm, 'POST', '/campaigns', { campaignType: 'campana', start: 'aventura', name: 'El faro de Salmuera' })).campaign;
    const read = async ({ id }) => {
      const base = `/campaigns/${id}`;
      const [{ campaign }, { world }, { links }, cast, { maps }] = await Promise.all([
        call(dm, 'GET', base), call(dm, 'GET', `${base}/mundo`), call(dm, 'GET', `${base}/eventos`),
        call(dm, 'GET', `${base}/gestion`), call(dm, 'GET', `${base}/mapas`),
      ]);
      const { map } = await call(dm, 'GET', `${base}/mapas/${maps[0].id}`);
      return { campaign, world, links, cast, map, places: world.maps[0].locations };
    };
    const summary = ({ campaign, world, links, map, places }) => ({
      objectives: campaign.objectives,
      image: world.maps[0].imageUrl,
      places: places.map((place) => [place.name, place.hidden, Boolean(place.mapId)]),
      start: places.find((place) => place.id === world.currentLocationId)?.name,
      routes: world.maps[0].routes.length,
      events: links.map((link) => [link.event.name, link.targetType, link.canFire]),
      rooms: map.floors.flatMap((floor) => floor.rooms.map((room) => [room.name, map.tokens.filter((token) => token.roomId === room.id).map((token) => token.name)])),
    });

    const first = await create();
    const original = await read(first);
    const expected = summary(original);
    assert.equal(expected.start, 'Salmuera');
    assert.equal(expected.image, '/fondos/costa.svg');
    assert.equal(expected.objectives.length, 3);
    assert.deepEqual(expected.places, [['Salmuera', false, false], ['El faro de Salmuera', false, true], ['Cala del Naufragio', true, false]]);
    assert.deepEqual(expected.events.map(([, type, canFire]) => [type, canFire]), [['sala', true], ['sala', true], ['campana', true]]);
    assert.ok(expected.rooms.flatMap(([, names]) => names).includes('Bruno el Raquero'));
    assert.ok(original.cast.creatures.some((creature) => creature.index === 'thug'));
    const nerea = original.cast.characters.find((character) => character.name === 'Nerea Salgado');
    assert.deepEqual([nerea.assigned, nerea.placed], [true, 1]);

    // Editar y borrar: todo es contenido corriente de la campaña
    const base = `/campaigns/${first.id}`;
    await call(dm, 'PATCH', base, { objectives: ['Otro objetivo'] });
    await call(dm, 'PUT', `/eventos/${original.links[0].event.id}`, { name: 'Cambiado', triggerKind: 'revelar' });
    await call(dm, 'PUT', `/characters/${nerea.id}`, { name: 'Otra farera' });
    await call(dm, 'DELETE', `${base}/mundo/ubicaciones/${original.places[2].id}`);
    await call(dm, 'DELETE', `${base}/mapas/${original.map.id}`);

    const second = await read(await create());
    assert.deepEqual(summary(second), expected);
    assert.ok(second.cast.characters.some((character) => character.name === 'Nerea Salgado' && character.assigned));
  } finally {
    await server.stop();
  }
});

test('CAM13: la invitación enseña la mesa y el personaje nace asignado a ella', async () => {
  const { server, dm, player, call } = await setup();
  try {
    const { campaign } = await call(dm, 'POST', '/campaigns', { campaignType: 'campana', start: 'blanco', name: 'Bruma' });
    await call(dm, 'PATCH', `/campaigns/${campaign.id}`, { startingLevel: 3 });
    const invitation = () => call(player, 'GET', `/campaigns/invitacion/${campaign.inviteCode.toLowerCase()}`);
    assert.deepEqual((await invitation()).invitation, {
      campaignId: campaign.id, name: 'Bruma', dmName: 'Marea', startingLevel: 3, joined: false,
    });
    await call(player, 'POST', '/characters', { campaign_id: campaign.id }, 400);
    await call(player, 'POST', '/campaigns/join', { code: campaign.inviteCode });
    assert.equal((await invitation()).invitation.joined, true);

    const { character } = await call(player, 'POST', '/characters', { campaign_id: campaign.id });
    assert.deepEqual([character.campaign_id, character.level, character.status], [campaign.id, 1, 'draft']);

    // A medio crear no entra en el tablero
    const { map } = await call(dm, 'POST', `/campaigns/${campaign.id}/mapas`, { name: 'Cala' });
    const { room } = await call(dm, 'POST', `/campaigns/${campaign.id}/mapas/${map.id}/plantas/${map.floors[0].id}/salas`,
      { name: 'Arena', x: 0, y: 0, width: 6, height: 6 });
    await call(dm, 'POST', `/campaigns/${campaign.id}/mapas/${map.id}/activar`);
    await call(dm, 'PATCH', `/campaigns/${campaign.id}/mapas/${map.id}/salas/${room.id}`, { revealed: true });
    const heroes = async () => (await call(dm, 'GET', `/campaigns/${campaign.id}/mapa-activo`)).map.characterTokens;
    assert.equal((await heroes()).length, 0);
    await call(player, 'PUT', `/characters/${character.id}`, { name: 'Lía', class_index: 'fighter', race_index: 'human', status: 'complete' });
    assert.equal((await heroes()).length, 1);

    // Un código regenerado deja muerto el enlace anterior
    await call(dm, 'POST', `/campaigns/${campaign.id}/invitacion/regenerar`);
    await call(player, 'GET', `/campaigns/invitacion/${campaign.inviteCode}`, undefined, 404);
  } finally {
    await server.stop();
  }
});
