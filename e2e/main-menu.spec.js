import { test, expect } from '@playwright/test';
import { uniqueUser, registerInContext, createSkirmish, joinCampaign, sessionCookie, openDmSocket } from './helpers.js';

test('portada pública, registro y primera partida en móvil con movimiento reducido', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/acceso');
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await page.getByLabel('Usuario').fill(uniqueUser('menu'));
  await page.getByLabel('Contraseña').fill('segura123');
  await page.getByRole('button', { name: 'Unirse a la aventura' }).click();
  await page.getByRole('link', { name: 'Crear o unirse' }).click();
  await expect(page).toHaveURL(/\/campanas\/crear$/);
  await expect(page.getByRole('heading', { name: 'Tus campañas' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('link', { name: 'Menú principal' }).click();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
});

test('menús interiores con teclado y acceso a la mesa en móvil', async ({ page, context }) => {
  await registerInContext(context, { username: uniqueUser('menus') });
  const table = await createSkirmish(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/campanas');
  await expect(page.getByRole('link', { name: /Continuar/ })).toHaveAttribute('href', `/campanas/${table.id}`);
  const nav = page.getByRole('navigation', { name: 'Secciones del juego' });
  await nav.getByRole('link', { name: 'Campañas' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(nav.getByRole('link', { name: 'Personajes' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Salón de héroes' })).toBeVisible();
  await nav.getByRole('link', { name: 'Biblioteca' }).click();
  await expect(page.getByRole('textbox', { name: 'Buscar en la biblioteca' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await nav.getByRole('link', { name: 'Compendio' }).click();
  await page.getByText('Categorías y filtros').click();
  await expect(page.getByRole('region', { name: 'Filtros del compendio' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Continuar recuerda la selección al volver de la mesa y respeta las sesiones en vivo', async ({ browser, page, context }) => {
  await registerInContext(context, { username: uniqueUser('dm') });
  const first = await createSkirmish(context);
  const recent = await createSkirmish(context);
  await page.goto('/');
  const resume = page.getByRole('link', { name: 'Continuar' });
  await expect(resume).toHaveAttribute('href', `/campanas/${recent.id}`);
  await page.keyboard.press('ArrowRight');
  await expect(resume).toHaveAttribute('href', `/campanas/${first.id}`);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Campamento', exact: true }).click();
  await page.getByRole('button', { name: 'La compañía' }).click();
  await expect(page.getByRole('heading', { name: 'La compañía' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'La compañía' })).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Explorar a la izquierda' }).click();
  await expect(page.getByRole('button', { name: 'Cofre' })).toBeInViewport();
  await page.getByRole('button', { name: 'Hoguera' }).click();
  await expect(page.getByRole('button', { name: 'La compañía' })).toBeInViewport();
  await page.getByRole('button', { name: /Partir de aventura/ }).click();
  await page.getByRole('link', { name: 'Hub' }).click();
  await expect(page).toHaveURL(/\/campanas$/);
  await page.getByRole('link', { name: 'Menú principal' }).click();
  await expect(resume).toHaveAttribute('href', `/campanas/${first.id}`);

  const player = await browser.newContext();
  const socket = await openDmSocket(await sessionCookie(context), recent.id);
  try {
    await registerInContext(player, { username: uniqueUser('pj') });
    await joinCampaign(player, recent.inviteCode);
    const opened = await socket.timeout(5000).emitWithAck('table:set-live', { campaignId: recent.id, isLive: true });
    expect(opened.ok).toBe(true);
    await page.reload();
    await expect(resume).toHaveAttribute('href', `/campanas/${recent.id}`);
    await expect(page.getByText('En vivo', { exact: true })).toBeVisible();
    const added = await socket.timeout(5000).emitWithAck('combat:add', {
      campaignId: recent.id, kind: 'enemigo', name: 'Trasgo', initiative: 15, hpCurrent: 7,
    });
    expect(added.ok).toBe(true);
    await page.reload();
    await expect(page.getByText('En combate', { exact: true })).toBeVisible();
  } finally {
    socket.close();
    await player.close();
  }
});
