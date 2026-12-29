// Del Atlas a la primera sesión: el grupo ya está donde empieza la aventura.
import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext, joinCampaign } from './helpers.js';

const shot = (page, name) => process.env.INICIO_SHOTS && page.screenshot({ path: `${process.env.INICIO_SHOTS}/${name}.png` });

async function createCampaign(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const { campaign } = await (await context.request.post('/api/campaigns', { data: { campaignType: 'campana' } })).json();
  await context.request.patch(`/api/campaigns/${campaign.id}`, { data: { name: 'El faro de Salmuera', status: 'complete' } });
  const mundo = `/api/campaigns/${campaign.id}/mundo`;
  return {
    ...campaign,
    place: async (data) => (await (await context.request.post(`${mundo}/ubicaciones`, { data })).json()).locationId,
    world: async () => (await (await context.request.get(mundo)).json()).world,
  };
}

test('el DM elige fondo e inicio y la jugadora aparece allí al abrir la sesión', async ({ browser }) => {
  const dm = await browser.newContext();
  const player = await browser.newContext();
  try {
    const { id, inviteCode, place, world } = await createCampaign(dm);
    const region = await place({ name: 'Costa de Salmuera', contenido: 'mapa' });
    const inside = (await world()).maps.find((map) => map.parent?.locationId === region).id;
    const port = await place({ name: 'Puerto', contenido: 'descripcion', mapId: inside });
    await registerInContext(player, { username: uniqueUser('jugador'), displayName: 'Brisa' });
    await joinCampaign(player, inviteCode);
    const table = await player.newPage();
    await table.goto(`/campanas/${id}`);
    await expect(table.getByRole('button', { name: /Costa de Salmuera/ })).toBeVisible();

    const page = await dm.newPage();
    await page.goto(`/campanas/${id}/taller/atlas?lugar=${port}`);
    await expect(page.getByRole('link', { name: 'elige en el Atlas dónde empieza el grupo' })).toBeVisible();
    await page.getByRole('button', { name: 'Ponerle un fondo' }).click();
    await page.getByRole('button', { name: 'Costa', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Costa ✓' })).toBeVisible();
    await shot(page, 'fondos');
    await page.getByRole('button', { name: '← Volver al mapa' }).click();
    const backdrop = page.getByRole('img', { name: 'Costa de Salmuera' });
    await expect.poll(() => backdrop.evaluate((image) => image.naturalWidth)).toBe(1500);

    await page.getByRole('button', { name: 'Empezar aquí' }).click();
    // La jugadora está mirando la mesa: antes de moverla se pregunta
    await page.getByRole('dialog').getByRole('button', { name: 'Mover al grupo ahora' }).click();
    await expect(page.getByText('● El grupo empieza aquí')).toBeVisible();
    await expect(page.getByText('el grupo empieza en «Puerto»')).toBeVisible();
    await shot(page, 'inicio');

    await page.getByRole('link', { name: 'Abrir la mesa de juego →' }).first().click();
    await expect(page.getByRole('button', { name: /Puerto · aquí/ })).toBeVisible();
    await expect(page.getByText('Sin ruta recorrible')).toHaveCount(0);
    await shot(page, 'mesa');
    await page.getByRole('button', { name: 'Abrir sesión de juego' }).click();
    await expect(table.getByRole('heading', { name: 'Puerto' })).toBeVisible();
    await page.getByRole('link', { name: 'Taller' }).click();
    await expect(page).toHaveURL(/taller/);
  } finally {
    await dm.close();
    await player.close();
  }
});

test('sin inicio elegido, la mesa ofrece colocarlo sin tratarlo como un error', async ({ page, context }) => {
  const { id, place } = await createCampaign(context);
  await place({ name: 'Puerto', contenido: 'descripcion' });
  await page.goto(`/campanas/${id}`);
  await page.getByRole('button', { name: /Puerto/ }).click();
  await expect(page.getByText('El grupo aparecerá en Puerto')).toBeVisible();
  await expect(page.getByText(/sin ruta/i)).toHaveCount(0);
  await shot(page, 'mesa-sin-inicio');
  await page.getByRole('button', { name: 'Empezar aquí' }).click();
  await expect(page.getByRole('heading', { name: 'Puerto' })).toBeVisible();
});

test('los pasos del Taller caben a 390, 768 y 1024 px, y Lore se usa en móvil', async ({ page, context }) => {
  const { id } = await createCampaign(context);
  await page.goto(`/campanas/${id}/taller/lore`);
  const steps = page.getByRole('navigation', { name: 'Pasos del taller' }).getByRole('link');
  for (const [width, height] of [[390, 844], [620, 700], [768, 1024], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(steps).toHaveCount(6);
    for (const step of await steps.all()) await expect(step).toBeInViewport({ ratio: 1 });
    // La lista de secciones no se queda en una línea
    await expect(page.getByRole('button', { name: /Facciones/ }).first()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Reparto →' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot(page, `lore-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const step of ['identidad', 'reparto', 'atlas', 'eventos', 'jugadores']) {
    await page.goto(`/campanas/${id}/taller/${step}`);
    await expect(steps.last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot(page, `movil-${step}`);
  }
});

test('el Archivo pregunta con diálogos propios', async ({ page, context }) => {
  const { id } = await createCampaign(context);
  page.on('dialog', () => { throw new Error('No debe salir un diálogo del navegador'); });
  await page.goto(`/campanas/${id}/taller/lore`);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: '+ Entrada' }).first().click();
  await expect(dialog.getByRole('button', { name: 'Crear' })).toBeDisabled();
  await dialog.getByLabel('Título').fill('El farero');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Título', { exact: true })).toHaveValue('El farero');
  await page.getByRole('button', { name: /borrar entrada/i }).click();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByLabel('Título', { exact: true })).toHaveValue('El farero');
  await page.getByRole('button', { name: /borrar entrada/i }).click();
  await dialog.getByRole('button', { name: 'Borrar entrada' }).click();
  await expect(page.getByText('Elige una entrada')).toBeVisible();
});
