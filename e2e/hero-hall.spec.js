import { expect, test } from '@playwright/test';
import { registerInContext, uniqueUser } from './helpers.js';

test('el taller guarda los colores al recargar y permite cancelar otra pintura', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('pintura') });
  const created = await context.request.post('/api/characters', { data: { name: 'Lumbre' } });
  expect(created.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/personajes');
  const edit = page.getByRole('button', { name: 'Personalizar', exact: true });
  const cloth = page.getByRole('button', { name: 'Capa · Pino' });
  await edit.click();
  await page.getByRole('button', { name: 'Pintura' }).click();
  await cloth.click();
  await page.getByRole('button', { name: 'Guardar miniatura' }).click();
  await expect(edit).toBeVisible();
  await page.reload();
  await edit.click();
  await page.getByRole('button', { name: 'Pintura' }).click();
  await expect(cloth).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Restablecer apariencia' }).click();
  await expect(cloth).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await edit.click();
  await page.getByRole('button', { name: 'Pintura' }).click();
  await expect(cloth).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('el Salón permite cambiar de héroe, retomar borradores y cancelar una retirada sin WebGL', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('salon') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  const hero = {
    id: 101, name: 'Senda', kind: 'pj', status: 'complete', class_index: 'fighter',
    level: 2, hp_current: 15, hp_max: 18, ac: 14, speed: 30,
    inventory: [{ name: 'Escudo solar', slot: 'escudo', armor: { category: 'Shield' } }],
  };
  await page.route('**/api/characters', (route) => route.fulfill({ json: {
    characters: [hero, { id: 102, name: 'Nadir', kind: 'pj', status: 'draft' }],
  } }));
  await page.route('**/api/characters/101', (route) =>
    route.fulfill({ json: { character: hero, leveling: null } }));
  await page.goto('/personajes');
  await expect(page.getByText('Escudo solar')).toBeVisible();
  await expect(page.locator('.hero-picture img')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir ficha' })).toHaveAttribute('href', '/personajes/101');
  await page.getByRole('button', { name: 'Senda' }).press('ArrowRight');
  await expect(page.getByRole('link', { name: 'Continuar creación' })).toHaveAttribute('href', '/personajes/102/asistente');
  await expect(page.getByText('Escudo solar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Descartar borrador' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Nadir' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'PNJ y enemigos' }).click();
  await expect(page.getByRole('button', { name: '+ Enemigo' })).toBeVisible();
});
