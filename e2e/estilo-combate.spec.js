// Estilo de combate (#63): se elige en el creador, se recupera en la ficha y
// queda claro cuál calcula la app.
import { expect, test } from '@playwright/test';
import { STEP, createDraft, fitsWidth, shot, useCreatorSrd } from './creator-helpers.js';

let remove;
test.beforeAll(() => { remove = useCreatorSrd(); });
test.afterAll(() => remove());

const armor = { id: 'malla', name: 'Cota de malla', qty: 1, slot: 'armadura', weapon: null, armor: { category: 'Heavy', base: 16, dexBonus: false, maxBonus: null } };

test('el guerrero elige estilo con el teclado y la ficha lo recupera', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const draft = await createDraft(context, STEP.clase, { class_index: 'fighter', inventory: [armor] });
  await page.goto(draft.page);
  const styles = page.getByRole('group', { name: 'Estilo de combate' });
  await expect(styles.getByRole('radio')).toHaveCount(6);
  await expect(styles.getByText('✓ Lo calcula la app')).toHaveCount(1);
  await page.locator('.wizard-actions').getByRole('button', { name: 'Continuar' }).click();
  await expect(styles.getByRole('alert')).toContainText('Elige tu estilo de combate');
  await styles.getByRole('radio', { name: /Tiro con arco/ }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(styles.getByRole('radio', { name: /^Defensa/ })).toBeChecked();
  await expect(page.locator('.wizard-preview [data-preview-stat="ac"]')).toHaveText('17');
  await shot(page, 'estilo-creador');
  await expect.poll(async () => (await draft.read()).wizard_data.fightingStyles).toEqual(['fighter-fighting-style-defense']);
  await expect.poll(async () => (await draft.read()).ac).toBe(17);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(styles.getByRole('radio', { name: /^Defensa/ })).toBeChecked();
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'estilo-creador-390');

  expect((await draft.put({ status: 'complete' })).ok()).toBe(true);
  await page.goto(`${draft.sheet}?seccion=historia`);
  await expect(page.getByText('Tu CA ya incluye este +1.')).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'estilo-ficha-390');
  const edit = page.getByRole('button', { name: 'Cambiar estilo' });
  await edit.focus();
  await page.keyboard.press('Enter');
  await styles.getByRole('radio', { name: /^Defensa/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('La app no lo suma: acuérdate al tirar.')).toBeVisible();
  await expect.poll(async () => (await draft.read()).ac).toBe(16);
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, 'estilo-ficha');
});

test('el paladín elige su estilo al subir a nivel 2 en el móvil', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const draft = await createDraft(context, STEP.resumen, { class_index: 'paladin', inventory: [armor] });
  const { campaign } = await (await context.request.post('/api/campaigns', { data: { campaignType: 'campana', name: 'Mesa' } })).json();
  expect((await draft.put({ campaign_id: campaign.id, status: 'complete' })).ok()).toBe(true);
  expect((await context.request.post(`/api/campaigns/${campaign.id}/nivel`, { data: { level: 2 } })).ok()).toBe(true);
  await page.goto(draft.sheet);
  await page.getByRole('button', { name: 'Subir de nivel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Subir al nivel 2' });
  await dialog.getByRole('button', { name: /^Estilo/ }).press('Enter');
  const defense = dialog.getByRole('button', { name: /^Defensa/ });
  await defense.press('Enter');
  await expect(defense).toHaveAttribute('aria-pressed', 'true');
  expect(await fitsWidth(page)).toBe(true);
  if (process.env.CREADOR_SHOTS) await page.screenshot({ path: `${process.env.CREADOR_SHOTS}/estilo-subida-390.png` });
  await dialog.getByRole('button', { name: 'Elegir lo recomendado' }).click();
  await dialog.getByRole('button', { name: 'Resumen' }).click();
  await dialog.getByRole('button', { name: 'Confirmar nivel 2' }).click();
  await expect(page.getByRole('dialog', { name: 'Nivel 2 completado' })).toBeVisible();
  expect((await draft.read()).ac).toBe(17);
});
