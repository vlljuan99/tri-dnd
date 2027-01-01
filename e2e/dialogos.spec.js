// Los diálogos propios se manejan solo con teclado y no dejan escapar el foco.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

function forbidNative(page) {
  const seen = [];
  page.on('dialog', (dialog) => { seen.push(dialog.message()); dialog.dismiss(); });
  return () => expect(seen).toEqual([]);
}

test('Biblioteca: el foco da la vuelta dentro del diálogo y vuelve al botón', async ({ page, context }) => {
  const noNative = forbidNative(page);
  await registerInContext(context, { username: uniqueUser('dm') });
  await context.request.post('/api/biblioteca/objetos', { data: { name: 'Farol de sal', data: {} } });
  const { campaign } = await (await context.request.post('/api/campaigns', { data: { campaignType: 'campana' } })).json();
  const world = await (await context.request.get(`/api/campaigns/${campaign.id}/mundo`)).json();
  await context.request.post(`/api/campaigns/${campaign.id}/mundo/mapas/${world.world.rootMapId}/guardar-plantilla`, { data: {} });

  await page.goto('/biblioteca');
  const dialog = page.getByRole('dialog');
  const remove = page.getByRole('button', { name: 'Borrar Farol de sal', exact: true });
  await remove.focus();
  await page.keyboard.press('Enter');
  const [cancel, accept] = [dialog.getByRole('button', { name: 'Cancelar' }), dialog.getByRole('button', { name: 'Borrar' })];
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(accept).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  // Pulsar el fondo quita el foco, pero el tabulador lo devuelve al diálogo
  await page.mouse.click(5, 5);
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(page.getByText('Farol de sal')).toBeVisible();
  await remove.click();
  await accept.click();
  await expect(page.getByText('Farol de sal')).toHaveCount(0);

  await page.getByRole('button', { name: 'Plantillas' }).click();
  const rename = page.getByRole('button', { name: /^Renombrar ./ });
  await rename.click();
  await expect(dialog.getByLabel('Nombre')).toBeFocused();
  await page.keyboard.type('Costa norte');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Costa norte')).toBeVisible();
  await page.getByRole('button', { name: 'Borrar Costa norte', exact: true }).click();
  await dialog.getByRole('button', { name: 'Borrar plantilla' }).click();
  await expect(page.getByText('Costa norte')).toHaveCount(0);
  noNative();
});

test('Notas de la mesa: el diálogo cubre la pantalla y Escape solo lo cierra a él', async ({ browser }) => {
  const dm = await browser.newContext();
  const player = await browser.newContext({ reducedMotion: 'reduce' });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('jugadora');
    await registerInContext(dm, { username: uniqueUser('dm') });
    await registerInContext(player, { username });
    const { id, inviteCode } = await createSkirmish(dm);
    await joinCampaign(player, inviteCode);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,speed,status,kind)
      SELECT id,?,'Elda',1,10,10,12,30,'complete','pj' FROM users WHERE username=?`).run(id, username).lastInsertRowid);
    await player.request.post(`/api/characters/${heroId}/notas`, { data: { title: 'El faro', sessionDate: '', body: '' } });
    const page = await player.newPage();
    const noNative = forbidNative(page);
    await page.goto(`/campanas/${id}`);
    await page.locator('.tactical-hud').getByRole('button', { name: /^Notas/ }).click();
    const remove = page.getByRole('button', { name: 'Borrar', exact: true });
    await remove.click();
    const dialog = page.getByRole('dialog', { name: 'Borrar «El faro»' });
    await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    const cover = await dialog.locator('..').boundingBox();
    expect(cover).toMatchObject({ x: 0, y: 0, ...page.viewportSize() });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(remove).toBeFocused();
    await remove.click();
    await dialog.getByRole('button', { name: 'Borrar nota' }).click();
    await expect(page.getByText('Aún no tienes notas')).toBeVisible();
    noNative();
  } finally {
    db.close();
    await dm.close();
    await player.close();
  }
});

test('Asistente: descartar pregunta antes y cancelar conserva el borrador', async ({ page, context }) => {
  const noNative = forbidNative(page);
  await registerInContext(context, { username: uniqueUser('forja') });
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  await page.goto(`/personajes/${character.id}/asistente`);
  const discard = page.getByRole('button', { name: 'Descartar borrador' });
  await discard.click();
  const dialog = page.getByRole('dialog');
  await page.keyboard.press('Escape');
  await expect(discard).toBeFocused();
  expect((await context.request.get(`/api/characters/${character.id}`)).ok()).toBe(true);
  await discard.click();
  await dialog.getByRole('button', { name: 'Descartar borrador' }).click();
  await expect(page).toHaveURL(/\/personajes$/);
  expect((await context.request.get(`/api/characters/${character.id}`)).status()).toBe(404);
  noNative();
});
