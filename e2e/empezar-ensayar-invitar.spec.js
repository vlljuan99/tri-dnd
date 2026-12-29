// Empezar con una base (CAM9), ensayar en una copia (CAM8) e invitar sin perder
// el contexto (CAM13).
import { test, expect } from '@playwright/test';
import { registerInContext, uniqueUser } from './helpers.js';

const shot = (page, name) => process.env.ENSAYO_SHOTS && page.screenshot({ path: `${process.env.ENSAYO_SHOTS}/${name}.png` });
const read = async (context, url) => (await context.request.get(`/api${url}`)).json();

test('las tres formas de empezar piden nombre y la guía orienta sin bloquear', async ({ page, context }) => {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  await page.goto('/campanas/crear');
  const create = page.getByRole('button', { name: 'Crear campaña' });
  await expect(create).toBeDisabled();
  await expect(page.getByRole('radio')).toHaveCount(3);
  await shot(page, 'nueva-campana');
  await page.getByLabel('Nombre de la campaña').fill('La corona hundida');
  await create.click();

  await expect(page).toHaveURL(/taller\/identidad/);
  await expect(page.getByLabel('Nombre *')).toHaveValue('La corona hundida');
  const steps = page.getByRole('navigation', { name: 'Pasos del taller' });
  await expect(steps.getByRole('heading')).toHaveText(['Para la primera sesión', 'Opcional']);
  await expect(steps.getByRole('link')).toHaveText([/Identidad/, /Atlas/, /Jugadores/, /Lore/, /Reparto/, /Eventos/]);
  await shot(page, 'guia');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'guia-movil');
  await page.setViewportSize({ width: 1280, height: 800 });
  // Se puede ir a cualquier paso, también a los opcionales
  await steps.getByRole('link', { name: /Eventos/ }).click();
  await expect(page).toHaveURL(/taller\/eventos/);
  await steps.getByRole('button', { name: 'Ocultar la guía' }).click();
  await expect(steps.getByRole('heading')).toHaveCount(0);
  await page.reload();
  await expect(steps.getByRole('button', { name: 'Separar lo imprescindible' })).toBeVisible();
});

test('la aventura se ensaya en una copia que se retoma y se borra', async ({ page, context }) => {
  test.setTimeout(60_000);
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  await page.goto('/campanas/crear');
  await page.getByRole('radio', { name: /Aventura/ }).check();
  await expect(page.getByLabel('Nombre de la campaña')).toHaveValue('El faro de Salmuera');
  await page.getByRole('button', { name: 'Crear campaña' }).click();
  await expect(page).toHaveURL(/taller\/atlas/);
  await expect(page.getByText('El faro de Salmuera').first()).toBeVisible();
  await shot(page, 'aventura');
  const id = Number(page.url().match(/campanas\/(\d+)/)[1]);
  const state = async () => JSON.stringify([await read(context, `/campaigns/${id}/mundo`), await read(context, `/campaigns/${id}/eventos`)]);
  const before = await state();

  await page.getByRole('button', { name: 'Ensayar' }).filter({ visible: true }).click();
  const dialog = page.getByRole('dialog', { name: /Ensayar/ });
  await shot(page, 'ensayar');
  await dialog.getByRole('button', { name: 'Empezar el ensayo' }).click();
  const banner = page.getByRole('region', { name: 'Ensayo' });
  await expect(banner).toBeVisible();
  const copy = Number(page.url().match(/campanas\/(\d+)/)[1]);
  expect(copy).not.toBe(id);
  await shot(page, 'ensayo-mundo');

  // Viajar al faro: el héroe está en el embarcadero
  const { world } = await read(context, `/campaigns/${copy}/mundo`);
  const place = world.maps[0].locations.find((location) => location.mapId);
  await context.request.post(`/api/campaigns/${copy}/mundo/viajar`, { data: { locationId: place.id } });
  await page.getByRole('button', { name: 'Entrar al tablero' }).click();
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect.poll(async () => (await read(context, `/campaigns/${copy}/mapa-activo`)).map.characterTokens.length).toBe(1);
  await page.waitForTimeout(2500);
  await shot(page, 'ensayo-tablero');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'ensayo-movil');
  await page.setViewportSize({ width: 1280, height: 800 });

  // El DM lleva al héroe: tiene su barra, y la vista de jugador esconde lo oculto
  await expect(page.getByRole('button', { name: /Terminar turno/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /Controles de mesa/ }).click();
  const seat = page.getByRole('switch', { name: /Vista de jugador/ });
  await seat.click();
  await expect(seat).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: /Terminar turno/ }).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'ensayo-jugador');
  await seat.click();
  await expect(seat).toHaveAttribute('aria-checked', 'false');

  // Interrumpido: no está en la lista y se retoma desde el Taller
  await page.goto('/campanas');
  await expect(page.getByRole('link', { name: /El faro de Salmuera/ }).first()).toBeVisible();
  expect((await read(context, '/campaigns')).campaigns.map((campaign) => campaign.id)).toEqual([id]);
  await page.goto(`/campanas/${copy}/taller`);
  await expect(page).toHaveURL(new RegExp(`/campanas/${id}/taller`));
  await page.getByRole('button', { name: 'Ensayar' }).filter({ visible: true }).click();
  await expect(dialog.getByText('Dejaste un ensayo a medias')).toBeVisible();
  await shot(page, 'retomar');
  await dialog.getByRole('button', { name: 'Retomar el ensayo' }).click();
  await banner.getByRole('button', { name: 'Salir del ensayo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Salir y borrar el ensayo' }).click();
  await expect(page).toHaveURL(new RegExp(`/campanas/${id}/taller`));
  expect((await context.request.get(`/api/campaigns/${copy}`)).status()).toBe(404);
  expect(await state()).toBe(before);
});

test('del enlace a la mesa: cuenta nueva, personaje asignado y vuelta', async ({ browser }) => {
  const dm = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const guest = await browser.newContext();
  try {
    await registerInContext(dm, { username: uniqueUser('dm'), displayName: 'Marea' });
    const created = await dm.request.post('/api/campaigns', { data: { campaignType: 'campana', start: 'aventura', name: 'El faro' } });
    const { campaign } = await created.json();
    await dm.request.patch(`/api/campaigns/${campaign.id}`, { data: { startingLevel: 3 } });
    const page = await dm.newPage();
    await page.goto(`/campanas/${campaign.id}/taller/jugadores`);
    await page.getByRole('button', { name: 'Copiar enlace' }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(new RegExp(`/unirse/${campaign.inviteCode}$`));
    // La misma explicación en los dos pasos
    const level = 'Los personajes nuevos se crean a nivel 1 y suben hasta el 3';
    await expect(page.getByText(level)).toBeVisible();
    await shot(page, 'jugadores');
    await page.goto(`/campanas/${campaign.id}/taller/identidad`);
    await expect(page.getByText(level)).toBeVisible();

    const table = await guest.newPage();
    await table.setViewportSize({ width: 390, height: 844 });
    await table.goto(link);
    await expect(table).toHaveURL(/acceso/);
    await expect(table.getByText('Te han invitado a una mesa')).toBeVisible();
    await table.getByRole('button', { name: 'Crear cuenta' }).click();
    await table.getByLabel('Usuario').fill(uniqueUser('brisa'));
    await table.getByLabel('Contraseña').fill('segura123');
    await table.getByRole('button', { name: 'Unirse a la aventura' }).click();
    await expect(table.getByRole('heading', { name: 'El faro' })).toBeVisible();
    await shot(table, 'invitacion-movil');
    await table.getByRole('button', { name: 'Unirme a la mesa' }).click();
    await expect(table).toHaveURL(new RegExp(`/campanas/${campaign.id}$`));
    await expect(table.getByRole('button', { name: 'Crear personaje' })).toBeVisible();
    await table.waitForTimeout(800);
    await shot(table, 'elige-personaje-movil');
    await table.getByRole('button', { name: 'Crear personaje' }).click();
    await expect(table).toHaveURL(/asistente\?volver=mesa/);
    await expect(table.getByRole('combobox').first()).toHaveValue(String(campaign.id));

    // Dejarlo a medias vuelve a la mesa, que invita a seguir
    await table.getByRole('button', { name: 'Guardar y salir' }).click();
    await expect(table).toHaveURL(new RegExp(`/campanas/${campaign.id}$`));
    await expect(table.getByText('está a medio crear')).toBeVisible();
    await shot(table, 'a-medias-movil');
    await table.getByRole('link', { name: 'Seguir creándolo' }).click();
    await expect(table).toHaveURL(/asistente\?volver=mesa/);

    // Terminado, ya es de esta mesa
    const heroId = Number(table.url().match(/personajes\/(\d+)/)[1]);
    await guest.request.put(`/api/characters/${heroId}`, { data: { name: 'Lía', class_index: 'fighter', race_index: 'human', status: 'complete' } });
    await table.goto(`/campanas/${campaign.id}`);
    await expect(table.getByText('está a medio crear')).toHaveCount(0);
    await expect(table.getByText('¿Con quién juegas?')).toHaveCount(0);
  } finally {
    await dm.close();
    await guest.close();
  }
});
