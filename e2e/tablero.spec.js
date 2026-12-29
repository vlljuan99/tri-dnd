// Editor de tablero sencillo: cinco herramientas, todo se guarda solo.
import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext } from './helpers.js';

const shot = (page, name) => process.env.TABLERO_SHOTS && page.screenshot({ path: `${process.env.TABLERO_SHOTS}/${name}.png` });

async function createBoard(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const send = async (method, url, data) => {
    const response = await context.request[method](url, data ? { data } : undefined);
    expect(response.ok(), `${method} ${url}`).toBe(true);
    return response.json();
  };
  const { campaign } = await send('post', '/api/campaigns', { campaignType: 'campana' });
  await send('patch', `/api/campaigns/${campaign.id}`, { name: 'El faro', status: 'complete' });
  const base = `/api/campaigns/${campaign.id}`;
  const { locationId, world } = await send('post', `${base}/mundo/ubicaciones`, { name: 'Cripta', contenido: 'tablero' });
  const boardId = world.maps.flatMap((map) => map.locations).find((place) => place.id === locationId).mapId;
  const maps = `${base}/mapas`;
  return {
    maps,
    boardId,
    url: `/campanas/${campaign.id}/editor?mapa=${boardId}&lugar=${locationId}`,
    send,
    board: async (id = boardId) => (await send('get', `${maps}/${id}`)).map,
  };
}

// Centro de una casilla del plano, en píxeles del SVG
const CELL_POINT = { x: 200, y: 200 };

test('monta un tablero con las herramientas a la vista, sin botones de guardar', async ({ page, context }) => {
  const { url, board } = await createBoard(context);
  await page.goto(url);
  const tools = page.getByRole('toolbar', { name: 'Herramientas' });
  await expect(tools.getByRole('button')).toHaveText([/Seleccionar/, /Sala/, /Puerta/, /Criatura/, /Objeto/, /Inicio del grupo/, /Más/]);
  await expect(tools.getByRole('button', { name: 'Criatura' })).toBeDisabled();
  const canvas = page.locator('svg.cursor-default, svg.cursor-copy, svg.cursor-crosshair');

  await tools.getByRole('button', { name: 'Sala' }).click();
  await canvas.click({ position: CELL_POINT });
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Habitación');
  await expect(page.getByRole('button', { name: /^Guardar(?! sala en biblioteca)/ })).toHaveCount(0);

  // Teclear una medida no encoge la sala por el camino
  await page.getByLabel('Ancho (casillas)').fill('1');
  await page.waitForTimeout(900);
  expect((await board()).floors[0].rooms[0].width).toBe(6);
  await page.getByLabel('Ancho (casillas)').fill('9');
  await page.getByLabel('Nombre', { exact: true }).fill('Vestíbulo');
  await expect(page.getByText('Guardado ✓')).toBeVisible();
  await expect.poll(async () => (await board()).floors[0].rooms[0]).toMatchObject({ width: 9, name: 'Vestíbulo' });
  await shot(page, 'sala');

  const room = page.locator('svg g.cursor-move, svg g').filter({ has: page.locator('text', { hasText: 'Vestíbulo' }) }).first();
  const inRoom = async (dx, dy) => {
    const box = await room.boundingBox();
    await page.mouse.click(box.x + box.width * dx, box.y + box.height * dy);
  };
  await tools.getByRole('button', { name: 'Criatura' }).click();
  await page.getByPlaceholder('Nombre (Esqueleto…)').fill('Ahogado');
  await inRoom(0.3, 0.3);
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Ahogado');
  // Lo escrito en acciones legendarias también se guarda solo
  await page.getByText('Jefe, variante y visión').click();
  await page.getByRole('button', { name: '+ Acción' }).first().click();
  await page.getByPlaceholder('Efecto narrado').fill('Arrastra al agua');
  await shot(page, 'criatura');

  await tools.getByRole('button', { name: 'Objeto' }).click();
  await expect(page.getByPlaceholder('Nombre (Cofre…)')).toHaveValue('');
  await page.getByPlaceholder('Nombre (Cofre…)').fill('Cofre');
  await inRoom(0.7, 0.3);
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Cofre');

  await tools.getByRole('button', { name: 'Inicio del grupo' }).click();
  await inRoom(0.5, 0.8);
  await expect.poll(async () => (await board()).floors[0].rooms[0].spawnCells.length).toBe(1);

  // El resto sigue ahí, detrás de «Más»
  await expect(page.getByRole('button', { name: 'Paredes' })).toHaveCount(0);
  await tools.getByRole('button', { name: 'Más…' }).click();
  await page.getByRole('button', { name: 'Luces' }).click();
  await inRoom(0.2, 0.8);
  await expect.poll(async () => (await board()).floors[0].rooms[0].lightCells.length).toBe(1);
  await shot(page, 'mas');

  const saved = await board();
  const tokens = saved.tokens;
  expect(tokens.map((token) => [token.kind, token.name])).toEqual([['enemigo', 'Ahogado'], ['objeto', 'Cofre']]);
  expect(tokens[0].overrides.legendaryActions[0].desc).toBe('Arrastra al agua');
});

test('salir o cambiar de tablero guarda lo escrito y borrar pregunta antes', async ({ page, context }) => {
  const { url, board, maps, boardId, send } = await createBoard(context);
  const { map: other } = await send('post', maps, { name: 'Taberna' });
  const floor = (await board()).floors[0].id;
  const { room } = await send('post', `${maps}/${boardId}/plantas/${floor}/salas`, { name: 'Nave', x: 0, y: 0, width: 8, height: 6 });
  await send('post', `${maps}/${boardId}/salas/${room.id}/fichas`, { kind: 'objeto', name: 'Altar', x: 2, y: 2 });
  const notes = async () => (await board()).floors[0].rooms[0].notes;
  const openRoom = () => page.locator('svg text', { hasText: 'Nave' }).first().click({ force: true });

  await page.goto(url);
  await openRoom();
  await page.getByLabel(/Notas del DM/).fill('Huele a sal');
  await page.getByRole('button', { name: 'Otros tableros' }).click();
  await page.getByRole('button', { name: 'Taberna', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Taberna' })).toBeVisible();
  expect(await notes()).toBe('Huele a sal');
  expect((await board(other.id)).floors[0].rooms).toHaveLength(0);

  await page.getByRole('button', { name: 'Cripta', exact: true }).click();
  await openRoom();
  await page.getByLabel(/Notas del DM/).fill('Huele a azufre');
  await page.getByRole('link', { name: '← Atlas' }).click();
  await expect(page).toHaveURL(/taller\/atlas/);
  expect(await notes()).toBe('Huele a azufre');

  await page.goto(url);
  await openRoom();
  await page.getByRole('button', { name: 'Borrar sala' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  expect((await board()).floors[0].rooms).toHaveLength(1);
  await page.getByRole('button', { name: 'Borrar sala' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect.poll(async () => (await board()).floors[0].rooms.length).toBe(0);

  await page.getByRole('button', { name: 'Cambiar el nombre de la planta' }).click();
  await page.getByRole('textbox', { name: 'Nombre de la planta' }).fill('Bajo');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Bajo', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('con la red lenta no se pierden ni la herramienta elegida ni los clics', async ({ page, context }) => {
  const { url, board, maps, boardId, send } = await createBoard(context);
  const floor = (await board()).floors[0].id;
  await send('post', `${maps}/${boardId}/plantas/${floor}/salas`, { name: 'Nave', x: 0, y: 0, width: 6, height: 5 });
  await page.goto(url);
  const room = page.locator('svg g').filter({ has: page.locator('text', { hasText: 'Nave' }) }).first();
  await expect(room).toBeVisible();
  await page.route('**/api/**', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue().catch(() => {});
  });
  const inRoom = async (dx, dy) => {
    const box = await room.boundingBox();
    await page.mouse.click(box.x + box.width * dx, box.y + box.height * dy);
  };
  const tools = page.getByRole('toolbar', { name: 'Herramientas' });
  await tools.getByRole('button', { name: 'Criatura' }).click();
  await inRoom(0.25, 0.3);
  // Sin esperar a que se guarde la criatura
  await tools.getByRole('button', { name: 'Inicio del grupo' }).click();
  await inRoom(0.42, 0.7);
  await inRoom(0.75, 0.7);
  await expect.poll(async () => (await board()).floors[0].rooms[0].spawnCells.length).toBe(2);
  await expect(tools.getByRole('button', { name: 'Inicio del grupo' })).toHaveAttribute('aria-pressed', 'true');
  expect((await board()).tokens).toHaveLength(1);
});

for (const [width, height] of [[390, 844], [412, 915], [768, 1024], [1024, 768]]) {
  test(`a ${width} px el panel no tapa las herramientas`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    const { url, board, maps, boardId, send } = await createBoard(context);
    const floor = (await board()).floors[0].id;
    await send('post', `${maps}/${boardId}/plantas/${floor}/salas`, { name: 'Nave', x: 0, y: 0, width: 6, height: 5 });
    await page.goto(url);
    await page.locator('svg text', { hasText: 'Nave' }).first().click({ force: true });
    const panel = await page.locator('aside', { has: page.getByLabel(/Notas del DM/) }).boundingBox();
    await shot(page, `ancho-${width}`);
    for (const button of await page.getByRole('toolbar', { name: 'Herramientas' }).getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(panel.y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
