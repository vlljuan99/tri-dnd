// Preparar una campaña de verdad: lo escrito no se pierde y la mesa se entera
// de quién llega (épica CAM).
import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext, joinCampaign } from './helpers.js';

async function createCampaign(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const created = await context.request.post('/api/campaigns', { data: { campaignType: 'campana' } });
  const { campaign } = await created.json();
  await context.request.patch(`/api/campaigns/${campaign.id}`, { data: { name: 'El faro', status: 'complete' } });
  return campaign;
}

test('el Archivo guarda solo al cambiar de paso, de entrada y al volver atrás', async ({ page, context }) => {
  const { id } = await createCampaign(context);
  const archive = `/api/campaigns/${id}/archivo`;
  // El Archivo se abre en su primera sección
  const { nodes } = await (await context.request.get(archive)).json();
  const parentId = nodes.find((node) => node.kind === 'seccion' && node.title === 'Lore general').id;
  const ids = {};
  for (const title of ['Puerto', 'Cripta']) {
    const response = await context.request.post(`${archive}/nodos`, { data: { kind: 'entrada', parentId, title, summary: '' } });
    ids[title] = (await response.json()).node.id;
  }
  await context.request.post(`${archive}/nodos/${ids.Puerto}/bloques`, { data: { type: 'texto', content: '' } });
  const summary = page.getByLabel('Resumen');
  const open = (title) => page.getByRole('button', { name: new RegExp(title) }).first().click();

  await page.goto(`/campanas/${id}/taller/identidad`);
  await page.getByRole('link', { name: /Lore y trama/ }).first().click();
  await open('Puerto');
  await summary.fill('Barcas vacías');
  await page.locator('article textarea').first().fill('La niebla no levanta');
  await open('Cripta');
  await expect(summary).toHaveValue('');
  await open('Puerto');
  await expect(summary).toHaveValue('Barcas vacías');
  await expect(page.locator('article textarea').first()).toHaveValue('La niebla no levanta');

  // Cambio de paso sin esperar a la pausa
  await summary.fill('Barcas vacías y una luz');
  await page.getByRole('link', { name: /Identidad/ }).first().click();
  await expect(page).toHaveURL(/identidad/);
  await page.getByRole('link', { name: /Lore y trama/ }).first().click();
  await open('Puerto');
  await expect(summary).toHaveValue('Barcas vacías y una luz');

  // Atrás del navegador
  await summary.fill('Barcas vacías y dos luces');
  await page.goBack();
  await expect(page).toHaveURL(/identidad/);
  await expect.poll(async () => JSON.stringify(await (await context.request.get(archive)).json())).toContain('dos luces');

  // Recargar: con algo pendiente el navegador avisa; lo guardado sigue ahí
  await page.goForward();
  await open('Puerto');
  await summary.fill('Barcas vacías y tres luces');
  const [warning] = await Promise.all([page.waitForEvent('dialog'), page.close({ runBeforeUnload: true })]);
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await expect.poll(async () => JSON.stringify(await (await context.request.get(archive)).json())).toContain('tres luces');
  await page.reload();
  await open('Puerto');
  await expect(summary).toHaveValue('Barcas vacías y tres luces');

  // Sin título no se puede guardar: no deja salir y dice por qué
  await page.getByLabel('Título', { exact: true }).fill('');
  await page.getByRole('link', { name: /Identidad/ }).first().click();
  await expect(page.getByText(/la entrada necesita un título/)).toBeVisible();
  await expect(page).toHaveURL(/lore/);
});

test('la mesa y Jugadores se enteran de quién llega, sin turno anunciado', async ({ browser }) => {
  const dm = await browser.newContext();
  const player = await browser.newContext();
  try {
    const { id, inviteCode } = await createCampaign(dm);
    const table = await dm.newPage();
    await table.goto(`/campanas/${id}`);
    const start = table.getByRole('button', { name: 'Abrir sesión de juego' });
    await expect(start).toBeDisabled();
    const prep = await dm.newPage();
    await prep.goto(`/campanas/${id}/taller/jugadores`);
    await expect(prep.getByText(/0 jugadores en la mesa/)).toBeVisible();

    await registerInContext(player, { username: uniqueUser('jugador'), displayName: 'Brisa' });
    await joinCampaign(player, inviteCode);

    await expect(start).toBeEnabled();
    await expect(prep.getByText(/1 jugador en la mesa/)).toBeVisible();
    await expect(table.getByText(/¡Tu turno!|turno de/)).toHaveCount(0);
  } finally {
    await dm.close();
    await player.close();
  }
});

test('Eventos solo ofrece sitios donde el evento puede saltar', async ({ page, context }) => {
  const { id } = await createCampaign(context);
  for (const data of [
    { name: 'Marea', triggerKind: 'rondas', triggerEvery: 2 },
    { name: 'Crujido', triggerKind: 'revelar' },
  ]) await context.request.post('/api/eventos', { data });
  await page.goto(`/campanas/${id}/taller/eventos`);
  // El texto de estas etiquetas incluye el de sus opciones
  const event = page.locator('label', { hasText: /^Evento/ }).locator('select');
  const where = page.locator('label', { hasText: /^Dónde/ }).locator('select');
  await event.selectOption({ label: 'Marea' });
  await expect(where).toHaveValue('campana');
  await event.selectOption({ label: 'Crujido' });
  await expect(where).toHaveValue('sala');
  await expect(where.locator('option')).toHaveText(['Una sala', 'Una ubicación del mundo', 'Una ruta del mundo']);
});

test('escribir una URL no borra la imagen subida hasta confirmarlo', async ({ page, context }) => {
  const { id } = await createCampaign(context);
  const archive = `/api/campaigns/${id}/archivo`;
  const { nodes } = await (await context.request.get(archive)).json();
  const parentId = nodes.find((node) => node.title === 'Lore general').id;
  const { node } = await (await context.request.post(`${archive}/nodos`, {
    data: { kind: 'entrada', parentId, title: 'Puerto', summary: '' },
  })).json();
  await context.request.post(`${archive}/nodos/${node.id}/bloques`, { data: { type: 'imagen' } });
  await page.goto(`/campanas/${id}/taller/lore`);
  await page.getByRole('button', { name: /Puerto/ }).first().click();
  const card = page.locator('article');
  await card.locator('input[type=file]').setInputFiles({
    name: 'faro.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(card.getByText(/La imagen subida es privada/)).toBeVisible();
  await card.getByLabel('URL externa de la imagen').fill('https://ejemplo.invalid/faro.png');
  await card.getByLabel('Pie de imagen').fill('El faro de noche');
  await expect(card.getByText('Guardado ✓')).toBeVisible();
  const saved = async () => JSON.stringify(await (await context.request.get(archive)).json());
  await expect.poll(saved).toContain('El faro de noche');
  expect(await saved()).not.toContain('ejemplo.invalid');
  if (process.env.CAM_SHOT) await page.screenshot({ path: process.env.CAM_SHOT });
  // Fallan el primer intento y, ya sustituida, el pie que se escribía a la vez:
  // ni la imagen ni la URL ni el texto pueden perderse
  let request = 0;
  await page.route('**/archivo/bloques/*', async (route) => {
    request += 1;
    if (request === 1 || request === 3) return route.fulfill({ status: 500, json: { error: 'Fallo de prueba' } });
    // Más que la pausa del autoguardado (700 ms), para que el orden sea fijo
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return route.continue();
  });
  const replace = card.getByRole('button', { name: 'Sustituir por esta URL' });
  await replace.click();
  await expect(card.getByText(/No se pudo sustituir la imagen/)).toBeVisible();
  await expect(card.getByText(/La imagen subida es privada/)).toBeVisible();
  expect(await saved()).not.toContain('ejemplo.invalid');
  await replace.click();
  await card.getByLabel('Pie de imagen').fill('El faro al alba');
  await card.getByRole('button', { name: 'Reintentar' }).click();
  await expect.poll(saved).toContain('El faro al alba');
  await expect(card.getByText('Guardado ✓')).toBeVisible();
  expect(await saved()).toContain('ejemplo.invalid');
  await expect(card.getByLabel('URL externa de la imagen')).toHaveValue('https://ejemplo.invalid/faro.png');
});
