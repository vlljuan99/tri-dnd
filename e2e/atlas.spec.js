// Atlas: montar un mundo con regiones y tableros sin salir de una pantalla.
import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext, joinCampaign } from './helpers.js';

const shot = (page, name) => process.env.ATLAS_SHOTS && page.screenshot({ path: `${process.env.ATLAS_SHOTS}/${name}.png` });

async function createCampaign(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const { campaign } = await (await context.request.post('/api/campaigns', { data: { campaignType: 'campana' } })).json();
  await context.request.patch(`/api/campaigns/${campaign.id}`, { data: { name: 'El faro de Salmuera', status: 'complete' } });
  const mundo = `/api/campaigns/${campaign.id}/mundo`;
  return {
    ...campaign,
    world: async () => (await (await context.request.get(mundo)).json()).world,
    place: async (data) => (await (await context.request.post(`${mundo}/ubicaciones`, { data })).json()).locationId,
    route: (data) => context.request.post(`${mundo}/rutas`, { data }),
  };
}

const placeIn = (world, name) => world.maps.flatMap((map) => map.locations).find((place) => place.name === name);

test('el DM crea una región con su tablero, lo dibuja y vuelve al mismo lugar', async ({ page, context }) => {
  const { id, world } = await createCampaign(context);
  // Los enlaces de los dos pasos antiguos llevan al Atlas
  await page.goto(`/campanas/${id}/mundo`);
  await expect(page).toHaveURL(/taller\/atlas/);
  const tree = page.getByRole('navigation', { name: 'Lugares del mundo' });
  const create = async (name, content) => {
    await page.getByRole('button', { name: '+ Nuevo lugar' }).click();
    await page.getByLabel('¿Cómo se llama?').fill(name);
    await page.locator('label', { hasText: content }).click();
    await page.getByRole('button', { name: 'Crear lugar' }).click();
    await expect(tree.getByRole('button', { name, exact: false }).first()).toBeVisible();
  };

  await create('Costa de Salmuera', 'Otro mapa');
  await page.getByRole('button', { name: 'Abrir este mapa' }).click();
  await expect(page.getByRole('heading', { name: 'Costa de Salmuera' })).toBeVisible();
  await create('Cripta Anegada', 'Un tablero');
  await create('Mirador', 'Solo una descripción');
  await page.getByLabel('Lo que lee el grupo al llegar').fill('Se ve el faro apagado');
  await shot(page, 'escritorio');
  await page.getByRole('button', { name: 'Ponerle un fondo' }).click();
  await shot(page, 'ajustes');
  await page.getByRole('button', { name: '← Volver al mapa' }).click();

  // Entrar al editor justo después de escribir no pierde el texto
  await tree.getByRole('button', { name: /Cripta Anegada/ }).click();
  await page.getByRole('link', { name: /Dibujar el tablero/ }).click();
  await expect(page.getByRole('heading', { name: 'Cripta Anegada' })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Herramientas' })).toBeVisible();
  await page.getByRole('link', { name: '← Atlas' }).click();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Cripta Anegada');
  await expect(page.getByRole('heading', { name: 'Costa de Salmuera' })).toBeVisible();
  await page.getByRole('button', { name: 'Empezar aquí' }).click();
  await expect(page.getByText('● El grupo empieza aquí')).toBeVisible();

  const saved = await world();
  assertInside(saved, 'Cripta Anegada', 'Costa de Salmuera');
  expect(placeIn(saved, 'Mirador').lore).toBe('Se ve el faro apagado');

  // La búsqueda ignora acentos
  await page.getByLabel('Buscar un lugar').fill('crípta');
  await expect(tree.getByRole('button', { name: /Mirador/ })).toHaveCount(0);
  await expect(tree.getByRole('button', { name: /Cripta Anegada/ })).toBeVisible();
});

function assertInside(world, name, parentName) {
  expect(placeIn(world, name).worldMapId).toBe(placeIn(world, parentName).targetMapId);
}

test('mover, convertir y volver a colocar avisan de lo que cambia', async ({ page, context }) => {
  const { id, world, place, route } = await createCampaign(context);
  const [port, crypt, coast] = [
    await place({ name: 'Puerto', contenido: 'descripcion' }),
    await place({ name: 'Cripta', contenido: 'tablero' }),
    await place({ name: 'Costa', contenido: 'mapa' }),
  ];
  const { rootMapId } = await world();
  await route({ worldMapId: rootMapId, fromLocationId: port, toLocationId: crypt });
  await page.goto(`/campanas/${id}/taller/atlas`);
  const tree = page.getByRole('navigation', { name: 'Lugares del mundo' });
  const dialog = page.getByRole('dialog');

  // Arrastrar en el árbol: cancelar no hace nada, aceptar quita la ruta
  const drag = () => tree.getByRole('button', { name: /Cripta/ }).dragTo(tree.getByRole('button', { name: /Costa/ }));
  await drag();
  await expect(dialog).toContainText('Se quitará la ruta');
  await shot(page, 'mover');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  expect((await world()).maps[0].routes).toHaveLength(1);
  await drag();
  await dialog.getByRole('button', { name: 'Mover' }).click();
  await expect(page.getByRole('heading', { name: 'Costa' })).toBeVisible();
  assertInside(await world(), 'Cripta', 'Costa');
  expect((await world()).maps[0].routes).toHaveLength(0);

  // Un tablero que pasa a mapa sigue ahí, dentro, aunque se escriba mientras
  await page.route('**/contenido', async (request) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await request.continue();
  }, { times: 1 });
  const boardId = placeIn(await world(), 'Cripta').mapId;
  await page.locator('label', { hasText: 'Otro mapa' }).click();
  await dialog.getByRole('button', { name: 'Cambiar' }).click();
  await page.getByLabel('Lo que lee el grupo al llegar').fill('Huele a sal');
  await expect(page.getByRole('button', { name: 'Abrir este mapa' })).toBeVisible();
  await expect(page.getByText('Guardado ✓')).toBeVisible();
  const converted = (await world()).maps.flatMap((map) => map.locations);
  expect(converted.find((item) => item.id === crypt)).toMatchObject({ lore: 'Huele a sal', targetMapId: expect.any(Number) });
  expect(converted.filter((item) => item.mapId === boardId)).toHaveLength(1);

  // Dejar una región en descripción suelta su mapa, y se puede recolocar
  await tree.getByRole('button', { name: /Costa/ }).last().click();
  await page.locator('label', { hasText: 'Solo una descripción' }).click();
  await dialog.getByRole('button', { name: 'Cambiar' }).click();
  await expect(tree.getByText('Sin colocar')).toBeVisible();
  await page.getByLabel('O usa algo que ya tienes').selectOption({ label: 'Costa' });
  await expect(tree.getByText('Sin colocar')).toHaveCount(0);
  assertInside(await world(), 'Cripta', 'Costa');
  expect(placeIn(await world(), 'Costa').id).toBe(coast);
});

test('sin imagen se colocan, se arrastran y se ven los lugares, también en móvil', async ({ browser }) => {
  const dm = await browser.newContext();
  const player = await browser.newContext();
  try {
    const { id, inviteCode, world, place } = await createCampaign(dm);
    await place({ name: 'Puerto', contenido: 'descripcion' });
    await place({ name: 'Guarida', contenido: 'mapa', hidden: true });
    const page = await dm.newPage();
    await page.goto(`/campanas/${id}/taller/atlas`);
    const before = placeIn(await world(), 'Puerto');
    const pin = page.getByRole('region', { name: 'Mapa' }).getByRole('button', { name: /Puerto/ });
    await expect(pin).toBeVisible();
    const box = await pin.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 90, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => placeIn(await world(), 'Puerto').x).not.toBe(before.x);

    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'movil-lugar');
    await page.getByRole('button', { name: 'Lugares', exact: true }).click();
    await shot(page, 'movil-arbol');
    await page.getByRole('navigation', { name: 'Lugares del mundo' }).getByRole('button', { name: /Guarida/ }).click();
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Guarida');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await registerInContext(player, { username: uniqueUser('jugador'), displayName: 'Brisa' });
    await joinCampaign(player, inviteCode);
    const table = await player.newPage();
    await table.goto(`/campanas/${id}`);
    await expect(table.getByRole('button', { name: /Puerto/ })).toBeVisible();
    await expect(table.getByText(/Guarida/)).toHaveCount(0);
    await shot(table, 'jugadora');
  } finally {
    await dm.close();
    await player.close();
  }
});
