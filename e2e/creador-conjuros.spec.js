// Trucos, libro, preparación y conjuros conocidos (#60).
import { expect, test } from '@playwright/test';
import { STEP, createDraft, fitsWidth, shot, useCreatorSrd } from './creator-helpers.js';

let remove;
test.beforeAll(() => { remove = useCreatorSrd(); });
test.afterAll(() => remove());

test('la barda elige por intención con el teclado, deshace, edita y compara', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const draft = await createDraft(context, STEP.conjuros, { class_index: 'bard' });
  await page.goto(draft.page);
  const proposals = page.getByRole('group', { name: 'Propuestas de conjuros' });
  const heal = proposals.getByRole('button', { name: /Curar y proteger/ });
  await proposals.getByRole('button', { name: /Un poco de todo/ }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(heal).toBeFocused();
  expect(await heal.evaluate((node) => { const style = getComputedStyle(node); return style.outlineStyle !== 'none' || style.boxShadow !== 'none'; }), 'el foco se ve').toBe(true);
  await page.keyboard.press('Enter');
  await expect(heal).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Trucos 2 de 2 · Conjuros 4 de 4')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).focus();
  await page.keyboard.press('Enter');
  await expect(heal).toBeFocused();
  await expect(page.getByText('Trucos 0 de 2 · Conjuros 0 de 4')).toBeVisible();
  await proposals.getByRole('button', { name: /Controlar/ }).press('Enter');

  // Se edita: quitar uno y poner otro. Lo que ya no cabe queda bloqueado.
  await page.getByRole('button', { name: 'Nivel 1', exact: true }).press('Enter');
  const heroism = page.getByRole('checkbox', { name: /^Heroísmo/ });
  await expect(heroism).toBeDisabled();
  await page.getByRole('checkbox', { name: /^Dormir/ }).press('Space');
  await heroism.press('Space');
  await expect(heroism).toBeChecked();
  await expect(proposals.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator('li').filter({ has: heroism })).toContainText('Toque · V, S · Concentración');

  await page.locator('summary', { hasText: 'Comparar la magia' }).press('Enter');
  const table = page.getByRole('region', { name: 'Tabla comparativa' });
  await expect(table.getByRole('row', { name: /^Conjuros/ })).toContainText('4 conocidos');
  await expect(table.getByRole('row', { name: /^Conjuros/ })).toContainText('6 en su libro');
  await expect(table.getByRole('columnheader', { name: /Bardo/ })).toContainText('Tu clase');
  await shot(page, 'conjuros-bardo');
  const moving = await page.evaluate(() => document.getAnimations().filter((each) => each.playState === 'running' && each.effect.getComputedTiming().duration > 1).length);
  expect(moving, 'nada se mueve con movimiento reducido').toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'conjuros-bardo-390');

  await expect.poll(async () => (await draft.read()).spells.known.map(({ index }) => index)).toContain('heroism');
  await page.reload();
  await page.getByRole('button', { name: 'Nivel 1', exact: true }).click();
  await expect(heroism).toBeChecked();
  const done = await draft.put({ status: 'complete' });
  expect(done.ok(), await done.text()).toBe(true);
});

test('la maga distingue libro y preparados, y el tope se respeta', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const draft = await createDraft(context, STEP.conjuros, { class_index: 'wizard' });
  await page.goto(draft.page);
  await page.getByRole('button', { name: /Hacer daño/ }).click();
  await expect(page.getByText('Trucos 3 de 3 · Conjuros 6 de 6 · Preparados 2 de 2')).toBeVisible();
  await page.getByRole('button', { name: 'Nivel 1', exact: true }).click();
  const ready = page.getByRole('checkbox', { name: /^Preparar / });
  await expect(ready).toHaveCount(6);
  await expect(page.locator('input[aria-label^="Preparar "]:disabled')).toHaveCount(4);
  await page.getByRole('checkbox', { name: 'Preparar Proyectil mágico' }).uncheck();
  await page.getByRole('checkbox', { name: 'Preparar Escudo' }).check();
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'conjuros-maga-390');
  await expect.poll(async () => (await draft.read()).spells.prepared).toContain('shield');
});
