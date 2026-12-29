// Atlas: crear, convertir y mover lugares sin perder trabajo ni filtrar mapas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, registerUser, apiFetch } from './helpers/liveServer.js';
import { freeSpot } from '../../rules/atlas.js';

async function withAtlas(run) {
  const server = await startTestServer();
  try {
    const dm = await registerUser(server.baseUrl, { username: 'dm-atlas', displayName: 'DM' });
    const player = await registerUser(server.baseUrl, { username: 'jugador-atlas', displayName: 'Jugador' });
    const { campaign } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'campana' })).body;
    const base = `/api/campaigns/${campaign.id}`;
    const request = (cookie) => async (method, route, body, expected = [200, 201]) => {
      const response = await apiFetch(server.baseUrl, cookie, method, `${base}${route}`, body);
      assert.ok([expected].flat().includes(response.status), `${method} ${route}: ${response.status} ${JSON.stringify(response.body)}`);
      return response.body;
    };
    const call = request(dm);
    await call('PATCH', '', { status: 'complete', name: 'El faro' });
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: campaign.inviteCode });
    const place = async (name, contenido, extra = {}) => {
      const { locationId, world } = await call('POST', '/mundo/ubicaciones', { name, contenido, ...extra });
      return find(world, locationId);
    };
    await run({ call, asPlayer: request(player), place });
  } finally {
    await server.stop();
  }
}

const find = (world, id) => world.maps.flatMap((map) => map.locations).find((location) => location.id === id);
const mapOf = (world, id) => world.maps.find((map) => map.id === id);

test('un lugar nace con lo que hay en él y en un hueco libre', () => withAtlas(async ({ call, place }) => {
  const region = await place('Costa', 'mapa');
  const board = await place('Cripta', 'tablero', { mapId: region.targetMapId, hidden: true });
  const text = await place('Mirador', 'descripcion');
  assert.deepEqual([region.kind, board.kind, text.kind], ['ciudad', 'dungeon', 'lugar']);
  assert.equal(board.worldMapId, region.targetMapId);
  assert.equal(board.mapName, 'Cripta');
  assert.equal(board.floorCount, 1);
  assert.equal(board.hidden, true);
  assert.notDeepEqual([region.x, region.y], [text.x, text.y]);
  const { world } = await call('GET', '/mundo');
  assert.equal(mapOf(world, region.targetMapId).name, 'Costa');

  // Renombrar el lugar renombra lo suyo, salvo lo que ya tenía nombre propio
  await call('PATCH', `/mapas/${board.mapId}`, { name: 'Nivel del mar' });
  await call('PATCH', `/mundo/ubicaciones/${board.id}`, { name: 'Cripta Anegada' });
  const renamed = (await call('PATCH', `/mundo/ubicaciones/${region.id}`, { name: 'Costa de Salmuera' })).world;
  assert.equal(find(renamed, board.id).mapName, 'Nivel del mar');
  assert.equal(mapOf(renamed, region.targetMapId).name, 'Costa de Salmuera');

  await call('POST', '/mundo/ubicaciones', { name: 'X', contenido: 'otro' }, 400);
}));

test('convertir un tablero en mapa lo conserva dentro, con el grupo en él', () => withAtlas(async ({ call, place }) => {
  const town = await place('Salmuera', 'tablero', { hidden: true });
  await call('POST', '/mundo/viajar', { locationId: town.id, skipRoute: true });
  const { world } = await call('POST', `/mundo/ubicaciones/${town.id}/contenido`, { contenido: 'mapa' });
  const converted = find(world, town.id);
  const [inner] = mapOf(world, converted.targetMapId).locations;
  assert.equal(converted.mapId, null);
  assert.equal(inner.mapId, town.mapId);
  assert.equal(world.currentLocationId, inner.id);
  assert.equal(world.currentMapId, converted.targetMapId);
  const { maps } = await call('GET', '/mapas');
  assert.equal(maps.find((map) => map.id === town.mapId).isActive, true);

  // Con el grupo dentro no se puede dejar sin camino de vuelta
  await call('POST', `/mundo/ubicaciones/${town.id}/contenido`, { contenido: 'descripcion' }, 409);
  await call('DELETE', `/mundo/ubicaciones/${town.id}`, undefined, 409);
}));

test('cambiar el contenido no borra nada: queda suelto y se puede volver a colocar', () => withAtlas(async ({ call, place }) => {
  const region = await place('Costa', 'mapa');
  const cave = await place('Cueva', 'tablero', { mapId: region.targetMapId });
  let { world } = await call('POST', `/mundo/ubicaciones/${region.id}/contenido`, { contenido: 'descripcion' });
  assert.equal(mapOf(world, region.targetMapId).parent, null);
  assert.ok(find(world, cave.id));

  // El mapa suelto no puede colgarse de un lugar que está dentro de él
  await call('POST', `/mundo/ubicaciones/${cave.id}/contenido`, { contenido: 'mapa', worldMapId: region.targetMapId }, 400);
  ({ world } = await call('POST', `/mundo/ubicaciones/${region.id}/contenido`, { contenido: 'mapa', worldMapId: region.targetMapId }));
  assert.equal(mapOf(world, region.targetMapId).parent.locationId, region.id);

  await call('POST', `/mundo/ubicaciones/${cave.id}/contenido`, { contenido: 'descripcion' });
  const again = await place('Otra entrada', 'tablero', { boardId: cave.mapId });
  assert.equal(again.mapId, cave.mapId);
  assert.equal((await call('GET', '/mapas')).maps.length, 1);
}));

test('mover un lugar conserva lo suyo y solo quita sus rutas', () => withAtlas(async ({ call, place }) => {
  const region = await place('Costa', 'mapa');
  const [port, crypt, tower] = [await place('Puerto', 'descripcion'), await place('Cripta', 'tablero'), await place('Torre', 'descripcion')];
  const route = (from, to) => call('POST', '/mundo/rutas', { worldMapId: port.worldMapId, fromLocationId: from.id, toLocationId: to.id });
  await route(port, crypt);
  await route(port, tower);
  const { removedRoutes, world } = await call('POST', `/mundo/ubicaciones/${crypt.id}/mover`, { mapId: region.targetMapId });
  assert.equal(removedRoutes, 1);
  assert.equal(find(world, crypt.id).worldMapId, region.targetMapId);
  assert.equal(find(world, crypt.id).mapId, crypt.mapId);
  assert.equal(mapOf(world, port.worldMapId).routes.length, 1);

  const inner = await place('Barrio', 'mapa', { mapId: region.targetMapId });
  for (const mapId of [region.targetMapId, inner.targetMapId]) {
    await call('POST', `/mundo/ubicaciones/${region.id}/mover`, { mapId }, 400);
  }
  await call('POST', `/mundo/ubicaciones/${region.id}/mover`, { mapId: 9999 }, 400);
}));

test('el jugador no recibe mapas de lugares ocultos ni sin colocar, ni puede editar', () => withAtlas(async ({ call, asPlayer, place }) => {
  const open = await place('Costa', 'mapa');
  const secret = await place('Guarida del dragón', 'mapa', { hidden: true });
  const loose = await place('Suelto', 'mapa');
  await call('POST', `/mundo/ubicaciones/${loose.id}/contenido`, { contenido: 'descripcion' });
  const deep = await place('Cámara', 'mapa', { mapId: secret.targetMapId });
  const seen = async () => (await asPlayer('GET', '/mundo')).world;
  let world = await seen();
  assert.deepEqual(world.maps.map((map) => map.id).sort(), [world.rootMapId, open.targetMapId].sort());
  assert.ok(!JSON.stringify(world).includes('Guarida'));

  // Al entrar, el grupo conoce el camino que ha recorrido
  await call('POST', '/mundo/viajar', { locationId: secret.id, skipRoute: true });
  world = await seen();
  assert.ok(mapOf(world, secret.targetMapId) && mapOf(world, deep.targetMapId));

  await asPlayer('POST', '/mundo/ubicaciones', { name: 'X', contenido: 'mapa' }, 403);
  await asPlayer('POST', `/mundo/ubicaciones/${open.id}/contenido`, { contenido: 'descripcion' }, 403);
  await asPlayer('POST', `/mundo/ubicaciones/${open.id}/mover`, { mapId: loose.worldMapId }, 403);
}));

test('los huecos libres no se repiten mientras quede sitio', () => {
  const pins = [];
  for (let i = 0; i < 20; i += 1) pins.push(freeSpot(pins));
  assert.equal(new Set(pins.map((pin) => `${pin.x},${pin.y}`)).size, 20);
  assert.ok(freeSpot(pins));
});
