// Cierre de la épica #187: de una campaña vacía a la primera sesión. El DM la
// prepara, una jugadora se une, el evento salta al abrir la puerta y lo que
// sigue oculto no llega a su navegador en ningún momento.
import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext, joinCampaign } from './helpers.js';

test('una campaña nueva llega a su primera sesión sin adelantar secretos', async ({ browser }) => {
  test.setTimeout(90_000);
  // Ventana pequeña: son dos tableros 3D a la vez, dibujados por software en CI
  const options = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dm = await browser.newContext(options);
  const player = await browser.newContext(options);
  const send = async (method, url, data) => {
    const response = await dm.request[method](url, data ? { data } : undefined);
    expect(response.ok(), `${method} ${url}: ${response.status()}`).toBe(true);
    return response.json();
  };
  try {
    // El DM prepara el lugar, el tablero y el evento
    await registerInContext(dm, { username: uniqueUser('dm'), displayName: 'DM E2E' });
    const { campaign } = await send('post', '/api/campaigns', { campaignType: 'campana' });
    const base = `/api/campaigns/${campaign.id}`;
    await send('patch', base, { name: 'El faro de Salmuera', status: 'complete' });
    const { locationId, world } = await send('post', `${base}/mundo/ubicaciones`, { name: 'Faro', contenido: 'tablero' });
    const boardId = world.maps.flatMap((map) => map.locations).find((place) => place.id === locationId).mapId;
    const board = `${base}/mapas/${boardId}`;
    const floor = (await send('get', board)).map.floors[0].id;
    const { room: hall } = await send('post', `${board}/plantas/${floor}/salas`, { name: 'Vestíbulo', x: 0, y: 0, width: 5, height: 5 });
    const { room: vault } = await send('post', `${board}/plantas/${floor}/salas`, { name: 'CAMARA-SECRETA', x: 5, y: 0, width: 5, height: 5 });
    await send('patch', `${board}/salas/${hall.id}`, { revealed: true, spawnCells: [[1, 1], [2, 1]] });
    await send('post', `${board}/salas/${vault.id}/fichas`, { kind: 'enemigo', name: 'AHOGADO-VISIBLE', x: 8, y: 2 });
    await send('post', `${board}/salas/${vault.id}/fichas`, { kind: 'trampa', name: 'TRAMPA-OCULTA', x: 7, y: 3, hidden: true });
    const { door } = await send('post', `${board}/puertas`, {
      fromRoomId: hall.id, toRoomId: vault.id, fromX: 4, fromY: 2, toX: 5, toY: 2, kind: 'puerta', control: 'jugador',
    });
    const { event } = await send('post', '/api/eventos', { name: 'Crujido', effect: 'EL-SUELO-CRUJE', triggerKind: 'revelar' });
    await send('post', `${base}/eventos`, { eventId: event.id, targetType: 'sala', targetId: vault.id });

    const prep = await dm.newPage();
    await prep.goto(`/campanas/${campaign.id}/taller/atlas?lugar=${locationId}`);
    await prep.getByRole('button', { name: 'Empezar aquí' }).click();
    await expect(prep.getByText('● El grupo empieza aquí')).toBeVisible();

    // La jugadora se une; se guarda todo lo que recibe su navegador
    await registerInContext(player, { username: uniqueUser('jugadora'), displayName: 'Brisa' });
    await joinCampaign(player, campaign.inviteCode);
    const table = await player.newPage();
    const received = [];
    const pending = [];
    table.on('response', (response) => {
      if (response.url().includes('/api/')) pending.push(response.text().then((text) => received.push(text)).catch(() => {}));
    });
    table.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => received.push(String(payload))));
    const traffic = async () => {
      await Promise.all(pending);
      return received.join('\n');
    };
    await table.goto(`/campanas/${campaign.id}`);

    await prep.goto(`/campanas/${campaign.id}`);
    await prep.getByRole('button', { name: 'Abrir sesión de juego' }).click();
    await expect.poll(traffic).toContain('Vestíbulo');
    expect(await traffic()).not.toMatch(/CAMARA-SECRETA|AHOGADO-VISIBLE|TRAMPA-OCULTA|EL-SUELO-CRUJE/);

    // Abrir la puerta revela la sala y hace saltar el evento, una sola vez
    await send('post', `${base}/puertas/${door.id}/abrir`, { open: true });
    await expect.poll(traffic).toContain('EL-SUELO-CRUJE');
    await expect.poll(traffic).toContain('AHOGADO-VISIBLE');
    await table.getByRole('button', { name: /^Abrir mesa/ }).filter({ visible: true }).first().click();
    await expect(table.getByLabel('Registro de la partida').getByText(/EL-SUELO-CRUJE/)).toBeVisible();
    await table.reload();
    await expect.poll(traffic).toContain('CAMARA-SECRETA');
    expect(await traffic()).not.toContain('TRAMPA-OCULTA');
    const { map } = await (await player.request.get(`${base}/mapa-activo`)).json();
    expect(map.tokens.map((token) => token.name)).toEqual(['AHOGADO-VISIBLE']);
  } finally {
    await dm.close();
    await player.close();
  }
});
